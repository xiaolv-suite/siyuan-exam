import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as sass from "sass";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

// topic#149 二轮只读 UI 走查修复单（msg#17257）：
// 1) 浅色品牌色作文字仅 4.10:1 → 文字场景改用 --lv-brand-deep（#0369a1，对白 5.93:1），填充/边框保持 --lv-brand；
// 2) 错题本空态次按钮不再复用 session.back（“完成本次练习”），改用 wrongbook.backToPractice；
// 3) 路由切换后主标题的 tabindex="-1" 焦点保留语义但不画整行 focus 蓝框。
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
const round2 = (n: number) => Math.round(n * 100) / 100;

function tokenValue(block: string, name: string): string {
    const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
    if (!match) throw new Error(`缺少 token ${name}`);
    return match[1].trim();
}

const tokensScss = read("src/scss/lv-tokens.scss");
const baseScss = read("src/scss/lv-base.scss");
const wrongbookSource = read("src/ui/practice/WrongbookStudioView.svelte");
const darkStart = tokensScss.indexOf('&[data-lv-theme="dark"]');
const lightBlock = tokensScss.slice(0, darkStart);
const darkBlock = tokensScss.slice(darkStart);

function findBundledHeadlessShell(): string | null {
    const base = path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright");
    if (!base || !fs.existsSync(base)) return null;
    const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse();
    for (const dir of dirs) {
        const exe = path.join(base, dir, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
        if (fs.existsSync(exe)) return exe;
    }
    return null;
}

async function launchHeadlessShell(): Promise<Browser> {
    try {
        return await chromium.launch({ headless: true });
    } catch (error) {
        const fallback = findBundledHeadlessShell();
        if (!fallback) throw error;
        return await chromium.launch({ headless: true, executablePath: fallback });
    }
}

function listSourceFiles(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === "dist") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) listSourceFiles(full, out);
        else if (/\.(scss|svelte)$/.test(entry.name)) out.push(full);
    }
    return out;
}

