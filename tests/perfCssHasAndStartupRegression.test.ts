/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as sass from "sass";

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    options: any;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      this.element.className = "b3-dialog";
      this.element.innerHTML = `
        <div class="b3-dialog__scrim"></div>
        <div class="b3-dialog__container">
          <div class="b3-dialog__header"><span class="b3-dialog__title">${options.title || ""}</span></div>
          <div class="b3-dialog__content">${options.content || ""}</div>
        </div>
      `;
      document.body.appendChild(this.element);
    }
    destroy() {
      this.options?.destroyCallback?.();
      this.element.remove();
    }
  }

  class MockSetting {
    items: any[] = [];
    constructor(readonly options?: any) {}
    addItem(item: any) {
      this.items.push(item);
    }
    open = vi.fn(() => {
      const dlg = document.createElement("div");
      dlg.className = "b3-dialog";
      const body = document.createElement("div");
      body.className = "b3-dialog__body";
      for (const item of this.items) {
        const label = document.createElement("label");
        label.className = "b3-label";
        const el = item.createActionElement();
        if (el) label.appendChild(el);
        body.appendChild(label);
      }
      dlg.appendChild(body);
      document.body.appendChild(dlg);
    });
  }

  return {
    Dialog: MockDialog,
    Setting: MockSetting,
    Plugin: class {},
    getFrontend: () => "desktop",
    adaptHotkey: (h: string) => h,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn().mockResolvedValue({ code: 0 }),
  };
});

import { SettingUtils } from "../src/libs/setting-utils";
import { inputDialog, confirmDialog, simpleDialog } from "../src/libs/dialog";
import { sanitizeRichHtml } from "../src/libs/sanitize";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";

const ROOT = path.resolve(__dirname, "..");

function walkFiles(dir: string, extRe: RegExp): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      out.push(...walkFiles(full, extRe));
    } else if (extRe.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("全生态性能止血与 Ruling 1 回归护栏 (CSS :has 清零 / 冷启动减负 / 离线退避 / 重复设置移除)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("1. 内存编译 src/index.scss（及存在时的 dist/index.css）包含 0 条 :has(（含 html:has / body:has / .b3-dialog:has）", () => {
    const compiled = sass.compile(path.join(ROOT, "src", "index.scss"), { style: "compressed" });
    const compiledMatches = compiled.css.match(/:has\(/g) ?? [];
    expect(compiledMatches.length).toBe(0);
    expect(compiled.css).not.toMatch(/(?:html|body|\.b3-dialog)\s*:has\(/i);
    expect(compiled.css).toContain("lv-exam-dialog-host");
    expect(compiled.css).toContain("lv-exam-setting-dialog");

    const distCssPath = path.join(ROOT, "dist", "index.css");
    if (fs.existsSync(distCssPath)) {
      const distCss = fs.readFileSync(distCssPath, "utf8");
      const distMatches = distCss.match(/:has\(/g) ?? [];
      expect(distMatches.length).toBe(0);
      expect(distCss).not.toMatch(/(?:html|body|\.b3-dialog)\s*:has\(/i);
    }
  });

  it("2. 自有 src/ 样式与脚本源码（非同步产物 lv-*）零 :has( 残留", () => {
    const files = walkFiles(path.join(ROOT, "src"), /\.(scss|css|svelte|ts)$/).filter((f) => {
      const rel = path.relative(ROOT, f).replace(/\\/g, "/");
      return !rel.startsWith("src/libs/lv-") && !rel.startsWith("src/libs/ui/");
    });
    const offenders: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      if (/:has\(/.test(text)) {
        offenders.push(path.relative(ROOT, f).replace(/\\/g, "/"));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("3. 显式弹窗宿主类名挂载：dialog.ts 与 SettingUtils 正确标记 .lv-exam-dialog-host / .lv-exam-setting-dialog / .lv-exam-exit-dialog-host", async () => {
    inputDialog({ title: "输入" });
    confirmDialog({ title: "退出确认", content: "确定退出？", dialogClass: "lv-exam-exit-dialog" });
    simpleDialog({ title: "简单弹窗", ele: document.createElement("div") });

    const dialogs = Array.from(document.querySelectorAll(".b3-dialog"));
    expect(dialogs.length).toBe(3);
    expect(dialogs.every((d) => d.classList.contains("lv-exam-dialog-host"))).toBe(true);
    expect(dialogs[1].classList.contains("lv-exam-exit-dialog-host")).toBe(true);

    const plugin = { data: {}, saveData: vi.fn().mockResolvedValue(undefined), setting: null as any } as any;
    const settings = new SettingUtils({ plugin });
    settings.addItem({ key: "dailyGoal", type: "number", title: "每日目标", description: "", value: 10 });
    plugin.setting.open("小驴考试");
    settings.markSettingDialogHost();
    await new Promise((r) => setTimeout(r, 20));

    const settingDlg = Array.from(document.querySelectorAll(".b3-dialog")).at(-1)!;
    expect(settingDlg.classList.contains("lv-exam-dialog-host")).toBe(true);
    expect(settingDlg.classList.contains("lv-exam-setting-dialog")).toBe(true);
  });

  it("4. Ruling 1 (msg#4009)：SettingUtils 不再挂载重复的 lvUiPrefsSection / mountLvUiPrefsSection", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/libs/setting-utils.ts"), "utf8");
    expect(src).not.toContain("mountLvUiPrefsSection");
    expect(src).not.toContain("lvUiPrefsSection");

    const plugin = { data: {}, saveData: vi.fn().mockResolvedValue(undefined), setting: null as any } as any;
    const settings = new SettingUtils({ plugin });
    expect(settings.settings.has("lvUiPrefsSection")).toBe(false);
    expect(plugin.setting.items).toHaveLength(0);
  });

  it("5. sanitizeRichHtml 为包裹 <table> 的直接 <div> 补标 .lv-table-scroll-wrap（替代 div:has(> table)）", () => {
    const out = sanitizeRichHtml(`<div><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>`);
    expect(out).toContain("lv-table-scroll-wrap");
  });

  it("6. 冷启动减负：init({ deferTier2: true }) 仅发 1 次 /api/system/version 轻探测，且 scheduleTier2Load 延后至 15s 之后", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const transport: KernelTransport = {
      async post(endpoint) {
        calls.push(endpoint);
        if (endpoint === "/api/system/version") return { code: 0, msg: "", data: { version: "3.8.12" } };
        if (endpoint === "/api/lute/md2html") return { code: 0, msg: "", data: { html: "<p>x</p>" } };
        if (endpoint === "/api/query/sql") return { code: 0, msg: "", data: [] };
        if (endpoint === "/api/riff/getRiffDecks") return { code: 0, msg: "", data: [] };
        return { code: 0, msg: "", data: {} };
      },
    };
    const storage = new MemoryStorage();
    const loadSpy = vi.spyOn(storage, "load");
    const app = new ExamApp({ client: new KernelApiClient(transport), storage });

    await app.init("dev-cold", { deferTier2: true });
    expect(calls).toEqual(["/api/system/version"]);
    expect(loadSpy).not.toHaveBeenCalled();

    app.scheduleTier2Load();
    // 10s 冷启动窗口内不触发 Tier 2 风暴
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.tier2Ready).toBe(false);
    expect(loadSpy).not.toHaveBeenCalled();

    // 15s + idle 窗口到达后自动补齐 Tier 2
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.tier2Ready).toBe(true);
    expect(loadSpy).toHaveBeenCalled();
    app.stopOfflineReprobe();
  });
});
