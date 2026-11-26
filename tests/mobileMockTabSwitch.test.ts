/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const { mountSpy, unmountSpy, mountedInstances } = vi.hoisted(() => {
  const instances: Array<{ target: HTMLElement; component: unknown }> = [];
  const mount = vi.fn((component: unknown, opts: { target: HTMLElement }) => {
    const marker = document.createElement("div");
    marker.className = "lv-shell";
    opts.target.appendChild(marker);
    const inst = { component, target: opts.target, marker };
    instances.push(inst);
    return inst;
  });
  const unmount = vi.fn((inst: any) => {
    inst?.marker?.remove?.();
  });
  return { mountSpy: mount, unmountSpy: unmount, mountedInstances: instances };
});

vi.mock("siyuan", () => {
  class AsyncDestroyMockDialog {
    element: HTMLElement;
    options: any;
    private destroyed = false;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      this.element.className = "b3-dialog";
      this.element.innerHTML = `
        <div class="b3-dialog__container">
          <div class="b3-dialog__header"><span class="b3-dialog__title">${options.title || ""}</span></div>
          <div class="b3-dialog__body"><div class="b3-dialog__content">${options.content || ""}</div></div>
        </div>
      `;
      document.body.appendChild(this.element);
    }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      // 真实 SiYuan Dialog.prototype.destroy 在 setTimeout 中异步移除 DOM 并触发 destroyCallback
      setTimeout(() => {
        this.element.remove();
        this.options?.destroyCallback?.();
      }, 15);
    }
  }

  class MockPlugin {
    name = "siyuan-exam";
    eventBus = { on: vi.fn(), off: vi.fn() };
    protyleSlash: any[] = [];
    addIcons = vi.fn();
    addTopBar = vi.fn();
    addTab = vi.fn();
    addCommand = vi.fn();
    getOpenedTab = vi.fn().mockReturnValue([]);
    openSetting = vi.fn();
    loadData = vi.fn().mockResolvedValue(null);
    saveData = vi.fn().mockResolvedValue(undefined);
  }

  class MockSetting {
    addItem() {}
  }

  return {
    Dialog: AsyncDestroyMockDialog,
    Plugin: MockPlugin,
    Setting: MockSetting,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    getFrontend: vi.fn().mockReturnValue("mobile"),
    adaptHotkey: vi.fn((k) => k),
  };
});

vi.mock("svelte", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    mount: mountSpy,
    unmount: unmountSpy,
  };
});

vi.mock("../src/ui/practice/PracticeTab.svelte", () => ({
  default: { name: "MockPracticeTab" },
}));
vi.mock("../src/ui/mock/MockTab.svelte", () => ({
  default: { name: "MockMockTab" },
}));
vi.mock("../src/ui/report/ReportTab.svelte", () => ({
  default: { name: "MockReportTab" },
}));

