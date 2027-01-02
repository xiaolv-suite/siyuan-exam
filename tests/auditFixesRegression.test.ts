/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as sass from "sass";

const ROOT = path.resolve(__dirname, "..");

const { dialogCalls } = vi.hoisted(() => ({
  dialogCalls: [] as Array<{ opts: any; element: HTMLElement; destroy: ReturnType<typeof vi.fn> }>,
}));

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    destroy: ReturnType<typeof vi.fn>;
    constructor(opts: any) {
      this.element = document.createElement("div");
      this.element.className = "b3-dialog";
      this.element.innerHTML = `<div class="b3-dialog__scrim"></div><div class="b3-dialog__container"><div class="b3-dialog__header"></div>${opts.content ?? ""}</div>`;
      this.destroy = vi.fn(() => {
        opts.destroyCallback?.();
      });
      dialogCalls.push({ opts, element: this.element, destroy: this.destroy });
    }
  }
  class MockPlugin {
    name = "siyuan-exam";
    i18n: Record<string, string> = {};
    data: Record<string, unknown> = {};
    app: any = {};
    protyleSlash: any[] = [];
    eventBus = { on: vi.fn(), off: vi.fn() };
    addIcons = vi.fn();
    addTab = vi.fn();
    addTopBar = vi.fn();
    addCommand = vi.fn();
    loadData = vi.fn(async () => "");
    saveData = vi.fn(async () => undefined);
    getOpenedTab = vi.fn(() => ({}));
  }
  class MockSetting {
    addItem = vi.fn();
    open = vi.fn();
  }
  return {
    Dialog: MockDialog,
    Plugin: MockPlugin,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (k: string) => k,
    showMessage: vi.fn(),
    openTab: vi.fn(),
    openMobileFileById: vi.fn(),
    fetchSyncPost: vi.fn(async () => ({ code: 0, msg: "", data: {} })),
  };
});

