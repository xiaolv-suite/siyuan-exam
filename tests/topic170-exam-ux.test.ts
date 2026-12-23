// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { mount, tick, unmount } from "svelte";
import type { Question } from "@/core/types";

const dialogMocks = vi.hoisted(() => ({
  confirmDialogSync: vi.fn(async () => false),
}));

const studioServiceMocks = vi.hoisted(() => ({
  approveBatchQuestions: vi.fn(async (_app: unknown, _bankId: string, qs: Question[]) => ({
    approved: [...qs],
    failed: [] as Question[],
  })),
  restoreReviewQueue: vi.fn(async () => null),
  persistReviewQueue: vi.fn(async () => {}),
}));

vi.mock("@/libs/dialog", () => ({
  confirmDialogSync: dialogMocks.confirmDialogSync,
}));

vi.mock("@/ui/practice/services/aiStudioService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ui/practice/services/aiStudioService")>();
  return {
    ...actual,
    approveBatchQuestions: studioServiceMocks.approveBatchQuestions,
    restoreReviewQueue: studioServiceMocks.restoreReviewQueue,
    persistReviewQueue: studioServiceMocks.persistReviewQueue,
  };
});

import AiStudioView from "@/ui/practice/AiStudioView.svelte";
import StudioAiHost from "@/chunks/StudioAiHost.svelte";
import EntryStudioView from "@/ui/practice/EntryStudioView.svelte";
import * as keyboardService from "@/ui/practice/services/practiceKeyboardService";

const makeWarningQuestion = (id = "q-warn"): Question => ({
  id,
  type: "single",
  stem: "哪一项是正确的？",
  options: ["重复项", "重复项", "C", "D"],
  answer: "",
  analysis: "",
  hash: `h-${id}`,
});

const makeCleanQuestion = (id = "q-clean"): Question => ({
  id,
  type: "single",
  stem: "1 + 1 等于多少？",
  options: ["1", "2", "3", "4"],
  answer: "B",
  analysis: "基础加法",
  hash: `h-${id}`,
});

const t = (k: string, fb?: string) => {
  const map: Record<string, string> = {
    "ai.queue": "待审核候选队列",
    "ai.approveAll": "入库全部",
    "ai.batchAllOk": "已入库 {n} 题",
    "ai.batchPartial": "失败 {f}/{t}",
    "ai.saved": "已入库",
    "ai.title": "AI 出题",
    "ai.source": "出题材料",
    "ai.generate": "开始生成",
    "ai.pendingBadge": "待审核",
    "ai.channel.siyuan": "思源 AI",
    "ai.channel.openai": "自定义接口",
    "ai.endpointTitle": "接口地址",
    "ai.pipelineNote": "生成后需审核",
    "qtype.single": "单选题",
    "head.ai.eyebrow": "AI",
    "head.ai.title": "AI 出题",
    "head.ai.desc": "描述",
    "mode.practice": "练习",
    "entry.days": "天",
  };
  return map[k] ?? fb ?? k;
};

