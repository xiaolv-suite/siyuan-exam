import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("12.40 P1/P2 考试 UI 契约", () => {
  it("报告中心热力图：周列布局 + 月份/星期轴 + 图例 + roving tabindex + 数据表", () => {
    const src = read("src/ui/report/ReportTab.svelte");
    expect(src).toContain('data-testid="report-heatmap"');
    expect(src).toContain("lv-heat-months");
    expect(src).toContain("lv-heat-weekday");
    expect(src).toContain("lv-heat-legend");
    expect(src).toContain("heatRovingIndex");
    expect(src).toContain('tabindex={idx === heatRovingIndex ? 0 : -1}');
    expect(src).toContain("onHeatKeydown");
    expect(src).toContain("report.heatMonths");
    expect(src).toContain("report.heatWeekdays");
    expect(src).toContain("report.heatCellAria");
    expect(src).toContain('data-testid="report-heatmap-table"');
    expect(src).toContain('data-testid="report-heatmap-detail"');
    // 旧 53 列行优先固定网格已替换为按周列流式网格
    expect(src).not.toContain(".lv-heat { display: grid; grid-template-columns: repeat(53, 1fr); gap: 2.5px; }");
    // 热力格不再用不可聚焦的 <i title> 作为唯一入口
    expect(src).toContain('class={`lv-heat-cell ${heatColor(c.count)}`}');
  });

  it("题库管理移动端清单 ≤680 改两行卡片布局，不再 min-width:580 强制横滑", () => {
    const src = read("src/ui/practice/BankManagerView.svelte");
    expect(src).toContain("@container lv-exam (max-width: 680px)");
    expect(src).toContain("lv-bm-list-meta");
    expect(src).toContain("grid-template-areas:");
    expect(src).toContain('"pin name actions"');
    expect(src).toContain('"meta meta meta"');
    expect(src).toContain("lv-bm-mk");
    expect(src).not.toContain("min-width: 580px");
    expect(src).not.toContain('workspace="580px"');
    expect(src).toContain('t("bankManager.searchPlaceholder"');
    expect(src).toContain('t("bankManager.emptyTitle"');
    expect(src).toContain('t("bankManager.viewList"');
  });

  it("ShortcutsHelpModal：使用 createFocusTrap + 背景不可聚焦", () => {
    const src = read("src/ui/practice/ShortcutsHelpModal.svelte");
    expect(src).toContain("createFocusTrap");
    expect(src).toContain("focusTrap.activate()");
    expect(src).toContain('tabindex="-1" aria-hidden="true" onclick={onclose}');
  });

  it("题行查看箭头在 focus-within/focus-visible 与无 hover 设备常显", () => {
    const scss = read("src/scss/lv-base.scss");
    expect(scss).toMatch(/\.lv-qrow:focus-within \.lv-qrow-peek-arrow/);
    expect(scss).toMatch(/\.lv-qrow-head:focus-visible \.lv-qrow-peek-arrow/);
    expect(scss).toMatch(/@media \(hover: none\), \(pointer: coarse\) \{[\s\S]*?\.lv-qrow-peek-arrow \{[\s\S]*?opacity: 1;/);
    expect(scss).toMatch(/\.lv-qrow-head:focus-visible \{[\s\S]*?outline: 2px solid var\(--lv-accent\)/);
  });

  it("次要 i18n 收尾与移动输入 16px：ReportTab/MaterialsView/BankManagerView/占位符/表单字号", () => {
    const report = read("src/ui/report/ReportTab.svelte");
    expect(report).toContain('t("report.trendPeriod", "时序周期")');
    expect(report).toContain('t("report.mockRoundIndex", "第{n}次"');
    const materials = read("src/ui/practice/MaterialsView.svelte");
    expect(materials).toContain('t(\n    "materials.introHtml"');
    expect(materials).toContain("{@html materialsIntroHtml}");
    const marketplaceModal = read("src/ui/practice/MarketplaceModal.svelte");
    const marketplaceStudio = read("src/ui/practice/MarketplaceStudioView.svelte");
    expect(marketplaceModal).not.toContain("🔍 搜索题库、卡包或考点关键词（如：TCP、导数、词汇）");
    expect(marketplaceStudio).not.toContain("🔍 搜索题库、卡包或考点关键词（如：TCP、导数、四六级、民法典）");
    const assemble = read("src/ui/practice/PaperAssembleModal.svelte");
    expect(assemble).not.toContain('id="assemble-sub-title" class="lv-input" style="width:100%;font-size:12px"');
    expect(assemble).not.toContain('style="flex:1;font-size:12px" bind:value={watermarkText}');
    const importReview = read("src/ui/practice/ImportReviewPanel.svelte");
    expect(importReview).not.toContain('style="max-width:110px;font-size:12px;padding:2px 8px"');
  });
});