describe("独立审计 P0/P1 修复回归护栏", { timeout: 20000 }, () => {
  beforeEach(() => {
    dialogCalls.length = 0;
    document.body.innerHTML = "";
  });

  it("1. 编译后的 CSS 零 :root、零无作用域 .lv-btn/.lv-card/details summary/::selection/全局 *，且 --lv-brand 收敛至考试根容器", () => {
    const compiled = sass.compile(path.join(ROOT, "src/index.scss"), { style: "compressed" }).css;
    const expanded = sass.compile(path.join(ROOT, "src/index.scss"), { style: "expanded" }).css;
    expect(compiled).not.toMatch(/(?:^|[},])\s*:root\b/);
    expect(compiled).not.toMatch(/(?:^|[},])\s*\.lv-btn\b/);
    expect(compiled).not.toMatch(/(?:^|[},])\s*\.lv-card\b/);
    expect(compiled).not.toMatch(/(?:^|[},])\s*details\s+summary\b/);
    expect(compiled).not.toMatch(/(?:^|[},])\s*::selection\b/);
    expect(expanded).not.toMatch(/^\s*input\[type=/m);
    expect(expanded).not.toMatch(/^\s*\*\s*(?:,|\{)/m);

    // 确认考试专属根容器定义了品牌色与暗色 data-lv-theme 覆盖，免疫 html 内联污染
    expect(compiled).toContain(".lv-exam-tab");
    expect(compiled).toMatch(/--lv-brand:\s*#2c5580/);
    expect(compiled).toMatch(/--lv-brand:\s*#7aa7d6/);
    expect(compiled).toMatch(/\[data-lv-theme="?dark"?\]/);
  });

  it("2. inputDialogSync 补齐 destroyCallback：按 Esc/点遮罩销毁时立即 resolve(null) 绝不锁死", async () => {
    const { inputDialogSync } = await import("../src/libs/dialog");
    const promise = inputDialogSync({ title: "保存智能视图", placeholder: "名称" });
    expect(dialogCalls).toHaveLength(1);
    const { opts, destroy } = dialogCalls[0];
    expect(typeof opts.destroyCallback).toBe("function");

    // 模拟 SiYuan Esc / 遮罩关闭触发 destroy()（不点确定或取消按钮）
    destroy();
    const res = await Promise.race([
      promise,
      new Promise<string>((resolve) => setTimeout(() => resolve("HUNG_FOREVER"), 100)),
    ]);
    expect(res).toBeNull();
  });

  it("3. onunload 先卸载页签触发 Svelte onDestroy 补存并排空写链，最后才置 isUnloaded=true", async () => {
    const { default: LvExamPlugin } = await import("../src/index");
    const plugin = new LvExamPlugin({ app: {}, manifest: { name: "siyuan-exam", version: "2026.12.1" } } as any);
    await plugin.onload();

    const events: string[] = [];
    const savedKeys: Array<{ key: string; unloadedAtSave: boolean }> = [];

    (plugin as any).examApp = {
      tier2LoadGeneration: 0,
      isUnloaded: false,
      cancelTier2Schedule: vi.fn(),
      attempts: { dispose: vi.fn() },
      stopOfflineReprobe: vi.fn(),
      flush: vi.fn(async () => {
        events.push(`flush:unloaded=${plugin.isUnloaded}`);
      }),
    };
    (plugin as any).tabApps = {
      clear: vi.fn(async () => {
        events.push(`unmountTabs:unloaded=${plugin.isUnloaded}`);
        // 模拟 Svelte onDestroy 内调用持久化写入（依赖 !plugin.isUnloaded）
        if (!plugin.isUnloaded) {
          savedKeys.push({ key: "mock/run", unloadedAtSave: plugin.isUnloaded });
        }
      }),
    };

    await plugin.onunload();

    expect(plugin.isUnloaded).toBe(true);
    expect(savedKeys).toEqual([{ key: "mock/run", unloadedAtSave: false }]);
    expect(events).toEqual([
      "unmountTabs:unloaded=false",
      "flush:unloaded=false",
    ]);
  });

  it("4. CardBridgeService.peekRenderedStem 同步命中缓存，PracticeTab/MockTab 切题不置空 stemHtml", async () => {
    const { CardBridgeService } = await import("../src/domain/cardBridgeService");
    const fakeApp: any = {
      kernelOnline: true,
      bridge: {
        renderMarkdown: vi.fn(async (s: string) => `<p>${s}</p>`),
      },
    };
    const svc = new CardBridgeService(fakeApp);
    const q: any = { id: "q-cache-1", type: "single", stem: "题干 $x^2$" };
    expect(svc.peekRenderedStem(q)).toBe("");
    const html = await svc.renderStem(q);
    expect(html).toContain("题干");
    expect(svc.peekRenderedStem(q)).toBe(html);
    // 题干变化后旧缓存自动失效
    expect(svc.peekRenderedStem({ ...q, stem: "新题干" })).toBe("");

    const practiceSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const mockSrc = fs.readFileSync(path.join(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
    expect(practiceSrc).toContain("peekRenderedStem");
    expect(practiceSrc).not.toMatch(/stemHtml\s*=\s*""\s*;\s*stemHtmlFor\s*=\s*q\.id/);
    expect(mockSrc).toContain("peekRenderedStem");
    expect(mockSrc).not.toMatch(/stemHtml\s*=\s*""\s*;\s*stemHtmlFor\s*=\s*q\.id/);
  });

  it("5. public/i18n/zh_CN.json 与 en.json 键集合 100% 同步且核心文件行数预算内", () => {
    const enDict = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/en.json"), "utf8"));
    const zhUnder = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/zh_CN.json"), "utf8"));
    expect(Object.keys(zhUnder).sort()).toEqual(Object.keys(enDict).sort());

    // 行数预算防的是「把业务逻辑堆回门面层」，不是禁止门面新增注入：
    // 3.9 加密笔记本准入闸门（createEncryptedNotebookGate + 写入口卫兵）按契约必须挂在 ExamApp 上，
    // 故 app.ts 预算由 350 调至 430（仍远低于堆业务逻辑的量级）。
    const indexLines = fs.readFileSync(path.join(ROOT, "src/index.ts"), "utf8").split(/\r?\n/).length;
    const appLines = fs.readFileSync(path.join(ROOT, "src/app.ts"), "utf8").split(/\r?\n/).length;
    expect(indexLines).toBeLessThan(400);
    expect(appLines).toBeLessThan(430);
  });
});
