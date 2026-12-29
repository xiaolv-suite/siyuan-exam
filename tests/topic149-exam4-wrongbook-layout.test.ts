// topic#149 考试-4（P2）：错题本页右侧 288px 列下方大块空白 + 滚动后统计条被顶栏裁住。
// 现状核对：右侧死白已由 77f8dfb（progress/side 首行 + queue 整行拉伸）修复；本单补齐
// 顶栏/统计条的滚动安全：
//   - lv-base.scss `.lv-main { scroll-padding-top: 56px }`（锚点/程序滚动不贴上沿，统计条不被裁半截）；
//   - PracticeTab.svelte switchView 切视图后显式 scrollMainToTop()（不继承上一视图 scrollTop）；
//   - 真实计算回归：1440/1280 两列无 >100px 右侧死白、queue 整行拉伸；900/390 单列顺序正常无溢出；
//     顶栏为静态 flex 兄弟不覆盖 .lv-main，scrollIntoView 后统计条落在主视口 56px 安全线内。
import { describe, expect, it } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const baseScss = read("src/scss/lv-base.scss");
const practiceSource = readPracticeSource();
const wrongbookSource = read("src/ui/practice/WrongbookStudioView.svelte");

function styleOf(source: string): string {
  const matches = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
  if (!matches.length) throw new Error("缺少 <style> 块");
  return matches[matches.length - 1][1];
}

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

describe("考试-4 · 静态契约", () => {
  it("主滚动容器声明 scroll-padding-top:56px 且保持独立 overflow-y:auto", () => {
    const mainRule = /\.lv-main\s*\{([^}]*)\}/.exec(baseScss)?.[1] ?? "";
    expect(mainRule).toMatch(/overflow-y:\s*auto;/);
    expect(mainRule).toMatch(/scroll-padding-top:\s*56px;/);
    expect(mainRule).toMatch(/display:\s*flex;/);
    expect(mainRule).toMatch(/flex-direction:\s*column;/);
  });

  it("switchView 切换视图后显式回到主滚动顶部", () => {
    const body = /function switchView\(next: View\)\s*\{([\s\S]*?)\n {4}\}/.exec(practiceSource)?.[1] ?? "";
    expect(body.length).toBeGreaterThan(100);
    const viewIdx = body.indexOf("view = next;");
    const resetIdx = body.indexOf("scrollMainToTop()");
    expect(viewIdx).toBeGreaterThan(-1);
    expect(resetIdx).toBeGreaterThan(viewIdx);
    expect(body).toMatch(/tick\(\)\.then\(\(\) => scrollMainToTop\(\)\)/);
  });

  it("错题本三段网格：列表 queue 整行拉伸，桌面首行 progress+side，≤960 单列顺序 progress→queue→side", () => {
    expect(wrongbookSource).toContain('class="stack lv-wb-progress"');
    expect(wrongbookSource).toContain('class="stack lv-wb-queue"');
    expect(wrongbookSource).toContain('class="stack lv-wb-side"');
    const style = styleOf(wrongbookSource);
    expect(style).toMatch(/\.lv-wb-progress\s*\{\s*grid-column:\s*1;\s*grid-row:\s*1;\s*\}/);
    expect(style).toMatch(/\.lv-wb-side\s*\{\s*grid-column:\s*2;\s*grid-row:\s*1;\s*\}/);
    expect(style).toMatch(/\.lv-wb-queue\s*\{\s*grid-column:\s*1 \/ -1;\s*grid-row:\s*2;\s*\}/);
    expect(style).toMatch(/@container lv-exam \(max-width: 960px\)[\s\S]*?\.lv-wb-progress\s*\{\s*order:\s*1;\s*\}[\s\S]*?\.lv-wb-queue\s*\{\s*order:\s*2;\s*\}[\s\S]*?\.lv-wb-side\s*\{\s*order:\s*3;\s*\}/);
  });
});

