// @vitest-environment jsdom
// A-E-06① 错题行主操作收敛 ≤2 + 更多菜单/移动 bottom sheet 回归
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { mount, tick, unmount } from "svelte";
import type { Question } from "@/core/types";
import WrongbookRowActions from "@/ui/practice/WrongbookRowActions.svelte";
import WrongbookStudioView from "@/ui/practice/WrongbookStudioView.svelte";

const t = (k: string, fb?: string) => {
  const map: Record<string, string> = {
    "wrongbook.retry": "重练",
    "wrongbook.mastered": "掌握",
    "wrongbook.openOrigin": "打开原题",
    "wrongbook.pushCardShort": "推闪卡",
    "wrongbook.motherQuestion": "追踪母题",
    "wrongbook.variantMachine": "变式题机",
    "wrongbook.rootCause": "根因溯源",
    "wrongbook.snooze7": "延后 7 天",
    "wrongbook.archive": "归档",
    "wrongbook.unarchive": "取消归档",
    "wrongbook.restoreToActive": "恢复在册",
    "wrongbook.sameKp": "同考点",
    "wrongbook.moreActions": "更多",
    "wrongbook.moreActionsAria": "更多错题操作",
    "wrongbook.masteredTip": "标记掌握",
    "wrongbook.sameKpTip": "同考点重练",
    "wrongbook.archiveTip": "归档错题",
    "reflection.add": "写反思",
    "reflection.edit": "改反思",
    "common.close": "收起",
  };
  return map[k] ?? fb ?? k;
};

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("680px") ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

let mounted: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of mounted) await unmount(app);
  mounted = [];
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function mountActions(overrides: Record<string, unknown> = {}) {
  const target = document.createElement("div");
  document.body.appendChild(target);
  const onclickA = vi.fn();
  const onclickB = vi.fn();
  const onclickMore = vi.fn();
  const app = mount(WrongbookRowActions, {
    target,
    props: {
      t,
      rowKey: "q1",
      primary: [
        { key: "retry", label: "重练", icon: "play", variant: "primary", onclick: onclickA },
        { key: "mastered", label: "掌握", icon: "check", variant: "ghost", onclick: onclickB },
      ],
      more: [
        { key: "openOrigin", label: "打开原题", icon: "pin", onclick: vi.fn() },
        { key: "reflection", label: "写反思", icon: "pencil", onclick: vi.fn() },
        { key: "snooze", label: "延后 7 天", icon: "clock", onclick: onclickMore },
      ],
      ...overrides,
    } as any,
  });
  mounted.push(app);
  return { target, app, onclickA, onclickB, onclickMore };
}

