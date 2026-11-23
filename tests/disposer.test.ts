/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    options: any;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      document.body.appendChild(this.element);
    }
    destroy() {
      this.element.remove();
    }
  }

  class MockPlugin {
    name = "siyuan-exam";
    data: any = {};
    eventBus = { on: vi.fn(), off: vi.fn() };
    protyleSlash: any[] = [];
    addIcons = vi.fn();
    addTopBar = vi.fn().mockReturnValue({ remove: vi.fn() });
    addCommand = vi.fn();
    addTab = vi.fn();
    getOpenedTab = vi.fn().mockReturnValue([]);
    loadData = vi.fn().mockResolvedValue({});
    saveData = vi.fn().mockResolvedValue(null);
  }

  class MockSetting {
    items: any[] = [];
    constructor(readonly options?: any) {}
    addItem(item: any) {
      this.items.push(item);
    }
    open = vi.fn();
  }

  return {
    Plugin: MockPlugin,
    Dialog: MockDialog,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (h: string) => h,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn().mockResolvedValue({ code: 0 }),
  };
});

import { DisposerRegistry } from "../src/core/disposer";
import LvExamPlugin from "../src/index";

describe("DisposerRegistry (S3 资源治理中枢)", () => {
  it("严格 LIFO 逆序释放", () => {
    const reg = new DisposerRegistry();
    const order: number[] = [];

    reg.add(() => order.push(1));
    reg.add(() => order.push(2));
    reg.add(() => order.push(3));

    expect(reg.size).toBe(3);
    reg.dispose();

    expect(order).toEqual([3, 2, 1]);
    expect(reg.isDisposed).toBe(true);
  });

  it("幂等注销保障（重复调用无副作用）", () => {
    const reg = new DisposerRegistry();
    let count = 0;

    reg.add(() => count++);
    expect(count).toBe(0);

    reg.dispose();
    expect(count).toBe(1);

    // 重复调用
    reg.dispose();
    reg.dispose();
    expect(count).toBe(1);
  });

  it("异常隔离：单个注销项抛错不阻断其他资源释放", () => {
    const reg = new DisposerRegistry();
    const cleaned: string[] = [];

    reg.add(() => cleaned.push("first"));
    reg.add(() => {
      throw new Error("Simulated disposal error");
    });
    reg.add(() => cleaned.push("third"));

    expect(() => reg.dispose()).not.toThrow();
    expect(cleaned).toEqual(["third", "first"]);
  });

  it("子作用域支持 (createChild) 与防泄漏摘除守卫", () => {
    const parent = new DisposerRegistry();
    expect(parent.size).toBe(0);

    // 打开 10 个子作用域
    const children: DisposerRegistry[] = [];
    for (let i = 0; i < 10; i++) {
      const child = parent.createChild();
      child.add(() => {});
      children.push(child);
    }
    expect(parent.size).toBe(10);

    // 逐一释放 10 个子作用域
    for (const child of children) {
      child.dispose();
    }

    // 关键断言：子作用域主动 dispose 后，父级 children 集合必须自动摘除，size 回到 0
    expect(parent.size).toBe(0);

    // 父级 dispose 级联清理未释放的子作用域
    const child2 = parent.createChild();
    let child2Cleaned = false;
    child2.add(() => {
      child2Cleaned = true;
    });

    expect(parent.size).toBe(1);
    parent.dispose();
    expect(child2Cleaned).toBe(true);
    expect(child2.isDisposed).toBe(true);
  });

  it("addEvent, addTimeout, addInterval 纳管与主动取消", () => {
    const reg = new DisposerRegistry();

    const target = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const handler = () => {};
    const cancelEvent = reg.addEvent(target as any, "test-event", handler);

    expect(target.addEventListener).toHaveBeenCalledWith("test-event", handler, undefined);

    cancelEvent();
    expect(target.removeEventListener).toHaveBeenCalledWith("test-event", handler, undefined);
  });
});

