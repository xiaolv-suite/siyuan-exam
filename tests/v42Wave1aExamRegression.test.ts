// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import fs from "node:fs";
import path from "node:path";
vi.mock("siyuan", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>().catch(() => ({}));
  return {
    ...actual,
    Plugin: class MockPlugin {
      async onDataChanged() {}
    },
    getFrontend: () => "desktop",
    showMessage: () => undefined,
    openTab: () => undefined,
    openMobileFileById: () => undefined,
    fetchSyncPost: async () => ({ code: 0, msg: "", data: null }),
    Dialog: class MockDialog {},
  };
});
import { Plugin } from "siyuan";
import LvExamPlugin from "../src/index";
import { evaluateMathFunction, renderFunctionPlotSvg } from "../src/core/mathDiagram";
import { buildFullReportHtml } from "../src/core/fullReportHtml";
import { parseText, isGiftText } from "../src/importer/pipeline";
import { parseMarkdownExam, splitMarkdownExamBlocks } from "../src/importer/markdownExam";
import { MockSession, type Blueprint } from "../src/core/mock";
import { buildNumericAnswerSpec } from "../src/ui/practice/services/manualStudioService";
import { gradeNumeric } from "../src/core/structuredAnswer";
import { PracticeSession } from "../src/core/session";
import { ExamApp } from "../src/app";
import { KernelApiClient } from "../src/kernel/client";
import { MemoryStorage, type StorageAdapter } from "../src/core/attemptLog";
import { SCHEMA_VERSION, type Question } from "../src/core/types";
import {
  questionToLvPackageCard,
  questionsToLvCardsPackage,
  serializeLvCardsPackage,
  parseLvCardsJsonToQuestions,
} from "../src/core/lvcardsBridge";
import { isExamDeckName, deckNameForBank, WRONG_REHEAT_DECK_NAME } from "../src/core/memory";
import { setupLayoutReadyEcosystem } from "../src/bootstrap/ecosystemBridge";

const ROOT = path.resolve(__dirname, "..");

function makeSampleQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: overrides.id ?? "q-1",
    type: overrides.type ?? "single",
    stem: overrides.stem ?? "1+1=?",
    options: overrides.options ?? ["1", "2", "3", "4"],
    answer: overrides.answer ?? "B",
    score: overrides.score ?? 2,
    origin: "manual",
    hash: overrides.hash ?? "h-1",
    ...overrides,
  };
}

