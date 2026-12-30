import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(__dirname, "..");
const componentPath = path.join(ROOT, "src/ui/shared/SaveStatus.svelte");
const componentSource = fs.readFileSync(componentPath, "utf8").replace(/\r\n/g, "\n");

const styleMatch = /<style>([\s\S]*?)<\/style>/.exec(componentSource);
if (!styleMatch) throw new Error("SaveStatus.svelte 缺少 <style> 块");
const componentCss = styleMatch[1];

/** 取出 @media (pointer: coarse) { ... } 内部文本（按花括号配平）。 */
function coarseBlock(css: string): string | null {
    const start = css.search(/@media\s*\(\s*pointer\s*:\s*coarse\s*\)\s*\{/);
    if (start < 0) return null;
    const open = css.indexOf("{", start);
    let depth = 1;
    let i = open + 1;
    while (i < css.length && depth > 0) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
        i++;
    }
    return css.slice(open + 1, i - 1);
}

/** 去掉粗指针媒体块后的其余样式（桌面/基础规则）。 */
function nonCoarseCss(css: string): string {
    const start = css.search(/@media\s*\(\s*pointer\s*:\s*coarse\s*\)\s*\{/);
    if (start < 0) return css;
    const open = css.indexOf("{", start);
    let depth = 1;
    let i = open + 1;
    while (i < css.length && depth > 0) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
        i++;
    }
    return css.slice(0, start) + css.slice(i);
}

/** 统一用 Playwright headless shell（不传 channel / 系统 Chrome 路径）：
 *  默认 chromium.launch({headless:true})；仅当本机 playwright-core 对应浏览器未安装时，
 *  回退到已安装的 chromium_headless_shell-* 自带内核。 */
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

async function launchHeadlessShell() {
    try {
        return await chromium.launch({ headless: true });
    } catch (error) {
        const fallback = findBundledHeadlessShell();
        if (!fallback) throw error;
        return await chromium.launch({ headless: true, executablePath: fallback });
    }
}

describe("考试保存状态条 · 粗指针紧凑视觉 + 44px 隐形触控热区（孙堃 msg#23143）", () => {
    it("源码存在 @media (pointer: coarse) 将 .lv-save-status 保持 28px 紧凑视觉并借 ::after 保留 44px 触控热区", () => {
        const coarse = coarseBlock(componentCss);
        expect(coarse, "缺少 @media (pointer: coarse) 块").toBeTruthy();
        expect(coarse!).toMatch(/\.lv-save-status\s*\{[^}]*min-height:\s*28px;/s);
        expect(coarse!).toMatch(/\.lv-save-status\s*\{[^}]*display:\s*(?:inline-flex|flex);/s);
        expect(coarse!).toMatch(/\.lv-save-status\s*\{[^}]*align-items:\s*center;/s);
        expect(coarse!).toMatch(/\.lv-save-status\s*\{[^}]*justify-content:\s*center;/s);
        expect(coarse!).toMatch(/\.lv-save-status::after\s*\{[^}]*height:\s*44px;[^}]*\}/s);
    });

    it("桌面/基础样式未加 44px 高度，保持紧凑状态条", () => {
        const desktop = nonCoarseCss(componentCss);
        const statusRules = [...desktop.matchAll(/\.lv-save-status[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
        expect(statusRules.length).toBeGreaterThan(0);
        for (const body of statusRules) {
            expect(body).not.toMatch(/(?:min-height|height)\s*:\s*44px/);
            expect(body).not.toMatch(/(?:^|;)\s*min-height\s*:/);
        }
        expect(desktop).toMatch(/\.lv-save-status\s*\{[^}]*padding:\s*4px 12px;/s);
    });
});

const browserTest = it;

describe("考试保存状态条 · Chrome 真实计算高度（孙堃 msg#23143）", () => {
    browserTest("390×844 粗指针视觉紧凑（28px）且 ::after 隐形热区高度 = 44px；桌面 rect.height=26 不变", { timeout: 60_000 }, async () => {
        const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{
  --lv-radius-pill:999px;--lv-font-size-sm:12px;--lv-font-weight-medium:600;
  --lv-border:#e2e8f0;--lv-border-subtle:#e2e8f0;--lv-surface:#ffffff;--lv-text-2:#4b5563;
  --lv-sh-1:0 1px 2px rgba(0,0,0,.05);--lv-inset-subtle:inset 0 1px 0 transparent;
  --lv-dur-micro:130ms;--lv-ease-out:ease;--lv-accent:#0369a1;--lv-accent-soft:rgba(3,105,161,.08);
  --lv-red:#b91c1c;--lv-red-soft:rgba(185,28,28,.08);--lv-amber:#a15c07;--lv-amber-soft:rgba(217,119,6,.09);
}
body{margin:0;font-family:sans-serif}
button{line-height:16px}
${componentCss}
</style></head>
<body>
<button class="lv-save-status lv-save-pending"><span>💾</span> 保存中 1</button>
</body></html>`;
        const browser = await launchHeadlessShell();
        try {
            // 移动/粗指针：390×844 Android UA + touch
            const mobileCtx = await browser.newContext({
                viewport: { width: 390, height: 844 },
                isMobile: true,
                hasTouch: true,
                deviceScaleFactor: 3,
                userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
            });
            const mobilePage = await mobileCtx.newPage();
            await mobilePage.setContent(html, { waitUntil: "load" });
            const mobile = await mobilePage.evaluate(() => {
                const el = document.querySelector(".lv-save-status") as HTMLElement;
                const cs = getComputedStyle(el);
                const afterCs = getComputedStyle(el, "::after");
                return {
                    coarse: matchMedia("(pointer: coarse)").matches,
                    height: el.getBoundingClientRect().height,
                    minHeight: cs.minHeight,
                    alignItems: cs.alignItems,
                    justifyContent: cs.justifyContent,
                    afterContent: afterCs.content,
                    afterHeight: parseFloat(afterCs.height),
                };
            });
            expect(mobile.coarse).toBe(true);
            expect(Math.round(mobile.height)).toBeGreaterThanOrEqual(26);
            expect(Math.round(mobile.height)).toBeLessThanOrEqual(32);
            expect(mobile.minHeight).toBe("28px");
            expect(mobile.alignItems).toBe("center");
            expect(mobile.justifyContent).toBe("center");
            expect(mobile.afterContent).not.toBe("none");
            expect(Math.round(mobile.afterHeight)).toBe(44);
            await mobileCtx.close();

            // 桌面：1440×900 细指针，状态条仍保持 26px 紧凑高度
            const desktopCtx = await browser.newContext({
                viewport: { width: 1440, height: 900 },
                isMobile: false,
                hasTouch: false,
                deviceScaleFactor: 1,
            });
            const desktopPage = await desktopCtx.newPage();
            await desktopPage.setContent(html, { waitUntil: "load" });
            const desktop = await desktopPage.evaluate(() => {
                const el = document.querySelector(".lv-save-status") as HTMLElement;
                const cs = getComputedStyle(el);
                return {
                    coarse: matchMedia("(pointer: coarse)").matches,
                    height: el.getBoundingClientRect().height,
                    minHeight: cs.minHeight,
                };
            });
            expect(desktop.coarse).toBe(false);
            expect(desktop.minHeight).toBe("0px");
            expect(Math.round(desktop.height)).toBe(26);
            await desktopCtx.close();
        } finally {
            await browser.close();
        }
    });
});
