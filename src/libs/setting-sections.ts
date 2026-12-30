/**
 * 设置弹窗分区导航（A-E-06② 低风险 DOM 增强）：
 * - 在原生 `.b3-label` 行之前插入 10 组标题行（不移动/不重排原生行节点）。
 * - 在设置搜索 host 内插入分组跳转胶囊与「恢复默认」入口，幂等重建。
 * - 设置搜索开启时由 CSS 隐藏 `.b3-dialog__body`（标题行随之隐藏），跳转胶囊隐藏；
 *   `resolveSettingRow` 依赖的原生行/控件节点保持不动。
 */
import type { SettingResetNotify } from "./setting-reset";

export interface SettingSectionInfo {
  group: string;
  count: number;
}

export interface EnsureSettingSectionsOptions {
  dialog: HTMLElement;
  i18n?: Readonly<Record<string, string>>;
  onResetDefaults?: () => void | Promise<void>;
  notify?: SettingResetNotify;
}

const GROUP_PREFIX = /^\[([^\]]+)\]\s*/;
const SECTION_SELECTOR = "[data-exam-setting-section]";
const TOOLS_SELECTOR = "[data-exam-setting-tools]";
const NAV_SELECTOR = "[data-exam-setting-section-nav]";
const JUMP_SELECTOR = "[data-exam-setting-jump]";

function translate(i18n: Readonly<Record<string, string>> | undefined, key: string, fallback: string): string {
  const pack = i18n;
  const value = pack?.[key];
  return typeof value === "string" && value.trim() ? value : fallback;
}

/** 读取原生行的分组：优先装饰后的 dataset/徽章，其次未装饰的 `[分组] 标题` 前缀。 */
export function readSettingRowGroup(row: HTMLElement): string {
  const stored = row.dataset.examGroup?.trim();
  if (stored) return stored;
  const badge = row.querySelector<HTMLElement>(".lv-exam-setting-group")?.textContent?.trim();
  if (badge) return badge;
  const titleText =
    row.querySelector<HTMLElement>(".config-name")?.textContent ??
    row.querySelector<HTMLElement>(".b3-label__text")?.textContent ??
    "";
  const match = GROUP_PREFIX.exec(titleText.trim());
  return match ? match[1].trim() : "";
}

function rowsOf(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(".b3-dialog__body .b3-label"));
}

function scanSections(dialog: HTMLElement): Array<SettingSectionInfo & { firstRow: HTMLElement }> {
  const sections: Array<SettingSectionInfo & { firstRow: HTMLElement }> = [];
  for (const row of rowsOf(dialog)) {
    const group = readSettingRowGroup(row);
    if (!group) continue;
    const last = sections[sections.length - 1];
    if (last && last.group === group) {
      last.count += 1;
    } else {
      sections.push({ group, count: 1, firstRow: row });
    }
  }
  return sections;
}

