// ============================================================
// 考前急救冲刺会话构建（examEmergencyCramService.ts）
//
// 从 app.ts 门面抽出的纯编排层：ExamApp 只注入错题 / 错因 / 归档快照，
// 本模块负责考期紧急度、候选加权、预算与 cram 会话规格，保持门面层精简。
// 契约仍由 core/cramScheduler.ts 的纯函数提供（ADR 0003 / 39-02）。
// ============================================================

import type { Question, WrongItem } from "../core/types";
import {
  calculateCramBudget,
  computeExamUrgency,
  createCramSessionSpec,
  extractCramCandidates,
  type CramSessionSpec,
  type ExamUrgency,
} from "../core/cramScheduler";

export type { CramSessionSpec, ExamUrgency } from "../core/cramScheduler";

export interface EmergencyCramOptions {
  examDate?: string;
  maxQuestions?: number;
  targetMinutes?: number;
  avgSecondsPerQuestion?: number;
  nowMs?: number;
}

export interface EmergencyCramInputs {
  /** 当前有效错题（调用方已按归档 / 时间过滤）。 */
  wrongItems: () => readonly WrongItem[];
  /** 错因映射（qid → careless/unknown/trap）。 */
  wrongReasons: () => ReadonlyMap<string, string>;
  /** 已归档 / 已消灭的题 ID，不纳入急救队列。 */
  archivedQids: () => ReadonlySet<string>;
  /** 时钟注入；缺省 Date.now。 */
  now?: () => number;
}

/** 生成考前急救 cram 会话规格；候选为空时返回空题集，由调用方回退旧 cramDrill。 */
export function createEmergencyCramSessionSpec(
  questions: Question[],
  opts: EmergencyCramOptions,
  inputs: EmergencyCramInputs,
): CramSessionSpec {
  const nowMs = opts.nowMs ?? inputs.now?.() ?? Date.now();
  const maxQuestions = Math.max(1, Math.floor(Number(opts.maxQuestions) || 20));
  const urgency = computeExamUrgency(opts.examDate, nowMs);
  const candidates = extractCramCandidates({
    allQuestions: questions,
    wrongItems: inputs.wrongItems(),
    wrongReasons: inputs.wrongReasons(),
    archivedQids: inputs.archivedQids(),
    filter: { limit: maxQuestions, minWrongCount: 1, includeUnattempted: false },
    daysLeft: urgency.daysLeft,
  });
  const budget = calculateCramBudget({
    targetMinutes: opts.targetMinutes,
    avgSecondsPerQuestion: opts.avgSecondsPerQuestion,
    candidateCount: candidates.length,
    urgencyLevel: urgency.level,
    maxCap: maxQuestions,
  });
  return createCramSessionSpec({
    examDate: opts.examDate,
    candidates: candidates.slice(0, budget.recommendedCount),
    budget,
    nowMs,
  });
}

/** 当前考期紧急度（UI 可据此展示「临考急救 / 冲刺巩固」提示）。 */
export function getExamUrgency(examDate?: string, nowMs?: number): ExamUrgency {
  return computeExamUrgency(examDate, nowMs);
}
