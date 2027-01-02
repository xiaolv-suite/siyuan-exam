<script lang="ts">
  import { isImeComposing } from "@/libs/core/lv-ime";
  import { lvSurfaceStack } from "@/libs/lv-notice-kit";
  import type { Question } from "@/core/types";
  import Icon from "../shared/Icon.svelte";
  import { detectHotkeyConflicts, handleTablistKeydown, isInputTarget } from "./services/practiceKeyboardService";
  import { createFocusTrap, type FocusTrapInstance } from "@/libs/lv-focus-trap";

  interface Props {
    open: boolean;
    version: string;
    title: string;
    onclose: () => void;
    t?: (key: string, fallback?: string) => string;
    conflictContext?: {
      questionType?: Question["type"];
      choiceCount?: number;
      hasFeedback?: boolean;
      feedbackVerdict?: string;
    };
  }

  let { open, version, title, onclose, t, conflictContext }: Props = $props();
  const tr = (key: string, fallback = ""): string => t?.(key, fallback) ?? fallback;
  const conflictWarnings = $derived(detectHotkeyConflicts(conflictContext));

  let hotkeyCategory = $state<"all" | "session" | "recite" | "nav">("all");
  let dialogEl = $state<HTMLDivElement | null>(null);
  let returnFocusEl: HTMLElement | null = null;
  let wasOpen = false;
  let focusTrap: FocusTrapInstance | null = null;
  let surfaceCleanup: (() => void) | null = null;

  $effect(() => {
    if (open && dialogEl) {
      if (!surfaceCleanup) {
        surfaceCleanup = lvSurfaceStack.push({
          id: "lv-exam-shortcuts-help",
          type: "dialog",
          priority: 260,
          dismiss: () => {
            onclose();
            return true;
          },
        });
      }
      if (!wasOpen) {
        wasOpen = true;
        returnFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        queueMicrotask(() => dialogEl?.focus({ preventScroll: true }));
      }
      if (!focusTrap) {
        focusTrap = createFocusTrap(dialogEl, { restoreFocus: false, fallbackToContainer: true });
        focusTrap.activate();
      }
    } else if (!open && (wasOpen || surfaceCleanup)) {
      wasOpen = false;
      surfaceCleanup?.();
      surfaceCleanup = null;
      focusTrap?.release();
      focusTrap = null;
      const target = returnFocusEl;
      returnFocusEl = null;
      queueMicrotask(() => {
        if (target && target.isConnected) target.focus?.({ preventScroll: true });
      });
    }
  });

  $effect(() => () => {
    surfaceCleanup?.();
    surfaceCleanup = null;
    focusTrap?.release();
    focusTrap = null;
  });
</script>

