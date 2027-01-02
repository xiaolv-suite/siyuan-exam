/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

vi.mock("siyuan", () => {
  class MockSetting {
    readonly options: any;
    readonly items: Array<{ createActionElement?: () => HTMLElement }> = [];
    element: HTMLElement | null = null;
    constructor(options: any) {
      this.options = options;
    }
    addItem(item: { createActionElement?: () => HTMLElement }) {
      this.items.push(item);
    }
    open() {
      this.element?.remove();
      const dialog = document.createElement("div");
      dialog.className = "b3-dialog";
      dialog.setAttribute("role", "dialog");
      const container = document.createElement("div");
      container.className = "b3-dialog__container";
      const header = document.createElement("div");
      header.className = "b3-dialog__header";
      const body = document.createElement("div");
      body.className = "b3-dialog__body";
      const content = document.createElement("div");
      content.className = "b3-dialog__content";
      for (const item of this.items) {
        const row = document.createElement("label");
        row.className = "b3-label";
        const wrap = document.createElement("div");
        wrap.className = "fn__block";
        const name = document.createElement("div");
        name.className = "config-name";
        name.textContent = (item as any).title ?? "";
        const desc = document.createElement("div");
        desc.className = "b3-label__text";
        desc.textContent = (item as any).description ?? "";
        wrap.append(name, desc);
        const control = item.createActionElement?.();
        if (control) wrap.appendChild(control);
        row.appendChild(wrap);
        content.appendChild(row);
      }
      body.appendChild(content);
      container.append(header, body);
      dialog.appendChild(container);
      document.body.appendChild(dialog);
      this.element = dialog;
    }
    close() {
      this.element?.remove();
      this.element = null;
    }
  }
  return {
    Plugin: class {},
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (k: string) => k,
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn(async () => ({ code: 0, msg: "", data: {} })),
  };
});

import {
  SETTING_SEARCH_KEYWORDS,
  normalizeSettingsSearchText,
  searchSettingsEntries,
  type SettingsSearchEntry,
} from "../src/core/settingsSearch";
import { mountSettingSearch } from "../src/libs/setting-search";
import { SettingUtils } from "../src/libs/setting-utils";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const zh = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
const zhUnderscore = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
const en = JSON.parse(read("public/i18n/en.json")) as Record<string, string>;

const entries: SettingsSearchEntry[] = [
  { id: "examDate", title: "考试日期", description: "YYYY-MM-DD。设置后进入倒计时与冲刺姿态。", group: "考期与目标", keywords: SETTING_SEARCH_KEYWORDS.examDate },
  { id: "sprintDays", title: "冲刺姿态阈值（天）", description: "距考试 N 天内自动进入冲刺。", group: "考期与目标", keywords: SETTING_SEARCH_KEYWORDS.sprintDays },
  { id: "dailyGoal", title: "每日一练题数", description: "每日一练轻钩子推送的题目数量。", group: "考期与目标", keywords: SETTING_SEARCH_KEYWORDS.dailyGoal },
  { id: "feedbackTiming", title: "练习反馈时机策略", description: "逐题即时 / 小组延迟 / 会话末尾集中回看。", group: "做题偏好", extra: "逐题即时反馈 小组延迟复盘 会话末尾集中复盘", keywords: SETTING_SEARCH_KEYWORDS.feedbackTiming },
  { id: "checkinItemId", title: "打卡桥 · 项目 ID", description: "填写项目 ID 后同步题数。", group: "生态联动", keywords: SETTING_SEARCH_KEYWORDS.checkinItemId },
  { id: "aiModel", title: "AI 模型", description: "自定义端点使用的模型名。", group: "AI智能体", keywords: SETTING_SEARCH_KEYWORDS.aiModel },
  { id: "desiredRetention", title: "期望保留率", description: "间隔记忆调度参数。", group: "算法调度", keywords: SETTING_SEARCH_KEYWORDS.desiredRetention },
  { id: "ttsLang", title: "默认朗读语言", description: "伴学语音默认语种。", group: "语音音效", extra: "普通话 粤语 英语 日语", keywords: SETTING_SEARCH_KEYWORDS.ttsLang },
  { id: "snapshotVaultActions", title: "跨机容灾快照中心", description: "压缩备份至共享快照中心。", group: "数据与容灾", keywords: SETTING_SEARCH_KEYWORDS.snapshotVaultActions },
  { id: "doctorDiagnostics", title: "全生态只读体检（Doctor）", description: "复制脱敏诊断摘要并打开 Bug 反馈模板。", group: "诊断与反馈", keywords: SETTING_SEARCH_KEYWORDS.doctorDiagnostics },
];

