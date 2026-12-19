// topic#147 加单（孙堃 msg#16954 / lead msg#16967）：小驴考试三处已报 UI 回归。
// 1) 左侧 78px 紧凑导航栏：Rail.svelte 紧凑 @container 规则写在基础样式前且特异性相同，
//    基础规则后置胜出，导致 .lv-project 未隐藏、快捷行动未收成 44px 圆钮、.lv-rail-btn
//    回退宽屏 padding/gap、13px「出题工作台」在 78px 栏内被裁。
// 2) 首页快速练习三卡：.lv-home-btn-group 是 flex:1 的 grid，面板被同行拉高后
//    align-content 默认 stretch 把自动行拉出大片空白；.lv-home-panel-head 单行 space-between
//    让长标题/副标题各自折行错位。
// 3) 错题本页：.lv-shell-grid 左列 stack 同时装「进度卡 + 长错题列表」，右列两张短卡结束后
//    下方留空，长列表无法利用右侧宽度（孙堃批注「此处可以拉伸过来」）。
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

const railSource = read("src/ui/shared/Rail.svelte");
const entrySource = read("src/ui/practice/EntryStudioView.svelte");
const wrongbookSource = read("src/ui/practice/WrongbookStudioView.svelte");

function styleOf(source: string): string {
  const match = /<style[^>]*>([\s\S]*?)<\/style>/.exec(source);
  if (!match) throw new Error("缺少 <style> 块");
  return match[1];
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

/** 统一用 Playwright headless shell：默认 chromium.launch({headless:true})，
 *  仅当本机 playwright-core 版本对应的浏览器未安装时，回退到已安装的
 *  chromium_headless_shell-* 自带内核（绝不使用系统 Chrome / channel）。 */
async function launchHeadlessShell(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    const fallback = findBundledHeadlessShell();
    if (!fallback) throw error;
    return await chromium.launch({ headless: true, executablePath: fallback });
  }
}

describe("考试已报 UI 回归 · 静态契约", () => {
  it("Rail.svelte 紧凑 @container 规则必须位于所有基础样式之后（级联顺序）", () => {
    const style = styleOf(railSource);
    const compactIndex = style.indexOf("@container lv-exam (min-width: 760px) and (max-width: 1119px)");
    expect(compactIndex, "缺少 760–1119px 紧凑导航栏 @container 块").toBeGreaterThan(-1);
    for (const baseSelector of [".lv-project {", ".lv-quick-create {", ".lv-rail-btn {", ".lv-rail-btn-text {"]) {
      const baseIndex = style.lastIndexOf(baseSelector, compactIndex);
      expect(baseIndex, `基础规则 ${baseSelector} 应存在于紧凑块之前`).toBeGreaterThan(-1);
      expect(compactIndex, `紧凑 @container 必须晚于基础规则 ${baseSelector}，否则同特异性基础值后置胜出`).toBeGreaterThan(baseIndex);
    }
    expect(style).toMatch(/\.lv-project,\s*[\s\S]*?display:\s*none;/);
    expect(style).toMatch(/\.lv-quick-create-text,\s*\.lv-quick-create-chevron\s*\{\s*display:\s*none;/);
  });

  it("首页面板头改为纵向堆叠、按钮组不再拉伸空白（align-content: start）", () => {
    const style = styleOf(entrySource);
    const headRule = /\.lv-home-panel-head\s*\{([^}]*)\}/.exec(style)?.[1] ?? "";
    expect(headRule).toMatch(/flex-direction:\s*column;/);
    expect(headRule).toMatch(/align-items:\s*flex-start;/);
    const groupRule = /\.lv-home-btn-group\s*\{([^}]*)\}/.exec(style)?.[1] ?? "";
    expect(groupRule).toMatch(/align-content:\s*start;/);
  });

  it("错题本模板拆分「进度 / 列表 / 侧栏」三块，列表卡可整行拉伸", () => {
    expect(wrongbookSource).toContain('class="stack lv-wb-progress"');
    expect(wrongbookSource).toContain('class="stack lv-wb-queue"');
    expect(wrongbookSource).toContain('class="stack lv-wb-side"');
    const style = wrongbookSource.includes("<style>") ? styleOf(wrongbookSource) : "";
    expect(style).toMatch(/\.lv-wb-queue\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;/);
    expect(style).toMatch(/\.lv-wb-progress\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*1;/);
    expect(style).toMatch(/\.lv-wb-side\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1;/);
  });
});

