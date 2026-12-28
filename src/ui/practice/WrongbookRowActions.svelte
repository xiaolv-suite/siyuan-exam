<script module lang="ts">
  export interface RowAction {
    key: string;
    label: string;
    icon: string;
    title?: string;
    variant?: "primary" | "ghost" | "default";
    extraStyle?: string;
    disabled?: boolean;
    busy?: boolean;
    onclick: (event: MouseEvent) => void;
  }
</script>

<script lang="ts">
  import Icon from "../shared/Icon.svelte";
  import { onDestroy, tick } from "svelte";
  import { lvSurfaceStack } from "../../libs/lv-notice-kit";

  interface Props {
    t: (k: string, fb?: string) => string;
    primary: RowAction[];
    more: RowAction[];
    rowKey?: string;
  }

  let { t, primary, more, rowKey = "" }: Props = $props();

  const uid = $props.id();
  let open = $state(false);
  let sheet = $state(false);
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLDivElement | undefined = $state();
  let menuStyle = $state("");
  let surfaceCleanup: (() => void) | null = null;
  let listenersAttached = false;

  function classFor(action: RowAction): string {
    if (action.variant === "primary") return "lv-btn sm lv-btn--primary";
    if (action.variant === "ghost") return "lv-btn sm lv-btn--ghost";
    return "lv-btn sm";
  }

  function removeWindowListeners() {
    if (!listenersAttached || typeof document === "undefined") return;
    listenersAttached = false;
    document.removeEventListener("pointerdown", handleOutsidePointer, true);
    document.removeEventListener("keydown", handleDocumentKeydown, true);
    document.removeEventListener("scroll", handleOutsideScroll, true);
    window.removeEventListener("resize", handleResize);
  }

  function addWindowListeners() {
    if (listenersAttached || typeof document === "undefined") return;
    listenersAttached = true;
    document.addEventListener("pointerdown", handleOutsidePointer, true);
    document.addEventListener("keydown", handleDocumentKeydown, true);
    document.addEventListener("scroll", handleOutsideScroll, true);
    window.addEventListener("resize", handleResize);
  }

  function focusTrigger() {
    if (triggerEl?.isConnected) triggerEl.focus();
  }

  function closeMenu(refocus = false) {
    if (!open) return;
    open = false;
    removeWindowListeners();
    surfaceCleanup?.();
    surfaceCleanup = null;
    if (refocus) focusTrigger();
  }

  function handleOutsidePointer(event: PointerEvent) {
    const target = event.target;
    if (target instanceof Node && (menuEl?.contains(target) || triggerEl?.contains(target))) return;
    closeMenu(false);
  }

  function handleOutsideScroll(event: Event) {
    const target = event.target;
    if (target instanceof Node && menuEl?.contains(target)) return;
    closeMenu(false);
  }

  function handleResize() {
    closeMenu(false);
  }

  function handleDocumentKeydown(event: KeyboardEvent) {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeMenu(true);
  }

  function focusMenuItem(index: number) {
    const items = Array.from(menuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
    if (!items.length) return;
    const normalized = ((index % items.length) + items.length) % items.length;
    items[normalized]?.focus();
  }

  function handleMenuKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const items = Array.from(menuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      const current = items.indexOf(document.activeElement as HTMLElement);
      focusMenuItem(current + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const items = Array.from(menuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      const current = items.indexOf(document.activeElement as HTMLElement);
      focusMenuItem(current <= 0 ? items.length - 1 : current - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusMenuItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusMenuItem(-1);
    } else if (event.key === "Tab") {
      closeMenu(false);
    }
  }

  function positionMenu() {
    if (!triggerEl || !menuEl || typeof window === "undefined") return;
    const margin = 8;
    const gap = 4;
    const triggerRect = triggerEl.getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    const viewportW = window.innerWidth || 1024;
    const viewportH = window.innerHeight || 768;
    const width = Math.min(menuRect.width || 208, viewportW - margin * 2);
    let left = triggerRect.right - width;
    left = Math.min(Math.max(margin, left), Math.max(margin, viewportW - width - margin));
    let top = triggerRect.bottom + gap;
    if (top + menuRect.height > viewportH - margin) {
      const above = triggerRect.top - menuRect.height - gap;
      top = above >= margin ? above : Math.max(margin, viewportH - menuRect.height - margin);
    }
    menuStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;`;
  }

  async function toggleMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (open) {
      closeMenu(true);
      return;
    }
    if (!more.length) return;
    sheet = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 680px)").matches;
    open = true;
    menuStyle = "";
    addWindowListeners();
    surfaceCleanup = lvSurfaceStack.push({
      id: `${uid}-menu`,
      type: "menu",
      layer: "popover",
      priority: 150,
      dismiss: () => {
        closeMenu(true);
        return true;
      },
    });
    await tick();
    if (!open) return;
    if (!sheet) positionMenu();
    focusMenuItem(0);
  }

  function runAction(action: RowAction, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    closeMenu(false);
    action.onclick(event);
  }

  onDestroy(() => {
    removeWindowListeners();
    surfaceCleanup?.();
    surfaceCleanup = null;
  });
</script>

<div class="lv-wb-actions" data-wrongbook-actions={rowKey}>
  {#each primary as action (action.key)}
    <button
      type="button"
      class={classFor(action)}
      style={action.extraStyle ?? ""}
      title={action.title}
      disabled={action.disabled}
      aria-busy={action.busy}
      onclick={(event) => runAction(action, event)}
    >
      <Icon name={action.icon} size={12} /> {action.busy ? "…" : action.label}
    </button>
  {/each}
  {#if more.length}
    <button
      type="button"
      class="lv-btn sm lv-btn--ghost lv-wb-actions-trigger"
      bind:this={triggerEl}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? `${uid}-menu` : undefined}
      aria-label={t("wrongbook.moreActionsAria", "更多操作")}
      title={t("wrongbook.moreActionsAria", "更多操作")}
      onclick={toggleMenu}
    >
      {t("wrongbook.moreActions", "更多")} <span class="lv-wb-actions-caret" aria-hidden="true">▾</span>
    </button>
  {/if}
</div>

{#if open}
  {#if sheet}
    <div class="lv-wb-actions-backdrop" aria-hidden="true"></div>
  {/if}
  <div
    bind:this={menuEl}
    id={`${uid}-menu`}
    class="lv-wb-actions-menu {sheet ? 'is-sheet' : ''}"
    style={sheet ? "" : menuStyle}
    role="menu"
    aria-label={t("wrongbook.moreActionsAria", "更多操作")}
    tabindex="-1"
    onkeydown={handleMenuKeydown}
  >
    {#if sheet}
      <div class="lv-wb-actions-sheet-head">
        <span>{t("wrongbook.moreActions", "更多")}</span>
        <button
          type="button"
          class="lv-wb-actions-sheet-close"
          aria-label={t("common.close", "收起")}
          onclick={() => closeMenu(true)}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    {/if}
    {#each more as action (action.key)}
      <button
        type="button"
        class="lv-wb-actions-item"
        role="menuitem"
        title={action.title}
        disabled={action.disabled}
        onclick={(event) => runAction(action, event)}
      >
        <Icon name={action.icon} size={13} />
        <span>{action.label}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .lv-wb-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .lv-wb-actions-trigger {
    gap: 4px;
  }

  .lv-wb-actions-caret {
    font-size: 12px;
    line-height: 1;
    opacity: 0.75;
  }

  .lv-wb-actions-menu {
    position: fixed;
    z-index: var(--lv-z-pop, 1000);
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 208px;
    max-width: calc(100vw - 16px);
    max-height: min(60vh, 420px);
    overflow-y: auto;
    padding: 5px;
    background: var(--lv-surface);
    color: var(--lv-text);
    border: 1px solid var(--lv-ctl-border, var(--lv-border));
    border-radius: var(--lv-r-3, 10px);
    box-shadow: var(--lv-sh-2);
  }

  .lv-wb-actions-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 34px;
    padding: 7px 9px;
    border: 0;
    border-radius: var(--lv-r-1, 6px);
    background: transparent;
    color: var(--lv-text);
    font-size: 12.5px;
    line-height: 1.35;
    text-align: left;
    cursor: pointer;
  }

  .lv-wb-actions-item:hover,
  .lv-wb-actions-item:focus-visible {
    background: var(--lv-surface-2);
    outline: none;
  }

  .lv-wb-actions-item:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .lv-wb-actions-backdrop {
    position: fixed;
    inset: 0;
    z-index: calc(var(--lv-z-pop, 1000) - 1);
    background: var(--lv-overlay);
  }

  .lv-wb-actions-menu.is-sheet {
    left: 0 !important;
    right: 0;
    bottom: 0;
    top: auto !important;
    width: 100%;
    min-width: 0;
    max-width: none;
    max-height: 72dvh;
    padding: 6px 10px calc(10px + env(safe-area-inset-bottom, 0px));
    border-radius: 16px 16px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    box-shadow: var(--lv-sh-2);
  }

  .lv-wb-actions-sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 4px 6px 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--lv-text-2);
  }

  .lv-wb-actions-sheet-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin: -6px -6px -6px 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--lv-text-2);
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }

  .lv-wb-actions-sheet-close:hover {
    background: var(--lv-surface-2);
  }

  .lv-wb-actions-menu.is-sheet .lv-wb-actions-item {
    min-height: 44px;
    padding: 10px 8px;
    font-size: 13.5px;
  }
</style>
