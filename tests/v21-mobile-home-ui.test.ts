import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

describe("v2026.12.21 手机首页 UI（考试）", () => {
    it("底栏安全区 16px 下限且弹窗差值写法避免 iOS 双计", () => {
        const rail = read("src/ui/shared/Rail.svelte");
        expect(rail).toContain("padding: 6px 8px max(16px, env(safe-area-inset-bottom, 0px));");
        const scss = read("src/index.scss");
        expect(scss).toContain("padding-bottom: max(4px, calc(16px - env(safe-area-inset-bottom, 0px))) !important;");
        expect(scss).not.toMatch(/\.lv-exam-mobile-dialog \.lv-mobile-tasknav\s*\{\s*padding-bottom:\s*4px !important;/);
    });

    it("统计卡标题/进度环字号 >= 12px，且不引入 :has(", () => {
        const base = read("src/scss/lv-base.scss");
        const goal = base.slice(base.indexOf(".lv-widget .lv-goal-center {"), base.indexOf(".lv-widget .lv-streak-flame {"));
        expect(goal).toMatch(/font-size:\s*12px;/);
        const title = base.slice(base.indexOf("  .lv-widget-title {"), base.indexOf("  .lv-widget strong.num,"));
        expect(title).toMatch(/font-size:\s*12px;/);
        expect(title).not.toMatch(/font-size:\s*10(?:\.5)?px;/);
        expect(base).not.toContain(":has(");
    });

    it("深色 hero 圆点跟随 currentColor，复测建议带展开指示", () => {
        const entry = read("src/ui/practice/EntryStudioView.svelte");
        expect(entry).toContain(".lv-entry-hero .lv-focus-label::before { background: currentColor; }");
        expect(entry).toContain('.lv-review-suggestions summary::after { content: "▾";');
        expect(entry).toContain('.lv-review-suggestions[open] summary::after { content: "▴"; }');
        expect(entry).not.toContain(":has(");
    });
});
