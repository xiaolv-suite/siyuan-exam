import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

describe("topic#203（孙堃 msg#23143）：siyuan-exam 44px 触控合理性调优契约", () => {
  it("1. lv-base.scss 解除 button.lv-chip 全局 44px !important 视觉膨胀，保留主按钮/输入/下拉 44px 与胶囊 44px 纵向隐形热区", () => {
    const base = read("src/scss/lv-base.scss");
    // 主控件继续强制 44px
    expect(base).toMatch(/\.lv-btn,\s*\n\s*\.lv-select,\s*\n\s*\.lv-input,\s*\n\s*\.lv-textarea\s*\{\s*\n\s*min-height:\s*44px\s*!important;/);
    // 可点胶囊视觉收紧到 30px，且 ::before 使用 left:0; right:0; height:44px 避免横向压邻居
    expect(base).toMatch(/button\.lv-chip,\s*\n\s*\.lv-chip\[role="button"\],\s*\n\s*\.lv-chip--tap\s*\{[^}]*position:\s*relative;[^}]*min-height:\s*30px;/s);
    expect(base).toMatch(/button\.lv-chip,\s*\n\s*\.lv-chip\[role="button"\],\s*\n\s*\.lv-chip--tap\s*\{[\s\S]*?&::before\s*\{[^}]*left:\s*0;[^}]*right:\s*0;[^}]*height:\s*44px;/s);
    // 禁止再次把 lv-chip 塞回全局 44px !important 规则
    expect(base).not.toMatch(/\.lv-btn,\s*\n\s*button\.lv-chip,[\s\S]{0,120}min-height:\s*44px\s*!important;/);
  });

  it("2. ReportTab.svelte 保留主分区 Tab/更多钮/主按钮 44px，次级趋势与视图胶囊收至 30px + 44px 透明热区", () => {
    const report = read("src/ui/report/ReportTab.svelte");
    expect(report).toMatch(/\.lv-report-tab\s*\{\s*min-height:\s*44px;/);
    expect(report).toMatch(/\.lv-report-more-trigger\s*\{\s*width:\s*44px;\s*min-width:\s*44px;\s*height:\s*44px;/);
    expect(report).toMatch(/\.lv-session-dock \.lv-chip,\s*button\.lv-chip\s*\{\s*position:\s*relative;\s*min-height:\s*30px;/);
    expect(report).toMatch(/\.lv-session-dock \.lv-chip::after,\s*button\.lv-chip::after\s*\{[^}]*height:\s*44px;/);
    expect(report).not.toMatch(/\.lv-session-dock \.lv-chip,\s*button\.lv-chip\s*\{\s*min-height:\s*44px;/);
  });

  it("3. PaperAssembleModal / MockTab / PracticeSessionView / SaveStatus / Settings 均符合次级紧凑+主控件 44px 原则且零 :has(", () => {
    const files = [
      "src/scss/lv-base.scss",
      "src/index.scss",
      "src/ui/practice/PaperAssembleModal.svelte",
      "src/ui/practice/PracticeSessionView.svelte",
      "src/ui/mock/MockTab.svelte",
      "src/ui/report/ReportTab.svelte",
      "src/ui/shared/SaveStatus.svelte",
    ];
    for (const rel of files) {
      expect(read(rel), rel).not.toContain(":has(");
    }
    const assemble = read("src/ui/practice/PaperAssembleModal.svelte");
    expect(assemble).toMatch(/span\.lv-chip\.sm\s*\{[^}]*min-height:\s*26px;/s);
    expect(assemble).toMatch(/\.lv-zoom-readout\s*\{[^}]*min-height:\s*28px;/s);
    expect(assemble).toMatch(/button\.lv-chip\.sm\s*\{[^}]*min-height:\s*28px;/s);
    expect(assemble).toMatch(/\.lv-assemble-actions \.lv-btn\s*\{[^}]*min-height:\s*44px;/s);

    const mock = read("src/ui/mock/MockTab.svelte");
    expect(mock).toMatch(/\.lv-sheet-bar \.lv-btn\s*\{[^}]*min-height:\s*44px;/s);
    expect(mock).toMatch(/\.lv-sheet-bar \.lv-chip\s*\{[^}]*min-height:\s*30px;/s);
    expect(mock).toMatch(/\.lv-sheet-bar \.lv-chip::after\s*\{[^}]*height:\s*44px;/s);
  });
});