function jumpToGroup(dialog: HTMLElement, section: SettingSectionInfo & { firstRow: HTMLElement }): void {
  const heading = Array.from(dialog.querySelectorAll<HTMLElement>(SECTION_SELECTOR)).find(
    (element) => element.dataset.examSettingSection === section.group,
  );
  const target = heading ?? section.firstRow;
  const reduceMotion =
    typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  target.scrollIntoView?.({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  const highlightTarget = heading ?? section.firstRow;
  highlightTarget.dataset.examSettingJump = "true";
  if (typeof setTimeout === "function") {
    setTimeout(() => {
      if (highlightTarget.isConnected) delete highlightTarget.dataset.examSettingJump;
    }, 1400);
  }
}

function ensureTools(
  dialog: HTMLElement,
  sections: Array<SettingSectionInfo & { firstRow: HTMLElement }>,
  options: EnsureSettingSectionsOptions,
): void {
  const host = dialog.querySelector<HTMLElement>(".lv-exam-setting-search-host");
  if (!host) return;
  let tools = host.querySelector<HTMLElement>(TOOLS_SELECTOR);
  if (!tools) {
    tools = document.createElement("div");
    tools.className = "lv-exam-setting-tools";
    tools.dataset.examSettingTools = "true";
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", translate(options.i18n, "setting.sectionsLabel", "Settings sections"));
    const bar = host.querySelector<HTMLElement>(".lv-exam-setting-search");
    if (bar) bar.insertAdjacentElement("afterend", tools);
    else host.prepend(tools);
  }
  let nav = tools.querySelector<HTMLElement>(NAV_SELECTOR);
  if (!nav) {
    nav = document.createElement("nav");
    nav.className = "lv-exam-setting-section-nav";
    nav.dataset.examSettingSectionNav = "true";
    nav.setAttribute("aria-label", translate(options.i18n, "setting.sectionsLabel", "Settings sections"));
    tools.prepend(nav);
  }
  const navSig = sections.map((section) => `${section.group}:${section.count}`).join("|");
  if (nav.dataset.examSettingNavSig !== navSig) {
    nav.replaceChildren();
    for (const section of sections) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "lv-exam-setting-section-nav__chip";
      chip.dataset.examSettingJumpChip = section.group;
      chip.textContent = section.group;
      const count = document.createElement("span");
      count.className = "lv-exam-setting-section-nav__count";
      count.textContent = String(section.count);
      chip.appendChild(count);
      chip.title = translate(options.i18n, "setting.sectionJumpTitle", "Jump to {group}").replace("{group}", section.group);
      chip.setAttribute("aria-label", chip.title);
      chip.addEventListener("click", () => jumpToGroup(dialog, section));
      nav.appendChild(chip);
    }
    nav.dataset.examSettingNavSig = navSig;
  }
  let resetButton = tools.querySelector<HTMLButtonElement>(".lv-exam-setting-tools__reset");
  if (!resetButton && typeof options.onResetDefaults === "function") {
    resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "lv-exam-setting-tools__reset";
    const label = translate(options.i18n, "setting.resetButton", "Restore defaults");
    resetButton.textContent = label;
    resetButton.title = translate(options.i18n, "setting.resetButtonTitle", "Restore all default settings (AI key is preserved)");
    resetButton.setAttribute("aria-label", label);
    resetButton.addEventListener("click", async () => {
      if (resetButton?.disabled) return;
      resetButton.disabled = true;
      try {
        await options.onResetDefaults?.();
      } catch (error) {
        options.notify?.(
          `${translate(options.i18n, "setting.saveFailed", "Settings could not be saved")} ${String(
            error instanceof Error ? error.message : error,
          )}`,
          6000,
          "error",
        );
      } finally {
        if (resetButton?.isConnected) resetButton.disabled = false;
      }
    });
    tools.appendChild(resetButton);
  }
}

/**
 * 幂等插入/刷新 9 组标题行与顶部跳转/恢复默认工具条；返回当前分组信息。
 * 重复调用不会产生重复标题或重复工具条，也绝不移动原生 `.b3-label` 节点。
 */
export function ensureSettingSections(options: EnsureSettingSectionsOptions): SettingSectionInfo[] {
  const { dialog } = options;
  if (!dialog.isConnected) return [];
  const sections = scanSections(dialog);
  if (!sections.length) return [];
  const sig = sections.map((section) => `${section.group}:${section.count}`).join("|");
  const headings = Array.from(dialog.querySelectorAll<HTMLElement>(SECTION_SELECTOR));
  const placementOk =
    headings.length === sections.length &&
    sections.every((section, index) => {
      const heading = headings[index];
      return (
        heading.dataset.examSettingSection === section.group &&
        heading.nextElementSibling === section.firstRow &&
        section.firstRow.previousElementSibling === heading
      );
    });
  if (dialog.dataset.examSettingSectionsSig !== sig || !placementOk) {
    for (const heading of headings) heading.remove();
    for (const section of sections) {
      const heading = document.createElement("div");
      heading.className = "lv-exam-setting-section";
      heading.dataset.examSettingSection = section.group;
      heading.setAttribute("role", "heading");
      heading.setAttribute("aria-level", "3");
      const title = document.createElement("span");
      title.className = "lv-exam-setting-section__title";
      title.textContent = section.group;
      const count = document.createElement("span");
      count.className = "lv-exam-setting-section__count";
      count.textContent = translate(options.i18n, "setting.sectionItemCount", "{n} items").replace(
        "{n}",
        String(section.count),
      );
      heading.append(title, count);
      section.firstRow.insertAdjacentElement("beforebegin", heading);
    }
    dialog.dataset.examSettingSectionsSig = sig;
  }
  ensureTools(dialog, sections, options);
  return sections.map(({ group, count }) => ({ group, count }));
}

/** 移除注入的分区标题/工具条（弹窗销毁或重建时调用，不触碰原生行）。 */
export function clearSettingSections(dialog: HTMLElement | null | undefined): void {
  if (!dialog) return;
  dialog.querySelectorAll<HTMLElement>(SECTION_SELECTOR).forEach((element) => element.remove());
  dialog.querySelectorAll<HTMLElement>(TOOLS_SELECTOR).forEach((element) => element.remove());
  delete dialog.dataset.examSettingSectionsSig;
}

export { JUMP_SELECTOR };
