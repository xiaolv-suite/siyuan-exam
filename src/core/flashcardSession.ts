// ============================================================
// 3.9 闪卡 V2 学习会话（study session）契约
//
// 3.9.0 内核 `ReviewCard` 的校验（kernel/flashcard/review.go:485-486）：
//   只要请求带 `reviewSetID` 而没有 `sessionID`，一律拒绝
//   `flashcard review set requires a study session`。
// 因此考试的自评回写必须先 `/api/flashcard/startSession` 建会话，再带
// `sessionID` 调 `/api/flashcard/reviewCard`；会话卡由 startSession 的
// `sessionCards[]` 给出（含当时的 stateRevisionID）。
//
// 本模块只放纯常量 / 错误类型 / 判定函数，不依赖宿主。
// ============================================================

/** 会话生命周期失败（startSession 失败 / 卡不在到期队列 / 重建后仍被拒）。
 *  错误文案必须直接可读（中文），供 UI 作为可重试提示展示。 */
export class FlashcardStudySessionError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "FlashcardStudySessionError";
  }
}

/** 内核拒绝“本次评分会话”的原文特征（review.go / session.go）：
 *  - requires a study session / study session is not active
 *  - flashcard is not part of the study session
 *  - flashcard is no longer eligible for this study session
 *  - flashcard review scope does not match the study session
 *  - flashcard schedule changed after the study session started
 *  - flashcard session card cannot be reviewed from status [...]
 *  - 会话实体不存在（ErrEntityNotFound → flashcard entity was not found）
 */
const V2_STUDY_SESSION_REJECTION_RE =
  /study session|session card cannot be reviewed|entity was not found/i;

export function isV2StudySessionRejection(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? "");
  return V2_STUDY_SESSION_REJECTION_RE.test(message);
}

/** 自动重建会话后仍失败时的中文提示（不直出内核英文原文）。 */
export const FLASHCARD_SESSION_RETRY_NOTE =
  "3.9 内核要求本次评分先进入闪卡复习会话；已自动重建会话仍被拒绝，本次自评已记录但未写回复习计划，可稍后重试。";