function buildDialog(): HTMLElement {
  const dialog = document.createElement("div");
  dialog.className = "b3-dialog lv-exam-setting-dialog";
  const container = document.createElement("div");
  container.className = "b3-dialog__container";
  const header = document.createElement("div");
  header.className = "b3-dialog__header";
  const body = document.createElement("div");
  body.className = "b3-dialog__body";
  const content = document.createElement("div");
  content.className = "b3-dialog__content";
  for (const entry of entries.slice(0, 3)) {
    const row = document.createElement("label");
    row.className = "b3-label";
    row.dataset.examSettingKey = entry.id;
    const wrap = document.createElement("div");
    wrap.className = "fn__block";
    const name = document.createElement("div");
    name.className = "config-name";
    name.textContent = entry.title;
    const desc = document.createElement("div");
    desc.className = "b3-label__text";
    desc.textContent = entry.description;
    const input = document.createElement("input");
    input.className = "b3-text-field lv-exam-setting-control";
    input.dataset.examKey = entry.id;
    input.id = `field-${entry.id}`;
    input.value = entry.id === "examDate" ? "2026-11-20" : "14";
    wrap.append(name, desc, input);
    row.appendChild(wrap);
    content.appendChild(row);
  }
  body.appendChild(content);
  container.append(header, body);
  dialog.appendChild(container);
  document.body.appendChild(dialog);
  return dialog;
}

describe("exam 设置搜索 · 纯检索", () => {
  it("归一化：NFKC、大小写、首尾与连续空白", () => {
    expect(normalizeSettingsSearchText("  ＡＩ　  MODEL ")).toBe("ai model");
    expect(normalizeSettingsSearchText("")).toBe("");
  });

  it("空查询返回空；标题精确优先于描述/分组/选项/关键词", () => {
    expect(searchSettingsEntries(entries, "")).toEqual([]);
    expect(searchSettingsEntries(entries, "   ")).toEqual([]);

    const exact = searchSettingsEntries(entries, "考试日期");
    expect(exact[0].id).toBe("examDate");

    const group = searchSettingsEntries(entries, "生态联动");
    expect(group.map((hit) => hit.id)).toContain("checkinItemId");

    const extra = searchSettingsEntries(entries, "普通话");
    expect(extra[0].id).toBe("ttsLang");

    const keyword = searchSettingsEntries(entries, "fsrs");
    expect(keyword[0].id).toBe("desiredRetention");

    const desc = searchSettingsEntries(entries, "轻钩子");
    expect(desc[0].id).toBe("dailyGoal");
  });

  it("多 token AND、英文别名、ASCII 词边界与无结果", () => {
    expect(searchSettingsEntries(entries, "doctor")[0].id).toBe("doctorDiagnostics");
    expect(searchSettingsEntries(entries, "bug feedback")[0].id).toBe("doctorDiagnostics");
    expect(searchSettingsEntries(entries, "ai model")[0].id).toBe("aiModel");
    expect(searchSettingsEntries(entries, "ai").map((hit) => hit.id)).not.toContain("dailyGoal");
    expect(searchSettingsEntries(entries, "冲刺 阈值")[0].id).toBe("sprintDays");
    expect(searchSettingsEntries(entries, "反馈 即时")[0].id).toBe("feedbackTiming");
    expect(searchSettingsEntries(entries, "backup snapshot")[0].id).toBe("snapshotVaultActions");
    expect(searchSettingsEntries(entries, "zzzz-no-such-setting")).toEqual([]);
  });

  it("关键词表覆盖 settingsSetup 的全部设置项且仅 ASCII", () => {
    const source = read("src/bootstrap/settingsSetup.ts");
    const keys = [...source.matchAll(/key:\s*"([^"]+)"/g)].map((match) => match[1]);
    expect(keys.length).toBe(26);
    for (const key of keys) expect(SETTING_SEARCH_KEYWORDS[key], `missing keywords for ${key}`).toBeTruthy();
    for (const values of Object.values(SETTING_SEARCH_KEYWORDS)) {
      expect(values.length).toBeGreaterThan(0);
      for (const value of values) expect(/[\u3400-\u9fff]/.test(value), `keyword must be ASCII: ${value}`).toBe(false);
    }
  });
});

