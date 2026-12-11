// ============================================================
// 加密笔记本准入（SiYuan 3.9 适配）
//
// 背景：3.9 起加密笔记本内统一拒绝闪卡/标签/资源写入（内核直接返回
// `Conf.Language(313)` 或英文错误）。考试会写题库文档、题库属性、闪卡册与
// Riff 卡片，若等到内核报错，用户只看到一句看不懂的系统错误，且批量导入会
// 写成半截。
//
// 本模块只做三件事：
// 1) 归一化笔记本访问标记（encrypted / unlocked / state）；
// 2) 一个可缓存的 gate：笔记本 / 块 → 是否加密（IO 由调用方注入，便于单测）；
// 3) 统一提示文案，避免每个入口各写一套。
//
// 失败策略：取不到笔记本清单或块归属时放行（保持旧行为），只拦“已确认属于
// 加密本”的目标；内核侧仍有最终校验兜底，避免一次读失败就让用户完全无法制卡。
// ============================================================

export interface NotebookAccessLike {
  id: string;
  name?: string;
  encrypted?: boolean;
  unlocked?: boolean;
  closed?: boolean;
  state?: string;
}

export interface EncryptedCheckResult {
  ok: boolean;
  /** 命中的加密笔记本 ID（去重、按发现顺序）。 */
  notebookIDs: string[];
  /** 命中的加密笔记本名称（与 notebookIDs 等长，缺失名称时回退 ID）。 */
  names: string[];
  /** 加密笔记本内的块 ID（checkBlocks 才有）。 */
  blockedBlockIDs: string[];
}

export interface EncryptedNotebookGateDeps {
  listNotebooks: () => Promise<NotebookAccessLike[]>;
  /** 块 ID → 所属笔记本 ID；查不到的块不出现在 Map 中。 */
  blockNotebooks: (blockIDs: string[]) => Promise<Map<string, string>>;
  /** 缓存有效期（毫秒）；缺省不设过期，需调用方 invalidate。 */
  ttlMs?: number;
  now?: () => number;
}

export interface EncryptedNotebookGate {
  /** 丢弃笔记本缓存；笔记本增删/加密状态变化后调用。 */
  invalidate(): void;
  /** 直接用一份最新笔记本列表刷新缓存（UI 已拉到列表时顺手同步）。 */
  prime(notebooks: readonly NotebookAccessLike[]): void;
  /** 已缓存的加密本名称（供 DOM 兜底提示；未知返回空串）。 */
  encryptedNotebookName(notebookID: string): string;
  /** 单个笔记本准入（题库落点、卡册建文档等）。 */
  checkNotebook(notebookID: string): Promise<EncryptedCheckResult>;
  /** 批量块准入（错题转卡、学习记录写回）。 */
  checkBlocks(blockIDs: readonly string[]): Promise<EncryptedCheckResult>;
}

const ENCRYPTED_STATES = new Set(["Locked", "Unlocked", "Unlocking", "Locking"]);

/** 加密本判定：内核 lsNotebooks 会给 encrypted（3.9 起也带 unlocked/state）。 */
export function isEncryptedNotebook(notebook: NotebookAccessLike | null | undefined): boolean {
  if (!notebook) return false;
  if (notebook.encrypted === true) return true;
  if (notebook.unlocked === true) return true;
  const state = String(notebook.state ?? "").trim();
  return ENCRYPTED_STATES.has(state);
}

/** 加密本即使已解锁也不纳入题库/闪卡写入：跨接口读写与资源 `?box=` 语义不稳定，统一拒绝。 */
export function isEncryptedNotebookBlocked(notebook: NotebookAccessLike | null | undefined): boolean {
  return isEncryptedNotebook(notebook);
}

function emptyResult(): EncryptedCheckResult {
  return { ok: true, notebookIDs: [], names: [], blockedBlockIDs: [] };
}

