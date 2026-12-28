/**
 * 设置弹窗搜索条（快赢 · exam 仓）。
 *
 * 原生思源 Setting 弹窗由宿主渲染；本模块只负责向弹窗注入只读搜索条、
 * 结果面板与键盘跳转：不改任何设置值、不卸载原生表单项，隐藏只走 CSS。
 */
import { searchSettingsEntries, type SettingsSearchEntry, type SettingsSearchHit } from "../core/settingsSearch";

export interface SettingSearchMountOptions {
  dialog: HTMLElement;
  i18n?: Readonly<Record<string, string>>;
  entries: () => SettingsSearchEntry[];
  resolveRow: (id: string) => HTMLElement | null;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const FOCUSABLE_SELECTOR = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function createIcon(kind: "search" | "clear"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", kind === "search" ? "15" : "14");
  svg.setAttribute("height", kind === "search" ? "15" : "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (kind === "search") {
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "11");
    circle.setAttribute("cy", "11");
    circle.setAttribute("r", "7");
    svg.appendChild(circle);
    const line = document.createElementNS(SVG_NS, "path");
    line.setAttribute("d", "m20 20-3.6-3.6");
    svg.appendChild(line);
  } else {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M6 6l12 12M18 6 6 18");
    svg.appendChild(path);
  }
  return svg;
}

function asElement(value: unknown): HTMLElement | null {
  return typeof Element !== "undefined" && value instanceof Element && value instanceof HTMLElement ? value : null;
}

