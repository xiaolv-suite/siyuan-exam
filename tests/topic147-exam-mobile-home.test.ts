// topic#147 考试-24：移动首页顶部两条 resume 卡把「今日任务」压下首屏，
// 下方「快速练习三卡」又重复一个「继续上次练习」入口。
// 静态锁定：快速练习卡只保留「快速自测」，继续入口只留在顶部 resume 提示条一处；
// 移动端 resume 提示条收成单行紧凑条（继续按钮 44px、放弃收为 44px 图标钮 + aria-label），
// 两条同时存在时「今日任务」仍在 390×844 首屏内。
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

const ROOT = path.resolve(__dirname, "..");
const entrySource = fs.readFileSync(path.join(ROOT, "src/ui/practice/EntryStudioView.svelte"), "utf8").replace(/\r\n/g, "\n");
const entryStyle = (/<style[^>]*>([\s\S]*?)<\/style>/.exec(entrySource) ?? ["", ""])[1];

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

describe("考试-24 · 静态契约", () => {
  it("快速练习三卡不再重复「继续上次练习」，统一渲染「快速自测」", () => {
    const panel = entrySource.slice(
      entrySource.indexOf('class="lv-card lv-home-panel lv-quick-practice-cards"'),
      entrySource.indexOf('class="lv-card lv-home-panel lv-study-modes-panel"'),
    );
    expect(panel.length).toBeGreaterThan(100);
    expect(panel).not.toContain("继续上次练习");
    expect(panel).not.toContain("onResume");
    expect(panel).toContain("快速自测");
    expect(panel).toContain('onstartDrill("quick")');
  });

  it("两条 resume 提示条使用 lv-resume-pad，放弃动作带 aria-label + 可隐藏文字 span", () => {
    expect((entrySource.match(/class="lv-pad lv-resume-pad"/g) ?? []).length).toBe(2);
    expect(entrySource).toContain('aria-label="放弃该次练习"');
    expect(entrySource).toContain('aria-label="放弃该次背诵"');
    expect((entrySource.match(/class="lv-resume-discard-label"/g) ?? []).length).toBe(2);
  });

  it("移动端紧凑规则限定在 @container lv-exam (max-width: 900px) 且保留 44px 触控", () => {
    const block = entryStyle.slice(entryStyle.lastIndexOf("@container lv-exam (max-width: 900px)"));
    expect(block.length).toBeGreaterThan(100);
    expect(block).toMatch(/\.lv-resume-pad\s*\{[^}]*padding:\s*8px 10px 0\s*!important;/s);
    expect(block).toMatch(/\.lv-resume-pad \+ \.lv-resume-pad\s*\{[^}]*padding-top:\s*0\s*!important;/s);
    expect(block).toMatch(/\.lv-resume-pad \.lv-resume\s*\{[^}]*flex-wrap:\s*nowrap\s*!important;/s);
    expect(block).toMatch(/\.lv-resume-pad \.lv-resume \.lv-btn\s*\{[^}]*min-height:\s*44px;/s);
    expect(block).toMatch(/\.lv-resume-discard-label\s*\{\s*display:\s*none;/s);
  });
});

function homeFixture(style: string, width: number, mainHeight: number): string {
  const resume = (kind: "practice" | "recite") => {
    const title = kind === "practice" ? "上次练习尚未完成" : "上次背诵尚未完成";
    const progress = kind === "practice" ? "当前已答进度：0 / 10 题" : "当前进度：第 1 / 10 题";
    const primary = kind === "practice" ? "继续做题" : "继续背诵";
    const discard = kind === "practice" ? "放弃该次练习" : "放弃该次背诵";
    return `<div class="lv-pad lv-resume-pad"><div class="lv-card lv-resume" style="margin-bottom:12px;padding:12px 18px;background:#fffbeb;border-left:3.5px solid #d97706;border-radius:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div><b style="font-size:14px;display:flex;align-items:center;gap:6px"><svg width="14" height="14"></svg> ${title}</b><div class="lv-muted" style="font-size:12px;margin-top:2px">${progress}</div></div>
      <div class="lv-row" style="margin:0;gap:8px"><button class="lv-btn lv-btn--primary sm" type="button"><svg width="12" height="12"></svg> ${primary}</button><button class="lv-btn lv-btn--ghost sm" type="button" title="清空未完成记录" aria-label="${discard}"><svg width="12" height="12"></svg> <span class="lv-resume-discard-label">${discard}</span></button></div>
    </div></div>`;
  };
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}body{font-family:"Microsoft YaHei",sans-serif;background:#f5f4f9;font-size:14px}
    *,*::before,*::after{box-sizing:border-box}
    .lv-exam-tab{container-name:lv-exam;container-type:inline-size;display:flex;flex-direction:column;width:${width}px;height:${mainHeight + 112}px;background:#f5f4f9}
    .topbar{height:49px;flex:none;background:#fff;border-bottom:1px solid #e2e8f0}
    .lv-main{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:stretch}
    .tasknav{height:63px;flex:none;background:#fff;border-top:1px solid #e2e8f0}
    .lv-pad{padding:16px 22px 48px}
    @container lv-exam (max-width: 900px){ .lv-pad{padding:8px 10px 12px !important} }
    .lv-card{background:#fff;border:1px solid #e2e8f0}
    .lv-row{display:flex;align-items:center}
    .lv-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 12px;border:1px solid #d5dbe5;border-radius:8px;background:#fff;font:inherit;font-size:13px;white-space:nowrap}
    @container lv-exam (max-width: 900px){ .lv-btn{min-height:44px;height:44px} }
    .lv-entry-hero{background:#0f172a;color:#fff;border-radius:14px;padding:10px 12px}
    .lv-focus-label{display:inline-flex;align-items:center;gap:4px;font-size:12px;line-height:16px}
    ${style}
  </style></head><body><div class="lv-exam-tab">
    <div class="topbar"></div>
    <div class="lv-main">
      ${resume("practice")}
      ${resume("recite")}
      <div class="lv-pad"><div class="lv-entry-hero" style="min-height:125px"><span class="lv-focus-label">今日任务</span><div style="margin-top:8px;font-size:13.5px">错题加权回流 + 随机补足</div></div></div>
    </div>
    <div class="tasknav"></div>
  </div></body></html>`;
}

describe("考试-24 · 390 移动首页真实计算（headless shell）", () => {
  it("两条 resume 卡收成单行紧凑条，今日任务仍在 390×844 首屏内；桌面规则不被改写", { timeout: 60_000 }, async () => {
    const browser = await launchHeadlessShell();
    try {
      const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
      const mobile = await mobileCtx.newPage();
      await mobile.setContent(homeFixture(entryStyle, 390, 732), { waitUntil: "load" });
      await mobile.waitForTimeout(80);
      const m = await mobile.evaluate(() => {
        const rect = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const pads = Array.from(document.querySelectorAll(".lv-resume-pad"));
        const resume = (pad: Element) => {
          const card = pad.querySelector(".lv-resume") as HTMLElement;
          const title = card.querySelector("b") as HTMLElement;
          const progress = card.querySelector(".lv-muted") as HTMLElement;
          const buttons = Array.from(card.querySelectorAll(".lv-btn")).map((b) => ({ rect: rect(b), labelDisplay: (b.querySelector(".lv-resume-discard-label") as HTMLElement | null)?.offsetParent ? "visible" : "hidden" }));
          return {
            pad: rect(pad),
            card: rect(card),
            flexWrap: getComputedStyle(card).flexWrap,
            buttons,
            title: rect(title),
            progress: rect(progress),
            titleLines: Math.round(title.getBoundingClientRect().height / (parseFloat(getComputedStyle(title).fontSize) * 1.2)),
          };
        };
        const label = document.querySelector(".lv-focus-label") as HTMLElement;
        const main = document.querySelector(".lv-main") as HTMLElement;
        const quick = pads.map(resume);
        return {
          pads: quick,
          todayLabel: rect(label),
          main: rect(main),
          mainScrollTop: main.scrollTop,
          discardBoxes: pads.map((p) => rect(p.querySelectorAll(".lv-btn")[1])),
          continueButtons: pads.map((p) => p.querySelectorAll(".lv-btn")[0]?.textContent?.trim()),
          totalContinueEntries: Array.from(document.querySelectorAll("button")).filter((b) => /继续做题|继续背诵|继续上次练习/.test(b.textContent || "")).length,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      expect(m.pads).toHaveLength(2);
      expect(m.totalContinueEntries, "继续入口只保留顶部两条 resume（每条未完成会话一处）").toBe(2);
      expect(m.continueButtons).toEqual(["继续做题", "继续背诵"]);
      for (const [i, item] of m.pads.entries()) {
        expect(item.flexWrap, `resume#${i + 1} 移动端应单行不换行`).toBe("nowrap");
        expect(item.card!.height, `resume#${i + 1} 卡片应收成紧凑单行（≤72px）`).toBeLessThanOrEqual(72);
        expect(item.titleLines, `resume#${i + 1} 标题应单行`).toBe(1);
        expect(item.buttons).toHaveLength(2);
        for (const btn of item.buttons) {
          expect(btn.rect!.height, `resume#${i + 1} 按钮应保持 44px 触控高度`).toBeGreaterThanOrEqual(44);
          expect(btn.rect!.left).toBeGreaterThanOrEqual(item.card!.left - 0.5);
          expect(btn.rect!.right).toBeLessThanOrEqual(item.card!.right + 0.5);
        }
        expect(item.buttons[1].labelDisplay, `resume#${i + 1} 放弃动作文字在移动端应收起为图标钮`).toBe("hidden");
        expect(item.buttons[1].rect!.width, `resume#${i + 1} 放弃图标钮宽度须 ≥44px 触控底线`).toBeGreaterThanOrEqual(44);
        expect(item.buttons[1].rect!.width).toBeLessThanOrEqual(50);
        expect(item.buttons[0].rect!.width, `resume#${i + 1} 继续按钮宽度须 ≥44px`).toBeGreaterThanOrEqual(44);
      }
      expect(Math.round(m.pads[1].pad!.top), "第二条 resume 紧贴第一条，不再额外叠加空隙").toBeLessThanOrEqual(Math.round(m.pads[0].pad!.bottom) + 1);
      expect(m.todayLabel!.top, "390×844 首屏内应露出「今日任务」").toBeLessThan(300);
      expect(m.todayLabel!.bottom).toBeLessThanOrEqual(m.main!.bottom);
      expect(m.mainScrollTop).toBe(0);
      expect(m.scrollWidth).toBe(m.innerWidth);
      await mobileCtx.close();

      const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const desktop = await desktopCtx.newPage();
      await desktop.setContent(homeFixture(entryStyle, 1280, 788), { waitUntil: "load" });
      await desktop.waitForTimeout(80);
      const d = await desktop.evaluate(() => {
        const card = document.querySelector(".lv-resume") as HTMLElement;
        const label = card.querySelector(".lv-resume-discard-label") as HTMLElement;
        const cs = getComputedStyle(card);
        return {
          flexWrap: cs.flexWrap,
          paddingLeft: cs.paddingLeft,
          marginBottom: cs.marginBottom,
          discardLabelDisplay: getComputedStyle(label).display,
        };
      });
      expect(d.flexWrap, "桌面保持原 flex-wrap 布局").toBe("wrap");
      expect(d.paddingLeft).toBe("18px");
      expect(d.marginBottom).toBe("12px");
      expect(d.discardLabelDisplay).not.toBe("none");
      await desktopCtx.close();
    } finally {
      await browser.close();
    }
  });
});