<svelte:window onkeydown={(e) => { if (open && !isImeComposing(e) && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Escape" || (e.key === "?" && !isInputTarget(e.target)))) { e.preventDefault(); e.stopPropagation(); onclose(); } }} />

{#if open}
  <button type="button" class="lv-hotkeys-backdrop" tabindex="-1" aria-hidden="true" onclick={onclose}></button>
  <div class="lv-hotkeys-wrap" role="dialog" aria-modal="true" aria-labelledby="lv-hotkeys-title">
    <div bind:this={dialogEl} tabindex="-1" class="lv-hotkeys-card">
      <div class="lv-row" style="justify-content:space-between;margin:0 0 14px">
        <div class="lv-dialog-title-wrap">
          <span class="lv-dialog-title-icon"><Icon name="activity" size={13} /></span>
          <span id="lv-hotkeys-title">{title}</span>
          <span class="lv-dialog-title-tag">v{version}</span>
        </div>
        <button class="lv-btn sm lv-btn--ghost" onclick={onclose} aria-label="关闭"><Icon name="close" size={13} /></button>
      </div>
      <div class="lv-session-dock" role="tablist" tabindex="-1" aria-label="快捷键分类" style="margin:0 0 12px;width:100%" onkeydown={handleTablistKeydown}>
        <button type="button" role="tab" tabindex={hotkeyCategory === "all" ? 0 : -1} class="lv-chip" class:acc={hotkeyCategory === "all"} aria-selected={hotkeyCategory === "all"} onclick={() => hotkeyCategory = "all"}>{tr("e2.shortcuts.catAll", "全部")}</button>
        <button type="button" role="tab" tabindex={hotkeyCategory === "session" ? 0 : -1} class="lv-chip" class:acc={hotkeyCategory === "session"} aria-selected={hotkeyCategory === "session"} onclick={() => hotkeyCategory = "session"}>{tr("e2.shortcuts.catSession", "做题台")}</button>
        <button type="button" role="tab" tabindex={hotkeyCategory === "recite" ? 0 : -1} class="lv-chip" class:acc={hotkeyCategory === "recite"} aria-selected={hotkeyCategory === "recite"} onclick={() => hotkeyCategory = "recite"}>{tr("e2.shortcuts.catRecite", "纸面背诵")}</button>
        <button type="button" role="tab" tabindex={hotkeyCategory === "nav" ? 0 : -1} class="lv-chip" class:acc={hotkeyCategory === "nav"} aria-selected={hotkeyCategory === "nav"} onclick={() => hotkeyCategory = "nav"}>{tr("e2.shortcuts.catNav", "全局导航")}</button>
      </div>
      <div class="lv-hotkeys-grid" role="region" aria-label="快捷键清单">
        {#if hotkeyCategory === "all" || hotkeyCategory === "session"}
          <div class="lv-hotkeys-row"><span class="lv-kbd">A</span> - <span class="lv-kbd">J</span><span>{tr("e2.shortcuts.selectOption", "快速选择单选 / 多选选项")}</span></div>
          <div class="lv-hotkeys-row"><span><span class="lv-kbd">1</span>/<span class="lv-kbd">T</span> · <span class="lv-kbd">2</span>/<span class="lv-kbd">F</span></span><span>{tr("e2.shortcuts.judgeTrueFalse", "判断题快速选择「对 / 错」（答题态优先于把握度）")}</span></div>
          <div class="lv-hotkeys-row"><span><span class="lv-kbd">Enter</span> / <span class="lv-kbd">Space</span></span><span>{tr("e2.shortcuts.confirmNext", "确认作答 / 判分后下一题")}</span></div>
          <div class="lv-hotkeys-row"><span><span class="lv-kbd">J</span> / <span class="lv-kbd">K</span></span><span>{tr("e2.shortcuts.nextPrev", "判分后下一题（J）/ 返回上一题（K）")}</span></div>
          <div class="lv-hotkeys-row"><span><span class="lv-kbd">U</span> / <span class="lv-kbd">Ctrl+Z</span></span><span>{tr("e2.shortcuts.undoSubmit", "撤销本次提交（判分后可用）")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">Shift+S</span><span>{tr("e2.shortcuts.toggleScratch", "打开 / 收起草稿纸")}</span></div>
          <div class="lv-hotkeys-row"><span><span class="lv-kbd">1</span> - <span class="lv-kbd">3</span> / <span class="lv-kbd">G</span></span><span>{tr("e2.shortcuts.priority", "优先级：答错判分后 1-3 标错因；答题态判断题 1/2 优先，其余 1确定/2模糊/3或G猜测（≥7 选项时 G 作选项键）")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">E</span><span>{tr("e2.shortcuts.favorite", "收藏 / 取消收藏本题")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">V</span><span>{tr("e2.shortcuts.readQuestion", "朗读本题题干（语音助记）")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">Alt+X</span><span>{tr("e2.shortcuts.toggleAi", "展开 / 收起 AI 解析卡片")}</span></div>
        {/if}
        {#if hotkeyCategory === "all" || hotkeyCategory === "recite"}
          <div class="lv-hotkeys-row"><span class="lv-kbd">Space</span><span>{tr("e2.shortcuts.reciteReveal", "背诵模式翻开答案 / 练习先回忆揭示")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">1</span> - <span class="lv-kbd">4</span><span>{tr("e2.shortcuts.reciteRate", "背诵模式四级自评（1重来 2困难 3良好 4熟练）")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">H</span><span>{tr("e2.shortcuts.reciteHint", "查看背诵下一级提示")}</span></div>
          {#if hotkeyCategory === "recite"}
            <div class="lv-hotkeys-row"><span class="lv-kbd">V</span><span>{tr("e2.shortcuts.readQuestion", "朗读本题题干（语音助记）")}</span></div>
          {/if}
        {/if}
        {#if hotkeyCategory === "all" || hotkeyCategory === "nav"}
          <div class="lv-hotkeys-row"><span class="lv-kbd" style="display:inline-flex;align-items:center;gap:3px"><Icon name="arrow-up" size={10} /> / <Icon name="arrow-down" size={10} /></span><span>{tr("e2.shortcuts.drawerNav", "题库抽屉上一题 / 下一题连续翻阅")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">{tr("e2.shortcuts.ctrlClickKey", "Ctrl/Cmd + 点击")}</span><span>{tr("e2.shortcuts.ctrlClick", "在右侧分屏打开原笔记，并排对照学习")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">⌘K / Ctrl+K</span><span>{tr("e2.shortcuts.palette", "随时呼出全局命令面板")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">?</span><span>{tr("e2.shortcuts.shortcuts", "打开 / 关闭本快捷键速查指南")}</span></div>
          <div class="lv-hotkeys-row"><span class="lv-kbd">Esc</span><span>{tr("e2.shortcuts.escape", "退出当前会话 / 关闭详情抽屉与浮层")}</span></div>
        {/if}
        {#if hotkeyCategory === "all" || hotkeyCategory === "session" || hotkeyCategory === "nav"}
          <div class="lv-muted" style="font-size:12px;margin-top:6px" data-testid="hotkey-conflicts-section">
            <strong>{tr("shortcuts.conflictTitle", "热键冲突检测与保护（4 组）")}</strong>
            {#each conflictWarnings as warn (warn.id)}
              <div class="lv-hotkeys-row">
                <span class="lv-chip sm" class:lv-chip--amb={warn.active}>{warn.keys}{warn.active ? ` · ${tr("shortcuts.conflictActive", "当前生效")}` : ""}</span>
                <span>{tr(warn.labelKey, warn.fallback)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .lv-hotkeys-backdrop { position: fixed; inset: 0; z-index: 124; background: var(--lv-overlay); border: 0; padding: 0; cursor: pointer; backdrop-filter: blur(10px); animation: lv-appear var(--lv-dur-view, 0.22s) var(--lv-ease-out); }
  .lv-hotkeys-wrap { position: fixed; inset: 0; z-index: 125; display: grid; place-items: center; padding: 16px; pointer-events: none; animation: lv-appear var(--lv-dur-view, 0.22s) var(--lv-ease-out); }
  .lv-hotkeys-card { width: min(480px, 100%); pointer-events: auto; background: var(--lv-surface); border: 1px solid var(--lv-border-subtle); border-radius: var(--lv-r-card, 20px); box-shadow: var(--lv-sh-pop), var(--lv-inset-card); padding: clamp(16px, 4vw, 24px) clamp(16px, 4vw, 26px); max-height: 85vh; max-height: 85dvh; overflow-y: auto; }
  .lv-hotkeys-grid { display: flex; flex-direction: column; gap: 8px; font-size: var(--lv-font-size-body-compact); }
  .lv-hotkeys-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px solid var(--lv-border-subtle); }
  .lv-hotkeys-row > span:last-child { min-width: 0; text-align: right; overflow-wrap: anywhere; }
  .lv-hotkeys-row:last-child { border-bottom: 0; }
  .lv-dialog-title-wrap { display: flex; align-items: center; gap: 8px; font-weight: var(--lv-font-weight-semibold); font-size: 15px; }
  .lv-dialog-title-icon { display: grid; place-items: center; width: 24px; height: 24px; border-radius: var(--lv-radius-control-sm, 8px); background: var(--lv-accent-soft); color: var(--lv-accent); }
  .lv-dialog-title-tag { font-size: 12px; padding: 2px 8px; border-radius: var(--lv-radius-pill, 9999px); background: var(--lv-surface-2); color: var(--lv-text-3); font-family: var(--b3-font-family-code, monospace); }
</style>
