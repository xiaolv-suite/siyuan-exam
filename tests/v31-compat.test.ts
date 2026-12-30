import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildLvExamBridge } from "../src/core/examBridge";
import { buildPublicStats } from "../src/core/publicStats";
import { HttpTransport, KernelApiClient, KernelError } from "../src/kernel/client";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import { setupLayoutReadyEcosystem } from "../src/bootstrap/ecosystemBridge";
import { formatQuestionTypeLabel, splitShortcutHintLabel } from "../src/core/questionTypeLabel";
import { createAiChannel, formatEnvStatusLine, sanitizeAiErrorMessage } from "../src/ui/practice/services/aiWorkflowService";
import { SiyuanAiChannel } from "../src/ai/client";
import type { AttemptEvent, Question, ReplayResult } from "../src/core/types";

const root = path.resolve(import.meta.dirname, "..");

function makeTestQuestion(id = "q-v31-1", blockId = "blk-q-1"): Question & { blockId: string } {
  return {
    id,
    type: "single",
    stem: "V2 回退测试题干？",
    options: ["A", "B"],
    answer: "A",
    analysis: "解析说明",
    kp: "测试考点",
    score: 1,
    blockId,
    rootId: "doc-root-1",
    hpath: "/题库/测试",
  };
}

describe("v3.1 小驴考试 静默草稿池、统计口径、V2回退与发布合规", () => {
  const origWindow = (globalThis as any).window;

  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof (globalThis as any).window === "undefined") {
      (globalThis as any).window = {
        dispatchEvent: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
      };
    } else {
      if (typeof (globalThis as any).window.setTimeout !== "function") {
        (globalThis as any).window.setTimeout = globalThis.setTimeout.bind(globalThis);
        (globalThis as any).window.clearTimeout = globalThis.clearTimeout.bind(globalThis);
      }
      if (typeof (globalThis as any).window.setInterval !== "function") {
        (globalThis as any).window.setInterval = globalThis.setInterval.bind(globalThis);
        (globalThis as any).window.clearInterval = globalThis.clearInterval.bind(globalThis);
      }
    }
  });

  afterEach(() => {
    (globalThis as any).window = origWindow;
  });

  it("1. examBridge.quickGenerateQuestion 静默入草稿池不强切 openPractice，非静默与空文本行为准确", async () => {
    const events: string[] = [];
    const origDispatch = (globalThis as any).window.dispatchEvent;
    (globalThis as any).window.dispatchEvent = vi.fn((e: any) => {
      events.push(e?.type ?? "");
      return true;
    });

    const host = {
      version: "2026.12.1",
      openPractice: vi.fn(),
      openWrongbook: vi.fn(),
      openMock: vi.fn(),
      openReport: vi.fn(),
      getStats: () => ({}),
      statsRead: async () => ({}),
      extractToQuiz: vi.fn().mockReturnValue(true),
    };
    const bridge = buildLvExamBridge(host);

    // 负向验证：空文本直接拒绝且不打开工作台
    expect(await bridge.quickGenerateQuestion!({ text: "   ", silent: true })).toBe(false);
    expect(host.openPractice).not.toHaveBeenCalled();

    // 静默草稿池：不强切 openPractice，发 quiz-draft-queued
    const silentOk = await bridge.quickGenerateQuestion!({
      title: "阅读摘录",
      text: "民法典第 188 条诉讼时效为三年",
      blockId: "blk-src-1",
      silent: true,
      mode: "draft",
      openPractice: false,
    });
    expect(silentOk).toBe(true);
    expect(host.openPractice).not.toHaveBeenCalled();
    expect(events).toContain("lv-exam:quiz-draft-queued");
    expect(events).not.toContain("lv-exam:open-creator");

    // 显式交互模式：打开 openPractice 并派发 open-creator
    events.length = 0;
    const interactiveOk = await bridge.quickGenerateQuestion!({
      text: "立即去制题",
      blockId: "blk-src-2",
    });
    expect(interactiveOk).toBe(true);
    expect(host.openPractice).toHaveBeenCalledTimes(1);
    expect(events).toContain("lv-exam:open-creator");
    (globalThis as any).window.dispatchEvent = origDispatch;
  });

  it("2. publicStats 同时兼容 attempts/activeWrong 与 todayCount/totalQuestions/todayAnswered/wrongbookCount", () => {
    const now = new Date(2026, 10, 30, 10, 0).getTime();
    const todayKey = "2026-11-30";
    const events: AttemptEvent[] = [
      {
        v: 1,
        eid: "e1",
        ts: now,
        qid: "q1",
        kind: "practice",
        mode: "single",
        verdict: "correct",
        myAnswer: "A",
        sessionId: "s1",
        examId: null,
        queue: "normal",
        device: "pc",
        seq: 1,
      },
      {
        v: 1,
        eid: "e2",
        ts: now,
        qid: "q2",
        kind: "practice",
        mode: "single",
        verdict: "wrong",
        myAnswer: "B",
        sessionId: "s1",
        examId: null,
        queue: "normal",
        device: "pc",
        seq: 2,
      },
    ];
    const derived: ReplayResult = {
      byQuestion: new Map([
        ["q1", { attempts: 1, correct: 1, lastAt: now }],
        ["q2", { attempts: 1, correct: 0, lastAt: now }],
      ]),
      wrongbook: new Map([
        ["q2", { qid: "q2", status: "active", streakCorrect: 0 } as any],
        ["q3", { qid: "q3", status: "eliminated", streakCorrect: 2 } as any],
      ]),
      days: new Map([[todayKey, { date: todayKey, attempts: 2, correct: 1 } as any]]),
      reciteStreak: new Map(),
      skipped: 0,
      clockAnomalies: 0,
    };

    const stats = buildPublicStats(derived, events, 3, now, { totalQuestions: 58 });
    expect(stats.attempts).toBe(2);
    expect(stats.activeWrong).toBe(1);
    expect(stats.wrongbookCount).toBe(1);
    expect(stats.todayCount).toBe(2);
    expect(stats.todayAnswered).toBe(2);
    expect(stats.totalQuestions).toBe(58);
    expect(stats.streak).toBe(3);
    expect(stats.streakDays).toBe(3);
    expect(stats.accuracy).toBe(50);
    expect(stats.accuracyPercent).toBe(50);
  });

  it("3. KernelApiClient 3.9+ V2 回退与 3.8.x 404 熔断，且 setExamAttrs 不重复加 custom-exam- 前缀", async () => {
    const calls: Array<{ endpoint: string; payload: any }> = [];
    const clientV2 = new KernelApiClient({
      post: async (endpoint, payload: any) => {
        calls.push({ endpoint, payload });
        if (endpoint.startsWith("/api/riff/")) {
          throw new KernelError("fatal", endpoint, "HTTP 404", undefined, 404);
        }
        if (endpoint === "/api/flashcard/getMigrationStatus") {
          return { code: 0, msg: "", data: { state: "Active" } };
        }
        if (endpoint === "/api/flashcard/listEntities") {
          return { code: 0, msg: "", data: { entities: [{ entityID: "rs-1", payload: { name: "题库A" } }] } };
        }
        if (endpoint === "/api/flashcard/mutateEntities") {
          return { code: 0, msg: "", data: { revisions: [{ entityID: payload.mutations[0].entityID }] } };
        }
        if (endpoint === "/api/flashcard/createQuickSources") {
          return { code: 0, msg: "", data: { sourceIDs: ["src-1"], cardIDs: ["c-v2"] } };
        }
        if (endpoint === "/api/flashcard/queryCards" || endpoint === "/api/flashcard/previewReviewSet") {
          return {
            code: 0,
            msg: "",
            data: {
              cards: [{
                card: { id: "c-v2", sourceID: "20260101120000-ccccccc" },
                reviewState: { state: "new", due: Date.now() - 1000, stateRevisionID: "rev-1" },
                sourceBlockID: "20260101120000-ccccccc",
              }],
            },
          };
        }
        if (endpoint === "/api/flashcard/startSession") {
          return {
            code: 0,
            msg: "",
            data: {
              session: { id: payload.sessionID },
              sessionCards: [{ cardID: "c-v2", stateRevisionID: "rev-1", status: "queued" }],
            },
          };
        }
        return { code: 0, msg: "", data: {} };
      },
    });

    expect(await clientV2.getRiffDecks()).toEqual([{ id: "rs-1", name: "题库A" }]);
    const createdDeckID = await clientV2.createRiffDeck("新题库");
    const mutateCall = calls.find((c) => c.endpoint === "/api/flashcard/mutateEntities")!;
    expect(createdDeckID).toBe(mutateCall.payload.mutations[0].entityID);
    expect(mutateCall.payload.mutations[0].entityType).toBe("reviewSet");
    expect(mutateCall.payload.mutations[0].payload.name).toBe("新题库");
    await clientV2.addRiffCards(createdDeckID, ["20260101120000-ccccccc"]);
    expect(calls.some((c) => c.endpoint === "/api/flashcard/createQuickSources")).toBe(true);
    const membershipCall = calls.find((c) => c.endpoint === "/api/flashcard/setReviewSetMemberships")!;
    expect(membershipCall.payload.cardIDs).toEqual(["c-v2"]);
    expect(membershipCall.payload.mode).toBe("include");
    const due = await clientV2.getDueCards(createdDeckID);
    expect(due).toEqual([{ cardID: "c-v2", blockID: "20260101120000-ccccccc" }]);
    const previewCall = calls.find((c) => c.endpoint === "/api/flashcard/previewReviewSet")!;
    expect(previewCall.payload.reviewSetID).toBe(createdDeckID);
    expect(previewCall.payload.options.returnCards).toBe(true);
    const idMap = await clientV2.getCardIDsByBlockIDs(["20260101120000-ccccccc"], createdDeckID);
    expect(idMap.get("20260101120000-ccccccc")).toBe("c-v2");
    await clientV2.reviewRiffCard("c-v2", createdDeckID, 3);
    const revCall = calls.find((c) => c.endpoint === "/api/flashcard/reviewCard")!;
    expect(revCall.payload.rating).toBe("good");
    expect(revCall.payload.stateRevisionID).toBe("rev-1");

    await clientV2.setExamAttrs("20260101120000-ccccccc", { "custom-exam-card-qid": "q-1", "exam-kp": "考点" });
    const attrCall = calls.find((c) => c.endpoint === "/api/attr/setBlockAttrs")!;
    expect(attrCall.payload.attrs).toEqual({
      "custom-exam-card-qid": "q-1",
      "custom-exam-kp": "考点",
    });

    // 负向验证：3.8.x 无 V2 端点，404 熔断后不再重复打 getMigrationStatus
    let v2ProbeCount = 0;
    const client38 = new KernelApiClient({
      post: async (endpoint) => {
        if (endpoint === "/api/flashcard/getMigrationStatus") {
          v2ProbeCount++;
          throw new KernelError("fatal", endpoint, "HTTP 404", undefined, 404);
        }
        throw new KernelError("fatal", endpoint, "riff error", undefined, 500);
      },
    });
    await expect(client38.getRiffDecks()).rejects.toThrow();
    await expect(client38.createRiffDeck("x")).rejects.toThrow();
    expect(v2ProbeCount).toBe(1);
  });

  it("4. CardBridgeService 回退建卡路径写入 custom-exam-card-qid，且接收 V2 flashcard-review-rating-completed", async () => {
    const setExamAttrs = vi.fn().mockResolvedValue(undefined);
    const addRiffCards = vi.fn().mockResolvedValue(undefined);
    const fakeApp: any = {
      kernelOnline: true,
      questionBlockMap: new Map(),
      qualifyBankHPath: (_id: string, suffix: string) => ({ notebookId: "nb-1", hpath: `/exam${suffix}` }),
      bridge: {
        sql: vi.fn().mockResolvedValue([]),
        getRiffDecks: vi.fn().mockResolvedValue([]),
        createRiffDeck: vi.fn().mockResolvedValue("dk-1"),
        createDocWithMd: vi.fn().mockResolvedValue("doc-cards-1"),
        appendBlock: vi.fn().mockResolvedValue(["blk-card-1"]),
        addRiffCards,
        setExamAttrs,
      },
    };

    const svc = new CardBridgeService(fakeApp);
    const count = await svc.convertToCards("bank-1", "测试库", [makeTestQuestion("q-fb-1", "blk-orig-1")]);
    expect(count).toBe(1);
    expect(addRiffCards).toHaveBeenCalledWith("dk-1", ["blk-card-1"]);
    expect(setExamAttrs).toHaveBeenCalledWith("blk-card-1", { "exam-card-qid": "q-fb-1" });

    // 验证 V2 完成事件回流错题本
    const listeners = new Map<string, (...args: unknown[]) => unknown>();
    const cleanups: Array<() => void> = [];
    const recordAttempt = vi.fn();
    const fakePlugin: any = {
      i18n: {},
      disposer: {
        add: vi.fn((fn: any) => {
          if (typeof fn === "function") cleanups.push(fn);
          else if (typeof fn?.dispose === "function") cleanups.push(() => fn.dispose());
        }),
        addEvent: vi.fn(),
      },
      eventBus: {
        on: (ev: string, fn: (...args: unknown[]) => unknown) => listeners.set(ev, fn),
        off: vi.fn(),
      },
      ensureTier2Loaded: vi.fn().mockResolvedValue(undefined),
      openPractice: vi.fn(),
      openWrongbook: vi.fn(),
      openMock: vi.fn(),
      openReport: vi.fn(),
      openExamHome: vi.fn(),
      examApp: {
        kernelOnline: true,
        listBanks: () => [],
        derived: () => ({ byQuestion: new Map(), wrongbook: new Map(), days: new Map() }),
        attempts: { all: () => [] },
        wrongItems: () => [{ qid: "q-v2-sync", status: "active", streakCorrect: 0 }],
        recordAttempt,
        storageGateway: { onDidSave: () => () => undefined },
        cardBridge: {
          resolveQidForCardBlock: vi.fn().mockResolvedValue("q-v2-sync"),
        },
      },
    };
    setupLayoutReadyEcosystem(fakePlugin);
    const onRating = listeners.get("flashcard-review-rating-completed")!;
    expect(typeof onRating).toBe("function");

    // 负向验证：reinforcement 模式不记录作答
    onRating({ detail: { cardID: "c1", sourceID: "blk-card-1", rating: "good", reviewMode: "reinforcement" } });
    await Promise.resolve();
    expect(recordAttempt).not.toHaveBeenCalled();

    // 正向验证：normal 模式 good 评分同步回流
    onRating({ detail: { cardID: "c1", sourceID: "blk-card-1", rating: "good", reviewMode: "normal" } });
    await new Promise((r) => setTimeout(r, 20));
    expect(recordAttempt).toHaveBeenCalledWith(expect.objectContaining({
      qid: "q-v2-sync",
      verdict: "correct",
      selfRating: 3,
      mode: "flashcard",
    }));
    for (const c of cleanups) c();
  });

  it("5. plugin.json publish.resources 包含 lv-kit-*.js 与 widget.html，且 icon.png <= 20KB", () => {
    const pj = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
    const resources: string[] = pj?.publish?.resources ?? [];
    expect(resources).toEqual(expect.arrayContaining([
      "widget.html",
      "lv-kit-ai-hub.js",
      "lv-kit-ba-store.js",
      "lv-kit-compass.js",
      "lv-kit-compass-dock.js",
      "lv-kit-reconcile.js",
      "lv-kit-runtime.js",
      "lv-kit-vault.js",
    ]));
    expect(fs.statSync(path.join(root, "icon.png")).size).toBeLessThanOrEqual(20 * 1024);
  });

  it("6. 安卓真机 Bug 修复：填空题型标签、390px 底栏防裁切与 AI 报错路径清洗", async () => {
    // 6a. 填空题标签不再误标为主观题
    expect(formatQuestionTypeLabel("fill")).toBe("填空题");
    expect(formatQuestionTypeLabel("short")).toBe("主观题");
    expect(formatQuestionTypeLabel("single")).toBe("单选题");
    expect(formatQuestionTypeLabel("multiple")).toBe("多选题");
    expect(formatQuestionTypeLabel("judge")).toBe("判断题");
    const socraticSrc = fs.readFileSync(path.join(root, "src/ui/practice/SocraticGuidanceModal.svelte"), "utf8");
    expect(socraticSrc).toContain("formatQuestionTypeLabel(q.type)");

    // 6b. 移动端底栏按钮去掉 (Enter) 并支持换行防裁切
    expect(splitShortcutHintLabel("下一题 (Enter)")).toEqual({ label: "下一题", kbd: " (Enter)" });
    expect(splitShortcutHintLabel("已掌握，下一题 (Space / →)")).toEqual({ label: "已掌握，下一题", kbd: " (Space / →)" });
    const sessionSrc = fs.readFileSync(path.join(root, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
    expect(sessionSrc).toContain(".lv-next-kbd-hint");
    expect(sessionSrc).toContain("flex-wrap: wrap;");

    // 6c. AI 错误文本清洗：绝不裸露 /api/ai/chatGPT 与 (fatal)
    const dirtyErr = "[/api/ai/chatGPT] 当前不可用 (fatal)";
    const cleaned = sanitizeAiErrorMessage(dirtyErr);
    expect(cleaned).not.toContain("/api/");
    expect(cleaned).not.toContain("fatal");
    expect(cleaned).toContain("当前未配置可用 AI 模型");

    const envText = formatEnvStatusLine(
      { status: "failed", summary: "任务执行失败", error: dirtyErr },
      (k) => k,
    );
    expect(envText).not.toContain("/api/");
    expect(envText).not.toContain("fatal");
    expect(envText).toContain("当前未配置可用 AI 模型");

    // SiyuanAiChannel 遇到 [/api/ai/chatGPT] 当前不可用 (fatal) 时：
    // 现行五级降级契约是「不把用户丢进空错误」——第 5 级本地规则离线草稿原样交还并打 offlineDraft 标记，
    // 但内容里绝不裸露内部路径 / (fatal)，也不冒充 AI 成功。
    const badKernel = {
      aiChat: vi.fn().mockRejectedValue(new Error(dirtyErr)),
    } as any;
    const badChannel = new SiyuanAiChannel(badKernel);
    const offlineReply = await badChannel.chat([{ role: "user", content: "hi" }]);
    expect(offlineReply).not.toContain("/api/");
    expect(offlineReply).not.toContain("fatal");
    expect(offlineReply.trim().length).toBeGreaterThan(0);
    expect(badChannel.lastChatMeta?.offlineDraft).toBe(true);
    expect(offlineReply).not.toContain(dirtyErr);

    // 路由配置启用 Ollama 时 createAiChannel 自动路由到统一网关/路由器
    const store = new Map<string, string>();
    const prevLs = (globalThis as any).window.localStorage;
    (globalThis as any).window.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    };
    (globalThis as any).window.localStorage.setItem("lv_ai_router_config_v1", JSON.stringify({ ollama: { enabled: true, model: "qwen2.5:7b" } }));
    const ch = await createAiChannel({} as any, {}, "考试");
    expect(ch.id).toBe("lv-ai");
    (globalThis as any).window.localStorage = prevLs;
  });

  it("7. [msg#6464/6484] 同步锁退避重试、报告/练习台AI脱敏、模考fill归类填空及窄分栏@container镜像", async () => {
    // 7a. HttpTransport 遇同步锁 code=-1（含 retryable:false 写请求）自动退避重试；普通 code=-1 仍立即失败
    let syncCalls = 0;
    const syncFetch = vi.fn().mockImplementation(async () => {
      syncCalls += 1;
      if (syncCalls < 3) {
        return new Response(JSON.stringify({ code: -1, msg: "正在应用同步改动，处理或取消恢复结束后可继续编辑", data: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ code: 0, msg: "", data: { ok: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const transport = new HttpTransport("", "", syncFetch as any, 5000, 0);
    const okRes = await transport.post("/api/attr/setBlockAttrs", { id: "b1", attrs: {} }, { retryable: false, retries: 0 });
    expect(okRes.data).toEqual({ ok: true });
    expect(syncCalls).toBe(3);

    let normalCalls = 0;
    const normalFetch = vi.fn().mockImplementation(async () => {
      normalCalls += 1;
      return new Response(JSON.stringify({ code: -1, msg: "block not found", data: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await expect(
      new HttpTransport("", "", normalFetch as any, 5000, 0).post("/api/attr/setBlockAttrs", {}, { retryable: false, retries: 0 }),
    ).rejects.toThrow(/block not found/);
    expect(normalCalls).toBe(1);

    // 7b. ReportTab / PracticeTab AI 错误走 formatEnvStatusLine / appendAiFailureGuidance
    const reportSrc = fs.readFileSync(path.join(root, "src/ui/report/ReportTab.svelte"), "utf8");
    expect(reportSrc).toContain("formatEnvStatusLine(env, t)");
    expect(reportSrc).toContain("appendAiFailureGuidance(");
    const aiHostSrc = fs.readFileSync(path.join(root, "src/chunks/StudioAiHost.svelte"), "utf8");
    expect(aiHostSrc).toContain("aiError = appendAiFailureGuidance(sanitizeLvUserError(e))");

    // 7c. MockTab 答题卡 fill -> "填空" 且 subjectiveQuestions 仅保留 short；窄分栏 @container lv-exam 镜像
    const mockSrc = fs.readFileSync(path.join(root, "src/ui/mock/MockTab.svelte"), "utf8");
    expect(mockSrc).toContain('q.type === "fill" ? "填空" : "主观"');
    expect(mockSrc).toContain('.filter((q): q is Question => q != null && q.type === "short")');
    expect(mockSrc).toContain("@container lv-exam (max-width: 759px)");

    // 7d. 浮条不透明 + 键盘隐藏 + 窄分栏按钮不挤压
    const batchBarSrc = fs.readFileSync(path.join(root, "src/ui/practice/BrowseBatchActionBar.svelte"), "utf8");
    expect(batchBarSrc).not.toContain("color-mix(in srgb, var(--lv-surface) 92%, transparent)");
    expect(batchBarSrc).toContain(".lv-keyboard-open) .lv-batch-action-bar");
    const sessionSrc = fs.readFileSync(path.join(root, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
    expect(sessionSrc).toContain("@container lv-exam (max-width: 640px)");
    expect(sessionSrc).toContain(".lv-keyboard-open) .lv-answer-actions");
    const marketSrc = fs.readFileSync(path.join(root, "src/ui/practice/MarketplaceStudioView.svelte"), "utf8");
    expect(marketSrc).toContain(".lv-keyboard-open) .lv-cart-dock");
  });
});

