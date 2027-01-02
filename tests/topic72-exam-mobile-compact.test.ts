import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
const marker = source.indexOf("topic#72：手机端作答页紧凑化");
const compact = source.slice(marker, source.indexOf("</style>", marker));

describe("小驴考试 · 手机端作答页紧凑化（topic#72）", () => {
  it("紧凑规则只放在 ≤640px 媒体查询内，桌面不受影响", () => {
    expect(marker).toBeGreaterThan(-1);
    expect(compact).toContain("@media (max-width: 640px)");
    const desktopStem = source.slice(source.indexOf(".lv-stem {"), source.indexOf(".lv-opt,", source.indexOf(".lv-stem {")));
    expect(desktopStem).toContain("font-size: 19px");
    expect(desktopStem).toContain("line-height: 1.75");
  });

  it("题干 16.5px/1.5、上下留白收紧", () => {
    expect(compact).toMatch(/\.lv-stem\s*\{[^}]*font-size:\s*16\.5px\s*!important;[^}]*line-height:\s*1\.5\s*!important;[^}]*margin-bottom:\s*10px\s*!important;/s);
    expect(compact).toMatch(/\.lv-question\s*\{[^}]*padding:\s*12px 14px\s*!important;/s);
  });

  it("选项 ≥48px（T-P0-05 升级防误触）、8px 间距、A/B/C/D 与圆点缩小", () => {
    expect(compact).toMatch(/\.lv-opt\s*\{[^}]*min-height:\s*48px\s*!important;[^}]*padding:\s*10px 12px\s*!important;[^}]*margin-bottom:\s*8px\s*!important;[^}]*gap:\s*10px\s*!important;/s);
    expect(compact).toMatch(/\.lv-opt \.key\s*\{[^}]*width:\s*26px\s*!important;[^}]*height:\s*26px\s*!important;/s);
    expect(compact).toMatch(/\.lv-opt-check\s*\{[^}]*width:\s*16px\s*!important;[^}]*height:\s*16px\s*!important;/s);
  });

  it("提示胶囊紧凑，底部操作为两行且触控 ≥44px", () => {
    expect(compact).toMatch(/\.lv-stage-hint-box\s*\{[^}]*padding:\s*4px 8px\s*!important;/s);
    expect(compact).toMatch(/\.lv-answer-actions \.lv-ai-menu-wrap\s*\{[^}]*flex:\s*1 1 100%\s*!important;/s);
    expect(compact).toMatch(/\.lv-answer-actions > \.lv-btn\.lv-btn--primary\s*\{[^}]*min-height:\s*44px\s*!important;[^}]*height:\s*44px\s*!important;/s);
    expect(compact).toMatch(/\.lv-answer-actions > \.lv-btn,[^{]*\{[^}]*min-height:\s*44px\s*!important;/s);
  });
});
