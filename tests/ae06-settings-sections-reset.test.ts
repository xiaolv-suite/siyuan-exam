// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const confirmMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/libs/dialog", () => ({
  confirmDialogSync: (...args: any[]) => confirmMock(...args),
}));
vi.mock("@/libs/notice", () => ({
  showMessage: (...args: any[]) => notifyMock(...args),
}));
vi.mock("siyuan", () => {
  class MockSetting {
    readonly options: any;
    readonly items: Array<{ title?: string; description?: string; createActionElement?: () => HTMLElement }> = [];
    element: HTMLElement | null = null;
    constructor(options: any) {
      this.options = options;
    }
    addItem(item: any) {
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
      body.appendChild(content);
      container.append(header, body);
      dialog.appendChild(container);
      document.body.appendChild(dialog);
      this.element = dialog;
      for (const item of this.items) {
        const row = document.createElement("label");
        row.className = "b3-label";
        const wrap = document.createElement("div");
        wrap.className = "fn__block";
        const name = document.createElement("div");
        name.className = "config-name";
        name.textContent = item.title ?? "";
        const desc = document.createElement("div");
        desc.className = "b3-label__text";
        desc.textContent = item.description ?? "";
        wrap.append(name, desc);
        row.appendChild(wrap);
        content.appendChild(row);
        const control = item.createActionElement?.();
        if (control) wrap.appendChild(control);
      }
      return dialog;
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
  clearSettingSections,
  ensureSettingSections,
  readSettingRowGroup,
} from "../src/libs/setting-sections";
import { resetExamSettings } from "../src/libs/setting-reset";
import { SettingUtils } from "../src/libs/setting-utils";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const zh = JSON.parse(read("public/i18n/zh-CN.json")) as Record<string, string>;
const zhUnderscore = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
const en = JSON.parse(read("public/i18n/en.json")) as Record<string, string>;

function makeFixture(groups: Array<[string, number]>) {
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
  const host = document.createElement("div");
  host.className = "lv-exam-setting-search-host";
  const bar = document.createElement("div");
  bar.className = "lv-exam-setting-search";
  host.appendChild(bar);
  container.append(header, host, body);
  body.appendChild(content);
  dialog.appendChild(container);
  document.body.appendChild(dialog);
  const rows: HTMLElement[] = [];
  let n = 0;
  for (const [group, count] of groups) {
    for (let i = 0; i < count; i++) {
      const row = document.createElement("label");
      row.className = "b3-label";
      const wrap = document.createElement("div");
      wrap.className = "fn__block";
      const name = document.createElement("div");
      name.className = "config-name";
      name.textContent = `[${group}] 设置项 ${++n}`;
      wrap.appendChild(name);
      row.appendChild(wrap);
      content.appendChild(row);
      rows.push(row);
    }
  }
  return { dialog, host, bar, rows };
}

beforeEach(() => {
  confirmMock.mockReset();
  notifyMock.mockReset();
  document.body.replaceChildren();
});
const originalScrollIntoView = Element.prototype.scrollIntoView;
afterEach(() => {
  document.body.replaceChildren();
  if (originalScrollIntoView) Element.prototype.scrollIntoView = originalScrollIntoView;
  else delete (Element.prototype as any).scrollIntoView;
  vi.restoreAllMocks();
});

describe("A-E-06② 设置分区与跳转胶囊", () => {
  const groups: Array<[string, number]> = [
    ["考期与目标", 4],
    ["做题偏好", 6],
    ["提醒与通知", 1],
    ["生态联动", 2],
    ["算法调度", 1],
    ["AI智能体", 4],
    ["OCR识图", 1],
    ["语音音效", 4],
    ["数据与容灾", 2],
    ["诊断与反馈", 1],
  ];

  it("插入 10 组标题行与跳转胶囊/恢复默认，不搬移原生行，重复调用幂等", () => {
    const { dialog, host, rows } = makeFixture(groups);
    const scroll = vi.fn();
    (Element.prototype as any).scrollIntoView = scroll;
    const reset = vi.fn(async () => {});
    const first = ensureSettingSections({ dialog, i18n: zh, onResetDefaults: reset });
    expect(first.map((s) => s.group)).toEqual(groups.map(([g]) => g));
    expect(first.map((s) => s.count)).toEqual(groups.map(([, c]) => c));
    const headings = Array.from(dialog.querySelectorAll<HTMLElement>("[data-exam-setting-section]"));
    expect(headings).toHaveLength(10);
    expect(headings.map((h) => h.dataset.examSettingSection)).toEqual(groups.map(([g]) => g));
    const counts = headings.map((h) => h.querySelector(".lv-exam-setting-section__count")?.textContent?.trim());
    expect(counts).toEqual(groups.map(([, c]) => zh["setting.sectionItemCount"].replace("{n}", String(c))));
    // 原生行保持原有顺序与节点身份
    expect(Array.from(dialog.querySelectorAll<HTMLElement>(".b3-dialog__body .b3-label"))).toEqual(rows);
    expect(rows.every((row) => row.isConnected)).toBe(true);
    // 标题行紧邻每组首行
    let offset = 0;
    for (const heading of headings) {
      expect(heading.nextElementSibling).toBe(rows[offset]);
      offset += groups[headings.indexOf(heading)][1];
    }
    // 幂等：重复调用不产生重复标题/工具条
    ensureSettingSections({ dialog, i18n: zh, onResetDefaults: reset });
    ensureSettingSections({ dialog, i18n: zh, onResetDefaults: reset });
    expect(dialog.querySelectorAll("[data-exam-setting-section]")).toHaveLength(10);
    expect(dialog.querySelectorAll("[data-exam-setting-tools]")).toHaveLength(1);
    expect(host.querySelectorAll(".lv-exam-setting-section-nav__chip")).toHaveLength(10);
    expect(host.querySelectorAll(".lv-exam-setting-tools__reset")).toHaveLength(1);
    // 跳转胶囊滚动到对应标题
    const chip = host.querySelector<HTMLButtonElement>('[data-exam-setting-jump-chip="语音音效"]')!;
    chip.click();
    expect(scroll).toHaveBeenCalled();
    const targetHeading = headings.find((h) => h.dataset.examSettingSection === "语音音效")!;
    expect(scroll.mock.contexts[0]).toBe(targetHeading);
    expect(targetHeading.dataset.examSettingJump).toBe("true");
    // 恢复默认按钮：调用一次，忙碌期间禁用，完成后恢复
    const resetButton = host.querySelector<HTMLButtonElement>(".lv-exam-setting-tools__reset")!;
    expect(resetButton.textContent).toBe(zh["setting.resetButton"]);
    resetButton.click();
    expect(reset).toHaveBeenCalledTimes(1);
    // 清理后标题/工具条移除，原生行不动
    clearSettingSections(dialog);
    expect(dialog.querySelectorAll("[data-exam-setting-section]")).toHaveLength(0);
    expect(dialog.querySelectorAll("[data-exam-setting-tools]")).toHaveLength(0);
    expect(Array.from(dialog.querySelectorAll<HTMLElement>(".b3-dialog__body .b3-label"))).toEqual(rows);
    expect(rows.every((row) => row.isConnected)).toBe(true);
  });

  it("行分组读取兼容已装饰 dataset/徽章与未装饰标题前缀", () => {
    const row = document.createElement("label");
    row.className = "b3-label";
    const name = document.createElement("div");
    name.className = "config-name";
    name.textContent = "[考期与目标] 考试日期";
    row.appendChild(name);
    expect(readSettingRowGroup(row)).toBe("考期与目标");
    row.dataset.examGroup = "AI智能体";
    expect(readSettingRowGroup(row)).toBe("AI智能体");
    const badgeRow = document.createElement("label");
    const badge = document.createElement("span");
    badge.className = "lv-exam-setting-group";
    badge.textContent = "语音音效";
    badgeRow.appendChild(badge);
    expect(readSettingRowGroup(badgeRow)).toBe("语音音效");
  });

  it("settingsSetup 的 26 项按 10 组连续排列（不再交错）", () => {
    const src = read("src/bootstrap/settingsSetup.ts");
    const seq = Array.from(src.matchAll(/title:\s*[`"']\[([^\]]+)\]/g), (m) => m[1]);
    expect(seq).toHaveLength(26);
    expect(seq).toEqual(groups.flatMap(([g, count]) => Array.from({ length: count }, () => g)));
    expect(src).not.toContain("settingDefaults.set");
  });
});

describe("A-E-06② 恢复默认共享 helper", () => {
  it("确认后写入所有默认值但跳过 aiKey，保存并提示成功", async () => {
    const set = vi.fn();
    const save = vi.fn(async () => undefined);
    const confirm = vi.fn(async () => true);
    const notify = vi.fn();
    const ok = await resetExamSettings(
      {
        i18n: zh,
        defaults: new Map<string, unknown>([
          ["examDate", "2027-01-01"],
          ["dailyGoal", 10],
          ["aiKey", "must-not-touch"],
        ]),
        utils: { set, save },
      },
      { confirm, notify },
    );
    expect(ok).toBe(true);
    expect(confirm).toHaveBeenCalledWith({ title: zh["setting.resetConfirmTitle"], content: zh["setting.resetConfirmContent"] });
    expect(set).toHaveBeenCalledTimes(2);
    expect(set).toHaveBeenCalledWith("examDate", "2027-01-01");
    expect(set).toHaveBeenCalledWith("dailyGoal", 10);
    expect(set).not.toHaveBeenCalledWith("aiKey", expect.anything());
    expect(save).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(zh["setting.resetDone"], 4000, "info");
  });

  it("取消确认不写入不保存；保存失败回显 saveFailed 并返回 false", async () => {
    const set = vi.fn();
    const save = vi.fn(async () => undefined);
    const notify = vi.fn();
    const context = {
      i18n: zh,
      defaults: new Map<string, unknown>([["examDate", "2027-01-01"]]),
      utils: { set, save },
    };
    await expect(resetExamSettings(context, { confirm: async () => false, notify })).resolves.toBe(false);
    expect(set).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();

    const failingSave = vi.fn(async () => {
      throw new Error("disk-full");
    });
    const ok = await resetExamSettings(
      { ...context, utils: { set, save: failingSave } },
      { confirm: async () => true, notify },
    );
    expect(ok).toBe(false);
    expect(set).toHaveBeenCalledWith("examDate", "2027-01-01");
    expect(notify).toHaveBeenCalledWith(expect.stringContaining(zh["setting.saveFailed"]), 6000, "error");
    expect(notify.mock.calls[0][0]).toContain("disk-full");
  });

  it("真实 SettingUtils 集成：原生弹窗出现分区/跳转/恢复默认；搜索属性保持；按钮走共享 helper", async () => {
    const plugin: any = {
      data: {},
      i18n: zh,
      loadData: vi.fn(async () => ({})),
      saveData: vi.fn(async () => undefined),
      setting: null,
      settingDefaults: new Map<string, unknown>([
        ["examDate", "2027-01-01"],
        ["sprintDays", 14],
        ["aiKey", "keep-secret"],
      ]),
    };
    const utils = new SettingUtils({ plugin });
    plugin.settingUtils = utils;
    utils.addItem({ key: "examDate", type: "textinput", title: "[考期与目标] 考试日期", description: "YYYY-MM-DD", value: "2026-11-20" });
    utils.addItem({ key: "sprintDays", type: "number", title: "[考期与目标] 冲刺姿态阈值", description: "N 天", value: 7 });
    utils.addItem({ key: "feedbackTiming", type: "select", title: "[做题偏好] 反馈时机", description: "反馈", value: "immediate", options: { immediate: "立即" } });
    utils.addItem({ key: "aiModel", type: "textinput", title: "[AI智能体] AI 模型", description: "模型", value: "old-model" });
    utils.addItem({ key: "aiKey", type: "custom", title: "[AI智能体] AI 密钥", description: "密钥", value: "keep-secret", createElement: () => document.createElement("input"), getEleVal: () => undefined, setEleVal: () => {} });
    plugin.setting.open();
    utils.markSettingDialogHost();
    await new Promise((resolve) => setTimeout(resolve, 60));
    const dialog = plugin.setting.element as HTMLElement;
    expect(dialog.classList.contains("lv-exam-setting-dialog")).toBe(true);
    expect(dialog.querySelectorAll("[data-exam-setting-section]")).toHaveLength(3);
    expect(dialog.querySelectorAll(".lv-exam-setting-section-nav__chip")).toHaveLength(3);
    const resetButton = dialog.querySelector<HTMLButtonElement>(".lv-exam-setting-tools__reset")!;
    expect(resetButton).toBeTruthy();
    // 设置搜索仍工作：输入即进入 searching，原生行仍在（由 CSS 隐藏，不卸载）
    const search = dialog.querySelector<HTMLInputElement>(".lv-exam-setting-search__input")!;
    search.value = "模型";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dialog.dataset.examSettingSearching).toBe("true");
    expect(dialog.querySelectorAll(".b3-dialog__body .b3-label")).toHaveLength(5);
    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dialog.dataset.examSettingSearching).toBeUndefined();
    // 点击恢复默认：确认 -> set 默认值（跳过 aiKey）-> save -> 提示
    confirmMock.mockResolvedValue(true);
    resetButton.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(confirmMock).toHaveBeenCalledWith({ title: zh["setting.resetConfirmTitle"], content: zh["setting.resetConfirmContent"] });
    expect(utils.get("examDate")).toBe("2027-01-01");
    expect(utils.get("sprintDays")).toBe(14);
    expect(utils.get("aiModel")).toBe("old-model");
    expect(utils.get("aiKey")).toBe("keep-secret");
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith(zh["setting.resetDone"], 4000, "info");
    expect(resetButton.disabled).toBe(false);
  });
});

describe("A-E-06② 文案与源码门禁", () => {
  it("新增键三处齐全、英文无中文；新模块注释外无裸中文；CSS 不含 :has(", () => {
    const keys = [
      "setting.resetConfirmTitle",
      "setting.resetConfirmContent",
      "setting.resetButton",
      "setting.resetButtonTitle",
      "setting.sectionsLabel",
      "setting.sectionItemCount",
      "setting.sectionJumpTitle",
    ];
    for (const key of keys) {
      expect(zh[key]?.trim(), key).toBeTruthy();
      expect(zhUnderscore[key], key).toBe(zh[key]);
      expect(en[key]?.trim(), key).toBeTruthy();
      expect(en[key], key).not.toMatch(/[\u3400-\u9fff]/);
    }
    const stripComments = (source: string) =>
      source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const rel of ["src/libs/setting-sections.ts", "src/libs/setting-reset.ts"]) {
      expect(stripComments(read(rel)), rel).not.toMatch(/[\u3400-\u9fff]/);
      expect(read(rel), rel).not.toContain("innerHTML");
    }
    const scss = read("src/index.scss");
    expect(scss).not.toContain(":has(");
    expect(scss).toContain(".lv-exam-setting-section");
    expect(scss).toContain(".lv-exam-setting-section-nav__chip");
    expect(scss).toContain(".lv-exam-setting-tools__reset");
    expect(scss).toMatch(/data-exam-setting-searching="true"[\s\S]*?\.lv-exam-setting-section-nav\s*\{[\s\S]*?display:\s*none\s*!important;/);
    // topic#203（孙堃 msg#23143）：分组跳转胶囊视觉收至 30px + 44px 纵向隐形热区，恢复默认主动作按钮仍保 44px
    expect(scss).toMatch(/@media \(max-width: 759px\), \(pointer: coarse\)[\s\S]*?\.lv-exam-setting-section-nav__chip\s*\{[\s\S]*?min-height:\s*30px[\s\S]*?&::after[\s\S]*?height:\s*44px/);
    expect(scss).toMatch(/@media \(max-width: 759px\), \(pointer: coarse\)[\s\S]*?\.lv-exam-setting-tools__reset\s*\{[\s\S]*?min-height:\s*44px/);
    expect(read("src/ui/practice/PracticeTab.svelte")).toContain("resetExamSettings(");
    expect(read("src/bootstrap/commandRegistrars.ts")).toContain("resetExamSettings(");
  });
});
