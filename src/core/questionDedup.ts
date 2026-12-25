// ============================================================
// 统一近似重复检查（Manual / Import / AI Studio 共用）
// 复用 textDiff.computeStemSimilarity（默认阈值 0.78），与手工录题既有口径一致；
// 选项上限对齐思源闪卡 A–J（最多 10 项）。
// ============================================================
import type { Question } from "./types";
import { computeStemSimilarity } from "./textDiff";

export type DedupStrategy = "skip" | "coexist" | "overwrite";

export const NEAR_DUPLICATE_THRESHOLD = 0.78;
/** 选择题选项上限：对齐 A–J 共 10 项（不再把 >4 项误报为异常） */
export const MAX_CHOICE_OPTIONS = 10;

export interface NearDuplicateMatch {
  existing: Question;
  similarity: number;
}

export interface NearDuplicateHit {
  questionId: string;
  existingId: string;
  existingStem: string;
  similarity: number;
}

/** 返回选择题选项数是否在合法范围（2..10，A–J） */
export function isChoiceOptionCountAllowed(count: number): boolean {
  return Number.isFinite(count) && count >= 2 && count <= MAX_CHOICE_OPTIONS;
}

/** 在已有题库中找出与新题题干最相似的题（≥ threshold 才命中） */
export function findNearDuplicate(
  candidate: { stem?: string } | null | undefined,
  existing: readonly Question[] | null | undefined,
  threshold = NEAR_DUPLICATE_THRESHOLD,
): NearDuplicateMatch | null {
  const stem = String(candidate?.stem ?? "").trim();
  if (stem.length < 5 || !Array.isArray(existing) || existing.length === 0) return null;
  let best: Question | null = null;
  let maxSim = 0;
  for (const eq of existing) {
    if (!eq || typeof eq.stem !== "string") continue;
    const sim = computeStemSimilarity(stem, eq.stem);
    if (sim > maxSim) {
      maxSim = sim;
      best = eq;
    }
  }
  if (best && maxSim >= threshold) {
    return { existing: best, similarity: maxSim };
  }
  return null;
}

/** 批量返回候选列表中命中已有题库近似重复的项（按候选顺序） */
export function findNearDuplicates(
  candidates: readonly Question[] | null | undefined,
  existing: readonly Question[] | null | undefined,
  threshold = NEAR_DUPLICATE_THRESHOLD,
): NearDuplicateHit[] {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const hits: NearDuplicateHit[] = [];
  for (const q of candidates) {
    if (!q) continue;
    const m = findNearDuplicate(q, existing, threshold);
    if (m) {
      hits.push({
        questionId: q.id || "",
        existingId: m.existing.id || "",
        existingStem: m.existing.stem || "",
        similarity: m.similarity,
      });
    }
  }
  return hits;
}

/**
 * 计算统一近似重复策略的处置动作：
 * - skip：跳过重复题（不写入/不生成）
 * - overwrite：用新题覆盖匹配到的已有题
 * - coexist：保留新题与已有题共存
 */
export function resolveDedupAction(strategy: DedupStrategy, matched: boolean): DedupStrategy {
  return matched ? strategy : "coexist";
}
