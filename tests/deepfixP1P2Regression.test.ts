import { readPracticeSource } from "./helpers/practiceSource";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cleanSiyuanDocMarkdown,
  parseMarkdownTableToQuestions,
  parseQuestionsFromSiyuanDoc,
  splitMarkdownTableRow,
} from "@/core/siyuanDocImporter";
import { questionFromBlock, questionToMarkdown, ialOf, parseIal, makeQuestion, stripInlineKramdownIal } from "@/core/blockTemplate";
import { autoFixQuestion } from "@/core/questionLinter";
import { StorageGateway } from "@/storage/storageGateway";
import { CountingChannel } from "@/ai/counting";
import type { AiChannel } from "@/ai/client";
import { generate } from "@/ai/gen";
import { AiTaskRunner, type AiTaskContext } from "@/ai/task";
import { AI_SECRET_NAME, saveAiSecretToHost, migrateLegacyAiKey, resolveAiKey, clearRuntimeAiSecret } from "@/ai/secrets";
import { decodeCompactAnswerMatrix, segmentExamPaper } from "@/importer/examSegmenter";
import { DataTransferDomainService } from "@/domain/dataTransferService";
import { AppSyncExportService } from "@/domain/appSyncExportService";
import { computeExamLaunchpadBadge } from "@/bootstrap/commandRegistrars";

// W5-B3：日记/写锁链下沉 lv-kit-compass-daily 后，compass 内部经 host.window 查找分包注册表；
// Node 测试环境无 window，补一个最小 window 桥接预注册的 __LV_KIT_CHUNKS__。
if (typeof (globalThis as Record<string, unknown>).window === "undefined") {
  (globalThis as Record<string, unknown>).window = { __LV_KIT_CHUNKS__: (globalThis as Record<string, unknown>).__LV_KIT_CHUNKS__ || {} };
}

const ROOT = resolve(import.meta.dirname, "..");

