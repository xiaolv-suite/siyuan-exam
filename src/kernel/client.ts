// ============================================================
// KernelApiClient：内核 HTTP 统一收口（docs/03 决策 #1、26.1）
// - 传输层可替换（renderer=petal fetchSync；测试=mock transport）
// - 统一超时 / 有限重试 / 错误二分类（retryable | fatal）
// - 启动能力探测（md2html / query / riff / 属性），失败降级为明确能力位
// ============================================================
import type { Question } from "../core/types";
import { questionToMarkdown, questionFromBlock, stripSiYuanInlineMarkup } from "../core/blockTemplate";
import { safeDocTitleFromHPath } from "../libs/lv-notice-kit";
import {
  FLASHCARD_SESSION_RETRY_NOTE,
  FlashcardStudySessionError,
  isV2StudySessionRejection,
} from "../core/flashcardSession";
import { escapeSqlLike, escapeSqlText as escapeSql } from "../core/sqlEscape";
import { fetchWithTimeout } from "../core/fetchTimeout";

export const SIYUAN_BLOCK_ID_RE = /^\d{14}-[0-9a-z]{7}$/;

/** 3.9.0 内核 flashcardSearchSortColumns 支持的 sortBy：
 *  due / reps / interval / difficulty / stability / createdAt / priority（kernel/flashcard/query_sql.go:165-169）。
 *  选 due 与考试“到期优先”语义一致；客户端仍会再按 due 排序一次。 */
const V2_DUE_SORT_BY = "due";
/** 内核拒绝排序枚举时的原文（同文件 171-181：sortBy 不在白名单或与 groupBySource 同传）。 */
const V2_CARD_SORT_REJECTED_RE = /unsupported flashcard card sort/i;
/** queryCards 单次 orderedCardIDs 分片上限：对齐闪卡 src/api/v2-adapter.ts:150 的 chunkSize=100，
 *  避免大卡库一次反查超过内核单批上限被静默截断。 */
const V2_CARD_LOOKUP_CHUNK_SIZE = 100;

/** 思源同步冲突副本：同名文档后追加「 (Conflicted yyyy-MM-dd HH:mm:ss)」。
 * 冲突副本与正本整篇重复，进题库会重复计数/重复练习；题库扫描一律排除。 */
export const SIYUAN_CONFLICT_COPY_RE = /\(Conflicted \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\)/;

/** 内核 lsNotebooks 原始条目（3.9 起带加密标记；其余字段忽略） */
interface RawNotebookAccess {
  id: string;
  name: string;
  closed?: boolean;
  encrypted?: unknown;
  unlocked?: unknown;
  state?: unknown;
}

/** 笔记本准入视图（供加密本前置拦截；只保留判定所需字段） */
export interface NotebookAccess {
  id: string;
  name: string;
  encrypted?: boolean;
  unlocked?: boolean;
  state?: string;
  closed?: boolean;
}

export interface KernelTransport {
  post(endpoint: string, payload: unknown, options?: RequestOptions): Promise<{ code: number; msg: string; data: unknown }>;
  /** multipart 文件上传（importSY 等；38-05 实测：JSON path 形态返回 -1）。可选：测试桩可不实现 */
  postForm?(endpoint: string, file: Blob | FormData, filename?: string, options?: RequestOptions): Promise<{ code: number; msg: string; data: unknown }>;
}

/** 请求策略由服务层统一传递给传输层。
 * retryable=false 用于写请求：网络错误不能安全判断服务端是否已落库，自动重试可能造成重复数据。
 * affectsConnection=false 用于端点级长请求（如 AI 推理）：其超时/抖动不代表内核不可达，
 * 不得把全站连接标志误翻为离线（真机反馈：AI 慢响应曾导致「思源内核不可达」误报横幅与 toast）。
 */
export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  retryable?: boolean;
  affectsConnection?: boolean;
  /** 兼容性探测/降级查询：内核返回 code<0 时不弹宿主的英文裸 toast，
   *  由插件自己记录中文诊断并保留失败语义（3.9 排序枚举拒绝即此类）。 */
  silent?: boolean;
}

/** Per-call controls for reads. requestKey groups changing reads for the same view;
 * a newer payload under that key aborts and invalidates the older response. */
export interface KernelReadOptions {
  requestKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  /** 见 RequestOptions.silent：读请求的兼容性降级不弹宿主英文 toast。 */
  silent?: boolean;
}

export type ErrKind = "retryable" | "fatal";
export type KernelErrorCategory = "network" | "cancelled" | "auth" | "permission" | "validation" | "not-found" | "server" | "unknown";

function categoryForCode(code: number | undefined, kind: ErrKind, message = ""): KernelErrorCategory {
  if (kind === "retryable") return /abort|cancel/i.test(message) ? "cancelled" : "network";
  if (code === -401 || code === 401) return "auth";
  if (code === -403 || code === 403) return "permission";
  if (code === -404 || code === 404) return "not-found";
  if (code === 400 || code === 422) return "validation";
  if (typeof code === "number" && code >= 500) return "server";
  return "unknown";
}

export class KernelError extends Error {
  constructor(
    readonly kind: ErrKind,
    readonly endpoint: string,
    msg: string,
    readonly cause?: unknown,
    readonly code?: number,
    readonly category: KernelErrorCategory = categoryForCode(code, kind, msg),
  ) {
    super(`[${endpoint}] ${msg} (${kind})`);
  }
}

/** EX-01：appendQuestions 回滚/降级失败时的部分成功状态（随 AppendQuestionsError.partial 抛出）。 */
export interface AppendQuestionsPartialState {
  /** 已成功建立并返回给调用方的 (qid, blockId) 映射 */
  written: { qid: string; blockId: string }[];
  /** 失败发生阶段：批量写入 / 回滚删除 / 逐题降级重插 */
  stage: "batch-insert" | "rollback-remove" | "fallback-insert";
  /** 逐题降级重插失败的 qid（fallback-insert） */
  failedQid?: string;
  /** 回滚删除失败的 blockId（rollback-remove） */
  failedBlockId?: string;
  /** 回滚阶段已成功删除的 blockId（按执行顺序） */
  removedBlockIds?: string[];
  /** 回滚阶段尚未删除的 blockId（含删除失败的那一个） */
  remainingBlockIds?: string[];
}

export interface AppendQuestionsOptions {
  /** 每确认一条 (qid, blockId) 映射即回调当前累计快照；失败抛出前已确认映射均已回调。 */
  onWritten?: (written: { qid: string; blockId: string }[]) => void;
}

/** EX-01：批量插块回滚非原子/部分失败错误；partial 携带已确认映射与已删除/剩余异常块。 */
export class AppendQuestionsError extends Error {
  constructor(
    message: string,
    readonly partial: AppendQuestionsPartialState,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AppendQuestionsError";
  }
}

export const SYNC_LOCK_PATTERN = /正在应用同步改动|处理或取消恢复结束后可继续编辑|applying\s*sync|sync\s*(?:lock|in\s*progress)/i;
const RETRIABLE_HOST = /ECONN|ETIMEDOUT|timeout|abort|network|fetch failed|failed to fetch|connection reset|socket|metadata is not ready|not ready|database.*locked|is busy|busy|indexing|正在应用同步改动|处理或取消恢复结束后可继续编辑|applying\s*sync|sync\s*(?:lock|in\s*progress)/i;

function classify(e: unknown): ErrKind {
  const msg = e instanceof Error ? e.message : String(e);
  return RETRIABLE_HOST.test(msg) ? "retryable" : "fatal";
}

/** 718：退避上限（防止内核给出异常大的 Retry-After 导致长时间挂起） */
export const RETRY_AFTER_MAX_MS = 60_000;
/** AI 推理专用超时：LLM 生成耗时远高于通用内核请求（12s 会误杀正常回答） */
export const AI_CHAT_TIMEOUT_MS = 120_000;

/**
 * 718：解析 HTTP `Retry-After` 头。内核限流时应优先遵循服务端给出的等待时间，
 * 而不是固定猜测。支持两种合法形式：秒数（`Retry-After: 30`）与 HTTP-date。
 * 非法值返回 null，由调用方回退到本地退避。
 */
export function parseRetryAfterMs(headerValue: string | null | undefined, now: () => number = Date.now): number | null {
  if (headerValue == null) return null;
  const raw = String(headerValue).trim();
  if (!raw) return null;
  // 秒数形式（整数或小数；负值非法，直接拒绝）
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const seconds = Number(raw);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return Math.min(seconds * 1000, RETRY_AFTER_MAX_MS);
  }
  // HTTP-date 形式（RFC 7231）：解析为绝对时刻，与当前时间差即等待时长
  const at = Date.parse(raw);
  if (Number.isNaN(at)) return null;
  const delta = at - now();
  if (delta <= 0) return 0; // 已过期：立即重试，不再等待
  return Math.min(delta, RETRY_AFTER_MAX_MS);
}

/**
 * 718：计算第 `attempt` 次失败后的重试等待时长（毫秒）。
 * 优先级：服务端 `Retry-After` > 本地线性退避（429 起步 1s，其余 300ms）。
 * `headerMs` 为 0（服务端明示可立即重试）时按 0 处理，不叠加本地退避。
 */
export function computeRetryDelayMs(
  attempt: number,
  opts: { status?: number; headerMs?: number | null } = {},
): number {
  if (opts.headerMs != null) return Math.max(0, opts.headerMs);
  const base = opts.status === 429 ? 1000 : 300;
  return base * (attempt + 1);
}


const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
  const timer = setTimeout(done, ms);
  function done() {
    signal?.removeEventListener("abort", abort);
    resolve();
  }
  function abort() {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    reject(new DOMException("Aborted", "AbortError"));
  }
  signal?.addEventListener("abort", abort, { once: true });
});

export interface ProbeResult {
  kernelOk: boolean;
  version: string;
  md2html: boolean;
  query: boolean;
  riff: boolean;
}

export interface FetchLike {
  (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string | FormData; signal?: AbortSignal },
  ): Promise<{ ok: boolean; status: number; text(): Promise<string>; headers?: { get(name: string): string | null } }>;
}

