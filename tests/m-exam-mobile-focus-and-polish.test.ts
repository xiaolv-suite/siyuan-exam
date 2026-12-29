// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import * as fs from "node:fs";
import * as path from "node:path";
import { shouldAutoFocusOnOpen, installMobilePromptFocusGuard } from "../src/libs/mobileFocusGuard";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

const originalMatchMedia = typeof window !== "undefined" ? window.matchMedia : undefined;
const setMatchMedia = (matcher: (q: string) => boolean) => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({ matches: matcher(q), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } }),
  });
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (typeof window !== "undefined") {
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
    } else {
      // jsdom 默认无 matchMedia：恢复为缺失，避免污染其它测试
      delete (window as unknown as Record<string, unknown>).matchMedia;
    }
  }
});

describe("M-Exam 移动端自动聚焦守卫 + 作答栏安全区 + A2 实拍视觉缺陷回归", () => {
  it("shouldAutoFocusOnOpen：桌面放行，粗指针/窄视口返回 false", () => {
    setMatchMedia(() => false);
    expect(shouldAutoFocusOnOpen()).toBe(true);
    setMatchMedia((q) => q.includes("pointer: coarse"));
    expect(shouldAutoFocusOnOpen()).toBe(false);
    setMatchMedia((q) => q.includes("max-width: 680px"));
    expect(shouldAutoFocusOnOpen()).toBe(false);
  });

  it("Palette / inputDialog / 保存后回焦均接入移动端守卫，显式点击仍可聚焦", () => {
    const palette = read("src/ui/shared/Palette.svelte");
    expect(palette).toContain('import { shouldAutoFocusOnOpen } from "@/libs/mobileFocusGuard";');
    expect(palette).toMatch(/tabindex="-1"/);
    expect(palette).toMatch(/if \(shouldAutoFocusOnOpen\(\)\) inputEl\?\.focus\(\);\s*\n\s*else panelEl\?\.focus\(\{ preventScroll: true \}\);/);
    const dialog = read("src/libs/dialog.ts");
    expect(dialog).toContain('import { shouldAutoFocusOnOpen } from "./mobileFocusGuard";');
    expect(dialog).toMatch(/if \(shouldAutoFocusOnOpen\(\)\) \{\s*\n\s*field\?\.focus\(\);/);
    expect(dialog).toMatch(/const container = target\.closest<HTMLElement>\("\.b3-dialog__container"\)/);
    const manual = read("src/ui/practice/ManualStudioView.svelte");
    expect(manual).toMatch(/focusStem: \(\) => \{\s*\n\s*if \(shouldAutoFocusOnOpen\(\)\) document\.getElementById\("lv-manual-stem"\)\?\.focus\(\);/);
    const tab = readPracticeSource();
    expect(tab).toMatch(/await tick\(\);\s*\n\s*if \(shouldAutoFocusOnOpen\(\)\) document\.getElementById\("lv-manual-stem"\)\?\.focus\(\);/);
    // kit 托管文件 lv-ui.ts 不单仓改动，lvxPromptDialog 由运行时守卫拦截（挂在 setupEarlyEcosystem，不占 index.ts 行数预算）
    const bridge = read("src/bootstrap/ecosystemBridge.ts");
    expect(bridge).toContain("plugin.disposer.add(installMobilePromptFocusGuard());");
    expect(read("src/libs/ui/lv-ui.ts")).not.toContain("shouldAutoFocusOnOpen");
    expect(read("src/index.ts").split("\n").length).toBeLessThan(400);
  });

  it("练习作答栏：两行网格防 1/1 与单选题撞叠，≤430 置信度行换行，sticky 底部不重复安全区", () => {
    const session = read("src/ui/practice/PracticeSessionView.svelte");
    expect(session).toMatch(/grid-template-areas:\s*\n\s*"exit prog prog"\s*\n\s*"qtype \. tools";/);
    expect(session).toMatch(/\.lv-session-prog-wrap \{\s*\n\s*grid-area: prog;/);
    expect(session).toMatch(/\.lv-session-qtype \{\s*\n\s*grid-area: qtype;/);
    expect(session).toMatch(/\.lv-session-tools-toggle \{\s*\n\s*grid-area: tools;/);
    expect(session).toMatch(/@container lv-exam \(max-width: 430px\) \{\s*\n\s*\.lv-confidence-timer-row \{\s*\n\s*flex-wrap: wrap !important;/);
    expect(session).toMatch(/position: sticky;\s*\n\s*bottom: 10px;/);
    expect(session).not.toContain("bottom: calc(10px + env(safe-area-inset-bottom, 0px))");
    const mock = read("src/ui/mock/MockTab.svelte");
    expect(mock).not.toContain("padding-bottom:max(10px, env(safe-area-inset-bottom, 0px))");
  });

  it("BankManager 窄屏：CTA 换行不截断、分类 pill 换行不裁切、分段按钮 ≥44 宽、≤330 排序独占一行", () => {
    const banks = read("src/ui/practice/BankManagerView.svelte");
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \{\s*\n\s*display: flex;\s*\n\s*flex-wrap: wrap;/);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \.lv-btn \{[^}]*min-width: max-content;[\s\S]*?padding: 0 4px;/s);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \.lv-btn > span \{[^}]*overflow: visible;\s*\n\s*text-overflow: clip;/s);
    const pillsBlock = /\.lv-bm-page \.lv-bm-cat-pills \{([^}]*)\}/s.exec(banks)?.[1] ?? "";
    expect(pillsBlock).toMatch(/flex-wrap: wrap;/);
    expect(pillsBlock).not.toMatch(/overflow-x:\s*auto/);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-toolbar-right \.lv-bm-seg-btn \{[^}]*min-width: var\(--lv-m-hit\);/s);
    expect(banks).toContain("@media (max-width: 330px)");
    expect(banks).toMatch(/@media \(max-width: 330px\) \{[\s\S]*?\.lv-bm-sort-select \{[^}]*min-width: 96px;/);
  });

  it("Recite 头部/伴读坞/提示按钮、Wrongbook 窄屏去重、顶栏题库名可省略", () => {
    const recite = read("src/ui/practice/ReciteStudioView.svelte");
    expect(recite).toMatch(/\.lv-recite-head \{\s*\n\s*flex-wrap: wrap !important;/);
    expect(recite).toMatch(/\.lv-recite-head-main \{\s*\n\s*min-width: 0 !important;\s*\n\s*flex: 1 1 100%;/);
    expect(recite).toMatch(/\.lv-recite-dock \{\s*\n\s*flex: 1 1 100%;\s*\n\s*max-width: 100%;\s*\n\s*flex-wrap: wrap;/);
    expect(recite).toMatch(/\.lv-recite-dock \{[^}]*gap: 6px 2px;/s);
    expect(recite).toMatch(/\.lv-recite-dock \.lv-chip \{[^}]*padding: 2px 3px;/s);
    expect(recite).toContain('class="lv-row lv-recite-hint-row"');
    expect(recite).toContain('class="lv-chip lv-recite-hint-btn"');
    expect(recite).toMatch(/\.lv-recite-hint-btn \{[^}]*padding: 8px 12px !important;[^}]*white-space: normal;/s);
    const wb = read("src/ui/practice/WrongbookStudioView.svelte");
    expect(wb).toMatch(/@container lv-exam \(max-width: 680px\) \{\s*\n\s*\.lv-wb-progress-card > \.lv-wb-progress-title,\s*\n\s*\.lv-wb-progress-card > \.lv-wb-progress-head \{/);
    expect(wb).toContain("metrics-bar 在 shell-grid 上方");
    const topbar = read("src/ui/practice/PracticeTopBar.svelte");
    expect(topbar).toContain("lv-topbar-bank-chip-text");
    const scss = read("src/index.scss");
    expect(scss).toMatch(/\.lv-topbar-bank-chip-text \{[^}]*text-overflow: ellipsis;/s);
  });
});

describe("installMobilePromptFocusGuard 运行时（jsdom）", () => {
  let dispose: (() => void) | null = null;
  const dialogs: HTMLElement[] = [];
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  const makeDialog = () => {
    const mask = document.createElement("div");
    mask.className = "b3-dialog__container lvx-prompt-dialog";
    mask.setAttribute("role", "dialog");
    const input = document.createElement("input");
    input.type = "text";
    mask.appendChild(input);
    document.body.appendChild(mask);
    dialogs.push(mask);
    return { mask, input };
  };

  beforeEach(() => {
    setMatchMedia((q) => q.includes("max-width: 680px"));
  });

  afterEach(() => {
    dispose?.();
    dispose = null;
    while (dialogs.length) dialogs.pop()?.remove();
  });

  it("刚插入窗口内程序聚焦弹回容器；Tab / Shift+Tab / mousedown / 合成 click 放行", async () => {
    dispose = installMobilePromptFocusGuard(document);

    const auto = makeDialog();
    await flush();
    auto.input.focus();
    expect(document.activeElement).toBe(auto.mask);

    const tab = makeDialog();
    await flush();
    tab.mask.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    tab.input.focus();
    expect(document.activeElement).toBe(tab.input);

    const shiftTab = makeDialog();
    await flush();
    shiftTab.mask.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    shiftTab.input.focus();
    expect(document.activeElement).toBe(shiftTab.input);

    const mouse = makeDialog();
    await flush();
    mouse.mask.focus();
    mouse.input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    mouse.input.focus();
    expect(document.activeElement).toBe(mouse.input);

    const synthetic = makeDialog();
    await flush();
    synthetic.mask.focus();
    synthetic.input.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    synthetic.input.focus();
    expect(document.activeElement).toBe(synthetic.input);
  });

  it("弹窗外手势不放行；>800ms 慢点按/窗口过期后放行；桌面端不拦截", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    dispose = installMobilePromptFocusGuard(document);

    const outside = makeDialog();
    await flush();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    outside.input.focus();
    expect(document.activeElement).toBe(outside.mask);

    const slow = makeDialog();
    await flush();
    now += 900;
    slow.mask.focus();
    slow.input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    slow.input.focus();
    expect(document.activeElement).toBe(slow.input);

    // 无手势但已过短窗口（慢交互/辅助技术）也放行
    const late = makeDialog();
    await flush();
    now += 900;
    late.mask.focus();
    late.input.focus();
    expect(document.activeElement).toBe(late.input);

    // 桌面粗指针不匹配时不拦截
    setMatchMedia(() => false);
    const desktop = makeDialog();
    await flush();
    desktop.input.focus();
    expect(document.activeElement).toBe(desktop.input);
  });

  it("disposer 注销后不再拦截", async () => {
    dispose = installMobilePromptFocusGuard(document);
    dispose();
    dispose = null;
    const dialog = makeDialog();
    await flush();
    dialog.input.focus();
    expect(document.activeElement).toBe(dialog.input);
  });
});
