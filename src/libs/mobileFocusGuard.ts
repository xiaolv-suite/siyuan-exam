/**
 * 移动端 / 粗指针自动聚焦守卫（M-Exam）：
 * 弹窗、面板打开或保存后自动 focus 输入框会在手机上弹出软键盘遮挡页面；
 * 桌面端保持原有自动聚焦行为，显式点击输入框仍可正常聚焦。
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

/**
 * lvxPromptDialog（src/libs/ui/lv-ui.ts 为 sync-kit 托管文件，不能在本仓单独改动）在 open 后
 * 30ms 主动 focus 输入框；本守卫在移动端/粗指针且非用户显式点击输入框时，把焦点挪回弹窗
 * 容器（tabindex="-1"），避免软键盘自动弹出。桌面端完全无感。
 */
export function installMobilePromptFocusGuard(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): () => void {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  let lastTappedEntry: EventTarget | null = null;
  let lastEntryPointerAt = -Infinity;
  const isTextEntry = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && Boolean(target.closest("input, textarea, [contenteditable='true']"));
  const markInputPointer = (e: Event) => {
    if (isTextEntry(e.target)) {
      lastTappedEntry = e.target;
      lastEntryPointerAt = Date.now();
    }
  };
  const onFocusIn = (e: Event) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches(".lvx-prompt-dialog input, .lvx-prompt-dialog textarea")) return;
    if (shouldAutoFocusOnOpen()) return;
    // 仅当用户刚刚显式点过「这个」输入面时放行（避免其它输入框的点击误放行）
    const tappedSame = lastTappedEntry === target || lastTappedEntry instanceof Node && target.contains(lastTappedEntry);
    if (tappedSame && Date.now() - lastEntryPointerAt < 800) return;
    const container = target.closest<HTMLElement>(".lvx-prompt-dialog");
    if (!container) return;
    try {
      target.blur();
      if (!container.hasAttribute("tabindex")) container.setAttribute("tabindex", "-1");
      container.focus({ preventScroll: true });
    } catch {
      /* 容器不可聚焦时静默放弃 */
    }
  };
  doc.addEventListener("pointerdown", markInputPointer, true);
  doc.addEventListener("touchstart", markInputPointer, { capture: true, passive: true } as AddEventListenerOptions);
  doc.addEventListener("focusin", onFocusIn, true);
  return () => {
    doc.removeEventListener("pointerdown", markInputPointer, true);
    doc.removeEventListener("touchstart", markInputPointer, true);
    doc.removeEventListener("focusin", onFocusIn, true);
  };
}
