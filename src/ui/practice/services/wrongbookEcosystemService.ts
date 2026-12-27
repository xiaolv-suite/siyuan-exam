import type { Question, WrongItem } from "@/core/types";
import type { ExamApp } from "@/app";
import { isStubbornWrong } from "@/core/stubborn";
import type { MessageReporter } from "./printPaperService";

type I18nFn = (key: string, fallback?: string) => string;

/** 兼容旧调用：未传 t 时使用 i18n 中文兜底（测试与离线工具无需注入词典） */
function tx(t: I18nFn | undefined, key: string, fallback: string): string {
  return t ? t(key, fallback) : fallback;
}

/**
 * 将错题本中的错题批量同步推送到小驴闪卡（siyuan-lv-cards）
 */
export async function pushWrongsToCards(
  app: ExamApp,
  bankId: string,
  bankName: string,
  wrongQs: Question[],
  hasCardsPlugin: boolean,
  showMessage: (msg: string, timeout?: number, type?: "info" | "error") => void,
  t?: I18nFn,
): Promise<number> {
  if (!hasCardsPlugin) {
    showMessage(
      tx(t, "wrongbook.cardsMissing", "[小驴考试] 未检测到小驴闪卡插件（siyuan-lv-cards）；内置错题重练仍可用"),
      3500,
      "info",
    );
    return 0;
  }
  if (!wrongQs.length) {
    showMessage(tx(t, "wrongbook.cardsNoSelection", "[小驴考试] 当前筛选下没有可推送到闪卡的错题"), 2500, "info");
    return 0;
  }
  try {
    const n = await app.convertToCards(bankId, bankName, wrongQs);
    const outcome = app.getLastCardPushOutcome?.();
    if (outcome && outcome.unknown > 0) {
      showMessage(
        tx(
          t,
          "wrongbook.cardsPartialUnknown",
          "[小驴考试] 已将 {n} 道错题同步推送到小驴闪卡；另有 {unknown} 道写入结果未知，请稍后在闪卡中核对",
        )
          .replace("{n}", String(n))
          .replace("{unknown}", String(outcome.unknown)),
        5000,
        "info",
      );
    } else {
      showMessage(
        tx(t, "wrongbook.cardsPushed", "[小驴考试] 已将 {n} 道错题同步推送到小驴闪卡卡包 ✓").replace("{n}", String(n)),
        3500,
        "info",
      );
    }
    return n;
  } catch (e) {
    showMessage(
      tx(t, "wrongbook.cardsPushFailed", "[小驴考试] 推送闪卡失败：{message}").replace(
        "{message}",
        String(e instanceof Error ? e.message : e),
      ),
      4000,
      "error",
    );
    return 0;
  }
}

/**
 * 将单道顽疾错题同步推送到小驴闪卡
 */
export async function pushSingleWrongToCard(
  app: ExamApp,
  bankId: string,
  bankName: string,
  q: Question | undefined,
  hasCardsPlugin: boolean,
  showMessage: (msg: string, timeout?: number, type?: "info" | "error") => void,
  t?: I18nFn,
): Promise<boolean> {
  if (!hasCardsPlugin) {
    showMessage(
      tx(t, "wrongbook.cardsMissing", "[小驴考试] 未检测到小驴闪卡插件（siyuan-lv-cards）；内置错题重练仍可用"),
      3500,
      "info",
    );
    return false;
  }
  if (!q) {
    showMessage(tx(t, "wrongbook.cardsQuestionMissing", "[小驴考试] 未找到该题目对象"), 2500, "info");
    return false;
  }
  try {
    const n = await app.convertToCards(bankId, bankName, [q]);
    const outcome = app.getLastCardPushOutcome?.();
    if (outcome && outcome.unknown > 0) {
      showMessage(
        tx(t, "wrongbook.cardSingleUnknown", "[小驴考试] 该题已提交到小驴闪卡，但写入结果未知，请稍后在闪卡中核对"),
        5000,
        "info",
      );
    } else {
      showMessage(tx(t, "wrongbook.cardSinglePushed", "[小驴考试] 已将 {n} 道顽疾错题同步推送到小驴闪卡卡包 ✓").replace("{n}", String(n)), 3500, "info");
    }
    return n > 0 || Boolean(outcome && outcome.unknown > 0);
  } catch (e) {
    showMessage(
      tx(t, "wrongbook.cardsPushFailed", "[小驴考试] 推送闪卡失败：{message}").replace(
        "{message}",
        String(e instanceof Error ? e.message : e),
      ),
      4000,
      "error",
    );
    return false;
  }
}

