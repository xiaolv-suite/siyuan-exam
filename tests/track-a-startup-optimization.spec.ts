/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    options: any;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      this.element.className = "b3-dialog";
      this.element.innerHTML = `
        <div class="b3-dialog__container">
          <div class="b3-dialog__header"><span class="b3-dialog__title">${options.title || ""}</span></div>
          <div class="b3-dialog__content">${options.content || ""}</div>
        </div>
      `;
      document.body.appendChild(this.element);
    }
    destroy() {
      if (this.options?.destroyCallback) {
        this.options.destroyCallback();
      }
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
    addItem(item: any) { this.items.push(item); }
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

import fs from "node:fs";
import path from "node:path";
import LvExamPlugin from "../src/index";
import { ExamApp } from "../src/app";
import {
  TIER1_STORE_KEYS,
  TIER2_STORE_KEYS,
  ALL_STORE_KEYS,
  BANK_REGISTRY_KEY,
  WRONG_REASON_KEY,
} from "../src/constants";
import { KernelApiClient } from "../src/kernel/client";

describe("轨道 A 启动优化与存储分级（小驴考试 siyuan-exam）", () => {
  const rootDir = path.resolve(__dirname, "..");
  const indexSource = fs.readFileSync(path.join(rootDir, "src", "index.ts"), "utf-8");
  const appSource = fs.readFileSync(path.join(rootDir, "src", "app.ts"), "utf-8");

  describe("一、静态与架构守门测试", () => {
    it("Tier 1 与 Tier 2 键名严格符合分级定义（Tier 1: setting，Tier 2: 6 槽）", () => {
      expect(TIER1_STORE_KEYS).toEqual(["setting"]);
      expect(TIER2_STORE_KEYS).toEqual([
        "attempts/log",
        "wrongbook/overlays",
        "wrongbook/reasons",
        "wrongbook/reflections",
        "wrongbook/diagnosis",
        "banks",
      ]);
      expect(ALL_STORE_KEYS).toEqual([...TIER1_STORE_KEYS, ...TIER2_STORE_KEYS]);
      expect(LvExamPlugin.TIER1_KEYS).toEqual(TIER1_STORE_KEYS);
      expect(LvExamPlugin.TIER2_KEYS).toEqual(TIER2_STORE_KEYS);
      expect(LvExamPlugin.STORE_KEYS).toEqual(ALL_STORE_KEYS);
      expect(ExamApp.TIER1_KEYS).toEqual(TIER1_STORE_KEYS);
      expect(ExamApp.TIER2_KEYS).toEqual(TIER2_STORE_KEYS);
      expect(ExamApp.ALL_STORE_KEYS).toEqual(ALL_STORE_KEYS);
    });

    it("启动关键路径仅加载 Tier 1 设置并延迟调度 Tier 2", () => {
      expect(indexSource).toMatch(/await this\.settingUtils\.load\(\);/);
      expect(indexSource).toMatch(/this\.scheduleTier2Load\(\);/);
    });

    it("启动埋点涵盖 onload / tier1 / tier2 / layoutready 耗时测量", () => {
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-onload-start"\)/);
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-onload-end"\)/);
      expect(indexSource).toMatch(/safePerfMeasure\("siyuan-exam-onload",\s*"siyuan-exam-onload-start",\s*"siyuan-exam-onload-end"\)/);
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-tier1-start"\)/);
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-tier1-ready"\)/);
      expect(indexSource).toMatch(/safePerfMeasure\("siyuan-exam-tier1-load",\s*"siyuan-exam-tier1-start",\s*"siyuan-exam-tier1-ready"\)/);
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-layoutready-start"\)/);
      expect(indexSource).toMatch(/safePerfMark\("siyuan-exam-layoutready-end"\)/);
      expect(indexSource).toMatch(/safePerfMeasure\("siyuan-exam-layoutready",\s*"siyuan-exam-layoutready-start",\s*"siyuan-exam-layoutready-end"\)/);
      expect(indexSource).toMatch(/safePerfMeasure\("siyuan-exam-startup-total",\s*"siyuan-exam-onload-start",\s*"siyuan-exam-layoutready-end"\)/);
      expect(appSource).toMatch(/safePerfMark\("siyuan-exam-tier2-start"\)/);
      expect(appSource).toMatch(/safePerfMark\("siyuan-exam-tier2-end"\)/);
      expect(appSource).toMatch(/safePerfMeasure\("siyuan-exam-tier2-load",\s*"siyuan-exam-tier2-start",\s*"siyuan-exam-tier2-end"\)/);
    });

    it("写入口均前置 await this.ensureTier2Loaded() 守卫", () => {
      const guardPatterns = [
        { name: "dumpData (plugin)", source: indexSource, pattern: /async dumpData\(\): Promise<Record<string, unknown>>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "restoreData (plugin)", source: indexSource, pattern: /async restoreData\(data: Record<string, unknown>\): Promise<boolean>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
        { name: "saveBankRegistry (app)", source: appSource, pattern: /private async saveBankRegistry\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "archiveWrong (app)", source: appSource, pattern: /async archiveWrong\(qid: string\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "setWrongStatus (app)", source: appSource, pattern: /async setWrongStatus\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "snoozeWrong (app)", source: appSource, pattern: /async snoozeWrong\([\s\S]*?\): Promise<void>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
        { name: "saveWrongReflection (app)", source: appSource, pattern: /async saveWrongReflection\(qid: string, text: string\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "saveWrongReason (app)", source: appSource, pattern: /async saveWrongReason\(qid: string, reason:[\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "dumpData (app)", source: appSource, pattern: /async dumpData\(\): Promise<Record<string, unknown>>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "exportAllData (app)", source: appSource, pattern: /async exportAllData\(\): Promise<string>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "restoreData (app)", source: appSource, pattern: /async restoreData\(data: Record<string, unknown>\): Promise<boolean>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
        { name: "saveMaterialsRegistry (app)", source: appSource, pattern: /private async saveMaterialsRegistry\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "saveMaterialNotes (app)", source: appSource, pattern: /private async saveMaterialNotes\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "saveMisdiagnosis (app)", source: appSource, pattern: /async saveMisdiagnosis\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "setSyllabusDoc (app)", source: appSource, pattern: /async setSyllabusDoc\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
        { name: "setKpRelations (app)", source: appSource, pattern: /async setKpRelations\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
      ];

      for (const { name, source, pattern } of guardPatterns) {
        expect(source, `写入口 ${name} 必须前置 await this.ensureTier2Loaded()`).toMatch(pattern);
      }
    });

    it("UI 触发入口均带有 .catch 异常兜底", () => {
      const uiPatterns = [
        { name: "openPractice", pattern: /openPractice\(\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openWrongbook", pattern: /openWrongbook\(\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openMock", pattern: /openMock\(blueprint\?: import\("\.\/core\/mock"\)\.Blueprint\)\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openReport", pattern: /openReport\(\)\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openSetting", pattern: /openSetting\(\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openExamHome", pattern: /openExamHome\(\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "handleQuickAction", pattern: /handleQuickAction\(action: string\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "openTabByType", pattern: /openTabByType\(type: string, icon: string, title: string\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
        { name: "cardsReviewedHandler", pattern: /this\.cardsReviewedHandler = async \(evt: Event\)\s*=>\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
      ];

      for (const { name, pattern } of uiPatterns) {
        expect(indexSource, `UI入口 ${name} 必须带有 .catch(...) 兜底`).toMatch(pattern);
      }
    });

    it("app.init 彻底移除 openNotebook 循环保活调用", () => {
      // 确认不再包含在 init 或 loadTier2Storage 中遍历 banks 调用 openNotebook 的逻辑
      expect(appSource).not.toMatch(/await \(this\.deps\.client as any\)\.openNotebook\(targetNbId\)/);
    });
  });

  describe("二、真实生产类运行时行为验证 (ExamApp)", () => {
    let storageData: Record<string, unknown>;
    let app: ExamApp;
    let savedKeys: string[];
    let loadCount: number;

    beforeEach(() => {
      storageData = {
        banks: [{ id: "bank-1", name: "生产测试题库", createdAt: 1000 }],
        "attempts/log": { v: 2, events: [] },
        "wrongbook/overlays": { "q-1": { status: "active", at: 1000, wrongCount: 1 } },
        "wrongbook/reasons": { "q-1": { reason: "careless", at: 1000 } },
        "wrongbook/reflections": { "q-1": { text: "看清选项", at: 1000 } },
        "wrongbook/diagnosis": { v: 1, records: {} },
      };
      savedKeys = [];
      loadCount = 0;

      const mockStorage = {
        load: async (key: string) => {
          loadCount++;
          return storageData[key];
        },
        save: async (key: string, val: unknown) => {
          savedKeys.push(key);
          storageData[key] = val;
        },
      };

      const mockClient = {
        probe: async () => ({ kernelOk: true, version: "3.1.20", md2html: true, query: true, riff: true }),
        listAllNotebooks: async () => [{ id: "bank-1", closed: false }],
        setExamAttrs: async () => {},
        updateBlock: async () => {},
        appendBlock: async () => ["b-1"],
        querySql: async () => [],
      } as unknown as KernelApiClient;

      app = new ExamApp({ client: mockClient, storage: mockStorage as any });
    });

    it("init(deviceId, { deferTier2: true }) 启动关键路径不加载 Tier 2，保持 tier2Ready=false", async () => {
      await app.init("test-device", { deferTier2: true });

      expect(app.kernelOnline).toBe(true);
      expect(app.tier2Ready).toBe(false);
      expect(loadCount).toBe(0);
    });

    it("调用 ensureTier2Loaded() 按需触发加载并置 ready=true", async () => {
      await app.init("test-device", { deferTier2: true });
      expect(app.tier2Ready).toBe(false);

      await app.ensureTier2Loaded();

      expect(app.tier2Ready).toBe(true);
      expect(app.listBanks()).toHaveLength(1);
      expect(app.listBanks()[0].id).toBe("bank-1");
    });

    it("并发多次调用 ensureTier2Loaded() 共享同一个单飞 Promise 句柄", async () => {
      await app.init("test-device", { deferTier2: true });

      const p1 = app.ensureTier2Loaded();
      const p2 = app.ensureTier2Loaded();
      const p3 = app.ensureTier2Loaded();

      expect(p1).toBe(p2);
      expect(p2).toBe(p3);

      await Promise.all([p1, p2, p3]);
      expect(app.tier2Ready).toBe(true);
    });

    it("Tier 2 读取失败时保持 ready=false，写操作被拦截阻断，清空 loadingPromise 支持重试", async () => {
      let failStorage = true;
      (app as any).deps.storage.load = async (key: string) => {
        if (failStorage && key === "banks") {
          throw new Error("Disk read I/O error on banks");
        }
        return storageData[key];
      };

      await app.init("test-device", { deferTier2: true });

      // 首次加载失败
      await expect(app.ensureTier2Loaded()).rejects.toThrow("Disk read I/O error on banks");
      expect(app.tier2Ready).toBe(false);
      expect(app.tier2LoadingPromise).toBeUndefined();

      // 依赖 Tier 2 的写操作被拦截，绝不会向磁盘覆写空默认值
      await expect((app as any).saveBankRegistry()).rejects.toThrow("Disk read I/O error on banks");
      expect(savedKeys).not.toContain("banks");

      // 故障恢复后可重试成功
      failStorage = false;
      await app.ensureTier2Loaded();
      expect(app.tier2Ready).toBe(true);
      expect(app.listBanks()).toHaveLength(1);
    });

    it("cancelTier2Schedule 正确取消待执行的 idle 调度", () => {
      const cancelledIds: number[] = [];
      const origCancel = (window as any).cancelIdleCallback;
      (window as any).cancelIdleCallback = (id: number) => {
        cancelledIds.push(id);
      };

      try {
        app.tier2IdleId = 8899;
        app.cancelTier2Schedule();
        expect(cancelledIds).toContain(8899);
        expect(app.tier2IdleId).toBeUndefined();
      } finally {
        (window as any).cancelIdleCallback = origCancel;
      }
    });

    it("onunload 卸载代际守卫防止卸载后慢速 I/O 发布数据", async () => {
      await app.init("test-device", { deferTier2: true });

      let releaseLateRead: () => void = () => {};
      const latePromise = new Promise<void>((r) => { releaseLateRead = r; });
      (app as any).deps.storage.load = async (key: string) => {
        if (key === "banks") {
          await latePromise;
        }
        return storageData[key];
      };

      const flight = app.ensureTier2Loaded();

      // 模拟卸载动作
      app.cancelTier2Schedule();
      app.tier2LoadGeneration++;
      app.isUnloaded = true;

      // 慢速 I/O 随后返回
      releaseLateRead();
      await flight;

      // 验证代际守卫生效：卸载后未发布数据，tier2Ready 保持 false
      expect(app.tier2Ready).toBe(false);
    });
  });

  describe("三、真实生产类运行时行为验证 (LvExamPlugin)", () => {
    let plugin: LvExamPlugin;
    let loadedPluginKeys: string[];
    let savedPluginData: Record<string, unknown>;

    beforeEach(() => {
      loadedPluginKeys = [];
      savedPluginData = {};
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
      (plugin as any).eventBus = { on: () => {}, off: () => {} };
      (plugin as any).loadData = async (key: string) => {
        loadedPluginKeys.push(key);
        return null;
      };
      (plugin as any).saveData = async (key: string, data: unknown) => {
        savedPluginData[key] = data;
      };
    });

    it("onload 关键路径不加载 Tier 2，初始 tier2Ready 为 false", async () => {
      await plugin.onload();
      expect(plugin.tier2Ready).toBe(false);
      await plugin.onunload();
    });

    it("plugin.ensureTier2Loaded() 按需加载并可成功置 ready=true", async () => {
      await plugin.onload();
      expect(plugin.tier2Ready).toBe(false);

      await plugin.ensureTier2Loaded();
      expect(plugin.tier2Ready).toBe(true);
      await plugin.onunload();
    });

    it("plugin.onunload() 清理定时器与 idle 句柄并推进代际", async () => {
      const cancelledIds: number[] = [];
      const origCancel = (window as any).cancelIdleCallback;
      (window as any).cancelIdleCallback = (id: number) => {
        cancelledIds.push(id);
      };

      try {
        await plugin.onload();
        plugin.tier2IdleId = 5566;
        const prevGen = plugin.tier2LoadGeneration;

        await plugin.onunload();

        expect(cancelledIds).toContain(5566);
        expect(plugin.tier2IdleId).toBeUndefined();
        expect(plugin.tier2LoadGeneration).toBeGreaterThan(prevGen);
        expect(plugin.tier2Ready).toBe(false);
      } finally {
        (window as any).cancelIdleCallback = origCancel;
      }
    });

    it("UI 入口在 Tier 2 失败时自带 .catch 兜底，绝不抛出未处理异常", async () => {
      await plugin.onload();

      // 故意使 ensureTier2Loaded 失败
      plugin.ensureTier2Loaded = () => Promise.reject(new Error("UI Background Test Error"));

      // 验证 UI 入口安全调用，不抛 unhandled rejection
      expect(() => plugin.openPractice()).not.toThrow();
      expect(() => plugin.openWrongbook()).not.toThrow();
      expect(() => plugin.openMock()).not.toThrow();
      expect(() => plugin.openReport()).not.toThrow();
      expect(() => plugin.openSetting()).not.toThrow();
      expect(() => plugin.openExamHome()).not.toThrow();
      expect(() => plugin.handleQuickAction("全真计时模拟考试")).not.toThrow();

      await plugin.onunload();
    });
  });
});
