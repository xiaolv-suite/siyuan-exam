/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import fs from "node:fs";
import path from "node:path";

vi.mock("siyuan", () => {
  class MockDialog {
    element = document.createElement("div");
    constructor(readonly options?: any) {
      document.body.appendChild(this.element);
    }
    destroy() {
      this.element.remove();
    }
  }
  class MockPlugin {
    name = "siyuan-exam";
    data: any = {};
    eventBus = { on: vi.fn(), off: vi.fn() };
    protyleSlash: any[] = [];
    addIcons = vi.fn();
    addTopBar = vi.fn().mockReturnValue({ remove: vi.fn() });
    addCommand = vi.fn();
    addTab = vi.fn();
    getOpenedTab = vi.fn().mockReturnValue([]);
    loadData = vi.fn().mockResolvedValue({});
    saveData = vi.fn().mockResolvedValue(null);
  }
  class MockSetting {
    items: any[] = [];
    constructor(readonly options?: any) {}
    addItem(item: any) { this.items.push(item); }
    open = vi.fn();
  }
  return {
    Plugin: MockPlugin,
    Dialog: MockDialog,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (h: string) => h,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn().mockResolvedValue({ code: 0 }),
  };
});

import LvExamPlugin from "../src/index";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { PracticeSession } from "../src/core/session";
import { displayedAnswerChoices } from "../src/core/answerChoices";
import { makeQuestion, questionFromBlock, stripInlineKramdownIal } from "../src/core/blockTemplate";
import { splitMarkdownTableRow, parseMarkdownTableToQuestions } from "../src/core/siyuanDocImporter";
import { assemble, MockSession, type Blueprint } from "../src/core/mock";
import { calculateItemScore } from "../src/core/scoringPolicy";
import { guardLockout } from "../src/core/cbt";
import { filterEffectiveActiveWrongs } from "../src/core/wrongState";
import { questionsToCsv, BANK_CSV_HEADERS } from "../src/core/bankCsv";
import { errorsToCsv } from "../src/importer/pipeline";
import { mockSectionsToCsv, mockHistoryToCsv } from "../src/core/exportMd";
import { questionToLvPackageCard } from "../src/core/lvcardsBridge";
import { exportQuestionsToGift, exportQuestionsToExamDocMarkdown } from "../src/core/formatExporter";
import { parseGift } from "../src/importer/gift";
import { ensureLegacyAiKeyMigratedForSave } from "../src/ai/secrets";
import { SettingUtils } from "../src/libs/setting-utils";
import { createAiChannel } from "../src/ui/practice/services/aiWorkflowService";
import { executeSessionResume } from "../src/ui/practice/services/sessionLifecycleService";
import { lvAi, lvLaunchpad } from "../src/libs/lv-notice-kit";
import { EXAM_BLUEPRINT_PRESETS } from "../src/core/examPresets";

const ROOT = path.resolve(__dirname, "..");

function makeMockApp(overrides: { getEliminateStreak?: () => number; now?: () => number } = {}) {
  const storage = new MemoryStorage();
  const transport: KernelTransport = {
    async post(endpoint) {
      if (endpoint === "/api/system/version") return { code: 0, msg: "", data: { version: "3.8.12" } };
      return { code: 0, msg: "", data: {} };
    },
  };
  const client = new KernelApiClient(transport);
  return {
    storage,
    app: new ExamApp({
      client,
      storage,
      now: overrides.now,
      getEliminateStreak: overrides.getEliminateStreak,
    }),
  };
}