describe("topic#149 考试审计修复 · 浅色品牌文字对比度", () => {
    it("浅色 --lv-brand-deep 作文字对白底 5.93:1 / 浅灰底 5.63:1 / 品牌浅底 5.24:1，暗色 7.71:1", () => {
        expect(tokenValue(lightBlock, "--lv-brand")).toBe("#2c5580");
        expect(tokenValue(lightBlock, "--lv-brand-deep")).toBe("#0369a1");
        expect(tokenValue(darkBlock, "--lv-brand")).toBe("#7aa7d6");
        expect(tokenValue(darkBlock, "--lv-brand-deep")).toBe("#38bdf8");

        const brandDeep = tokenValue(lightBlock, "--lv-brand-deep");
        // 主蓝收口为 #2c5580，对白底 7.73:1；暗色 #7aa7d6 对深面仍 ≥4.5:1。
        expect(round2(contrast(tokenValue(lightBlock, "--lv-brand"), "#ffffff"))).toBe(7.73);
        expect(contrast(tokenValue(darkBlock, "--lv-brand"), tokenValue(darkBlock, "--lv-surface"))).toBeGreaterThanOrEqual(4.5);
        expect(round2(contrast(brandDeep, "#ffffff"))).toBe(5.93);
        expect(round2(contrast(brandDeep, tokenValue(lightBlock, "--lv-surface-subtle")))).toBe(5.63);
        expect(round2(contrast(brandDeep, "#e6f3f9"))).toBe(5.24);
        expect(round2(contrast(tokenValue(darkBlock, "--lv-brand-deep"), tokenValue(darkBlock, "--lv-surface")))).toBe(7.71);
    });

    it("src 中不再有文字 color 直接消费 --lv-brand（仅保留填充/边框/图形用法）；页头眉标用 --lv-brand-deep", () => {
        const textColorRe = /(?<![-\w])color:\s*var\(--lv-brand(?![-\w])/;
        const offenders: string[] = [];
        for (const file of listSourceFiles(path.join(ROOT, "src"))) {
            const src = fs.readFileSync(file, "utf8");
            src.split("\n").forEach((line, idx) => {
                if (textColorRe.test(line)) {
                    offenders.push(`${path.relative(ROOT, file).replace(/\\/g, "/")}:${idx + 1} ${line.trim().slice(0, 120)}`);
                }
            });
        }
        expect(offenders, offenders.join("\n")).toEqual([]);

        expect(baseScss).toMatch(/\.lv-screen-head\s*\{[\s\S]*?\.lv-eyebrow,[\s\S]*?color:\s*var\(--lv-brand-deep\);/);
        expect(baseScss).toMatch(/\.lv-section-head\s*\{[\s\S]*?\.lv-eyebrow,[\s\S]*?color:\s*var\(--lv-brand-deep\);/);
        // 填色/边框仍用 --lv-brand，不改变品牌填充外观。
        expect(baseScss).toContain(".lv-streak-flame--clock {\n  background: var(--lv-brand-soft);\n  color: var(--lv-brand-deep);");
        expect(read("src/ui/mock/MockTab.svelte")).toContain("background:var(--lv-brand);color:var(--lv-on-brand, #fff)");
        expect(read("src/ui/practice/SessionSheetModal.svelte")).toContain("background: var(--lv-brand);\n    color: var(--lv-on-accent");
    });
});

describe("topic#149 考试审计修复 · 错题本空态返回文案", () => {
    it("新增 wrongbook.backToPractice 三份词典同步且英文不含中文；模板改用新 key、不误伤其它 session.back", () => {
        const zh = JSON.parse(read("public/i18n/zh-CN.json")) as Record<string, string>;
        const zhUnderscore = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
        const en = JSON.parse(read("public/i18n/en.json")) as Record<string, string>;
        expect(zh["wrongbook.backToPractice"]).toBe("返回练习台");
        expect(zhUnderscore["wrongbook.backToPractice"]).toBe("返回练习台");
        expect(en["wrongbook.backToPractice"]).toBe("Back to Practice");
        expect(/[\u4e00-\u9fff]/.test(en["wrongbook.backToPractice"])).toBe(false);
        expect(zh["session.back"]).toBe("完成本次练习");

        expect(wrongbookSource).toContain('t("wrongbook.backToPractice")');
        expect(wrongbookSource).not.toContain('t("session.back")');
        expect(read("src/ui/practice/PracticeDoneCard.svelte")).toContain('t("session.back")');
        expect(read("src/ui/practice/ReciteStudioView.svelte")).toContain('t("session.back")');
    });
});

describe("topic#149 考试审计修复 · H1 路由焦点不画整行框", () => {
    it("lv-base.scss 在同一 :where 容器作用域下为 h1[tabindex=-1] 的 :focus/:focus-visible 清掉 outline 与 box-shadow", () => {
        expect(baseScss).toMatch(
            /:where\([\s\S]*?\.lv-exam-tab,[\s\S]*?\.lv-exam-root,[\s\S]*?\.lv-exam-dialog,[\s\S]*?\.lv-exam-mobile-dialog,[\s\S]*?\.lv-exam-mobile-dialog-host,[\s\S]*?\.lv-exam-dialog-host[\s\S]*?\)\s*h1\[tabindex="-1"\]:focus,\s*:where\([\s\S]*?\)\s*h1\[tabindex="-1"\]:focus-visible\s*\{\s*outline:\s*none;\s*box-shadow:\s*none;\s*\}/,
        );
        // tabindex 焦点移交逻辑仍在（只改视觉，不删可访问性语义）。
        expect(read("src/ui/practice/PracticeTab.svelte")).toMatch(/head\.setAttribute\("tabindex", "-1"\);\s*head\.focus\(\);/);
    });

    it("prefers-contrast: more 的 :focus-visible 3px 焦点环带 !important（编译 CSS 断言）", () => {
        const compiled = sass.compile(path.join(ROOT, "src/scss/lv-base.scss"), { style: "expanded" }).css;
        expect(compiled).toMatch(/@media \(prefers-contrast: more\)[\s\S]*?:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--b3-theme-primary\) !important;/);
        // 正常模式的标题抑制规则不带 !important，因此高对比媒体查询下的 !important 焦点环可胜出。
        expect(compiled).toMatch(/h1\[tabindex="-1"\]:focus-visible\s*\{\s*outline:\s*none;\s*box-shadow:\s*none;\s*\}/);
    });

    it("真实计算：正常模式 H1 聚焦无整行框；prefers-contrast: more 仍有 3px 实线焦点环", { timeout: 60_000 }, async () => {
        const compiled = sass.compile(path.join(ROOT, "src/scss/lv-base.scss"), { style: "expanded" }).css;
        const browser = await launchHeadlessShell();
        try {
            const context = await browser.newContext({ viewport: { width: 800, height: 400 } });
            const page = await context.newPage();
            await page.setContent(
                `<!doctype html><html><head><style>${compiled}</style></head><body style="--b3-theme-primary:#2563eb"><div class="lv-exam-tab"><div class="lv-screen-head"><button id="kb">kb</button><h1 class="lv-h1" tabindex="-1">Wrong book</h1></div></div></body></html>`,
                { waitUntil: "load" },
            );
            // 复刻路由切换：键盘模态下把焦点交给带 tabindex="-1" 的 H1。
            await page.keyboard.press("Tab");
            await page.evaluate(() => (document.querySelector("h1") as HTMLElement).focus());
            const readFocus = () =>
                page.evaluate(() => {
                    const h = document.querySelector("h1") as HTMLElement;
                    const cs = getComputedStyle(h);
                    return {
                        focusVisible: h.matches(":focus-visible"),
                        outlineStyle: cs.outlineStyle,
                        outlineWidth: cs.outlineWidth,
                        outlineOffset: cs.outlineOffset,
                        boxShadow: cs.boxShadow,
                    };
                });

            const normal = await readFocus();
            expect(normal.focusVisible, "路由焦点应命中 :focus-visible").toBe(true);
            expect(normal.outlineStyle, "正常模式不画整行 outline").toBe("none");
            expect(normal.boxShadow, "正常模式不画整行 box-shadow").toBe("none");

            await page.emulateMedia({ contrast: "more" });
            const more = await readFocus();
            expect(more.focusVisible).toBe(true);
            expect(more.outlineStyle, "高对比模式应恢复实线焦点环").toBe("solid");
            expect(more.outlineWidth, "高对比模式焦点环 3px").toBe("3px");
            expect(more.outlineOffset).toBe("2px");
            expect(more.boxShadow, "高对比模式仍不画整行 box-shadow").toBe("none");
            await context.close();
        } finally {
            await browser.close();
        }
    });
});