describe("v4.2 Wave 1A 小驴考试回归验收测试集", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("1. [P0] mathDiagram 纯解析器：支持 exp(x)/隐式乘法并彻底拦截任意 JS 注入", () => {
    expect(evaluateMathFunction("y = exp(x)", 0)).toBeCloseTo(1, 6);
    expect(evaluateMathFunction("y = exp(x)", 1)).toBeCloseTo(Math.E, 6);
    expect(evaluateMathFunction("f(x) = 2x^2 - 3x + 1", 2)).toBeCloseTo(3, 6);
    expect(evaluateMathFunction("2sin(0) + pi", 0)).toBeCloseTo(Math.PI, 6);

    const svg = renderFunctionPlotSvg("y = exp(x)", { xRange: [-1, 2], yRange: [0, 8] });
    expect(svg).toContain("<svg");
    expect(svg).toContain('<path d="M');

    // XSS / RCE 与原型链继承属性负载：含 sin 子串及 Object.prototype 属性均不得执行或抛未捕获异常
    (globalThis as Record<string, unknown>).__lvExamRceProbe = false;
    expect(evaluateMathFunction("(() => { globalThis.__lvExamRceProbe = true; return 1; })() + sin(x)", 0)).toBeNull();
    expect(evaluateMathFunction("alert(1)+sin(x)", 0)).toBeNull();
    expect(evaluateMathFunction("constructor.constructor('return 1')()+sin(x)", 0)).toBeNull();
    expect(evaluateMathFunction("valueOf(1)", 0)).toBeNull();
    expect(evaluateMathFunction("hasOwnProperty(1)", 0)).toBeNull();
    expect(evaluateMathFunction("toString(1)", 0)).toBeNull();
    expect(evaluateMathFunction("__proto__(1)", 0)).toBeNull();
    expect(evaluateMathFunction("constructor(1)", 0)).toBeNull();
    expect(() => renderFunctionPlotSvg("valueOf(1)")).not.toThrow();
    expect(() => renderFunctionPlotSvg("hasOwnProperty(1)")).not.toThrow();
    expect(renderFunctionPlotSvg("valueOf(1)")).toContain("<svg");
    expect((globalThis as Record<string, unknown>).__lvExamRceProbe).toBe(false);
    delete (globalThis as Record<string, unknown>).__lvExamRceProbe;
  });

  it("2. [P0] SessionSheetModal 使用 `${qid}:${i}` 唯一键并按位置匹配答错重排题目", () => {
    const q1 = makeSampleQuestion({ id: "q-dup-1", answer: "A" });
    const q2 = makeSampleQuestion({ id: "q-dup-2", answer: "B" });
    const session = new PracticeSession([q1, q2], "drill");
    session.submit("B"); // q-dup-1 答错 → 追加到队尾
    expect(session.state.qids).toEqual(["q-dup-1", "q-dup-2", "q-dup-1"]);

    const src = fs.readFileSync(path.join(ROOT, "src/ui/practice/SessionSheetModal.svelte"), "utf8");
    expect(src).toContain("session.state.qids as qid, i (`${qid}:${i}`)");
    expect(src).toContain("answeredByPos.get(i)");
  });

  it("3. [P0] fullReportHtml 消除 Svelte {#if} 源码并容错空 forgettingSummary", () => {
    const emptyHtml = buildFullReportHtml({
      bankName: "空题库测试",
      rangeDays: 7,
      kpi: { attempts: 0, accuracy: 0, streakDays: 0 },
    });
    expect(emptyHtml).not.toContain("{#if");
    expect(emptyHtml).not.toContain("{/if}");
    expect(emptyHtml).toContain("空题库测试");

    const fullHtml = buildFullReportHtml({
      bankName: "数学库",
      rangeDays: 30,
      kpi: { attempts: 10, accuracy: 80, streakDays: 3 },
      forgettingSummary: {
        criticalCount: 1,
        urgentKps: [{ kp: "微积分", retentionPct: 25, riskTier: "critical" }],
      },
    });
    expect(fullHtml).not.toContain("{#if");
    expect(fullHtml).not.toContain("{/if}");
    expect(fullHtml).toContain("微积分");
  });

  it("4. [P1] dialog.ts 与 index.scss 将 400×440 紧缩规则限定在确认/退出弹窗，不裁切通用弹窗", () => {
    const dialogSrc = fs.readFileSync(path.join(ROOT, "src/libs/dialog.ts"), "utf8");
    const scssSrc = fs.readFileSync(path.join(ROOT, "src/index.scss"), "utf8");
    expect(dialogSrc).toContain('container?.classList.add("lv-exam-dialog", "lv-exam-confirm-dialog")');
    expect(scssSrc).toContain(".b3-dialog__container:is(.lv-exam-confirm-dialog, .lv-exam-exit-dialog)");
    expect(scssSrc).not.toMatch(/\.b3-dialog__container:is\(\.lv-exam-dialog,\s*\.lv-exam-exit-dialog\)\s*\{[^}]*max-height:\s*min\(440px/);
  });

  it("5. [P1] pipeline.isGiftText 不被 LaTeX 花括号公式误判，Markdown 数学试卷正常导入", async () => {
    const latexMd = `
1. 计算级数 $\\sum_{i=1}^{n} i$ 并考虑集合 $f(x)=\\{x=1\\}$ 与符号 {\\sim} 的值：
A. 1
B. 2
【答案】A
    `;
    expect(isGiftText(latexMd)).toBe(false);
    const report = await parseText(latexMd);
    expect(report.errors).toHaveLength(0);
    expect(report.ok).toHaveLength(1);
    expect(report.ok[0].answer).toBe("A");

    // 真实 GIFT 仍正常识别
    expect(isGiftText("1+1=? {=2/~3}")).toBe(true);
    expect(isGiftText("命题正确。{TRUE#解析}")).toBe(true);
  });

  it("6. [P1] markdownExam 先判题号再判标题，### 1. 题干不被当作章节标题吞掉", () => {
    const md = `
## 一、高等数学
### 1. 已知函数 $f(x) = e^x$，求 $f'(0)$ 的值为（ ）
A. 0
B. 1
【答案】B

### 2. 设 $g(x) = \\sin x$，则 $g'(0)$ 等于（ ）
A. 1
B. 0
【答案】A
    `;
    const blocks = splitMarkdownExamBlocks(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].sectionKp).toBe("高等数学");
    expect(blocks[0].blockText).toContain("已知函数");

    const report = parseMarkdownExam(md);
    expect(report.errors).toHaveLength(0);
    expect(report.ok).toHaveLength(2);
    expect(report.ok[0].stem).toContain("已知函数");
    expect(report.ok[1].stem).toContain("设 $g(x)");
  });

  it("7. [P1/P2] MockSession 取消选择删除 not_attempted 不触发 lockout 锁定，MockTab 交卷补存与窄屏样式对齐", () => {
    const q1 = makeSampleQuestion({ id: "m-1", answer: "A" });
    const q2 = makeSampleQuestion({ id: "m-2", answer: "B" });
    const bp: Blueprint = {
      id: "bp-1",
      name: "顺序模考",
      durationS: 3600,
      passLine: 60,
      lockout: true,
      sections: [{ name: "一、单选", count: 2, scoreEach: 5, types: ["single"] }],
    };
    const ms = new MockSession(bp, [q1, q2], {
      sectionOf: new Map([["m-1", "一、单选"], ["m-2", "一、单选"]]),
      scoreOf: new Map([["m-1", 5], ["m-2", 5]]),
    }, 1_000_000);

    ms.setAnswer("m-1", "A", 1_010_000);
    expect(ms.answers.has("m-1")).toBe(true);

    // 取消选择 → 从 answers 中删除，不再被 lockout 视为已答，也不计入 last20min attempted
    ms.setAnswer("m-1", "", 1_020_000);
    expect(ms.answers.has("m-1")).toBe(false);
    ms.navigateTo(1, 1_025_000);
    expect(ms.cursorIndex()).toBe(1);
    ms.navigateTo(0, 1_030_000);
    expect(ms.cursorIndex()).toBe(0); // 未被 lockout 锁死，可以回到第 0 题！

    const mockTabSrc = fs.readFileSync(path.join(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
    // KS1：已交卷快照先补存/读回确认再清快照，启动路径不得直接 clearMockRun
    expect(mockTabSrc).toContain("await app.recoverSubmittedRun(snap, record)");
    expect(mockTabSrc).not.toContain("if (snap?.finishedAt) await app.clearMockRun();");
    expect(mockTabSrc).toContain("Math.max(0, Math.round((bp.passLine - score.percent) * 10) / 10)");
    expect(mockTabSrc).toMatch(/@media \(max-width:\s*759px\)\s*\{\s*\.lv-pad\.lv-pad--mock-exam/);
  });

  it("8. [P1] relTolerance 统一按 0-1 小数比例判分（不再双除 100 缩水 100 倍）", () => {
    const spec = buildNumericAnswerSpec({ relPct: "5" });
    expect(spec?.relTolerance).toBe(0.05);
    expect(gradeNumeric(spec!, "100", "103").correct).toBe(true);
    expect(gradeNumeric(spec!, "100", "106").correct).toBe(false);
  });

  it("9. [P1] 判断题快捷键、StudioImportHost 媒体清理与 PracticeTab boot() 深链防竞态", () => {
    const practiceSrc = readPracticeSource();
    expect(practiceSrc).toContain('if (action.key === "对" || action.key === "错")');
    expect(practiceSrc).toContain("deepLinkCommitted");
    expect(practiceSrc).toContain("manualInputApplied");

    const importHostSrc = fs.readFileSync(path.join(ROOT, "src/chunks/StudioImportHost.svelte"), "utf8");
    expect(importHostSrc).toContain("onDestroy(");
    expect(importHostSrc).toContain("pendingImportMedia.clear()");
  });

  it("10. [R5 E1] 单次写入失败不触发 readError 永久拒写（读失败仍保护），高版本快照拒绝降级", async () => {
    let failNextAttemptsWrite = true;
    const rawMap = new Map<string, unknown>();
    const storage: StorageAdapter = {
      load: async (key) => rawMap.get(key),
      save: async (key, value) => {
        if (key === "attempts/log" && failNextAttemptsWrite) {
          throw new Error("transient write timeout");
        }
        rawMap.set(key, value);
      },
    };
    const app = new ExamApp({ client: new KernelApiClient(async () => null), storage });
    await app.init("dev-1");

    app.recordAttempt({
      qid: "q-e1",
      kind: "practice",
      mode: "drill",
      verdict: "correct",
      myAnswer: "A",
      sessionId: "s-1",
    });

    await expect(app.flush()).rejects.toThrow("transient write timeout");
    // 关键断言：写失败绝不能写入 storageReadErrors，也不得使 storageReadonly=true
    expect(app.storageReadErrors.has("attempts/log")).toBe(false);
    expect(app.storageReadonly).toBe(false);
    expect(app.storageGateway.storageWriteErrors.has("attempts/log")).toBe(true);

    // 网络/磁盘恢复后再次 flush 必须成功落盘并清空写错标记
    failNextAttemptsWrite = false;
    await app.flush();
    expect(app.storageGateway.storageWriteErrors.has("attempts/log")).toBe(false);
    expect(rawMap.get("attempts/log")).toBeDefined();

    // 高版本快照版本协商：高于 SCHEMA_VERSION 的快照拒绝恢复并加读保护
    rawMap.set("mock/run", {
      v: SCHEMA_VERSION + 1,
      runId: "r-future",
      qids: ["q-e1"],
      startedAt: Date.now(),
    });
    const loadedFutureMock = await app.mock.loadMockRun();
    expect(loadedFutureMock).toBeNull();
    expect(app.storageReadErrors.has("mock/run")).toBe(true);
    expect(app.storageReadonly).toBe(true);
  });

  it("11. [跨插件 & 目录] 闪卡×考试防双倍记账、lvcardsBridge extraAttrs、excludeDerived 与 onDataChanged", async () => {
    // 11.1 lvcardsBridge extraAttrs & 小驴考试错题回炉
    const q = makeSampleQuestion({ id: "q-bridge-9", kp: "线性代数/特征值", rootId: "doc-root-1" });
    const card = questionToLvPackageCard(q);
    expect(card.extraAttrs?.["custom-exam-qid"]).toBe("q-bridge-9");
    expect(card.extraAttrs?.["custom-exam-card-qid"]).toBe("q-bridge-9");
    expect(card.extraAttrs?.["custom-exam-kp"]).toBe("线性代数/特征值");

    const pkg = questionsToLvCardsPackage({ id: "d1", name: WRONG_REHEAT_DECK_NAME }, [q]);
    const parsed = parseLvCardsJsonToQuestions(serializeLvCardsPackage(pkg));
    expect(parsed.valid).toBe(true);
    expect(parsed.questions[0].id).toBe("q-bridge-9");
    expect(isExamDeckName(WRONG_REHEAT_DECK_NAME)).toBe(true);
    expect(deckNameForBank(WRONG_REHEAT_DECK_NAME)).toBe(WRONG_REHEAT_DECK_NAME);

    // 11.2 闪卡×考试双事件去重：同时触发 flashcard-review-rating-completed 与 lv-cards:reviewed 只记 1 次作答
    const storage = new MemoryStorage();
    const app = new ExamApp({ client: new KernelApiClient(async () => null), storage });
    await app.init("dev-bridge");
    app.recordAttempt({
      qid: "q-bridge-9",
      kind: "practice",
      mode: "drill",
      verdict: "wrong",
      myAnswer: "A",
      sessionId: "s-pre",
    });
    app.cardBridge.registerCardBlockMapping("q-bridge-9", "blk-card-9");

    const listeners = new Map<string, Set<(e: CustomEvent<any>) => void>>();
    const disposers: Array<(() => void) | { dispose?: () => void }> = [];
    const mockPlugin: any = {
      app: {},
      examApp: app,
      i18n: { "update.title": "更新", "update.seeChangelog": "详情" },
      disposer: {
        add: (fn: (() => void) | { dispose?: () => void }) => disposers.push(fn),
        addEvent: (_t: EventTarget, _name: string, _fn: EventListener) => undefined,
      },
      eventBus: {
        on: (t: string, fn: (e: CustomEvent<any>) => void) => {
          if (!listeners.has(t)) listeners.set(t, new Set());
          listeners.get(t)!.add(fn);
        },
        off: (t: string, fn: (e: CustomEvent<any>) => void) => listeners.get(t)?.delete(fn),
      },
      ensureTier2Loaded: async () => undefined,
      dispatchPublicStats: () => undefined,
      openExamHome: () => undefined,
      openWrongbook: () => undefined,
      openTabByType: () => undefined,
      openPendingImportOrAi: () => undefined,
      settingUtils: { get: () => 2 },
    };
    setupLayoutReadyEcosystem(mockPlugin);

    const beforeCount = app.attempts.all().length;
    const v2Handler = [...(listeners.get("flashcard-review-rating-completed") ?? [])][0];
    expect(v2Handler).toBeDefined();

    await mockPlugin.cardsReviewedHandler(
      new CustomEvent("lv-cards:reviewed", {
        detail: { cardID: "c-9", blockID: "blk-card-9", deckID: "dk-1", rating: 3 },
      }),
    );
    v2Handler(
      new CustomEvent("flashcard-review-rating-completed", {
        detail: { cardID: "c-9", sourceID: "blk-card-9", reviewSetID: "dk-1", rating: 3 },
      }),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(app.attempts.all().length).toBe(beforeCount + 1);
    disposers.forEach((d) => {
      if (typeof d === "function") d();
      else d?.dispose?.();
    });

    // 11.3 excludeDerived & onDataChanged
    const syncExportSrc = fs.readFileSync(path.join(ROOT, "src/domain/appSyncExportService.ts"), "utf8");
    expect(syncExportSrc).toContain("hpath NOT LIKE '%/小驴考试/%'");
    expect(syncExportSrc).toContain("hpath NOT LIKE '/06-小驴考试/导出/%'");

    const clientSrc = fs.readFileSync(path.join(ROOT, "src/kernel/client.ts"), "utf8");
    expect(clientSrc).toContain('p.includes("/小驴考试/")');

    expect(LvExamPlugin.prototype.onDataChanged).not.toBe(Plugin.prototype.onDataChanged);
  });
});