/** 挂载搜索条并返回清理函数（弹窗关闭时调用）。 */
export function mountSettingSearch(options: SettingSearchMountOptions): () => void {
  const { dialog, i18n, entries, resolveRow } = options;
  if (typeof document === "undefined" || !dialog || !dialog.isConnected) return () => {};
  const container = dialog.querySelector<HTMLElement>(".b3-dialog__container");
  if (!container) return () => {};

  const pack: Readonly<Record<string, string>> | undefined = i18n;
  const t = (key: string, fallback: string): string => {
    const value = pack ? pack[key] : undefined;
    return typeof value === "string" && value.trim() ? value : fallback;
  };

  const host = document.createElement("div");
  host.className = "lv-exam-setting-search-host";
  host.dataset.examSettingSearch = "host";

  const bar = document.createElement("div");
  bar.className = "lv-exam-setting-search";
  bar.setAttribute("role", "search");
  const icon = createIcon("search");
  icon.classList.add("lv-exam-setting-search__icon");

  const input = document.createElement("input");
  input.type = "search";
  input.className = "b3-text-field lv-exam-setting-search__input";
  input.placeholder = t("setting.search.placeholder", "Search settings…");
  input.setAttribute("aria-label", t("setting.search.aria", "Search settings (press / or Ctrl+K to focus)"));
  input.title = t("setting.search.shortcutHint", "Press / or Ctrl+K to focus settings search");
  input.setAttribute("aria-keyshortcuts", "Control+K Meta+K /");
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("enterkeyhint", "search");

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "lv-exam-setting-search__clear";
  clearButton.hidden = true;
  clearButton.setAttribute("aria-label", t("setting.search.clear", "Clear settings search"));
  clearButton.appendChild(createIcon("clear"));
  bar.append(icon, input, clearButton);

  const resultsPanel = document.createElement("section");
  resultsPanel.className = "lv-exam-setting-search__results";
  resultsPanel.hidden = true;
  resultsPanel.setAttribute("role", "region");
  resultsPanel.setAttribute("aria-label", t("setting.search.resultsLabel", "Settings search results"));
  const status = document.createElement("div");
  status.className = "lv-exam-setting-search__status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("div");
  list.className = "lv-exam-setting-search__list";
  const empty = document.createElement("div");
  empty.className = "lv-exam-setting-search__empty";
  empty.hidden = true;
  const emptyTitle = document.createElement("strong");
  const emptyHint = document.createElement("span");
  empty.append(emptyTitle, emptyHint);
  resultsPanel.append(status, list, empty);
  host.append(bar, resultsPanel);

  const body = container.querySelector<HTMLElement>(":scope > .b3-dialog__body");
  const header = container.querySelector<HTMLElement>(":scope > .b3-dialog__header");
  if (header) header.insertAdjacentElement("afterend", host);
  else if (body) body.insertAdjacentElement("beforebegin", host);
  else container.prepend(host);

  let disposed = false;
  let query = "";
  let hits: SettingsSearchHit[] = [];
  let hitTimer: ReturnType<typeof setTimeout> | null = null;
  let hitRow: HTMLElement | null = null;
  let hitRowAddedTabIndex = false;
  let lastFocus: HTMLElement | null = null;

  function clearHighlight(): void {
    if (hitTimer) {
      clearTimeout(hitTimer);
      hitTimer = null;
    }
    if (hitRow) {
      hitRow.removeAttribute("data-exam-setting-hit");
      if (hitRowAddedTabIndex) hitRow.removeAttribute("tabindex");
      hitRow = null;
      hitRowAddedTabIndex = false;
    }
    dialog.querySelectorAll<HTMLElement>('[data-exam-setting-hit="true"]').forEach((row) => row.removeAttribute("data-exam-setting-hit"));
  }

  function focusInput(): void {
    input.focus();
    input.select();
  }

  function focusResult(index: number): void {
    const buttons = list.querySelectorAll<HTMLButtonElement>("[data-exam-search-result]");
    if (!buttons.length) return;
    buttons[Math.max(0, Math.min(index, buttons.length - 1))]?.focus();
  }

  function render(): void {
    if (disposed) return;
    clearHighlight();
    const active = query.trim().length > 0;
    clearButton.hidden = !query;
    resultsPanel.hidden = !active;
    if (!active) {
      delete dialog.dataset.examSettingSearching;
      status.textContent = "";
      list.replaceChildren();
      empty.hidden = true;
      hits = [];
      return;
    }
    hits = searchSettingsEntries(entries(), query);
    dialog.dataset.examSettingSearching = "true";
    status.textContent = t("setting.search.resultsCount", "{n} settings found").replace("{n}", String(hits.length));
    list.replaceChildren();
    empty.hidden = hits.length > 0;
    if (hits.length === 0) {
      emptyTitle.textContent = t("setting.search.noResults", "No settings match “{query}”").replace("{query}", query.trim());
      emptyHint.textContent = t("setting.search.noResultsHint", "Try a feature name or keyword, or press Esc to clear");
    }
    hits.forEach((hit, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lv-exam-setting-search__item";
      button.dataset.examSearchResult = hit.id;
      const main = document.createElement("span");
      main.className = "lv-exam-setting-search__item-main";
      const title = document.createElement("span");
      title.className = "lv-exam-setting-search__item-title";
      title.textContent = hit.title || hit.id;
      main.appendChild(title);
      if (hit.description) {
        const description = document.createElement("span");
        description.className = "lv-exam-setting-search__item-desc";
        description.textContent = hit.description;
        main.appendChild(description);
      }
      button.appendChild(main);
      if (hit.group) {
        const group = document.createElement("span");
        group.className = "lv-exam-setting-search__item-group";
        group.textContent = hit.group;
        button.appendChild(group);
      }
      button.addEventListener("click", () => openHit(hit));
      button.addEventListener("keydown", (event) => handleResultKeydown(event, index));
      list.appendChild(button);
    });
  }

  function openHit(hit: SettingsSearchHit): void {
    if (disposed) return;
    clearHighlight();
    query = "";
    input.value = "";
    render();
    const row = resolveRow(hit.id);
    if (!row || !row.isConnected) return;
    hitRow = row;
    row.setAttribute("data-exam-setting-hit", "true");
    hitTimer = setTimeout(() => {
      hitTimer = null;
      if (hitRow) {
        hitRow.removeAttribute("data-exam-setting-hit");
        if (hitRowAddedTabIndex) hitRow.removeAttribute("tabindex");
        hitRow = null;
        hitRowAddedTabIndex = false;
      }
    }, 1800);
    const reduceMotion = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    row.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    const focusTarget = Array.from(row.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).find((element) => element.getClientRects().length > 0);
    if (focusTarget) {
      focusTarget.focus({ preventScroll: true });
    } else {
      if (!row.hasAttribute("tabindex")) {
        row.setAttribute("tabindex", "-1");
        hitRowAddedTabIndex = true;
      }
      row.focus({ preventScroll: true });
    }
  }

  function handleInput(): void {
    query = input.value;
    render();
  }

  function restoreFocus(): void {
    if (lastFocus && lastFocus.isConnected && !host.contains(lastFocus) && !lastFocus.hasAttribute("disabled")) {
      lastFocus.focus({ preventScroll: true });
    } else {
      input.blur();
    }
  }

  function handleInputKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (query) {
        query = "";
        input.value = "";
        render();
        focusInput();
      } else {
        restoreFocus();
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (hits.length > 0) openHit(hits[0]);
      return;
    }
    if (event.key === "ArrowDown" && hits.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      focusResult(0);
    }
  }

  function handleResultKeydown(event: KeyboardEvent, index: number): void {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusResult((index + 1) % Math.max(1, hits.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index <= 0) focusInput();
      else focusResult(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusResult(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusResult(hits.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      query = "";
      input.value = "";
      render();
      focusInput();
    }
  }

  function hasOtherDialogOnTop(): boolean {
    const dialogs = Array.from(document.querySelectorAll<HTMLElement>(".b3-dialog")).filter((element) => element.isConnected);
    if (dialogs.length <= 1) return false;
    return dialogs.some((element) => element !== dialog && !dialog.contains(element));
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (disposed || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return;
    if (!dialog.isConnected || hasOtherDialogOnTop()) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      event.stopPropagation();
      focusInput();
      return;
    }
    const target = asElement(event.target);
    const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable));
    if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      focusInput();
      return;
    }
    if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      query = "";
      input.value = "";
      render();
      focusInput();
    }
  }

  function handleFocusIn(event: FocusEvent): void {
    if (disposed) return;
    const target = asElement(event.target);
    if (target && !host.contains(target)) lastFocus = target;
  }

  input.addEventListener("input", handleInput);
  input.addEventListener("keydown", handleInputKeydown);
  clearButton.addEventListener("click", () => {
    query = "";
    input.value = "";
    render();
    focusInput();
  });
  dialog.addEventListener("focusin", handleFocusIn);
  window.addEventListener("keydown", handleWindowKeydown);

  return () => {
    if (disposed) return;
    disposed = true;
    clearHighlight();
    window.removeEventListener("keydown", handleWindowKeydown);
    dialog.removeEventListener("focusin", handleFocusIn);
    host.remove();
    if (dialog.dataset.examSettingSearching) delete dialog.dataset.examSettingSearching;
  };
}
