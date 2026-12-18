// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { setupLayoutReadyEcosystem } from "../src/bootstrap/ecosystemBridge";
import { createKeyboardCropRect, adjustCropRectByKeyboard } from "../src/core/pdfCrop";

const ROOT = path.resolve(__dirname, "..");

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeEcosystem(overrides: {
  examApp?: any;
  ensureTier2Loaded?: () => Promise<void>;
} = {}) {
  const recorded: any[] = [];
  const disposers: Array<() => void> = [];
  let active = true;
  const defaultApp: any = {
    listBanks: () => [],
    derived: () => ({ byQuestion: new Map(), wrongbook: new Map(), days: new Map(), reciteStreak: new Map(), skipped: 0, clockAnomalies: 0 }),
    attempts: { all: () => [] },
    wrongItems: () => (active ? [{ qid: "q-1", status: "active", streakCorrect: 0, wrongCount: 1, firstWrongAt: 1, lastWrongAt: 1 }] : []),
    cardBridge: {
      resolveQidForCardBlock: vi.fn(async () => "q-1"),
      registerCardBlockMapping: vi.fn(),
    },
    recordAttempt: (ev: any) => recorded.push(ev),
    storageGateway: { onDidSave: () => () => {} },
  };
  const mockPlugin: any = {
    app: {},
    examApp: "examApp" in overrides ? overrides.examApp : defaultApp,
    disposer: {
      add: (fn: any) => {
        if (typeof fn === "function") disposers.push(fn);
        else if (typeof fn?.dispose === "function") disposers.push(() => fn.dispose());
      },
      addEvent: (_t: EventTarget, _name: string, _fn: EventListener) => undefined,
    },
    i18n: { "update.title": "更新", "update.seeChangelog": "详情" },
    eventBus: { on: vi.fn(), off: vi.fn() },
    ensureTier2Loaded: vi.fn(overrides.ensureTier2Loaded ?? (async () => undefined)),
    dumpData: async () => ({}),
    restoreData: async () => true,
    dispatchPublicStats: vi.fn(),
    settingUtils: { get: () => 2 },
    settingDefaults: new Map(),
    openExamHome: vi.fn(),
    openWrongbook: vi.fn(),
    openPractice: vi.fn(),
    openMock: vi.fn(),
    openReport: vi.fn(),
    searchOmni: vi.fn(),
  };
  setupLayoutReadyEcosystem(mockPlugin);
  return {
    mockPlugin,
    recorded,
    defaultApp,
    setActive: (v: boolean) => {
      active = v;
    },
    cleanup: () => disposers.forEach((fn) => fn()),
  };
}

