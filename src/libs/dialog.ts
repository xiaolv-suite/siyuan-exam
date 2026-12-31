/*
 * Copyright (c) 2024 by frostime. All Rights Reserved.
 * @Author       : frostime
 * @Date         : 2024-03-23 21:37:33
 * @FilePath     : /src/libs/dialog.ts
 * @LastEditTime : 2025-08-16 15:39:48
 * @Description  : Kits about dialogs
 */
import { isImeComposing } from "./core/lv-ime";
import { Dialog } from "siyuan";
import { Component, mount, unmount } from "svelte";
import { escapeHtml, sanitizeRichHtml } from "./sanitize";
import { lvSurfaceStack } from "./lv-notice-kit";
import { watchSiYuanTheme } from "./lv-theme";
import { shouldAutoFocusOnOpen } from "./mobileFocusGuard";

function resolveSafeDialogWidth(w?: string): string | undefined {
  if (!w) return undefined;
  if (w.includes("min(") || w.endsWith("vw") || w.endsWith("%")) return w;
  return `min(${w}, 94vw)`;
}

function markExamDialogHost(dialogElement: HTMLElement | null | undefined, extraHostClasses: string[] = []): void {
  if (!dialogElement) return;
  const host = dialogElement.classList?.contains("b3-dialog")
    ? dialogElement
    : (dialogElement.querySelector<HTMLElement>(".b3-dialog") ?? dialogElement);
  host.classList.add("lv-exam-dialog-host", ...extraHostClasses);
}

function bindScrimDismiss(dialogEl: HTMLElement, onDismiss: () => void): void {
  const isScrim = (target: EventTarget | null) =>
    target === dialogEl || Boolean((target as HTMLElement | null)?.classList?.contains("b3-dialog__scrim"));
  let downOnScrim: boolean | null = null;
  dialogEl.addEventListener("pointerdown", (e) => {
    downOnScrim = isScrim(e.target);
  });
  dialogEl.addEventListener("pointerup", () => {
    setTimeout(() => {
      downOnScrim = null;
    }, 0);
  });
  dialogEl.addEventListener("pointercancel", () => {
    downOnScrim = null;
  });
  dialogEl.addEventListener("click", (e) => {
    const allowed = downOnScrim === null || downOnScrim === true;
    downOnScrim = null;
    if (allowed && isScrim(e.target)) {
      onDismiss();
    }
  });
}

let dlgSeq = 0;
const nextSurfaceId = () => `dlg_${++dlgSeq}`;

function openActionDialog(opts: {
  title: string;
  bodyHtml: string;
  cancelLabel: string;
  confirmLabel: string;
  width?: string;
  height?: string;
  extraHostClasses?: string[];
  dialogClass?: string;
  isConfirm?: boolean;
  onMount?: (target: HTMLElement) => void;
  onConfirm: (target: HTMLElement) => void;
  onCancel?: (target: HTMLElement) => void;
  destroyCallback?: () => void;
}) {
  let closed = false;
  let confirmed = false;
  let unwatchTheme: (() => void) | undefined;
  const previousFocus = typeof document !== "undefined" && document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
  // 取消/关闭只触发一次：按钮、遮罩、Esc 均走这里先调 onCancel 再 destroy；
  // 若调用方同时传了 destroyCallback，Dialog.destroy 仍会回调它（调用方需自行 settled 去重）。
  const cancelOnce = () => {
    if (!closed) {
      closed = true;
      opts.onCancel?.(target);
    }
    popSurface();
    dialog.destroy();
  };
  const popSurface = lvSurfaceStack.push({
    id: nextSurfaceId(),
    type: "dialog",
    dismiss: () => (closed ? false : (cancelOnce(), true)),
  });
  const dialog = new Dialog({
    title: opts.title,
    content: `<div class="b3-dialog__content" role="region" aria-label="${escapeHtml(opts.title)}"><div class="ft__breakword" style="white-space:pre-wrap;line-height:1.6">${opts.bodyHtml}</div></div><div class="b3-dialog__action"><button type="button" class="b3-button b3-button--cancel">${escapeHtml(opts.cancelLabel)}</button><div class="fn__space"></div><button type="button" class="b3-button b3-button--text lv-dialog-confirm-btn">${escapeHtml(opts.confirmLabel)}</button></div>`,
    width: resolveSafeDialogWidth(opts.width),
    height: opts.height,
    destroyCallback: () => {
      unwatchTheme?.();
      unwatchTheme = undefined;
      const wasClosed = closed;
      if (!closed) {
        closed = true;
        popSurface();
      }
      if (opts.destroyCallback) opts.destroyCallback();
      else if (!wasClosed && !confirmed) opts.onCancel?.(target);
      scheduleDialogFocusRestore(dialog.element, previousFocus);
    },
  });
  const extraHostClasses = opts.extraHostClasses;
  markExamDialogHost(dialog.element, extraHostClasses);
  const container = dialog.element.querySelector<HTMLElement>(".b3-dialog__container");
  if (opts.isConfirm) container?.classList.add("lv-exam-dialog", "lv-exam-confirm-dialog");
  else container?.classList.add("lv-exam-dialog");
  if (opts.dialogClass) container?.classList.add(opts.dialogClass);
  unwatchTheme = watchSiYuanTheme(container ?? dialog.element);
  bindScrimDismiss(dialog.element, cancelOnce);
  const target = dialog.element.querySelector<HTMLElement>(".b3-dialog__content>div.ft__breakword")!;
  opts.onMount?.(target);
  const btns = dialog.element.querySelectorAll(".b3-button");
  btns[0].addEventListener("click", cancelOnce);
  btns[1].addEventListener("click", () => {
    if (!closed) {
      closed = true;
      confirmed = true;
      opts.onConfirm(target);
    }
    popSurface();
    dialog.destroy();
  });
  dialog.element.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || isImeComposing(event) || event.defaultPrevented) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !dialog.element.contains(active)) return;
    event.preventDefault();
    event.stopPropagation();
    cancelOnce();
  });
}

