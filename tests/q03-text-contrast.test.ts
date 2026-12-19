import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/** WCAG 2.1 相对亮度与对比度公式（sRGB）。 */
function hexToRgb(hex: string): [number, number, number] {
    const value = hex.replace("#", "");
    return [0, 2, 4].map((i) => Number.parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
}

function channelLuminance(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
    const [r, g, b] = hexToRgb(hex);
    return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrast(fg: string, bg: string): number {
    const a = relativeLuminance(fg);
    const b = relativeLuminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const tokensScss = read("src/scss/lv-tokens.scss");
const baseScss = read("src/scss/lv-base.scss");

// 深色块从 `&[data-lv-theme="dark"]` 开始；浅色块在此之前。
const darkStart = tokensScss.indexOf('&[data-lv-theme="dark"]');
const lightBlock = tokensScss.slice(0, darkStart);
const darkBlock = tokensScss.slice(darkStart);

function tokenValue(block: string, name: string): string {
    const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
    if (!match) throw new Error(`缺少 token ${name}`);
    return match[1].trim();
}

describe("Q-03 小驴考试文字对比度（WCAG AA 数值断言）", () => {
    it("浅色 --lv-data-accent 加深为 #0369a1，--lv-data-soft 同步同角色色相", () => {
        expect(tokenValue(lightBlock, "--lv-data-accent")).toBe("#0369a1");
        expect(tokenValue(lightBlock, "--lv-data-soft")).toBe("rgba(3, 105, 161, 0.08)");
        expect(tokenValue(lightBlock, "--lv-surface")).toBe("#ffffff");
        expect(tokenValue(darkBlock, "--lv-data-accent")).toBe("#38bdf8");
        expect(tokenValue(darkBlock, "--lv-surface")).toBe("#1c1f25");
    });

    it("失败选择器 strong.num 消费 --lv-data-accent，不再使用 4.10:1 的浅蓝", () => {
        expect(baseScss).toMatch(/\.lv-widget\s*\{[\s\S]*?strong\.num\s*\{[\s\S]*?color:\s*var\(--lv-data-accent\);/);
        const accent = tokenValue(lightBlock, "--lv-data-accent");
        const surface = tokenValue(lightBlock, "--lv-surface");
        // 旧值 #0284c7 在白底只有 4.10:1，未达 AA；新值精确为 5.93:1。
        expect(round2(contrast(accent, surface))).toBe(5.93);
        expect(round2(contrast("#0284c7", "#ffffff"))).toBe(4.1);
        // 卡片所在的次级浅底 #f1f3f6 上也达到 5.34:1。
        expect(round2(contrast(accent, tokenValue(lightBlock, "--lv-surface-2")))).toBe(5.34);
    });

    it("深色主题保持 #38bdf8 对深底 #1c1f25 为 7.71:1", () => {
        const accent = tokenValue(darkBlock, "--lv-data-accent");
        const surface = tokenValue(darkBlock, "--lv-surface");
        expect(round2(contrast(accent, surface))).toBe(7.71);
    });
});
