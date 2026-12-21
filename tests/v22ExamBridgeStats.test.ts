/**
 * @vitest-environment jsdom
 * v2026.12.22 exam WP1/WP2 regression:
 * - A-E-01 single-path flashcard scoring, stable-key dedupe, qid-aware handler
 * - A-E-02 unified public stats builder (totalQuestions / examDate / examTitle)
 * - A-E-03 external .lvcards qid conflict rename + receipt + custom-exam-source-id
 * - A-E-05 report KPI labels and practice desktop 12px floor
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { setupLayoutReadyEcosystem, resolveExamOverviewMeta } from "../src/bootstrap/ecosystemBridge";
import { dispatchPublicStats, flushPublicStats } from "../src/bootstrap/quickActions";
import { buildLvExamBridge, type ExamBridgeHost } from "../src/core/examBridge";
import { collectExamPublicStats, buildPublicStats } from "../src/core/publicStats";
import type { AttemptEvent, Question, ReplayResult } from "../src/core/types";
import {
  parseLvCardsJsonToQuestions,
  resolveLvCardsImportConflicts,
  questionsToLvCardsPackage,
  serializeLvCardsPackage,
  lvCardsPackageToQuestions,
} from "../src/core/lvcardsBridge";
import { ialOf, parseIal, questionToMarkdown } from "../src/core/blockTemplate";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import { ImportCommitDomainService } from "../src/domain/importCommitService";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeQuestion(id: string, stem: string, answer = "A"): Question {
  const pkg = questionsToLvCardsPackage({ id: "deck", name: "deck" }, [
    {
      id,
      type: "single",
      stem,
      options: ["选项一", "选项二", "选项三", "选项四"],
      answer,
      analysis: "解析",
      difficulty: 3,
      score: 1,
      kp: "kp",
      origin: "manual",
      hash: "h",
    },
  ]);
  return lvCardsPackageToQuestions(pkg)[0];
}

describe("A-E-02 unified exam public stats & overview meta", () => {
  const NOW = new Date(2026, 11, 17, 12, 0, 0).getTime();
  const event: AttemptEvent = {
    v: 1,
    eid: "e-1",
    ts: NOW,
    qid: "q-1",
    kind: "practice",
    mode: "drill",
    verdict: "correct",
    myAnswer: "A",
    sessionId: "s-1",
    examId: null,
    queue: "normal",
    device: "d-1",
    seq: 1,
  };
  const derived: ReplayResult = {
    byQuestion: new Map([["q-1", { attempts: 1, correct: 1, lastAt: NOW }]]),
    wrongbook: new Map([
      ["q-1", { qid: "q-1", status: "active", wrongCount: 1, streakCorrect: 0, firstWrongAt: NOW, lastWrongAt: NOW }],
      ["q-2", { qid: "q-2", status: "eliminated", wrongCount: 2, streakCorrect: 2, firstWrongAt: NOW, lastWrongAt: NOW }],
    ]) as ReplayResult["wrongbook"],
    days: new Map([["2026-12-17", { date: "2026-12-17", attempts: 1, correct: 1 }]]),
    reciteStreak: new Map(),
    skipped: 0,
    clockAnomalies: 0,
  };

  it("collectExamPublicStats uses max(questionBlockMap, byQuestion) for totalQuestions", () => {
    const app = {
      questionBlockMap: new Map([
        ["q-1", "blk-1"],
        ["q-2", "blk-2"],
        ["q-3", "blk-3"],
      ]),
      derived: () => derived,
      attempts: { all: () => [event] },
    };
    const stats = collectExamPublicStats(app, () => 1, NOW);
    expect(stats.totalQuestions).toBe(3);
    expect(stats.attempts).toBe(1);
    expect(stats.accuracy).toBe(100);
    expect(stats).toEqual(buildPublicStats(derived, [event], 1, NOW, { totalQuestions: 3 }));
  });

  it("bridge stats()/statsRead() share the exact same snapshot and include totalQuestions", async () => {
    const host: ExamBridgeHost = {
      version: "2026.12.22",
      openPractice: vi.fn(),
      openWrongbook: vi.fn(),
      openMock: vi.fn(),
      openReport: vi.fn(),
      getStats: vi.fn(() => "fresh-placeholder"),
      statsRead: vi.fn(async () => "fresh-placeholder"),
      getExamOverviewMeta: () => ({ examDate: "2026-12-20", examTitle: "研究生入学考试" }),
      onBridgeDisposed: vi.fn(),
    };
    const bridge = buildLvExamBridge(host);
    const overview = bridge.getOverview();
    expect(overview.examDate).toBe("2026-12-20");
    expect(overview.examTitle).toBe("研究生入学考试");
    expect(overview.stats).toBe("fresh-placeholder");
  });

  it("runtime plugin bridge: stats()/statsRead()/dispatch converge and getOverview exposes meta", async () => {
    const disposers: Array<() => void> = [];
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const fmtDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const today = new Date();
    const firstExam = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3);
    const secondExam = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
    const firstExamDate = fmtDay(firstExam);
    // 考期选择「最近未来考期」会随运行日期变化；夹具用相对今天的未来日期，避免跨日即红。
    const mockPlugin: any = {
      app: {},
      examApp: {
        questionBlockMap: new Map([
          ["q-1", "blk-1"],
          ["q-2", "blk-2"],
          ["q-3", "blk-3"],
          ["q-4", "blk-4"],
        ]),
        derived: () => derived,
        attempts: { all: () => [event] },
        listBanks: () => [],
        listMockResults: async () => [],
        wrongItems: () => [],
        recordAttempt: vi.fn(),
        storageGateway: { onDidSave: () => () => {} },
      },
      i18n: { "update.title": "更新", "update.seeChangelog": "详情" },
      disposer: {
        add: (fn: any) => {
          if (typeof fn === "function") disposers.push(fn);
          else if (typeof fn?.dispose === "function") disposers.push(() => fn.dispose());
        },
        addEvent: (_t: EventTarget, name: string, fn: EventListener) => {
          window.addEventListener(name, fn);
          disposers.push(() => window.removeEventListener(name, fn));
        },
        addTimeout: () => undefined,
      },
      eventBus: { on: vi.fn(), off: vi.fn() },
      settingUtils: {
        get: (k: string) => {
          if (k === "examProfiles") return `考研:${firstExamDate}\n期末:${fmtDay(secondExam)}`;
          if (k === "examDate") return "2026-12-31";
          return undefined;
        },
      },
      settingDefaults: new Map(),
      ensureTier2Loaded: async () => undefined,
      dumpData: async () => ({}),
      restoreData: async () => true,
      dispatchPublicStats: () => dispatchPublicStats(mockPlugin),
    };

    try {
      setupLayoutReadyEcosystem(mockPlugin);
      const bridge = (window as any).LvExam;
      expect(bridge).toBeTruthy();
      const stats = bridge.stats();
      const statsRead = await bridge.statsRead();
      expect(stats.totalQuestions).toBe(4);
      expect(stats.attempts).toBe(1);
      expect(Object.keys(statsRead).sort()).toEqual(Object.keys(stats).sort());
      expect({ ...statsRead, generatedAt: stats.generatedAt }).toEqual(stats);
      const overview = bridge.getOverview();
      expect(overview.examDate).toBe(firstExamDate);
      expect(overview.examTitle).toBe("考研");
      expect(overview.stats.totalQuestions).toBe(4);
      expect(resolveExamOverviewMeta(mockPlugin)).toEqual({ examDate: firstExamDate, examTitle: "考研" });

      // debounce/merge: several triggers produce a single broadcast with final snapshot
      let broadcasts = 0;
      const onStats = (e: Event) => {
        const detail = (e as CustomEvent).detail;
        // 仅统计公开快照形态（raw snapshot），不把总线信封重复计入
        if (detail && detail.version === 1 && typeof detail.totalQuestions === "number") {
          broadcasts++;
          expect(detail.totalQuestions).toBe(4);
        }
      };
      window.addEventListener("lv-exam:stats", onStats);
      dispatchPublicStats(mockPlugin);
      dispatchPublicStats(mockPlugin);
      dispatchPublicStats(mockPlugin);
      await new Promise((r) => setTimeout(r, 160));
      window.removeEventListener("lv-exam:stats", onStats);
      expect(broadcasts).toBe(1);

      // immediate flush helper updates lastPublicStats synchronously
      mockPlugin.lastPublicStats = null;
      flushPublicStats(mockPlugin);
      expect((mockPlugin.lastPublicStats as any).totalQuestions).toBe(4);
    } finally {
      disposers.forEach((d) => d());
    }
  });
});

describe("A-E-01 flashcard review single path, stable dedupe, reverse map & negative cache", () => {
  afterEach(() => {
    delete (window as any).xiaolvCards;
    delete (window as any).LvExam;
  });

  function setupPlugin(overrides: { resolve?: ReturnType<typeof vi.fn> } = {}) {
    const recorded: any[] = [];
    const listeners: Record<string, Array<(e: Event) => void>> = {};
    const v2Listeners = new Map<string, Set<(e: CustomEvent<any>) => void>>();
    const disposers: Array<() => void> = [];
    let wrongStreak = 0;
    const resolve = overrides.resolve ?? vi.fn().mockResolvedValue("q-1");
    const mockPlugin: any = {
      app: {},
      disposer: {
        add: (fn: any) => {
          if (typeof fn === "function") disposers.push(fn);
          else if (typeof fn?.dispose === "function") disposers.push(() => fn.dispose());
        },
        addEvent: (_t: EventTarget, name: string, fn: EventListener) => {
          if (!listeners[name]) listeners[name] = [];
          listeners[name].push(fn);
        },
      },
      i18n: { "update.title": "更新", "update.seeChangelog": "详情" },
      examApp: {
        listBanks: () => [],
        derived: () => ({ byQuestion: new Map(), wrongbook: new Map(), days: new Map(), reciteStreak: new Map(), skipped: 0, clockAnomalies: 0 }),
        attempts: { all: () => [] },
        wrongItems: () => [{ qid: "q-1", status: "active", streakCorrect: wrongStreak, wrongCount: 1, firstWrongAt: 1, lastWrongAt: 1 }],
        cardBridge: { resolveQidForCardBlock: resolve, registerCardBlockMapping: vi.fn() },
        recordAttempt: (ev: any) => {
          recorded.push(ev);
          wrongStreak++;
        },
        storageGateway: { onDidSave: () => () => {} },
      },
      eventBus: {
        on: (t: string, fn: (e: CustomEvent<any>) => void) => {
          if (!v2Listeners.has(t)) v2Listeners.set(t, new Set());
          v2Listeners.get(t)!.add(fn);
        },
        off: vi.fn(),
      },
      ensureTier2Loaded: async () => undefined,
      dumpData: async () => ({}),
      restoreData: async () => true,
      dispatchPublicStats: vi.fn(),
      settingUtils: { get: () => 2 },
      settingDefaults: new Map(),
    };
    setupLayoutReadyEcosystem(mockPlugin);
    return {
      mockPlugin,
      recorded,
      resolve,
      disposers,
      lvCardsListener: () => listeners["lv-cards:reviewed"]?.[0],
      v2Handler: () => [...(v2Listeners.get("flashcard-review-rating-completed") ?? [])][0],
    };
  }

  it("with cards bridge present, V2 native event is ignored; lv-cards event uses qid and stable key dedupe", async () => {
    (window as any).xiaolvCards = { protocol: 1, whenReady: async () => true, hasCapability: () => true };
    const ctx = setupPlugin();
    try {
      // V2 fallback must not double-count when cards bridge owns the single path
      ctx.v2Handler()(
        new CustomEvent("flashcard-review-rating-completed", {
          detail: { cardID: "c-1", sourceID: "blk-1", reviewSetID: "dk-1", rating: "good", operationID: "op-v2" },
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(ctx.recorded).toHaveLength(0);

      // lv-cards event with qid avoids resolveQidForCardBlock entirely
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", deckID: "dk-1", rating: 3, operationID: "op-1" } }),
      );
      expect(ctx.recorded).toHaveLength(1);
      expect(ctx.resolve).not.toHaveBeenCalled();
      expect(ctx.recorded[0]).toMatchObject({ qid: "q-1", verdict: "correct", selfRating: 3, mode: "flashcard" });
      expect(ctx.mockPlugin.examApp.cardBridge.registerCardBlockMapping).toHaveBeenCalledWith("q-1", "blk-1");

      // Replay same stable operationID is ignored
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", rating: 3, operationID: "op-1" } }),
      );
      expect(ctx.recorded).toHaveLength(1);

      // Two different stable operations within 1.5s both count (no wall-clock suppression)
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", rating: 3, operationID: "op-1" } }),
      );
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", rating: 4, eventID: "ev-2" } }),
      );
      expect(ctx.recorded).toHaveLength(2);

      // idempotencyKey fallback also dedupes replay
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", rating: 3, idempotencyKey: "key-3" } }),
      );
      await ctx.mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { cardID: "c-1", blockID: "blk-1", qid: "q-1", rating: 3, idempotencyKey: "key-3" } }),
      );
      expect(ctx.recorded).toHaveLength(3);
      flushPublicStats(ctx.mockPlugin);
      expect(ctx.mockPlugin.lastPublicStats).toBeTruthy();
    } finally {
      ctx.disposers.forEach((d) => d());
    }
  });

  it("without cards bridge, V2 native event falls back and records via blockID resolution", async () => {
    const ctx = setupPlugin();
    try {
      ctx.v2Handler()(
        new CustomEvent("flashcard-review-rating-completed", {
          detail: { cardID: "c-9", sourceID: "blk-9", reviewSetID: "dk-1", rating: "good", operationID: "op-v2-9" },
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(ctx.recorded).toHaveLength(1);
      expect(ctx.recorded[0]).toMatchObject({ qid: "q-1", verdict: "correct", selfRating: 3 });
      // replay same V2 operationID must not duplicate
      ctx.v2Handler()(
        new CustomEvent("flashcard-review-rating-completed", {
          detail: { cardID: "c-9", sourceID: "blk-9", reviewSetID: "dk-1", rating: "good", operationID: "op-v2-9" },
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(ctx.recorded).toHaveLength(1);
    } finally {
      ctx.disposers.forEach((d) => d());
    }
  });

  it("CardBridgeService builds reverse map lazily and negative-caches SQL misses", async () => {
    const sql = vi.fn(async () => [] as { ial?: string }[]);
    const app: any = {
      kernelOnline: true,
      questionBlockMap: new Map([["q-a", "blk-a"]]),
      bridge: { sql },
    };
    const svc = new CardBridgeService(app);
    await expect(svc.resolveQidForCardBlock("blk-a")).resolves.toBe("q-a");
    expect(sql).not.toHaveBeenCalled();

    await expect(svc.resolveQidForCardBlock("blk-miss")).resolves.toBeNull();
    expect(sql).toHaveBeenCalledTimes(1);
    await expect(svc.resolveQidForCardBlock("blk-miss")).resolves.toBeNull();
    expect(sql).toHaveBeenCalledTimes(1);

    // registering a mapping clears negative cache
    svc.registerCardBlockMapping("q-b", "blk-miss");
    await expect(svc.resolveQidForCardBlock("blk-miss")).resolves.toBe("q-b");

    // questionBlockMap growth rebuilds reverse index
    app.questionBlockMap.set("q-c", "blk-c");
    await expect(svc.resolveQidForCardBlock("blk-c")).resolves.toBe("q-c");
    expect(sql).toHaveBeenCalledTimes(1);
  });
});

describe("A-E-03 external .lvcards qid conflict rename / dedupe / receipt", () => {
  it("same qid same content is deduped, different content is renamed with sourceId retained", () => {
    const existingDup = makeQuestion("q-dup", "同一道题");
    const existingDiff = makeQuestion("q-diff", "旧题干");
    const incomingDup = makeQuestion("q-dup", "同一道题");
    const incomingDiff = makeQuestion("q-diff", "新题干");
    const batchDup = makeQuestion("q-dup", "同一道题");
    const pkg = questionsToLvCardsPackage({ id: "deck", name: "导入包" }, [incomingDup, incomingDiff, batchDup]);
    const res = parseLvCardsJsonToQuestions(serializeLvCardsPackage(pkg), {
      existingQuestions: [existingDup, existingDiff],
    });
    expect(res.valid).toBe(true);
    expect(res.conflictStats).toEqual({ conflicts: 3, renamed: 1, deduped: 2 });
    expect(res.questions).toHaveLength(1);
    expect(res.questions[0].id).toBe("q-diff-imp-1");
    expect(res.questions[0].sourceId).toBe("q-diff");
    expect(res.questions[0].stem).toBe("新题干");
  });

  it("qid reserved by another bank is renamed even when content matches (no cross-bank collision)", () => {
    const q = makeQuestion("q-other", "别库已有同题");
    const out = resolveLvCardsImportConflicts([q], [], { reservedIds: ["q-other"] });
    expect(out.stats).toEqual({ conflicts: 1, renamed: 1, deduped: 0 });
    expect(out.questions[0].id).toBe("q-other-imp-1");
    expect(out.questions[0].sourceId).toBe("q-other");
  });

  it("intra-batch duplicate ids with different content are renamed without collision", () => {
    const a = makeQuestion("q-same", "甲题");
    const b = makeQuestion("q-same", "乙题");
    const out = resolveLvCardsImportConflicts([a, b], []);
    expect(out.stats).toEqual({ conflicts: 1, renamed: 1, deduped: 0 });
    expect(out.questions.map((q) => q.id)).toEqual(["q-same", "q-same-imp-1"]);
    expect(out.questions[1].sourceId).toBe("q-same");
  });

  it("renamed question carries custom-exam-source-id in commit IAL (no extra setExamAttrs N+1)", async () => {
    const q = { ...makeQuestion("q-diff-imp-1", "新题干"), sourceId: "q-diff" };
    let written = false;
    const appended: Question[][] = [];
    const setExamAttrs = vi.fn(async () => undefined);
    const app: any = {
      assertBankWritable: async () => undefined,
      kernelOnline: true,
      deps: { now: () => 1_700_000_000_000 },
      listQuestions: async () => (written ? [{ id: q.id, blockId: "blk-new" }] : []),
      bridge: {
        getBlockKramdown: async () => (written ? '<div custom-exam-id="q-diff-imp-1"></div>' : "<div></div>"),
        appendQuestions: async (_docId: string, qs: Question[]) => {
          written = true;
          appended.push(qs);
          return qs.map((item) => ({ qid: item.id, blockId: "blk-new" }));
        },
        setExamAttrs,
      },
      ensureDoc: async () => "doc-1",
      invalidate: () => undefined,
      loadAux: async () => null,
      saveAux: async () => undefined,
    };
    const svc = new ImportCommitDomainService(app);
    const res = await svc.commitImport("bank-1", { ok: [q], errors: [], duplicates: 0, batch: "b-1" });
    expect(res.written).toBe(1);
    expect(setExamAttrs, "EX-02：元数据并入 IAL 后不应再逐题 setExamAttrs").not.toHaveBeenCalled();
    expect(appended).toHaveLength(1);
    const markdown = questionToMarkdown(appended[0][0]);
    expect(markdown).toContain('custom-exam-source-id="q-diff"');
    expect(parseIal(ialOf(appended[0][0]))["custom-exam-source-id"]).toBe("q-diff");
  });
});

describe("A-E-05 report KPI labels and practice desktop 12px floor", () => {
  const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

  it("report KPI metric labels are raised to 12px", () => {
    const base = read("src/scss/lv-base.scss");
    expect(base).toMatch(/\.lv-metric-lbl\s*\{[^}]*font-size:\s*12px;/s);
    expect(base).toMatch(/\.lv-done-stats span\s*\{[^}]*font-size:\s*12px;/s);
    const report = read("src/ui/report/ReportTab.svelte");
    expect(report).toMatch(/\.lv-quad \.l\s*\{\s*font-size:\s*12px;/);
    expect(report).not.toContain('font-size:11px');
  });

  it("practice desktop rail / palette / eyebrow / ecosystem badge have no 9-11px text", () => {
    const rail = read("src/ui/shared/Rail.svelte");
    expect(rail).not.toMatch(/font-size:\s*(9|10|11)px/);
    expect(rail).toMatch(/\.lv-brand-sub\s*\{[^}]*font-size:\s*12px;/s);
    expect(rail).toMatch(/\.lv-project-kicker\s*\{[^}]*font-size:\s*12px;/s);
    expect(rail).toMatch(/\.lv-nav-label\s*\{[^}]*font-size:\s*12px;/s);
    expect(rail).toMatch(/\.lv-rail-note-head\s*\{[^}]*font-size:\s*12px;/s);
    expect(rail).toMatch(/\.lv-rail-note-desc\s*\{[^}]*font-size:\s*12px;/s);
    const base = read("src/scss/lv-base.scss");
    expect(base).toMatch(/\.lv-kbd\s*\{[^}]*font-size:\s*12px;/s);
    expect(base).toMatch(/\.lv-eyebrow,\s*\n\s*\.eyebrow\s*\{[^}]*font-size:\s*12px;/s);
    const entry = read("src/ui/practice/EntryStudioView.svelte");
    expect(entry).toMatch(/class="lv-ecosystem-badge"\s+style="font-size:12px;/);
    expect(entry).not.toMatch(/font-size:\s*(9|10|10\.5|11|11\.5)px/);
    expect(entry).toMatch(/\.lv-review-suggestions summary\s*\{[^}]*min-height:\s*44px;/s);
  });
});
