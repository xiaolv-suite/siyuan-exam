// ============================================================
// 练习与背诵键盘交互调度服务（practiceKeyboardService.ts）
// 承接全局快捷键意图判定、输入法屏蔽与无障碍按键解析
// 纯函数调度，不依赖 DOM 渲染环境
// ============================================================

import { isImeComposing } from "../../../libs/core/lv-ime";
import type { Question } from "@/core/types";
import { isChoiceQuestion } from "@/core/answerChoices";

export type WrongReasonKey = "careless" | "unknown" | "trap";
export type ConfidenceKey = "sure" | "fuzzy" | "guess";
export type ReciteRatingKey = 1 | 2 | 3 | 4;

export type KeyboardAction =
  | { type: "help" }
  | { type: "exit_session" }
  | { type: "undo_submit" }
  | { type: "next_question" }
  | { type: "prev_question" }
  | { type: "toggle_scratchpad" }
  | { type: "close_explain" }
  | { type: "toggle_explain_collapse" }
  | { type: "record_wrong_reason"; reason: WrongReasonKey }
  | { type: "pick_choice"; key: string }
  | { type: "set_confidence"; confidence: ConfidenceKey }
  | { type: "toggle_fav" }
  | { type: "submit_answer" }
  | { type: "tts_speak" }
  | { type: "reveal_recite" }
  | { type: "recite_hint" }
  | { type: "recite_rate"; rating: ReciteRatingKey };

export interface KeyboardEventLike {
  key: string;
  keyCode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

export interface SessionContext {
  hasSession: boolean;
  isSessionDone: boolean;
  currentQuestion?: Question | null;
  hasFeedback: boolean;
  feedbackVerdict?: string;
  canSubmit: boolean;
  doneCount: number;
  choiceCount?: number;
  hasExplain?: boolean;
}

export interface ReciteContext {
  isDone: boolean;
  hasQueue: boolean;
  hasCurrentQuestion: boolean;
  revealed: boolean;
  hintLevel: number;
  hasAnalysis: boolean;
}

export interface KeyboardDispatchContext {
  event: KeyboardEventLike;
  view: string;
  session?: SessionContext;
  recite?: ReciteContext;
  /** 焦点处于文本输入框/简答区时为 true，严格锁定 A-J 与单键快捷键 */
  isTextInputFocused?: boolean;
}

export interface HotkeyConflictWarning {
  id: "judge_confidence_reason" | "guess_vs_option_g" | "j_option_vs_next" | "enter_space_vs_control";
  keys: string;
  active: boolean;
  labelKey: string;
  fallback: string;
}

/** 4 组热键冲突检测：供快捷键小抄弹层静态说明与当前题目上下文高亮 */
export function detectHotkeyConflicts(ctx?: {
  questionType?: Question["type"];
  choiceCount?: number;
  hasFeedback?: boolean;
  feedbackVerdict?: string;
  isInputFocused?: boolean;
  isComposing?: boolean;
}): HotkeyConflictWarning[] {
  const qType = ctx?.questionType;
  const count = ctx?.choiceCount ?? 0;
  const isChoice = qType === "single" || qType === "multiple";
  return [
    {
      id: "judge_confidence_reason",
      keys: "1 / 2 / 3",
      active: Boolean((ctx?.hasFeedback && ctx?.feedbackVerdict === "wrong") || (!ctx?.hasFeedback && qType === "judge")),
      labelKey: "shortcuts.conflict.judgeConfidence",
      fallback: "答错反馈态 1–3 标错因；判断题答题态 1/2 判对错优先于把握度",
    },
    {
      id: "guess_vs_option_g",
      keys: "G",
      active: Boolean(!ctx?.hasFeedback && isChoice && count >= 7),
      labelKey: "shortcuts.conflict.guessOptionG",
      fallback: "选项数 ≥7 时 G 键用于选第 7 项，标「猜测」请改用 3 键",
    },
    {
      id: "j_option_vs_next",
      keys: "J",
      active: Boolean((!ctx?.hasFeedback && isChoice && count >= 10) || ctx?.hasFeedback),
      labelKey: "shortcuts.conflict.jOptionNext",
      fallback: "答题态且选项数 ≥10 时 J 选第 10 项；判分反馈态 J 切下一题",
    },
    {
      id: "enter_space_vs_control",
      keys: "Enter / Space / A–J",
      active: Boolean(ctx?.isInputFocused || ctx?.isComposing || qType === "short" || qType === "fill"),
      labelKey: "shortcuts.conflict.inputAndControl",
      fallback: "简答/输入框与输入法合成态锁定 A–J；按钮/链接等控件聚焦时 Enter/Space 放行原生激活",
    },
  ];
}

/** 判定按键是否应该被忽略（例如中文输入法中、组合键等） */
export function shouldIgnoreKeyEvent(e: KeyboardEventLike): boolean {
  if (e.defaultPrevented) return true;
  if (isImeComposing(e)) return true;
  return false;
}

/**
 * 数值填空题的 Enter 提交处理。
 * - 输入法组合期（isComposing / keyCode 229）不提交，交给输入法确认候选；
 * - 只有 Enter 且 canSubmit 为 true 时才 preventDefault 并提交；
 * - 返回 true 表示事件已被消费，避免全局快捷键重复提交。
 */
export function handleNumericAnswerKeydown(
  e: KeyboardEventLike & { preventDefault: () => void },
  canSubmit: boolean,
  submit: () => void,
): boolean {
  if (shouldIgnoreKeyEvent(e)) return false;
  if (e.key !== "Enter" || !canSubmit) return false;
  e.preventDefault();
  submit();
  return true;
}

/**
 * 判定事件目标是否属于输入性交互控件（应避免快捷键劫持）
 */
export function isInputTarget(target: EventTarget | null): boolean {
  if (!target) return false;
  const el = target instanceof HTMLElement
    ? target
    : (typeof Node !== "undefined" && target instanceof Node ? target.parentElement : null);
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [role="textbox"]')) {
    return true;
  }
  return false;
}

