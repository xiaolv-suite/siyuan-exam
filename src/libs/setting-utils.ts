/*
 * Copyright (c) 2023 by frostime. All Rights Reserved.
 * @Author       : frostime
 * @Date         : 2023-12-17 18:28:19
 * @FilePath     : /src/libs/setting-utils.ts
 * @LastEditTime : 2024-05-01 17:44:16
 * @Description  :
 */

import { isImeComposing } from "./core/lv-ime";
import { Plugin, Setting } from "siyuan";
import { ensureLegacyAiKeyMigratedForSave } from "../ai/secrets";
import { SETTING_SEARCH_KEYWORDS, type SettingsSearchEntry } from "../core/settingsSearch";
import { watchSiYuanTheme } from "./lv-theme";
import { mountSettingSearch } from "./setting-search";
import { clearSettingSections, ensureSettingSections } from "./setting-sections";
import { resetExamSettings } from "./setting-reset";

/**
 * The default function to get the value of the element
 * @param type
 * @returns
 */
const createDefaultGetter = (type: TSettingItemType) => {
  let getter: (ele: HTMLElement) => any;
  switch (type) {
    case "checkbox":
      getter = (ele: HTMLInputElement) => {
        return ele.checked;
      };
      break;
    case "select":
    case "textinput":
    case "textarea":
      getter = (ele: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) => {
        return ele.value;
      };
      break;
    case "slider":
      getter = (ele: HTMLInputElement) => {
        const value = Number.parseFloat(ele.value);
        return Number.isFinite(value) ? value : null;
      };
      break;
    case "number":
      getter = (ele: HTMLInputElement) => {
        const value = Number.parseFloat(ele.value);
        return Number.isFinite(value) ? value : null;
      };
      break;
    default:
      getter = () => null;
      break;
  }
  return getter;
};

/**
 * The default function to set the value of the element
 * @param type
 * @returns
 */
const createDefaultSetter = (type: TSettingItemType) => {
  let setter: (ele: HTMLElement, value: any) => void;
  switch (type) {
    case "checkbox":
      setter = (ele: HTMLInputElement, value: any) => {
        ele.checked = value;
      };
      break;
    case "select":
    case "slider":
    case "textinput":
    case "textarea":
    case "number":
      setter = (ele: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: any) => {
        ele.value = value;
      };
      break;
    default:
      setter = () => {};
      break;
  }
  return setter;
};

export class SettingUtils {
  plugin: Plugin;
  name: string;
  file: string;

  settings: Map<string, ISettingUtilsItem> = new Map();
  elements: Map<string, HTMLElement> = new Map();
  private markedDialogEl: HTMLElement | null = null;
  private themeUnwatch: (() => void) | null = null;
  private settingSearchCleanup: (() => void) | null = null;
  private settingSearchDialog: HTMLElement | null = null;

