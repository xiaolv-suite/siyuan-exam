// ============================================================
// 小驴考试 · 服务桥与跨插件多别名公开 API（Epoch 6 / 47-04 / 48-06）
// 对外提供稳定入口、按需脱敏统计快照与概览。
// 遵循脱敏红线：无题目内容、无 key、无路径。
// ============================================================

import { emitExamEvent } from "./bus";
import type { Question } from "./types";
import type { MockRecord } from "../domain/mockService";

export const LVEXAM_BRIDGE_PROTOCOL = 1;
export const LVEXAM_API_NAME = "LvExam";
export const LVEXAM_API_ALIASES = [
  "LvExam",
  "siyuanExam",
  "xiaolvExam",
  "lvExam",
] as const;

export type LvExamApiAlias = (typeof LVEXAM_API_ALIASES)[number];

export interface LvExamBridgeOverview {
  protocol: number;
  version: string;
  capabilities: readonly string[];
  stats: unknown;
  updatedAt: string;
  examDate?: string;
  examTitle?: string;
}

export interface ExtractToQuizOptions {
  text: string;
  sourceBlockId?: string;
  sourceTitle?: string;
  type?: "cloze" | "single" | "qa";
  bankId?: string;
  silent?: boolean;
  draftOnly?: boolean;
  mode?: "draft" | "interactive" | string;
  openPractice?: boolean;
}

export function isSilentQuizDraftOptions(options: Pick<ExtractToQuizOptions, "silent" | "draftOnly" | "mode" | "openPractice">): boolean {
  return Boolean(
    options.silent === true ||
    options.draftOnly === true ||
    options.mode === "draft" ||
    options.openPractice === false,
  );
}

/**
 * 面向 AI Agent 的三层只读取题协议 (MathBank 规范)
 * - candidate: 极简候选层（仅 ID/摘要/考点/状态，极低 Token 消耗，供粗筛）
 * - teaching: 完整教学层（完整题干/选项/解析/采分点，供备课出题）
 * - evidence: 深度证据链层（含考点依据/素材定位/题族/争议单，供严谨推导核验）
 */
export type AgentQuestionProfile = "candidate" | "teaching" | "evidence";

export interface QueryQuestionsOptions {
  profile?: AgentQuestionProfile;
  bankId?: string;
  kp?: string;
  type?: string;
  limit?: number;
  offset?: number;
  ids?: string[];
}

export interface CandidateQuestionItem {
  id: string;
  type: string;
  stemSummary: string;
  kp?: string;
  difficulty?: number;
  score: number;
  hasAnswer: boolean;
  hasAnalysis: boolean;
  hasRubric: boolean;
  hasOcclusion: boolean;
}

export interface TeachingQuestionItem {
  id: string;
  type: string;
  stem: string;
  options: string[];
  answer: string;
  analysis?: string;
  kp?: string;
  difficulty?: number;
  score: number;
  rubric?: unknown;
  source?: string;
  studyMeta?: unknown;
}

export interface EvidenceQuestionItem extends TeachingQuestionItem {
  secondaryKps?: string[];
  occlusion?: unknown;
  family?: unknown;
  answerSpec?: unknown;
  dispute?: unknown;
  hpath?: string;
  rootId?: string;
  blockId?: string;
}

export interface QueryQuestionsResult {
  profile: AgentQuestionProfile;
  total: number;
  limit: number;
  offset: number;
  truncated: boolean;
  items: (CandidateQuestionItem | TeachingQuestionItem | EvidenceQuestionItem)[];
}

/** 模考成绩只读 DTO：只有成绩元数据，不含题干/答案/知识点/题库路径。 */
export interface LvExamMockScoreSection {
  name: string;
  score: number;
  full: number;
  correct: number;
  total: number;
}

