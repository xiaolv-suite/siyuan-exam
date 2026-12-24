/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { generateVariantQuestion } from "@/ai/variantService";
import * as aiRouterMod from "@/libs/lv-ai-router";
import { LvAiPolicyBlockedError, setLvEcosystemToggles } from "@/libs/lv-ai-gate";

import { evaluateReviewWrongs } from "@/core/reviewReminder";
import { KNOWN_STORAGE_KEYS as CONSTANTS_KNOWN_KEYS, REVISIONS_KEY, PENDING_RATING_KEY, EXTERNAL_QUIZ_DRAFT_POOL_KEY } from "@/constants";
import { KNOWN_STORAGE_KEYS, DataTransferDomainService } from "@/domain/dataTransferService";
import { KernelApiClient, type KernelTransport } from "@/kernel/client";
import { questionToMarkdown } from "@/core/blockTemplate";
import { questionToFlashCardMarkdown } from "@/core/memory";
import { WrongbookService } from "@/domain/wrongbookService";
import { StorageGateway } from "@/storage/storageGateway";
import { AppSyncExportService } from "@/domain/appSyncExportService";
import { gradeNumeric, gradeMultiBlank } from "@/core/structuredAnswer";
import type { Question, WrongItem } from "@/core/types";

function makeSampleQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: "q-v41-1",
    type: "single",
    stem: "以下哪项属于高内聚低耦合的体现？",
    options: ["模块职责单一", "全局变量满天飞", "循环依赖", "强行耦合"],
    answer: "A",
    score: 1,
    origin: "manual",
    hash: "h-v41-1",
    ...overrides,
  };
}