describe("A-E-06① WrongbookRowActions", () => {
  it("仅渲染 ≤2 主操作 + 更多触发；点击主操作与菜单项分别触发回调并收起菜单", async () => {
    mockMatchMedia(false);
    const { target, onclickA, onclickMore } = mountActions();
    const root = target.querySelector<HTMLElement>(".lv-wb-actions")!;
    const primaryButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(":scope > button:not(.lv-wb-actions-trigger)"));
    expect(primaryButtons.length).toBeLessThanOrEqual(2);
    expect(root.querySelectorAll(".lv-wb-actions-trigger").length).toBe(1);
    expect(root.querySelector(".lv-wb-actions-trigger")?.getAttribute("aria-haspopup")).toBe("menu");

    primaryButtons[0].click();
    expect(onclickA).toHaveBeenCalledTimes(1);

    root.querySelector<HTMLButtonElement>(".lv-wb-actions-trigger")!.click();
    await tick();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu).toBeTruthy();
    expect(menu.classList.contains("is-sheet")).toBe(false);
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    expect(items.map((item) => item.textContent?.trim())).toEqual(["打开原题", "写反思", "延后 7 天"]);
    items[2].focus();
    items[2].click();
    expect(onclickMore).toHaveBeenCalledTimes(1);
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("Esc 关闭菜单并把焦点还给触发按钮；外点关闭；禁用态/忙碌态透传", async () => {
    mockMatchMedia(false);
    const { target } = mountActions({
      primary: [
        { key: "retry", label: "重练", icon: "play", variant: "primary", onclick: vi.fn() },
        { key: "mastered", label: "…", icon: "check", variant: "ghost", disabled: true, busy: true, onclick: vi.fn() },
      ],
    });
    const trigger = target.querySelector<HTMLButtonElement>(".lv-wb-actions-trigger")!;
    const primary = target.querySelectorAll<HTMLButtonElement>(".lv-wb-actions > button:not(.lv-wb-actions-trigger)");
    expect(primary[1].disabled).toBe(true);
    expect(primary[1].getAttribute("aria-busy")).toBe("true");

    trigger.focus();
    trigger.click();
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    await tick();
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeTruthy();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("≤680px 移动端以 bottom sheet + 遮罩呈现；更多触发器隐藏条件为空 more 时不渲染", async () => {
    mockMatchMedia(true);
    const { target } = mountActions();
    const trigger = target.querySelector<HTMLButtonElement>(".lv-wb-actions-trigger")!;
    trigger.click();
    await tick();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.classList.contains("is-sheet")).toBe(true);
    expect(menu.querySelector(".lv-wb-actions-sheet-head")).toBeTruthy();
    expect(document.querySelector(".lv-wb-actions-backdrop")).toBeTruthy();
    menu.querySelector<HTMLButtonElement>(".lv-wb-actions-sheet-close")!.click();
    await tick();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    await tick();
    expect(document.activeElement).toBe(trigger);

    for (const app of mounted) await unmount(app);
    mounted = [];
    document.body.innerHTML = "";
    const target2 = document.createElement("div");
    document.body.appendChild(target2);
    const app2 = mount(WrongbookRowActions, {
      target: target2,
      props: { t, primary: [{ key: "retry", label: "重练", icon: "play", onclick: vi.fn() }], more: [] },
    });
    mounted.push(app2);
    expect(target2.querySelector(".lv-wb-actions-trigger")).toBeNull();
  });
});

describe("A-E-06① WrongbookStudioView 集成", () => {
  it("在册错题行只保留 重练+掌握 两个主操作，其余动作进入更多菜单；五个列表均接入统一组件", async () => {
    mockMatchMedia(false);
    const q: Question = {
      id: "q1",
      type: "single",
      stem: "测试题干",
      options: ["A", "B"],
      answer: "A",
      analysis: "",
      hash: "h1",
      blockId: "b1",
      rootId: "r1",
    } as Question;
    const w = { qid: "q1", wrongCount: 2, lastWrongAt: Date.now() };
    const onstartWrongFor = vi.fn();
    const onmasterWrong = vi.fn();
    const onsnoozeWrong = vi.fn();
    const ondiagnosePrereqs = vi.fn();
    const target = document.createElement("div");
    document.body.appendChild(target);
    const app = mount(WrongbookStudioView, {
      target,
      props: {
        wrongList: [w],
        eliminatedCount: 0,
        clearPct: 0,
        streakDays: 0,
        reasonCounts: { unknown: 0, careless: 0, trap: 0, unmarked: 0 },
        wbTab: "active",
        app: undefined,
        wbReasonFilter: "all",
        wbFilterStubborn: false,
        wbLadderFilter: "all",
        wbKpOptions: [],
        wbKpFilter: "",
        wbTagOptions: [],
        wbTagFilter: "",
        wbDocOptions: [],
        wbDocFilter: "",
        wbSortMode: "default",
        filteredWrongQueue: [w],
        shownWrongQueue: [w],
        wbQueueHasMore: false,
        onloadMoreWbQueue: vi.fn(),
        archivedWrongList: [],
        eliminatedWrongList: [],
        cbmHighrisk: [],
        cbmFragile: [],
        cbmHighriskQids: new Set<string>(),
        wrongQueue: [w],
        effectiveEliminateStreak: 2,
        printWrongBusy: false,
        cheatSheetBusy: false,
        hasCardsPlugin: true,
        wrongBusyId: "",
        cramCount: 0,
        bulkMasterBusy: false,
        questionMap: new Map<string, Question>([["q1", q]]),
        t,
        reasonOf: () => "",
        isStubbornWrong: () => false,
        getStubbornRemediation: () => ({ reasonText: "" }),
        onstartDrill: vi.fn(),
        onbackToEntry: vi.fn(),
        onprintWrongSheet: vi.fn(),
        onexportCheatSheet: vi.fn(),
        onsaveWrongbookAsDoc: vi.fn(),
        onsyncWrongbookToCards: vi.fn(),
        onlaunchWrongbookMockExam: vi.fn(),
        onstartFilteredWrongDrill: vi.fn(),
        onstartWrongFor,
        onsyncSingleWrongToCard: vi.fn(),
        ontraceMotherQuestion: vi.fn(),
        ondrillVariantFor: vi.fn(),
        onsnoozeWrong,
        onarchiveWrong: vi.fn(),
        onstartSameKpFor: vi.fn(),
        onmasterWrong,
        onrestoreWrongToActive: vi.fn(),
        onunarchiveWrong: vi.fn(),
        onmasterAllWrong: vi.fn(),
        onbrowseWrongFilter: vi.fn(),
        onchangeWbSortMode: vi.fn(),
        onstartCbmDrill: vi.fn(),
        onstartCustomDrill: vi.fn(),
        onstartBlindFlashDrill: vi.fn(),
        onopenInSiYuan: vi.fn(),
        ontracebackBlock: vi.fn(),
        ondiagnosePrereqs,
        oneditReflection: vi.fn(),
        onvariantPromoted: vi.fn(),
        onmanageStubbornToCards: vi.fn(),
        reflections: {},
        lastSavedWrongbookDoc: null,
        activeBankId: "",
      } as any,
    });
    mounted.push(app);
    await tick();
    const actions = target.querySelector<HTMLElement>('[data-wrongbook-actions="q1"]')!;
    expect(actions).toBeTruthy();
    const primary = Array.from(actions.querySelectorAll<HTMLButtonElement>(":scope > button:not(.lv-wb-actions-trigger)"));
    expect(primary.map((b) => b.textContent?.trim())).toEqual(["重练", "掌握"]);
    primary[0].click();
    primary[1].click();
    expect(onstartWrongFor).toHaveBeenCalledWith("q1");
    expect(onmasterWrong).toHaveBeenCalledWith("q1");

    actions.querySelector<HTMLButtonElement>(".lv-wb-actions-trigger")!.click();
    await tick();
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"] [role="menuitem"]'));
    const labels = items.map((item) => item.textContent?.trim());
    expect(labels).toEqual([
      "打开原题",
      "写反思",
      "推闪卡",
      "追踪母题",
      "变式题机",
      "根因溯源",
      "延后 7 天",
      "归档",
    ]);
    const snooze = items.find((item) => item.textContent?.includes("延后 7 天"))!;
    snooze.click();
    expect(onsnoozeWrong).toHaveBeenCalledWith("q1", 7);
    expect(ondiagnosePrereqs).not.toHaveBeenCalled();

    const wbSrc = readFileSync(resolve(__dirname, "..", "src/ui/practice/WrongbookStudioView.svelte"), "utf8");
    expect((wbSrc.match(/<WrongbookRowActions /g) ?? []).length).toBe(5);
    expect(wbSrc).toContain("activeRowActions");
    expect(wbSrc).toContain("cbmRowActions");
    expect(wbSrc).toContain("eliminatedRowActions");
    expect(wbSrc).toContain("archivedRowActions");
  });
});
