/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { evaluateReviewWrongs, startReviewReminderScheduler } from "../src/core/reviewReminder";
import { lvNotify } from "../src/libs/lv-notice-kit";
import { CATEGORY_DAILY_REVIEW } from "../src/libs/notice";
import type { WrongItem } from "../src/core/types";

describe("ReviewReminder 每日定时错题复习提醒引擎单元测试", () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    lvNotify.clearCategoryMute?.(CATEGORY_DAILY_REVIEW);
    lvNotify.clearCategorySnooze?.(CATEGORY_DAILY_REVIEW);
    const host = document.getElementById("lv-notice-host");
    if (host) host.remove();
    delete (window as any).__LV_NOTICE_HUB__;
    delete (window as any).__LV_TICKER__;
    const fr = (window as any).__LV_FIRST_RUN_STATE__;
    if (fr) { fr.active = 0; fr.pending = []; }
    delete (window as any).__LV_FIRST_RUN_STATE__;
    delete (window as any).__LV_MUTE_UNTIL_CACHE__;
    delete (window as any).__LV_SNOOZE_UNTIL_CACHE__;
  });

  afterEach(() => {
    vi.useRealTimers();
    const hub = (window as any).__LV_NOTICE_HUB__;
    if (hub) hub.destroy();
    const ticker = (window as any).__LV_TICKER__;
    if (ticker) ticker.destroy();
    const fr = (window as any).__LV_FIRST_RUN_STATE__;
    if (fr) { fr.active = 0; fr.pending = []; }
    delete (window as any).__LV_FIRST_RUN_STATE__;
    delete (window as any).__LV_MUTE_UNTIL_CACHE__;
    delete (window as any).__LV_SNOOZE_UNTIL_CACHE__;
    const host = document.getElementById("lv-notice-host");
    if (host) host.remove();
  });

  function createMockApp(wrongItems: WrongItem[]) {
    return {
      wrongItems: () => wrongItems,
    } as any;
  }

  it("evaluateReviewWrongs 正确识别处于艾宾浩斯周期的错题", () => {
    const now = 1700000000000;
    const dayMs = 86400000;

    const items: WrongItem[] = [
      // 刚做错 2 小时：暂不属于临界期（>= 12 小时才算入第一轮复习）
      { qid: "q-fresh", status: "active", wrongCount: 1, firstWrongAt: now - 7200000, lastWrongAt: now - 7200000 },
      // 做错 1 天：处于黄金抢救期
      { qid: "q-1d", status: "active", wrongCount: 2, firstWrongAt: now - 2 * dayMs, lastWrongAt: now - dayMs },
      // 做错 3 天：处于拐点期
      { qid: "q-3d", status: "active", wrongCount: 1, firstWrongAt: now - 3 * dayMs, lastWrongAt: now - 3 * dayMs },
      // 做错 50 天：超过 30 天周期
      { qid: "q-old", status: "active", wrongCount: 1, firstWrongAt: now - 50 * dayMs, lastWrongAt: now - 50 * dayMs },
      // 已归档掌握：不应计入
      { qid: "q-mastered", status: "mastered" as any, wrongCount: 1, firstWrongAt: now - dayMs, lastWrongAt: now - dayMs },
    ];

    const app = createMockApp(items);
    const stats = evaluateReviewWrongs(app, now);

    expect(stats.totalActiveWrongs).toBe(4);
    expect(stats.criticalDueCount).toBe(2);
    expect(stats.items.map((i) => i.qid)).toEqual(["q-1d", "q-3d"]);
  });

  it("evaluateReviewWrongs 当无严格临界错题时返回 criticalDueCount=0 与 items=[] 静默，不回退全部在册错题", () => {
    const now = 1700000000000;
    const items: WrongItem[] = [
      { qid: "q-fresh", status: "active", wrongCount: 1, firstWrongAt: now - 1000, lastWrongAt: now - 1000 },
    ];

    const app = createMockApp(items);
    const stats = evaluateReviewWrongs(app, now);

    expect(stats.totalActiveWrongs).toBe(1);
    expect(stats.criticalDueCount).toBe(0);
    expect(stats.items).toEqual([]);
  });

  it("startReviewReminderScheduler 支持静默探测并在免打扰时跳过", () => {
    vi.useFakeTimers();
    let reviewTriggered = false;

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    // 设置今日免打扰
    lvNotify.muteToday(CATEGORY_DAILY_REVIEW);

    const scheduler = startReviewReminderScheduler(app, () => {
      reviewTriggered = true;
    });

    // 延迟 5 秒探测
    vi.advanceTimersByTime(6000);
    const host = document.getElementById("lv-notice-host");
    expect(host?.querySelector(".lv-notice-card")).toBeNull();
    expect(reviewTriggered).toBe(false);

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("startReviewReminderScheduler 未免打扰时正常弹出提醒并在点击时跳转", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 15, 14, 0, 0));
    let reviewTriggered = false;

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(app, () => {
      reviewTriggered = true;
    });

    vi.advanceTimersByTime(5500);
    const host = document.getElementById("lv-notice-host");
    const card = host?.querySelector(".lv-notice-card");
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("每日错题复习到期提醒");

    const btn = card?.querySelector(".lv-notice-btn--primary") as HTMLButtonElement;
    btn.click();
    expect(reviewTriggered).toBe(true);

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("深夜 (23:00~08:00) 自动巡检激活防打扰，不主动弹送提醒卡片", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 15, 23, 30, 0)); // 23:30 深夜

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(6000);

    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("snoozeCategory 稍后提醒能够拦截周期心跳与巡检卡片", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 15, 14, 0, 0));

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    // 用户在 14:00 点了稍后提醒 2 小时
    lvNotify.snoozeCategory(CATEGORY_DAILY_REVIEW, 2 * 3600 * 1000);
    expect(lvNotify.isCategorySnoozed(CATEGORY_DAILY_REVIEW)).toBe(true);

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(5500);

    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("冷却防抖能够在 4 小时内抑制重复弹卡", () => {
    vi.useFakeTimers();
    const baseTime = new Date(2026, 10, 15, 14, 0, 0).getTime();
    vi.setSystemTime(baseTime);

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: baseTime - 86400000, lastWrongAt: baseTime - 86400000 },
    ];
    const app = createMockApp(items);

    // 记录刚刚在 10 分钟前弹过
    localStorage.setItem("lv_exam_review_reminder_last_ts", String(baseTime - 10 * 60 * 1000));

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(5500);

    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("lvTicker.onDateCross 能够成功触发跨日回调并重新计算复习集", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 16, 23, 55, 0));
    let crossedDate = "";
    const items: WrongItem[] = [
      { qid: "q-1", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(
      app,
      () => {},
      (dateKey) => {
        crossedDate = dateKey;
      },
    );

    // 将虚拟时间前进 10 分钟跨越零点（避免 25h 空转 9000 次 10s tick 触发 Vitest 超时）
    vi.advanceTimersByTime(10 * 60 * 1000);

    expect(crossedDate).toBe("2026-11-17");
    scheduler.dispose();
    vi.useRealTimers();
  });

  it("withDocLock 能够将针对同一文档的并发写入任务严格排队串行化", async () => {
    const { withDocLock } = await import("../src/libs/lv-notice-kit");
    const docId = "doc-test-concurrent-lock";
    const log: string[] = [];

    const task1 = withDocLock(docId, async () => {
      log.push("start-1");
      await new Promise((resolve) => setTimeout(resolve, 50));
      log.push("end-1");
      return "res-1";
    });

    const task2 = withDocLock(docId, async () => {
      log.push("start-2");
      await new Promise((resolve) => setTimeout(resolve, 20));
      log.push("end-2");
      return "res-2";
    });

    const [r1, r2] = await Promise.all([task1, task2]);

    expect(r1).toBe("res-1");
    expect(r2).toBe("res-2");
    // 任务 1 必须完整结束后，任务 2 才能开始（串行排队）
    expect(log).toEqual(["start-1", "end-1", "start-2", "end-2"]);
  });

  it("当持久化开关 isEnabled 返回 false 时彻底静默，不弹出任何通知卡片", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 16, 14, 0, 0));

    const items: WrongItem[] = [
      { qid: "q-due", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    // 用户在设置中关闭了「每日错题到期提醒」
    const scheduler = startReviewReminderScheduler(
      app,
      () => {},
      undefined,
      () => false, // reviewReminderEnabled = false
    );

    vi.advanceTimersByTime(6000);
    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("卡片包含「未来一周不通知」长效静音选项（doc#59 首启卡防误永久静音），点击后免打扰生效且不再重复弹出", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 14, 0, 0));

    const items: WrongItem[] = [
      { qid: "q-due-forever", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(5500);

    const card = document.querySelector(".lv-notice-card");
    expect(card).not.toBeNull();

    // 查找包含「未来一周不通知」的长效静音按钮（firstRun 卡片按 doc#59 隐藏「永久不再通知」）
    const snoozeBtns = Array.from(card?.querySelectorAll<HTMLButtonElement>("[data-snooze-idx]") || []);
    const muteWeekBtn = snoozeBtns.find((b) => b.textContent?.includes("未来一周不通知"));
    expect(muteWeekBtn).toBeDefined();

    // 点击未来一周不通知
    muteWeekBtn?.click();

    // 验证分类已进入免打扰
    expect(lvNotify.isCategoryMuted(CATEGORY_DAILY_REVIEW)).toBe(true);

    // 下一个周期心跳（如 10 分钟后）不再弹卡
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("点击卡片右上角✕关闭按钮时，只收起卡片不误触今日免打扰，且冷却期内不会高频复弹", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 14, 0, 0));

    const items: WrongItem[] = [
      { qid: "q-due-dismiss", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(5500);

    const card = document.querySelector(".lv-notice-card");
    expect(card).not.toBeNull();

    // 点击右上角关闭按钮
    const closeBtn = card?.querySelector<HTMLButtonElement>('[data-role="close"]');
    expect(closeBtn).not.toBeNull();
    closeBtn?.click();

    // 验证卡片已离场且不会偷调 muteToday（保障「稍后提醒」不被杀死）
    expect(document.querySelector(".lv-notice-card")).toBeNull();
    expect(lvNotify.isMutedToday(CATEGORY_DAILY_REVIEW)).toBe(false);

    // 4 小时冷却期内下一次心跳（如 10 分钟后）仍不复弹
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });

  it("当 localStorage 中的 lv_exam_review_reminder_disabled 为 true 时彻底静默", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 14, 0, 0));
    localStorage.setItem("lv_exam_review_reminder_disabled", "true");

    const items: WrongItem[] = [
      { qid: "q-due-disabled", status: "active", wrongCount: 1, firstWrongAt: Date.now() - 86400000, lastWrongAt: Date.now() - 86400000 },
    ];
    const app = createMockApp(items);

    const scheduler = startReviewReminderScheduler(app, () => {});
    vi.advanceTimersByTime(6000);

    expect(document.querySelector(".lv-notice-card")).toBeNull();

    scheduler.dispose();
    vi.useRealTimers();
  });
});