function wrongbookFixture(componentCss: string, width: number): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    html,body{margin:0;height:100%}*,*::before,*::after{box-sizing:border-box}
    .lv-exam-tab{container-name:lv-exam;container-type:inline-size;width:${width}px;height:900px;overflow:auto}
    .lv-pad{width:100%;max-width:1120px;margin:0 auto;padding:16px 22px 48px}
    .lv-shell-grid{display:grid;grid-template-columns:minmax(0,1fr) 288px;gap:20px;align-items:start}
    @container lv-exam (max-width: 960px){.lv-shell-grid{grid-template-columns:minmax(0,1fr)}}
    .stack{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-content:start;min-width:0}
    .lv-card{border:1px solid #e2e8f0;background:#fff;border-radius:14px}
    ${componentCss}
  </style></head><body><div class="lv-exam-tab"><div class="lv-pad"><div class="lv-shell-grid">
    <div class="stack lv-wb-progress"><div class="lv-card" style="min-height:541px">消灭进度</div></div>
    <div class="stack lv-wb-queue"><div class="lv-card" style="min-height:685px">在册错题列表</div></div>
    <div class="stack lv-wb-side"><div class="lv-card" style="min-height:335px">重练策略</div><div class="lv-card" style="min-height:165px">规则</div></div>
  </div></div></div></body></html>`;
}

function scrollFixture(): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}*,*::before,*::after{box-sizing:border-box}
    .lv-exam-tab{display:flex;flex-direction:column;width:1440px;height:900px;overflow:hidden;background:#f5f4f9}
    .block__icons{flex:none;height:46px;display:flex;align-items:center;padding:5px 14px;background:#fff;border-bottom:1px solid #e2e8f0;position:static}
    .lv-shell{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:200px minmax(0,1fr)}
    .lv-rail{background:#f8fafc}
    .lv-main{min-width:0;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:contain;display:flex;flex-direction:column;align-items:stretch;scroll-padding-top:56px}
    .lv-main > *{flex-shrink:0}
    .lv-pad{width:100%;max-width:1120px;margin:0 auto;padding:16px 22px 48px}
    .lv-screen-head{height:110px;background:#fff;margin-bottom:16px}
    .lv-metrics-bar{height:122px;display:flex;align-items:center;padding:18px 22px;background:#fff;border-radius:14px;margin-bottom:16px}
    .filler{height:1400px;background:#fff;border-radius:14px}
  </style></head><body><div class="lv-exam-tab">
    <div class="block__icons lv-report-topbar">顶栏</div>
    <div class="lv-shell"><aside class="lv-rail"></aside><div class="lv-main">
      <div class="lv-pad"><div class="lv-screen-head">错题本页头</div><div class="lv-metrics-bar">统计条第一行：待重练 / 连对达标 / 已消灭 / 连续作答</div><div class="filler">在册错题列表</div></div>
    </div></div>
  </div></body></html>`;
}