/**
 * E-06：顽固错题托管闪卡（遗忘曲线间隔排期）。
 * - 只托管当前筛选队列中已识别为顽固（反复做错且跨日阶梯尚未建立连对）的题目；
 * - 未安装/未启用小驴闪卡时入口降级为提示并返回 0（B14 边界）；
 * - 复用既有 convertToCards 幂等桥（已推送的题自动跳过，不重复建卡）。
 */
export async function manageStubbornWrongsToCards(
  app: ExamApp,
  bankId: string,
  bankName: string,
  wrongItems: Array<Pick<WrongItem, "qid" | "wrongCount" | "streakCorrect">>,
  questionMap: Map<string, Question>,
  hasCardsPlugin: boolean,
  showMessage: (msg: string, timeout?: number, type?: "info" | "error") => void,
  t?: I18nFn,
): Promise<number> {
  const stubbornQs = wrongItems
    .filter((w) => isStubbornWrong(w as WrongItem))
    .map((w) => questionMap.get(w.qid))
    .filter((q): q is Question => Boolean(q));
  if (!stubbornQs.length) {
    showMessage(tx(t, "wrongbook.stubbornNone", "[小驴考试] 当前没有达到托管门槛的顽固错题"), 3200, "info");
    return 0;
  }
  if (!hasCardsPlugin) {
    showMessage(
      tx(t, "wrongbook.cardsMissing", "[小驴考试] 未检测到小驴闪卡插件（siyuan-lv-cards）；内置错题重练仍可用"),
      3500,
      "info",
    );
    return 0;
  }
  try {
    const n = await app.convertToCards(bankId, bankName, stubbornQs);
    const outcome = app.getLastCardPushOutcome?.();
    const failed = outcome?.failed ?? 0;
    if (outcome && outcome.unknown > 0) {
      showMessage(
        tx(
          t,
          "wrongbook.stubbornManagedUnknown",
          "[小驴考试] 托管已提交 {n} 道；{unknown} 道写入结果未知，请核对",
        )
          .replace("{n}", String(n))
          .replace("{unknown}", String(outcome.unknown)),
        5000,
        "info",
      );
    } else if (failed > 0) {
      showMessage(
        tx(t, "wrongbook.stubbornManagedFailed", "[小驴考试] 托管未全部成功：成功 {n} 道，失败 {failed} 道")
          .replace("{n}", String(n))
          .replace("{failed}", String(failed)),
        4600,
        "error",
      );
    } else if (n <= 0) {
      showMessage(
        tx(t, "wrongbook.stubbornManagedNone", "[小驴考试] 本次未新增托管（{n} 道），请核对").replace("{n}", String(n)),
        3600,
        "info",
      );
    } else {
      showMessage(
        tx(t, "wrongbook.stubbornManaged", "[小驴考试] 已将 {n} 道顽固错题托管至小驴闪卡 ✓").replace("{n}", String(n)),
        3800,
        "info",
      );
    }
    return n;
  } catch (e) {
    showMessage(
      tx(t, "wrongbook.cardsPushFailed", "[小驴考试] 推送闪卡失败：{message}").replace(
        "{message}",
        String(e instanceof Error ? e.message : e),
      ),
      4000,
      "error",
    );
    return 0;
  }
}

