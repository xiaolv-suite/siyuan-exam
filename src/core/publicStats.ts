// ============================================================
// 公开只读数据接口（TODO 21 组）：lv-exam:stats 事件载荷构造
// 其他插件（如小驴复盘）可监听 window "lv-exam:stats" 只读聚合，
// 永不暴露题目内容/key/路径（26.2 脱敏契约）
// ============================================================
import type { AttemptEvent, ReplayResult } from "./types";

export interface PublicStats {
  version: 1;
  generatedAt: number;
  attempts: number; // 累计有效作答
  accuracy: number; // 0-100（整数百分比）
  accuracyPercent: number; // 兼容字段：与 accuracy 等值
  eliminated: number; // 已消灭错题
  activeWrong: number; // 在册错题
  wrongbookCount: number; // 兼容字段：与 activeWrong 等值
  todayCount: number; // 今日作答题数
  todayAnswered: number; // 兼容字段：与 todayCount 等值
  totalQuestions: number; // 题库总题量
  streak: number; // 连续天数
  streakDays: number; // 兼容字段：与 streak 等值
  hours: number[]; // 24 点时段分布（无题目内容）
  daily: { date: string; attempts: number; correct: number }[]; // 最近 56 天（8 周）
}

export interface ExamPublicStatsSource {
  questionBlockMap?: { readonly size: number } | null;
  derived: () => ReplayResult;
  attempts: { all: () => readonly AttemptEvent[] };
}

/** 统一统计构造器：stats() / statsRead() / dispatchPublicStats() 共用同一口径。
 *  totalQuestions 取题库块映射与已作答题型的最大值，不再回退成已作答题数。 */
export function collectExamPublicStats(
  app: ExamPublicStatsSource,
  streakOf: (d: ReplayResult) => number,
  now: number = Date.now(),
): PublicStats {
  const d = app.derived();
  const totalQuestions = Math.max(app.questionBlockMap?.size ?? 0, d.byQuestion.size);
  return buildPublicStats(d, app.attempts.all(), streakOf(d), now, { totalQuestions });
}

export function buildPublicStats(
  d: ReplayResult,
  events: readonly AttemptEvent[],
  streak: number,
  now: number = Date.now(),
  options?: { totalQuestions?: number },
): PublicStats {
  let attempts = 0,
    correct = 0;
  for (const s of d.byQuestion.values()) {
    attempts += s.attempts;
    correct += s.correct;
  }
  const eliminated = [...d.wrongbook.values()].filter((w) => w.status === "eliminated").length;
  const activeWrong = [...d.wrongbook.values()].filter((w) => w.status === "active").length;
  const dt = new Date(now);
  const todayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  const todayCount = d.days.get(todayKey)?.attempts ?? 0;
  const totalQuestions = typeof options?.totalQuestions === "number" && options.totalQuestions >= 0
    ? options.totalQuestions
    : d.byQuestion.size;
  const accuracy = attempts ? Math.round((correct / attempts) * 100) : 0;
  const hours = new Array(24).fill(0) as number[];
  for (const e of events) {
    if (e.verdict === "not_attempted") continue;
    hours[new Date(e.ts).getHours()]++;
  }
  const daily = [...d.days.entries()]
    .map(([date, v]) => ({ date, attempts: v.attempts, correct: v.correct }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-56);
  return {
    version: 1,
    generatedAt: now,
    attempts,
    accuracy,
    accuracyPercent: accuracy,
    eliminated,
    activeWrong,
    wrongbookCount: activeWrong,
    todayCount,
    todayAnswered: todayCount,
    totalQuestions,
    streak,
    streakDays: streak,
    hours,
    daily,
  };
}