function collect(notebookMap: Map<string, string>, ids: Iterable<string>, blockedBlockIDs: string[] = []): EncryptedCheckResult {
  const notebookIDs: string[] = [];
  const names: string[] = [];
  for (const id of ids) {
    if (!id || !notebookMap.has(id) || notebookIDs.includes(id)) continue;
    notebookIDs.push(id);
    names.push(notebookMap.get(id) || id);
  }
  return { ok: notebookIDs.length === 0, notebookIDs, names, blockedBlockIDs };
}

/** 缓存笔记本“是否加密”的 gate。读取按需发生；失败放行且不写坏缓存。 */
export function createEncryptedNotebookGate(deps: EncryptedNotebookGateDeps): EncryptedNotebookGate {
  const ttlMs = typeof deps.ttlMs === "number" && deps.ttlMs > 0 ? deps.ttlMs : 0;
  const now = deps.now ?? (() => Date.now());
  let encrypted: Map<string, string> | null = null;
  let loadedAt = 0;
  let pending: Promise<Map<string, string>> | null = null;

  const buildMap = (list: readonly NotebookAccessLike[]): Map<string, string> => {
    const map = new Map<string, string>();
    for (const notebook of list ?? []) {
      const id = String(notebook?.id ?? "").trim();
      if (!id || !isEncryptedNotebookBlocked(notebook)) continue;
      map.set(id, String(notebook?.name ?? "").trim() || id);
    }
    return map;
  };

  const fresh = (): Map<string, string> | null => {
    if (!encrypted) return null;
    if (ttlMs > 0 && now() - loadedAt > ttlMs) return null;
    return encrypted;
  };

  const load = async (): Promise<Map<string, string>> => {
    const cached = fresh();
    if (cached) return cached;
    if (pending) return pending;
    pending = deps.listNotebooks()
      .then(list => {
        encrypted = buildMap(list);
        loadedAt = now();
        return encrypted;
      })
      .catch(() => {
        // 读失败不缓存空结果，下一次入口仍会重试；本次放行交给内核兜底。
        return new Map<string, string>();
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };

  return {
    invalidate() {
      encrypted = null;
      loadedAt = 0;
      pending = null;
    },
    prime(notebooks) {
      encrypted = buildMap(notebooks ?? []);
      loadedAt = now();
    },
    encryptedNotebookName(notebookID) {
      const id = String(notebookID ?? "").trim();
      return (id && encrypted?.get(id)) || "";
    },
    async checkNotebook(notebookID) {
      const id = String(notebookID ?? "").trim();
      if (!id) return emptyResult();
      const map = await load();
      return collect(map, [id]);
    },
    async checkBlocks(blockIDs) {
      const ids = [...new Set((blockIDs ?? []).map(id => String(id ?? "").trim()).filter(Boolean))];
      if (ids.length === 0) return emptyResult();
      const map = await load();
      if (map.size === 0) return emptyResult();
      let blockMap: Map<string, string>;
      try {
        blockMap = await deps.blockNotebooks(ids);
      } catch {
        return emptyResult();
      }
      const blockedBlockIDs: string[] = [];
      const hitNotebooks: string[] = [];
      for (const blockID of ids) {
        const notebookID = String(blockMap?.get(blockID) ?? "").trim();
        if (!notebookID || !map.has(notebookID)) continue;
        blockedBlockIDs.push(blockID);
        if (!hitNotebooks.includes(notebookID)) hitNotebooks.push(notebookID);
      }
      return collect(map, hitNotebooks, blockedBlockIDs);
    },
  };
}

/** 单个/少量笔记本被拒时的用户提示（含名称，便于用户定位）。 */
export function encryptedNotebookBlockedMessage(result: EncryptedCheckResult): string {
  if (result.ok) return "";
  const name = String(result.names[0] ?? "").trim();
  if (!name) {
    return "内容位于加密笔记本，暂不支持题库写入、错题转卡、批量导入与学习记录回写。请改用普通笔记本。";
  }
  const extra = result.names.length > 1 ? `（另有 ${result.names.length - 1} 个加密笔记本）` : "";
  return `「${name}」${extra}是加密笔记本，暂不支持题库写入、错题转卡、批量导入与学习记录回写。请改用普通笔记本。`;
}