describe("R9 盲区补查全量回归验证 (P0×2 + P1×12 + P2×4)", () => {
  describe("[P0-R9-EXAM-1] 全题已答未结算退出后点「继续做题」绝不白屏", () => {
    it("executeSessionResume 在全题已答时返回完整结算 summary 并推进结算落盘", async () => {
      const qs = [
        makeQuestion({ type: "single", stem: "题1", options: ["A", "B"], answer: "A", kp: "考点甲" }),
        makeQuestion({ type: "single", stem: "题2", options: ["A", "B"], answer: "B", kp: "考点乙" }),
      ];
      const session = new PracticeSession(qs, "quick");
      session.submit("A", 1500);
      session.next();
      session.submit("B", 2000);
      expect(session.allAnswered()).toBe(true);
      expect(session.phase).toBe("running");

      const saveSession = vi.fn().mockResolvedValue(undefined);
      const flush = vi.fn().mockResolvedValue(undefined);
      const mockApp = {
        resumeSession: vi.fn().mockImplementation(async (loader) => {
          await loader(qs.map((q) => q.id));
          return session;
        }),
        lastResumeMissing: [],
        saveSession,
        flush,
      };

      const res = await executeSessionResume(mockApp, async () => qs, "bank-1");
      expect(res.session).toBe(session);
      expect(res.sessionDone).not.toBeNull();
      expect(res.sessionDone.total).toBe(2);
      expect(res.sessionDone.correct).toBe(2);
      expect(res.sessionDone.wrong).toBe(0);
      expect(res.sessionDone.totalTimeS).toBe(4);
      expect(Array.isArray(res.sessionDone.weakKnowledgePoints)).toBe(true);
      expect(saveSession).toHaveBeenCalledTimes(1);
      expect(flush).toHaveBeenCalledTimes(1);
    });

    it("PracticeTab.svelte 与 PracticeSessionView.svelte 保留 sessionDone 且具备兜底出口", () => {
      const practiceTabSrc = readPracticeSource();
      const sessionViewSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeSessionView.svelte"), "utf8");

      expect(practiceTabSrc).toContain("enterSessionView({ preserveSessionDone: true })");
      expect(practiceTabSrc).toContain("if (!options?.preserveSessionDone)");
      expect(sessionViewSrc).toContain("session.emptyOrEnded");
    });
  });

  describe("[P0-R9-EXAM-2] 模考主观题链路全面打通", () => {
    it("MockTab 仅拦材料题干块，允许教资/高数等含 short 简答题预设开考；assemble 排除 material", () => {
      const mockTabSrc = fs.readFileSync(path.join(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
      expect(mockTabSrc).not.toContain('q.type === "short" || q.type === "material"');
      expect(mockTabSrc).toContain('q.type === "material"');

      const teacherPreset = EXAM_BLUEPRINT_PRESETS.find((p) => p.id === "teacher_qualification")!;
      expect(teacherPreset.sections.some((s) => s.types.includes("short"))).toBe(true);

      const qSingle = makeQuestion({ type: "single", stem: "教师单选", options: ["对", "错"], answer: "A", kp: "教师" });
      const qShort = makeQuestion({ type: "short", stem: "教师简答", answer: "要点1", kp: "教师" });
      const qMaterial = makeQuestion({ type: "material", stem: "纯材料题干", answer: "", kp: "教师" });

      const bp: Blueprint = {
        id: "bp-teacher",
        name: "教资模拟",
        durationS: 7200,
        passLine: 70,
        shuffleOptions: false,
        sectionTimed: false,
        sections: [
          { name: "单选", count: 1, scoreEach: 2, source: "mixed", types: ["single"] },
          { name: "简答", count: 1, scoreEach: 14, source: "mixed", types: ["short"] },
          { name: "不限", count: 2, scoreEach: 1, source: "mixed", types: [] },
        ],
      };
      const report = assemble(bp, [qSingle, qShort, qMaterial]);
      expect(report.paper.some((q) => q.type === "short")).toBe(true);
      expect(report.paper.some((q) => q.type === "material")).toBe(false);
    });

    it("scoringPolicy 在 penalty 模式下主观题自评 0% 得 0 分，绝不倒扣分", () => {
      const penaltyPolicy = { v: 1 as const, kind: "penalty" as const, penaltyRatio: 0.5, floorZero: false };
      expect(calculateItemScore({ scoreEach: 10, verdict: "wrong", type: "short", factor: 0 }, penaltyPolicy)).toBe(0);
      expect(calculateItemScore({ scoreEach: 10, verdict: "wrong", type: "short", factor: 0.3 }, penaltyPolicy)).toBe(3);
      expect(calculateItemScore({ scoreEach: 10, verdict: "wrong", type: "single" }, penaltyPolicy)).toBe(-5);
    });

    it("applySubjectiveSelfRating 同步更新 AttemptEvent 并联动错题本（低分记入 / 高分移出）", async () => {
      const { app } = makeMockApp();
      await app.init("dev-test");
      const qShort = makeQuestion({ type: "short", stem: "论述题", answer: "标准答案" });

      // 交卷时先按 not_attempted 写入模考流水
      app.recordAttempt({
        qid: qShort.id,
        kind: "mock",
        mode: "paper",
        verdict: "not_attempted",
        myAnswer: "考生作答",
        sessionId: "run-sub-1",
        examId: "run-sub-1",
      });
      await app.flush();

      // 1) 自评 30%（低分）-> 更新事件为 wrong，进入活跃错题本
      await app.updateMockAttemptSelfRating("run-sub-1", qShort.id, 0.3, "考生作答");
      expect(app.wrongItems().some((w) => w.qid === qShort.id)).toBe(true);
      expect(app.attempts.all()[0].verdict).toBe("wrong");

      // 2) 改评 80%（高分）-> 原 AttemptEvent 翻转为 correct，从本次错题移除
      await app.updateMockAttemptSelfRating("run-sub-1", qShort.id, 0.8, "考生作答");
      expect(app.wrongItems().some((w) => w.qid === qShort.id)).toBe(false);
      expect(app.attempts.all()[0].verdict).toBe("correct");
    });
  });

  describe("[P1-R9-EXAM-1] 练习/模考/错题/导入导出核心 Bug 清零", () => {
    it("选项乱序下 displayedAnswerChoices 与键盘 A–J 下标一致（判断题不乱序）", () => {
      const q = makeQuestion({
        type: "single",
        stem: "多选项",
        options: ["一", "二", "三", "四", "五", "六", "七", "八"],
        answer: "H",
      });
      const shuffled = displayedAnswerChoices(q, true);
      expect(shuffled).toHaveLength(8);
      // 模拟键盘按下 'C'（index 2）应选中显示第 3 项的原始 value
      const pickedIdx = "C".charCodeAt(0) - 65;
      expect(shuffled[pickedIdx].letter).toBe("C");
      expect(shuffled[pickedIdx].value).toBe(shuffled[2].value);

      const qJudge = makeQuestion({ type: "judge", stem: "判断", answer: "对" });
      expect(displayedAnswerChoices(qJudge, true).map((c) => c.value)).toEqual(["对", "错"]);
    });

    it("模考 partial_all 多空填空按对空比例得分；indefinite 不误杀判断和填空", () => {
      const qFill = makeQuestion({
        type: "fill",
        stem: "两空填空",
        answer: "甲;;乙",
        answerSpec: { v: 1, kind: "multiBlank", blanks: [{ answers: ["甲"] }, { answers: ["乙"] }] },
      });
      const qJudge = makeQuestion({ type: "judge", stem: "判断", answer: "对" });
      const qMulti = makeQuestion({ type: "multiple", stem: "多选", options: ["1", "2", "3"], answer: "AB" });

      const bp: Blueprint = {
        id: "bp-partial",
        name: "部分分",
        durationS: 1800,
        passLine: 60,
        shuffleOptions: false,
        sectionTimed: false,
        scoringPolicy: { v: 1, kind: "partial_all", floorZero: true, rounding: "raw" },
        sections: [
          { name: "综合", count: 3, scoreEach: 4, source: "mixed", types: ["fill", "judge", "multiple"], indefinite: true },
        ],
      };
      const sectionOf = new Map([[qFill.id, "综合"], [qJudge.id, "综合"], [qMulti.id, "综合"]]);
      const scoreOf = new Map([[qFill.id, 4], [qJudge.id, 4], [qMulti.id, 4]]);
      const s = new MockSession(bp, [qFill, qJudge, qMulti], { sectionOf, scoreOf }, 1000);

      // indefinite 仅作用于 multiple
      expect(s.isIndefinite(qMulti.id)).toBe(true);
      expect(s.isIndefinite(qJudge.id)).toBe(false);
      expect(s.isIndefinite(qFill.id)).toBe(false);

      // 多空填对 1/2 空 -> 得 2 分；判断答 "对" -> 得 4 分；多选少选 1/2 -> 得 2 分
      s.setAnswer(qFill.id, "甲;;错答案", 2000);
      s.setAnswer(qJudge.id, "对", 3000);
      s.setAnswer(qMulti.id, "A", 4000);
      s.submit(5000);
      const sc = s.score();
      expect(sc.total).toBe(8);
    });

    it("分段计时 + lockout 超时跳段更新 lockoutFloor，彻底消除来回死跳并可快照恢复", () => {
      const q1 = makeQuestion({ type: "single", stem: "段1-1", options: ["A", "B"], answer: "A" });
      const q2 = makeQuestion({ type: "single", stem: "段1-2", options: ["A", "B"], answer: "B" });
      const q3 = makeQuestion({ type: "single", stem: "段2-1", options: ["A", "B"], answer: "A" });
      const bp: Blueprint = {
        id: "bp-lock-timed",
        name: "分段锁",
        durationS: 300,
        passLine: 60,
        shuffleOptions: false,
        sectionTimed: true,
        lockout: true,
        sections: [
          { name: "段1", count: 2, scoreEach: 1, source: "mixed", types: ["single"] },
          { name: "段2", count: 1, scoreEach: 1, source: "mixed", types: ["single"] },
        ],
      };
      const s = new MockSession(
        bp,
        [q1, q2, q3],
        { sectionOf: new Map([[q1.id, "段1"], [q2.id, "段1"], [q3.id, "段2"]]), scoreOf: new Map([[q1.id, 1], [q2.id, 1], [q3.id, 1]]) },
        1000,
      );
      s.setAnswer(q1.id, "A", 2000); // q2 未答，段1超时跳段2(index=2)
      const nextIdx = s.advanceSectionOnTimeout(2, 200_000);
      expect(nextIdx).toBe(2);
      expect(s.cursorIndex()).toBe(2);

      // 即使再调 navigateTo(0) 也不会回退到段1
      s.navigateTo(0, 201_000);
      expect(s.cursorIndex()).toBe(2);
      expect(guardLockout(0, [true, false, false], 2, 2)).toBe(2);

      const snap = s.toSnapshot("run-lt", 202_000);
      expect(snap.lockoutFloor).toBe(2);
      const restored = MockSession.restore(snap, [q1, q2, q3]);
      restored.session.navigateTo(0, 203_000);
      expect(restored.session.cursorIndex()).toBe(2);
    });

    it("MockTab 涂卡流判断用 对/错 且支持 A–J 扩展选项", () => {
      const mockTabSrc = fs.readFileSync(path.join(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
      expect(mockTabSrc).not.toContain('q.type === "judge" ? ["T", "F"]');
      expect(mockTabSrc).toContain("answerChoices(q).map((c) => c.value)");
      expect(mockTabSrc).toContain("normalizeJudge(curAns)");
    });

    it("已消灭错题「恢复在册」后重练连对达标可再次自动出库", async () => {
      const DAY = 86_400_000;
      let clock = 1000;
      const storage = new MemoryStorage();
      const client = new KernelApiClient({ async post() { return { code: 0, msg: "", data: {} }; } });
      const app = new ExamApp({ client, storage, now: () => clock });
      await app.init("dev-reopen");

      const q = makeQuestion({ type: "single", stem: "复发题", options: ["A", "B"], answer: "A" });
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "quick", verdict: "wrong", myAnswer: "B", sessionId: "s1" });
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s2" });
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s3" });
      expect(app.wrongItems()).toHaveLength(0);
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("eliminated");

      // 恢复在册
      clock += DAY;
      await app.setWrongStatus(q.id, "active");
      expect(app.wrongItems().map((w) => w.qid)).toEqual([q.id]);
      expect(app.derived().wrongbook.get(q.id)?.streakCorrect).toBe(0);

      // 重练连对第 1 次：仍在册
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s4" });
      expect(app.wrongItems().map((w) => w.qid)).toEqual([q.id]);
      expect(app.derived().wrongbook.get(q.id)?.streakCorrect).toBe(1);

      // 重练连对第 2 次：再次自动出库
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s5" });
      expect(app.wrongItems()).toHaveLength(0);
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("eliminated");

      // filterEffectiveActiveWrongs 纯函数层面也不再被旧 active overlay 锁死
      const item = app.derived().wrongbook.get(q.id)!;
      expect(filterEffectiveActiveWrongs([item], app.wrongOverlay as any, clock + 1000)).toHaveLength(0);
    });

    it("IAL 掩码优先保护行内代码与跨行 $$，不误删 {: word}，保留行尾 \\\\|", () => {
      // 1) 行内代码含 $ 时，表格列不被 $...$ 吞并
      const cells = splitMarkdownTableRow("| `$a` | `$b` | 答案 |");
      expect(cells).toEqual(["`$a`", "`$b`", "答案"]);

      // 2) 行尾 \\| 不被当成转义管道丢弃整行
      const parsedTable = parseMarkdownTableToQuestions(
        "| 题干 | 答案 |\n| --- | --- |\n| 正则\\\\| 测试\\\\|",
        { docId: "d1", title: "测试" },
      );
      expect(parsedTable).toHaveLength(1);
      expect(parsedTable[0].stem).toBe("正则\\\\");
      expect(parsedTable[0].answer).toBe("测试\\\\");

      // 3) 无 = 的 {: word} 不误删；跨行 $$ 内的 {: ...} 不被 questionFromBlock 误剥
      expect(stripInlineKramdownIal("Ruby {: word} 与 {: id=\"123\"}")).toBe("Ruby {: word} 与 ");
      const qBlock = questionFromBlock({
        attrs: { "custom-exam-id": "q-math", "custom-exam-type": "fill", "custom-exam-answer": "1" },
        text: "求值：\n$$\n{: style=\"color:red\"}\nx = 1\n$$",
      });
      expect(qBlock?.stem).toContain('{: style="color:red"}');
    });

    it("CSV 去除双 BOM、防公式注入、补全 G–J 列，且 lvcards 导出识别「对」", () => {
      const q10 = makeQuestion({
        type: "single",
        stem: "=CMD|'/C calc'!A0",
        options: ["A", "B", "C", "D", "E", "F", "G项", "H项", "I项", "J项"],
        answer: "J",
        analysis: "-1+1",
      });
      expect(BANK_CSV_HEADERS).toContain("选项G");
      expect(BANK_CSV_HEADERS).toContain("选项J");
      const csv = questionsToCsv([q10]);
      // 仅一个 BOM
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      expect(csv.charCodeAt(1)).not.toBe(0xfeff);
      // 含 G-J 选项
      expect(csv).toContain("G项");
      expect(csv).toContain("J项");
      // 公式注入中和
      expect(csv).toContain("'=CMD|'/C calc'!A0");
      expect(csv).toContain("'-1+1");

      // bankExportService / bankImportService 不再重复拼接 BOM
      const exportSvcSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/services/bankExportService.ts"), "utf8");
      const importSvcSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/services/bankImportService.ts"), "utf8");
      expect(exportSvcSrc).not.toContain('"\\uFEFF" + questionsToCsv');
      expect(importSvcSrc).not.toContain('"\\uFEFF" + errorsToCsv');

      const errCsv = errorsToCsv([{ row: 2, reason: "+1+1", raw: "@SUM(1,2)" }]);
      expect(errCsv).toContain("'+1+1");
      expect(errCsv).toContain("'@SUM(1,2)");

      // mockSectionsToCsv / mockHistoryToCsv 标准引号转义 + 公式中和
      const secCsv = mockSectionsToCsv([{ name: '模块,"A"', score: -5, full: 10, correct: 1, total: 2 }]);
      expect(secCsv).toContain('"模块,""A"""');
      expect(secCsv).toContain(",-5,");
      const histCsv = mockHistoryToCsv([{ name: "=HYPERLINK(\"x\")", percent: 80 }]);
      expect(histCsv).toContain("'=HYPERLINK");

      // .lvcards 导出识别 "对" 不反转
      const judgeTrueQ = makeQuestion({ type: "judge", stem: "本地优先", answer: "对" });
      const lvCard = questionToLvPackageCard(judgeTrueQ);
      expect(lvCard.markdown).toContain("正确 ✓");
      expect(lvCard.markdown).not.toContain("错误 ✕");
    });
  });

  describe("[P1-R9-EXAM-2] 罗盘清理、快捷键防撞、生命周期重载、旧Key迁移、联合还原与IME", () => {
    let plugin: LvExamPlugin;
    let addedCommands: Array<{ langKey: string; hotkey?: string }>;

    beforeEach(() => {
      addedCommands = [];
      plugin = new LvExamPlugin();
      (plugin as any).i18n = { settingSaved: "已保存", "tab.practice": "练习", "tab.mock": "模考", "tab.report": "战报" };
      (plugin as any).name = "siyuan-exam";
      (plugin as any).data = {};
      (plugin as any).addIcons = () => {};
      (plugin as any).addTopBar = () => ({ remove() {} });
      (plugin as any).addCommand = (cmd: any) => { addedCommands.push(cmd); };
      (plugin as any).addTab = () => ({});
      (plugin as any).eventBus = { on: () => {}, off: () => {} };
      (plugin as any).loadData = async () => null;
      (plugin as any).saveData = async () => {};
    });

    it("禁用插件清理罗盘磁贴，热键改为 ⌥⇧⌘R 避让拾遗，支持停用→重启用与 uninstall()", async () => {
      await plugin.onload();
      const reportCmd = addedCommands.find((c) => c.langKey === "command.openReport");
      expect(reportCmd?.hotkey).toBe("⌥⇧⌘R");
      expect(lvLaunchpad.getItems().some((i) => i.id === "siyuan-exam")).toBe(true);

      // 停用：罗盘磁贴必须清除
      await plugin.onunload();
      expect(plugin.isUnloaded).toBe(true);
      expect(lvLaunchpad.getItems().some((i) => i.id === "siyuan-exam")).toBe(false);

      // 同实例重启用：重建 disposer 且不自毁
      await plugin.onload();
      expect(plugin.isUnloaded).toBe(false);
      expect(plugin.disposer.isDisposed).toBe(false);
      expect(lvLaunchpad.getItems().some((i) => i.id === "siyuan-exam")).toBe(true);

      // uninstall 清理罗盘与 lv-exam* localStorage
      localStorage.setItem("lv-exam-onboarded", "1");
      await plugin.uninstall();
      expect(lvLaunchpad.getItems().some((i) => i.id === "siyuan-exam")).toBe(false);
      expect(localStorage.getItem("lv-exam-onboarded")).toBeNull();
    });

    it("旧 Key 仅在迁移成功后才 delete data.aiKey；aiWorkflowService 支持 lvAi.hasSecret", async () => {
      // 迁移失败时保留 data.aiKey
      const savedPayloads: any[] = [];
      const failingPlugin: any = {
        name: "siyuan-exam",
        data: {},
        getSecret: () => "",
        loadData: async () => ({ examDate: "2026-12-01", aiKey: "sk-legacy-123" }),
        saveData: async (_f: string, d: unknown) => { savedPayloads.push(d); },
      };
      const canStripFail = await ensureLegacyAiKeyMigratedForSave(
        failingPlugin,
        "sk-legacy-123",
        async () => ({ code: 1, msg: "offline" }),
      );
      expect(canStripFail).toBe(false);

      const utils = new SettingUtils({ plugin: failingPlugin });
      failingPlugin.getSecret = () => "sk-migrated";
      await utils.save({ examDate: "2026-12-01", aiKey: "sk-legacy-123" });
      expect("aiKey" in savedPayloads[0]).toBe(false);

      // aiWorkflowService 不再只认已被剥离的 apiKey，识别 hasSecret
      const getConfigSpy = vi.spyOn(lvAi, "getConfig").mockReturnValue({ endpoint: "https://ex", model: "m", hasSecret: true } as any);
      const ch = await createAiChannel({} as KernelApiClient, {});
      expect(ch.id).toBe("lv-ai");
      getConfigSpy.mockRestore();
    });

    it("联合还原补齐 materials/materialNotes/materialLinks，并先校后写 misdiagnoses/syllabus/kpRelations", async () => {
      const { app } = makeMockApp();
      await app.init("dev-restore");

      const payload = {
        schema: "lv-exam.backup/1",
        banks: [],
        materials: { v: 1, materials: [{ id: "mat-1", title: "讲义", kind: "pdf", locations: [{ kind: "asset", path: "assets/a.pdf" }], createdAt: 1 }] },
        materialNotes: { v: 1, notes: [{ id: "n-1", materialId: "mat-1", text: "重点", locator: { kind: "page", page: 3 }, createdAt: 1 }] },
        materialLinks: { v: 1, refs: [{ qid: "q-1", materialId: "mat-1", revision: 1 }] },
        misdiagnoses: { v: 1, items: [{ qid: "q-1", text: "审题漏看否定词", at: 100 }] },
        syllabus: { v: 1, meta: { name: "考纲" }, roots: [{ id: "s-1", title: "第一章", children: [] }], importedAt: 1 },
        kpRelations: { v: 1, relations: [{ from: "A", to: "B", kind: "prereq", source: "manual", confirmed: true }] },
      };

      expect(await app.restoreData(payload)).toBe(true);
      expect(app.materialsRegistry.materials).toHaveLength(1);
      expect(app.materialNoteStore.notes).toHaveLength(1);
      expect(app.materialLinkStore.refs).toHaveLength(1);
      expect(app.misdiagnosisStore.items).toHaveLength(1);
      expect(app.syllabus.roots).toHaveLength(1);
      expect(app.kpRelations.relations).toHaveLength(1);

      // 畸形非对象负载先拦截，不污染已持久化内容
      const badOk = await app.restoreData({ misdiagnoses: "corrupted-string" } as any);
      expect(badOk).toBe(false);
      expect(await app.loadAux("ai/misdiagnosis")).toEqual({ v: 1, items: [{ qid: "q-1", text: "审题漏看否定词", at: 100 }] });
    });

    it("VariantDrillModal.svelte 输入框回车提交具备 IME 组合输入守卫", () => {
      const src = fs.readFileSync(path.join(ROOT, "src/ui/practice/VariantDrillModal.svelte"), "utf8");
      expect(src).toContain("e.isComposing || e.keyCode === 229");
    });
  });

  describe("[P2-R9-EXAM] eliminateStreak 连通、蓝图扣除、横幅进度与 GIFT/i18n", () => {
    it("ExamApp.derived() 连通设置项 eliminateStreak（不再写死 2）", async () => {
      let threshold = 3;
      let clock = 1_000_000;
      const DAY = 86_400_000;
      const { app } = makeMockApp({ getEliminateStreak: () => threshold, now: () => clock });
      await app.init("dev-streak");
      const q = makeQuestion({ type: "single", stem: "门槛测试", options: ["A", "B"], answer: "A" });

      app.recordAttempt({ qid: q.id, kind: "practice", mode: "quick", verdict: "wrong", myAnswer: "B", sessionId: "s1" });
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s2" });
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s3" });

      // 门槛=3 时连对 2 次仍在册
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("active");
      expect(app.wrongItems()).toHaveLength(1);

      // 动态上调/下调为 1 后 invalidate 立即生效，或保持 3 再连对第 3 次出库
      threshold = 1;
      app.invalidate();
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("eliminated");

      threshold = 3;
      app.invalidate();
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("active");

      // 再连对第 3 次后出库（跨日）
      clock += DAY;
      app.recordAttempt({ qid: q.id, kind: "practice", mode: "wrong", verdict: "correct", myAnswer: "A", sessionId: "s4" });
      expect(app.derived().wrongbook.get(q.id)?.status).toBe("eliminated");
      expect(app.wrongItems()).toHaveLength(0);
    });

    it("PracticeSession.answeredCount 准确统计已答数；GIFT 转义 {} 可往返；Markdown 多行解析逐行引述；i18n 去生硬 FSRS", () => {
      const qs = [
        makeQuestion({ type: "single", stem: "含{大括号}的题干", options: ["选项{1}", "选项2"], answer: "A", analysis: "解析第一行\n解析第二行" }),
        makeQuestion({ type: "single", stem: "题2", options: ["A", "B"], answer: "B" }),
      ];
      const ps = new PracticeSession(qs, "quick");
      ps.next(); // cursor=1 但未作答
      expect(ps.progress.done).toBe(1);
      expect(ps.answeredCount).toBe(0);
      ps.submit("B", 1000);
      expect(ps.answeredCount).toBe(1);

      // GIFT 导出与重导入往返（含转义 {} 与多行解析）
      const gift = exportQuestionsToGift([qs[0]]);
      const reparsed = parseGift(gift);
      expect(reparsed.ok).toHaveLength(1);
      expect(reparsed.ok[0].stem).toBe("含{大括号}的题干");
      expect(reparsed.ok[0].options[0]).toBe("选项{1}");
      expect(reparsed.ok[0].analysis).toContain("解析第一行\n解析第二行");

      // Markdown 导出多行解析逐行带 >
      const md = exportQuestionsToExamDocMarkdown([qs[0]], "测试卷");
      expect(md).toContain("> **【试题解析】**：解析第一行\n> 解析第二行");

      // zh-CN.json 不再裸露生硬 FSRS 术语
      const zhCn = fs.readFileSync(path.join(ROOT, "public/i18n/zh-CN.json"), "utf8");
      expect(zhCn).not.toContain("FSRS");
    });
  });
});
