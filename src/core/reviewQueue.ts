import type { Question } from "./types";
import { hasBlankPlaceholder } from "./questionLinter";
import { evaluateQuestionQuality } from "./questionQualityGate";

export type ReviewQueueState = "confirmed" | "pending" | "warning";

export interface ClassifiedReviewItem<T extends Question = Question> {
  question: T;
  index: number;
  state: ReviewQueueState;
  warnings: string[];
  blocks: string[];
  l2Warnings: string[];
  blocked: boolean;
  qualityLevel: "pass" | "info" | "warn" | "block";
}

export interface ReviewQueueCounts {
  all: number;
  confirmed: number;
  pending: number;
  warning: number;
}

export interface ReviewQueueSummary<T extends Question = Question> {
  items: ClassifiedReviewItem<T>[];
  counts: ReviewQueueCounts;
  blockedCount: number;
  committableCount: number;
  filterBy: (filter: "all" | ReviewQueueState) => ClassifiedReviewItem<T>[];
}

function toIdSet(confirmedIds?: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  if (!confirmedIds) return new Set<string>();
  return confirmedIds instanceof Set ? confirmedIds : new Set(confirmedIds);
}

/**
 * 核查单题在审核队列中的异常警告项（统一收敛 QuestionQualityGate L1/L2 与既有人类可读标签）
 */
export function getQuestionReviewWarnings(
  q: Question,
  ctx?: { materialContextText?: string; hasPendingMedia?: boolean },
): string[] {
  const warnings: string[] = [];
  const pushUnique = (msg: string) => {
    const clean = msg.trim();
    if (clean && !warnings.includes(clean)) warnings.push(clean);
  };

  const stem = String(q.stem ?? "").trim();
  if (!stem) {
    pushUnique("空题干");
  }

  const opts = Array.isArray(q.options) ? q.options : [];
  if (q.type === "single" || q.type === "multiple") {
    if (opts.length < 2) {
      pushUnique("选项不足（至少需要 2 个选项）");
    }
    if (opts.length > 4) {
      pushUnique(`选项异常偏多（${opts.length} 项）`);
    }
    const seen = new Set<string>();
    for (const rawOpt of opts) {
      const norm = String(rawOpt ?? "").trim().toLowerCase();
      if (!norm) {
        pushUnique("存在空选项");
        continue;
      }
      if (seen.has(norm)) {
        pushUnique("选项重复");
      } else {
        seen.add(norm);
      }
    }
  }

  if (q.type === "single" || q.type === "multiple" || q.type === "judge") {
    if (!String(q.answer ?? "").trim()) {
      pushUnique("缺答案");
    }
  }

  if (q.type === "fill" && stem && !hasBlankPlaceholder(stem)) {
    pushUnique("填空题干缺少挖空占位符");
  }

  const gate = evaluateQuestionQuality(q, {
    allowDraftMissingAnswer: q.status === "draft",
    materialContextText: ctx?.materialContextText,
    hasPendingMedia: ctx?.hasPendingMedia,
  });
  for (const b of gate.blocks) {
    if (b.code === "EMPTY_STEM" && !stem) continue;
    if (b.code === "EMPTY_OR_FEW_OPTIONS" && (opts.length < 2 || opts.some((o) => !String(o ?? "").trim()))) continue;
    if (b.code === "DUPLICATE_OPTIONS") continue;
    if (b.code === "ANSWER_OUT_OF_BOUNDS" && !String(q.answer ?? "").trim()) continue;
    pushUnique(b.message);
  }
  for (const w of gate.warnings) {
    if (w.code === "FILL_WITHOUT_BLANK") continue;
    if (w.code === "TOO_MANY_OPTIONS" && opts.length > 4) continue;
    if (w.code === "DRAFT_MISSING_ANSWER" && !String(q.answer ?? "").trim() && (q.type === "single" || q.type === "multiple" || q.type === "judge")) continue;
    pushUnique(w.message);
  }

  if (Array.isArray(q.lintIssues)) {
    for (const issue of q.lintIssues) {
      if (typeof issue === "string") pushUnique(issue);
    }
  }

  return warnings;
}

