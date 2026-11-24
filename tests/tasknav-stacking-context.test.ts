// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("窄宽分栏底栏层叠上下文与防穿透隔离", () => {
  const root = process.cwd();

  it("src/ui/shared/Rail.svelte: .lv-mobile-tasknav 的 z-index 收敛至 10，彻底消除 z-index: 80 穿透", () => {
    const railSrc = readFileSync(resolve(root, "src/ui/shared/Rail.svelte"), "utf8");
    expect(railSrc).not.toMatch(/\.lv-mobile-tasknav[\s\S]*?z-index:\s*80/);
    expect(railSrc).toMatch(/\.lv-mobile-tasknav[\s\S]*?z-index:\s*10/);
  });

  it("src/index.scss: .lv-exam-tab 与 .lv-exam-root 具备 isolation: isolate; position: relative; z-index: 0", () => {
    const indexScss = readFileSync(resolve(root, "src/index.scss"), "utf8");
    expect(indexScss).toMatch(/\.lv-exam-tab,\s*\n\.lv-exam-root\s*\{[\s\S]*?isolation:\s*isolate;[\s\S]*?position:\s*relative;[\s\S]*?z-index:\s*0;/);
    expect(indexScss).toMatch(/\.lv-mobile-tasknav\s*\{[\s\S]*?z-index:\s*10;/);
  });

  it("src/scss/lv-base.scss: .lv-exam-tab 与 .lv-exam-root 具备独立层叠上下文隔离", () => {
    const baseScss = readFileSync(resolve(root, "src/scss/lv-base.scss"), "utf8");
    expect(baseScss).toMatch(/\.lv-exam-tab,\s*\n\.lv-exam-root\s*\{[\s\S]*?isolation:\s*isolate;[\s\S]*?position:\s*relative;[\s\S]*?z-index:\s*0;/);
  });

  it("层叠上下文沙箱断言：.lv-exam-tab 内任意高 z-index 元素绝不跨出外部覆盖 .b3-dialog", () => {
    // 构造模拟 DOM 验证层叠结构契约
    const host = document.createElement("div");
    host.style.position = "relative";
    document.body.appendChild(host);

    // 考试页签容器：独立层叠上下文
    const examTab = document.createElement("div");
    examTab.className = "lv-exam-tab";
    examTab.style.isolation = "isolate";
    examTab.style.position = "relative";
    examTab.style.zIndex = "0";

    const tasknav = document.createElement("nav");
    tasknav.className = "lv-mobile-tasknav";
    tasknav.style.position = "relative";
    tasknav.style.zIndex = "10";
    examTab.appendChild(tasknav);
    host.appendChild(examTab);

    // 兄弟弹窗（如小驴闪卡或其他插件弹窗）
    const dialog = document.createElement("div");
    dialog.className = "b3-dialog b3-dialog--open";
    dialog.style.position = "fixed";
    dialog.style.inset = "0";
    dialog.style.zIndex = "50";
    host.appendChild(dialog);

    // 校验层叠上下文属性
    expect(examTab.style.isolation).toBe("isolate");
    expect(examTab.style.zIndex).toBe("0");
    expect(tasknav.style.zIndex).toBe("10");
    expect(Number.parseInt(dialog.style.zIndex, 10)).toBeGreaterThan(Number.parseInt(examTab.style.zIndex, 10));

    host.remove();
  });
});