export const inputDialog = (args: {
  title: string;
  placeholder?: string;
  defaultText?: string;
  confirm?: (text: string) => void;
  cancel?: () => void;
  destroyCallback?: () => void;
  width?: string;
  height?: string;
}) => {
  let field!: HTMLTextAreaElement;
  openActionDialog({
    title: args.title,
    bodyHtml: `<textarea class="b3-text-field fn__block" style="height: 100%;" placeholder="${escapeHtml(args?.placeholder ?? "")}" aria-label="${escapeHtml(args.title)}">${escapeHtml(args?.defaultText ?? "")}</textarea>`,
    cancelLabel: window.siyuan?.languages?.cancel ?? "取消",
    confirmLabel: window.siyuan?.languages?.confirm ?? "确定",
    width: args.width ?? "520px",
    height: args.height,
    onMount: (target) => {
      field = target.querySelector("textarea")!;
      queueMicrotask(() => {
        if (shouldAutoFocusOnOpen()) {
          field?.focus();
          return;
        }
        // 移动端/粗指针不自动弹键盘：聚焦弹窗容器，保持 Esc/键盘作用域不落在输入框
        const container = target.closest<HTMLElement>(".b3-dialog__container");
        if (container) {
          if (!container.hasAttribute("tabindex")) container.setAttribute("tabindex", "-1");
          try {
            container.focus({ preventScroll: true });
          } catch {
            /* 容器不可聚焦时静默放弃 */
          }
        }
      });
    },
    onConfirm: () => args.confirm?.(field.value),
    onCancel: () => args.cancel?.(),
    destroyCallback: () => args.destroyCallback?.(),
  });
};

export const inputDialogSync = async (args: {
  title: string;
  placeholder?: string;
  defaultText?: string;
  width?: string;
  height?: string;
}): Promise<string | null> => {
  return new Promise<string | null>((resolve) => {
    let settled = false;
    const settle = (value: string | null) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    inputDialog({
      ...args,
      confirm: (text) => settle(text),
      cancel: () => settle(null),
      destroyCallback: () => settle(null),
    });
  });
};

interface IConfirmDialogArgs {
  title: string;
  content: string | HTMLElement;
  confirmText?: string;
  cancelText?: string;
  dialogClass?: string;
  confirm?: (ele?: HTMLElement) => void;
  cancel?: (ele?: HTMLElement) => void;
  width?: string;
  height?: string;
}

// topic#158：恢复确认框打开前的触发元素焦点（覆盖宿主 Esc / 异步销毁路径）。
// 仅在焦点仍停留在待销毁弹窗或已落到 body/失联节点时恢复，不抢占用户/后续弹窗的显式聚焦。
function scheduleDialogFocusRestore(dialogElement: HTMLElement | null | undefined, previousFocus: HTMLElement | null): void {
  // 捕获调度时的 document：宿主/测试 teardown 卸载全局 document 后，延迟回调不得再引用全局抛 ReferenceError。
  const doc = typeof document !== "undefined" ? document : null;
  if (!previousFocus || !doc || previousFocus === doc.body) return;
  setTimeout(() => {
    if (!previousFocus.isConnected || typeof previousFocus.focus !== "function") return;
    const active = doc.activeElement as HTMLElement | null;
    const lostFocus = !active || active === doc.body || active === doc.documentElement || !active.isConnected || Boolean(dialogElement?.contains(active));
    if (!lostFocus) return;
    try {
      previousFocus.focus({preventScroll: true});
    } catch {
      try {
        previousFocus.focus();
      } catch {
        // 触发元素已不可聚焦时静默放弃，不干扰关闭流程。
      }
    }
  }, 0);
}