describe("topic#170 小驴考试 EX-P0-1 / EX-UX-02 / EX-UX-05", () => {
  let mounted: Array<Record<string, unknown>> = [];
  const origInnerWidth = window.innerWidth;
  const origResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    mounted = [];
    dialogMocks.confirmDialogSync.mockReset().mockResolvedValue(false);
    studioServiceMocks.approveBatchQuestions.mockClear();
    studioServiceMocks.restoreReviewQueue.mockReset().mockResolvedValue(null);
    studioServiceMocks.persistReviewQueue.mockClear();
  });

  afterEach(async () => {
    for (const app of mounted) {
      await unmount(app);
    }
    mounted = [];
    document.body.innerHTML = "";
    Object.defineProperty(window, "innerWidth", { value: origInnerWidth, configurable: true, writable: true });
    globalThis.ResizeObserver = origResizeObserver;
    vi.restoreAllMocks();
  });

  it("EX-P0-1 (UI): 0 已确认且含 warning 时降级「入库全部」、高亮「批量确认无警告」并去重标题", async () => {
    const target = document.createElement("div");
    document.body.appendChild(target);
    const onapproveAll = vi.fn();
    const app = mount(AiStudioView, {
      target,
      props: {
        hasBank: true,
        activeBankId: "bank-1",
        banks: [{ id: "bank-1", name: "测试题库" } as any],
        aiCustomEndpointSet: false,
        aiKeyConfigured: true,
        aiError: "",
        aiSource: "材料内容",
        aiSourceOrigin: "",
        gleanAvailable: false,
        gleanBusy: false,
        gleanError: "",
        gleanErrorAction: "load",
        gleanPendingDone: [],
        gleanDoneBusy: false,
        gleanDoneNote: "",
        aiCount: 2,
        aiDifficulty: "medium",
        aiPreset: "default",
        aiQuality: "standard",
        aiKp: "",
        aiCustomHint: "",
        aiBusy: false,
        aiRegenBusy: "",
        aiMutationBusy: false,
        aiUsageTotal: null,
        aiQueue: [makeWarningQuestion(), makeCleanQuestion()],
        aiRejected: [],
        aiDuplicates: 0,
        aiCost: "",
        aiQueueBankId: "bank-1",
        aiSaved: 0,
        editingAiId: "",
        aiEditDraft: null,
        aiEditError: "",
        aiTaskLog: [],
        t,
        onback: vi.fn(),
        onchangeView: vi.fn(),
        onfromDoc: vi.fn(),
        onimportGlean: vi.fn(),
        onmarkGleanDone: vi.fn(),
        ongenerate: vi.fn(),
        oncancel: vi.fn(),
        onretryRejected: vi.fn(),
        onapproveAll,
        onclearQueue: vi.fn(),
        onstartEdit: vi.fn(),
        onsaveEdit: vi.fn(),
        oncancelEdit: vi.fn(),
        onapproveOne: vi.fn(),
        onregenOne: vi.fn(),
        ondropOne: vi.fn(),
      },
    });
    mounted.push(app);
    await tick();

    const buttons = Array.from(target.querySelectorAll("button"));
    const approveAllBtn = buttons.find((b) => b.textContent?.includes("入库全部"));
    const confirmCleanBtn = buttons.find((b) => b.textContent?.includes("批量确认无警告"));
    expect(approveAllBtn).toBeTruthy();
    expect(confirmCleanBtn).toBeTruthy();
    expect(approveAllBtn!.classList.contains("lv-btn--primary")).toBe(false);
    expect(confirmCleanBtn!.classList.contains("lv-btn--primary")).toBe(true);

    const review = target.querySelector(".lv-ai-review")!;
    const queueLabelMatches = (review.textContent ?? "").match(/待审核候选队列/g) ?? [];
    expect(queueLabelMatches).toHaveLength(1);
  });

  it("EX-P0-1 (Host): 含 warning 点「入库全部」取消时不写入，确认后才写入", async () => {
    const warnQ = makeWarningQuestion();
    const cleanQ = makeCleanQuestion();
    studioServiceMocks.restoreReviewQueue.mockResolvedValue({
      bankId: "bank-1",
      queue: [warnQ, cleanQ],
    } as any);

    const target = document.createElement("div");
    document.body.appendChild(target);
    const app = mount(StudioAiHost, {
      target,
      props: {
        initialProps: {
          app: {
            addQuestion: vi.fn(),
            loadAux: vi.fn(async () => null),
            saveAux: vi.fn(async () => {}),
            aiUsage: vi.fn(async () => ({ totalTokens: 0, totalCalls: 0 })),
          } as any,
          plugin: { data: {} },
          hasBank: true,
          activeBankId: "bank-1",
          banks: [{ id: "bank-1", name: "测试题库" } as any],
          offline: false,
          questionsCount: 0,
          aiTaskLog: [],
          readLocal: () => null,
          writeLocal: () => {},
          t,
          showMessage: vi.fn(),
          onback: vi.fn(),
          onchangeView: vi.fn(),
          onQuestionsApproved: vi.fn(async () => {}),
        },
      },
    });
    mounted.push(app);
    await new Promise((r) => setTimeout(r, 20));
    await tick();

    const approveAllBtn = Array.from(target.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("入库全部"),
    );
    expect(approveAllBtn).toBeTruthy();

    dialogMocks.confirmDialogSync.mockResolvedValueOnce(false);
    approveAllBtn!.click();
    await new Promise((r) => setTimeout(r, 20));
    await tick();
    expect(dialogMocks.confirmDialogSync).toHaveBeenCalledTimes(1);
    expect(studioServiceMocks.approveBatchQuestions).not.toHaveBeenCalled();

    dialogMocks.confirmDialogSync.mockResolvedValueOnce(true);
    approveAllBtn!.click();
    await new Promise((r) => setTimeout(r, 20));
    await tick();
    expect(dialogMocks.confirmDialogSync).toHaveBeenCalledTimes(2);
    expect(studioServiceMocks.approveBatchQuestions).toHaveBeenCalledTimes(1);
  });

  it("EX-UX-02: .lv-answer-actions 与 .lv-opt 等交互控件按 Enter/Space 放行原生激活，非交互区仍可提交", () => {
    const fn = (keyboardService as any).shouldYieldEnterSpaceToTarget;
    expect(typeof fn).toBe("function");

    const actions = document.createElement("div");
    actions.className = "lv-answer-actions";
    const hintBtn = document.createElement("button");
    hintBtn.textContent = "提示";
    actions.appendChild(hintBtn);
    const optBtn = document.createElement("button");
    optBtn.className = "lv-opt";
    const link = document.createElement("a");
    const stem = document.createElement("div");
    stem.className = "lv-stem";
    document.body.append(actions, optBtn, link, stem);

    expect(fn(hintBtn, "Enter")).toBe(true);
    expect(fn(hintBtn, " ")).toBe(true);
    expect(fn(optBtn, "Enter")).toBe(true);
    expect(fn(optBtn, " ")).toBe(true);
    expect(fn(link, "Enter")).toBe(true);
    expect(fn(stem, "Enter")).toBe(false);
    expect(fn(stem, " ")).toBe(false);
    expect(fn(hintBtn, "j")).toBe(false);

    const practiceSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/PracticeTab.svelte"), "utf8");
    expect(practiceSrc).not.toContain("closest('.lv-opt, .lv-answer-actions')");
    expect(practiceSrc).toContain("shouldYieldEnterSpaceToTarget");
  });

  it("EX-UX-05: EntryStudioView 折叠态随 .lv-exam-tab 容器宽度驱动（不依赖 window.innerWidth）", async () => {
    let roCallback: ResizeObserverCallback | null = null;
    let observedWidth = 480;

    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        roCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;

    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true, writable: true });

    const container = document.createElement("div");
    container.className = "lv-exam-tab";
    Object.defineProperty(container, "getBoundingClientRect", {
      value: () => ({ width: observedWidth, height: 800, top: 0, left: 0, right: observedWidth, bottom: 800 }),
      configurable: true,
    });
    document.body.appendChild(container);

    const app = mount(EntryStudioView, {
      target: container,
      props: {
        hasBank: true,
        creating: false,
        offline: false,
        creatingSample: false,
        SAMPLE_QUESTION_COUNT: 5,
        bankCreateError: "",
        newBankName: "",
        session: null,
        resumeBusy: false,
        exitBusy: false,
        resumeError: "",
        onboarding: false,
        practiceQuestions: [makeCleanQuestion()],
        questionsError: "",
        questionsLoaded: true,
        bankCategory: "general" as any,
        bankName: "测试题库",
        sampleNotice: "",
        loading: false,
        syncDocsBusy: false,
        banks: [{ id: "bank-1", name: "测试题库" }],
        plan: { queue: [], mix: [] },
        criticalForgettingKps: [],
        planTime: { minutes: 5 },
        todayQueue: [makeCleanQuestion()],
        weekAttemptTotal: 0,
        weekTrend: [],
        weekAttemptMax: 1,
        goalPct: 0,
        todayDone: 0,
        dailyGoalN: 20,
        streakDays: 0,
        wrongList: [],
        cramCount: 0,
        favoriteCount: 0,
        expKp: "",
        expKpRoots: [],
        expReason: "",
        expDays: 7,
        bankFileInput: null,
        t,
        planReasonText: () => "",
        weekDayLabel: () => "",
        oncreateSampleBank: vi.fn(),
        oncreateBank: vi.fn(),
        ondownloadTemplate: vi.fn(),
        oncreateAndImport: vi.fn(),
        onResume: vi.fn(),
        ondiscardSession: vi.fn(),
        onstartToday: vi.fn(),
        onstartDrill: vi.fn(),
        onstartRecite: vi.fn(),
        onopenMock: vi.fn(),
        onopenReport: vi.fn(),
        onrescueEbbinghausNow: vi.fn(),
        onnavView: vi.fn(),
        onloadMaterials: vi.fn(),
        onsyncBankDocs: vi.fn(),
        onexportBank: vi.fn(),
        onimportBank: vi.fn(),
        onexportWrong: vi.fn(),
        oncopyTodayReport: vi.fn(),
        oncopyChallengeCode: vi.fn(),
        onimportChallengeCode: vi.fn(),
        onopenInSiYuan: vi.fn(),
      } as any,
    });
    mounted.push(app);
    await tick();

    const details = container.querySelector("details.lv-mobile-folded-section") as HTMLDetailsElement;
    expect(details).toBeTruthy();
    // 1. 桌面窗口 1440px，但分屏容器 480px -> 应默认折叠
    expect(details.open).toBe(false);

    // 2. 窄屏 -> 旋转/扩宽到 >600px -> 必须自动展开，否则 summary 隐藏后整块不可见
    observedWidth = 900;
    roCallback?.([{ contentRect: { width: 900 } } as any], {} as any);
    await tick();
    expect(details.open).toBe(true);

    // 3. 宽屏 -> 缩窄到 <=600px -> 自动折叠
    observedWidth = 480;
    roCallback?.([{ contentRect: { width: 480 } } as any], {} as any);
    await tick();
    expect(details.open).toBe(false);

    // 4. 窄屏手动展开后再微调宽度（仍在 <=600px 内）-> 保留用户手动展开态
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    await tick();
    observedWidth = 420;
    roCallback?.([{ contentRect: { width: 420 } } as any], {} as any);
    await tick();
    expect(details.open).toBe(true);
  });
});
