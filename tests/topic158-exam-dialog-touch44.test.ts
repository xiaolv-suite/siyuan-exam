/**
 * @vitest-environment jsdom
 * topic#158 12.34 验收 warn 修复：
 * 1) 考试确认/退出框动作按钮在触控/窄屏下 ≥44×44，且选择器优先级压过基线 38px!important；
 * 2) Esc（含宿主全局 Esc destroy 路径）关闭确认框后焦点回到打开前触发元素，取消/确认路径同样保持。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as sass from "sass";
import { confirmDialogSync } from "../src/libs/dialog";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

const { dialogInstances } = vi.hoisted(() => ({
  dialogInstances: [] as any[],
}));

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    options: any;
    destroy: ReturnType<typeof vi.fn>;
    private destroyed = false;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      this.element.className = "b3-dialog b3-dialog--open";
      this.element.innerHTML = `<div class="b3-dialog__scrim"></div><div class="b3-dialog__container"><div class="b3-dialog__header"></div>${options.content ?? ""}</div>`;
      document.body.appendChild(this.element);
      this.destroy = vi.fn(() => {
        if (this.destroyed) return;
        this.destroyed = true;
        setTimeout(() => {
          this.element.remove();
          this.options?.destroyCallback?.();
        }, 0);
      });
      dialogInstances.push(this);
    }
  }
  class MockPlugin {}
  class MockSetting {}
  return {
    Dialog: MockDialog,
    Plugin: MockPlugin,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (k: string) => k,
    showMessage: vi.fn(),
    openTab: vi.fn(),
    openMobileFileById: vi.fn(),
    fetchSyncPost: vi.fn(async () => ({code: 0, msg: "", data: {}})),
  };
});

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

async function expectFocus(target: HTMLElement): Promise<void> {
  for (let i = 0; i < 50 && document.activeElement !== target; i++) await wait(10);
  expect(document.activeElement).toBe(target);
}

function makeOpener(label = "放弃本次练习"): HTMLButtonElement {
  const opener = document.createElement("button");
  opener.type = "button";
  opener.textContent = label;
  document.body.appendChild(opener);
  opener.focus();
  return opener;
}

function openConfirmDialog() {
  return confirmDialogSync({
    title: "放弃本次练习？",
    content: "将清空本次未完成练习的草稿与进度，且无法恢复；已提交的作答记录不受影响。",
    confirmText: "放弃",
    cancelText: "继续做题",
    dialogClass: "lv-exam-exit-dialog",
  });
}

describe("topic#158 考试确认框触控 ≥44px（静态 CSS 契约）", () => {
  it("触控/窄屏规则 scope 到考试 confirm/exit 框，min-height/min-width 44!important 且优先级覆盖 38px 基线", () => {
    const expanded = sass.compile(path.join(ROOT, "src/index.scss"), {style: "expanded"}).css;
    const base38 = expanded.indexOf("min-height: 38px !important");
    const mediaQuery = "@media (max-width: 680px), (pointer: coarse)";
    const mediaStart = expanded.lastIndexOf(mediaQuery);
    expect(base38).toBeGreaterThan(-1);
    expect(mediaStart).toBeGreaterThan(base38);
    const tail = expanded.slice(mediaStart);
    const match = tail.match(
      /\.b3-dialog\.lv-exam-dialog-host\.lv-exam-confirm-host:not\(\.lv-exam-setting-dialog\)\s+\.b3-dialog__container\.lv-exam-dialog\.lv-exam-confirm-dialog\s+\.b3-dialog__action button,\s*\.b3-dialog\.lv-exam-dialog-host:not\(\.lv-exam-mobile-dialog\):not\(\.lv-exam-setting-dialog\)\s+\.b3-dialog__container\.lv-exam-exit-dialog\s+\.b3-dialog__action button\s*\{([^}]*)\}/,
    );
    expect(match, "缺少考试确认框触控 44px 规则").not.toBeNull();
    expect(match![1]).toMatch(/min-width:\s*44px\s*!important/);
    expect(match![1]).toMatch(/min-height:\s*44px\s*!important/);
    // 选择器 8 个 class/伪类 + button（0,8,1）严格高于基线规则（0,7,1），且后置覆盖。
    const selector = match![0].slice(0, match![0].indexOf("{"));
    expect((selector.match(/\./g) || []).length).toBeGreaterThanOrEqual(8);
    expect(selector).toContain(".lv-exam-confirm-dialog");
    expect(selector).toContain(".lv-exam-exit-dialog");
    // 基线 38px 桌面规则仍保留（桌面紧凑外观不变）。
    expect(expanded).toMatch(/\.b3-dialog__action button\s*\{[^}]*min-height:\s*38px\s*!important/);
  });

  it("确认框构造时挂 lv-exam-confirm-host / lv-exam-confirm-dialog / lv-exam-exit-dialog 类，宿主全局弹窗不受规则影响", () => {
    const dialogSrc = read("src/libs/dialog.ts");
    expect(dialogSrc).toContain('"lv-exam-confirm-host"');
    expect(dialogSrc).toContain('"lv-exam-exit-dialog-host"');
    expect(dialogSrc).toContain('container?.classList.add("lv-exam-dialog", "lv-exam-confirm-dialog")');
    const css = read("src/index.scss");
    const ruleBlock = css.slice(css.lastIndexOf("@media (max-width: 680px), (pointer: coarse)"));
    expect(ruleBlock).toContain(".b3-dialog.lv-exam-dialog-host.lv-exam-confirm-host");
    expect(ruleBlock.replace(/\s+/g, " ")).toMatch(/^@media \(max-width: 680px\), \(pointer: coarse\) \{ \.b3-dialog\.lv-exam-dialog-host/);
  });
});

describe("topic#158 考试确认框 Esc / 关闭焦点返回", () => {
  beforeEach(() => {
    dialogInstances.length = 0;
    document.body.innerHTML = "";
  });

  it("Esc 关闭确认框：取消结果并恢复打开前触发元素焦点", async () => {
    const opener = makeOpener("放弃本次练习");
    const pending = openConfirmDialog();
    expect(dialogInstances).toHaveLength(1);
    const dialogEl = dialogInstances[0].element as HTMLElement;
    expect(dialogEl.classList.contains("lv-exam-confirm-host")).toBe(true);
    expect(dialogEl.classList.contains("lv-exam-exit-dialog-host")).toBe(true);
    const cancelBtn = dialogEl.querySelector<HTMLButtonElement>(".b3-dialog__action .b3-button--cancel")!;
    expect(cancelBtn).not.toBeNull();
    cancelBtn.focus();
    const ev = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true});
    cancelBtn.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    await expect(pending).resolves.toBe(false);
    await expectFocus(opener);
  });

  it("宿主全局 Esc 直接 destroy（绕过按钮/键盘处理）也恢复触发焦点", async () => {
    const opener = makeOpener("放弃本次背诵");
    const pending = openConfirmDialog();
    const instance = dialogInstances[0];
    const confirmBtn = instance.element.querySelector<HTMLButtonElement>(".b3-dialog__action .b3-button--text")!;
    confirmBtn.focus();
    instance.destroy();
    await expect(pending).resolves.toBe(false);
    await expectFocus(opener);
  });

  it("teardown 后定时器触发不抛 ReferenceError：调度时捕获 document，回调不再引用已卸载的全局 document", async () => {
    vi.useFakeTimers();
    const originalDocDesc = Object.getOwnPropertyDescriptor(globalThis, "document");
    try {
      const opener = makeOpener("teardown 回归");
      const pending = openConfirmDialog();
      const instance = dialogInstances[0];
      const confirmBtn = instance.element.querySelector<HTMLButtonElement>(".b3-dialog__action .b3-button--text")!;
      confirmBtn.focus();
      instance.destroy();
      // 运行 mock destroy 的 setTimeout(0)：移除节点并触发 destroyCallback，从而调度焦点恢复定时器。
      vi.advanceTimersToNextTimer();
      expect(vi.getTimerCount()).toBe(1);
      // 模拟 jsdom/vitest teardown 卸载全局 document；焦点恢复定时器仍未触发。
      const teardownDoc = globalThis.document;
      Object.defineProperty(globalThis, "document", {value: undefined, configurable: true, writable: true});
      expect(() => vi.advanceTimersToNextTimer()).not.toThrow();
      expect(opener.isConnected).toBe(true);
      expect(teardownDoc.activeElement).toBe(opener);
      await expect(pending).resolves.toBe(false);
    } finally {
      if (originalDocDesc) Object.defineProperty(globalThis, "document", originalDocDesc);
      else delete (globalThis as any).document;
      vi.useRealTimers();
    }
  });

  it("取消按钮点击路径与确认路径保持焦点返回，IME 组合态 Esc 不关闭", async () => {
    const opener = makeOpener();
    const pending = openConfirmDialog();
    const instance = dialogInstances[0];
    const cancelBtn = instance.element.querySelector<HTMLButtonElement>(".b3-dialog__action .b3-button--cancel")!;
    cancelBtn.focus();
    const imeEsc = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true, isComposing: true});
    cancelBtn.dispatchEvent(imeEsc);
    expect(imeEsc.defaultPrevented).toBe(false);
    expect(instance.destroy).not.toHaveBeenCalled();
    cancelBtn.click();
    await expect(pending).resolves.toBe(false);
    await expectFocus(opener);

    const opener2 = makeOpener("确认入口");
    const pending2 = openConfirmDialog();
    const instance2 = dialogInstances[1];
    instance2.element.querySelector<HTMLButtonElement>(".b3-dialog__action .b3-button--text")!.click();
    await expect(pending2).resolves.toBe(true);
    await expectFocus(opener2);
  });
});