export interface LvExamMockScoreDto {
  /** 蓝图 id */
  id: string;
  /** 本次模考运行 id；旧记录缺失时由桥补稳定的 legacy id */
  runId?: string;
  name: string;
  startedAt: number;
  submittedAt?: number;
  total: number;
  full: number;
  percent: number;
  pass?: boolean;
  /** 科目提示（v1.1 可选字段；管家学业导入用于预选科目，不含题库路径/题干） */
  subjectHint?: string;
  sections?: LvExamMockScoreSection[];
  extraTimeS?: number;
}

export interface LvExamMockScoresOptions {
  /** ms 时间戳；默认最近 365 天 */
  since?: number;
  /** 默认 50，最大 200；超出截断 */
  limit?: number;
}

export interface LvExamMockScoresResult {
  protocol: 1;
  generatedAt: number;
  items: LvExamMockScoreDto[];
}

/** 过滤无效记录、补旧记录稳定 runId、按时间倒序并截断。纯函数，便于契约测试。 */
export function buildMockScoresResult(
  records: readonly MockRecord[],
  options: LvExamMockScoresOptions = {},
  now = Date.now(),
): LvExamMockScoresResult {
  const generatedAt = now;
  const limitRaw = Number(options.limit ?? 50);
  const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));
  const sinceRaw = Number(options.since);
  const since = Number.isFinite(sinceRaw) ? sinceRaw : generatedAt - 365 * 24 * 60 * 60 * 1000;
  const finiteOrUndefined = (value: unknown): number | undefined => {
    if (value === null || value === undefined) return undefined;
    if (typeof value === "string" && value.trim() === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  };
  const items: LvExamMockScoreDto[] = [];
  for (const rec of records) {
    if (!rec || typeof rec !== "object") continue;
    const id = String(rec.id ?? "").trim();
    const startedAt = finiteOrUndefined(rec.startedAt);
    const total = Number(rec.total);
    const full = Number(rec.full);
    if (!id || startedAt === undefined || !Number.isFinite(total) || !Number.isFinite(full)) continue;
    if (full <= 0 || total < 0 || total > full) continue;
    const submittedAt = finiteOrUndefined(rec.submittedAt);
    const at = submittedAt ?? startedAt;
    if (at < since) continue;
    const runId = String(rec.runId ?? "").trim() || `legacy-${id}-${startedAt}`;
    const extraTimeS = finiteOrUndefined(rec.extraTimeS);
    const subjectHint = String(rec.subjectHint ?? "").trim();
    // 一律由 total/full 重算，避免历史坏记录把 0 或非数值 percent 带出；full>0 已在上方保证。
    const percent = Math.round((total / full) * 1000) / 10;
    items.push({
      id,
      runId,
      name: String(rec.name ?? ""),
      startedAt,
      ...(submittedAt !== undefined ? { submittedAt } : {}),
      total,
      full,
      percent,
      ...(typeof rec.pass === "boolean" ? { pass: rec.pass } : {}),
      ...(subjectHint ? { subjectHint } : {}),
      ...(Array.isArray(rec.sections)
        ? {
            sections: rec.sections.map((section) => {
              const secFull = Number(section?.full ?? 0);
              return {
                name: String(section?.name ?? ""),
                score: Number.isFinite(Number(section?.score)) ? Number(section.score) : 0,
                full: Number.isFinite(secFull) && secFull > 0 ? secFull : 0,
                correct: Number.isFinite(Number(section?.correct)) ? Number(section.correct) : 0,
                total: Number.isFinite(Number(section?.total)) ? Number(section.total) : 0,
              };
            }),
          }
        : {}),
      ...(extraTimeS !== undefined ? { extraTimeS } : {}),
    });
  }
  items.sort((a, b) => (b.submittedAt ?? b.startedAt) - (a.submittedAt ?? a.startedAt));
  return { protocol: 1, generatedAt, items: items.slice(0, limit) };
}