describe("考试已报 UI 回归 · 真实计算（headless shell）", () => {
  it("1024 宽紧凑导航栏：项目卡隐藏、快捷行动 44×44 圆钮、「出题工作台」不再裁切", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
      const page = await context.newPage();
      const railStyle = styleOf(railSource);
      const navLabels = ["今日", "题库", "错题本", "出题工作台", "模考", "复盘"];
      const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%}body{font-family:"Microsoft YaHei",sans-serif;background:#f5f4f0}
        *,*::before,*::after{box-sizing:border-box}
        .lv-exam-tab{container-name:lv-exam;container-type:inline-size;display:flex;width:1024px;height:900px;flex-direction:column}
        .lv-shell{position:relative;flex:1;display:grid;grid-template-columns:78px minmax(0,1fr);min-height:0}
        .lv-shell > .lv-rail{width:78px;min-width:78px;flex-shrink:0}
        ${railStyle}
      </style></head><body>
      <div class="lv-exam-tab"><div class="lv-shell">
        <aside class="lv-rail"><div class="lv-rail-scroll">
          <div class="lv-brand"><div class="lv-brand-logo-wrap"><svg width="20" height="20"></svg></div><span class="lv-brand-name">小驴考试<span class="lv-brand-sub">LV EXAM</span></span></div>
          <button class="lv-project" type="button"><span class="lv-project-kicker">当前题库</span><span class="lv-project-row"><span class="lv-project-name">【示例】基础学习题库</span><span class="lv-project-go">↗</span></span></button>
          <div class="lv-quick-launcher-wrap"><button class="lv-quick-create" type="button"><span class="lv-quick-create-lead"><svg width="15" height="15"></svg><span class="lv-quick-create-text">快捷行动</span></span><span class="lv-quick-create-chevron"><svg width="12" height="12"></svg></span></button></div>
          <div><p class="lv-nav-label">工作台</p><nav class="lv-rail-nav">
            ${navLabels.map((label) => `<button class="lv-rail-btn${label === "今日" ? " on" : ""}" type="button" title="${label}" aria-label="${label}"><svg width="16" height="16"></svg> <span class="lv-rail-btn-text">${label}</span></button>`).join("")}
          </nav></div>
          <div class="lv-rail-note"><div class="lv-rail-note-head">本地数据所有权</div><div class="lv-rail-note-desc">数据保存在本地思源笔记</div></div>
        </div></aside>
        <div class="lv-main"></div>
      </div></div></body></html>`;
      await page.setContent(html, { waitUntil: "load" });
      await page.waitForTimeout(80);
      const metrics = await page.evaluate(() => {
        const rect = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const rail = document.querySelector(".lv-rail");
        const scroll = document.querySelector(".lv-rail-scroll");
        const project = document.querySelector(".lv-project") as HTMLElement | null;
        const quick = document.querySelector(".lv-quick-create") as HTMLElement | null;
        const quickStyle = quick ? getComputedStyle(quick) : null;
        const btns = Array.from(document.querySelectorAll(".lv-rail-btn")).map((btn) => {
          const text = btn.querySelector(".lv-rail-btn-text") as HTMLElement | null;
          const bs = getComputedStyle(btn);
          const ts = text ? getComputedStyle(text) : null;
          return {
            label: text?.textContent?.trim() ?? "",
            rect: rect(btn),
            textRect: rect(text),
            btnPaddingLeft: bs.paddingLeft,
            btnPaddingTop: bs.paddingTop,
            btnMinHeight: bs.minHeight,
            btnJustify: bs.justifyContent,
            btnAlign: bs.alignItems,
            btnGap: bs.rowGap,
            textFont: ts?.fontSize ?? "",
            scrollWidth: btn.scrollWidth,
            clientWidth: btn.clientWidth,
          };
        });
        return {
          coarse: matchMedia("(pointer: coarse)").matches,
          rail: rect(rail),
          scroll: { rect: rect(scroll), scrollWidth: scroll?.scrollWidth ?? 0, clientWidth: scroll?.clientWidth ?? 0 },
          projectDisplay: project ? getComputedStyle(project).display : "missing",
          quick: { rect: rect(quick), width: quickStyle?.width, height: quickStyle?.height, borderRadius: quickStyle?.borderRadius, paddingLeft: quickStyle?.paddingLeft, marginLeft: quickStyle?.marginLeft },
          btns,
        };
      });

      expect(metrics.coarse, "1024 桌面视口应为细指针").toBe(false);
      expect(Math.round(metrics.rail!.width)).toBe(78);
      expect(metrics.projectDisplay, "78px 紧凑栏应隐藏当前题库项目卡（避免挤成 [...]）").toBe("none");
      expect(metrics.quick.width, "快捷行动应收成 44px 圆钮").toBe("44px");
      expect(metrics.quick.height).toBe("44px");
      expect(metrics.quick.borderRadius).toBe("50%");
      expect(metrics.quick.paddingLeft).toBe("0px");
      expect(metrics.quick.rect!.left).toBeGreaterThanOrEqual(metrics.rail!.left);
      expect(metrics.quick.rect!.right).toBeLessThanOrEqual(metrics.rail!.right + 0.5);

      for (const btn of metrics.btns) {
        expect(btn.btnPaddingLeft, `${btn.label} 按钮应使用紧凑 padding 2px`).toBe("2px");
        expect(btn.btnPaddingTop, `${btn.label} 按钮应使用紧凑 padding 6px`).toBe("6px");
        expect(btn.btnMinHeight, `${btn.label} 按钮应保留 50px 紧凑高度`).toBe("50px");
        expect(btn.btnJustify, `${btn.label} 按钮应居中`).toBe("center");
        expect(btn.btnAlign, `${btn.label} 按钮交叉轴应居中`).toBe("center");
        expect(btn.btnGap, `${btn.label} 图标文字间距应 3px`).toBe("3px");
        expect(btn.textFont, `${btn.label} 文字应为 12px`).toBe("12px");
        expect(btn.scrollWidth, `${btn.label} 文字不得溢出按钮`).toBeLessThanOrEqual(btn.clientWidth + 1);
        expect(btn.textRect!.left, `${btn.label} 文字不得越出左侧`).toBeGreaterThanOrEqual(btn.rect!.left - 0.5);
        expect(btn.textRect!.right, `${btn.label} 文字不得越出右侧`).toBeLessThanOrEqual(btn.rect!.right + 0.5);
      }
      expect(metrics.btns.find((b) => b.label === "出题工作台")!.textRect!.right).toBeLessThanOrEqual(metrics.rail!.right - 1);
      expect(metrics.scroll.scrollWidth, "紧凑导航栏不得出现横向溢出").toBeLessThanOrEqual(metrics.scroll.clientWidth + 1);
    } finally {
      await browser.close();
    }
  });

  it("首页快速练习三卡：按钮间距保持 8px 不被拉出空白，三卡面板头等高对齐不折行", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
      const page = await context.newPage();
      const entryStyle = styleOf(entrySource);
      const panel = (aria: string, title: string, sub: string, buttons: string[]) => `
        <section class="lv-card lv-home-panel" aria-label="${aria}">
          <div class="lv-home-panel-head"><b><svg width="15" height="15"></svg> ${title}</b><span class="lv-muted" style="font-size:12px">${sub}</span></div>
          <div class="lv-home-btn-group">
            ${buttons.map((label) => `<button class="lv-btn sm" type="button">${label}</button>`).join("")}
          </div>
        </section>`;
      const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%}body{font-family:"Microsoft YaHei",sans-serif;background:#f5f4f9;font-size:14px}
        *,*::before,*::after{box-sizing:border-box}
        .wrap{width:902px;margin:0 auto;padding-top:20px}
        .lv-card{background:#fff;border:1px solid #e2e8f0;border-radius:16px}
        .lv-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:38px;padding:0 12px;border:1px solid #d5dbe5;border-radius:10px;background:#fff;color:#1f2937;font:inherit;font-size:13px;white-space:nowrap}
        .lv-muted{color:#64748b}
        ${entryStyle}
      </style></head><body><div class="wrap">
        <div class="lv-home-grids" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(280px, 1fr));gap:16px;margin-top:20px">
          ${panel("快速练习三卡", "快速练习三卡", "即时反馈 · 靶向击破", ["继续上次练习 已答 7/15", "错题复仇特训 9", "薄弱特训 10"])}
          ${panel("概念背诵与全真模考", "概念背诵与全真模考", "主动回忆 · 实战验真", ["纸面背诵模式", "进入全真模考场", "查看学情报告"])}
          ${panel("试题录入与题库维护", "试题录入与题库维护", "思源沉淀 · 格式导入", ["从思源笔记智能提取", "批量导入 (Excel/CSV/Aiken)", "手工录题 (带原文溯源)", "考纲与参考资料", "同步至思源知识库", "切换与管理题库"])}
        </div>
      </div></body></html>`;
      await page.setContent(html, { waitUntil: "load" });
      await page.waitForTimeout(80);
      const metrics = await page.evaluate(() => {
        const rect = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const panels = Array.from(document.querySelectorAll(".lv-home-panel")).map((p) => {
          const head = p.querySelector(".lv-home-panel-head") as HTMLElement;
          const title = p.querySelector(".lv-home-panel-head b") as HTMLElement;
          const sub = p.querySelector(".lv-home-panel-head > span") as HTMLElement;
          const icon = title.querySelector("svg") as SVGElement | null;
          const buttons = Array.from(p.querySelectorAll(".lv-home-btn-group > .lv-btn")).map((b) => rect(b)!);
          const gaps: number[] = [];
          for (let i = 1; i < buttons.length; i += 1) gaps.push(buttons[i].top - buttons[i - 1].bottom);
          const titleStyle = getComputedStyle(title);
          const subStyle = getComputedStyle(sub);
          const lineHeight = parseFloat(titleStyle.lineHeight) || parseFloat(titleStyle.fontSize) * 1.2;
          return {
            panel: rect(p),
            head: rect(head),
            headDirection: getComputedStyle(head).flexDirection,
            title: rect(title),
            titleLines: Math.round(title.getBoundingClientRect().height / lineHeight),
            titleText: title.textContent?.trim() ?? "",
            sub: rect(sub),
            subText: sub.textContent?.trim() ?? "",
            subLineCount: Math.round(sub.getBoundingClientRect().height / (parseFloat(subStyle.lineHeight) || 16)),
            icon: rect(icon),
            buttons,
            gaps,
          };
        });
        return { panels };
      });
      expect(metrics.panels).toHaveLength(3);
      for (const p of metrics.panels) {
        expect(p.headDirection, `${p.titleText} 面板头应为纵向堆叠`).toBe("column");
        expect(p.titleLines, `${p.titleText} 标题应单行不折行`).toBe(1);
        expect(p.subLineCount, `${p.subText} 副标题应单行不折行`).toBe(1);
        for (const gap of p.gaps) {
          expect(gap, `${p.titleText} 按钮间距应保持 8px，不得被拉出空白`).toBeGreaterThanOrEqual(7);
          expect(gap, `${p.titleText} 按钮间距应保持 8px，不得被拉出空白`).toBeLessThanOrEqual(10);
        }
      }
      const [p1, p2, p3] = metrics.panels;
      expect(Math.abs(p1.head!.top - p2.head!.top), "三卡面板头应在同一基线").toBeLessThanOrEqual(1);
      expect(Math.abs(p2.head!.top - p3.head!.top), "右侧两卡面板头应在同一基线").toBeLessThanOrEqual(1);
      expect(Math.abs(p1.title!.top - p2.title!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(p2.title!.top - p3.title!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(p1.sub!.top - p2.sub!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(p2.sub!.top - p3.sub!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(p1.icon!.top - p3.icon!.top)).toBeLessThanOrEqual(2);
    } finally {
      await browser.close();
    }
  });

  it("错题本页：长错题列表整行拉伸占满两列，移动端保持 进度→列表→侧栏 顺序", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const wbStyle = wrongbookSource.includes("<style>") ? styleOf(wrongbookSource) : "";
      const fixture = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%}
        *,*::before,*::after{box-sizing:border-box}
        .lv-exam-tab{container-name:lv-exam;container-type:inline-size;width:1400px;height:900px}
        .lv-shell-grid{display:grid;grid-template-columns:minmax(0,1fr) 288px;gap:20px;align-items:start;width:1076px;margin:0 auto}
        @container lv-exam (max-width: 960px){.lv-shell-grid{grid-template-columns:minmax(0,1fr)}}
        .stack{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start;min-width:0}
        .lv-card{border:1px solid #e2e8f0;background:#fff;border-radius:14px}
        ${wbStyle}
      </style></head><body>
      <div class="lv-exam-tab"><div class="lv-shell-grid">
        <div class="stack lv-wb-progress"><div class="lv-card" data-k="progress" style="min-height:420px">错题消灭进度</div></div>
        <div class="stack lv-wb-queue"><div class="lv-card" data-k="queue" style="min-height:1400px">在册错题列表</div></div>
        <div class="stack lv-wb-side">
          <div class="lv-card" data-k="strategy" style="min-height:260px">重练策略</div>
          <div class="lv-card" data-k="rules" style="min-height:140px">规则</div>
        </div>
      </div></div></body></html>`;
      const desktopCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      const desktop = await desktopCtx.newPage();
      await desktop.setContent(fixture, { waitUntil: "load" });
      await desktop.waitForTimeout(80);
      const d = await desktop.evaluate(() => {
        const rect = (sel: string) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        return { progress: rect(".lv-wb-progress"), queue: rect(".lv-wb-queue"), side: rect(".lv-wb-side"), progressCard: rect(".lv-wb-progress .lv-card"), sideCard: rect(".lv-wb-side .lv-card") };
      });
      expect(Math.round(d.queue.width), "桌面端错题列表应整行拉伸占满两列宽度").toBeGreaterThanOrEqual(1070);
      expect(Math.abs(d.queue.left - d.progress.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(d.queue.right - d.side.right)).toBeLessThanOrEqual(1);
      expect(Math.abs(d.progress.top - d.side.top)).toBeLessThanOrEqual(1);
      expect(d.side.left).toBeGreaterThan(d.progress.right);
      expect(d.queue.top).toBeGreaterThanOrEqual(d.progressCard.bottom - 1);
      await desktopCtx.close();

      const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const mobile = await mobileCtx.newPage();
      await mobile.setContent(fixture.replace('class="lv-exam-tab"', 'class="lv-exam-tab" style="width:390px"').replace(/width:1076px;/, "width:358px;"), { waitUntil: "load" });
      await mobile.waitForTimeout(80);
      const m = await mobile.evaluate(() => {
        const rect = (sel: string) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
        };
        return { progress: rect(".lv-wb-progress"), queue: rect(".lv-wb-queue"), side: rect(".lv-wb-side") };
      });
      expect(m.queue.top, "移动端错题列表应排在进度卡之后").toBeGreaterThanOrEqual(m.progress.bottom - 1);
      expect(m.side.top, "移动端重练策略/规则应排在错题列表之后").toBeGreaterThanOrEqual(m.queue.bottom - 1);
      expect(m.queue.width).toBeGreaterThanOrEqual(355);
      await mobileCtx.close();
    } finally {
      await browser.close();
    }
  });
});