describe("Phase 1 E-01 评分回流等待题库就绪/事件重放/去重键提前占位", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("冷启动：ensureTier2Loaded 完成前不记账，就绪后回流一次；并发同 operationID 只回落一次", async () => {
    const gate = deferred();
    const ctx = makeEcosystem({ examApp: undefined, ensureTier2Loaded: () => gate.promise });
    try {
      const makeEvt = () =>
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", deckID: "dk-1", rating: 3, operationID: "op-cold" },
        });
      const first = ctx.mockPlugin.cardsReviewedHandler(makeEvt());
      const duplicate = ctx.mockPlugin.cardsReviewedHandler(makeEvt());
      await Promise.resolve();
      expect(ctx.recorded).toHaveLength(0);
      expect(ctx.mockPlugin.ensureTier2Loaded).toHaveBeenCalledTimes(1);

      ctx.mockPlugin.examApp = ctx.defaultApp;
      gate.resolve();
      await Promise.all([first, duplicate]);
      expect(ctx.recorded).toHaveLength(1);
      expect(ctx.recorded[0]).toMatchObject({ qid: "q-1", verdict: "correct", selfRating: 3, mode: "flashcard" });
      expect(ctx.defaultApp.cardBridge.resolveQidForCardBlock).not.toHaveBeenCalled();
    } finally {
      ctx.cleanup();
    }
  });

  it("延迟就绪：ensureTier2Loaded resolve 后错题本才变为 active，本次评分仍回流", async () => {
    const gate = deferred();
    const ctx = makeEcosystem({ ensureTier2Loaded: () => gate.promise });
    try {
      const pending = ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-2", blockID: "blk-2", qid: "q-1", deckID: "dk-1", rating: 4, operationID: "op-delay" },
        }),
      );
      await Promise.resolve();
      expect(ctx.recorded).toHaveLength(0);

      ctx.setActive(true);
      gate.resolve();
      await pending;
      expect(ctx.recorded).toHaveLength(1);
      expect(ctx.recorded[0]).toMatchObject({ qid: "q-1", verdict: "correct", selfRating: 4 });
    } finally {
      ctx.cleanup();
    }
  });

  it("事件重放：ensure 先返回但题库层未就绪时入队，就绪后自动重放且不重复记账", async () => {
    vi.useFakeTimers();
    const ctx = makeEcosystem({ examApp: undefined, ensureTier2Loaded: async () => undefined });
    try {
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-3", blockID: "blk-3", qid: "q-1", deckID: "dk-1", rating: 2, operationID: "op-replay" },
        }),
      );
      expect(ctx.recorded).toHaveLength(0);

      ctx.mockPlugin.examApp = ctx.defaultApp;
      await vi.advanceTimersByTimeAsync(120);
      expect(ctx.recorded).toHaveLength(1);
      expect(ctx.recorded[0]).toMatchObject({ qid: "q-1", verdict: "not_attempted", selfRating: 2 });

      // 重放完成后同一幂等键再次到达也不会重复
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-3", blockID: "blk-3", qid: "q-1", deckID: "dk-1", rating: 2, operationID: "op-replay" },
        }),
      );
      await vi.advanceTimersByTimeAsync(120);
      expect(ctx.recorded).toHaveLength(1);
    } finally {
      ctx.cleanup();
    }
  });

  it("去重键提前占位：无 qid 的同键双派发只回落一次；无 stableKey 并发也不双记", async () => {
    const gate1 = deferred<string | null>();
    const gate2 = deferred<string | null>();
    const resolve = vi
      .fn()
      .mockImplementationOnce(() => gate1.promise)
      .mockImplementationOnce(() => gate2.promise);
    const ctx = makeEcosystem();
    ctx.defaultApp.cardBridge.resolveQidForCardBlock = resolve;
    try {
      const evt1 = () =>
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-4", blockID: "blk-4", deckID: "dk-1", rating: 3, operationID: "op-race" },
        });
      const p1 = ctx.mockPlugin.cardsReviewedHandler(evt1());
      const p2 = ctx.mockPlugin.cardsReviewedHandler(evt1());
      await Promise.resolve();
      await Promise.resolve();
      expect(resolve).toHaveBeenCalledTimes(1);
      gate1.resolve("q-1");
      await Promise.all([p1, p2]);
      expect(ctx.recorded).toHaveLength(1);

      const evt2 = () =>
        new CustomEvent("lv-cards:reviewed", {
          detail: { cardID: "c-5", blockID: "blk-5", deckID: "dk-1", rating: 3 },
        });
      const p3 = ctx.mockPlugin.cardsReviewedHandler(evt2());
      const p4 = ctx.mockPlugin.cardsReviewedHandler(evt2());
      await Promise.resolve();
      await Promise.resolve();
      expect(resolve).toHaveBeenCalledTimes(2);
      gate2.resolve("q-1");
      await Promise.all([p3, p4]);
      expect(ctx.recorded).toHaveLength(2);
    } finally {
      ctx.cleanup();
    }
  });
});