import LvExamPlugin from "../src/index";
import { lvSurfaceStack } from "../src/libs/lv-notice-kit";
import { armExamHistory, disarmExamHistory } from "../src/core/examHistoryGuard";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("移动端跨页签切换不白屏回归测试 (SiYuan 异步 Dialog.destroy)", () => {
  let plugin: LvExamPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    mountedInstances.length = 0;
    localStorage.clear();
    delete (window as any).__LV_LAUNCHPAD__;
    delete (window as any).__LV_OMNISEARCH__;
    delete (window as any).__LV_SURFACE_STACK__;

    plugin = new LvExamPlugin({} as any);
    plugin.i18n = {
      "tab.practice": "练习",
      "tab.mock": "模考场",
      "tab.report": "复盘报告",
    };
    plugin.name = "siyuan-exam";
    (plugin as any).isMobile = true;
    (plugin as any).appInitializing = false;
    (plugin as any).tier2Ready = true;
  });

  afterEach(async () => {
    disarmExamHistory();
    try {
      await plugin.onunload();
    } catch {
      /* ignore */
    }
    await sleep(30);
    document.body.innerHTML = "";
  });

  it("从首页练习弹窗切换进入模拟考场时，旧 Dialog 异步 destroyCallback 不得卸载新 MockTab 或清空浮层状态", async () => {
    plugin.openExamHome();
    await sleep(5);
    expect(mountSpy).toHaveBeenCalledTimes(1);

    // 用户从首页点击「进入全真模考场」或底栏「模考」
    plugin.openMock();
    await sleep(5);
    expect(mountSpy).toHaveBeenCalledTimes(2);

    // 等待旧 Practice Dialog 的异步 setTimeout(destroyCallback) 触发
    await sleep(40);

    const dialogs = document.querySelectorAll(".lv-exam-mobile-dialog");
    expect(dialogs.length).toBe(1);
    expect(dialogs[0].querySelector(".lv-exam-tab .lv-shell")).not.toBeNull();
    // 只应卸载旧的 PracticeTab（1 次），不得误卸载新挂载的 MockTab
    expect(unmountSpy).toHaveBeenCalledTimes(1);
    expect(lvSurfaceStack.top()?.id).toBe("lv-exam-mobile-dialog");

    // 再次聚焦模考应识别当前已打开 exam-mock（返回 true）而不是空白重建
    expect(plugin.openTabByType("exam-mock", "iconMock", "模考场")).toBe(true);

    // 正常关闭模考弹窗
    const closed = await plugin.closeMobileDialog();
    expect(closed).toBe(true);
    expect(unmountSpy).toHaveBeenCalledTimes(2);
    await sleep(30);
    expect(document.querySelectorAll(".lv-exam-mobile-dialog").length).toBe(0);
  });

  it("在长会话受保护状态下确认退出并切换模考时，新 MockTab 同样保持挂载", async () => {
    const dialogMod = await import("../src/libs/dialog");
    vi.spyOn(dialogMod, "confirmDialogSync").mockResolvedValue(true);

    plugin.openExamHome();
    await sleep(5);

    armExamHistory({
      isActive: () => true,
      onSaveDraft: vi.fn(),
      onExit: vi.fn(),
    });

    plugin.openMock();
    await sleep(50);

    const dialogs = document.querySelectorAll(".lv-exam-mobile-dialog");
    expect(dialogs.length).toBe(1);
    expect(dialogs[0].querySelector(".lv-exam-tab .lv-shell")).not.toBeNull();
    expect(unmountSpy).toHaveBeenCalledTimes(1);
    expect(plugin.openTabByType("exam-mock", "iconMock", "模考场")).toBe(true);
  });

  it("快速连续切换 Practice -> Mock -> Report 时仅保留最终目标页签且不重复挂载残留", async () => {
    plugin.openExamHome();
    plugin.openMock();
    plugin.openReport();
    await sleep(50);

    const dialogs = document.querySelectorAll(".lv-exam-mobile-dialog");
    expect(dialogs.length).toBe(1);
    expect(dialogs[0].querySelector(".lv-exam-tab .lv-shell")).not.toBeNull();
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(plugin.openTabByType("exam-report", "iconReport", "复盘报告")).toBe(true);
  });

  it("关闭练习弹窗后立即重开模拟考场，旧 Dialog 异步 destroyCallback 不得误卸新 MockTab", async () => {
    plugin.openExamHome();
    await sleep(5);
    expect(mountSpy).toHaveBeenCalledTimes(1);

    await plugin.closeMobileDialog();
    plugin.openMock();
    await sleep(40);

    const dialogs = document.querySelectorAll(".lv-exam-mobile-dialog");
    expect(dialogs.length).toBe(1);
    expect(dialogs[0].querySelector(".lv-exam-tab .lv-shell")).not.toBeNull();
    expect(mountSpy).toHaveBeenCalledTimes(2);
    expect(unmountSpy).toHaveBeenCalledTimes(1);
    expect(lvSurfaceStack.top()?.id).toBe("lv-exam-mobile-dialog");
    expect(plugin.openTabByType("exam-mock", "iconMock", "模考场")).toBe(true);
  });
});
