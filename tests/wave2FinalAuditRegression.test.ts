/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import * as fs from "node:fs";
import * as path from "node:path";
import * as sass from "sass";
import {
  buildFoldedQuestionNoteMarkdown,
  appendQuestionMirrorToSourceNote,
} from "../src/ui/practice/services/manualStudioService";
import { makeQuestion } from "../src/core/blockTemplate";

const ROOT = path.resolve(__dirname, "..");
const readSrc = (...parts: string[]) => fs.readFileSync(path.join(ROOT, "src", ...parts), "utf8");

describe("二轮盲区与 ui-checker UI 专项整改回归护栏", { timeout: 25000 }, () => {
  it("A2. SocraticGuidanceModal 使用 lvSurfaceStack 与捕获阶段 Esc 监听", () => {
    const src = readSrc("ui", "practice", "SocraticGuidanceModal.svelte");
    expect(src).toContain("lvSurfaceStack.push");
    expect(src).toContain('window.addEventListener("keydown", onCaptureKeydown, true)');
    expect(src).toContain("e.stopImmediatePropagation");
  });

  it("A3. BrowseMaintenanceDrawers 章节树递归渲染 h2/h3+ 子节点", () => {
    const src = readSrc("ui", "practice", "BrowseMaintenanceDrawers.svelte");
    expect(src).toContain("{#snippet renderSectionHeading(h: any)}");
    expect(src).toContain("{#if h.children?.length}");
    expect(src).toContain("{@render renderSectionHeading(child)}");
  });

  it("A4. ImportStudioView 提交前不原地覆写 importReport.ok，且试导 5 题尊重勾选集合", () => {
    const viewSrc = readSrc("ui", "practice", "ImportStudioView.svelte") + "\n" + readSrc("ui", "practice", "ImportReviewPanel.svelte");
    const commitBtnStart = viewSrc.indexOf("onCommitImport(selectedImportQuestions)");
    expect(commitBtnStart).toBeGreaterThan(0);
    const commitArea = viewSrc.slice(Math.max(0, commitBtnStart - 200), commitBtnStart + 600);
    expect(commitArea).not.toMatch(/importReport\.ok\s*=/);
    expect(viewSrc).toContain("onCommitImport(selectedImportQuestions)");
    expect(viewSrc).toContain("onTrialImport5(selectedImportQuestions)");

    const practiceSrc = readPracticeSource();
    expect(practiceSrc).toMatch(/async function commitImport\(selectedQuestions\?:[\s\S]{0,400}const sourceOk = Array\.isArray\(selectedQuestions\)/);
    expect(practiceSrc).toMatch(/async function trialImport5\(selectedQuestions\?:[\s\S]{0,400}const sourceOk = Array\.isArray\(selectedQuestions\)/);
  });

  it("A5. ManualStudioView syncAppendToNote 真实接通：解析原笔记 root_id 并追加无 custom-exam-id 折叠卡片", async () => {
    const q = makeQuestion({
      type: "single",
      stem: "TCP 与 UDP 的主要区别是什么？",
      options: ["可靠连接", "无连接", "不可靠", "广播"],
      answer: "A",
      analysis: "TCP 面向连接并提供可靠字节流。",
      kp: "计算机网络/传输层",
    });

    const md = buildFoldedQuestionNoteMarkdown(q);
    expect(md).toContain('fold="1"');
    expect(md).toContain(`custom-exam-mirror="${q.id}"`);
    expect(md).not.toContain("custom-exam-id");
    expect(md).toContain("TCP 与 UDP 的主要区别是什么？");
    expect(md).toContain("参考答案**：A");

    const sql = vi.fn().mockResolvedValue([{ root_id: "doc-root-123" }]);
    const appendBlock = vi.fn().mockResolvedValue(["new-mirror-block"]);
    const fakeApp = { bridge: { sql, appendBlock } } as any;

    const targetDocId = await appendQuestionMirrorToSourceNote(fakeApp, "para-block-999", q);
    expect(targetDocId).toBe("doc-root-123");
    expect(sql).toHaveBeenCalledTimes(1);
    expect(appendBlock).toHaveBeenCalledWith("doc-root-123", md);

    const practiceSrc = readPracticeSource();
    expect(practiceSrc).toContain("appendQuestionMirrorToSourceNote");
    const manualSrc = readSrc("ui", "practice", "ManualStudioView.svelte");
    expect(manualSrc).toContain('onsaveManual("published", { syncAppendToNote })');
  });

  it("A6. MockTab apply-blueprint 前清理运行中计时器与会话", () => {
    const mockSrc = readSrc("ui", "mock", "MockTab.svelte");
    const idx = mockSrc.indexOf('onExamEvent<{ blueprint: Blueprint; bankId?: string }>("apply-blueprint"');
    expect(idx).toBeGreaterThan(0);
    const handlerSlice = mockSrc.slice(idx, idx + 400);
    expect(handlerSlice).toContain("clearRunningExamState()");

    const helperIdx = mockSrc.indexOf("function clearRunningExamState()");
    expect(helperIdx).toBeGreaterThan(0);
    const helperSlice = mockSrc.slice(helperIdx, helperIdx + 400);
    expect(helperSlice).toContain("clearInterval(timer)");
    expect(helperSlice).toContain("disarmExamHistory()");
    expect(helperSlice).toContain("session = null");
  });

  it("B1 & B2. MockTab 蓝图对齐、StudioSubNav 移动端横向滚动、不误杀警告卡、.lvx-error 样式与 CSS 红线", () => {
    const mockSrc = readSrc("ui", "mock", "MockTab.svelte");
    expect(mockSrc).toContain("minmax(128px, 1.25fr) 68px 68px 104px minmax(186px, 1.55fr) 118px 36px");
    expect(mockSrc).toContain("width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box;");

    const baseScss = readSrc("scss", "lv-base.scss");
    expect(baseScss).not.toContain(".lv-studio-nav + .lv-card");
    const mobileStudioBlock = baseScss.slice(baseScss.indexOf("@media (max-width: 680px)"), baseScss.indexOf(".task-number"));
    expect(mobileStudioBlock).not.toContain("repeat(4, minmax(0, 1fr))");
    expect(baseScss).toContain(".lv-studio-nav ~ .lv-studio-intro-card");
    expect(baseScss).toContain(".lvx-error");
    expect(baseScss).toContain(".lv-more.lv-report-mobile-more");

    const compiled = sass.compile(path.join(ROOT, "src/index.scss"), { style: "compressed" }).css;
    expect(compiled).not.toContain(":has(");
    const blurMatches = [...compiled.matchAll(/blur\((\d+(?:\.\d+)?)px\)/g)];
    for (const m of blurMatches) {
      expect(Number(m[1])).toBeLessThan(15);
    }
  });

  it("B3. 手工录题 / 报告中心 / 题库中心 / AI / 导入 / Hero / 设置主题 / 暗色配图保护", () => {
    const manualSrc = readSrc("ui", "practice", "ManualStudioView.svelte");
    expect(manualSrc).toContain('<div class="lv-screen-head">');
    expect(manualSrc).not.toContain("font-size:18px;margin:0");
    expect(manualSrc).not.toContain("快速填充题型模板");
    expect(manualSrc).toContain("flex-wrap: nowrap");

    const reportSrc = readSrc("ui", "report", "ReportTab.svelte");
    expect(reportSrc).toContain("lv-report-topbar");
    expect(reportSrc).toContain("flex-wrap: nowrap !important");

    const bankSrc = readSrc("ui", "practice", "BankManagerView.svelte");
    expect(bankSrc).toContain("max-width: 1120px");
    expect(bankSrc).toContain("font-size: var(--lv-font-size-h1)");
    expect(bankSrc).toContain("overflow-x: auto");
    expect(bankSrc).toContain("grid-template-columns: 32px minmax(160px, 1.8fr) 68px 64px 64px 60px 140px");
    expect(bankSrc).toContain("@container lv-exam (max-width: 680px)");
    expect(bankSrc).toContain("grid-template-areas:");

    const aiSrc = readSrc("ui", "practice", "AiStudioView.svelte");
    expect(aiSrc).toContain('<section class="lv-card lv-pad-card lv-ai-review">');
    expect(aiSrc).toContain("lv-studio-intro-card");

    const importSrc = readSrc("ui", "practice", "ImportStudioView.svelte");
    expect(importSrc).not.toContain("lv-import-subtabs");

    const entrySrc = readSrc("ui", "practice", "EntryStudioView.svelte");
    expect(entrySrc).toContain("letter-spacing: normal");

    const settingUtilsSrc = readSrc("libs", "setting-utils.ts");
    expect(settingUtilsSrc).toContain("watchSiYuanTheme(dialogEl)");
    expect(settingUtilsSrc).toContain("disposeThemeWatch");

    const baseScss = readSrc("scss", "lv-base.scss");
    expect(baseScss).toContain("img.lv-diagram-img");
    expect(baseScss).toContain('img[data-lv-invert="true"]');
  });
});