/**
 * Enter/Space 命中交互控件（按钮/链接/选项/菜单项/页签/表单控件/富文本）时放行原生激活，
 * 仅在焦点位于非交互题面、画布或空白区时交由全局快捷键执行提交或翻题。
 */
export function shouldYieldEnterSpaceToTarget(target: EventTarget | null, key: string): boolean {
  if (key !== "Enter" && key !== " ") return false;
  if (!target || !(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menuitem"], [role="tab"], [role="option"]',
    ) || target.isContentEditable,
  );
}

/**
 * 判定当前页面焦点或模态状态是否应该拦截全局快捷键
 */
export function shouldBlockGlobalHotkeys(options: {
  tabRoot: HTMLElement | null;
  target: EventTarget | null;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  paletteOpen?: boolean;
  railOpen?: boolean;
  hasModalDialog?: boolean;
}): boolean {
  const { tabRoot, target, defaultPrevented, isComposing, paletteOpen, railOpen, hasModalDialog } = options;
  if (!tabRoot?.getClientRects().length || defaultPrevented || isComposing || paletteOpen || railOpen || hasModalDialog) {
    return true;
  }
  if (target) {
    const el = target instanceof HTMLElement
      ? target
      : (typeof Node !== "undefined" && target instanceof Node ? target.parentElement : null);
    if (el && el !== document.body && !tabRoot.contains(el)) return true;
    if (isInputTarget(target)) return true;
  }
  return false;
}


/** 解析键盘事件对应的业务动作意图 */
export function resolveKeyboardAction(ctx: KeyboardDispatchContext): KeyboardAction | null {
  const { event: e, view, session, recite, isTextInputFocused } = ctx;

  if (shouldIgnoreKeyEvent(e)) return null;
  if (isTextInputFocused) return null;

  // 1. 帮助浮层快捷键（?）
  if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return { type: "help" };
  }

  // 2. 练习做题会话（Session）视图下的交互
  if (view === "session" && session && session.hasSession && !session.isSessionDone && session.currentQuestion) {
    const q = session.currentQuestion;

    // 快捷撤销作答（Ctrl+Z / Meta+Z / 单键 u）
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && session.hasFeedback) {
      return { type: "undo_submit" };
    }

    if (session.hasExplain && e.altKey && e.key.toLowerCase() === "x") {
      return { type: "toggle_explain_collapse" };
    }

    // 忽略其他附带 Ctrl/Meta/Alt 的按键
    if (e.ctrlKey || e.metaKey || e.altKey) return null;

    if (e.key === "Escape") {
      if (session.hasExplain) {
        return { type: "close_explain" };
      }
      return { type: "exit_session" };
    }

    if (e.key.toLowerCase() === "v") {
      return { type: "tts_speak" };
    }

    // 反馈态（Feedback）下的快捷流
    if (session.hasFeedback) {
      if (e.key === "Enter" || e.key === " " || e.key.toLowerCase() === "j") {
        return { type: "next_question" };
      }
      if (e.key.toLowerCase() === "k") {
        return { type: "prev_question" };
      }
      if (e.key.toLowerCase() === "u") {
        return { type: "undo_submit" };
      }
      if (e.shiftKey && e.key.toUpperCase() === "S") {
        return { type: "toggle_scratchpad" };
      }
      if (session.feedbackVerdict === "wrong" && /^[1-3]$/.test(e.key)) {
        const reasons: WrongReasonKey[] = ["careless", "unknown", "trap"];
        return { type: "record_wrong_reason", reason: reasons[Number(e.key) - 1] };
      }
      return null;
    }

    // 答题态下的快捷流
    const upperKey = e.key.toUpperCase();
    const choiceCount = session.choiceCount ?? (q.options?.length || (isChoiceQuestion(q) ? 4 : 0));
    const choiceIdx = upperKey.charCodeAt(0) - 65;

    if (q.type === "judge") {
      if (e.key === "1" || upperKey === "T") return { type: "pick_choice", key: "对" };
      if (e.key === "2" || upperKey === "F") return { type: "pick_choice", key: "错" };
    }

    if (isChoiceQuestion(q) && /^[A-J]$/.test(upperKey) && choiceIdx >= 0 && choiceIdx < choiceCount) {
      return { type: "pick_choice", key: upperKey };
    }

    // G 键直标「猜测」（Moodle CBM 标杆，benchmark-fusion）：仅当 G 未被选项键位占用时生效——
    // 选项数 ≤ 6 时 A-F 已覆盖全部选项，G 空闲；7 选项及以上 G 仍是选项键，置信度用 3 键。
    // 分类消费口径见 core/cbm.ts（guess/fuzzy 答对→脆弱伪掌握）。
    if (e.key.toLowerCase() === "g" && (!isChoiceQuestion(q) || choiceCount < 7)) {
      return { type: "set_confidence", confidence: "guess" };
    }

    if (/^[1-3]$/.test(e.key)) {
      const confidences: ConfidenceKey[] = ["sure", "fuzzy", "guess"];
      return { type: "set_confidence", confidence: confidences[Number(e.key) - 1] };
    }

    if (e.key.toLowerCase() === "e") {
      return { type: "toggle_fav" };
    }

    if (e.shiftKey && e.key.toUpperCase() === "S") {
      return { type: "toggle_scratchpad" };
    }

    if (e.key === "Enter" || e.key === " ") {
      if (session.canSubmit) {
        return { type: "submit_answer" };
      }
      return null;
    }

    if (e.key.toLowerCase() === "k" && session.doneCount > 0) {
      return { type: "prev_question" };
    }
  }

  // 3. 背诵模式（Recite）视图下的交互
  if (view === "recite" && recite && !recite.isDone && recite.hasQueue) {
    if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      return { type: "exit_session" };
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return null;

    if (e.key.toLowerCase() === "v" && recite.hasCurrentQuestion) {
      return { type: "tts_speak" };
    }

    if (!recite.revealed && e.key === " ") {
      return { type: "reveal_recite" };
    }

    // 助记提示逐层揭示：初始 0 级也应能按 H 进入第 1 层（此前只允许 1→2，导致初始态死键）
    if (!recite.revealed && recite.hintLevel < 2 && e.key.toLowerCase() === "h" && recite.hasAnalysis) {
      return { type: "recite_hint" };
    }

    if (recite.revealed && /^[1-4]$/.test(e.key)) {
      return { type: "recite_rate", rating: Number(e.key) as ReciteRatingKey };
    }
  }

  return null;
}

