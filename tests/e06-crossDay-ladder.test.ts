import { describe, expect, it, vi } from "vitest";
import { replay } from "../src/core/replayer";
import type { AttemptEvent, Question, WrongItem } from "../src/core/types";
import {
  canPromoteLadderOnDay,
  getLadderGateState,
  summarizeCrossDayLadder,
  transitionLadderAttemptOnDay,
} from "../src/core/eliminationLadder";
import { isStubbornWrong } from "../src/core/stubborn";
import {
  filterAndSortWrongQueue,
  hasActiveWrongbookFilters,
  createDefaultWrongbookFilterState,
} from "@/ui/practice/services/wrongbookDispositionService";
import { manageStubbornWrongsToCards } from "@/ui/practice/services/wrongbookEcosystemService";
import type { ExamApp } from "@/app";

const DAY = 86_400_000;
// 2026-12-20 10:00 本地时间（跨日测试用本地自然日）
const D0 = new Date(2026, 11, 20, 10, 0, 0, 0).getTime();

function ev(eid: string, ts: number, verdict: AttemptEvent["verdict"], extra: Partial<AttemptEvent> = {}): AttemptEvent {
  return {
    eid,
    ts,
    seq: 0,
    qid: "q1",
    kind: "practice",
    mode: "wrong",
    verdict,
    myAnswer: verdict === "wrong" ? "B" : "A",
    sessionId: "s-e06",
    ...extra,
  } as AttemptEvent;
}

const baseWrong: WrongItem = {
  qid: "q1",
  firstWrongAt: D0,
  lastWrongAt: D0,
  wrongCount: 3,
  streakCorrect: 0,
  myAnswer: "B",
  status: "active",
};

