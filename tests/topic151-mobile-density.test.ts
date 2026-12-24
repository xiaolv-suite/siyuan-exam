// topic#151 移动端空间与密度 v1（考试 · 题库管理）静态契约：
// 1) 覆盖块追加在 BankManagerView 组件样式末尾，仅作用于 @media (max-width:640px)，不写 :root、不含 :has(；
// 2) 页头/工具栏/分类横滚/排序与视图/卡片/操作按钮都按「视觉高度 vs 44px 热区」分离；
//    34px 带边框控件的 ::after 热区使用 top:50% + left/right:-1px + height:44 + translateY(-50%)（border-box 精确 44px），
//    不用 inset:-5px 0 的 border-box 误差写法；
// 3) 既有基础样式契约（max-width:1120、H1 token、清单列宽、容器查询）保留，桌面 1440 不受新块影响。
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

const source = read("src/ui/practice/BankManagerView.svelte");
const styleBlocks = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
const componentStyle = styleBlocks.length ? styleBlocks[styleBlocks.length - 1][1] : "";
const MARKER = "/* ===== topic#151 移动端空间与密度 v1（考试 · 题库管理）===== */";
const markerIdx = componentStyle.indexOf(MARKER);
const block = markerIdx >= 0 ? componentStyle.slice(markerIdx) : "";