  /** Validate settings at the boundary so malformed legacy values cannot
   * reach scheduling, date arithmetic or API requests. */
  private validateValue(key: string, item: ISettingUtilsItem, value: unknown): any {
    if (item.type === "checkbox") return Boolean(value);
    if (item.type === "number" || item.type === "slider") {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n)) throw new Error(`${item.title}必须是有效数字`);
      const min = item.type === "slider" ? item.slider?.min : item.number?.min;
      const max = item.type === "slider" ? item.slider?.max : item.number?.max;
      if (min !== undefined && n < min) throw new Error(`${item.title}不能小于 ${min}`);
      if (max !== undefined && n > max) throw new Error(`${item.title}不能大于 ${max}`);
      if (n < 0) throw new Error(`${item.title}不能为负数`);
      return n;
    }
    if (key === "examDate") {
      const text = String(value ?? "").trim();
      if (!text) return "";
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      if (!match) throw new Error("考试日期格式应为 YYYY-MM-DD");
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const date = new Date(year, month - 1, day);
      if (
        Number.isNaN(date.getTime()) ||
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
      ) {
        throw new Error("考试日期不是有效日期");
      }
      return text;
    }
    if (item.type === "textinput" || item.type === "textarea" || item.type === "select") {
      return String(value ?? "");
    }
    return value;
  }

  /**
   * 分类排版：把标题里遗留的「[分组]」前缀提升为徽章，并为分组首行加分隔。
   * 控件创建时尚未挂载（closest 找不到 .b3-label），推迟到下一帧再装饰；
   * 幂等标记避免 destroy/reopen 循环里重复替换文本节点。
   */
  private decorateSettingGroup(element: HTMLElement, item: ISettingUtilsItem): void {
    const match = /^\[([^\]]+)\]\s*/.exec(item.title);
    if (!match) return;
    const schedule = (task: () => void) => {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(task);
      else setTimeout(task, 0);
    };
    schedule(() => {
      const label = element.closest?.(".b3-label");
      if (!(label instanceof HTMLElement) || label.dataset.examGroupDecorated) return;
      label.dataset.examGroupDecorated = "true";
      label.dataset.examGroup = match[1];
      const textHost =
        label.querySelector<HTMLElement>(".config-name") ??
        label.querySelector<HTMLElement>(".b3-label__text") ??
        label;
      if (textHost) {
        const walker = document.createTreeWalker(textHost, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const value = node.nodeValue ?? "";
          if (value.includes(`[${match[1]}]`)) {
            const badge = document.createElement("span");
            badge.className = "lv-exam-setting-group";
            badge.textContent = match[1];
            const fragment = document.createDocumentFragment();
            fragment.appendChild(badge);
            const rest = value.replace(`[${match[1]}]`, "").trimStart();
            if (rest) fragment.appendChild(document.createTextNode(rest));
            node.parentNode?.replaceChild(fragment, node);
            break;
          }
          node = walker.nextNode();
        }
      }
      const prev = label.previousElementSibling;
      if (!(prev instanceof HTMLElement) || prev.dataset.examGroup !== match[1]) {
        label.classList.add("lv-exam-setting-group-start");
      }
    });
  }

  constructor(args: {
    plugin: Plugin;
    name?: string;
    callback?: (data: any) => void;
    onSaveError?: (error: unknown) => void;
    width?: string;
    height?: string;
  }) {
    this.name = args.name ?? "settings";
    this.plugin = args.plugin;
    this.file = this.name.endsWith(".json") ? this.name : `${this.name}.json`;
    this.plugin.setting = new Setting({
      width: args.width,
      height: args.height,
      confirmCallback: async () => {
        for (const key of this.settings.keys()) {
          this.updateValueFromElement(key);
        }
        const data = this.dump();
        try {
          for (const [key, item] of this.settings) {
            if (item.type !== "button") item.value = this.validateValue(key, item, item.value);
          }
          const validated = this.dump();
          this.plugin.data[this.name] = validated;
          await this.save(validated);
          for (const item of this.settings.values()) {
            if (typeof item.onConfirmSave === "function") {
              await item.onConfirmSave();
            }
          }
        } catch (error) {
          // 设置表单可能已被宿主关闭，保留新值，重新打开后可直接重试保存。
          args.onSaveError?.(error);
          return;
        }
        args.callback?.(data);
      },
      destroyCallback: () => {
        this.disposeThemeWatch();
        //Restore the original value
        for (const key of this.settings.keys()) {
          this.updateElementFromValue(key);
        }
      },
    });
  }

  disposeThemeWatch(): void {
    if (this.themeUnwatch) {
      this.themeUnwatch();
      this.themeUnwatch = null;
    }
    this.disposeSettingSearch();
    this.markedDialogEl = null;
  }

  private disposeSettingSearch(): void {
    this.settingSearchCleanup?.();
    this.settingSearchCleanup = null;
    this.settingSearchDialog = null;
    clearSettingSections(this.markedDialogEl);
  }

  /** 设置弹窗顶栏「恢复默认」：复用共享 reset helper（确认/保留 AI Key/失败提示）。 */
  private async resetDefaults(): Promise<void> {
    await resetExamSettings({
      i18n: (this.plugin as unknown as { i18n?: Readonly<Record<string, string>> }).i18n,
      defaults: (this.plugin as unknown as { settingDefaults?: Iterable<readonly [string, unknown]> }).settingDefaults,
      utils: this,
    });
  }

  private ensureSettingSections(dialogEl: HTMLElement): void {
    if (!dialogEl.querySelector(".b3-dialog__container")) return;
    ensureSettingSections({
      dialog: dialogEl,
      i18n: (this.plugin as unknown as { i18n?: Readonly<Record<string, string>> }).i18n,
      onResetDefaults: () => this.resetDefaults(),
    });
  }

  private collectSettingSearchEntries(): SettingsSearchEntry[] {
    const entries: SettingsSearchEntry[] = [];
    for (const item of this.settings.values()) {
      if (!item || typeof item.key !== "string") continue;
      const rawTitle = String(item.title ?? "");
      const groupMatch = /^\[([^\]]+)\]\s*(.*)$/.exec(rawTitle);
      const rawOptions = (item as { options?: Record<string, unknown> }).options;
      const optionText = rawOptions && typeof rawOptions === "object"
        ? Object.values(rawOptions).filter((value): value is string => typeof value === "string").join(" ")
        : "";
      entries.push({
        id: item.key,
        title: (groupMatch ? groupMatch[2] : rawTitle).trim(),
        description: String(item.description ?? "").trim(),
        group: groupMatch ? groupMatch[1].trim() : "",
        extra: optionText,
        keywords: SETTING_SEARCH_KEYWORDS[item.key] ?? [],
      });
    }
    return entries;
  }

  private resolveSettingSearchRow(id: string): HTMLElement | null {
    const control = this.elements.get(id);
    if (control instanceof HTMLElement) {
      const row = control.closest?.(".b3-label");
      if (row instanceof HTMLElement && row.isConnected) return row;
    }
    if (!this.markedDialogEl?.isConnected) return null;
    const controlInDialog = Array.from(this.markedDialogEl.querySelectorAll<HTMLElement>("[data-exam-key]"))
      .find((element) => element.dataset.examKey === id);
    return controlInDialog?.closest?.(".b3-label") ?? null;
  }

  private ensureSettingSearch(dialogEl: HTMLElement): void {
    if (this.settingSearchCleanup && this.settingSearchDialog === dialogEl) return;
    if (!dialogEl.querySelector(".b3-dialog__container")) return;
    this.disposeSettingSearch();
    this.settingSearchDialog = dialogEl;
    this.settingSearchCleanup = mountSettingSearch({
      dialog: dialogEl,
      i18n: (this.plugin as unknown as { i18n?: Record<string, string> }).i18n,
      entries: () => this.collectSettingSearchEntries(),
      resolveRow: (id) => this.resolveSettingSearchRow(id),
    });
  }

  /** 为思源原生 Setting 弹窗根节点显式挂载作用域类并绑定主题监听，免除 CSS 父选择器查找 */
  markSettingDialogHost(hintElement?: HTMLElement): void {
    const tryMark = (el: unknown): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const dialogEl = el.closest?.(".b3-dialog");
      if (dialogEl instanceof HTMLElement) {
        dialogEl.classList.add("lv-exam-dialog-host", "lv-exam-setting-dialog");
        if (this.markedDialogEl !== dialogEl) {
          this.themeUnwatch?.();
          this.themeUnwatch = null;
          this.disposeSettingSearch();
          this.markedDialogEl = dialogEl;
          this.themeUnwatch = watchSiYuanTheme(dialogEl);
        }
        this.ensureSettingSearch(dialogEl);
        this.ensureSettingSections(dialogEl);
        return true;
      }
      return false;
    };
    if (tryMark(hintElement)) return;
    for (const el of this.elements.values()) {
      if (tryMark(el)) return;
    }
  }

  private scheduleSettingDialogHostMark(element: HTMLElement): void {
    const mark = () => {
      const row = element.closest?.(".b3-label");
      const key = element.dataset?.examKey;
      if (row instanceof HTMLElement && key) row.dataset.examSettingKey = key;
      this.markSettingDialogHost(element);
    };
    mark();
    if (typeof queueMicrotask === "function") {
      queueMicrotask(mark);
    }
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(mark);
    } else {
      setTimeout(mark, 0);
    }
  }

  async load() {
    const data = await this.plugin.loadData(this.file);
    // Never print configuration values: this object may contain an API key.
    console.debug("Load config keys:", data ? Object.keys(data) : []);
    if (data) {
      for (const [key, item] of this.settings) {
        if (data?.[key] === undefined) continue;
        try {
          item.value = this.validateValue(key, item, data[key]);
        } catch (error) {
          // Keep the shipped default and allow the user to correct the field.
          console.warn(`[LvExam] ignoring invalid setting ${key}:`, error);
        }
      }
    }
    this.plugin.data[this.name] = this.dump();
    return data;
  }

  async save(data?: any) {
    data = { ...(data ?? this.dump()) };
    // 安全红线：严禁将明文 aiKey 写入 settings.json；仅在旧 Key 已迁入宿主密钥库后才剥离
    if ("aiKey" in data) {
      const migrated = await ensureLegacyAiKeyMigratedForSave(this.plugin, data.aiKey);
      if (migrated) delete data.aiKey;
    }
    for (const [key, item] of this.settings) {
      if (item.type !== "button" && item.type !== "custom" && data[key] !== undefined) {
        data[key] = this.validateValue(key, item, data[key]);
      }
    }
    await this.plugin.saveData(this.file, data);
    // Keep diagnostics useful without leaking secrets or user-entered endpoints.
    console.debug("Save config keys:", Object.keys(data));
    return data;
  }

  /**
   * read the data after saving
   * @param key key name
   * @returns setting item value
   */
  get(key: string) {
    return this.settings.get(key)?.value;
  }

  /**
   * Set data to this.settings,
   * but do not save it to the configuration file
   * @param key key name
   * @param value value
   */
  set(key: string, value: any) {
    const item = this.settings.get(key);
    if (item) {
      item.value = value;
      this.updateElementFromValue(key);
    }
  }

  /**
   * Set and save setting item value
   * If you want to set and save immediately you can use this method
   * @param key key name
   * @param value value
   */
  async setAndSave(key: string, value: any) {
    const item = this.settings.get(key);
    if (item) {
      item.value = value;
      this.updateElementFromValue(key);
      await this.save();
    }
  }

  /**
   * Read in the value of element instead of setting obj in real time
   * @param key key name
   * @param apply whether to apply the value to the setting object
   *        if true, the value will be applied to the setting object
   * @returns value in html
   */
  take(key: string, apply: boolean = false) {
    const item = this.settings.get(key);
    const element = this.elements.get(key) as any;
    if (!element) {
      return;
    }
    if (apply) {
      this.updateValueFromElement(key);
    }
    return item.getEleVal(element);
  }

  /**
   * Read data from html and save it
   * @param key key name
   * @param value value
   * @return value in html
   */
  async takeAndSave(key: string) {
    const value = this.take(key, true);
    await this.save();
    return value;
  }

  /**
   * Disable setting item
   * @param key key name
   */
  disable(key: string) {
    const element = this.elements.get(key) as any;
    if (element) {
      element.disabled = true;
    }
  }

  /**
   * Enable setting item
   * @param key key name
   */
  enable(key: string) {
    const element = this.elements.get(key) as any;
    if (element) {
      element.disabled = false;
    }
  }

  /**
   * 将设置项目导出为 JSON 对象
   * @returns object
   */
  dump(): object {
    const data: any = {};
    for (const [key, item] of this.settings) {
      if (item.type === "button") continue;
      data[key] = item.value;
    }
    return data;
  }

  addItem(item: ISettingUtilsItem) {
    this.settings.set(item.key, item);
    const IsCustom = item.type === "custom";
    const error =
      IsCustom && (item.createElement === undefined || item.getEleVal === undefined || item.setEleVal === undefined);
    if (error) {
      console.error("The custom setting item must have createElement, getEleVal and setEleVal methods");
      return;
    }

    if (item.getEleVal === undefined) {
      item.getEleVal = createDefaultGetter(item.type);
    }
    if (item.setEleVal === undefined) {
      item.setEleVal = createDefaultSetter(item.type);
    }

    if (item.createElement === undefined) {
      const itemElement = this.createDefaultElement(item);
      this.elements.set(item.key, itemElement);
      this.plugin.setting.addItem({
        title: item.title,
        description: item?.description,
        direction: item?.direction,
        createActionElement: () => {
          this.updateElementFromValue(item.key);
          const element = this.getElement(item.key);
          if (element instanceof HTMLElement) {
            this.decorateSettingGroup(element, item);
            this.scheduleSettingDialogHostMark(element);
          }
          return element;
        },
      });
    } else {
      this.plugin.setting.addItem({
        title: item.title,
        description: item?.description,
        direction: item?.direction,
        createActionElement: () => {
          const val = this.get(item.key);
          const element = item.createElement(val);
          element?.classList?.add("lv-exam-setting-control");
          if (element?.dataset) element.dataset.examKey = item.key;
          if (element instanceof HTMLElement) {
            this.decorateSettingGroup(element, item);
            this.scheduleSettingDialogHostMark(element);
          }
          this.elements.set(item.key, element);
          return element;
        },
      });
    }
  }

  createDefaultElement(item: ISettingUtilsItem) {
    let itemElement: HTMLElement;
    //阻止思源内置的回车键确认
    const preventEnterConfirm = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        if (!isImeComposing(e)) e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    switch (item.type) {
      case "checkbox": {
        const element: HTMLInputElement = document.createElement("input");
        element.type = "checkbox";
        element.checked = item.value;
        element.className = "b3-switch fn__flex-center";
        itemElement = element;
        element.onchange = item.action?.callback ?? (() => {});
        break;
      }
      case "select": {
        const selectElement: HTMLSelectElement = document.createElement("select");
        selectElement.className = "b3-select fn__flex-center fn__size200";
        const options = item?.options ?? {};
        for (const val in options) {
          const optionElement = document.createElement("option");
          const text = options[val];
          optionElement.value = val;
          optionElement.text = text;
          selectElement.appendChild(optionElement);
        }
        selectElement.value = item.value;
        selectElement.onchange = item.action?.callback ?? (() => {});
        itemElement = selectElement;
        break;
      }
      case "slider": {
        const sliderElement: HTMLInputElement = document.createElement("input");
        sliderElement.type = "range";
        sliderElement.className = "b3-slider fn__size200 b3-tooltips b3-tooltips__n";
        sliderElement.ariaLabel = item.value;
        sliderElement.min = item.slider?.min.toString() ?? "0";
        sliderElement.max = item.slider?.max.toString() ?? "100";
        sliderElement.step = item.slider?.step.toString() ?? "1";
        sliderElement.value = item.value;
        sliderElement.onchange = () => {
          sliderElement.ariaLabel = sliderElement.value;
          item.action?.callback();
        };
        itemElement = sliderElement;
        break;
      }
      case "textinput": {
        const textInputElement: HTMLInputElement = document.createElement("input");
        textInputElement.type = item.password ? "password" : "text";
        textInputElement.className = "b3-text-field fn__flex-center fn__size200";
        textInputElement.value = item.value;
        textInputElement.onchange = item.action?.callback ?? (() => {});
        itemElement = textInputElement;
        textInputElement.addEventListener("keydown", preventEnterConfirm);
        break;
      }
      case "textarea": {
        const textareaElement: HTMLTextAreaElement = document.createElement("textarea");
        textareaElement.className = "b3-text-field fn__block";
        textareaElement.value = item.value;
        textareaElement.onchange = item.action?.callback ?? (() => {});
        itemElement = textareaElement;
        break;
      }
      case "number": {
        const numberElement: HTMLInputElement = document.createElement("input");
        numberElement.type = "number";
        numberElement.inputMode = "numeric";
        numberElement.className = "b3-text-field fn__flex-center fn__size200";
        numberElement.value = item.value;
        if (item.number?.min !== undefined) numberElement.min = String(item.number.min);
        if (item.number?.max !== undefined) numberElement.max = String(item.number.max);
        if (item.number?.step !== undefined) numberElement.step = String(item.number.step);
        numberElement.onchange = item.action?.callback ?? (() => {});
        itemElement = numberElement;
        numberElement.addEventListener("keydown", preventEnterConfirm);
        break;
      }
      case "button": {
        const buttonElement: HTMLButtonElement = document.createElement("button");
        buttonElement.className = "b3-button b3-button--outline fn__flex-center fn__size200";
        buttonElement.innerText = item.button?.label ?? "Button";
        buttonElement.setAttribute("aria-label", item.title);
        buttonElement.onclick = item.button?.callback ?? (() => {});
        itemElement = buttonElement;
        break;
      }
      case "hint": {
        const hintElement: HTMLElement = document.createElement("div");
        hintElement.className = "b3-label fn__flex-center";
        itemElement = hintElement;
        break;
      }
    }
    if (itemElement instanceof HTMLInputElement || itemElement instanceof HTMLTextAreaElement || itemElement instanceof HTMLSelectElement) {
      itemElement.setAttribute("aria-label", item.title);
      if (item.placeholder && "placeholder" in itemElement) itemElement.placeholder = item.placeholder;
      if (item.spellcheck !== undefined) itemElement.spellcheck = item.spellcheck;
    }
    itemElement?.classList?.add("lv-exam-setting-control");
    if (itemElement?.dataset) itemElement.dataset.examKey = item.key;
    return itemElement;
  }

  /**
   * return the setting element
   * @param key key name
   * @returns element
   */
  getElement(key: string) {
    // let item = this.settings.get(key);
    const element = this.elements.get(key) as any;
    return element;
  }

  private updateValueFromElement(key: string) {
    const item = this.settings.get(key);
    if (item.type === "button") return;
    const element = this.elements.get(key) as any;
    item.value = item.getEleVal(element);
  }

  private updateElementFromValue(key: string) {
    const item = this.settings.get(key);
    if (item.type === "button") return;
    const element = this.elements.get(key) as any;
    item.setEleVal(element, item.value);
  }
}