/**
 * 结算页错题批量加入持久化行动清单（去重）
 */
export async function pushSessionWrongsToActions(
  app: ExamApp,
  wrongAnswered: Array<{ qid: string }>,
  questionMap: Map<string, Question>,
  sessionId: string,
  t: (k: string) => string,
): Promise<{ added: number; skipped: number }> {
  const items = wrongAnswered.map((a) => {
    const q = questionMap.get(a.qid);
    return {
      kind: "redo" as const,
      qid: a.qid,
      sessionId,
      detail: `${t("action.kind.redo")}：${(q?.kp ?? q?.stem ?? a.qid).slice(0, 40)}`,
    };
  });
  return app.addActions(items);
}

/**
 * 为错题组装专属限时模考特训卷
 */
export async function assembleAndLaunchWrongMock(
  app: ExamApp,
  bankId: string,
  openMock: ((blueprint?: import("@/core/mock").Blueprint) => void) | undefined,
  showMessage: MessageReporter,
  t: (k: string, fb?: string) => string,
  /** 当前错题本筛选出的 qid 集合；传入后专属卷只取这批错题 */
  qids?: readonly string[],
): Promise<number> {
  try {
    const result = await app.assembleWrongbookExam(bankId, qids && qids.length > 0 ? { qids } : undefined);
    if (!result.totalCount) {
      showMessage(t("wrongbook.noFiltered"), 2500, "info");
      return 0;
    }
    openMock?.(result.blueprint);
    showMessage(
      t("wrongbook.launchMockDone", "已为 {n} 道错题生成专属限时特训卷！正在进入模考考场…").replace("{n}", String(result.totalCount)),
      3500,
      "info",
    );
    return result.totalCount;
  } catch (e) {
    showMessage(String(e instanceof Error ? e.message : e), 3500, "error");
    return 0;
  }
}

/**
 * 计算已消灭错题数（status="eliminated" 且属于当前题库）
 */
export function countEliminatedWrongs(
  app: ExamApp | null | undefined,
  questions: Array<{ id: string }>,
): number {
  if (!app) return 0;
  const ids = new Set(questions.map((q) => q.id));
  try {
    const overlay = (app as any).wrongOverlay as Map<string, any> | undefined;
    return [...app.derived().wrongbook.values()].filter(
      (w) => ids.has(w.qid) && w.status === "eliminated" && overlay?.get(w.qid)?.status !== "active",
    ).length;
  } catch {
    return 0;
  }
}

/**
 * 计算错题消灭率百分比（0-100）
 */
export function calculateClearPercentage(
  eliminatedCount: number,
  activeWrongCount: number,
): number {
  const total = eliminatedCount + activeWrongCount;
  return total > 0 ? Math.round((eliminatedCount / total) * 100) : 0;
}

/**
 * 获取当前题库的已归档错题列表
 */
export function queryArchivedWrongList(
  app: ExamApp | null | undefined,
  questions: Array<{ id: string }>,
): any[] {
  if (!app) return [];
  const ids = new Set(questions.map((q) => q.id));
  return app.listArchivedWrongs().filter((w) => ids.has(w.qid));
}

/**
 * 获取当前题库的已消灭错题列表（按最近错误时间降序）
 */
export function queryEliminatedWrongList(
  app: ExamApp | null | undefined,
  questions: Array<{ id: string }>,
): any[] {
  if (!app) return [];
  const ids = new Set(questions.map((q) => q.id));
  try {
    const overlay = (app as any).wrongOverlay as Map<string, any> | undefined;
    return [...app.derived().wrongbook.values()]
      .filter((w) => ids.has(w.qid) && w.status === "eliminated" && overlay?.get(w.qid)?.status !== "active")
      .sort((a, b) => b.lastWrongAt - a.lastWrongAt);
  } catch {
    return [];
  }
}