describe("topic#151 考试移动端密度 v1（题库管理）", () => {
    it("覆盖块在组件 <style> 末尾，仅 @media (max-width:640px)，不写 :root / 不用 :has(", () => {
        expect(markerIdx).toBeGreaterThan(0);
        const afterMarker = componentStyle.slice(markerIdx);
        expect(afterMarker.trimEnd().endsWith("}")).toBe(true);
        expect(afterMarker).toMatch(/^\/\* ===== topic#151[^\n]*\*\/\s*@media \(max-width: 640px\) \{/);
        expect(block).not.toContain(":has(");
        expect(block).not.toContain(":root");
        // 覆盖块只含 @media(max-width:640px)；不得在媒体查询之外写手机规则
        const beforeFirstBrace = block.slice(0, block.indexOf("{"));
        expect(beforeFirstBrace).toContain("@media (max-width: 640px)");
        // 覆盖块内字号字面量均 ≥12px
        const sizes = [...block.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
        expect(sizes.length).toBeGreaterThan(0);
        expect(sizes.every((v) => v >= 12), `覆盖块字号不得低于 12px：${sizes.filter((v) => v < 12).join(", ")}`).toBe(true);
        expect(source).not.toContain(":has(");
        expect(source).not.toContain(":root");
    });

    it("手机密度 token 挂在 .lv-bm-page 内且不用 :root 全局污染", () => {
        expect(block).toMatch(/\.lv-bm-page \{[\s\S]*?--lv-m-gutter: 12px;[\s\S]*?--lv-m-section: 8px;/);
        expect(block).toMatch(/--lv-m-hit: 44px;/);
        expect(block).toMatch(/--lv-m-control: 44px;/);
        expect(block).toMatch(/--lv-m-chip-visual: 34px;/);
        expect(block).toMatch(/--lv-m-fs-meta: 12px;/);
        expect(block).toMatch(/--lv-m-fs-input: 16px;/);
        expect(block).toMatch(/padding: 4px var\(--lv-m-gutter\) 16px;[\s\S]*?gap: var\(--lv-m-section\);/);
    });

    it("页头收紧 + 副标题单行省略 + CTA 三列等分 + 刷新 44×44（不出最后一颗拉满行）", () => {
        expect(block).toMatch(/\.lv-bm-title-row \{[^}]*flex-wrap: nowrap;[^}]*min-width: 0;/);
        expect(block).toMatch(/\.lv-bm-title \{[\s\S]*?font-size: var\(--lv-m-fs-page\);[\s\S]*?line-height: 24px;/);
        expect(block).toMatch(/\.lv-bm-summary \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;[^}]*font-size: var\(--lv-m-fs-meta\);/);
        expect(block).toMatch(/\.lv-bm-subtitle \{[^}]*white-space: nowrap;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
        expect(block).toMatch(/\.lv-bm-cta-group \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) var\(--lv-m-hit\);/);
        expect(block).toMatch(/\.lv-bm-cta-group \.lv-btn \{[\s\S]*?height: var\(--lv-m-control\);[\s\S]*?min-height: var\(--lv-m-control\);/);
        expect(block).toMatch(/\.lv-bm-cta-group \.lv-bm-refresh-btn \{[^}]*width: var\(--lv-m-hit\);[\s\S]*?min-width: var\(--lv-m-hit\);/);
    });

    it("工具栏：分类单行横滚（视觉 34 / 热区 44，border-box 安全公式），排序 44，视图切换热区 44", () => {
        expect(block).toMatch(/\.lv-bm-toolbar \{[\s\S]*?padding: 4px 8px 6px;[\s\S]*?gap: 2px 8px;/);
        expect(block).toMatch(/\.lv-bm-search-input \{[\s\S]*?height: var\(--lv-m-control\);[\s\S]*?min-height: var\(--lv-m-control\);[\s\S]*?font-size: var\(--lv-m-fs-input\);/);
        expect(block).toMatch(/\.lv-bm-cat-pills \{[\s\S]*?flex-wrap: nowrap;[\s\S]*?gap: 10px;[\s\S]*?height: var\(--lv-m-hit\);[\s\S]*?overflow-x: auto;[\s\S]*?mask-image: linear-gradient\(to right, black calc\(100% - 16px\), transparent\);/);
        expect(block).toMatch(/\.lv-bm-cat-pills::-webkit-scrollbar \{[\s\S]*?display: none;/);
        expect(block).toMatch(/\.lv-bm-cat-pill \{[\s\S]*?height: var\(--lv-m-chip-visual\);[\s\S]*?min-height: var\(--lv-m-chip-visual\);/);
        // 1px border 的 34px 胶囊：::after 以 left/right:-1px 精确铺满 44px 热区（不用 inset:-5px 0）
        expect(block).toMatch(/\.lv-bm-cat-pill::after \{[\s\S]*?top: 50%;[\s\S]*?left: -1px;[\s\S]*?right: -1px;[\s\S]*?height: var\(--lv-m-hit\);[\s\S]*?transform: translateY\(-50%\);/);
        expect(block).not.toContain("inset: -5px 0");
        expect(block).toMatch(/\.lv-bm-toolbar-right \.lv-bm-sort-select \{[\s\S]*?height: var\(--lv-m-control\);[\s\S]*?min-height: var\(--lv-m-control\);/);
        expect(block).toMatch(/\.lv-bm-toolbar-right \.lv-bm-seg-btn \{[\s\S]*?height: 30px;[\s\S]*?min-height: 30px;/);
        expect(block).toMatch(/\.lv-bm-toolbar-right \.lv-bm-seg-btn::after \{[\s\S]*?top: 50%;[\s\S]*?left: -1px;[\s\S]*?right: -1px;[\s\S]*?height: var\(--lv-m-hit\);[\s\S]*?transform: translateY\(-50%\);/);
    });

    it("题库卡收紧 + 统计/底栏/操作按钮视觉 34 热区 44 + 置顶 44×44 + 折叠摘要 44", () => {
        expect(block).toMatch(/\.lv-bm-card \{[^}]*padding: var\(--lv-m-card-pad-sm\);[\s\S]*?gap: var\(--lv-m-inner\);[\s\S]*?border-radius: var\(--lv-m-r-card\);/);
        expect(block).toMatch(/\.lv-bm-metrics \{[^}]*padding: 4px 8px;[\s\S]*?gap: 4px;/);
        expect(block).toMatch(/\.lv-bm-card-foot \{[^}]*flex-wrap: nowrap;[\s\S]*?min-height: 36px;/);
        expect(block).toMatch(/\.lv-bm-card-foot \.lv-bm-foot-actions \.lv-btn \{[\s\S]*?height: var\(--lv-m-chip-visual\);[\s\S]*?min-height: var\(--lv-m-chip-visual\);/);
        expect(block).toMatch(/\.lv-bm-card-foot \.lv-bm-foot-actions \.lv-btn::after \{[\s\S]*?top: 50%;[\s\S]*?left: -1px;[\s\S]*?right: -1px;[\s\S]*?height: var\(--lv-m-hit\);[\s\S]*?transform: translateY\(-50%\);/);
        expect(block).toMatch(/\.lv-bm-card \.lv-bm-pin-btn::after \{[\s\S]*?width: var\(--lv-m-hit\);[\s\S]*?height: var\(--lv-m-hit\);[\s\S]*?transform: translate\(-50%, -50%\);/);
        expect(block).toMatch(/\.lv-bm-sample-summary \{[\s\S]*?min-height: var\(--lv-m-hit\);[\s\S]*?font-size: var\(--lv-m-fs-meta\);/);
        expect(block).toMatch(/\.lv-bm-more-item \{[\s\S]*?min-height: var\(--lv-m-hit\);/);
        // 长说明/标题单行或两行截断，不换成大段多行
        expect(block).toMatch(/\.lv-bm-sample-summary > span:first-child \{[\s\S]*?text-overflow: ellipsis;[\s\S]*?white-space: nowrap;/);
    });

    it("保留既有桌面基础契约与容器查询（不动 max-width:1120 / H1 token / 清单列宽）", () => {
        expect(source).toContain("max-width: 1120px");
        expect(source).toContain("font-size: var(--lv-font-size-h1)");
        expect(source).toContain("overflow-x: auto");
        expect(source).toContain("grid-template-columns: 32px minmax(160px, 1.8fr) 68px 64px 64px 60px 140px");
        expect(source).toContain("@container lv-exam (max-width: 820px)");
        expect(source).toContain("@container lv-exam (max-width: 680px)");
        expect(source).toContain("grid-template-areas:");
        expect(source).toContain("@container lv-exam (max-width: 560px)");
        expect(source).not.toContain("min-width: 580px");
    });
});
