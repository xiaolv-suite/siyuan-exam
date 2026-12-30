// topic#147 考试-25：报告工具栏两个下拉被硬编码 max-width 112/96px 截成「全部…/【示例…」；
// 卷面工坊缩放条在 100% 时预设按钮高亮 + 只读 .lv-chip 读数同时显示两颗同形「100%」胶囊。
// 静态锁定：下拉上限放宽（题库 220px / 时间范围至少 112px）+ 窄容器允许顶栏折行；
// 缩放读数改用只读文本 .lv-zoom-readout（外观对齐 .lv-chip.sm），只在非预设档位出现。
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const reportSource = read("src/ui/report/ReportTab.svelte");
const assembleSource = read("src/ui/practice/PaperAssembleModal.svelte");

function styleOf(source: string): string {
  // 组件模板里可能含有导出用的内联 <style> 字符串，取最后一个组件级 <style> 块。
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

describe("考试-25 · 静态契约", () => {
  it("报告工具栏不再硬编码 112/96px 截断，放宽下拉并保留窄容器折行", () => {
    const style = styleOf(reportSource);
    expect(style).not.toMatch(/\.lv-report-picker-group \.lv-select\s*\{[^}]*max-width:\s*112px/s);
    expect(style).not.toMatch(/\.lv-report-picker-group \.lv-range-select\s*\{[^}]*max-width:\s*96px/s);
    expect(style).toMatch(/\.lv-report-picker-group \.lv-select\s*\{[^}]*width:\s*auto;[^}]*max-width:\s*220px\s*!important;/s);
    expect(style).toMatch(/\.lv-report-picker-group \.lv-range-select\s*\{[^}]*min-width:\s*112px;[^}]*max-width:\s*160px\s*!important;/s);
    expect(style).toMatch(/\.lv-report-picker-group\s*\{[^}]*overflow:\s*visible;/s);
    expect(style).toMatch(/@container lv-exam \(max-width: 1180px\)\s*\{\s*\.lv-report-topbar\s*\{[^}]*flex-wrap:\s*wrap\s*!important;[^}]*height:\s*auto\s*!important;/s);
  });

  it("缩放只读读数改 .lv-zoom-readout 文本且仅在非预设档位渲染", () => {
    expect(assembleSource).not.toContain('class="lv-chip sm num" aria-live="polite"');
    expect(assembleSource).toContain("{#if ![75, 100, 125].includes(zoomLevel)}");
    expect(assembleSource).toContain('class="lv-zoom-readout num" aria-live="polite"');
    const style = styleOf(assembleSource);
    expect(style).toMatch(/\.lv-zoom-readout\s*\{[^}]*height:\s*32px;[^}]*min-height:\s*32px;[^}]*padding:\s*3px 8px;[^}]*border-radius:\s*var\(--lv-r-1\);/s);
    // topic#203（孙堃 msg#23143）：纯展示缩放读数 28px、静态小徽标 26px，可点小胶囊视觉 28px 与读数同高并借 ::after 保 44px 纵向热区
    expect(style).toMatch(/@media \(max-width: 840px\)[\s\S]*?span\.lv-chip\.sm\s*\{[^}]*min-height:\s*26px;/s);
    expect(style).toMatch(/@media \(max-width: 840px\)[\s\S]*?\.lv-zoom-readout\s*\{[^}]*min-height:\s*28px;/s);
    expect(style).toMatch(/@media \(max-width: 840px\)[\s\S]*?button\.lv-chip\.sm\s*\{[^}]*min-height:\s*28px;[\s\S]*?button\.lv-chip\.sm::after\s*\{[^}]*height:\s*44px;/s);
  });
});