/** 按所选层级将题目对象转换为对应返回契约 */
export function formatQuestionByProfile(
  q: Question,
  profile: AgentQuestionProfile = "candidate",
): CandidateQuestionItem | TeachingQuestionItem | EvidenceQuestionItem {
  if (profile === "candidate") {
    const rawStem = (q.stem || "").replace(/<[^>]*>/g, "").trim();
    return {
      id: q.id,
      type: q.type,
      stemSummary: rawStem.slice(0, 40) + (rawStem.length > 40 ? "…" : ""),
      kp: q.kp,
      difficulty: q.difficulty,
      score: q.score || 1,
      hasAnswer: !!q.answer,
      hasAnalysis: !!q.analysis,
      hasRubric: !!q.rubric,
      hasOcclusion: !!q.occlusion,
    };
  }

  const baseTeaching: TeachingQuestionItem = {
    id: q.id,
    type: q.type,
    stem: q.stem,
    options: q.options || [],
    answer: q.answer,
    analysis: q.analysis,
    kp: q.kp,
    difficulty: q.difficulty,
    score: q.score || 1,
    rubric: q.rubric,
    source: q.source,
    studyMeta: q.studyMeta,
  };

  if (profile === "teaching") {
    return baseTeaching;
  }

  return {
    ...baseTeaching,
    secondaryKps: q.secondaryKps,
    occlusion: q.occlusion,
    family: q.family,
    answerSpec: q.answerSpec,
    dispute: q.dispute,
    hpath: q.hpath,
    rootId: q.rootId,
    blockId: q.blockId,
  };
}

export interface ExamBridgeHost {
  version: string;
  openPractice: () => void;
  openWrongbook: () => void;
  openMock: () => void;
  openReport: () => void;
  getStats: () => unknown;
  statsRead: () => Promise<unknown>;
  /** 可选：考期与目标名称（概览/外部生态只读探测使用） */
  getExamOverviewMeta?: () => { examDate?: string; examTitle?: string };
  getMockScores?: (options?: LvExamMockScoresOptions) => Promise<LvExamMockScoresResult> | LvExamMockScoresResult;
  extractToQuiz?: (options: ExtractToQuizOptions) => Promise<boolean> | boolean;
  queryQuestions?: (options: QueryQuestionsOptions) => Promise<QueryQuestionsResult> | QueryQuestionsResult;
  onBridgeDisposed?: () => void;
}

export interface LvExamBridgeApi {
  version: string;
  protocol: number;
  capabilities: readonly string[];
  whenReady: () => Promise<boolean>;
  hasCapability: (name: string) => boolean;
  open: () => void;
  practice: () => void;
  wrongbook: () => void;
  mock: () => void;
  report: () => void;
  extractToQuiz: (options: ExtractToQuizOptions) => Promise<boolean>;
  quickGenerateQuestion?: (options: any) => Promise<boolean>;
  queryQuestions: (options: QueryQuestionsOptions) => Promise<QueryQuestionsResult>;
  stats: () => unknown;
  statsRead: () => Promise<unknown>;
  getMockScores: (options?: LvExamMockScoresOptions) => Promise<LvExamMockScoresResult>;
  getOverview: () => LvExamBridgeOverview;
}

function dispatchExamNavigated(target: "practice" | "wrongbook" | "mock" | "report") {
  try {
    emitExamEvent("open-view", { view: target });
  } catch {
    // 忽略事件发射异常，保证主导航调用不阻断
  }
}