export const confirmDialog = (args: IConfirmDialogArgs & { destroyCallback?: () => void }) => {
  const { title, content, confirm, cancel, confirmText, cancelText, dialogClass, width, height, destroyCallback } = args;
  openActionDialog({
    title,
    bodyHtml: "",
    cancelLabel: cancelText ?? window.siyuan?.languages?.cancel ?? "取消",
    confirmLabel: confirmText ?? window.siyuan?.languages?.confirm ?? "确定",
    width,
    height,
    isConfirm: true,
    dialogClass,
    extraHostClasses: [
      ...(dialogClass === "lv-exam-exit-dialog" ? ["lv-exam-exit-dialog-host"] : []),
      "lv-exam-confirm-host",
    ],
    onMount: (target) => {
      if (typeof content === "string") target.innerHTML = sanitizeRichHtml(content);
      else target.appendChild(content);
    },
    onConfirm: (target) => confirm?.(target),
    onCancel: (target) => cancel?.(target),
    destroyCallback: destroyCallback ? () => destroyCallback() : undefined,
  });
};

export const confirmDialogSync = async (args: IConfirmDialogArgs) => {
  // 返回布尔：confirm=true / cancel=false（原实现两路都 resolve 元素，调用方无法区分）
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const newargs = {
      ...args,
      confirm: () => {
        if (!settled) {
          settled = true;
          resolve(true);
        }
      },
      cancel: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
      destroyCallback: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    };
    confirmDialog(newargs);
  });
};

export const simpleDialog = (args: {
  title: string;
  ele: HTMLElement | DocumentFragment;
  width?: string;
  height?: string;
  callback?: () => void;
}) => {
  let closed = false;
  let unwatchTheme: (() => void) | undefined;
  const closeOnce = () => {
    if (closed) return false;
    closed = true;
    popSurface();
    dialog.destroy();
    return true;
  };
  const popSurface = lvSurfaceStack.push({
    id: nextSurfaceId(),
    type: "dialog",
    dismiss: closeOnce,
  });

  const dialog = new Dialog({
    title: args.title,
    content: `<div class="dialog-content" style="display:flex;flex-direction:column;align-items:stretch;width:100%;height:100%;min-width:0;min-height:0;box-sizing:border-box;"/>`,
    width: resolveSafeDialogWidth(args.width),
    height: args.height,
    destroyCallback: () => {
      unwatchTheme?.();
      unwatchTheme = undefined;
      if (!closed) {
        closed = true;
        popSurface();
      }
      args.callback?.();
    },
  });
  markExamDialogHost(dialog.element);
  const container = dialog.element.querySelector<HTMLElement>(".b3-dialog__container");
  container?.classList.add("lv-exam-dialog");
  unwatchTheme = watchSiYuanTheme(container ?? dialog.element);
  bindScrimDismiss(dialog.element, closeOnce);
  dialog.element.querySelector(".dialog-content").appendChild(args.ele);
  try {
    const outerClose = dialog.element.querySelector<HTMLElement | SVGElement>(".b3-dialog__container > .b3-dialog__close");
    outerClose?.style?.setProperty("display", "none", "important");
    const header = dialog.element.querySelector<HTMLElement>(".b3-dialog__header");
    if (header && !header.querySelector(".b3-dialog__close")) {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "b3-dialog__close lv-exam-dialog-close";
      closeBtn.setAttribute("aria-label", window.siyuan?.languages?.close ?? "关闭");
      closeBtn.textContent = "✕";
      closeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeOnce();
      });
      header.appendChild(closeBtn);
    }
  } catch { /* soft */ }
  return { dialog, close: closeOnce };
};

export const svelteDialog = (args: {
  title: string;
  component: Component<any>; // Svelte 5 component constructor
  props?: Record<string, any>;
  width?: string;
  height?: string;
  callback?: () => void;
}) => {
  const container = document.createElement("div");
  container.style.display = "contents";

  // 内部处理 mount
  const componentInstance = mount(args.component, {
    target: container,
    props: args.props || {},
  });

  const { dialog, close } = simpleDialog({
    ...args,
    ele: container,
    callback: () => {
      // 内部处理 unmount
      unmount(componentInstance);
      if (args.callback) args.callback();
    },
  });

  return {
    component: componentInstance,
    dialog,
    close,
  };
};