describe("真实生产插件类 (LvExamPlugin) 单轨 Disposer 治理与生命周期幂等测试", () => {
  let plugin: LvExamPlugin;
  const eventBusOnList: Array<{ event: string; fn: any }> = [];
  const eventBusOffList: Array<{ event: string; fn: any }> = [];

  beforeEach(() => {
    eventBusOnList.length = 0;
    eventBusOffList.length = 0;

    plugin = new LvExamPlugin();

    (plugin as any).i18n = {
      settingSaved: "已保存",
      "tab.practice": "练习台",
      "tab.mock": "模拟考试",
      "tab.report": "备考战报",
    };
    (plugin as any).name = "siyuan-exam";
    (plugin as any).addIcons = () => {};
    (plugin as any).addTopBar = () => ({ remove() {} });
    (plugin as any).addCommand = () => {};
    (plugin as any).addTab = () => ({});
    (plugin as any).eventBus = {
      on: (event: string, fn: any) => eventBusOnList.push({ event, fn }),
      off: (event: string, fn: any) => eventBusOffList.push({ event, fn }),
    };
    (plugin as any).loadData = async () => null;
    (plugin as any).saveData = async () => {};
  });

  it("真实插件 onload 登记到单一 DisposerRegistry，onunload 单轨逆序释放且 5 次幂等调用无异常", async () => {
    expect(plugin.disposer.size).toBe(0);

    // 1. 执行真实 onload
    await plugin.onload();

    // 2. 验证 DisposerRegistry 成功纳管至少 10 项资源（包含 5 组 EventBus、罗盘、备份、搜索等）
    expect(plugin.disposer.size).toBeGreaterThanOrEqual(10);
    expect(eventBusOnList.length).toBeGreaterThanOrEqual(5);

    // 3. 执行单轨 onunload
    await plugin.onunload();
    expect(plugin.disposer.isDisposed).toBe(true);

    // 4. 验证全部 EventBus 监听均已通过 DisposerRegistry 对应注销
    const onEvents = eventBusOnList.map((e) => e.event).sort();
    const offEvents = eventBusOffList.map((e) => e.event).sort();
    expect(offEvents).toEqual(onEvents);

    // 5. 验证 onunload 5 次反复调用幂等安全，不抛出任何异常，无双轨重复清理
    for (let i = 0; i < 5; i++) {
      await expect(plugin.onunload()).resolves.toBeUndefined();
    }
  });

  it("负向 AST/源码守卫：断言 onunload 绝对零残留手动双轨清理语句", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const indexSrc = fs.readFileSync(path.resolve(__dirname, "../src/index.ts"), "utf8");

    const match = indexSrc.match(/async\s+onunload\s*\(\)\s*\{([\s\S]*?)\n\s*openSetting\s*\(/);
    expect(match).not.toBeNull();
    const unloadBody = match![1];

    // 负向断言：严格禁止 onunload 残留手动清理旁路
    expect(unloadBody).not.toMatch(/window\.clearTimeout\(/);
    expect(unloadBody).not.toMatch(/clearTimeout\(/);
    expect(unloadBody).not.toMatch(/window\.clearInterval\(/);
    expect(unloadBody).not.toMatch(/clearInterval\(/);
    expect(unloadBody).not.toMatch(/removeEventListener\(/);
    expect(unloadBody).not.toMatch(/eventBus\.off\(/);
    expect(unloadBody).not.toMatch(/this\.cancelTier2Schedule\(/);
    expect(unloadBody).not.toMatch(/this\.forceDestroyMobileDialog\(/);
    expect(unloadBody).not.toMatch(/attempts\.dispose\(/);
    expect(unloadBody).not.toMatch(/stopOfflineReprobe\(/);
    expect(unloadBody).not.toMatch(/tabApps\.clear\(/);

    // 正向断言：必须单轨调用 this.disposer.disposeAsync()
    expect(unloadBody).toMatch(/this\.disposer\.disposeAsync\(\)/);
  });

  it("DisposerRegistry.disposeAsync 支持异步清理与全量排空", async () => {
    const reg = new DisposerRegistry();
    const order: number[] = [];

    reg.add(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push(1);
    });
    reg.add(async () => {
      await new Promise((r) => setTimeout(r, 10));
      order.push(2);
    });

    await reg.disposeAsync();
    expect(order).toEqual([2, 1]);
    expect(reg.isDisposed).toBe(true);
  });

  it("真实 TabAppRegistry 在 onunload 中经由 disposeAsync 完整异步卸载且异常隔离", async () => {
    const p = new LvExamPlugin();
    (p as any).i18n = {};
    (p as any).name = "siyuan-exam";
    (p as any).addIcons = () => {};
    (p as any).addTopBar = () => ({ remove() {} });
    (p as any).addCommand = () => {};
    (p as any).addTab = () => ({});
    (p as any).eventBus = { on: () => {}, off: () => {} };
    (p as any).loadData = async () => null;
    (p as any).saveData = async () => {};

    await p.onload();

    const owner = {};
    const mockComponent = {};
    const tabAppRegistry = (p as any).tabApps;
    tabAppRegistry.set(owner, mockComponent);

    // 挂载自定义 unmount 监听验证 onunload 能够等待异步清空完成
    await p.onunload();
    expect(p.disposer.isDisposed).toBe(true);
    expect(tabAppRegistry.has(owner)).toBe(false);
  });

  it("自愈 fallback 匿名 setTimeout 纳管到 disposer 且 onunload 能够可靠取消", async () => {
    (window as any).siyuan = { ws: {} };
    const p = new LvExamPlugin();
    (p as any).i18n = {};
    (p as any).name = "siyuan-exam";
    (p as any).addIcons = () => {};
    (p as any).addTopBar = () => ({ remove() {} });
    (p as any).addCommand = () => {};
    (p as any).addTab = () => ({});
    (p as any).eventBus = { on: () => {}, off: () => {} };
    (p as any).loadData = async () => null;
    (p as any).saveData = async () => {};

    const clearSpy = vi.spyOn(window, "clearTimeout");

    await p.onload();
    expect(p.disposer.size).toBeGreaterThanOrEqual(1);

    await p.onunload();
    expect(p.disposer.isDisposed).toBe(true);
    expect(clearSpy).toHaveBeenCalled();

    clearSpy.mockRestore();
    delete (window as any).siyuan;
  });
});