describe("Phase 1 E-02 9–11px 字号清零 + PDF 框选画布键盘路径", () => {
  const SRC = path.join(ROOT, "src");
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = path.relative(SRC, full).replace(/\\/g, "/");
      if (rel === "libs" || rel.startsWith("libs/")) continue;
      if (fs.statSync(full).isDirectory()) walk(full, out);
      else if (/\.(svelte|scss|css|ts)$/.test(name)) out.push(full);
    }
    return out;
  };

  it("考试自有样式与组件无 <12px 字号声明，字体 token 均 >=12px", () => {
    const violations: string[] = [];
    for (const file of walk(SRC)) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        const ln = idx + 1;
        const smallPx = line.match(/font-size\s*[:=]\s*["']?\s*(\d+(?:\.\d+)?)px/);
        if (smallPx && Number(smallPx[1]) < 12) violations.push(`${rel}:${ln} font-size ${smallPx[1]}px`);
        const svgSize = line.match(/font-size="(\d+(?:\.\d+)?)"/);
        if (svgSize && Number(svgSize[1]) < 12) violations.push(`${rel}:${ln} svg font-size ${svgSize[1]}`);
        const token = line.match(/--lv-font-size-[\w-]+\s*:\s*(\d+(?:\.\d+)?)px/);
        if (token && Number(token[1]) < 12) violations.push(`${rel}:${ln} token ${token[1]}px`);
      });
    }
    expect(violations).toEqual([]);
  });

  it("PDF 键盘框选纯函数：初始化、移动、Shift 缩放、Alt/步长与边界钳位", () => {
    const initial = createKeyboardCropRect(400, 300);
    expect(initial.width).toBeGreaterThanOrEqual(12);
    expect(initial.height).toBeGreaterThanOrEqual(12);
    expect(initial.x).toBeGreaterThanOrEqual(0);
    expect(initial.y).toBeGreaterThanOrEqual(0);
    expect(initial.x + initial.width).toBeLessThanOrEqual(400);
    expect(initial.y + initial.height).toBeLessThanOrEqual(300);

    const moved = adjustCropRectByKeyboard(initial, "ArrowLeft", false, 400, 300, 8, 12)!;
    expect(moved.x).toBe(Math.max(0, initial.x - 8));
    expect(moved.y).toBe(initial.y);
    const edged = adjustCropRectByKeyboard({ x: 0, y: 0, width: 100, height: 80 }, "ArrowLeft", false, 400, 300, 8, 12)!;
    expect(edged.x).toBe(0);
    const clamped = adjustCropRectByKeyboard({ x: 350, y: 250, width: 100, height: 80 }, "ArrowRight", false, 400, 300, 8, 12)!;
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(400);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(300);

    const widened = adjustCropRectByKeyboard({ x: 100, y: 100, width: 50, height: 40 }, "ArrowRight", true, 400, 300, 8, 12)!;
    expect(widened.width).toBe(58);
    const narrowedMin = adjustCropRectByKeyboard({ x: 100, y: 100, width: 14, height: 40 }, "ArrowLeft", true, 400, 300, 8, 12)!;
    expect(narrowedMin.width).toBe(12);
    const maxH = adjustCropRectByKeyboard({ x: 100, y: 100, width: 50, height: 196 }, "ArrowDown", true, 400, 300, 8, 12)!;
    expect(maxH.height).toBe(200);
    expect(adjustCropRectByKeyboard(initial, "Tab", false, 400, 300)).toBeNull();
  });

  it("PdfCropModal 框选画布具备焦点、方向键、确认/取消语义与可见提示", () => {
    const src = fs.readFileSync(path.join(SRC, "ui/practice/PdfCropModal.svelte"), "utf8");
    expect(src).toContain('role="application"');
    expect(src).toContain('tabindex="0"');
    expect(src).toContain('aria-describedby="lv-crop-keyboard-hint"');
    expect(src).toMatch(/aria-label="PDF 页面矩形框选画布：方向键移动选区/);
    expect(src).toContain("onkeydown={handleCanvasKeydown}");
    expect(src).toContain("lv-crop-keyboard-hint");
    expect(src).toContain("键盘框选");
    expect(src).toContain("overlayEl?.focus()");
    expect(src).toContain("createKeyboardCropRect");
    expect(src).toContain("adjustCropRectByKeyboard");
    expect(src).toMatch(/e\.key === "Enter"[\s\S]{0,120}commitKeyboardSelection\(\)/);
    expect(src).toMatch(/e\.key === "Escape"[\s\S]{0,160}if \(selectionDisplayRect\) \{\s*clearSelection\(\);\s*\} else \{\s*onclose\(\);/);
    expect(src).toMatch(/\.lv-crop-overlay:focus-visible\s*\{[^}]*outline:/);
    expect(src).not.toContain(":has(");
  });
});
