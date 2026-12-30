/**
 * W5-A2：小驴考试真实全应用 harness 的 axe-core 无障碍门禁。
 *
 * 复用 scripts/visual-harness（真实 ExamApp + 离线内核桩 + 同源种子数据 + 真实生产 Tab 组件/样式），
 * 经 Vite 开发服务器加载（无需预先 build:harness），用 Playwright headless shell 真浏览器：
 * - 桌面 1440×900 与移动 390×844 × 浅/深主题；
 * - 遍历练习台 / 模考场 / 报告中心，共 12 个场景；
 * - 注入本地 axe-core/axe.min.js，仅 critical/serious 判红（必须为 0），禁止 skip 兜底。
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createServer, type ViteDevServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { chromium, type Browser } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const HARNESS_ROOT = path.join(ROOT, "scripts/visual-harness");
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve("axe-core/axe.min.js");
const BLOCKING_IMPACTS = new Set(["critical", "serious"]);
const TABS = ["practice", "mock", "report"] as const;
const VIEWPORTS = [
    { name: "desktop", width: 1440, height: 900, isMobile: false },
    { name: "mobile", width: 390, height: 844, isMobile: true },
] as const;
const THEMES = ["light", "dark"] as const;

interface AxeNode {
    target: string;
    html: string;
    failureSummary: string;
}
interface AxeViolation {
    id: string;
    impact: string;
    help: string;
    nodes: AxeNode[];
}
interface ScenarioReport {
    tab: string;
    viewport: string;
    theme: string;
    violations: AxeViolation[];
}

function findBundledHeadlessShell(): string | null {
    const base = path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright");
    if (!base || !fs.existsSync(base)) return null;
    const dirs = fs.readdirSync(base).filter((entry) => entry.startsWith("chromium_headless_shell-")).sort().reverse();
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
        const fallback = process.env.PLAYWRIGHT_EXECUTABLE_PATH || findBundledHeadlessShell();
        if (!fallback) throw error;
        return await chromium.launch({ headless: true, executablePath: fallback });
    }
}

describe("W5-A2 小驴考试真实全应用 axe-core 无障碍门禁", () => {
    let server: ViteDevServer | undefined;
    let browser: Browser | undefined;

    afterAll(async () => {
        const closeWithin = (start: () => Promise<unknown> | undefined, ms = 5000) => {
            let pending: Promise<unknown> | undefined;
            try { pending = start(); } catch { return Promise.resolve(); }
            if (!pending) return Promise.resolve();
            return Promise.race([
                pending.catch(() => undefined),
                new Promise((resolve) => setTimeout(resolve, ms)),
            ]);
        };
        await closeWithin(() => browser?.close());
        await closeWithin(() => server?.close());
    }, 30_000);

    it("静态契约：axe-core 仅作 devDependency、critical/serious=0 门禁不得弱化且禁止 skip", () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
        expect(pkg.devDependencies?.["axe-core"]).toBe("^4.14.1");
        expect(pkg.dependencies?.["axe-core"]).toBeUndefined();
        expect(pkg.scripts?.test).toContain("vitest run");
        const self = fs.readFileSync(path.join(ROOT, "tests/w5-axe-a11y.test.ts"), "utf8");
        expect(self).toMatch(/const BLOCKING_IMPACTS = new Set\(\["critical", "serious"\]\)/);
        expect(self).toMatch(/page\.addScriptTag\(\{ path: AXE_PATH \}\)/);
        expect(self).toMatch(/critical\/serious/);
        expect(self).not.toMatch(/\b(?:it|test|describe)\.skip\b/);
        expect(self).not.toMatch(/process\.env\.[A-Z0-9_]*\s*\?\s*it\s*:\s*it\.skip/);
        expect(fs.existsSync(AXE_PATH)).toBe(true);
    });

    it("桌面 1440×900 与移动 390×844 × 浅/深主题：真实 ExamApp 12 场景 critical/serious=0", { timeout: 180_000 }, async () => {
        server = await createServer({
            root: HARNESS_ROOT,
            configFile: false,
            logLevel: "error",
            server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, fs: { allow: [ROOT] } },
            optimizeDeps: { noDiscovery: true },
            resolve: {
                alias: {
                    "@": path.join(ROOT, "src"),
                    siyuan: path.join(HARNESS_ROOT, "siyuan-stub.ts"),
                },
            },
            plugins: [svelte()],
        });
        await server.listen();
        const address = server.httpServer?.address();
        const port = typeof address === "object" && address ? address.port : 0;
        expect(port).toBeGreaterThan(0);

        browser = await launchHeadlessShell();
        const reports: ScenarioReport[] = [];
        const pageErrors: string[] = [];

        try {
            for (const viewport of VIEWPORTS) {
                const context = await browser.newContext({
                    viewport: { width: viewport.width, height: viewport.height },
                    isMobile: viewport.isMobile,
                    hasTouch: viewport.isMobile,
                    deviceScaleFactor: viewport.isMobile ? 2 : 1,
                });
                const page = await context.newPage();
                page.on("pageerror", (error) => pageErrors.push(`[${viewport.name}] ${String(error)}`));
                await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
                await page.waitForFunction(
                    () => Boolean((window as any).__app && (window as any).__plugin && typeof (window as any).__show === "function"),
                    null,
                    { timeout: 30_000 },
                );
                await page.locator("#app .lv-exam-tab").first().waitFor({ state: "visible", timeout: 20_000 });
                await page.addScriptTag({ path: AXE_PATH });

                for (const theme of THEMES) {
                    for (const tab of TABS) {
                        await page.evaluate(async ({ name, dark }) => {
                            (window as any).__theme(dark);
                            await (window as any).__show(name);
                        }, { name: tab, dark: theme === "dark" });
                        await page.locator("#app .lv-exam-tab").first().waitFor({ state: "visible", timeout: 20_000 });
                        await page.waitForFunction(
                            () => !document.querySelector("#app .lv-tab-loading") && (document.querySelector("#app")?.textContent?.trim().length ?? 0) > 20,
                            null,
                            { timeout: 20_000 },
                        );
                        await page.waitForTimeout(450);
                        const result = await page.evaluate(async () => {
                            const stage = document.querySelector("#app") || document.body;
                            const outcome = await (window as any).axe.run(stage, { resultTypes: ["violations"] });
                            return outcome.violations.map((violation: any) => ({
                                id: violation.id,
                                impact: violation.impact || "unknown",
                                help: violation.help,
                                nodes: violation.nodes.map((node: any) => ({
                                    target: Array.isArray(node.target) ? node.target.join(" ") : String(node.target || ""),
                                    html: String(node.html || "").slice(0, 240),
                                    failureSummary: String(node.failureSummary || "").slice(0, 400),
                                })),
                            }));
                        });
                        reports.push({ tab, viewport: viewport.name, theme, violations: result });
                    }
                }
                await context.close();
            }
        } finally {
            await browser?.close().catch(() => {});
            browser = undefined;
        }

        expect(pageErrors).toEqual([]);
        expect(reports).toHaveLength(TABS.length * VIEWPORTS.length * THEMES.length);

        const blocked: string[] = [];
        for (const report of reports) {
            const blocking = report.violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact));
            const nonBlocking = report.violations.filter((violation) => !BLOCKING_IMPACTS.has(violation.impact));
            const label = `${report.viewport}/${report.theme}/${report.tab}`;
            console.info(`${blocking.length === 0 ? "PASS" : "FAIL"} ${label}: critical/serious=${blocking.length} (non-blocking ${nonBlocking.length})`);
            if (blocking.length > 0) {
                const details = blocking.map((violation) =>
                    `  [axe:${violation.impact}] ${violation.id}: ${violation.help} (${violation.nodes.length} node(s))\n` +
                    violation.nodes.slice(0, 4).map((node) => `    target: ${node.target}\n    html: ${node.html}\n    ${node.failureSummary}`).join("\n"),
                ).join("\n");
                blocked.push(`${label}\n${details}`);
            }
        }
        expect(blocked, `axe 发现 critical/serious 违规（必须为 0）：\n${blocked.join("\n")}`).toEqual([]);
    });
});