describe("E-06 跨日阶梯间隔门禁（replayer + eliminationLadder）", () => {
  it("同日重复独立答对只计 1 次连对，不提前出库；次日再对才晋级出库", () => {
    const sameDay = replay([
      ev("e1", D0, "wrong"),
      ev("e2", D0 + 3600_000, "correct"),
      ev("e3", D0 + 3700_000, "correct"),
    ]);
    const w1 = sameDay.wrongbook.get("q1")!;
    expect(w1.status).toBe("active");
    expect(w1.streakCorrect).toBe(1);
    expect(w1.lastCorrectAt).toBe(D0 + 3600_000);

    const nextDay = replay([
      ev("e1", D0, "wrong"),
      ev("e2", D0 + 3600_000, "correct"),
      ev("e3", D0 + 3700_000, "correct"),
      ev("e4", D0 + DAY + 60_000, "correct"),
    ]);
    const w2 = nextDay.wrongbook.get("q1")!;
    expect(w2.status).toBe("eliminated");
    expect(w2.streakCorrect).toBe(2);
    expect(w2.lastCorrectAt).toBe(D0 + DAY + 60_000);
    expect(w2.eliminatedAt).toBe(D0 + DAY + 60_000);
  });

  it("强化中再答错清零并清除跨日锚点；受助答对不推进", () => {
    const r = replay([
      ev("e1", D0, "wrong"),
      ev("e2", D0 + DAY, "correct"),
      ev("e3", D0 + DAY + 10_000, "correct", { help: "hint" }),
      ev("e4", D0 + DAY + 20_000, "wrong"),
      ev("e5", D0 + 2 * DAY, "correct"),
    ]);
    const w = r.wrongbook.get("q1")!;
    expect(w.status).toBe("active");
    expect(w.streakCorrect).toBe(1);
    expect(w.wrongCount).toBe(2);
    expect(w.lastCorrectAt).toBe(D0 + 2 * DAY);
  });

  it("getLadderGateState / canPromoteLadderOnDay：同日已晋级为 blocked，次日恢复 eligible", () => {
    const strengthening: WrongItem = {
      ...baseWrong,
      streakCorrect: 1,
      lastCorrectAt: D0,
    };
    expect(canPromoteLadderOnDay(strengthening, D0 + 3600_000, 2)).toBe(false);
    expect(canPromoteLadderOnDay(strengthening, D0 + DAY, 2)).toBe(true);

    const blocked = getLadderGateState(strengthening, D0 + 3600_000, 2);
    expect(blocked.stage).toBe("strengthening");
    expect(blocked.blockedBySameDay).toBe(true);
    expect(blocked.eligibleToday).toBe(false);
    expect(blocked.daysUntilPromotion).toBe(1);

    const due = getLadderGateState(strengthening, D0 + 2 * DAY + 3600_000, 2);
    expect(due.blockedBySameDay).toBe(false);
    expect(due.eligibleToday).toBe(true);
    expect(due.overdueDays).toBeGreaterThanOrEqual(1);

    const mastered = getLadderGateState({ ...baseWrong, status: "eliminated", streakCorrect: 2 }, D0 + 2 * DAY, 2);
    expect(mastered.stage).toBe("mastered");
    expect(mastered.eligibleToday).toBe(false);
    expect(mastered.nextPromotionAt).toBeNull();
  });

  it("transitionLadderAttemptOnDay：同日二次正确 gated 不晋级不倒退，跨日晋升出库", () => {
    const s1 = transitionLadderAttemptOnDay(baseWrong, "correct", D0 + 1000, true, 2);
    expect(s1.nextItem.streakCorrect).toBe(1);
    expect(s1.nextItem.lastCorrectAt).toBe(D0 + 1000);
    expect(s1.nextStage).toBe("strengthening");
    expect(s1.promoted).toBe(true);
    expect(s1.gated).toBe(false);

    const blocked = transitionLadderAttemptOnDay(s1.nextItem, "correct", D0 + 2000, true, 2);
    expect(blocked.gated).toBe(true);
    expect(blocked.promoted).toBe(false);
    expect(blocked.unaltered).toBe(true);
    expect(blocked.nextItem.streakCorrect).toBe(1);
    expect(blocked.nextItem.status).toBe("active");

    const promoted = transitionLadderAttemptOnDay(s1.nextItem, "correct", D0 + DAY + 2000, true, 2);
    expect(promoted.gated).toBe(false);
    expect(promoted.promoted).toBe(true);
    expect(promoted.nextItem.streakCorrect).toBe(2);
    expect(promoted.nextItem.status).toBe("eliminated");
    expect(promoted.nextStage).toBe("mastered");

    const wrong = transitionLadderAttemptOnDay(s1.nextItem, "wrong", D0 + 3000, true, 2);
    expect(wrong.nextItem.streakCorrect).toBe(0);
    expect(wrong.nextItem.lastCorrectAt).toBeUndefined();
    expect(wrong.demoted).toBe(true);
  });

  it("summarizeCrossDayLadder 拆分今日可晋级与跨日待复测", () => {
    const items: WrongItem[] = [
      { ...baseWrong, qid: "q-due", streakCorrect: 1, lastCorrectAt: D0 },
      { ...baseWrong, qid: "q-wait", streakCorrect: 1, lastCorrectAt: D0 + DAY },
      { ...baseWrong, qid: "q-new", streakCorrect: 0 },
      { ...baseWrong, qid: "q-done", status: "eliminated", streakCorrect: 2 },
    ];
    const summary = summarizeCrossDayLadder(items, undefined, 2, D0 + DAY + 3600_000);
    expect(summary.dueTodayQids).toEqual(["q-due", "q-new"]);
    expect(summary.waitingTomorrowQids).toEqual(["q-wait"]);
    expect(summary.dueTodayCount).toBe(2);
    expect(summary.waitingTomorrowCount).toBe(1);
    expect(summary.masteredCount).toBe(1);
  });

  it("顽固题识别：同日刷对不解除顽固，跨日正确后才退出顽固", () => {
    const sameDay = replay([
      ev("e1", D0, "wrong"),
      ev("e2", D0 + 1000, "wrong"),
      ev("e3", D0 + 2000, "wrong"),
      ev("e4", D0 + 3000, "correct"),
      ev("e5", D0 + 4000, "correct"),
    ]).wrongbook.get("q1")!;
    expect(sameDay.streakCorrect).toBe(1);
    expect(isStubbornWrong(sameDay)).toBe(false); // 已进入强化中，按既有口径退出顽固
    const freshStubborn = replay([
      ev("e1", D0, "wrong"),
      ev("e3", D0 + 2000, "wrong"),
      ev("e4", D0 + 3000, "wrong"),
      ev("e5", D0 + 4000, "correct"),
      ev("e6", D0 + 5000, "correct"),
    ]).wrongbook.get("q1")!;
    expect(freshStubborn.streakCorrect).toBe(1);
    // 待攻克（连对 0）且错次 >=3 才命中顽固题
    expect(isStubbornWrong({ ...baseWrong, streakCorrect: 0 })).toBe(true);
  });
});