/** HTTP 传输：直连内核（renderer 环境带 token；测试注入 fetchLike） */
export class HttpTransport implements KernelTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: FetchLike,
    private readonly timeoutMs = 10_000,
    private readonly retries = 1,
  ) {}

  async post(endpoint: string, payload: unknown, options: RequestOptions = {}) {
    let lastErr: unknown;
    const retries = options.retryable === false ? 0 : Math.min(3, Math.max(0, options.retries ?? this.retries));
    const timeoutMs = Math.max(1, options.timeoutMs ?? this.timeoutMs);
    let syncLockAttempts = 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (options.signal?.aborted) throw new KernelError("retryable", endpoint, "请求已取消", options.signal.reason);
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort(options.signal?.reason);
      options.signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let retryDelay: number | undefined;
      let failureStatus: number | undefined;
      let failureHeaderMs: number | null | undefined;
      try {
        const res = await this.fetchImpl(this.baseUrl + endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Token ${this.token}`,
          },
          body: JSON.stringify(payload ?? {}),
          signal: ctrl.signal,
        });
        const text = await res.text();
        if (!res.ok) {
          // 429 限流（3.8.6 真机发现）：归 retryable 走退避重试；优先遵循服务端 Retry-After
          if (res.status === 429) {
            failureStatus = res.status;
            failureHeaderMs = parseRetryAfterMs(res.headers?.get("Retry-After"));
            throw new KernelError("retryable", endpoint, "HTTP 429 限流，稍后重试", undefined, res.status);
          }
          throw new KernelError("fatal", endpoint, `HTTP ${res.status}`, undefined, res.status);
        }
        let body: { code: number; msg: string; data: unknown };
        try {
          body = JSON.parse(text);
        } catch {
          throw new KernelError("fatal", endpoint, "非 JSON 响应");
        }
        if (body.code !== 0) {
          const isSyncLock = body.code === -1 && SYNC_LOCK_PATTERN.test(body.msg || "");
          if (isSyncLock && syncLockAttempts < 2 && !options.signal?.aborted) {
            syncLockAttempts += 1;
            retryDelay = syncLockAttempts === 1 ? 600 : 1400;
            attempt -= 1;
            throw new KernelError("retryable", endpoint, body.msg || "正在应用同步改动", undefined, body.code);
          }
          const isRetryableMsg = RETRIABLE_HOST.test(body.msg || "");
          const kind = isRetryableMsg ? "retryable" : "fatal";
          throw new KernelError(kind, endpoint, body.msg || `code ${body.code}`, undefined, body.code);
        }
        return body;
      } catch (e) {
        lastErr = e;
        const kind = e instanceof KernelError ? e.kind : classify(e);
        if (e instanceof KernelError && kind === "fatal") {
          // The transport is reachable even when this endpoint rejects the
          // operation (auth, permission, validation or missing resource).
          // Keep the failure category intact without reporting the whole
          // kernel as offline to UI consumers.
        }
        // 外层请求被取消时，禁止重试；这也是 latest-wins 丢弃旧请求的终止路径。
        if (options.signal?.aborted || kind === "fatal" || (attempt === retries && retryDelay === undefined)) {
          throw e instanceof KernelError
            ? e
            : new KernelError(kind, endpoint, e instanceof Error ? e.message : String(e), e);
        }
        if (retryDelay === undefined) {
          retryDelay = computeRetryDelayMs(attempt, { status: failureStatus, headerMs: failureHeaderMs });
        }
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
      }
      if (retryDelay !== undefined) await sleep(retryDelay, options.signal);
    }
    throw lastErr;
  }

  /** multipart 文件上传（importSY 契约，38-05 真机实测：JSON path 形态返回 -1）。
   *  浏览器 FormData 自动带 boundary，不可手工设 Content-Type */
  async postForm(endpoint: string, fileOrForm: Blob | FormData, filename = "file.bin", options: RequestOptions = {}) {
    let fd: FormData;
    if (typeof FormData !== "undefined" && fileOrForm instanceof FormData) {
      fd = fileOrForm;
    } else {
      fd = new FormData();
      fd.append("file", fileOrForm as Blob, filename);
    }
    let lastErr: unknown;
    const retries = options.retryable === false ? 0 : Math.min(3, Math.max(0, options.retries ?? this.retries));
    const timeoutMs = Math.max(1, options.timeoutMs ?? this.timeoutMs);
    let syncLockAttempts = 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (options.signal?.aborted) throw new KernelError("retryable", endpoint, "请求已取消", options.signal.reason);
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort(options.signal?.reason);
      options.signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let retryDelay: number | undefined;
      let failureStatus: number | undefined;
      let failureHeaderMs: number | null | undefined;
      try {
        const res = await this.fetchImpl(this.baseUrl + endpoint, {
          method: "POST",
          headers: { Authorization: `Token ${this.token}` },
          body: fd,
          signal: ctrl.signal,
        });
        const text = await res.text();
        if (!res.ok) {
          if (res.status === 429) {
            failureStatus = res.status;
            failureHeaderMs = parseRetryAfterMs(res.headers?.get("Retry-After"));
            throw new KernelError("retryable", endpoint, "HTTP 429 限流，稍后重试", undefined, res.status);
          }
          throw new KernelError("fatal", endpoint, `HTTP ${res.status}`, undefined, res.status);
        }
        let body: { code: number; msg: string; data: unknown };
        try {
          body = JSON.parse(text);
        } catch {
          throw new KernelError("fatal", endpoint, "非 JSON 响应");
        }
        if (body.code !== 0) {
          const isSyncLock = body.code === -1 && SYNC_LOCK_PATTERN.test(body.msg || "");
          if (isSyncLock && syncLockAttempts < 2 && !options.signal?.aborted) {
            syncLockAttempts += 1;
            retryDelay = syncLockAttempts === 1 ? 600 : 1400;
            attempt -= 1;
            throw new KernelError("retryable", endpoint, body.msg || "正在应用同步改动", undefined, body.code);
          }
          const isRetryableMsg = RETRIABLE_HOST.test(body.msg || "");
          const kind = isRetryableMsg ? "retryable" : "fatal";
          throw new KernelError(kind, endpoint, body.msg || `code ${body.code}`, undefined, body.code);
        }
        return body;
      } catch (e) {
        lastErr = e;
        const kind = e instanceof KernelError ? e.kind : classify(e);
        if (options.signal?.aborted || kind === "fatal" || (attempt === retries && retryDelay === undefined)) {
          throw e instanceof KernelError
            ? e
            : new KernelError(kind, endpoint, e instanceof Error ? e.message : String(e), e);
        }
        if (retryDelay === undefined) {
          retryDelay = computeRetryDelayMs(attempt, { status: failureStatus, headerMs: failureHeaderMs });
        }
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
      }
      if (retryDelay !== undefined) await sleep(retryDelay, options.signal);
    }
    throw lastErr;
  }
}

export interface QuestionQueryScope {
  notebookId: string;
  rootHPath?: string;
}

export interface TargetedQuestionQuery {
  ids?: string[];
  type?: string;
  kp?: string;
  limit?: number;
  offset?: number;
}

export interface TargetedQuestionResult {
  total: number;
  items: (Question & { blockId: string; rootId: string; hpath: string })[];
}

/**
 * 宿主调用与内核访问统一抽象（HostBridge 契约）
 */
export interface IHostBridge {
  probe(options?: { light?: boolean }): Promise<ProbeResult>;
  aiChat(msg: string, signal?: AbortSignal): Promise<unknown>;
  getNotebookConf(notebookId: string): Promise<{ name: string; dailyNoteSavePath: string }>;
  createDailyNote(notebookId?: string): Promise<string>;
  exportNotebookSy(notebookId: string): Promise<{ zipPath: string }>;
  exportDocTreeSy?(docIds: string[]): Promise<{ zipPath: string }>;
  importSyUpload(file: Blob, filename?: string): Promise<void>;
  listNotebooks(): Promise<{ id: string; name: string }[]>;
  listAllNotebooks(): Promise<{ id: string; name: string; closed: boolean }[]>;
  /** 3.9+ 加密本判定：带 encrypted/unlocked/state 的笔记本清单（只读）。 */
  listNotebookAccess?(): Promise<NotebookAccess[]>;
  openNotebook(notebook: string): Promise<void>;
  exportDocMarkdown(docId: string): Promise<{ title: string; content: string }>;
  renderMarkdown(markdown: string): Promise<string>;
  sql<T = Record<string, unknown>>(stmt: string, options?: KernelReadOptions): Promise<T[]>;
  sqlPaged<T = Record<string, unknown>>(stmt: string, pageSize?: number, options?: KernelReadOptions): Promise<T[]>;
  querySql?<T = Record<string, unknown>>(stmt: string, options?: KernelReadOptions): Promise<T[]>;
  createNotebook(name: string): Promise<string>;
  createDocWithMd(notebook: string, hpath: string, markdown: string): Promise<string>;
  putFile(path: string, fileOrData: string | Blob | File): Promise<void>;
  removeFile(path: string): Promise<void>;
  appendBlock(parentId: string, markdown: string): Promise<string[]>;
  insertBlockAfter?(parentId: string, previousId: string, markdown: string): Promise<string[]>;
  setBlockAttrs?(blockId: string, attrs: Record<string, string>): Promise<void>;
  canRawPost?(): boolean;
  rawPost?(endpoint: string, payload: unknown): Promise<{ code: number; msg: string; data: unknown }>;
  appendQuestions(parentId: string, questions: Question[], options?: AppendQuestionsOptions): Promise<{ qid: string; blockId: string }[]>;
  listQuestions(notebook: string, rootHPath?: string): Promise<(Question & { blockId: string; rootId: string; hpath: string })[]>;
  queryQuestionsTargeted?(scopes: QuestionQueryScope[], query: TargetedQuestionQuery): Promise<TargetedQuestionResult>;
  docTree(notebook: string, rootHPath?: string): Promise<{ docs: { id: string; title: string; hpath: string }[]; headings: { id: string; text: string; hpath: string; level: number }[] }>;
  backlinks(blockId: string): Promise<{ docId: string; title: string; content: string }[]>;
  getBlockAttrs(blockId: string): Promise<Record<string, string>>;
  getBlockKramdown(blockId: string): Promise<string>;
  setExamFav(blockId: string, on: boolean): Promise<void>;
  setExamAttrs(blockId: string, attrs: Record<string, string>): Promise<void>;
  removeBlock(blockId: string): Promise<void>;
  deleteBlock(blockId: string): Promise<void>;
  updateBlock(blockId: string, markdown: string): Promise<void>;
  getDueCards(deckId: string): Promise<unknown[]>;
  /** 3.9+ 闪卡 V2：已制卡源块 ID（只读）。Legacy/未激活返回空数组。 */
  listFlashcardV2SourceBlockIDs?(limit?: number): Promise<string[]>;
  createRiffDeck(name: string): Promise<string>;
  addRiffCards(deckId: string, blockIds: string[]): Promise<void>;
  getRiffDecks(): Promise<{ id: string; name: string }[]>;
  getCardIDsByBlockIDs(blockIds: string[], deckId?: string): Promise<Map<string, string>>;
  reviewRiffCard(cardId: string, deckId: string, rating: 1 | 2 | 3 | 4): Promise<void>;
  assetOcr(path: string, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<{ text: string; ocrJSON: Array<Record<string, string> | null> | null }>;
  getImageOcrText(path: string): Promise<string>;
  setImageOcrText(path: string, text: string): Promise<void>;
  uploadAsset(file: Blob, filename?: string, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<string>;
  getFileBytes(path: string): Promise<Uint8Array | null>;
}

export class KernelApiClient implements IHostBridge {
  private readonly pendingReads = new Map<string, { signature: string; controller: AbortController; promise: Promise<{ code: number; msg: string; data: unknown }> }>();
  private v2EndpointMissing404 = false;
  private v2StateCache: "Legacy" | "Preparing" | "Active" | "LegacyDiverged" | "Unknown" | null = null;
  private readonly v2CardRevisionByCardId = new Map<string, string>();
  /** 3.9+ 为 /api/ai/chat，3.8.x 为 /api/ai/chatGPT；探测成功后缓存，避免每次 AI 调用重复 404。 */
  private aiChatEndpoint: "chat" | "legacy" | null = null;

  constructor(private readonly t: KernelTransport) {}

  /** v2 卡片修订缓存有界化：超过 2000 条按插入顺序淘汰最旧项，避免长会话无限增长。 */
  private cacheV2CardRevision(cardID: string, revision: string): void {
    if (!cardID || !revision) return;
    if (!this.v2CardRevisionByCardId.has(cardID) && this.v2CardRevisionByCardId.size >= 2000) {
      const oldest = this.v2CardRevisionByCardId.keys().next().value;
      if (oldest !== undefined) this.v2CardRevisionByCardId.delete(oldest);
    }
    this.v2CardRevisionByCardId.set(cardID, revision);
  }

  private makeV2OpId(): string {
    try {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
      }
    } catch { /* fallback */ }
    return `lv-exam-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private isV2NotFoundError(err: unknown): boolean {
    if (!err || typeof err !== "object") return false;
    const ke = err as { category?: string; code?: number; message?: string };
    return ke.category === "not-found" || ke.code === 404 || /\b404\b|not found/i.test(String(ke.message ?? ""));
  }

  /** 端点本身不存在（而非业务失败）：404、gin 404 文本被当 JSON 解析失败，或内核返回 -404。
   *  3.9.0 删除了 /api/ai/chatGPT，3.8.x 没有 /api/ai/chat，用于两代宿主间探测。 */
  private isMissingEndpointError(err: unknown): boolean {
    if (this.isV2NotFoundError(err)) return true;
    if (!err || typeof err !== "object") return false;
    const ke = err as { category?: string; code?: number; message?: string };
    return ke.code === -404 || /\b-?404\b|not found|非 JSON|non-json|unexpected token|json parse/i.test(String(ke.message ?? ""));
  }

  async detectFlashcardV2State(force = false): Promise<"Legacy" | "Preparing" | "Active" | "LegacyDiverged" | "Unknown" | null> {
    if (!force && this.v2EndpointMissing404) return null;
    if (!force && this.v2StateCache !== null) return this.v2StateCache;
    try {
      const r = await this.readPost("/api/flashcard/getMigrationStatus", {}, { retries: 0, timeoutMs: 3000, silent: true });
      this.v2EndpointMissing404 = false;
      const state = String((r.data as { state?: unknown } | null)?.state ?? "");
      if (state === "Legacy" || state === "Preparing" || state === "Active" || state === "LegacyDiverged") {
        this.v2StateCache = state;
      } else {
        this.v2StateCache = "Unknown";
      }
      return this.v2StateCache;
    } catch (err) {
      if (this.isV2NotFoundError(err)) {
        this.v2EndpointMissing404 = true;
      }
      return null;
    }
  }

  /** All reads go through one request policy: identical in-flight reads coalesce,
   * and callers can assign a resource key so newer parameters supersede older work. */
  private readPost(endpoint: string, payload: unknown, options: KernelReadOptions = {}) {
    const signature = `${endpoint}:${stableJson(payload)}`;
    const key = options.requestKey ?? signature;
    const current = this.pendingReads.get(key);
    if (current?.signature === signature && !options.signal) return current.promise;
    current?.controller.abort("superseded by a newer read");

    const controller = new AbortController();
    const abort = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener("abort", abort, { once: true });

    const pending = {} as { signature: string; controller: AbortController; promise: Promise<{ code: number; msg: string; data: unknown }> };
    pending.signature = signature;
    pending.controller = controller;
    pending.promise = (async () => {
      try {
        const result = await this.t.post(endpoint, payload, {
          signal: controller.signal,
          timeoutMs: options.timeoutMs,
          retries: options.retries,
          retryable: true,
          silent: options.silent,
        });
        // Custom transports used in the host and tests may ignore AbortSignal. Do
        // not let their late response escape after this request was superseded.
        if (controller.signal.aborted) {
          throw new KernelError("retryable", endpoint, "请求已取消", controller.signal.reason);
        }
        return result;
      } finally {
        options.signal?.removeEventListener("abort", abort);
        if (this.pendingReads.get(key) === pending) this.pendingReads.delete(key);
      }
    })();
    this.pendingReads.set(key, pending);
    return pending.promise;
  }

  /** All mutations disable transport retries: a lost response cannot tell us
   * whether Siyuan already committed the write. Retrying could duplicate it. */
  private writePost(endpoint: string, payload: unknown, overrides: { retries?: number; retryable?: boolean; timeoutMs?: number; affectsConnection?: boolean; signal?: AbortSignal } = {}) {
    return this.t.post(endpoint, payload, { retries: 0, retryable: false, ...overrides });
  }

  /** 启动探测：任何一项失败只置位 false，不抛出（离线降级的依据）
   *  light=true 时仅探 /api/system/version，消除冷启动 4 次串行探测阻塞。 */
  async probe(options?: { light?: boolean }): Promise<ProbeResult> {
    const r: ProbeResult = { kernelOk: false, version: "", md2html: false, query: false, riff: false };
    try {
      const v = await this.readPost("/api/system/version", {});
      r.kernelOk = true;
      r.version = String((v.data as Record<string, unknown>)?.version ?? "");
    } catch {
      return r;
    }
    if (options?.light) {
      return r;
    }
    const [mdRes, sqlRes, riffRes, v2Res] = await Promise.allSettled([
      this.renderMarkdown("x"),
      this.readPost("/api/query/sql", { stmt: "SELECT 1" }),
      this.readPost("/api/riff/getRiffDecks", {}),
      // 冷启动主动识别 3.9 V2 迁移态：命中 Active 后所有闪卡读写直接走原生
      // /api/flashcard/*，不再先撞 /api/riff/* 旧兼容层再回退。
      this.detectFlashcardV2State(),
    ]);
    r.md2html = mdRes.status === "fulfilled";
    r.query = sqlRes.status === "fulfilled";
    // probe().riff 代表“闪卡能力可用”，不能只看旧 /api/riff 端点：
    // V2-only 宿主（3.9 Active/Preparing/LegacyDiverged）即使旧 riff 不可用也应判为可用，
    // 反之 V2 不可用时保留 legacy riff 结果，避免把旧卡/未来 V3 一并判死。
    const v2State = v2Res.status === "fulfilled" ? v2Res.value : null;
    const v2RiffAvailable = v2State === "Active" || v2State === "Preparing" || v2State === "LegacyDiverged";
    r.riff = riffRes.status === "fulfilled" || v2RiffAvailable;
    return r;
  }

  /** 思源内置 AI：3.9.0+ 端点为 /api/ai/chat，3.8.x 为 /api/ai/chatGPT。
   *  两个端点请求体与响应同构（{msg} → data:string），区别只在路由名；
   *  首次探测后缓存命中端点，避免每次对话都为旧/新宿主多付一次 404。
   *  LLM 生成普遍需要 30~90 秒：专用 120s 超时 + 1 次自动重试。
   *  推理调用是幂等读语义（无落库副作用），重试安全；此前沿用通用 12s 写超时
   *  导致「逐步提示/苏格拉底」几乎必然报 timeout after 12000ms。
   *  affectsConnection=false：AI 慢/超时是端点级现象，不得误翻全站离线标志。 */
  async aiChat(msg: string, signal?: AbortSignal): Promise<unknown> {
    const options = { retries: 1, retryable: true, timeoutMs: AI_CHAT_TIMEOUT_MS, affectsConnection: false, signal };
    if (this.aiChatEndpoint === "legacy") {
      const legacy = await this.writePost("/api/ai/chatGPT", { msg }, options);
      return legacy.data;
    }
    try {
      const r = await this.writePost("/api/ai/chat", { msg }, options);
      this.aiChatEndpoint = "chat";
      return r.data;
    } catch (err) {
      // 3.8.x 主机：/api/ai/chat 不存在。只有「端点缺失」才回退，业务/鉴权错误照常抛。
      if (!this.isMissingEndpointError(err)) throw err;
      const legacy = await this.writePost("/api/ai/chatGPT", { msg }, options);
      // 只有旧端点真正回退成功才缓存，避免 3.8 端点的临时失败把后续调用永久锁死。
      this.aiChatEndpoint = "legacy";
      return legacy.data;
    }
  }

  async getNotebookConf(notebookId: string): Promise<{ name: string; dailyNoteSavePath: string }> {
    const r = await this.readPost("/api/notebook/getNotebookConf", { notebook: notebookId }, { requestKey: `notebook-conf:${notebookId}` });
    const d = (r.data as Record<string, unknown>) ?? {};
    const conf = (d.conf as Record<string, string>) ?? {};
    return { name: String(d.name ?? ""), dailyNoteSavePath: String(conf.dailyNoteSavePath ?? "") };
  }

  /** 获取或创建思源日记文档（CAND-09：/api/filetree/createDailyNote，幂等返回今日日记文档 ID） */
  async createDailyNote(notebookId?: string): Promise<string> {
    const payload: Record<string, unknown> = {};
    if (notebookId?.trim()) payload.notebook = notebookId.trim();
    const r = await this.writePost("/api/filetree/createDailyNote", payload);
    const id = String((r.data as Record<string, unknown>)?.id ?? "").trim();
    if (!SIYUAN_BLOCK_ID_RE.test(id)) {
      throw new KernelError("fatal", "createDailyNote", `未取得合法日记文档 ID: ${id || "(empty)"}`);
    }
    return id;
  }

  /** 笔记本导出 .sy.zip（题库包分享；返回工作区相对路径，如 /export/X.sy.zip） */
  async exportNotebookSy(notebookId: string): Promise<{ zipPath: string }> {
    const r = await this.writePost("/api/export/exportNotebookSY", { id: notebookId });
    const zip = String((r.data as Record<string, unknown>)?.zip ?? "");
    if (!zip) throw new KernelError("fatal", "exportNotebookSY", "响应缺少 zip 路径");
    return { zipPath: zip };
  }

  /** 文档子树导出 .sy.zip（统一空间子目录题库分享；仅打包指定文档子树，绝不触碰宿主整库） */
  async exportDocTreeSy(docIds: string[]): Promise<{ zipPath: string }> {
    const ids = docIds.map((id) => id.trim()).filter(Boolean);
    if (!ids.length) {
      throw new KernelError("fatal", "exportSY", "题库子树下暂无可导出的文档");
    }
    let zip = "";
    let lastErr: unknown;
    try {
      const r = ids.length === 1
        ? await this.writePost("/api/export/exportSY", { id: ids[0] })
        : await this.writePost("/api/export/exportSYs", { ids });
      zip = String((r.data as Record<string, unknown>)?.zip ?? "");
    } catch (e) {
      lastErr = e;
    }
    if (!zip) {
      try {
        const r = ids.length === 1
          ? await this.writePost("/api/export/exportMd", { id: ids[0], includeSubDocs: true })
          : await this.writePost("/api/export/exportMds", { ids, includeSubDocs: true });
        zip = String((r.data as Record<string, unknown>)?.zip ?? "");
      } catch (e) {
        lastErr = lastErr ?? e;
      }
    }
    if (!zip) {
      if (lastErr) throw lastErr;
      throw new KernelError("fatal", "exportSY", "响应缺少 zip 路径");
    }
    return { zipPath: zip };
  }

  /** 原生包导入（38-05 真机契约）：importSY 要求 multipart/form-data 文件上传，
   *  JSON {path} 绝对路径形态返回 -1（2026-10-04 实测）——旧实现已废弃。
   *  导入的笔记本按包内名称落库（同名自动避让），需调用方随后 lsNotebooks 登记 */
  async importSyUpload(file: Blob, filename = "bank.sy.zip"): Promise<void> {
    if (!this.t.postForm) throw new KernelError("fatal", "/api/import/importSY", "传输层不支持 multipart 上传");
    await this.t.postForm("/api/import/importSY", file, filename, { retries: 0, retryable: false });
  }

  /** 笔记本清单（38-06 lite：导入后发现/登记新库；closed 笔记本不返回） */
  async listNotebooks(): Promise<{ id: string; name: string }[]> {
    const r = await this.readPost("/api/notebook/lsNotebooks", {}, { requestKey: "notebook-list" });
    const notebooks = (r.data as { notebooks?: { id: string; name: string; closed?: boolean }[] } | null)?.notebooks ?? [];
    return notebooks.filter((n) => !n.closed).map((n) => ({ id: n.id, name: n.name }));
  }

  /** 全量笔记本清单（含已关闭笔记本，用于过滤已被物理删除的孤儿题库并按需挂载关闭的题库笔记本） */
  async listAllNotebooks(): Promise<{ id: string; name: string; closed: boolean }[]> {
    const r = await this.readPost("/api/notebook/lsNotebooks", {}, { requestKey: "notebook-list-all" });
    const notebooks = (r.data as { notebooks?: { id: string; name: string; closed?: boolean }[] } | null)?.notebooks ?? [];
    return notebooks.map((n) => ({ id: n.id, name: n.name, closed: Boolean(n.closed) }));
  }

  /** 笔记本准入清单（3.9 加密本判定）：带 encrypted/unlocked/state，供加密本前置拦截使用 */
  async listNotebookAccess(): Promise<NotebookAccess[]> {
    const r = await this.readPost("/api/notebook/lsNotebooks", {}, { requestKey: "notebook-list-access" });
    const notebooks =
      (r.data as { notebooks?: RawNotebookAccess[] } | null)?.notebooks ?? [];
    return notebooks.map((n) => {
      const out: NotebookAccess = { id: n.id, name: n.name };
      if (n.encrypted === true) out.encrypted = true;
      if (n.unlocked === true) out.unlocked = true;
      if (typeof n.state === "string" && n.state.trim()) out.state = n.state.trim();
      if (typeof n.closed === "boolean") out.closed = n.closed;
      return out;
    });
  }

  /** 打开已关闭的题库笔记本以恢复 SQLite 块索引 */
  async openNotebook(notebook: string): Promise<void> {
    await this.writePost("/api/notebook/openNotebook", { notebook });
  }

  /** 文档导出 Markdown（AI 出题"当前文档"输入源；2026-10-02 实测返回 hPath+content，content 带 YAML 头需剥离） */
  async exportDocMarkdown(docId: string): Promise<{ title: string; content: string }> {
    const r = await this.readPost("/api/export/exportMdContent", { id: docId }, { requestKey: `doc-markdown:${docId}` });
    const d = (r.data ?? {}) as { hPath?: string; content?: string };
    const raw = String(d.content ?? "");
    const content = raw.replace(/^---\n[\s\S]*?\n---\n*/, "").trim();
    return { title: safeDocTitleFromHPath(d.hPath, ""), content };
  }

  async renderMarkdown(markdown: string): Promise<string> {
    const r = await this.readPost("/api/lute/md2html", { markdown, mode: "" });
    return String((r.data as Record<string, unknown>)?.html ?? "");
  }

  async sql<T = Record<string, unknown>>(stmt: string, options: KernelReadOptions = {}): Promise<T[]> {
    const r = await this.readPost("/api/query/sql", { stmt }, options);
    return (r.data as T[]) ?? [];
  }

  async querySql<T = Record<string, unknown>>(stmt: string, options: KernelReadOptions = {}): Promise<T[]> {
    return this.sql<T>(stmt, options);
  }

  /**
   * 分页取全量（3.8.6 靶场实测：无 LIMIT 的查询默认只返回 64 行且 truncated:true，
   * 请求级 limit 字段无效；SQL 文本级 LIMIT 可解除）。stmt 不得自带 LIMIT/OFFSET。
   * 行数少于页大小即停；超过 maxRows 视为内核异常行为而截停，避免死循环。
   */
  async sqlPaged<T = Record<string, unknown>>(stmt: string, pageSize = 1000, options: KernelReadOptions = {}): Promise<T[]> {
    const maxRows = 1_000_000;
    const size = Math.max(1, pageSize); // 防调用方传 0/负数导致死循环
    const all: T[] = [];
    for (let offset = 0; offset < maxRows; offset += size) {
      const rows = await this.sql<T>(`${stmt} LIMIT ${size} OFFSET ${offset}`, options);
      all.push(...rows);
      if (rows.length < size) return all;
    }
    return all;
  }

  async createNotebook(name: string): Promise<string> {
    const r = await this.writePost("/api/notebook/createNotebook", { name });
    const d = r.data as unknown;
    // 形状漂移（perf-bank 脚本 3.8.6 实测发现）三形态并存：
    // ① 3.8.6={ notebook: { id, ... } } 嵌套对象；② 3.8.5 部分={ notebook: "id" }；③ 另有裸 id 字符串。
    // 取不到 id 时显式失败，绝不带 "[object Object]" 下行。
    const id =
      typeof d === "string"
        ? d
        : String(
            (d as { notebook?: { id?: string } | string } | null)?.notebook != null
              ? typeof (d as { notebook: { id?: string } | string }).notebook === "string"
                ? (d as { notebook: string }).notebook
                : ((d as { notebook: { id?: string } }).notebook.id ?? "")
              : ((d as { id?: string })?.id ?? ""),
          );
    if (!id || id === "[object Object]" || id === "null") {
      throw new KernelError(
        "fatal",
        "notebook/createNotebook",
        `响应缺少 notebook id（内核版本形状变化？）: ${JSON.stringify(d).slice(0, 80)}`,
      );
    }
    return id;
  }

  async createDocWithMd(notebook: string, hpath: string, markdown: string): Promise<string> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const r = await this.writePost("/api/filetree/createDocWithMd", { notebook, path: hpath, markdown });
        const id = String(r.data ?? "").trim();
        if (!SIYUAN_BLOCK_ID_RE.test(id)) {
          throw new KernelError("fatal", "createDocWithMd", `未取得合法文档 ID: ${id || "(empty)"}`);
        }
        return id;
      } catch (e) {
        lastErr = e;
        const msg = String(e instanceof Error ? e.message : e);
        if (/metadata is not ready|indexUnavailable/i.test(msg) && attempt < 4) {
          await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
          continue;
        }
        throw e;
      }
    }
    throw lastErr;
  }

  /** 写入工作区文件（120-02 资料登记：/api/file/putFile，思源官方契约必须使用 multipart/form-data） */
  async putFile(path: string, fileOrData: string | Blob | File): Promise<void> {
    const targetPath = path.startsWith("/data") ? path : `/data${path.startsWith("/") ? "" : "/"}${path}`;
    const fd = new FormData();
    fd.append("path", targetPath);
    if (typeof fileOrData === "string") {
      let blob: Blob;
      try {
        const binStr = atob(fileOrData);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        blob = new Blob([bytes]);
      } catch {
        blob = new Blob([fileOrData], { type: "text/plain" });
      }
      fd.append("file", blob, path.split("/").pop() || "file.bin");
    } else {
      fd.append("file", fileOrData, path.split("/").pop() || "file.bin");
    }
    if (this.t.postForm) {
      await this.t.postForm("/api/file/putFile", fd, path.split("/").pop() || "file.bin", { retries: 0, retryable: false });
    } else {
      await this.writePost("/api/file/putFile", { path: targetPath, file: String(fileOrData), isDir: false });
    }
  }

  /** 删除工作区文件（资料移除时的可选清理；调用方自担确认） */
  async removeFile(path: string): Promise<void> {
    await this.writePost("/api/file/removeFile", { path });
  }

  async appendBlock(parentId: string, markdown: string): Promise<string[]> {
    // 3.8.5 实测：insertBlock 必须带 dataType
    const r = await this.writePost("/api/block/insertBlock", { dataType: "markdown", data: markdown, parentID: parentId });
    const ops = (r.data as { doOperations?: { id?: string }[] }[] | null)?.[0]?.doOperations;
    return ops ? ops.map((o) => String(o.id ?? "")) : [];
  }

  async insertBlockAfter(parentId: string, previousId: string, markdown: string): Promise<string[]> {
    const r = await this.writePost("/api/block/insertBlock", {
      dataType: "markdown",
      data: markdown,
      previousID: previousId,
      parentID: parentId,
    });
    const ops = (r.data as { doOperations?: { id?: string }[] }[] | null)?.[0]?.doOperations;
    return ops ? ops.map((o) => String(o.id ?? "")) : [];
  }

  async setBlockAttrs(blockId: string, attrs: Record<string, string>): Promise<void> {
    const r = await this.writePost("/api/attr/setBlockAttrs", { id: blockId, attrs });
    if (r && typeof r.code === "number" && r.code !== 0) {
      throw new KernelError("fatal", "/api/attr/setBlockAttrs", r.msg || `code ${r.code}`, undefined, r.code);
    }
  }

  canRawPost(): boolean {
    return typeof this.t?.post === "function";
  }

  rawPost(endpoint: string, payload: unknown): Promise<{ code: number; msg: string; data: unknown }> {
    return this.t.post(endpoint, payload);
  }

  /** 批量写入题目块：返回 (qid, blockId) 对（校验块数一致，不一致时降级逐题写入并核对映射）。
   *  EX-01：降级前先回滚异常块；删除失败立即中止重插并抛出 AppendQuestionsError（partial 携带部分状态），
   *  已确认映射通过 options.onWritten 与 error.partial.written 暴露，不静默吞错。 */
  async appendQuestions(
    parentId: string,
    questions: Question[],
    options?: AppendQuestionsOptions,
  ): Promise<{ qid: string; blockId: string }[]> {
    const out: { qid: string; blockId: string }[] = [];
    const snapshot = () => out.map((item) => ({ ...item }));
    const pushWritten = (qid: string, blockId: string) => {
      out.push({ qid, blockId });
      options?.onWritten?.(snapshot());
    };
    const fail = (
      stage: AppendQuestionsPartialState["stage"],
      message: string,
      extra: Partial<AppendQuestionsPartialState>,
      cause?: unknown,
    ): never => {
      const partial: AppendQuestionsPartialState = { written: snapshot(), stage, ...extra };
      throw new AppendQuestionsError(message, partial, { cause });
    };
    const resolveSingleBlockId = async (qid: string, ops: { id?: string }[]): Promise<string> => {
      if (ops.length === 0) return "";
      if (ops.length === 1) {
        const bid = String(ops[0]?.id ?? "");
        if (!bid) return "";
        try {
          const attrs = await this.getBlockAttrs(bid);
          const actualQid = attrs?.["custom-exam-id"];
          if (actualQid && actualQid !== qid) return "";
        } catch {
          /* 最小 mock 未桩定 getBlockAttrs 时降级信任单操作返回 */
        }
        return bid;
      }
      let fallbackFirst = "";
      for (const op of ops) {
        const bid = String(op?.id ?? "");
        if (!bid) continue;
        if (!fallbackFirst) fallbackFirst = bid;
        try {
          const attrs = await this.getBlockAttrs(bid);
          if (attrs?.["custom-exam-id"] === qid) return bid;
        } catch {
          /* ignore */
        }
      }
      return fallbackFirst;
    };

    // 分批 20 题，避免单请求过大（EX-01：回滚失败即中止重插并上报部分状态）
    for (let i = 0; i < questions.length; i += 20) {
      const slice = questions.slice(i, i + 20);
      const md = slice.map(questionToMarkdown).join("\n");
      const r = await this.writePost("/api/block/insertBlock", {
        dataType: "markdown",
        data: md,
        parentID: parentId,
      });
      const opsArr = Array.isArray(r.data) ? (r.data as { doOperations?: { id?: string }[] }[]) : [];
      const ops = opsArr[0]?.doOperations ?? [];
      if (ops.length === slice.length) {
        ops.forEach((op, j) => {
          if (slice[j]) pushWritten(slice[j].id, String(op.id ?? ""));
        });
      } else if (slice.length === 1 && ops.length > 0) {
        const blockId = await resolveSingleBlockId(slice[0].id, ops);
        pushWritten(slice[0].id, blockId);
      } else {
        const opBlockIds = ops.map((op) => String(op?.id ?? "")).filter(Boolean);
        const removedBlockIds: string[] = [];
        for (const bid of opBlockIds) {
          try {
            await this.removeBlock(bid);
            removedBlockIds.push(bid);
          } catch (cause) {
            const remainingBlockIds = [bid, ...opBlockIds.filter((id) => id !== bid && !removedBlockIds.includes(id))];
            fail(
              "rollback-remove",
              `批量写入块数与题数不符，回滚删除失败（block=${bid}）；已中止逐题重插，已确认 ${out.length} 题映射`,
              { failedBlockId: bid, removedBlockIds: [...removedBlockIds], remainingBlockIds },
              cause,
            );
          }
        }
        for (const q of slice) {
          try {
            const singleRes = await this.writePost("/api/block/insertBlock", {
              dataType: "markdown",
              data: questionToMarkdown(q),
              parentID: parentId,
            });
            if (singleRes && typeof singleRes.code === "number" && singleRes.code !== 0) {
              throw new KernelError("fatal", "/api/block/insertBlock", singleRes.msg || `code ${singleRes.code}`, undefined, singleRes.code);
            }
            const singleArr = Array.isArray(singleRes.data) ? (singleRes.data as { doOperations?: { id?: string }[] }[]) : [];
            const singleOps = singleArr[0]?.doOperations ?? [];
            const blockId = await resolveSingleBlockId(q.id, singleOps);
            pushWritten(q.id, blockId);
          } catch (cause) {
            fail(
              "fallback-insert",
              `逐题重插失败（qid=${q.id}）；已确认 ${out.length} 题映射，请按部分状态清单核对后重试`,
              { failedQid: q.id, removedBlockIds: [...removedBlockIds] },
              cause,
            );
          }
        }
      }
    }
    return out;
  }

  private isExcludedQuestionHPath(hpath: string, cleanRoot = ""): boolean {
    const relPath = cleanRoot && hpath.startsWith(cleanRoot) ? hpath.slice(cleanRoot.length) : hpath;
    const isDerived = (p: string): boolean =>
      p.startsWith("/小驴考试/") ||
      p.includes("/小驴考试/") ||
      p.startsWith("/导出/") ||
      p.includes("/导出/") ||
      p.startsWith("/每日战报/") ||
      p.includes("/每日战报/") ||
      p.startsWith("/06-小驴考试/导出/") ||
      p.startsWith("/06-小驴考试/每日战报/") ||
      p === "/学习闪卡" ||
      p.startsWith("/学习闪卡/") ||
      p === "/AI 闪卡" ||
      p.startsWith("/AI 闪卡/");
    // 思源同步冲突副本（如「示例题 (Conflicted 2026-12-07 00:33:34)」）与正本整篇重复，不是独立题库文档
    const isConflictCopy = (p: string): boolean => SIYUAN_CONFLICT_COPY_RE.test(p);
    return isDerived(relPath) || isDerived(hpath) || isConflictCopy(relPath) || isConflictCopy(hpath);
  }

  private async fetchAttrsForBlocks(
    blockIds: string[],
    requestKeyPrefix: string,
  ): Promise<Array<{ blockId: string; attrName: string; attrValue: string }>> {
    const out: Array<{ blockId: string; attrName: string; attrValue: string }> = [];
    const CHUNK = 200;
    for (let i = 0; i < blockIds.length; i += CHUNK) {
      const slice = blockIds.slice(i, i + CHUNK);
      const inList = slice.map((id) => `'${escapeSql(id)}'`).join(",");
      const rows = await this.sqlPaged<Record<string, string>>(
        `SELECT a.block_id AS blockId, a.name AS attrName, a.value AS attrValue
         FROM attributes a
         WHERE a.block_id IN (${inList})
           AND a.name LIKE 'custom-exam-%' ESCAPE '\\'
         ORDER BY a.block_id, a.name`,
        1000,
        { requestKey: `${requestKeyPrefix}:attrs:${i}` },
      );
      for (const row of rows) {
        if (!row.blockId || !row.attrName) continue;
        out.push({
          blockId: row.blockId,
          attrName: row.attrName,
          attrValue: row.attrValue ?? "",
        });
      }
    }
    return out;
  }

  private async fetchBlocksByIds(
    blockIds: string[],
    requestKeyPrefix: string,
  ): Promise<Array<{ blockId: string; rootId: string; content: string; markdown: string; hpath: string }>> {
    const out: Array<{ blockId: string; rootId: string; content: string; markdown: string; hpath: string }> = [];
    const seen = new Set<string>();
    const CHUNK = 200;
    for (let i = 0; i < blockIds.length; i += CHUNK) {
      const slice = blockIds.slice(i, i + CHUNK);
      const inList = slice.map((id) => `'${escapeSql(id)}'`).join(",");
      const rows = await this.sqlPaged<Record<string, string>>(
        `SELECT b.id AS blockId, b.root_id AS rootId, b.content AS content, b.markdown AS markdown, b.hpath AS hpath
         FROM blocks b
         WHERE b.id IN (${inList})
         ORDER BY b.id`,
        1000,
        { requestKey: `${requestKeyPrefix}:blocks:${i}` },
      );
      for (const row of rows) {
        if (!row.blockId || seen.has(row.blockId)) continue;
        seen.add(row.blockId);
        out.push({
          blockId: row.blockId,
          rootId: row.rootId ?? "",
          content: row.content ?? "",
          markdown: row.markdown ?? "",
          hpath: row.hpath ?? "",
        });
      }
    }
    return out;
  }

  private async hydrateQuestionBlocks(
    blockRows: Array<{ blockId: string; rootId: string; content: string; markdown: string; hpath: string }>,
    attrRows: Array<{ blockId: string; attrName: string; attrValue: string }>,
  ): Promise<(Question & { blockId: string; rootId: string; hpath: string })[]> {
    const byBlock = new Map<string, { attrs: Record<string, string>; content: string; markdown: string; rootId: string; hpath: string }>();
    for (const row of blockRows) {
      if (!row.blockId || byBlock.has(row.blockId)) continue;
      byBlock.set(row.blockId, {
        attrs: {},
        content: row.content ?? "",
        markdown: row.markdown ?? "",
        rootId: row.rootId ?? "",
        hpath: row.hpath ?? "",
      });
    }
    for (const attr of attrRows) {
      const entry = byBlock.get(attr.blockId);
      if (!entry) continue;
      entry.attrs[attr.attrName] = attr.attrValue;
    }
    const outById = new Map<string, Question & { blockId: string; rootId: string; hpath: string }>();
    const needKramdown: Array<{ blockId: string; e: { attrs: Record<string, string>; content: string; markdown: string; rootId: string; hpath: string } }> = [];
    for (const [blockId, e] of byBlock) {
      // content 是搜索摘要，会把超级块的题干、列表、解析压成一行。
      // 优先使用完整 markdown；旧索引缺失时收集后按并发度 6 批量回读 kramdown，不能把摘要当题面。
      const text = e.markdown || e.content;
      let q: Question | null = null;
      try {
        q = questionFromBlock({ attrs: e.attrs, text, unescapeTextAttrs: true });
      } catch (err) {
        console.warn(
          `[LvExam] 跳过损坏题目块（解析失败）blockId=${blockId}：${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      if (!q) continue;
      if (!e.markdown && (!e.content.includes("\n") || ((q.type === "single" || q.type === "multiple") && !q.options.length))) {
        needKramdown.push({ blockId, e });
        continue;
      }
      const prev = outById.get(q.id);
      if (!prev || (!prev.answer && q.answer)) {
        outById.set(q.id, { ...q, blockId, rootId: e.rootId, hpath: e.hpath });
      }
    }
    // 有界并发（concurrency = 6）批量回读缺失 markdown 的旧块 kramdown
    const CONCURRENCY = 6;
    for (let i = 0; i < needKramdown.length; i += CONCURRENCY) {
      const batch = needKramdown.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async ({ blockId, e }) => {
          try {
            const text = await this.getBlockKramdown(blockId);
            if (!text) {
              console.warn(`[LvExam] 跳过损坏题目块（未读取到完整内容）blockId=${blockId}`);
              return null;
            }
            const q = questionFromBlock({ attrs: e.attrs, text, unescapeTextAttrs: true });
            return q ? { blockId, e, q } : null;
          } catch (err) {
            console.warn(
              `[LvExam] 跳过损坏题目块（回读/解析失败）blockId=${blockId}：${err instanceof Error ? err.message : String(err)}`,
            );
            return null;
          }
        }),
      );
      for (const item of results) {
        if (!item) continue;
        const { blockId, e, q } = item;
        const prev = outById.get(q.id);
        if (!prev || (!prev.answer && q.answer)) {
          outById.set(q.id, { ...q, blockId, rootId: e.rootId, hpath: e.hpath });
        }
      }
    }
    return [...outById.values()];
  }

  /** 题库内检索：两段式 SQL（blocks 仅传 1 次 content/markdown，attributes 仅查块属性），消除 6x+ 冗余载荷 */
  async listQuestions(
    notebook: string,
    rootHPath?: string,
  ): Promise<(Question & { blockId: string; rootId: string; hpath: string })[]> {
    const cleanRoot = rootHPath ? rootHPath.replace(/\/+$/, "") : "";
    const hpathFilter = cleanRoot
      ? ` AND (hpath='${escapeSql(cleanRoot)}' OR hpath LIKE '${escapeSqlLike(cleanRoot)}/%' ESCAPE '\\')`
      : "";
    const reqKey = cleanRoot ? `questions:${notebook}:${cleanRoot}` : `questions:${notebook}`;
    // 1. 先按块拉取唯一块记录（每题 1 行 b.content / b.markdown，不 join attributes）
    const rawBlockRows = await this.sqlPaged<Record<string, string>>(
      `SELECT b.id AS blockId, b.root_id AS rootId, b.content AS content, b.markdown AS markdown, b.hpath AS hpath
       FROM blocks b
       WHERE b.root_id IN (SELECT id FROM blocks WHERE box='${escapeSql(notebook)}' AND type='d'${hpathFilter})
         AND EXISTS (SELECT 1 FROM attributes a WHERE a.block_id = b.id AND a.name LIKE 'custom-exam-%' ESCAPE '\\')
       ORDER BY b.id`,
      1000,
      { requestKey: `${reqKey}:blocks` },
    );
    const validBlocks: Array<{ blockId: string; rootId: string; content: string; markdown: string; hpath: string }> = [];
    const seenBlocks = new Set<string>();
    for (const row of rawBlockRows) {
      if (!row.blockId || seenBlocks.has(row.blockId)) continue;
      seenBlocks.add(row.blockId);
      const hpath = row.hpath ?? "";
      if (this.isExcludedQuestionHPath(hpath, cleanRoot)) continue;
      validBlocks.push({
        blockId: row.blockId,
        rootId: row.rootId ?? "",
        content: row.content ?? "",
        markdown: row.markdown ?? "",
        hpath,
      });
    }
    if (validBlocks.length === 0) return [];
    // 2. 仅按 validBlockIds 拉取 custom-exam-* 属性行（零 content / markdown 重复传输）
    const attrRows = await this.fetchAttrsForBlocks(
      validBlocks.map((b) => b.blockId),
      reqKey,
    );
    return this.hydrateQuestionBlocks(validBlocks, attrRows);
  }

  /** 按条件精准下推查询题目（避免生态桥接 queryQuestions 全库扫描） */
  async queryQuestionsTargeted(
    scopes: QuestionQueryScope[],
    query: TargetedQuestionQuery,
  ): Promise<TargetedQuestionResult> {
    if (!scopes.length) return { total: 0, items: [] };
    const cleanRoots = scopes.map((s) => (s.rootHPath ? s.rootHPath.replace(/\/+$/, "") : ""));
    const scopeWhere = scopes
      .map((s, idx) => {
        const box = escapeSql(s.notebookId);
        const root = cleanRoots[idx];
        return root
          ? `(box='${box}' AND type='d' AND (hpath='${escapeSql(root)}' OR hpath LIKE '${escapeSqlLike(root)}/%' ESCAPE '\\'))`
          : `(box='${box}' AND type='d')`;
      })
      .join(" OR ");

    const filters: string[] = [];
    if (query.ids && query.ids.length > 0) {
      const idList = query.ids.map((id) => `'${escapeSql(id)}'`).join(",");
      filters.push(`idAttr.value IN (${idList})`);
    }
    if (query.type) {
      filters.push(
        `EXISTS (SELECT 1 FROM attributes tA WHERE tA.block_id = b.id AND tA.name = 'custom-exam-type' AND tA.value = '${escapeSql(query.type)}')`,
      );
    }
    const targetKp = query.kp?.trim() ?? "";
    if (targetKp) {
      const escKp = escapeSql(targetKp);
      filters.push(
        `EXISTS (SELECT 1 FROM attributes kA WHERE kA.block_id = b.id AND ((kA.name = 'custom-exam-kp' AND (kA.value = '${escKp}' OR kA.value LIKE '${escapeSqlLike(targetKp)}/%' ESCAPE '\\')) OR (kA.name = 'custom-exam-secondary-kps' AND kA.value LIKE '%${escapeSqlLike(targetKp)}%' ESCAPE '\\')))`,
      );
    }
    const filterSql = filters.length ? ` AND ${filters.join(" AND ")}` : "";
    const candidateRows = await this.sqlPaged<Record<string, string>>(
      `SELECT b.id AS blockId, b.root_id AS rootId, b.hpath AS hpath, idAttr.value AS qid
       FROM blocks b
       JOIN attributes idAttr ON idAttr.block_id = b.id AND idAttr.name = 'custom-exam-id'
       WHERE b.root_id IN (SELECT id FROM blocks WHERE ${scopeWhere})${filterSql}
       ORDER BY b.id`,
      1000,
      { requestKey: `query-targeted:${scopes.length}:${query.type || ""}:${targetKp}` },
    );

    const blocksByQid = new Map<string, string[]>();
    const seenBlock = new Set<string>();
    for (const row of candidateRows) {
      const blockId = row.blockId ?? "";
      const qid = row.qid ?? "";
      if (!blockId || !qid || seenBlock.has(blockId)) continue;
      seenBlock.add(blockId);
      const hpath = row.hpath ?? "";
      const matchedRoot = cleanRoots.find((r) => r && (hpath === r || hpath.startsWith(`${r}/`))) ?? "";
      if (this.isExcludedQuestionHPath(hpath, matchedRoot)) continue;
      const arr = blocksByQid.get(qid);
      if (arr) arr.push(blockId);
      else blocksByQid.set(qid, [blockId]);
    }

    const offset = Math.max(0, query.offset || 0);
    const limit = Math.max(1, Math.min(100, query.limit || 20));
    const uniqueQids = [...blocksByQid.keys()];
    if (uniqueQids.length === 0) return { total: 0, items: [] };

    if (!targetKp) {
      const pageQids = uniqueQids.slice(offset, offset + limit);
      if (pageQids.length === 0) return { total: uniqueQids.length, items: [] };
      const pageBlockIds = pageQids.flatMap((qid) => blocksByQid.get(qid) ?? []);
      const [blockRows, attrRows] = await Promise.all([
        this.fetchBlocksByIds(pageBlockIds, "query-targeted"),
        this.fetchAttrsForBlocks(pageBlockIds, "query-targeted"),
      ]);
      const items = await this.hydrateQuestionBlocks(blockRows, attrRows);
      return { total: uniqueQids.length, items };
    }

    const allBlockIds = uniqueQids.flatMap((qid) => blocksByQid.get(qid) ?? []);
    const [blockRows, attrRows] = await Promise.all([
      this.fetchBlocksByIds(allBlockIds, "query-targeted-kp"),
      this.fetchAttrsForBlocks(allBlockIds, "query-targeted-kp"),
    ]);
    const hydrated = await this.hydrateQuestionBlocks(blockRows, attrRows);
    const matched = hydrated.filter(
      (q) =>
        q.kp === targetKp ||
        q.kp?.startsWith(`${targetKp}/`) ||
        (q.secondaryKps && q.secondaryKps.some((sk) => sk === targetKp || sk.startsWith(`${targetKp}/`))),
    );
    return {
      total: matched.length,
      items: matched.slice(offset, offset + limit),
    };
  }

  /** 章节树数据源（TODO 2.2）：notebook → 文档 → 标题层级；块 hpath 含标题祖先路径，供按章节过滤题目 */
  async docTree(
    notebook: string,
    rootHPath?: string,
  ): Promise<{
    docs: { id: string; title: string; hpath: string }[];
    headings: { id: string; text: string; hpath: string; level: number }[];
  }> {
    const box = escapeSql(notebook);
    const cleanRoot = rootHPath ? rootHPath.replace(/\/+$/, "") : "";
    const hpathFilter = cleanRoot
      ? ` AND (hpath='${escapeSql(cleanRoot)}' OR hpath LIKE '${escapeSqlLike(cleanRoot)}/%' ESCAPE '\\')`
      : "";
    const reqKeySuffix = cleanRoot ? `${notebook}:${cleanRoot}` : notebook;
    // ORDER BY 补 id 破平局：OFFSET 分页需要全序，同名标题的 hpath 可能重复
    const docRows = await this.sqlPaged<Record<string, string>>(
      `SELECT id, content, hpath FROM blocks WHERE box='${box}' AND type='d'${hpathFilter} ORDER BY hpath, id`,
      1000,
      { requestKey: `doc-tree:${reqKeySuffix}` },
    );
    const hRows = await this.sqlPaged<Record<string, string>>(
      `SELECT id, content, hpath, subtype FROM blocks WHERE box='${box}' AND type='h'${hpathFilter} ORDER BY hpath, id`,
      1000,
      { requestKey: `doc-tree:${reqKeySuffix}` },
    );
    return {
      docs: docRows.map((r) => ({ id: String(r.id ?? ""), title: stripSiYuanInlineMarkup(String(r.content ?? "")), hpath: String(r.hpath ?? "") })),
      headings: hRows.map((r) => ({
        id: String(r.id ?? ""),
        text: stripSiYuanInlineMarkup(String(r.content ?? "")),
        hpath: String(r.hpath ?? ""),
        level: parseInt(String(r.subtype ?? "h1").replace("h", ""), 10) || 1,
      })),
    };
  }

  /** 反链聚合：引用了某题块的笔记（refs 表 2026-10-02 实测：block_id=容器块, def_block_id=被引块, root_id=文档） */
  async backlinks(blockId: string): Promise<{ docId: string; title: string; content: string }[]> {
    const rows = await this.sql<Record<string, string>>(
      `SELECT r.root_id AS docId, d.content AS title, r.content AS content
       FROM refs r
       JOIN blocks d ON r.root_id = d.id
       WHERE r.def_block_id = '${escapeSql(blockId)}'
       LIMIT 20`,
    );
    return rows.map((r) => ({
      docId: r.docId ?? "",
      title: stripSiYuanInlineMarkup(String(r.title ?? "")),
      content: stripSiYuanInlineMarkup(String(r.content ?? "")).slice(0, 120),
    }));
  }

  async getBlockAttrs(blockId: string): Promise<Record<string, string>> {
    const r = await this.readPost("/api/attr/getBlockAttrs", { id: blockId }, { requestKey: `block-attrs:${blockId}` });
    return (r.data as Record<string, string>) ?? {};
  }

  /** 块 kramdown 原文（query_embed 的 SQL 只存于此；3.8.5 实测 content 为空） */
  async getBlockKramdown(blockId: string): Promise<string> {
    const r = await this.readPost("/api/block/getBlockKramdown", { id: blockId }, { requestKey: `block-kramdown:${blockId}` });
    return String((r.data as { kramdown?: string } | null)?.kramdown ?? "");
  }

  /** 收藏切换（custom-exam-fav 属性；attributes 表只索引 custom- 前缀，3.8.5 实测） */
  async setExamFav(blockId: string, on: boolean): Promise<void> {
    await this.writePost("/api/attr/setBlockAttrs", { id: blockId, attrs: { "custom-exam-fav": on ? "1" : "" } });
  }

  /** 批量编辑写属性（43-06）：exam-* 裸名 → custom-exam-* 全名；已带 custom-exam- 前缀时避免重复叠加；空值写 ""（内核语义=清除） */
  async setExamAttrs(blockId: string, attrs: Record<string, string>): Promise<void> {
    const full: Record<string, string> = {};
    for (const [k, v] of Object.entries(attrs)) {
      const normalized = k.startsWith("custom-exam-")
        ? k
        : `custom-${k.startsWith("exam-") ? k : `exam-${k}`}`;
      full[normalized] = v;
    }
    await this.writePost("/api/attr/setBlockAttrs", { id: blockId, attrs: full });
  }

  /** 删除单个块（12 组批次回滚用；真实宿主行为待 preflight/冒烟复核） */
  async removeBlock(blockId: string): Promise<void> {
    const r = await this.writePost("/api/block/deleteBlock", { id: blockId });
    if (r && typeof r.code === "number" && r.code !== 0) {
      throw new KernelError("fatal", "/api/block/deleteBlock", r.msg || `code ${r.code}`, undefined, r.code);
    }
  }

  async deleteBlock(blockId: string): Promise<void> {
    await this.removeBlock(blockId);
  }

  /** 整块替换（题目编辑 43-01 lite）：超级块 markdown 全量重写，exam-id IAL 不变即身份不变；
   *  写后读回核验由调用方（app.updateQuestionContent）负责 */
  async updateBlock(blockId: string, markdown: string): Promise<void> {
    await this.writePost("/api/block/updateBlock", { dataType: "markdown", data: markdown, id: blockId });
  }

  async getDueCards(deckId: string): Promise<unknown[]> {
    if (this.v2StateCache === "Active") {
      return this.getV2DueCards(deckId);
    }
    try {
      // 3.8.5 实测：data 为 { cards: [...], unreviewedCount } 包裹对象
      const r = await this.readPost("/api/riff/getRiffDueCards", { deckID: deckId, reviewedCards: [] }, { requestKey: `riff-due:${deckId}` });
      const cards = (r.data as { cards?: unknown[] } | null)?.cards;
      return Array.isArray(cards) ? cards : [];
    } catch (err) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        return this.getV2DueCards(deckId);
      }
      throw err;
    }
  }

  private async getV2DueCards(deckId: string): Promise<{ cardID: string; blockID: string }[]> {
    const now = Date.now();
    const PAGE_SIZE = 500;
    const MAX_TOTAL = 10_000;
    const baseOptions = {
      now,
      includeInactive: false,
      includeSuspended: false,
      includeBuried: false,
      includePaused: false,
      returnCards: true,
    };
    // 3.9.0 的 queryCards 过滤字段白名单没有 reviewSetID，卡包范围必须走 previewReviewSet；
    // 否则整条查询会报 unsupported flashcard query field，考试拿不到任何到期卡。
    // 3.9.0 的 flashcardSearchSortColumns 只接受 due/reps/interval/difficulty/stability/
    // createdAt/priority，且 groupBySource 与 sortBy 互斥（kernel/flashcard/query_sql.go:
    // 165-181）。同时传会被拒为 unsupported flashcard card sort，故这里不传 groupBySource，
    // 到期过滤与排序全部在客户端完成。
    const requestDuePage = (options: Record<string, unknown>, pageOffset: number) => deckId
      ? this.readPost("/api/flashcard/previewReviewSet", { reviewSetID: deckId, options }, { requestKey: `v2-due:${deckId}:${pageOffset}`, silent: true })
      : this.readPost("/api/flashcard/queryCards", { options }, { requestKey: `v2-due::${pageOffset}`, silent: true });
    const rawItems: any[] = [];
    let offset = 0;
    let useSort = true;
    let warnedSort = false;
    while (rawItems.length < MAX_TOTAL) {
      let r: { code: number; msg: string; data: unknown };
      try {
        r = await requestDuePage({
          ...baseOptions,
          limit: PAGE_SIZE,
          offset,
          ...(useSort ? { sortBy: V2_DUE_SORT_BY } : {}),
        }, offset);
      } catch (err) {
        // 仅对“排序枚举不被接受”做一次无 sortBy 降级；其它错误保持原语义上抛。
        if (useSort && err instanceof KernelError && V2_CARD_SORT_REJECTED_RE.test(err.message)) {
          if (!warnedSort) {
            console.warn(`[LvExam] 思源内核拒绝了 V2 到期卡排序参数（sortBy=${V2_DUE_SORT_BY}），已改为无排序参数重试，并按客户端到期时间排序。`);
            warnedSort = true;
          }
          useSort = false;
          continue;
        }
        console.warn(`[LvExam] V2 到期卡查询失败，本次按无到期卡降级：${err instanceof Error ? err.message : String(err)}`);
        throw err;
      }
      const pageItems = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
        ? ((r.data as { cards: any[] }).cards)
        : [];
      if (!pageItems.length) break;
      rawItems.push(...pageItems);
      // 满页才继续翻页；不足一页即已到末页，同时用 MAX_TOTAL 兜底防内核忽略 offset 时死循环。
      if (pageItems.length < PAGE_SIZE) break;
      offset += pageItems.length;
    }
    const entries: { cardID: string; blockID: string; dueMs: number }[] = [];
    const unresolved = new Set<string>();
    for (const item of rawItems) {
      const card = item?.card ?? item;
      const rs = item?.reviewState;
      if (rs?.suspended) continue;
      if (typeof rs?.buriedUntil === "number" && rs.buriedUntil > now) continue;
      const dueMs = typeof rs?.due === "number" ? rs.due : Number(rs?.due);
      const isDue = String(rs?.state ?? "").toLowerCase() === "new" || !Number.isFinite(dueMs) || dueMs <= now;
      if (!isDue) continue;
      const cardID = String(card?.id ?? "");
      if (!cardID) continue;
      const source = (item?.source ?? null) as Record<string, unknown> | null;
      /* 与 listFlashcardV2SourceBlockIDs 同序：来源块优先，其次 primaryRefID/blockID；
         缺失时不能退回 V2 Source UUID（cardID 并非块 ID）。 */
      const blockID = String(
        item?.sourceBlockID ?? item?.primaryRefID ?? source?.primaryRefID
        ?? item?.blockID ?? card?.blockID ?? "",
      ).trim();
      if (typeof rs?.stateRevisionID === "string" && rs.stateRevisionID) {
        this.cacheV2CardRevision(cardID, rs.stateRevisionID);
      }
      entries.push({ cardID, blockID: SIYUAN_BLOCK_ID_RE.test(blockID) ? blockID : "", dueMs: Number.isFinite(dueMs) ? dueMs : 0 });
      if (!SIYUAN_BLOCK_ID_RE.test(blockID)) unresolved.add(cardID);
    }
    if (unresolved.size > 0) {
      // 3.9.0 的 previewReviewSet 不回 sourceBlockID（api/flashcard_contract.go 只在
      // queryCards 转化该字段）；用 orderedCardIDs 反查一次，否则到期卡永远配不到题目块。
      const resolved = await this.lookupV2SourceBlockIDs([...unresolved], now);
      for (const entry of entries) {
        if (!entry.blockID) entry.blockID = resolved.get(entry.cardID) ?? "";
      }
    }
    // 客户端完成到期排序（due 升序，同 due 按 cardID），不依赖内核对 sortBy 的支持。
    entries.sort((a, b) => (a.dueMs - b.dueMs) || a.cardID.localeCompare(b.cardID));
    return entries
      .filter((entry) => entry.blockID && SIYUAN_BLOCK_ID_RE.test(entry.blockID))
      .map(({ cardID, blockID }) => ({ cardID, blockID }));
  }

  /** 3.9.0 previewReviewSet 不返回来源块 ID：按 orderedCardIDs 调 queryCards 反查。
   *  `orderedCardIDs` 按 100 分片（对齐闪卡 src/api/v2-adapter.ts:150），防大卡库单次上限丢卡。
   *  失败默认只降级为“这些卡无法定位到题目块”，不阻断其余到期卡；
   *  写回路径传 throwOnError，让“确实没有卡”与“查询失败”可区分，避免空 Map 被当成未转卡静默跳过。 */
  private async lookupV2SourceBlockIDs(
    cardIDs: string[],
    now: number,
    options: { throwOnError?: boolean } = {},
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const want = [...new Set(cardIDs.map((id) => String(id ?? "").trim()).filter(Boolean))];
    if (!want.length) return map;
    const chunkTotal = Math.ceil(want.length / V2_CARD_LOOKUP_CHUNK_SIZE);
    for (let offset = 0; offset < want.length; offset += V2_CARD_LOOKUP_CHUNK_SIZE) {
      const chunk = want.slice(offset, offset + V2_CARD_LOOKUP_CHUNK_SIZE);
      try {
        const r = await this.readPost("/api/flashcard/queryCards", {
          options: {
            now,
            includeInactive: true,
            includeSuspended: true,
            includeBuried: true,
            includePaused: true,
            includeConflicts: true,
            groupBySource: false,
            orderedCardIDs: chunk,
            limit: chunk.length,
            offset: 0,
            returnCards: true,
          },
        }, { retries: 0, silent: true });
        const items = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
          ? ((r.data as { cards: any[] }).cards)
          : [];
        for (const item of items) {
          const card = item?.card ?? item;
          const cardID = String(card?.id ?? "");
          const blockID = String(item?.sourceBlockID ?? item?.primaryRefID ?? item?.blockID ?? card?.blockID ?? "").trim();
          if (cardID && blockID && SIYUAN_BLOCK_ID_RE.test(blockID)) map.set(cardID, blockID);
        }
      } catch (err) {
        if (options.throwOnError) throw err;
        console.warn(
          `[LvExam] V2 到期卡的来源块反查失败（第 ${Math.floor(offset / V2_CARD_LOOKUP_CHUNK_SIZE) + 1}/${chunkTotal} 片），无法定位的卡片已跳过：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return map;
  }

  async createRiffDeck(name: string): Promise<string> {
    if (this.v2StateCache === "Active") {
      return this.createV2ReviewSet(name);
    }
    try {
      // 3.8.5 实测：data 为 { id, name, size, ... } 对象（旧版为裸 id 字符串，双形态兼容）
      const r = await this.writePost("/api/riff/createRiffDeck", { name });
      const d = r.data as unknown;
      return typeof d === "string" ? d : String((d as { id?: string } | null)?.id ?? "");
    } catch (err) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        return this.createV2ReviewSet(name);
      }
      throw err;
    }
  }

  private async createV2ReviewSet(name: string): Promise<string> {
    // 3.9.0 没有 /api/flashcard/saveEntity；复习集与其它 V2 实体统一走 mutateEntities。
    const entityID = this.makeV2OpId();
    const now = Date.now();
    const r = await this.writePost("/api/flashcard/mutateEntities", {
      operationID: this.makeV2OpId(),
      mutations: [{
        entityType: "reviewSet",
        entityID,
        requireAbsent: true,
        updatedAt: now,
        deleted: false,
        payload: {
          id: entityID,
          name,
          order: { mode: "priorityDue" },
          newLimit: 20,
          reviewLimit: 100,
          defaultReviewMode: "normal",
        },
      }],
    });
    const d = r.data as { revisions?: Array<{ entityID?: string }>; entityID?: string } | null;
    const id = String(d?.revisions?.[0]?.entityID ?? d?.entityID ?? entityID);
    if (!id) throw new Error("V2 mutateEntities 未返回有效卡包 ID");
    return id;
  }

  async addRiffCards(deckId: string, blockIds: string[]): Promise<void> {
    if (!blockIds.length) return;
    if (this.v2StateCache === "Active") {
      await this.addV2Cards(deckId, blockIds);
      return;
    }
    try {
      await this.writePost("/api/riff/addRiffCards", { deckID: deckId, blockIDs: blockIds });
    } catch (err) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        await this.addV2Cards(deckId, blockIds);
        return;
      }
      throw err;
    }
  }

  private async addV2Cards(deckId: string, blockIds: string[]): Promise<void> {
    // 3.9.0 契约为 createQuickSources {operationID, blockIDs, createdAt}（createdAt 必填）；
    // 卡包归属不在创建请求里，必须随后用 setReviewSetMemberships {cardIDs, mode} 写入。
    const createRes = await this.writePost("/api/flashcard/createQuickSources", {
      operationID: this.makeV2OpId(),
      blockIDs: blockIds,
      createdAt: Date.now(),
    });
    const created = createRes.data as { cardIDs?: unknown[]; sourceIDs?: unknown[] } | null;
    const cardIDs = Array.isArray(created?.cardIDs)
      ? [...new Set(created.cardIDs.map((id) => String(id ?? "").trim()).filter(Boolean))]
      : [];
    // 混合批次：createQuickSources 只回“新建”卡 ID，批次里已有 V2 卡的块会缺失；
    // 必须始终按块反查并合并全部同源卡，否则已有卡/同源多卡会被静默漏出卡包。
    const existingByBlock = await this.getV2CardIDsByBlockIDsMulti(blockIds).catch(() => new Map<string, string[]>());
    const resolvedCardIDs = [...new Set([...cardIDs, ...[...existingByBlock.values()].flat()])];
    if (deckId && resolvedCardIDs.length > 0) {
      await this.writePost("/api/flashcard/setReviewSetMemberships", {
        operationID: this.makeV2OpId(),
        reviewSetID: deckId,
        cardIDs: resolvedCardIDs,
        mode: "include",
        changedAt: Date.now(),
      });
    }
  }

  async getRiffDecks(): Promise<{ id: string; name: string }[]> {
    if (this.v2StateCache === "Active") {
      return this.getV2ReviewSets();
    }
    try {
      const r = await this.readPost("/api/riff/getRiffDecks", {}, { requestKey: "riff-decks" });
      const arr = Array.isArray(r.data) ? (r.data as { id: string; name: string }[]) : [];
      if (arr.length > 0) return arr.map((d) => ({ id: d.id, name: d.name }));
      if ((await this.detectFlashcardV2State()) === "Active") {
        const v2Sets = await this.getV2ReviewSets();
        if (v2Sets.length > 0) return v2Sets;
      }
      return [];
    } catch (err) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        return this.getV2ReviewSets();
      }
      throw err;
    }
  }

  private async getV2ReviewSets(): Promise<{ id: string; name: string }[]> {
    const r = await this.readPost("/api/flashcard/listEntities", {
      entityType: "reviewSet",
      options: { limit: 500, offset: 0 },
    }, { requestKey: "v2-review-sets" });
    const entities = (r.data as { entities?: Array<{ entityID?: string; deleted?: boolean; payload?: { id?: string; name?: string } }> } | null)?.entities ?? [];
    return entities
      .filter((e) => !e?.deleted)
      .map((e) => {
        const id = String(e.entityID || e.payload?.id || "");
        const name = String(e.payload?.name ?? id);
        return { id, name };
      })
      .filter((d) => Boolean(d.id));
  }

  /** 块 → 卡 ID 映射（转卡后的评级入口）
   *  3.8.5 实测：getRiffCardsByBlockIDs 返回 data.blocks[]（riffCardID 字段，索引可能滞后为空）；
   *  回退源 getRiffDueCards(deckID) → data.cards[]（{cardID, blockID}，新卡必在）；3.9+ 自动回退 V2 queryCards */
  async getCardIDsByBlockIDs(blockIds: string[], deckId?: string): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (!blockIds.length) return map;
    if (this.v2StateCache === "Active") {
      return this.getV2CardIDsByBlockIDs(blockIds, deckId);
    }
    const want = new Set(blockIds);
    let riffFailed = false;
    try {
      const r = await this.readPost("/api/riff/getRiffCardsByBlockIDs", { blockIDs: blockIds });
      const blocks = (r.data as { blocks?: { id?: string; riffCardID?: string }[] } | null)?.blocks ?? [];
      for (const b of blocks) {
        if (b.id && b.riffCardID && want.has(b.id)) map.set(b.id, b.riffCardID);
      }
    } catch {
      riffFailed = true;
      /* 回退 due 卡或 V2 */
    }
    if (map.size < blockIds.length && deckId) {
      try {
        const r = await this.readPost("/api/riff/getRiffDueCards", { deckID: deckId, reviewedCards: [] }, { requestKey: `riff-due:${deckId}` });
        for (const c of (r.data as { cards?: { cardID?: string; blockID?: string }[] } | null)?.cards ?? []) {
          if (c.cardID && c.blockID && want.has(c.blockID) && !map.has(c.blockID)) map.set(c.blockID, c.cardID);
        }
      } catch {
        riffFailed = true;
      }
    }
    if (map.size < blockIds.length && (riffFailed || map.size === 0)) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        const v2Map = await this.getV2CardIDsByBlockIDs(blockIds, deckId);
        for (const [k, v] of v2Map) {
          if (!map.has(k)) map.set(k, v);
        }
      }
    }
    return map;
  }

  private async getV2CardIDsByBlockIDs(blockIds: string[], deckId?: string): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (!blockIds.length) return map;
    const want = new Set(blockIds);
    const pageSize = 500;
    const maxPages = 20;
    const now = Date.now();
    const unresolved: string[] = [];
    const unresolvedSeen = new Set<string>();
    // 同 getV2DueCards：卡包范围走 previewReviewSet，queryCards 不支持 reviewSetID 过滤字段。
    // 内核 limit 上限 500 且不分页会漏掉 >500 张卡；按需翻页，命中所有目标块后提前结束。
    for (let page = 0; page < maxPages; page += 1) {
      const options = {
        now,
        includeInactive: false,
        includeSuspended: true,
        includeBuried: true,
        includePaused: true,
        groupBySource: true,
        limit: pageSize,
        offset: page * pageSize,
        returnCards: true,
      };
      const r = deckId
        ? await this.readPost("/api/flashcard/previewReviewSet", { reviewSetID: deckId, options })
        : await this.readPost("/api/flashcard/queryCards", { options });
      const items = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
        ? ((r.data as { cards: any[] }).cards)
        : [];
      for (const item of items) {
        const card = item?.card ?? item;
        const rs = item?.reviewState;
        const source = (item?.source ?? null) as Record<string, unknown> | null;
        const cardID = String(card?.id ?? "");
        if (!cardID) continue;
        const blockID = String(
          item?.sourceBlockID ?? item?.primaryRefID ?? source?.primaryRefID
          ?? item?.blockID ?? card?.blockID ?? "",
        ).trim();
        if (blockID && SIYUAN_BLOCK_ID_RE.test(blockID)) {
          if (want.has(blockID) && !map.has(blockID)) {
            if (typeof rs?.stateRevisionID === "string" && rs.stateRevisionID) {
              this.cacheV2CardRevision(cardID, rs.stateRevisionID);
            }
            map.set(blockID, cardID);
          }
        } else if (!unresolvedSeen.has(cardID)) {
          // 3.9.0 的 previewReviewSet 不回 sourceBlockID（api/flashcard_contract.go
          // 只在 queryCards 转化该字段）；先记下待反查的 cardID。
          unresolvedSeen.add(cardID);
          unresolved.push(cardID);
        }
      }
      if (unresolved.length > 0 && map.size < want.size) {
        // 复用 getV2DueCards 的 orderedCardIDs 反查（内部按 100 分片）。
        // throwOnError：反查失败必须上抛，空 Map 不能被调用方当成“该题未转卡”而静默跳过自评回写。
        // 每页即时反查并清空，命中目标块即可提前结束，避免大卡库攒到 1 万张再连发上百次查询。
        const resolved = await this.lookupV2SourceBlockIDs(unresolved, now, { throwOnError: true });
        for (const [cardID, blockID] of resolved) {
          if (want.has(blockID) && !map.has(blockID)) map.set(blockID, cardID);
        }
        unresolved.length = 0;
      }
      if (items.length < pageSize || map.size >= want.size) break;
    }
    return map;
  }

  /** 一对多变体：同一源块可能生成多张 V2 卡（正反向/挖空组），
   *  入卡包时必须把同源全部卡 ID 都纳入 setReviewSetMemberships，
   *  不能像 getV2CardIDsByBlockIDs 那样每个块只保留第一张。 */
  private async getV2CardIDsByBlockIDsMulti(blockIds: string[], deckId?: string): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (!blockIds.length) return map;
    const want = new Set(blockIds);
    const seen = new Set<string>();
    const pageSize = 500;
    const maxPages = 20;
    for (let page = 0; page < maxPages; page += 1) {
      const options = {
        now: Date.now(),
        includeInactive: false,
        includeSuspended: true,
        includeBuried: true,
        includePaused: true,
        groupBySource: true,
        limit: pageSize,
        offset: page * pageSize,
        returnCards: true,
      };
      const r = deckId
        ? await this.readPost("/api/flashcard/previewReviewSet", { reviewSetID: deckId, options })
        : await this.readPost("/api/flashcard/queryCards", { options });
      const items = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
        ? ((r.data as { cards: any[] }).cards)
        : [];
      for (const item of items) {
        const card = item?.card ?? item;
        const rs = item?.reviewState;
        const source = (item?.source ?? null) as Record<string, unknown> | null;
        const cardID = String(card?.id ?? "");
        const blockID = String(
          item?.sourceBlockID ?? item?.primaryRefID ?? source?.primaryRefID
          ?? item?.blockID ?? card?.blockID ?? "",
        ).trim();
        if (!cardID || !blockID || !SIYUAN_BLOCK_ID_RE.test(blockID) || !want.has(blockID) || seen.has(cardID)) continue;
        seen.add(cardID);
        const list = map.get(blockID) ?? [];
        list.push(cardID);
        map.set(blockID, list);
        if (typeof rs?.stateRevisionID === "string" && rs.stateRevisionID) {
          this.cacheV2CardRevision(cardID, rs.stateRevisionID);
        }
      }
      // groupBySource 按卡源分页、返回整组卡片，items.length 不必然等于 limit；
      // 只有空页才代表分页结束，避免漏掉同源后续卡。
      if (items.length === 0) break;
    }
    return map;
  }

  /** 3.9+ V2：列出"已制卡"的源块 ID（只读、有界、去重）。
   *  V2 激活后内核不再写 `custom-riff-decks` 块属性（kernel/model/flashcard.go:1110-1130），
   *  旧 SQL 只能看到迁移前的存量卡；导入闪卡题、导出/同步快照统一用它补齐 3.9 之后新增的卡片。
   *  Legacy / 未激活 / 端点异常返回空数组，调用方继续走旧 SQL 口径。 */
  async listFlashcardV2SourceBlockIDs(limit = 200): Promise<string[]> {
    if ((await this.detectFlashcardV2State()) !== "Active") return [];
    const cap = Math.max(1, Math.min(500, Math.floor(limit) || 200));
    const pageSize = Math.min(100, cap);
    const maxPages = Math.ceil(cap / pageSize) + 1;
    const ids: string[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= maxPages && ids.length < cap; page += 1) {
      let items: unknown[];
      try {
        // 查询字段白名单不含 reviewSetID（kernel/flashcard/query.go:66-95），这里按全局分页，
        // 只取卡片来源块，不做卡包过滤。
        const r = await this.readPost("/api/flashcard/queryCards", {
          options: {
            now: Date.now(),
            includeInactive: false,
            includeSuspended: true,
            includeBuried: true,
            includePaused: true,
            groupBySource: true,
            limit: pageSize,
            offset: (page - 1) * pageSize,
            returnCards: true,
          },
        }, { requestKey: "v2-source-block-ids" });
        items = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
          ? ((r.data as { cards: unknown[] }).cards)
          : [];
      } catch {
        // V2 查询失败不阻断导入：保留已验证的存量卡结果。
        break;
      }
      for (const item of items as Array<Record<string, unknown>>) {
        const card = (item?.card ?? item) as Record<string, unknown>;
        const source = (item?.source ?? null) as Record<string, unknown> | null;
        // 与闪卡 src/core/v2-face-renderer.ts:resolveV2BlockID 同序：来源块优先，其次 primaryRefID/blockID。
        const blockID = String(
          item?.sourceBlockID ?? item?.primaryRefID ?? source?.primaryRefID
          ?? item?.blockID ?? card?.blockID ?? card?.sourceID ?? "",
        ).trim();
        if (!SIYUAN_BLOCK_ID_RE.test(blockID) || seen.has(blockID)) continue;
        seen.add(blockID);
        ids.push(blockID);
        if (ids.length >= cap) break;
      }
      if (items.length < pageSize) break;
    }
    return ids;
  }

  /** 39-01：rating 取值与 github.com/siyuan-note/riff 的 Rating 常量对齐（Again=1…Easy=4）。
   *  3.9+ V2 自动回退 /api/flashcard/reviewCard。 */
  async reviewRiffCard(cardId: string, deckId: string, rating: 1 | 2 | 3 | 4): Promise<void> {
    if (this.v2StateCache === "Active") {
      await this.reviewV2Card(cardId, deckId, rating);
      return;
    }
    try {
      await this.writePost("/api/riff/reviewRiffCard", { cardID: cardId, deckID: deckId, rating, reviewedCards: [] });
    } catch (err) {
      if ((await this.detectFlashcardV2State()) === "Active") {
        await this.reviewV2Card(cardId, deckId, rating);
        return;
      }
      throw err;
    }
  }

  /** 缓存未命中时按 cardId 反查一次最新 stateRevisionID。
   *  典型场景：冷启动后直接评级、或缓存条目被 2000 上限淘汰。
   *  查询失败不阻断评级：仍按空 revision 发送，由内核按无并发冲突处理。 */
  private async fetchV2CardRevision(cardId: string): Promise<string> {
    if (!cardId) return "";
    try {
      const r = await this.readPost("/api/flashcard/queryCards", {
        options: {
          now: Date.now(),
          includeInactive: true,
          includeSuspended: true,
          includeBuried: true,
          includePaused: true,
          includeConflicts: true,
          groupBySource: false,
          orderedCardIDs: [cardId],
          limit: 1,
          offset: 0,
          returnCards: true,
        },
      }, { requestKey: `v2-card-revision:${cardId}`, retries: 0 });
      const items = Array.isArray((r.data as { cards?: unknown[] } | null)?.cards)
        ? ((r.data as { cards: any[] }).cards)
        : [];
      for (const item of items) {
        const card = item?.card ?? item;
        const id = String(card?.id ?? item?.cardID ?? "");
        const rev = String(item?.reviewState?.stateRevisionID ?? "");
        if (id === cardId && rev) {
          this.cacheV2CardRevision(cardId, rev);
          return rev;
        }
      }
    } catch {
      /* 反查失败保持空 revision，不阻断本次评级 */
    }
    return "";
  }

  /** 3.9 V2 评分必须挂在 study session 上（review.go:485-486）。
   *  用显式 `cardIDs` 起一个单卡会话，取会话卡的 stateRevisionID，
   *  评分成功后 finishSession(completed)，失败则 abandoned 清理。
   *  会话被内核判定失效时自动重建一次再评，仍失败抛中文可重试错误。 */
  private async reviewV2Card(cardId: string, deckId: string, rating: 1 | 2 | 3 | 4): Promise<void> {
    const ratingNames: Record<1 | 2 | 3 | 4, "again" | "hard" | "good" | "easy"> = {
      1: "again",
      2: "hard",
      3: "good",
      4: "easy",
    };
    let session: { sessionID: string; stateRevisionID: string } | null = null;

    const submit = async (reviewedAt: number): Promise<void> => {
      if (!session) throw new FlashcardStudySessionError(FLASHCARD_SESSION_RETRY_NOTE);
      const startOfDay = new Date(reviewedAt);
      startOfDay.setHours(0, 0, 0, 0);
      const reviewDayStart = startOfDay.getTime();
      const reviewDayEnd = reviewDayStart + 86_400_000;
      const stateRevisionID =
        session.stateRevisionID || this.v2CardRevisionByCardId.get(cardId) || (await this.fetchV2CardRevision(cardId));
      const res = await this.writePost("/api/flashcard/reviewCard", {
        operationID: this.makeV2OpId(),
        cardID: cardId,
        stateRevisionID,
        rating: ratingNames[rating],
        reviewedAt,
        reviewDayStart,
        reviewDayEnd,
        buryUntil: reviewDayEnd,
        sessionID: session.sessionID,
        reviewSetID: deckId || undefined,
        reviewMode: "normal",
      });
      const nextRev = String((res.data as { reviewState?: { stateRevisionID?: string }; stateRevisionID?: string } | null)?.reviewState?.stateRevisionID
        ?? (res.data as { stateRevisionID?: string } | null)?.stateRevisionID ?? "");
      if (nextRev) {
        this.cacheV2CardRevision(cardId, nextRev);
      }
    };

    try {
      session = await this.startV2CardStudySession(cardId, deckId, Date.now());
      await submit(Date.now());
    } catch (err) {
      const hadSession = session !== null;
      if (session) {
        await this.finishV2StudySession(session.sessionID, "abandoned");
        session = null;
      }
      if (!hadSession || !isV2StudySessionRejection(err)) throw err;
      // 会话丢失/失效/快照不匹配：重建一次再评（不把会话问题当成 not-a-card）。
      try {
        session = await this.startV2CardStudySession(cardId, deckId, Date.now());
        await submit(Date.now());
      } catch (retryErr) {
        if (session) await this.finishV2StudySession(session.sessionID, "abandoned");
        throw retryErr instanceof FlashcardStudySessionError
          ? retryErr
          : new FlashcardStudySessionError(FLASHCARD_SESSION_RETRY_NOTE, retryErr);
      }
    }
    if (session) await this.finishV2StudySession(session.sessionID, "completed");
  }

  /** 建一个只含目标卡片的 normal 会话。3.9 的 startSession 支持显式 `cardIDs`，
   *  并把命中的卡写入 `sessionCards[]`（含当时 stateRevisionID）。 */
  private async startV2CardStudySession(
    cardId: string,
    deckId: string,
    now: number,
  ): Promise<{ sessionID: string; stateRevisionID: string }> {
    const sessionID = this.makeV2OpId();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const reviewDayStart = startOfDay.getTime();
    let res: { data: unknown };
    try {
      res = await this.writePost("/api/flashcard/startSession", {
        operationID: this.makeV2OpId(),
        sessionID,
        now,
        reviewDayStart,
        reviewDayEnd: reviewDayStart + 86_400_000,
        reviewMode: "normal",
        includeBuried: false,
        includeSuspended: false,
        includePaused: false,
        ...(deckId ? { reviewSetID: deckId } : {}),
        cardIDs: [cardId],
        newLimit: 1000,
        reviewLimit: 1000,
      });
    } catch (err) {
      throw new FlashcardStudySessionError(
        "3.9 内核未能建立本次闪卡复习会话；本次自评已记录但未写回复习计划，可稍后重试。",
        err,
      );
    }
    const data = res.data as {
      session?: { id?: string };
      sessionCards?: Array<{ cardID?: string; stateRevisionID?: string }>;
    } | null;
    const id = String(data?.session?.id ?? sessionID);
    const sessionCards = Array.isArray(data?.sessionCards) ? data.sessionCards : [];
    const sessionCard = sessionCards.find((item) => String(item?.cardID ?? "") === cardId);
    if (!sessionCard) {
      await this.finishV2StudySession(id, "abandoned");
      throw new FlashcardStudySessionError(
        "该题卡片当前未进入 3.9 到期复习队列（未到复习时间，或被每日新卡/复习上限截断）；本次自评已记录但未写回复习计划，可稍后重试。",
      );
    }
    const stateRevisionID = String(sessionCard.stateRevisionID ?? "");
    if (stateRevisionID) this.cacheV2CardRevision(cardId, stateRevisionID);
    return { sessionID: id, stateRevisionID };
  }

  /** 结束会话属于旁路清理：失败不覆盖本次评分结果。 */
  private async finishV2StudySession(sessionID: string, status: "completed" | "abandoned"): Promise<void> {
    if (!sessionID) return;
    try {
      await this.writePost("/api/flashcard/finishSession", {
        operationID: this.makeV2OpId(),
        sessionID,
        status,
        endedAt: Date.now(),
      });
    } catch {
      /* 会话清理失败不影响已完成的评分 */
    }
  }

  /** 思源原生图片 OCR（/api/asset/ocr） */
  async assetOcr(
    path: string,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<{ text: string; ocrJSON: Array<Record<string, string> | null> | null }> {
    const r = await this.readPost("/api/asset/ocr", { path }, {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
    });
    const data = (r.data as { text?: string; ocrJSON?: Array<Record<string, string> | null> }) ?? {};
    return {
      text: data.text ?? "",
      ocrJSON: data.ocrJSON ?? null,
    };
  }

  /** 获取思源已缓存的图片 OCR 文本（/api/asset/getImageOCRText） */
  async getImageOcrText(path: string): Promise<string> {
    const r = await this.readPost("/api/asset/getImageOCRText", { path });
    return String((r.data as { text?: string })?.text ?? "");
  }

  /** 更新保存图片的 OCR 文本缓存（/api/asset/setImageOCRText） */
  async setImageOcrText(path: string, text: string): Promise<void> {
    await this.writePost("/api/asset/setImageOCRText", { path, text });
  }

  /** 上传文件至思源 assets 目录（/api/asset/upload） */
  async uploadAsset(
    file: Blob,
    filename = "question.png",
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<string> {
    if (!this.t.postForm) throw new KernelError("fatal", "/api/asset/upload", "当前 transport 不支持文件上传");
    const fd = new FormData();
    fd.append("assetsDirPath", "/assets/");
    fd.append("file[]", file, filename);
    const r = await this.t.postForm("/api/asset/upload", fd, filename, {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
      affectsConnection: false,
    });
    const succMap = (r.data as { succMap?: Record<string, string> })?.succMap ?? {};
    const assetPath = Object.values(succMap)[0];
    if (!assetPath) {
      throw new Error((r as { msg?: string }).msg || "上传文件到思源 assets 失败");
    }
    return assetPath;
  }

  /** 获取工作区文件二进制字节（/api/file/getFile 门面抽象） */
  async getFileBytes(path: string): Promise<Uint8Array | null> {
    const rawPath = path.startsWith("/data") ? path : `/data${path.startsWith("/") ? "" : "/"}${path}`;
    try {
      if (typeof fetch === "function") {
        const res = await fetchWithTimeout("/api/file/getFile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: rawPath }),
        }, 30_000);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        return new Uint8Array(buf);
      }
    } catch {
      return null;
    }
    return null;
  }
}

let invalidReadSignature = 0;
function stableJson(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, item: unknown) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      return Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)));
    });
  } catch {
    // Request payloads are JSON data by contract. Keep request tracking from
    // crashing first so HttpTransport can report the original serialization error.
    return `unserializable:${++invalidReadSignature}`;
  }
}
