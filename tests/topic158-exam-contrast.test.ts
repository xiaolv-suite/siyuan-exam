import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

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
function round2(n: number): number {
    return Math.round(n * 100) / 100;
}
function mix(fg: string, bg: string, alpha: number): string {
    const F = hexToRgb(fg);
    const B = hexToRgb(bg);
    return "#" + F.map((v, i) => Math.round(v * alpha + B[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}

const tokensScss = read("src/scss/lv-tokens.scss");
const baseScss = read("src/scss/lv-base.scss");
const marketplaceCartTs = read("src/core/marketplaceCart.ts");
const darkStart = tokensScss.indexOf('&[data-lv-theme="dark"]');
const lightBlock = tokensScss.slice(0, darkStart);
const darkBlock = tokensScss.slice(darkStart);
function tokenValue(block: string, name: string): string {
    const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
    if (!match) throw new Error(`缺少 token ${name}`);
    return match[1].trim();
}

const SURFACES: Record<string, string> = {
    surface: "#ffffff",
    canvas: "#f6f7f9",
    surface2: "#f1f3f6",
    surface3: "#e7ebf0",
    subtle: "#f8f9fb",
};

function listSourceFiles(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === "dist") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) listSourceFiles(full, out);
        else if (/\.(scss|svelte|ts)$/.test(entry.name)) out.push(full);
    }
    return out;
}