export function buildLvExamBridge(host: ExamBridgeHost): LvExamBridgeApi {
  const capabilities = [
    "open",
    "practice",
    "wrongbook",
    "mock",
    "report",
    "extractToQuiz",
    "queryQuestions",
    "stats",
    "statsRead",
    "getMockScores",
    "whenReady",
    "hasCapability",
    "getOverview",
  ] as const;

  return {
    version: host.version,
    protocol: LVEXAM_BRIDGE_PROTOCOL,
    capabilities,
    whenReady() {
      return Promise.resolve(true);
    },
    hasCapability(name: string) {
      return (capabilities as readonly string[]).includes(name) || name === "quickGenerateQuestion";
    },
    async extractToQuiz(options: ExtractToQuizOptions) {
      if (!options?.text?.trim()) return false;
      const silent = isSilentQuizDraftOptions(options);
      if (!silent) {
        host.openPractice();
      }
      if (typeof host.extractToQuiz === "function") {
        await host.extractToQuiz(options);
      }
      try {
        if (silent) {
          emitExamEvent("quiz-draft-queued", {
            sourceBlockId: options.sourceBlockId,
            sourceTitle: options.sourceTitle,
            type: options.type || "qa",
            bankId: options.bankId,
          });
        } else {
          emitExamEvent("open-creator", {
            text: options.text.trim(),
            sourceBlockId: options.sourceBlockId,
            sourceTitle: options.sourceTitle,
            type: options.type || "qa",
            bankId: options.bankId,
          });
        }
      } catch {
        // 忽略异常保证调用安全
      }
      return true;
    },
    async quickGenerateQuestion(options: any) {
      const opts: ExtractToQuizOptions = {
        text: options?.text || "",
        sourceBlockId: options?.blockId || options?.sourceBlockId || options?.docId,
        sourceTitle: options?.title || options?.sourceTitle,
        type: options?.type || "qa",
        bankId: options?.bankId,
        silent: options?.silent,
        draftOnly: options?.draftOnly,
        mode: options?.mode,
        openPractice: options?.openPractice,
      };
      return this.extractToQuiz(opts);
    },
    async queryQuestions(options: QueryQuestionsOptions) {
      if (typeof host.queryQuestions === "function") {
        return Promise.resolve(host.queryQuestions(options));
      }
      return {
        profile: options.profile || "candidate",
        total: 0,
        limit: options.limit || 20,
        offset: options.offset || 0,
        truncated: false,
        items: [],
      };
    },
    open() {
      host.openPractice();
      dispatchExamNavigated("practice");
    },
    practice() {
      host.openPractice();
      dispatchExamNavigated("practice");
    },
    wrongbook() {
      host.openWrongbook();
      dispatchExamNavigated("wrongbook");
    },
    mock() {
      host.openMock();
      dispatchExamNavigated("mock");
    },
    report() {
      host.openReport();
      dispatchExamNavigated("report");
    },
    stats() {
      return host.getStats();
    },
    statsRead() {
      return host.statsRead();
    },
    async getMockScores(options: LvExamMockScoresOptions = {}) {
      if (typeof host.getMockScores === "function") {
        const result = await host.getMockScores(options);
        if (result && result.protocol === 1 && Array.isArray(result.items)) return result;
      }
      return { protocol: 1, generatedAt: Date.now(), items: [] };
    },
    getOverview() {
      const meta = host.getExamOverviewMeta?.() ?? {};
      const examDate = typeof meta.examDate === "string" ? meta.examDate.trim() : "";
      const examTitle = typeof meta.examTitle === "string" ? meta.examTitle.trim() : "";
      return {
        protocol: LVEXAM_BRIDGE_PROTOCOL,
        version: host.version,
        capabilities,
        stats: host.getStats(),
        updatedAt: new Date().toISOString(),
        ...(examDate ? { examDate } : {}),
        ...(examTitle ? { examTitle } : {}),
      };
    },
  };
}

/**
 * 挂载考试服务桥到 window（多别名 + First-Instance-Wins + 身份校验安全注销）
 */
export function mountLvExamBridge(host: ExamBridgeHost): () => void {
  if (typeof window === "undefined") return () => undefined;
  const w = window as unknown as Record<string, unknown>;

  // 首实例独占保护：主别名已存在时静默跳过
  if (w[LVEXAM_API_NAME]) return () => undefined;

  const bridge = buildLvExamBridge(host);
  const mounted: string[] = [];

  for (const alias of LVEXAM_API_ALIASES) {
    if (!w[alias] || w[alias] === bridge) {
      w[alias] = bridge;
      mounted.push(alias);
    }
  }

  let disposed = false;
  return () => {
    if (disposed || w[LVEXAM_API_NAME] !== bridge) return;
    disposed = true;
    for (const alias of mounted) {
      if (w[alias] === bridge) {
        delete w[alias];
      }
    }
    host.onBridgeDisposed?.();
  };
}