function toolbarFixture(style: string, width: number): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}body{font-family:"Microsoft YaHei",sans-serif;background:#f5f4f9;font-size:13.5px}
    *,*::before,*::after{box-sizing:border-box}
    .lv-exam-tab{container-name:lv-exam;container-type:inline-size;width:${width}px;height:120px;background:#fff}
    .block__icons{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:5px 14px;min-height:44px;border-bottom:1px solid #e2e8f0;background:#fff}
    .lv-menu-btn{display:none;width:44px;height:44px;border:1px solid #e2e8f0;border-radius:8px;background:#fff}
    .lv-crumbs{display:inline-flex;align-items:center;gap:4px;font-size:13px;color:#64748b}
    .lv-crumb-sep{opacity:.6}
    .lv-row{display:flex;align-items:center}
    .fn__flex-1{flex:1 1 auto;min-width:0}
    .lv-select{height:44px;padding:9px 16px;border:1px solid #d5dbe5;border-radius:8px;background:#fff;color:#1f2937;font:inherit;font-size:13.5px}
    .lv-btn{display:inline-flex;align-items:center;gap:4px;height:34px;padding:0 12px;border:1px solid #d5dbe5;border-radius:8px;background:#fff;font:inherit;font-size:13px;white-space:nowrap}
    .lv-btn.sm{height:34px;font-size:13px}
    .lv-chip{display:inline-flex;align-items:center;padding:3px 12px;border-radius:6px;background:#eef2f7;font-size:12px;white-space:nowrap}
    .lv-muted{color:#64748b;font-size:12px}
    @container lv-exam (max-width: 680px) {
      .lv-exam-tab > .block__icons { padding: 2px 6px; gap: 6px; row-gap: 4px; }
      .lv-exam-tab > .block__icons :is(.lv-crumbs, .lv-scope-hint, .lv-report-data-chip, .lv-report-desktop-actions, .lv-topbar-spacer, .lv-topbar-btn-label, .lv-palette-label, .lv-kbd) { display: none !important; }
    }
    ${style}
  </style></head><body>
  <div class="lv-exam-tab"><div class="block__icons lv-report-topbar">
    <button class="lv-menu-btn" type="button"></button>
    <div class="lv-crumbs"><span class="lv-crumb">【示例】基础学习题库</span><span class="lv-crumb-sep">/</span><span class="lv-crumb-current">报告中心</span></div>
    <div class="lv-row lv-report-picker-group" style="margin:0;gap:6px;align-items:center">
      <select class="lv-select lv-range-select" aria-label="统计日期范围"><option>全部时间</option><option>今日</option><option>近 7 天</option><option>近 30 天</option></select>
      <select class="lv-select" style="max-width:200px" aria-label="选择题库范围"><option>【示例】基础学习题库</option><option>【示例】专业冲刺题库</option></select>
      <button class="lv-btn sm lv-btn--ghost" type="button"><span>刷新</span></button>
    </div>
    <span class="fn__flex-1 lv-topbar-spacer"></span>
    <button class="lv-btn lv-btn--ghost sm lv-palette-btn" type="button"><span>搜索或跳转</span> <span class="lv-kbd">⌘K</span></button>
    <div class="lv-row lv-report-desktop-actions" style="margin:0;gap:6px;align-items:center;flex-wrap:nowrap">
      <button class="lv-btn sm" type="button">AI 解读</button>
      <button class="lv-btn sm" type="button">AI 下一行动</button>
      <button class="lv-btn sm lv-btn--primary" type="button">全景学情报告</button>
      <button class="lv-btn sm lv-btn--ghost" type="button">更多导出 ▾</button>
    </div>
    <span class="lv-chip lv-report-data-chip">数据来自本地作答流水</span>
  </div></div></body></html>`;
}

function zoomDockFixture(style: string, width: number, zoomLabel: number, showReadout: boolean): string {
  const active = [75, 100, 125].includes(zoomLabel) ? zoomLabel : 0;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    html,body{margin:0;height:100%}body{font-family:"Microsoft YaHei",sans-serif;background:#fff;font-size:13px}
    *,*::before,*::after{box-sizing:border-box}
    :root{--lv-font-size-sm:12px;--lv-font-weight-medium:600;--lv-line-height-body:1.5;--lv-r-1:6px;--lv-text-2:#4b5563;--lv-brand:#6554af}
    .wrap{width:${width}px;padding:12px}
    .lv-session-dock{display:inline-flex;align-items:center;flex-wrap:wrap;max-width:100%;min-width:0;gap:2px;padding:3px 4px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:10px}
    .lv-chip{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;font-size:12px;line-height:1.5;font-weight:600;color:#4b5563}
    .lv-session-dock .lv-chip{background:transparent;border-radius:6px;padding:3px 8px;height:32px;min-height:32px}
    .lv-chip.acc{background:#fff;color:#2c5580}
    .lv-btn{border:1px solid #d5dbe5;border-radius:8px;background:#fff;height:34px;padding:0 12px}
    ${style}
  </style></head><body><div class="wrap"><div class="lv-session-dock" style="margin:0" role="group" aria-label="预览缩放">
    <button type="button" class="lv-chip sm">适配屏宽</button>
    <button type="button" class="lv-chip sm ${active === 75 ? "acc" : ""}">75%</button>
    <button type="button" class="lv-chip sm ${active === 100 ? "acc" : ""}">100%</button>
    <button type="button" class="lv-chip sm ${active === 125 ? "acc" : ""}">125%</button>
    ${showReadout ? `<span class="lv-zoom-readout num" aria-live="polite" title="当前预览缩放">${zoomLabel}%</span>` : ""}
  </div></div></body></html>`;
}

describe("考试-25 · 真实计算（headless shell）", () => {
  it("报告工具栏 1440/1024/390：两个下拉完整不截断、不横向溢出，1440 仍单行", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const style = styleOf(reportSource);
      for (const [width, mobile, singleRow] of [[1440, false, true], [1024, false, false], [390, true, false]] as const) {
        const context = await browser.newContext({viewport: {width, height: 844}, isMobile: mobile, hasTouch: mobile});
        const page = await context.newPage();
        await page.setContent(toolbarFixture(style, width), {waitUntil: "load"});
        await page.waitForTimeout(80);
        const m = await page.evaluate(() => {
          const bar = document.querySelector(".lv-report-topbar") as HTMLElement;
          const br = bar.getBoundingClientRect();
          const selects = Array.from(bar.querySelectorAll("select")).map((s) => {
            const cs = getComputedStyle(s);
            const r = s.getBoundingClientRect();
            const text = s.options[s.selectedIndex]?.textContent ?? "";
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d")!;
            ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            const textW = Math.ceil(ctx.measureText(text).width);
            const needed = Math.ceil((parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + textW + 22);
            return {text, width: r.width, height: r.height, needed, maxWidth: cs.maxWidth, right: r.right};
          });
          const children = Array.from(bar.children).map((c) => {
            const r = c.getBoundingClientRect();
            return {cls: c.className, right: r.right, width: r.width, top: r.top};
          }).filter((c) => c.width > 0);
          return {
            bar: {width: br.width, height: br.height, scrollWidth: bar.scrollWidth, clientWidth: bar.clientWidth, right: br.right},
            selects,
            childrenOverflowRight: Math.max(...children.map((c) => c.right - br.right)),
            childCount: children.length,
          };
        });
        const label = `${width}px`;
        expect(m.bar.scrollWidth, `${label} 工具栏不得横向溢出`).toBeLessThanOrEqual(m.bar.clientWidth + 1);
        expect(m.childrenOverflowRight, `${label} 工具栏子项不得超出右边界`).toBeLessThanOrEqual(1);
        expect(m.selects).toHaveLength(2);
        for (const s of m.selects) {
          expect(Math.round(s.width), `${label} 下拉「${s.text}」宽度 ${s.width}px 应完整容纳文案（需 ${s.needed}px）`).toBeGreaterThanOrEqual(s.needed - 1);
          expect(s.right, `${label} 下拉「${s.text}」不得超出工具栏右边界`).toBeLessThanOrEqual(m.bar.right + 1);
        }
        expect(m.childCount).toBeGreaterThanOrEqual(2);
        if (singleRow) expect(m.bar.height, "1440 工具栏保持单行（高度 ≤ 75px）").toBeLessThanOrEqual(75);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  });

  it("缩放条 100% 只出现一处「100%」；非预设档位读数文本与 .lv-chip.sm 同高同形，390 不溢出", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const style = styleOf(assembleSource);
      const context = await browser.newContext({viewport: {width: 1440, height: 900}});
      const page = await context.newPage();

      await page.setContent(zoomDockFixture(style, 1440, 100, false), {waitUntil: "load"});
      await page.waitForTimeout(60);
      const at100 = await page.evaluate(() => {
        const dock = document.querySelector(".lv-session-dock") as HTMLElement;
        const chips = Array.from(dock.querySelectorAll(".lv-chip"));
        return {
          occurrences100: chips.filter((el) => (el.textContent || "").trim() === "100%").length,
          active100: dock.querySelectorAll(".lv-chip.acc").length,
          readoutCount: dock.querySelectorAll(".lv-zoom-readout").length,
          chipCount: chips.length,
        };
      });
      expect(at100.occurrences100, "100% 预设按钮 + 高亮只算一处读数").toBe(1);
      expect(at100.active100).toBe(1);
      expect(at100.readoutCount, "预设档位不再渲染第二个只读读数胶囊").toBe(0);
      expect(at100.chipCount).toBe(4);

      await page.setContent(zoomDockFixture(style, 1440, 46, true), {waitUntil: "load"});
      await page.waitForTimeout(60);
      const desktop = await page.evaluate(() => {
        const readout = document.querySelector(".lv-zoom-readout") as HTMLElement;
        const btn = document.querySelectorAll(".lv-chip")[1] as HTMLElement;
        const rs = getComputedStyle(readout);
        const bs = getComputedStyle(btn);
        const rr = readout.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        return {
          cls: readout.className,
          text: readout.textContent?.trim(),
          readoutH: rr.height,
          btnH: br.height,
          readoutFont: rs.fontSize,
          btnFont: bs.fontSize,
          readoutBg: rs.backgroundColor,
          btnBg: bs.backgroundColor,
          ariaLive: readout.getAttribute("aria-live"),
        };
      });
      expect(desktop.text).toBe("46%");
      expect(desktop.cls).not.toContain("lv-chip");
      expect(desktop.ariaLive).toBe("polite");
      expect(Math.round(desktop.readoutH)).toBe(Math.round(desktop.btnH));
      expect(desktop.readoutH).toBe(32);
      expect(desktop.readoutFont).toBe(desktop.btnFont);
      expect(desktop.readoutBg).toBe(desktop.btnBg);
      await context.close();

      const mobileCtx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 3});
      const mobile = await mobileCtx.newPage();
      await mobile.setContent(zoomDockFixture(style, 390, 46, true), {waitUntil: "load"});
      await mobile.waitForTimeout(60);
      const m = await mobile.evaluate(() => {
        const dock = document.querySelector(".lv-session-dock") as HTMLElement;
        const readout = document.querySelector(".lv-zoom-readout") as HTMLElement;
        const btn = document.querySelectorAll(".lv-chip")[1] as HTMLElement;
        const btnAfter = getComputedStyle(btn, "::after");
        return {
          readoutH: readout.getBoundingClientRect().height,
          btnH: btn.getBoundingClientRect().height,
          btnAfterH: parseFloat(btnAfter.height),
          dockScrollW: dock.scrollWidth,
          dockClientW: dock.clientWidth,
        };
      });
      // topic#203（孙堃 msg#23143）：读数与小胶囊视觉同收至 28px 紧凑对齐，可点胶囊借 ::after 保 44px 纵向热区
      expect(Math.round(m.readoutH), "390 移动端读数与 button.lv-chip.sm 视觉同为 28px").toBe(28);
      expect(Math.round(m.readoutH)).toBe(Math.round(m.btnH));
      expect(Math.round(m.btnAfterH)).toBe(44);
      expect(m.dockScrollW).toBeLessThanOrEqual(m.dockClientW + 1);
      await mobileCtx.close();
    } finally {
      await browser.close();
    }
  });
});
