/**
 * 移动端 / 粗指针自动聚焦守卫（M-Exam）：
 * 弹窗、面板打开或异步回填后自动 focus 输入框会在手机上弹出软键盘遮挡页面；
 * 桌面端保持原有自动聚焦行为，显式用户操作（点击/Tab/键盘/辅助技术）始终可正常聚焦。
 */
export function shouldAutoFocusOnOpen(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  try {
    if (window.matchMedia("(pointer: coarse)").matches) return false;
    if (window.matchMedia("(max-width: 680px)").matches) return false;
  } catch {
    /* matchMedia 不可用时按桌面处理，保持原有自动聚焦 */
  }
  return true;
}

/** 守护窗口：仅拦截弹窗刚插入的极短窗口内、无任何用户手势的程序自动聚焦（lvxPromptDialog 在 30ms 后自动 focus）。 */
const FRESH_DIALOG_WINDOW_MS = 400;
/** 键盘（Tab / Shift+Tab / Enter / 辅助技术键盘导航）放行窗口。 */
const KEYBOARD_GRACE_MS = 800;
/** 弹窗内指针/鼠标/触摸/点击（含合成 click 与慢点按）放行窗口。 */
const GESTURE_GRACE_MS = 1500;

/**
 * lvxPromptDialog（src/libs/ui/lv-ui.ts 为 sync-kit 托管文件，不能在本仓单独改动）在 open 后
 * 30ms 主动 focus 输入框；本守卫在移动端/粗指针下，仅当弹窗刚插入的短窗口内且无用户键盘/指针/点击
 * 手势时，把焦点挪回弹窗容器（tabindex="-1"），避免软键盘自动弹出。
 * 显式放行：Tab / Shift+Tab 及其他键盘事件、mousedown / pointerdown / touchstart / click（含合成点击）、
 * 以及弹窗打开超过短窗口后的慢点按与辅助技术聚焦。桌面端完全无感。
 */
export function installMobilePromptFocusGuard(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): () => void {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};

  // 记录每个 .lvx-prompt-dialog 的插入时刻：只有刚插入的短窗口才允许拦截程序自动聚焦
  const openedAt = new WeakMap<Element, number>();
  const seenDialogs = new WeakSet<Element>();
  const markDialog = (el: Element): void => {
    if (seenDialogs.has(el)) return;
    seenDialogs.add(el);
    openedAt.set(el, Date.now());
  };
  const scanAdded = (node: Node): void => {
    if (!(node instanceof Element)) return;
    if (node.matches(".lvx-prompt-dialog")) markDialog(node);
    node.querySelectorAll?.(".lvx-prompt-dialog").forEach(markDialog);
  };
  let observer: MutationObserver | null = null;
  try {
    const MutObs = doc.defaultView?.MutationObserver ?? (typeof MutationObserver !== "undefined" ? MutationObserver : undefined);
    const observeRoot = doc.body ?? doc.documentElement;
    if (MutObs && observeRoot) {
      observer = new MutObs((records) => {
        for (const rec of records) {
          rec.addedNodes.forEach(scanAdded);
        }
      });
      observer.observe(observeRoot, { childList: true, subtree: true });
    }
  } catch {
    observer = null;
  }

  let lastKeyboardAt = -Infinity;
  let lastDialogGestureAt = -Infinity;
  const isPromptTextEntry = (target: EventTarget | null): target is HTMLElement =>
    target instanceof HTMLElement && target.matches(".lvx-prompt-dialog input, .lvx-prompt-dialog textarea");
  const inPromptDialog = (target: EventTarget | null): boolean =>
    target instanceof Element && Boolean(target.closest(".lvx-prompt-dialog"));

  const markKeyboard = (e: Event): void => {
    if (typeof (e as KeyboardEvent).key === "string") lastKeyboardAt = Date.now();
  };
  const markDialogGesture = (e: Event): void => {
    // 只认落在弹窗内部的手势；点击打开按钮等弹窗外点击不得放行程序自动聚焦
    if (inPromptDialog(e.target)) lastDialogGestureAt = Date.now();
  };
  const onFocusIn = (e: Event): void => {
    const target = e.target;
    if (!isPromptTextEntry(target)) return;
    if (shouldAutoFocusOnOpen()) return;
    const dialog = target.closest<HTMLElement>(".lvx-prompt-dialog");
    if (!dialog) return;
    const now = Date.now();
    // 1) 键盘用户（Tab / Shift+Tab / Enter / AT 键盘导航）显式放行
    if (now - lastKeyboardAt <= KEYBOARD_GRACE_MS) return;
    // 2) 弹窗内指针/鼠标/触摸/点击（含合成 click 与慢点按）显式放行
    if (now - lastDialogGestureAt <= GESTURE_GRACE_MS) return;
    // 3) 仅拦截弹窗刚插入的短窗口内的程序自动聚焦；窗口之后（慢点按/辅助技术）一律放行
    let opened = openedAt.get(dialog);
    if (opened === undefined) {
      if (observer) {
        // 守卫安装前已存在的旧弹窗：不拦截
        return;
      }
      // 无 MutationObserver 兜底：把首次聚焦当成刚打开处理
      opened = now;
      openedAt.set(dialog, opened);
    }
    if (now - opened > FRESH_DIALOG_WINDOW_MS) return;
    try {
      target.blur();
      if (!dialog.hasAttribute("tabindex")) dialog.setAttribute("tabindex", "-1");
      dialog.focus({ preventScroll: true });
    } catch {
      /* 容器不可聚焦时静默放弃 */
    }
  };

  doc.addEventListener("keydown", markKeyboard, true);
  doc.addEventListener("pointerdown", markDialogGesture, true);
  doc.addEventListener("mousedown", markDialogGesture, true);
  doc.addEventListener("touchstart", markDialogGesture, { capture: true, passive: true } as AddEventListenerOptions);
  doc.addEventListener("click", markDialogGesture, true);
  doc.addEventListener("focusin", onFocusIn, true);
  return () => {
    observer?.disconnect();
    doc.removeEventListener("keydown", markKeyboard, true);
    doc.removeEventListener("pointerdown", markDialogGesture, true);
    doc.removeEventListener("mousedown", markDialogGesture, true);
    doc.removeEventListener("touchstart", markDialogGesture, true);
    doc.removeEventListener("click", markDialogGesture, true);
    doc.removeEventListener("focusin", onFocusIn, true);
  };
}
