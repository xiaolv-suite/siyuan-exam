// ============================================================
// 加密笔记本准入（SiYuan 3.9 适配 · 薄适配器）
//
// 唯一事实源：src/libs/lv-encrypted-notebook.ts（WO-01 / 契约 A）。
// 本文件只保留考试仓既有的导出名与中文文案，内部全部委托共享实现：
// 1) 归一化笔记本访问标记（encrypted / unlocked / state）；
// 2) 可缓存、可失效的 gate（IO 由调用方注入，便于单测）；
// 3) 统一提示文案，避免每个入口各写一套。
//
// 失败策略：取不到笔记本清单或块归属时放行（保持旧行为），只拦“已确认属于
// 加密本”的目标；内核侧仍有最终校验兜底，避免一次读失败就让用户完全无法制卡。
// ============================================================

import {
  createEncryptedNotebookGate as createSharedEncryptedNotebookGate,
  type EncryptedCheckResult as SharedEncryptedCheckResult,
  type EncryptedNotebookGate as SharedEncryptedNotebookGate,
  type EncryptedNotebookGateDeps as SharedEncryptedNotebookGateDeps,
} from "../libs/lv-encrypted-notebook";

export type {
  NotebookAccessLike,
  EncryptedCheckResult,
  EncryptedNotebookGateDeps,
  EncryptedNotebookGate,
} from "../libs/lv-encrypted-notebook";

export {
  isEncryptedNotebook,
  isEncryptedNotebookBlocked,
  containsSiyuanTag,
  notebookIDOfAssetPath,
  createBlockNotebookLookup,
  EncryptedNotebookError,
  isEncryptedNotebookError,
  formatEncryptedNotebookBlocked,
} from "../libs/lv-encrypted-notebook";

/** 考试仓保留的 gate 构造入口：直接委托共享 gate（默认 30s TTL）。 */
export function createEncryptedNotebookGate(deps: SharedEncryptedNotebookGateDeps): SharedEncryptedNotebookGate {
  return createSharedEncryptedNotebookGate(deps);
}

/** 题库 / 错题转卡 / 批量导入 / 学习记录回写被拒时的统一中文提示。 */
export function encryptedNotebookBlockedMessage(result: SharedEncryptedCheckResult): string {
  if (result.ok) return "";
  const name = String(result.names[0] ?? "").trim();
  const extra = result.names.length > 1 ? `（另有 ${result.names.length - 1} 个加密笔记本）` : "";
  if (!name) {
    return "内容位于加密笔记本，暂不支持题库写入、错题转卡、批量导入与学习记录回写。请改用普通笔记本。";
  }
  return `「${name}」${extra}是加密笔记本，暂不支持题库写入、错题转卡、批量导入与学习记录回写。请改用普通笔记本。`;
}