describe("topic#158 考试 WP2 对比度（light 文本 ≥4.5:1）", () => {
    it("浅色 --lv-scene-exam 加深为 #02679c 且 scene soft 合成底/各浅底均 ≥4.5；暗色不动", () => {
        expect(tokenValue(lightBlock, "--lv-scene-exam")).toBe("#02679c");
        expect(tokenValue(lightBlock, "--lv-scene-exam-soft")).toBe("rgba(2, 132, 199, 0.09)");
        expect(tokenValue(darkBlock, "--lv-scene-exam")).toBe("#38bdf8");
        expect(tokenValue(darkBlock, "--lv-scene-exam-soft")).toBe("rgba(56, 189, 248, 0.14)");

        const scene = tokenValue(lightBlock, "--lv-scene-exam");
        for (const [name, bg] of Object.entries(SURFACES)) {
            expect(contrast(scene, bg), `${name} raw`).toBeGreaterThanOrEqual(4.5);
            const soft = mix("#0284c7", bg, 0.09);
            expect(contrast(scene, soft), `${name}+sceneSoft ${soft}`).toBeGreaterThanOrEqual(4.5);
        }
        // 反证：旧值 #0284c7 在白面 4.10 / scene soft 合成底（白面 3.66、surface-3 3.09）均不达标。
        expect(round2(contrast("#0284c7", "#ffffff"))).toBe(4.1);
        expect(round2(contrast("#0284c7", "#e8f4fa"))).toBe(3.66);
        expect(contrast("#0284c7", "#d2e2ec")).toBeLessThan(4.5);
        expect(baseScss).toMatch(/\.lv-scene-badge\s*\{[\s\S]*?&--exam\s*\{[\s\S]*?color:\s*var\(--lv-scene-exam\);/);
    });

    it("浅色文本统一走 --lv-amber-deep #854d0e：surface-3 5.72、amber-soft 合成底 ≥5.27；scene-general 同步达标", () => {
        expect(tokenValue(lightBlock, "--lv-amber")).toBe("#a15c07");
        expect(tokenValue(lightBlock, "--lv-amber-deep")).toBe("#854d0e");
        expect(tokenValue(darkBlock, "--lv-amber")).toBe("#eab364");
        expect(tokenValue(darkBlock, "--lv-amber-deep")).toBe("#eab364");
        expect(tokenValue(lightBlock, "--lv-scene-general")).toBe("#854d0e");
        expect(tokenValue(darkBlock, "--lv-scene-general")).toBe("#eab364");

        const deep = tokenValue(lightBlock, "--lv-amber-deep");
        for (const [name, bg] of Object.entries(SURFACES)) {
            expect(contrast(deep, bg), `${name} raw`).toBeGreaterThanOrEqual(4.5);
            const amberSoft = mix("#d97706", bg, 0.09);
            expect(contrast(deep, amberSoft), `${name}+amberSoft ${amberSoft}`).toBeGreaterThanOrEqual(4.5);
            const hover = mix(amberSoft, bg, 0.45);
            expect(contrast(deep, hover), `${name}+hover ${hover}`).toBeGreaterThanOrEqual(4.5);
            const tint12 = mix("#a15c07", bg, 0.12);
            expect(contrast(deep, tint12), `${name}+12%tint ${tint12}`).toBeGreaterThanOrEqual(4.5);
        }
        // 反证：旧文本色 #a15c07 在 surface-3 4.33、amber-soft over surface-3 3.99、surface-2 4.67 边界均不稳。
        expect(round2(contrast("#a15c07", "#e7ebf0"))).toBe(4.33);
        expect(round2(contrast("#a15c07", "#e6e1db"))).toBe(3.99);
        expect(round2(contrast("#854d0e", "#e7ebf0"))).toBe(5.72);
        // surface-3 与 scene-general soft 合成底也达标。
        for (const [name, bg] of Object.entries(SURFACES)) {
            const generalSoft = mix("#d97706", bg, 0.09);
            expect(contrast("#854d0e", generalSoft), `scene-general ${name} ${generalSoft}`).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("src 中不再有直接消费 --lv-amber 的 color 文本；仍是背景/边框/图形令牌", () => {
        const offenders: string[] = [];
        for (const file of listSourceFiles(path.join(ROOT, "src"))) {
            const src = fs.readFileSync(file, "utf8");
            src.split("\n").forEach((line, idx) => {
                if (/(?<![-\w])color\s*:[^\n;]*var\(--lv-amber(?![\w-])/.test(line)) {
                    offenders.push(`${path.relative(ROOT, file).replace(/\\/g, "/")}:${idx + 1} ${line.trim().slice(0, 160)}`);
                }
            });
        }
        expect(offenders, offenders.join("\n")).toEqual([]);
        // 非文本用途保留 --lv-amber 原值（进度条/圆点/边框/图标描边不被误伤）。
        expect(baseScss).toContain("background: var(--lv-amber-soft);");
        expect(baseScss).toContain("color: var(--lv-amber-deep) !important;");
    });

    it("题库品质画像的文字色改用 --lv-brand-deep，--lv-brand-secondary 仅保留边框/非文本用途", () => {
        expect(marketplaceCartTs).toContain('single: { label: "单选", color: "var(--lv-brand-deep, #0369a1)" }');
        expect(marketplaceCartTs).toContain('short: { label: "简答", color: "var(--lv-brand-deep, #0369a1)" }');
        expect(marketplaceCartTs).toContain('color: "var(--lv-brand-deep, #0369a1)"');
        expect(marketplaceCartTs).not.toContain('color: "var(--lv-brand, #3b82f6)"');
        expect(marketplaceCartTs).not.toContain('color: "var(--lv-brand-secondary, #8b5cf6)"');
        expect(tokenValue(lightBlock, "--lv-brand")).toBe("#2c5580");
        expect(tokenValue(lightBlock, "--lv-brand-deep")).toBe("#0369a1");
        expect(tokenValue(lightBlock, "--lv-brand-secondary")).toBe("#2c5580");
        // 12px/700 在 surface-2 #f1f3f6 上：旧 brand #0284c7 3.68 不达标；brand-deep #0369a1 5.34 达标。
        expect(round2(contrast("#0284c7", "#f1f3f6"))).toBe(3.68);
        expect(contrast("#0369a1", "#f1f3f6")).toBeGreaterThanOrEqual(4.5);
        // marketplace 边框仍保留 --lv-brand/--lv-brand-secondary（非文本，≥3:1）。
        expect(read("src/ui/practice/MarketplaceStudioView.svelte")).toContain('case "general": return "var(--lv-brand-secondary, var(--lv-brand))";');
        expect(read("src/ui/practice/MarketplaceModal.svelte")).toContain('case "general": return "var(--lv-brand-secondary, var(--lv-brand))";');
    });
});