describe("八轮巡查 P1/P2 深度根治回归套件", () => {
  describe("P1-1: 思源出题直入库 importPreviewBankId 同步与底部错误可见性", () => {
    it("applyDocExtractionResult 与 doSegmentPaperText 均同步赋值 importPreviewBankId = activeBankId", () => {
      const practiceSrc = readPracticeSource();
      const importHostSrc = readFileSync(resolve(ROOT, "src/chunks/StudioImportHost.svelte"), "utf8");
      const segBlock = importHostSrc.slice(
        importHostSrc.indexOf("async function doSegmentPaperText"),
        importHostSrc.indexOf("function cancelPaperOcr"),
      );
      expect(segBlock).toContain("importPreviewBankId = currentProps.activeBankId");

      const applyBlock = practiceSrc.slice(
        practiceSrc.indexOf("function applyDocExtractionResult"),
        practiceSrc.indexOf("async function runDocExtract"),
      );
      expect(applyBlock).toContain("siyuanImportPreviewBankId = activeBankId");
      const hostApplyBlock = importHostSrc.slice(
        importHostSrc.indexOf("function applyDocExtractionResult"),
        importHostSrc.indexOf("async function runDocExtract"),
      );
      expect(hostApplyBlock).toContain("importPreviewBankId = currentProps.activeBankId");

      const importViewSrc =
        readFileSync(resolve(ROOT, "src/ui/practice/ImportStudioView.svelte"), "utf8") +
        "\n" +
        readFileSync(resolve(ROOT, "src/ui/practice/ImportReviewPanel.svelte"), "utf8");
      const commitIdx = importViewSrc.indexOf("onCommitImport(");
      expect(commitIdx).toBeGreaterThan(0);
      expect(importViewSrc.slice(commitIdx, commitIdx + 1200)).toContain("importError");
    });
  });

  describe("P1-2 & P2-table: 行内 Kramdown IAL 清洗、自然题干读回与表格转义/公式保护", () => {
    it("彻底剥离表格单元格 {: style=...} 与行首 {: id=...}，答案绝不畸变为 EFGI/AEFGI", async () => {
      const md = [
        "{: id=\"20261125-doc\" updated=\"20261125\"}",
        "| {: style=\"background-color: var(--b3-font-background1);\"}题干 | 选项A | 选项B | 选项C | 选项D | {: style=\"color: red;\"}答案 | {: style=\"font-size: 14px;\"}考点 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
        "| {: style=\"background-color: var(--b3-card-info-background);\"}1. 计算机基础题目 | {: style=\"color: blue;\"}第一项 | 第二项 | 第三项 | 第四项 | {: style=\"background-color: var(--b3-card-error-background);\"}B | {: style=\"font-weight: bold;\"}组成原理 |",
      ].join("\n");

      const report = await parseQuestionsFromSiyuanDoc(md, { docId: "d1", title: "测试文档" });
      expect(report.ok).toHaveLength(1);
      expect(report.ok[0].type).toBe("single");
      expect(report.ok[0].answer).toBe("B");
      expect(report.ok[0].kp).toBe("组成原理");
      expect(report.ok[0].stem).not.toContain("{:");
      expect(report.ok[0].options[0]).toBe("第一项");
    });

    it("stripInlineKramdownIal 保留代码块与 LaTeX 公式花括号，同时清洗段落与列表行首 IAL", () => {
      const raw = [
        "{: id=\"2026-p1\" updated=\"2026\"}自然题干第一行",
        "* {: id=\"2026-li1\" updated=\"2026\"}A. 选项甲",
        "* {: id=\"2026-li2\" updated=\"2026\"}B. 选项乙",
        "公式保留：$f(x) = \\{: x \\in R\\}$ 和 `{: id=\"code\"}`",
      ].join("\n");
      const cleaned = cleanSiyuanDocMarkdown(raw);
      expect(cleaned).not.toContain("2026-p1");
      expect(cleaned).not.toContain("2026-li1");
      expect(cleaned).toContain("自然题干第一行");
      expect(cleaned).toContain("A. 选项甲");
      expect(cleaned).toContain("$f(x) = \\{: x \\in R\\}$");
      expect(cleaned).toContain("`{: id=\"code\"}`");
    });

    it("questionFromBlock 读取含行首 {: id=... updated=...} 的自然题干 {{{row 100% 不丢题干", () => {
      const q = makeQuestion({
        type: "single",
        stem: "自然题干完整读回校验",
        options: ["甲", "乙"],
        answer: "A",
        analysis: "解析第一行",
      });
      const attrs = parseIal(ialOf(q));
      const siyuanKramdown = questionToMarkdown(q)
        .replace("自然题干完整读回校验\n", "{: id=\"20261125-stem\" updated=\"20261125\"}自然题干完整读回校验\n")
        .replace("- A. 甲\n", "* {: id=\"20261125-a\" updated=\"20261125\"}A. 甲\n")
        .replace("- B. 乙\n", "* {: id=\"20261125-b\" updated=\"20261125\"}B. 乙\n");

      const back = questionFromBlock({ attrs, text: siyuanKramdown });
      expect(back).not.toBeNull();
      expect(back!.stem).toBe("自然题干完整读回校验");
      expect(back!.options).toEqual(["甲", "乙"]);
      expect(back!.answer).toBe("A");
    });

    it("autoFixQuestion 清洗残留 IAL 且不为含非字母词的多选答案伪造 EFGI", () => {
      const q: any = {
        id: "q-lint-1",
        type: "multiple",
        stem: "{: id=\"s1\"}多选题干",
        options: ["甲", "乙", "丙", "丁"],
        answer: "{: style=\"color: var(--b3-font-color1);\"}A、c",
        score: 1,
        origin: "imported",
        hash: "h1",
      };
      const { question } = autoFixQuestion(q);
      expect(question.stem).toBe("多选题干");
      expect(question.answer).toBe("AC");

      const polluted: any = {
        ...q,
        answer: "style=efg invalid",
      };
      const { question: q2 } = autoFixQuestion(polluted);
      expect(q2.answer).not.toBe("EFGI");
    });

    it("Markdown 表格分列保护转义 \\| 与公式内 |", () => {
      const table = [
        "| 题干 | 选项A | 选项B | 答案 | 考点 |",
        "| --- | --- | --- | --- | --- |",
        "| 计算 $|x| + |y|$ 与 A \\| B | $x \\| y$ | 数值 $a|b$ | A | 绝对值 \\| 逻辑 |",
      ].join("\n");
      const cells = splitMarkdownTableRow(table.split("\n")[2]);
      expect(cells).toHaveLength(5);
      expect(cells[0]).toBe("计算 $|x| + |y|$ 与 A | B");
      expect(cells[1]).toBe("$x \\| y$");
      expect(cells[2]).toBe("数值 $a|b$");
      expect(cells[3]).toBe("A");
      expect(cells[4]).toBe("绝对值 | 逻辑");

      const qs = parseMarkdownTableToQuestions(table, { docId: "d-pipe", title: "表格测试" });
      expect(qs).toHaveLength(1);
      expect(qs[0].answer).toBe("A");
      expect(qs[0].kp).toBe("绝对值 | 逻辑");
      expect(stripInlineKramdownIal("{: style=\"a:b\"}文本")).toBe("文本");
    });
  });

  describe("P1-3: 中途保存退出后保留 running 会话感知并递增 dataRev 刷新统计", () => {
    it("PracticeTab exitSession 中途退出保留 running session 并递增 dataRev", () => {
      const practiceSrc = readPracticeSource();
      const exitStart = practiceSrc.indexOf("async function exitSession()");
      const exitEnd = practiceSrc.indexOf("\nasync function", exitStart + 10);
      const exitBlock = practiceSrc.slice(exitStart, exitEnd > exitStart ? exitEnd : undefined);
      expect(exitBlock).toContain("session.phase !== \"running\"");
      expect(exitBlock).toContain("dataRev++");
      expect(exitBlock).toContain("rebuildPlan()");
      expect(exitBlock).toContain("loadQuestions()");
    });
  });

  describe("P1-4: StorageGateway 移除全局 activeKeys 短路，并发同 key 100% 串行不丢更新", () => {
    it("并发同 key 读改写严格 FIFO 排队且显式重入令牌防死锁", async () => {
      const store = new Map<string, any>();
      const gateway = new StorageGateway({
        async load(k) {
          await new Promise((r) => setTimeout(r, 5));
          return store.get(k);
        },
        async save(k, v) {
          await new Promise((r) => setTimeout(r, 8));
          store.set(k, structuredClone(v));
        },
      });

      const increment = () =>
        gateway.queueStorageWrite("ai/usage", async (token) => {
          const cur = (await gateway.load<{ count: number }>("ai/usage")) ?? { count: 0 };
          await new Promise((r) => setTimeout(r, 12));
          await gateway.save("ai/usage", { count: cur.count + 1 }, token);
        });

      await Promise.all([increment(), increment(), increment(), increment()]);
      expect(store.get("ai/usage")).toEqual({ count: 4 });
    });
  });

  describe("P1-5: 专注练习吸底栏瘦身至 AI 助学 ▾ 菜单且留足底部间距", () => {
    it("PracticeSessionView 将次级 AI 按钮收敛至 AI 助学 ▾ 且导学区独立于吸底栏", () => {
      const sessionSrc = readFileSync(resolve(ROOT, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
      expect(sessionSrc).toContain("AI 助学 ▾");
      expect(sessionSrc).toContain("lv-ai-menu-popover");
      expect(sessionSrc).toContain("padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px))");
      const explainIdx = sessionSrc.indexOf("class=\"lv-analysis lv-explain\"");
      const actionsIdx = sessionSrc.indexOf("class=\"lv-row lv-answer-actions\"");
      expect(explainIdx).toBeGreaterThan(0);
      expect(actionsIdx).toBeGreaterThan(explainIdx);
    });
  });

  describe("P1-6: AbortSignal 真取消 + 密钥加密入 setSecrets + 变式防笔记本 ID + 隐私确认", () => {
    it("CountingChannel 与 AiTaskRunner 透传 AbortSignal", async () => {
      let receivedSignal: AbortSignal | undefined;
      const inner: AiChannel = {
        id: "openai",
        async chat(_msgs, signal) {
          receivedSignal = signal;
          return "ok";
        },
      };
      const ctrl = new AbortController();
      const counting = new CountingChannel(inner);
      await counting.chat([{ role: "user", content: "hi" }], ctrl.signal);
      expect(receivedSignal).toBe(ctrl.signal);

      receivedSignal = undefined;
      const runner = new AiTaskRunner(counting);
      const ctx: AiTaskContext = {
        templateId: "practice.hint",
        templateVersion: 1,
        qid: "q1",
        questionRevision: "rev1",
        learnerAnswer: null,
        submitted: false,
        mode: "practice",
        sessionId: "s1",
      };
      await runner.run(ctx, [{ role: "user", content: "hint" }], ctrl.signal);
      expect(receivedSignal).toBe(ctrl.signal);
    });

    it("generate 在 abort 时立即中断在途请求并返回已完成分片", async () => {
      const ctrl = new AbortController();
      const signalObj = { aborted: false, controller: ctrl };
      let calls = 0;
      const channel: AiChannel = {
        id: "openai",
        async chat(_msgs, signal) {
          calls++;
          if (calls === 1) {
            return JSON.stringify([{
              type: "single",
              stem: "分片1已完成题目？",
              options: ["甲", "乙"],
              answer: "A",
              analysis: "分片1已完成的有效解析内容足够三十个字符。",
            }]);
          }
          return await new Promise<string>((_resolve, reject) => {
            signal?.addEventListener("abort", () => reject(new Error("AbortError")), { once: true });
          });
        },
      };
      const run = generate(channel, `${"第一段材料".repeat(1400)}\n\n第二段材料`, {
        types: ["single"],
        count: 2,
        difficulty: "medium",
        quality: "economy",
        signal: signalObj,
      });
      await new Promise((r) => setTimeout(r, 15));
      signalObj.aborted = true;
      ctrl.abort();
      const res = await run;
      expect(calls).toBe(2);
      expect(res.pending).toHaveLength(1);
    });

    it("saveAiSecretToHost 合并保留其他密钥并写入 /api/setting/setSecrets；migrateLegacyAiKey 抹除 settings.json 明文", async () => {
      clearRuntimeAiSecret();
      const calls: Array<{ url: string; data: any }> = [];
      let hostItems: Array<{ name: string; value: string }> = [{ name: "other-plugin-key", value: "keep-me" }];
      const mockPost = async (url: string, data?: any) => {
        calls.push({ url, data });
        if (url === "/api/system/getConf") {
          return {
            code: 0,
            data: {
              conf: {
                secrets: { items: hostItems.map((it) => ({ ...it })) },
              },
            },
          };
        }
        if (url === "/api/setting/setSecrets") {
          hostItems = Array.isArray(data?.items) ? data.items.map((it: any) => ({ ...it })) : [];
          return { code: 0, data: { items: hostItems.map((it) => ({ ...it })) } };
        }
        return { code: 0, data: null };
      };

      await saveAiSecretToHost("sk-real-secret", mockPost);
      const setCall = calls.find((c) => c.url === "/api/setting/setSecrets");
      expect(setCall?.data.items).toEqual([
        { name: "other-plugin-key", value: "keep-me" },
        { name: AI_SECRET_NAME, value: "sk-real-secret" },
      ]);
      expect(resolveAiKey({})).toBe("sk-real-secret");

      clearRuntimeAiSecret();
      let savedSettings: any = null;
      const fakePlugin = {
        data: { settings: { examDate: "2026-12-01", aiKey: "sk-legacy" } },
        saveData: async (_f: string, d: any) => { savedSettings = d; },
      };
      const migrated = await migrateLegacyAiKey(fakePlugin, { examDate: "2026-12-01", aiKey: "sk-legacy" }, mockPost);
      expect(migrated).toBe(true);
      expect(savedSettings).toEqual({ examDate: "2026-12-01" });
      expect("aiKey" in savedSettings).toBe(false);
      clearRuntimeAiSecret();
    });

    it("WrongbookStudioView 禁止把笔记本 ID 当作 parentID 传给 appendQuestions", () => {
      const wbSrc = readFileSync(resolve(ROOT, "src/ui/practice/WrongbookStudioView.svelte"), "utf8");
      const saveBlock = wbSrc.slice(
        wbSrc.indexOf("async function handleSaveVariantToBank"),
        wbSrc.indexOf("const now = Date.now();"),
      );
      expect(saveBlock).toContain("app.writeManualQuestion");
      expect(saveBlock).toContain("bankIdSet.has(targetDocId)");
    });

    it("PracticeTab 离线提示先写 explainQid 再置 explainError；全 9+ 处 AI 调用接入隐私确认", () => {
      const pSrc = readPracticeSource();
      const explainStart = pSrc.indexOf("async function explainCurrent(");
      const offlineIdx = pSrc.indexOf("if (!app.kernelOnline)", explainStart);
      const setQidIdx = pSrc.indexOf("explainQid = q.id;", explainStart);
      expect(setQidIdx).toBeGreaterThan(explainStart);
      expect(setQidIdx).toBeLessThan(offlineIdx);

      for (const fn of [
        "async function runReceiptMisdiagnosis(",
        "async function makeFlashCandidates(",
        "async function explainCurrent(",
        "async function requestHint(",
        "async function sendFollowUp(",
        "async function runMisdiagnosis(",
      ]) {
        const idx = pSrc.indexOf(fn);
        expect(idx).toBeGreaterThan(0);
        // E2 i18n 迁移后函数头部新增 t("e2.practice.*", 中文兜底) 调用约百余字符，放宽源码窗口以保持「函数内接入 requireAiConsent()」原意（不改业务断言）
        expect(pSrc.slice(idx, idx + 1600)).toContain("requireAiConsent()");
      }

      const aiHostSrc = readFileSync(resolve(ROOT, "src/chunks/StudioAiHost.svelte"), "utf8");
      for (const fn of ["async function retryRejected(", "async function regenOneAi("]) {
        const idx = aiHostSrc.indexOf(fn);
        expect(idx).toBeGreaterThan(0);
        expect(aiHostSrc.slice(idx, idx + 1000)).toContain("requireAiConsent()");
      }

      const rSrc = readFileSync(resolve(ROOT, "src/ui/report/ReportTab.svelte"), "utf8");
      for (const fn of ["async function runReportExplain()", "async function runNextAction()"]) {
        const idx = rSrc.indexOf(fn);
        expect(rSrc.slice(idx, idx + 400)).toContain("requireReportAiConsent()");
      }

      const vSrc = readFileSync(resolve(ROOT, "src/ui/practice/VariantDrillModal.svelte"), "utf8");
      expect(vSrc).toContain("ensureAiEndpointConsent");
    });
  });

  describe("P2: A-J 矩阵答案、$& 转义、无参 createDailyNote、badgeProvider、Socratic 错误与 UI 净化", () => {
    it("examSegmenter 支持 A–J 紧凑答案与多选题选项", () => {
      const matrix = decodeCompactAnswerMatrix("1-3: H I J\n4. I  5. J");
      expect(matrix.get(1)).toBe("H");
      expect(matrix.get(2)).toBe("I");
      expect(matrix.get(3)).toBe("J");
      expect(matrix.get(4)).toBe("I");
      expect(matrix.get(5)).toBe("J");

      const exam = `
一、多选题
1. 选出 I 和 J（   ）
A. 1  B. 2  C. 3  D. 4  E. 5  F. 6  G. 7  H. 8  I. 9  J. 10

【参考答案】
1. I、J
`;
      const res = segmentExamPaper(exam);
      expect(res.questions[0].options).toHaveLength(10);
      expect(res.questions[0].answer).toBe("IJ");
    });

    it("dataTransferService 与 appSyncExportService 绝不无参调用 createDailyNote()", async () => {
      const createDailyNote = vi.fn().mockResolvedValue("daily-doc-1");
      const fakeApp: any = {
        kernelOnline: true,
        deps: { now: () => Date.now() },
        saves: { run: async (_k: string, fn: () => Promise<any>) => fn() },
        listBanks: () => [{ id: "bank-1", name: "测试题库" }],
        listQuestions: async () => [],
        attempts: { all: () => [] },
        derived: () => ({ days: new Map(), wrongbook: new Map(), byQuestion: new Map() }),
        ensureDoc: async () => "fallback-doc",
        bridge: {
          listNotebooks: async () => [{ id: "nb-daily", name: "我的笔记", closed: false }],
          getNotebookConf: async () => ({ name: "我的笔记", dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" }),
          getIDsByHPath: async () => [],
          createDailyNote,
          appendBlock: async () => ["blk-1"],
          querySql: async () => [],
        },
      };

      const dt = new DataTransferDomainService(fakeApp);
      await dt.writeDailyReport("bank-1", "测试题库");
      expect(createDailyNote).toHaveBeenCalledWith("nb-daily");

      createDailyNote.mockClear();
      const { invalidateTodayDailyNoteCache } = await import("../src/libs/lv-notice-kit");
      invalidateTodayDailyNoteCache(fakeApp);
      const sync = new AppSyncExportService(fakeApp);
      await sync.appendScoreToDailyNote("score md");
      expect(createDailyNote).toHaveBeenCalledWith("nb-daily");

      // 无可用笔记本时绝不触发无参 createDailyNote()
      createDailyNote.mockClear();
      invalidateTodayDailyNoteCache(fakeApp);
      fakeApp.bridge.listNotebooks = async () => [];
      await expect(sync.appendScoreToDailyNote("score md")).rejects.toThrow();
      expect(createDailyNote).not.toHaveBeenCalled();
    });

    it("computeExamLaunchpadBadge 输出实时错题数与进度，不再写死 今日待测", () => {
      expect(
        computeExamLaunchpadBadge({
          examApp: {
            derived: () => ({
              wrongbook: new Map([["q1", { status: "active" }], ["q2", { status: "active" }]]),
              days: new Map(),
            }),
            listBanks: () => [{ id: "b1", name: "B1" }],
          },
          settingUtils: { get: () => 10 },
        } as any),
      ).toBe("错题 2");
    });

    it("MockTab $& 防替换、Socratic 报错禁存反思、UI 无开发术语残留", () => {
      const mockSrc = readFileSync(resolve(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
      expect(mockSrc).toContain(".replace(\"{name}\", () => sectionName)");

      const socraticSrc = readFileSync(resolve(ROOT, "src/ui/practice/SocraticGuidanceModal.svelte"), "utf8");
      expect(socraticSrc).toContain("{#if error}");
      // 报错禁存反思；第 5 级离线规则草稿（draft=true）同样禁存：非 AI 生成内容不得写成考点反思
      expect(socraticSrc).toContain("onsaveToNote && !error && !draft && text.trim()");

      const practiceSrc = readPracticeSource();
      const saveStart = practiceSrc.indexOf("async function saveExplain()");
      const saveEnd = practiceSrc.indexOf("\nasync function", saveStart + 10);
      const saveExplainBlock = practiceSrc.slice(saveStart, saveEnd > saveStart ? saveEnd : undefined);
      expect(saveExplainBlock).toContain("explainError");

      const siyuanViewSrc = readFileSync(resolve(ROOT, "src/ui/practice/SiyuanStudioView.svelte"), "utf8");
      const importViewSrc = readFileSync(resolve(ROOT, "src/ui/practice/ImportStudioView.svelte"), "utf8");
      expect(siyuanViewSrc).not.toContain("sourceBlockId");
      expect(importViewSrc).not.toContain("sourceBlockId");

      const indexSrc = readFileSync(resolve(ROOT, "src/index.ts"), "utf8");
      expect(indexSrc).not.toContain('this.setting.open(this.name || "siyuan-exam")');

      const sessionSrc = readFileSync(resolve(ROOT, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
      expect(sessionSrc).not.toContain("confidence.guess");
    });

    it("en.json 无 Lv Study 遗留且用户可见文案柔和化 FSRS、去除源码硬编码内测版", () => {
      const enJson = readFileSync(resolve(ROOT, "public/i18n/en.json"), "utf8");
      expect(enJson).not.toContain("Lv Study");
      expect(enJson).not.toContain("FSRS");

      const wrongbookSrc = readFileSync(resolve(ROOT, "src/ui/practice/WrongbookStudioView.svelte"), "utf8");
      expect(wrongbookSrc).not.toContain("FSRS");

      const cmdSrc = readFileSync(resolve(ROOT, "src/bootstrap/commandRegistrars.ts"), "utf8");
      expect(cmdSrc).not.toContain("（内测版）");

      const bankSrc = readFileSync(resolve(ROOT, "src/domain/bankService.ts"), "utf8");
      expect(bankSrc).not.toContain("（内测版）");
    });
  });
});