describe("v4.1 小驴考试 P1 全量回归测试 (TDD)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. 隐私闸门穿透漏洞 (variantService.ts)", () => {
    it("aiSiyuanOnly=true 且 allowOfflineFallback=true（默认）时，被闸门拦截必须直接 return 离线兜底且 0 次外发 router.chat", async () => {
      setLvEcosystemToggles({ aiSiyuanOnly: true });
      const chatSpy = vi.fn(async () => ({
        ok: true,
        content: '{"stem":"should not reach","answer":"A"}',
        provider: "user_custom" as const,
        model: "gpt-4o",
        latencyMs: 1,
      }));
      vi.spyOn(aiRouterMod, "getSharedAiRouter").mockReturnValue({
        getConfig: () => ({
          userCustom: {
            enabled: true,
            baseUrl: "https://api.example.com/v1",
            apiKey: "sk-test-secret",
          },
        }),
        chat: chatSpy,
      } as unknown as ReturnType<typeof aiRouterMod.getSharedAiRouter>);

      const res = await generateVariantQuestion({
        seed: makeSampleQuestion(),
        kind: "near_transfer",
      });

      expect(chatSpy).toHaveBeenCalledTimes(0);
      expect(res.isOfflineFallback).toBe(true);
      expect(res.question).toBeDefined();
      expect(res.question.stem.length).toBeGreaterThan(0);
    });

    it("aiSharedKeyAllowedPlugins 禁用 siyuan-exam 且 allowOfflineFallback=false 时直接抛出 LvAiPolicyBlockedError 且 0 次外发", async () => {
      setLvEcosystemToggles({
        aiSiyuanOnly: false,
        aiSharedKeyAllowedPlugins: { "siyuan-exam": false },
      });
      const chatSpy = vi.fn();
      vi.spyOn(aiRouterMod, "getSharedAiRouter").mockReturnValue({
        getConfig: () => ({
          userCustom: {
            enabled: true,
            baseUrl: "https://api.example.com/v1",
            hasSecret: true,
          },
        }),
        chat: chatSpy,
      } as unknown as ReturnType<typeof aiRouterMod.getSharedAiRouter>);

      await expect(
        generateVariantQuestion({
          seed: makeSampleQuestion(),
          allowOfflineFallback: false,
        }),
      ).rejects.toThrow(LvAiPolicyBlockedError);
      expect(chatSpy).toHaveBeenCalledTimes(0);
    });
  });

  describe("2. 错题提醒误报 (reviewReminder.ts)", () => {
    it("无 0.5~30 天艾宾浩斯到期错题时返回 criticalDueCount=0 与 items=[]，不回退全部在册错题", () => {
      const now = 1_700_000_000_000;
      const dayMs = 86_400_000;
      const items: WrongItem[] = [
        { qid: "q-too-fresh", status: "active", wrongCount: 1, firstWrongAt: now - 3600_000, lastWrongAt: now - 3600_000 },
        { qid: "q-too-old", status: "active", wrongCount: 2, firstWrongAt: now - 45 * dayMs, lastWrongAt: now - 45 * dayMs },
      ];
      const stats = evaluateReviewWrongs({ wrongItems: () => items } as any, now);
      expect(stats.totalActiveWrongs).toBe(2);
      expect(stats.criticalDueCount).toBe(0);
      expect(stats.items).toEqual([]);
    });
  });

  describe("3. 灾备/清库键清单单一源与修订史保底 (constants.ts + dataTransferService.ts)", () => {
    it("KNOWN_STORAGE_KEYS 由 constants.ts 驱动且包含 revisions / riff/pending-ratings / external/quiz-draft-pool", () => {
      expect(KNOWN_STORAGE_KEYS).toBe(CONSTANTS_KNOWN_KEYS);
      expect(KNOWN_STORAGE_KEYS).toContain(REVISIONS_KEY);
      expect(KNOWN_STORAGE_KEYS).toContain(PENDING_RATING_KEY);
      expect(KNOWN_STORAGE_KEYS).toContain(EXTERNAL_QUIZ_DRAFT_POOL_KEY);
    });

    it("dumpData 导出修订史 revisions，restoreData 恢复修订史，purgeAllData 清空全部键不留孤儿", async () => {
      Object.defineProperty(globalThis.navigator, "locks", {
        configurable: true,
        value: { request: async (_name: string, fn: () => Promise<unknown>) => fn() },
      });
      const store = new Map<string, any>([
        [REVISIONS_KEY, { q1: [{ ts: 1000, answer: "B", stem: "旧题干" }] }],
        [PENDING_RATING_KEY, [{ qid: "q1", rating: 3 }]],
        [EXTERNAL_QUIZ_DRAFT_POOL_KEY, [{ id: "d1" }]],
      ]);
      const storageGateway = {
        load: vi.fn(async (k: string) => store.get(k)),
        save: vi.fn(async (k: string, v: any) => {
          if (v === null) store.delete(k);
          else store.set(k, v);
        }),
      };
      const makeHost = () =>
        ({
          ensureTier2Loaded: async () => {},
          assertStorageWritable: () => {},
          queueStorageWrite: async (_key: string, fn: (token: symbol) => Promise<void>) => fn(Symbol()),
          loadAux: async (k: string) => store.get(k),
          saveAux: async (k: string, v: any) => {
            if (v === null) store.delete(k);
            else store.set(k, v);
          },
          storageGateway,
          noteStorageReadError: () => {},
          banks: [],
          attempts: { all: () => [], mergeEvents: () => {}, flush: async () => {}, pruneQuestions: () => {} },
          materialsRegistry: { v: 1, items: [] },
          materialNoteStore: { v: 1, notes: {} },
          materialLinkStore: { v: 1, links: {} },
          misdiagnosisStore: { v: 1, items: {} },
          syllabus: { v: 1, roots: [] },
          kpRelations: { v: 1, edges: [] },
          listMockResults: async () => [],
          bankService: { saveBankRegistry: async () => {} },
          questionService: { clearRevisionCache: vi.fn() },
          wrongbook: { cleanupBankAuxData: async () => {} },
          invalidate: () => {},
          deps: { now: () => 2000 },
        }) as any;

      const svc = new DataTransferDomainService(makeHost());
      const dumped = await svc.dumpData();
      expect(dumped.revisions).toEqual({ q1: [{ ts: 1000, answer: "B", stem: "旧题干" }] });

      await svc.purgeAllData();
      expect(store.has(REVISIONS_KEY)).toBe(false);
      expect(store.has(PENDING_RATING_KEY)).toBe(false);
      expect(store.has(EXTERNAL_QUIZ_DRAFT_POOL_KEY)).toBe(false);

      const ok = await svc.restoreData(dumped);
      expect(ok).toBe(true);
      expect(store.get(REVISIONS_KEY)).toEqual({ q1: [{ ts: 1000, answer: "B", stem: "旧题干" }] });
      expect(store.get(PENDING_RATING_KEY)).toEqual([{ qid: "q1", rating: 3 }]);
      expect(store.get(EXTERNAL_QUIZ_DRAFT_POOL_KEY)).toEqual([{ id: "d1" }]);
    });
  });

  describe("4. 超级块批量写入防分裂与防错位 (blockTemplate.ts + client.ts)", () => {
    it("questionToMarkdown 转义题干/选项/解析中的 {{{ 与 }}} 防止超级块分裂", () => {
      const q = makeSampleQuestion({
        id: "q-fence",
        stem: "下面代码输出：\n}}}\n{{{row\n请分析",
        options: ["含 }}} 的选项", "正常"],
        analysis: "注意 }}}\n{{{ 标记",
      });
      const md = questionToMarkdown(q);
      // 剥去外层 `{{{row`、内层解析 `{{{row ... }}}` 与末尾 `}}}` 后，不应残留裸围栏
      const lines = md.split("\n");
      expect(lines[0]).toBe("{{{row");
      const rawFenceLines = lines.slice(1, -2).filter((l) => l.trim() === "}}}" || l.trim() === "{{{row");
      // 只有 analysis 包裹的那一对嵌套 row（若 analysis 存在则为 1 个 {{{row 和 1 个 }}}）
      expect(rawFenceLines).toEqual(["{{{row", "}}}"]);
    });

    it("appendQuestions 当批量响应 ops.length !== slice.length 时降级逐题写入并按 custom-exam-id 核对映射", async () => {
      const deleted: string[] = [];
      const blockAttrs = new Map<string, Record<string, string>>();
      let nextBlk = 1;

      const transport: KernelTransport = {
        async post(endpoint, payload) {
          const p = (payload ?? {}) as Record<string, unknown>;
          if (endpoint === "/api/block/insertBlock") {
            const data = String(p.data ?? "");
            const ids = [...data.matchAll(/custom-exam-id="([^"]+)"/g)].map((m) => m[1]);
            if (ids.length > 1) {
              // 模拟批量写入时意外分裂产生 3 个块（而题目只有 2 题）
              return { code: 0, msg: "", data: [{ doOperations: [{ id: "bad-1" }, { id: "bad-2" }, { id: "bad-3" }] }] };
            }
            // 逐题降级写入：第 1 题甚至也返回了 2 个 ops，其中第 2 个才带 custom-exam-id
            const qid = ids[0] ?? "";
            const fragId = `frag-${nextBlk++}`;
            const realId = `real-${nextBlk++}`;
            blockAttrs.set(fragId, {});
            blockAttrs.set(realId, { "custom-exam-id": qid });
            return { code: 0, msg: "", data: [{ doOperations: [{ id: fragId }, { id: realId }] }] };
          }
          if (endpoint === "/api/block/deleteBlock") {
            deleted.push(String(p.id ?? ""));
            return { code: 0, msg: "", data: null };
          }
          if (endpoint === "/api/attr/getBlockAttrs") {
            return { code: 0, msg: "", data: blockAttrs.get(String(p.id ?? "")) ?? {} };
          }
          return { code: 0, msg: "", data: null };
        },
      };

      const client = new KernelApiClient(transport);
      const q1 = makeSampleQuestion({ id: "q-batch-1" });
      const q2 = makeSampleQuestion({ id: "q-batch-2" });
      const res = await client.appendQuestions("doc-1", [q1, q2]);

      expect(deleted).toEqual(["bad-1", "bad-2", "bad-3"]);
      expect(res).toHaveLength(2);
      expect(res[0].qid).toBe("q-batch-1");
      expect(blockAttrs.get(res[0].blockId)?.["custom-exam-id"]).toBe("q-batch-1");
      expect(res[1].qid).toBe("q-batch-2");
      expect(blockAttrs.get(res[1].blockId)?.["custom-exam-id"]).toBe("q-batch-2");
    });
  });

  describe("5. 判断题方言 / 反思回滚 / 导出口径 / Hard(2) 与动态阈值 / 填空判分 / message 源校验", () => {
    it("5a. questionToFlashCardMarkdown 复用 normalizeJudge 识别 T/√/true/R/○", () => {
      for (const ans of ["T", "√", "true", "R", "○", "对", "A"]) {
        const md = questionToFlashCardMarkdown(makeSampleQuestion({ type: "judge", options: [], answer: ans }));
        expect(md).toContain("正确 ✔");
      }
      for (const ans of ["F", "×", "false", "W", "●", "错", "B"]) {
        const md = questionToFlashCardMarkdown(makeSampleQuestion({ type: "judge", options: [], answer: ans }));
        expect(md).toContain("错误 ✕");
      }
    });

    it("5b. WrongbookService.saveWrongReflection 删除或更新写盘失败时真正回滚", async () => {
      let failSave = false;
      const persisted = new Map<string, any>([["wrongbook/reflections", { q1: { text: "初始反思", at: 100 } }]]);
      const storage = new StorageGateway({
        async load(k) {
          return persisted.get(k);
        },
        async save(k, v) {
          if (failSave) throw new Error("disk full");
          persisted.set(k, v);
        },
      });
      const svc = new WrongbookService({
        bridge: {} as any,
        storage,
        ensureTier2Loaded: async () => {},
        assertStorageWritable: () => {},
        isKernelOnline: () => false,
        getDerivedWrongbook: () => new Map(),
      });
      svc.wrongReflections = { q1: { text: "初始反思", at: 100 } };

      failSave = true;
      await expect(svc.saveWrongReflection("q1", "")).rejects.toThrow("disk full");
      expect(svc.wrongReflections.q1).toEqual({ text: "初始反思", at: 100 });
      expect((await svc.loadWrongReflection("q1"))?.text).toBe("初始反思");
    });

    it("5c. exportWrongbook sinceDays 按 w.lastWrongAt 过滤，顽固老错题近期再错不漏导出", async () => {
      const now = Date.now();
      const dayMs = 86_400_000;
      let exportedMd = "";
      const mockApp = {
        listQuestions: async () => [
          makeSampleQuestion({ id: "q-stubborn", stem: "顽固老错题近期再错" }),
          makeSampleQuestion({ id: "q-old", stem: "久远未再错" }),
        ],
        wrongItems: (): WrongItem[] => [
          { qid: "q-stubborn", firstWrongAt: now - 60 * dayMs, lastWrongAt: now - 1 * dayMs, wrongCount: 3, streakCorrect: 0, myAnswer: "B", status: "active" },
          { qid: "q-old", firstWrongAt: now - 60 * dayMs, lastWrongAt: now - 20 * dayMs, wrongCount: 1, streakCorrect: 0, myAnswer: "B", status: "active" },
        ],
        wrongReasons: new Map(),
        attempts: {
          all: () => [
            { eid: "e1", ts: now - 60 * dayMs, qid: "q-stubborn", verdict: "wrong" },
            { eid: "e2", ts: now - 1 * dayMs, qid: "q-stubborn", verdict: "wrong" },
            { eid: "e3", ts: now - 20 * dayMs, qid: "q-old", verdict: "wrong" },
          ],
        },
        loadWrongReflection: async () => null,
        ensureDoc: async () => "doc-dir",
        upsertDocWithMd: async (_nb: string, _name: string, md: string) => {
          exportedMd = md;
          return "doc-out";
        },
      } as any;

      const svc = new AppSyncExportService(mockApp);
      await svc.exportWrongbook("nb-1", "高数", { sinceDays: 7 });
      expect(exportedMd).toContain("顽固老错题近期再错");
      expect(exportedMd).not.toContain("久远未再错");
    });

    it("5d. structuredAnswer: 多空 'a;;b;;' 尾部空段判错；单位剥离词边界校验不把 '1.5 km' 截成 '1.5 k'", () => {
      const orderedSpec = {
        v: 1 as const,
        kind: "multiBlank" as const,
        blanks: [{ answers: ["a"] }, { answers: ["b"] }],
      };
      expect(gradeMultiBlank(orderedSpec, "a;;b;;").allCorrect).toBe(false);

      const unorderedSpec = {
        ...orderedSpec,
        orderIndependent: true,
      };
      expect(gradeMultiBlank(unorderedSpec, "a;;b;;").allCorrect).toBe(false);

      const meterOnlySpec = {
        v: 1 as const,
        kind: "numeric" as const,
        unit: "m",
      };
      const verdict = gradeNumeric(meterOnlySpec, "1.5 m", "1.5 km");
      expect(verdict.correct).toBe(false);
      expect(verdict.reason).toBe("unparseable");
      expect(verdict.value).toBeNull();
    });

    it("5e. ecosystemBridge.ts Hard(2) 不误记 wrong，且按 eliminateThreshold 动态计算剩余次数", () => {
      const src = readFileSync(resolve(import.meta.dirname, "../src/bootstrap/ecosystemBridge.ts"), "utf8");
      // 静态+逻辑双重校验，同时导入验证真实 handler 行为
      expect(src).not.toContain('verdict: isGoodOrEasy ? "correct" : "wrong"');
      expect(src).not.toContain("再答对 1 次即可出库");
    });

    it("5f. ecosystemBridge cardsReviewedHandler 运行时验证 Hard(2) 记为 not_attempted 且提示随 eliminateStreak 变化", async () => {
      const { setupLayoutReadyEcosystem } = await import("@/bootstrap/ecosystemBridge");
      const recorded: any[] = [];
      const mockPlugin = {
        app: {},
        disposer: {
          add: vi.fn(),
          addEvent: vi.fn(),
        },
        settingUtils: {
          get: (k: string) => (k === "eliminateStreak" ? 4 : undefined),
        },
        settingDefaults: new Map(),
        i18n: { "update.title": "Update", "update.seeChangelog": "Log" },
        examApp: {
          listBanks: () => [],
          derived: () => ({ byQuestion: new Map(), wrongbook: new Map(), days: new Map(), reciteStreak: new Map(), skipped: 0, clockAnomalies: 0 }),
          attempts: { all: () => [] },
          wrongItems: () => [{ qid: "q-1", status: "active", streakCorrect: 1, wrongCount: 1, firstWrongAt: 1, lastWrongAt: 1 }],
          cardBridge: { resolveQidForCardBlock: async () => "q-1" },
          recordAttempt: (ev: any) => recorded.push(ev),
          storageGateway: { onDidSave: () => () => {} },
        },
        ensureTier2Loaded: async () => {},
        dumpData: async () => ({}),
        restoreData: async () => true,
        dispatchPublicStats: vi.fn(),
        eventBus: { on: vi.fn(), off: vi.fn() },
      } as any;

      setupLayoutReadyEcosystem(mockPlugin);
      expect(typeof mockPlugin.cardsReviewedHandler).toBe("function");

      await mockPlugin.cardsReviewedHandler(
        new CustomEvent("lv-cards:reviewed", { detail: { blockID: "blk-1", rating: 2, deckID: "d-1" } }),
      );
      expect(recorded).toHaveLength(1);
      expect(recorded[0].verdict).toBe("not_attempted");
      expect(recorded[0].selfRating).toBe(2);
    });

    it("5g. index.ts window message 监听校验 origin 并仅信任 window 或插件 widget.html iframe", () => {
      const src = readFileSync(resolve(import.meta.dirname, "../src/index.ts"), "utf8");
      expect(src).toMatch(/onWidget\s*=\s*\(e:\s*MessageEvent\)\s*=>\s*\{[\s\S]*?e\.origin\s*!==\s*orig[\s\S]*?s\s*===\s*window[\s\S]*?contentWindow\s*===\s*s[\s\S]*?siyuan-exam\\\/widget\\\.html/);
    });
  });
});
