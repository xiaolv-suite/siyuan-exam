import { describe, it, expect, vi, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { shouldAutoFocusOnOpen } from "../src/libs/mobileFocusGuard";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("M-Exam 移动端自动聚焦守卫 + 作答栏安全区 + A2 实拍视觉缺陷回归", () => {
  it("shouldAutoFocusOnOpen：桌面放行，粗指针/窄视口返回 false", () => {
    const stub = (matcher: (q: string) => boolean) =>
      vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: matcher(q) }) });
    stub(() => false);
    expect(shouldAutoFocusOnOpen()).toBe(true);
    stub((q) => q.includes("pointer: coarse"));
    expect(shouldAutoFocusOnOpen()).toBe(false);
    stub((q) => q.includes("max-width: 680px"));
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
    const tab = read("src/ui/practice/PracticeTab.svelte");
    expect(tab).toMatch(/await tick\(\);\s*\n\s*if \(shouldAutoFocusOnOpen\(\)\) document\.getElementById\("lv-manual-stem"\)\?\.focus\(\);/);
    // kit 托管文件 lv-ui.ts 不单仓改动，lvxPromptDialog 由运行时守卫拦截（挂在 setupEarlyEcosystem，不占 index.ts 行数预算）
    const bridge = read("src/bootstrap/ecosystemBridge.ts");
    expect(bridge).toContain("plugin.disposer.add(installMobilePromptFocusGuard());");
    expect(read("src/libs/ui/lv-ui.ts")).not.toContain("shouldAutoFocusOnOpen");
    expect(read("src/index.ts").split("\n").length).toBeLessThan(400);
  });

  it("练习作答栏：≤430 置信度行允许换行，sticky 底部含 safe-area，模考速排底栏补安全区", () => {
    const session = read("src/ui/practice/PracticeSessionView.svelte");
    expect(session).toMatch(/@container lv-exam \(max-width: 430px\) \{\s*\n\s*\.lv-confidence-timer-row \{\s*\n\s*flex-wrap: wrap !important;/);
    expect(session).toMatch(/position: sticky;\s*\n\s*bottom: calc\(10px \+ env\(safe-area-inset-bottom, 0px\)\);/);
    const mock = read("src/ui/mock/MockTab.svelte");
    expect(mock).toContain("padding-bottom:max(10px, env(safe-area-inset-bottom, 0px))");
  });

  it("BankManager 窄屏：CTA 按内容宽度换行不截断、分类 pill 换行不裁切、工具条不溢出", () => {
    const banks = read("src/ui/practice/BankManagerView.svelte");
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \{\s*\n\s*display: flex;\s*\n\s*flex-wrap: wrap;/);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \.lv-btn \{[^}]*min-width: max-content;/s);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cta-group \.lv-btn > span \{[^}]*overflow: visible;\s*\n\s*text-overflow: clip;/s);
    expect(banks).toMatch(/\.lv-bm-page \.lv-bm-cat-pills \{[^}]*flex-wrap: wrap;[^}]*overflow-x: auto;[^}]*scrollbar-width: none;/s);
    const mobileBlock = banks.slice(banks.indexOf("@media (max-width: 640px)"));
    expect(mobileBlock).not.toContain("mask-image");
    expect(mobileBlock).toMatch(/\.lv-bm-sort-select \{[^}]*min-width: 0;/s);
  });

  it("Recite 头部换行、Wrongbook 窄屏去重、顶栏题库名可省略", () => {
    const recite = read("src/ui/practice/ReciteStudioView.svelte");
    expect(recite).toMatch(/\.lv-recite-head \{\s*\n\s*flex-wrap: wrap !important;/);
    expect(recite).toMatch(/\.lv-recite-head-main \{\s*\n\s*min-width: 0 !important;\s*\n\s*flex: 1 1 100%;/);
    expect(recite).toMatch(/\.lv-recite-dock \{\s*\n\s*flex: 1 1 100%;\s*\n\s*max-width: 100%;\s*\n\s*flex-wrap: wrap;/);
    const wb = read("src/ui/practice/WrongbookStudioView.svelte");
    expect(wb).toMatch(/@container lv-exam \(max-width: 680px\) \{\s*\n\s*\.lv-wb-progress-card > \.lv-wb-progress-title,/);
    expect(wb).toContain("lv-wb-progress-card");
    const topbar = read("src/ui/practice/PracticeTopBar.svelte");
    expect(topbar).toContain("lv-topbar-bank-chip-text");
    const scss = read("src/index.scss");
    expect(scss).toMatch(/\.lv-topbar-bank-chip-text \{[^}]*text-overflow: ellipsis;/s);
  });
});