export interface SwipeGestureState {
  startX: number;
  startY: number;
  startTime: number;
}

/**
 * WAI-ARIA tabs 方向键导航：给定当前 tab 索引与按键，返回下一个聚焦索引。
 * ArrowRight/ArrowLeft 循环移动，Home/End 跳两端；非方向键返回 -1（调用方不处理）。
 * 配合 roving tabindex（选中 tab tabIndex=0，其余 -1）保证整个 tablist 仅占一个 Tab 停靠。
 */
export function tablistNextIndex(key: string, current: number, length: number): number {
  if (length <= 0 || current < 0 || current >= length) return -1;
  switch (key) {
    case "ArrowRight":
      return (current + 1) % length;
    case "ArrowLeft":
      return (current - 1 + length) % length;
    case "Home":
      return 0;
    case "End":
      return length - 1;
    default:
      return -1;
  }
}

/**
 * tablist 容器统一键盘处理（WAI-ARIA tabs，automatic activation）：
 * 方向键在 [role=tab] 间移动焦点并触发 click 激活，Home/End 跳两端。
 * 返回 true 表示已消费；未命中方向键或焦点不在 tab 按钮上时返回 false，不打扰其它快捷键。
 * 配合各 tab 的 roving tabindex（仅选中 tab tabIndex=0）保持整个 tablist 单 Tab 停靠。
 */
export function handleTablistKeydown(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement | null;
  if (!target || !(target instanceof HTMLButtonElement) || target.getAttribute("role") !== "tab") return false;
  const container = e.currentTarget;
  if (!(container instanceof HTMLElement)) return false;
  const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>("[role='tab']"));
  const next = tablistNextIndex(e.key, tabs.indexOf(target), tabs.length);
  if (next < 0) return false;
  e.preventDefault();
  tabs[next]?.focus();
  tabs[next]?.click(); // automatic activation：tab 数量少，焦点到达即切换面板
  return true;
}

/**
 * 检测移动端左右滑动手势（用于切题导航）
 */
export function detectHorizontalSwipe(
  e: TouchEvent,
  startState: SwipeGestureState,
): "next" | "prev" | null {
  if (e.changedTouches.length !== 1) return null;
  const touch = e.changedTouches[0];
  const deltaX = touch.clientX - startState.startX;
  const deltaY = touch.clientY - startState.startY;
  const deltaTime = Date.now() - startState.startTime;

  if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY) * 2 && deltaTime < 600) {
    return deltaX < 0 ? "next" : "prev";
  }
  return null;
}

/**
 * 轮转自习字号设置（normal -> large -> xlarge -> normal）
 */
export function getNextStudyFontSize(
  current: "normal" | "large" | "xlarge",
): "normal" | "large" | "xlarge" {
  if (current === "normal") return "large";
  if (current === "large") return "xlarge";
  return "normal";
}