describe("E-06 跨日阶梯筛选与服务（disposition / ecosystem）", () => {
  const qMap = new Map<string, Question>([
    ["q-due", { id: "q-due", stem: "到期", kp: "数学" } as Question],
    ["q-wait", { id: "q-wait", stem: "待明日", kp: "数学" } as Question],
    ["q-new", { id: "q-new", stem: "新错", kp: "数学" } as Question],
    ["q-stubborn", { id: "q-stubborn", stem: "顽固", kp: "数学" } as Question],
  ]);
  const queue: WrongItem[] = [
    { ...baseWrong, qid: "q-due", streakCorrect: 1 },
    { ...baseWrong, qid: "q-wait", streakCorrect: 1 },
    { ...baseWrong, qid: "q-new", streakCorrect: 0, wrongCount: 1 },
    { ...baseWrong, qid: "q-stubborn", streakCorrect: 0, wrongCount: 4 },
  ];
  const realNow = Date.now();
  const nowQueue: WrongItem[] = [
    { ...queue[0], lastCorrectAt: realNow - 2 * DAY },
    { ...queue[1], lastCorrectAt: realNow },
    { ...queue[2] },
    { ...queue[3] },
  ];
  const criteria = { reasonFilter: "all", filterStubborn: false, kpFilter: "", sortMode: "default" };

  it("filterAndSortWrongQueue 支持 ladderFilter 筛选且默认状态判定同步", () => {
    const due = filterAndSortWrongQueue(nowQueue, qMap, () => undefined, { ...criteria, ladderFilter: "due_out" });
    expect(due.map((w) => w.qid)).toEqual(["q-due"]);
    const wait = filterAndSortWrongQueue(nowQueue, qMap, () => undefined, { ...criteria, ladderFilter: "waiting_day" });
    expect(wait.map((w) => w.qid)).toEqual(["q-wait"]);

    const defaults = createDefaultWrongbookFilterState();
    expect(defaults.ladderFilter).toBe("all");
    expect(hasActiveWrongbookFilters(defaults)).toBe(false);
    expect(hasActiveWrongbookFilters({ ...defaults, ladderFilter: "waiting_day" })).toBe(true);
  });

  it("manageStubbornWrongsToCards：只托管顽固题；未装闪卡降级提示；成功/未知回执", async () => {
    const showMessage = vi.fn();
    const stubbornItem = { ...baseWrong, qid: "q-stubborn", wrongCount: 4, streakCorrect: 0 };
    const normalItem = { ...baseWrong, qid: "q-new", wrongCount: 1, streakCorrect: 0 };

    const noPluginApp = { convertToCards: vi.fn() } as unknown as ExamApp;
    const n0 = await manageStubbornWrongsToCards(
      noPluginApp,
      "bank-1",
      "题库",
      [stubbornItem, normalItem],
      qMap,
      false,
      showMessage,
    );
    expect(n0).toBe(0);
    expect(noPluginApp.convertToCards).not.toHaveBeenCalled();
    expect(String(showMessage.mock.calls[0][0])).toContain("未检测到小驴闪卡插件");

    const okApp = {
      convertToCards: vi.fn().mockResolvedValue(1),
      getLastCardPushOutcome: () => ({ created: 1, reused: 0, unknown: 0, failed: 0 }),
    } as unknown as ExamApp;
    const n1 = await manageStubbornWrongsToCards(
      okApp,
      "bank-1",
      "题库",
      [stubbornItem, normalItem],
      qMap,
      true,
      showMessage,
    );
    expect(n1).toBe(1);
    expect(okApp.convertToCards).toHaveBeenCalledWith("bank-1", "题库", [qMap.get("q-stubborn")]);
    expect(String(showMessage.mock.calls.at(-1)?.[0])).toContain("托管至小驴闪卡");

    // 无顽固题时不调用
    const none = await manageStubbornWrongsToCards(
      okApp,
      "bank-1",
      "题库",
      [normalItem],
      qMap,
      true,
      showMessage,
    );
    expect(none).toBe(0);
    expect(String(showMessage.mock.calls.at(-1)?.[0])).toContain("没有达到托管门槛");

    // 写入未知如实回执
    const unknownApp = {
      convertToCards: vi.fn().mockResolvedValue(1),
      getLastCardPushOutcome: () => ({ created: 1, reused: 0, unknown: 1, failed: 0 }),
    } as unknown as ExamApp;
    await manageStubbornWrongsToCards(unknownApp, "bank-1", "题库", [stubbornItem], qMap, true, showMessage);
    expect(String(showMessage.mock.calls.at(-1)?.[0])).toContain("写入结果未知");

    const failedApp = {
      convertToCards: vi.fn().mockResolvedValue(0),
      getLastCardPushOutcome: () => ({ created: 0, reused: 0, unknown: 0, failed: 1 }),
    } as unknown as ExamApp;
    const nf = await manageStubbornWrongsToCards(failedApp, "bank-1", "题库", [stubbornItem], qMap, true, showMessage);
    expect(nf).toBe(0);
    expect(String(showMessage.mock.calls.at(-1)?.[0])).toContain("未全部成功");
    expect(String(showMessage.mock.calls.at(-1)?.[0])).not.toContain("✓");

    const zeroApp = {
      convertToCards: vi.fn().mockResolvedValue(0),
      getLastCardPushOutcome: () => ({ created: 0, reused: 1, unknown: 0, failed: 0 }),
    } as unknown as ExamApp;
    await manageStubbornWrongsToCards(zeroApp, "bank-1", "题库", [stubbornItem], qMap, true, showMessage);
    expect(String(showMessage.mock.calls.at(-1)?.[0])).toContain("未新增托管");
    expect(String(showMessage.mock.calls.at(-1)?.[0])).not.toContain("✓");
  });
});