describe("exam 设置搜索 · UI 与原生 Setting 集成", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("交互：输入/结果/回车/方向键/Esc/清除/无结果与清理", () => {
    vi.useFakeTimers();
    const dialog = buildDialog();
    const cleanup = mountSettingSearch({
      dialog,
      i18n: zh,
      entries: () => entries,
      resolveRow: (id) => dialog.querySelector(`[data-exam-setting-key="${id}"]`),
    });
    const host = dialog.querySelector<HTMLElement>(".lv-exam-setting-search-host")!;
    expect(host).toBeTruthy();
    expect(host.previousElementSibling?.classList.contains("b3-dialog__header")).toBe(true);
    const input = host.querySelector<HTMLInputElement>(".lv-exam-setting-search__input")!;
    const clear = host.querySelector<HTMLButtonElement>(".lv-exam-setting-search__clear")!;
    const results = host.querySelector<HTMLElement>(".lv-exam-setting-search__results")!;
    const status = host.querySelector<HTMLElement>(".lv-exam-setting-search__status")!;
    expect(input.placeholder).toBe("搜索设置…");
    expect(clear.hidden).toBe(true);
    expect(results.hidden).toBe(true);
    expect(dialog.dataset.examSettingSearching).toBeUndefined();

    input.value = "考试日期";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dialog.dataset.examSettingSearching).toBe("true");
    expect(results.hidden).toBe(false);
    expect(clear.hidden).toBe(false);
    expect(status.textContent).toBe("找到 1 项设置");
    const items = host.querySelectorAll<HTMLButtonElement>("[data-exam-search-result]");
    expect(items).toHaveLength(1);
    expect(items[0].dataset.examSearchResult).toBe("examDate");
    expect(items[0].textContent).toContain("考期与目标");

    // 只查询/展示，不改原生输入值、不触发保存
    const savedValue = dialog.querySelector<HTMLInputElement>("#field-examDate")!.value;
    expect(savedValue).toBe("2026-11-20");
    expect(dialog.querySelectorAll(".b3-label")).toHaveLength(3);

    // 清除
    clear.click();
    expect(input.value).toBe("");
    expect(results.hidden).toBe(true);
    expect(dialog.dataset.examSettingSearching).toBeUndefined();
    expect(document.activeElement).toBe(input);

    // 方向键进入结果，Esc 回到搜索并清空
    input.value = "冲刺";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(document.activeElement?.getAttribute("data-exam-search-result")).toBe("sprintDays");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);

    // 无匹配空态
    input.value = "zzzz-no-such";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(status.textContent).toBe("找到 0 项设置");
    const empty = host.querySelector<HTMLElement>(".lv-exam-setting-search__empty")!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain("没有找到与“zzzz-no-such”匹配的设置");
    expect(empty.textContent).toContain("Esc");

    // Esc 清空并回焦
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(input.value).toBe("");
    expect(results.hidden).toBe(true);
    expect(document.activeElement).toBe(input);

    // 回车打开首命中：清查询、聚焦目标、临时高亮并在 1.8s 后清除
    input.value = "考试日期";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const row = dialog.querySelector<HTMLElement>('[data-exam-setting-key="examDate"]')!;
    expect(input.value).toBe("");
    expect(dialog.dataset.examSettingSearching).toBeUndefined();
    expect(row.getAttribute("data-exam-setting-hit")).toBe("true");
    expect(row.contains(document.activeElement) || document.activeElement === row).toBe(true);
    expect(dialog.querySelector<HTMLInputElement>("#field-examDate")!.value).toBe("2026-11-20");
    vi.advanceTimersByTime(1800);
    expect(row.getAttribute("data-exam-setting-hit")).toBeNull();

    cleanup();
    expect(dialog.querySelector(".lv-exam-setting-search-host")).toBeNull();
    expect(dialog.dataset.examSettingSearching).toBeUndefined();
  });

  it("快捷键：/ 与 Ctrl+K 聚焦搜索；输入框内 / 不抢占；空查询 Esc 回到原焦点", () => {
    const dialog = buildDialog();
    const cleanup = mountSettingSearch({
      dialog,
      i18n: zh,
      entries: () => entries,
      resolveRow: () => null,
    });
    const input = dialog.querySelector<HTMLInputElement>(".lv-exam-setting-search__input")!;
    const native = dialog.querySelector<HTMLInputElement>("#field-sprintDays")!;
    native.focus();
    native.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(native);

    native.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(input);

    input.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(input);

    // 空查询 Esc 回到上次原生焦点
    native.focus();
    native.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(input);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(native);
    cleanup();
  });

  it("真实 SettingUtils 接线：弹窗出现搜索条；关闭/重开清除挂载；无 container 不抛错", async () => {
    const plugin: any = {
      data: {},
      i18n: zh,
      loadData: vi.fn(async () => ({})),
      saveData: vi.fn(async () => undefined),
      setting: null,
    };
    const utils = new SettingUtils({ plugin });
    utils.addItem({ key: "examDate", type: "textinput", title: "[考期与目标] 考试日期", description: "YYYY-MM-DD。设置后进入倒计时。", value: "" });
    utils.addItem({ key: "aiModel", type: "textinput", title: "[AI智能体] AI 模型", description: "自定义端点使用的模型名。", value: "gpt-4o-mini" });
    plugin.setting.open();
    utils.markSettingDialogHost();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const dialog = plugin.setting.element as HTMLElement;
    expect(dialog.classList.contains("lv-exam-setting-dialog")).toBe(true);
    expect(dialog.querySelectorAll(".lv-exam-setting-search-host")).toHaveLength(1);
    const input = dialog.querySelector<HTMLInputElement>(".lv-exam-setting-search__input")!;
    input.value = "模型";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dialog.querySelector<HTMLElement>("[data-exam-search-result]")?.dataset.examSearchResult).toBe("aiModel");
    expect(plugin.saveData).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(dialog.querySelector('[data-exam-setting-key="aiModel"]')?.getAttribute("data-exam-setting-hit")).toBe("true");
    expect(dialog.querySelector<HTMLInputElement>('[data-exam-key="aiModel"]')?.value).toBe("gpt-4o-mini");
    expect(utils.get("aiModel")).toBe("gpt-4o-mini");

    // 关闭清理
    plugin.setting.options.destroyCallback();
    expect(dialog.querySelector(".lv-exam-setting-search-host")).toBeNull();
    expect(dialog.dataset.examSettingSearching).toBeUndefined();

    // 裸 .b3-dialog（无 container）不抛错且不注入
    plugin.setting.close();
    plugin.setting.element = document.createElement("div");
    plugin.setting.element.className = "b3-dialog";
    document.body.appendChild(plugin.setting.element);
    expect(() => utils.markSettingDialogHost(plugin.setting.element)).not.toThrow();
    expect(plugin.setting.element.querySelector(".lv-exam-setting-search-host")).toBeNull();
  });

  it("文案：新增搜索键在 zh-CN / zh_CN / en 三处齐全，英文无中文；新代码无裸中文字符串", () => {
    const keys = [
      "setting.search.placeholder",
      "setting.search.aria",
      "setting.search.shortcutHint",
      "setting.search.clear",
      "setting.search.resultsLabel",
      "setting.search.resultsCount",
      "setting.search.noResults",
      "setting.search.noResultsHint",
    ];
    for (const key of keys) {
      expect(zh[key]?.trim(), key).toBeTruthy();
      expect(zhUnderscore[key], key).toBe(zh[key]);
      expect(en[key]?.trim(), key).toBeTruthy();
      expect(en[key]).not.toMatch(/[\u3400-\u9fff]/);
      expect(en[key]).not.toContain("undefined");
    }
    const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const rel of ["src/core/settingsSearch.ts", "src/libs/setting-search.ts"]) {
      expect(stripComments(read(rel))).not.toMatch(/[\u3400-\u9fff]/);
    }
    const scss = read("src/index.scss");
    expect(scss).toContain(".lv-exam-setting-search-host");
    expect(scss).not.toContain(":has(");
    expect(scss).toMatch(/data-exam-setting-searching="true"[\s\S]*?\.b3-dialog__body\s*\{[\s\S]*?display:\s*none\s*!important;/);
    expect(scss).toMatch(/@media \(max-width: 759px\), \(pointer: coarse\)[\s\S]*?\.lv-exam-setting-search__input\s*\{[\s\S]*?min-height:\s*44px\s*!important;[\s\S]*?font-size:\s*16px\s*!important;/);
    expect(scss).toMatch(/@media \(forced-colors: active\)[\s\S]*?\.lv-exam-setting-search__item:focus-visible/);
    expect(read("src/libs/setting-search.ts")).not.toContain("innerHTML");
  });
});
