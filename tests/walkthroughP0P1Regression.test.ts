import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { nextPlanTrace } from "../src/core/planner";
import { iconSvg } from "../src/ui/shared/icons";
import { createBlankManualFormState, createManualDraftSnapshot } from "../src/ui/practice/services/manualStudioService";

const ROOT = path.resolve(__dirname, "..");
const readSrc = (...parts: string[]) => fs.readFileSync(path.join(ROOT, "src", ...parts), "utf8");

describe("小驴考试真核走查 P0/P1 修复全量回归", () => {
  it("1. [P0] SocraticGuidanceModal: 捕获阶段 Esc + lvSurfaceStack 关闭 + 聚焦管理/Tab陷阱 + Enter 仅限输入框", () => {
    const src = readSrc("ui", "practice", "SocraticGuidanceModal.svelte");
    expect(src).toContain("lvSurfaceStack.push");
    expect(src).toContain('window.addEventListener("keydown", onCaptureKeydown, true)');
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain("e.isComposing || e.keyCode === 229");
    expect(src).toContain("queueMicrotask(() => modalEl?.focus())");
    expect(src).toContain("queueMicrotask(() => target?.focus?.())");
    expect(src).toContain("handleDialogTabTrap");
    expect(src).toContain("onkeydown={handleDialogTabTrap}");
    expect(src).toContain("onkeydown={handleInputKeydown}");
    expect(src).not.toMatch(/role="dialog"[\s\S]{0,160}onkeydown=\{handleKeydown\}/);
  });

  it("2. [P1] BankManagerView: 清单/卡片更多菜单改为基于 getBoundingClientRect 的 position:fixed 浮层", () => {
    const src = readSrc("ui", "practice", "BankManagerView.svelte");
    expect(src).toContain("trigger.getBoundingClientRect()");
    expect(src).toContain("position:fixed;left:");
    expect(src).toContain("lv-bm-more-menu--fixed");
    expect(src).toContain("openUp");
  });

  it("3. [P1] BrowseStudioView: 390x844 移动端保留可见的「← 返回题库管理」按钮", () => {
    const src = readSrc("ui", "practice", "BrowseStudioView.svelte");
    expect(src).toContain("lv-mobile-back lv-browse-back-btn");
    expect(src).toContain("onclick={onbackToBanks}");
    expect(src).not.toMatch(/@container lv-exam \(max-width:\s*680px\)[\s\S]*?\.lv-browse-back-btn\s*\{[\s\S]*?display:\s*none/);
  });

  it("4. [P1] planner & PracticeTopBar: 首日 prev===null 与同日刷新不误报昨日计划，跨日按 prev.planned 展示", () => {
    const day1First = nextPlanTrace(null, "2026-11-27", 10, 0);
    expect(day1First.hasYesterdayPlan).toBe(false);
    expect(day1First.yesterdayPlanned).toBe(0);
    expect(day1First.absentStreak).toBe(0);

    const day1Rebuild = nextPlanTrace(day1First, "2026-11-27", 8, 0);
    expect(day1Rebuild.hasYesterdayPlan).toBe(false);
    expect(day1Rebuild.yesterdayPlanned).toBe(0);

    const day2 = nextPlanTrace(day1Rebuild, "2026-11-28", 12, 5);
    expect(day2.hasYesterdayPlan).toBe(true);
    expect(day2.yesterdayPlanned).toBe(8);
    expect(day2.done).toBe(5);
    expect(day2.absentStreak).toBe(0);

    const topBarSrc = readSrc("ui", "practice", "PracticeTopBar.svelte");
    expect(topBarSrc).toContain("planTrace.hasYesterdayPlan");
    expect(topBarSrc).toContain("planTrace.yesterdayPlanned");
  });

  it("5. [P1] icons.ts: loader / wifi-off / package 拥有真实 SVG 路径（不再静默降级为 check）", () => {
    const checkSvg = iconSvg("check");
    const loaderSvg = iconSvg("loader");
    const wifiOffSvg = iconSvg("wifi-off");
    const packageSvg = iconSvg("package");
    expect(loaderSvg).not.toBe(checkSvg);
    expect(wifiOffSvg).not.toBe(checkSvg);
    expect(packageSvg).not.toBe(checkSvg);
    expect(loaderSvg).toContain("<svg");
    expect(wifiOffSvg).toContain("<svg");
    expect(packageSvg).toContain("<svg");
  });

  it("6. [P1] MockTab / 对比度 / Marketplace 去重 / 变式刷新 / 手工草稿 / ReportTab 并发与 Esc", () => {
    const mockSrc = readSrc("ui", "mock", "MockTab.svelte");
    expect(mockSrc).toContain('openPracticeView(plugin, "banks")');

    const tokensSrc = readSrc("scss", "lv-tokens.scss");
    expect(tokensSrc).toContain("--lv-brand-deep: #38bdf8;");
    expect(tokensSrc).toContain("--lv-text-3: #596170;");

    const variantSrc = readSrc("ui", "practice", "VariantDrillModal.svelte");
    expect(variantSrc).toContain("var(--lv-red-deep)");
    expect(variantSrc).toContain("var(--lv-amber-deep)");
    expect(variantSrc).toContain("var(--lv-green-deep)");
    expect(variantSrc).toContain('emitExamEvent("wrongbook-changed"');

    const studioSrc = readSrc("ui", "practice", "MarketplaceStudioView.svelte");
    const modalSrc = readSrc("ui", "practice", "MarketplaceModal.svelte");
    expect(studioSrc).toContain("studioInitialized");
    expect(studioSrc).toContain("catalogRequestSeq");
    expect(modalSrc).toContain("wasOpen");
    expect(modalSrc).toContain("catalogRequestSeq");

    const wbSrc = readSrc("ui", "practice", "WrongbookStudioView.svelte");
    expect(wbSrc).toContain("onvariantPromoted?.(res)");

    const practiceSrc = readSrc("ui", "practice", "PracticeTab.svelte");
    expect(practiceSrc).toContain('chunkName="wrongbook"');
    expect(practiceSrc).toContain("onvariantPromoted: () => { dataRev++; },");
    const wrongbookHostSrc = readSrc("chunks", "WrongbookHost.svelte");
    expect(wrongbookHostSrc).toContain('import WrongbookStudioView from "@/ui/practice/WrongbookStudioView.svelte"');
    expect(practiceSrc).toContain("mExpansion = d.expansion");
    expect(practiceSrc).toContain("mSourceBlockId = d.sourceBlockId");

    const blank = createBlankManualFormState();
    expect(blank.expansion).toBe("");
    expect(blank.sourceBlockId).toBe("");
    const snap = createManualDraftSnapshot({
      stem: "题干",
      expansion: "一题多解思路拓展",
      sourceBlockId: "20261127080000-abcdef1",
    });
    expect(snap.expansion).toBe("一题多解思路拓展");
    expect(snap.sourceBlockId).toBe("20261127080000-abcdef1");

    const reportSrc = readSrc("ui", "report", "ReportTab.svelte");
    expect(reportSrc).toContain("fetchBankQuestionsBounded(bankOptions, 4)");
    expect(reportSrc).toContain('if (reportMoreOpen && e.key === "Escape")');
  });
});