export function classifyReviewQuestion<T extends Question>(
  q: T,
  opts: {
    confirmedIds?: ReadonlySet<string> | readonly string[];
    index?: number;
    materialContextText?: string;
    hasPendingMedia?: boolean;
  } = {},
): ClassifiedReviewItem<T> {
  const confirmed = toIdSet(opts.confirmedIds);
  const warnings = getQuestionReviewWarnings(q, {
    materialContextText: opts.materialContextText,
    hasPendingMedia: opts.hasPendingMedia,
  });
  const gate = evaluateQuestionQuality(q, {
    allowDraftMissingAnswer: q.status === "draft",
    materialContextText: opts.materialContextText,
    hasPendingMedia: opts.hasPendingMedia,
  });
  const blocks = gate.blocks.map((b) => b.message);
  const l2Warnings = gate.warnings.map((w) => w.message);
  const blocked = gate.blocks.length > 0;

  let state: ReviewQueueState;
  if (blocked || warnings.length > 0) {
    state = "warning";
  } else if (confirmed.has(q.id)) {
    state = "confirmed";
  } else {
    state = "pending";
  }
  return {
    question: q,
    index: opts.index ?? 0,
    state,
    warnings,
    blocks,
    l2Warnings,
    blocked,
    qualityLevel: gate.level,
  };
}

export function classifyReviewQueue<T extends Question>(
  questions: readonly T[],
  opts: {
    confirmedIds?: ReadonlySet<string> | readonly string[];
    materialByGroup?: ReadonlyMap<string, string>;
    pendingMediaQids?: ReadonlySet<string>;
  } = {},
): ReviewQueueSummary<T> {
  const confirmed = toIdSet(opts.confirmedIds);
  const items: ClassifiedReviewItem<T>[] = [];
  let confirmedCount = 0;
  let pendingCount = 0;
  let warningCount = 0;
  let blockedCount = 0;

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]!;
    const materialContextText = q.group ? opts.materialByGroup?.get(q.group) : undefined;
    const hasPendingMedia = opts.pendingMediaQids?.has(q.id);
    const item = classifyReviewQuestion(q, {
      confirmedIds: confirmed,
      index: i,
      materialContextText,
      hasPendingMedia,
    });
    items.push(item);
    if (item.blocked) blockedCount++;
    if (item.state === "confirmed") confirmedCount++;
    else if (item.state === "warning") warningCount++;
    else pendingCount++;
  }

  const counts: ReviewQueueCounts = {
    all: items.length,
    confirmed: confirmedCount,
    pending: pendingCount,
    warning: warningCount,
  };

  return {
    items,
    counts,
    blockedCount,
    committableCount: items.length - blockedCount,
    filterBy: (filter) => (filter === "all" ? items : items.filter((it) => it.state === filter)),
  };
}

/**
 * 一键批量确认全部无警告题目（自动跳过有警告/L1阻断的题目）
 */
export function batchConfirmNonWarning(
  questions: readonly Question[],
  existingConfirmedIds: Iterable<string> = [],
): { nextConfirmedIds: string[]; addedCount: number; skippedWarningCount: number } {
  const nextSet = new Set<string>(existingConfirmedIds);
  let addedCount = 0;
  let skippedWarningCount = 0;
  for (const q of questions) {
    const warnings = getQuestionReviewWarnings(q);
    const gate = evaluateQuestionQuality(q, { allowDraftMissingAnswer: q.status === "draft" });
    if (warnings.length > 0 || gate.blocks.length > 0) {
      nextSet.delete(q.id);
      skippedWarningCount++;
      continue;
    }
    if (!nextSet.has(q.id)) {
      nextSet.add(q.id);
      addedCount++;
    }
  }
  return {
    nextConfirmedIds: [...nextSet],
    addedCount,
    skippedWarningCount,
  };
}