describe("考试-4 · 真实计算（headless shell）", () => {
  it("1440/1280 无 >100px 右侧死白且 queue 整行拉伸；900/390 单列顺序与无溢出正常", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const componentCss = styleOf(wrongbookSource);
      for (const [width, twoCol] of [[1440, true], [1280, true], [900, false], [390, false]] as const) {
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        const page = await context.newPage();
        await page.setContent(wrongbookFixture(componentCss, width), { waitUntil: "load" });
        await page.waitForTimeout(60);
        const m = await page.evaluate(() => {
          const rect = (sel: string) => {
            const r = document.querySelector(sel)!.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
          };
          const grid = document.querySelector(".lv-shell-grid") as HTMLElement;
          return {
            grid: { rect: rect(".lv-shell-grid"), cols: getComputedStyle(grid).gridTemplateColumns, scrollW: grid.scrollWidth, clientW: grid.clientWidth },
            progress: rect(".lv-wb-progress"),
            queue: rect(".lv-wb-queue"),
            side: rect(".lv-wb-side"),
            docScrollW: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          };
        });
        const label = `${width}px`;
        expect(m.docScrollW, `${label} 不得横向溢出`).toBeLessThanOrEqual(m.innerWidth + 1);
        expect(m.grid.scrollW, `${label} 网格不得横向溢出`).toBeLessThanOrEqual(m.grid.clientW + 1);
        const gap = 20;
        if (twoCol) {
          expect(m.grid.cols.split(" ").length, `${label} 应保持两列`).toBe(2);
          expect(Math.abs(m.queue.width - m.grid.rect.width), `${label} 错题列表整行宽度应等于网格宽`).toBeLessThanOrEqual(1);
          expect(Math.abs(m.progress.width + gap + m.side.width - m.grid.rect.width), `${label} progress+gap+side 应占满首行`).toBeLessThanOrEqual(1.5);
          expect(Math.abs(m.side.top - m.progress.top)).toBeLessThanOrEqual(1);
          expect(Math.abs(m.queue.left - m.progress.left)).toBeLessThanOrEqual(1);
          expect(Math.abs(m.queue.right - m.side.right)).toBeLessThanOrEqual(1);
          const rightDeadWhiteBelowSide = m.queue.top - m.side.bottom;
          expect(rightDeadWhiteBelowSide, `${label} 右侧列下方死白高度应 ≤100px，实际 ${rightDeadWhiteBelowSide}px`).toBeLessThanOrEqual(100);
          expect(m.queue.top, `${label} 列表应紧接首行（gap ≤40）`).toBeLessThanOrEqual(Math.max(m.progress.bottom, m.side.bottom) + 40);
        } else {
          expect(m.grid.cols.split(" ").length, `${label} 应退化为单列`).toBe(1);
          expect(Math.abs(m.queue.width - m.grid.rect.width), `${label} 单列列表应全宽`).toBeLessThanOrEqual(1);
          expect(m.progress.bottom, `${label} 单列顺序：进度→列表`).toBeLessThanOrEqual(m.queue.top + 1);
          expect(m.queue.bottom, `${label} 单列顺序：列表→策略/规则`).toBeLessThanOrEqual(m.side.top + 1);
        }
        await context.close();
      }
    } finally {
      await browser.close();
    }
  });

  it("顶栏为静态兄弟不覆盖主滚动；统计条首屏完整可见，scrollIntoView 后落在 56px 安全线内", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.setContent(scrollFixture(), { waitUntil: "load" });
      await page.waitForTimeout(60);
      const top = await page.evaluate(() => {
        const rect = (sel: string) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
        };
        const bar = document.querySelector(".block__icons") as HTMLElement;
        const main = document.querySelector(".lv-main") as HTMLElement;
        return {
          bar: rect(".block__icons"),
          barPosition: getComputedStyle(bar).position,
          main: rect(".lv-main"),
          scrollPaddingTop: getComputedStyle(main).scrollPaddingTop,
          metrics: rect(".lv-metrics-bar"),
          scrollTop: main.scrollTop,
        };
      });
      expect(top.barPosition, "顶栏应为静态 flex 兄弟，不是固定/粘性覆盖层").toBe("static");
      expect(Math.abs(top.main.top - top.bar.bottom), "主滚动容器应紧贴顶栏下方且不重叠").toBeLessThanOrEqual(1);
      expect(top.metrics.top, "scrollTop=0 时统计条应完整位于顶栏下方").toBeGreaterThanOrEqual(top.bar.bottom);
      expect(top.scrollTop).toBe(0);
      expect(top.scrollPaddingTop).toBe("56px");

      const afterScrollIntoView = await page.evaluate(async () => {
        const metrics = document.querySelector(".lv-metrics-bar") as HTMLElement;
        const main = document.querySelector(".lv-main") as HTMLElement;
        const bar = document.querySelector(".block__icons") as HTMLElement;
        metrics.scrollIntoView({ block: "start" });
        await new Promise((r) => setTimeout(r, 80));
        const mr = metrics.getBoundingClientRect();
        const mainR = main.getBoundingClientRect();
        const barR = bar.getBoundingClientRect();
        return {
          metricsTop: mr.top,
          mainTop: mainR.top,
          barBottom: barR.bottom,
          offsetInMain: mr.top - mainR.top,
          overlapTopbar: barR.bottom - mr.top,
          mainScrollTop: main.scrollTop,
        };
      });
      expect(afterScrollIntoView.offsetInMain, "scrollIntoView 对齐后应留出 56px 滚动安全区（不被顶栏/上沿裁半截）").toBeGreaterThanOrEqual(55);
      expect(afterScrollIntoView.metricsTop, "统计条应在顶栏下方完整可见").toBeGreaterThanOrEqual(afterScrollIntoView.barBottom);
      expect(afterScrollIntoView.overlapTopbar, "统计条不得与顶栏重叠").toBeLessThanOrEqual(0);
      await context.close();
    } finally {
      await browser.close();
    }
  });
});
