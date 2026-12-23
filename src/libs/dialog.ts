/*
 * Copyright (c) 2024 by frostime. All Rights Reserved.
 * @Author       : frostime
 * @Date         : 2024-03-23 21:37:33
 * @FilePath     : /src/libs/dialog.ts
 * @LastEditTime : 2025-08-16 15:39:48
 * @Description  : Kits about dialogs
 */
import { Dialog } from "siyuan";
import { Component, mount, unmount } from "svelte";
import { escapeHtml, sanitizeRichHtml } from "./sanitize";
import { lvSurfaceStack } from "./lv-notice-kit";
import { watchSiYuanTheme } from "./lv-theme";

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
  let closed = false;
  let confirmed = false;
  let unwatchTheme: (() => void) | undefined;
  const dialog = new Dialog({
    title: args.title,
    content: `<div class="b3-dialog__content" role="region" aria-label="${escapeHtml(args.title)}">
    <div class="ft__breakword"><textarea class="b3-text-field fn__block" style="height: 100%;" placeholder="${escapeHtml(args?.placeholder ?? "")}" aria-label="${escapeHtml(args.title)}">${escapeHtml(args?.defaultText ?? "")}</textarea></div>
</div>
<div class="b3-dialog__action">
    <button type="button" class="b3-button b3-button--cancel">${window.siyuan?.languages?.cancel ?? "取消"}</button><div class="fn__space"></div>
    <button type="button" class="b3-button b3-button--text" id="confirmDialogConfirmBtn">${window.siyuan?.languages?.confirm ?? "确定"}</button>
</div>`,
    width: resolveSafeDialogWidth(args.width ?? "520px"),
    height: args.height,
    destroyCallback: () => {
      unwatchTheme?.();
      unwatchTheme = undefined;
      if (!closed) {
        closed = true;
        if (args.destroyCallback) args.destroyCallback();
        else if (!confirmed && args.cancel) args.cancel();
      } else {
        args.destroyCallback?.();
      }
    },
  });
  markExamDialogHost(dialog.element);
  const container = dialog.element.querySelector<HTMLElement>(".b3-dialog__container");
  container?.classList.add("lv-exam-dialog");
  unwatchTheme = watchSiYuanTheme(container ?? dialog.element);
  bindScrimDismiss(dialog.element, () => dialog.destroy());
  const target: HTMLTextAreaElement = dialog.element.querySelector(".b3-dialog__content>div.ft__breakword>textarea");
  const btnsElement = dialog.element.querySelectorAll(".b3-button");
  btnsElement[0].addEventListener("click", () => {
    if (!closed) {
      closed = true;
      if (args?.cancel) args.cancel();
    }
    dialog.destroy();
  });
  btnsElement[1].addEventListener("click", () => {
    if (!closed) {
      closed = true;
      confirmed = true;
      if (args?.confirm) args.confirm(target.value);
    }
    dialog.destroy();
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

  const cancelLabel = cancelText ?? window.siyuan?.languages?.cancel ?? "取消";
  const confirmLabel = confirmText ?? window.siyuan?.languages?.confirm ?? "确定";
  const previousFocus = typeof document !== "undefined" && document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  let unwatchTheme: (() => void) | undefined;
  const dialog = new Dialog({
    title,
    content: `<div class="b3-dialog__content" role="region" aria-label="${escapeHtml(title)}">
    <div class="ft__breakword" style="white-space:pre-wrap;line-height:1.6">
    </div>
</div>
<div class="b3-dialog__action">
    <button type="button" class="b3-button b3-button--cancel">${escapeHtml(cancelLabel)}</button><div class="fn__space"></div>
    <button type="button" class="b3-button b3-button--text" id="confirmDialogConfirmBtn">${escapeHtml(confirmLabel)}</button>
</div>`,
    width: resolveSafeDialogWidth(width),
    height: height,
    destroyCallback: () => {
      unwatchTheme?.();
      unwatchTheme = undefined;
      if (destroyCallback) destroyCallback();
      else if (cancel) cancel(target);
      scheduleDialogFocusRestore(dialog.element, previousFocus);
    },
  });
  const extraHostClasses = [
    ...(dialogClass === "lv-exam-exit-dialog" ? ["lv-exam-exit-dialog-host"] : []),
    "lv-exam-confirm-host",
  ];
  markExamDialogHost(dialog.element, extraHostClasses);
  const container = dialog.element.querySelector<HTMLElement>(".b3-dialog__container");
  container?.classList.add("lv-exam-dialog", "lv-exam-confirm-dialog");
  if (dialogClass) {
    container?.classList.add(dialogClass);
  }
  unwatchTheme = watchSiYuanTheme(container ?? dialog.element);
  bindScrimDismiss(dialog.element, () => dialog.destroy());

  const target: HTMLElement = dialog.element.querySelector(".b3-dialog__content>div.ft__breakword");
  if (typeof content === "string") {
    // Dialog content can include intentional formatting such as <br>, but it
    // must still pass the same allowlist as rendered question/AI HTML.
    target.innerHTML = sanitizeRichHtml(content);
  } else {
    target.appendChild(content);
  }

  const btnsElement = dialog.element.querySelectorAll(".b3-button");
  btnsElement[0].addEventListener("click", () => {
    if (cancel) {
      cancel(target);
    }
    dialog.destroy();
  });
  btnsElement[1].addEventListener("click", () => {
    if (confirm) {
      confirm(target);
    }
    dialog.destroy();
  });
  dialog.element.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !dialog.element.contains(active)) return;
    event.preventDefault();
    event.stopPropagation();
    if (cancel) cancel(target);
    dialog.destroy();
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
  const surfaceId = `dialog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const popSurface = lvSurfaceStack.push({
    id: surfaceId,
    type: "dialog",
    dismiss: () => {
      if (closed) return false;
      closed = true;
      dialog.destroy();
      return true;
    },
  });

  let unwatchTheme: (() => void) | undefined;
  const dialog = new Dialog({
    title: args.title,
    content: `<div class="dialog-content" style="display: flex; flex-direction: column; align-items: stretch; width: 100%; height: 100%; min-width: 0; min-height: 0; box-sizing: border-box;"/>`,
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
  bindScrimDismiss(dialog.element, () => {
    if (!closed) {
      closed = true;
      popSurface();
      dialog.destroy();
    }
  });
  dialog.element.querySelector(".dialog-content").appendChild(args.ele);
  try {
    const outerClose = dialog.element.querySelector<HTMLElement | SVGElement>(".b3-dialog__container > .b3-dialog__close");
    if (outerClose && outerClose.style) {
      outerClose.style.setProperty("display", "none", "important");
    }
    const header = dialog.element.querySelector<HTMLElement>(".b3-dialog__header");
    if (header && !header.querySelector(".b3-dialog__close")) {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "b3-dialog__close lv-exam-dialog-close";
      closeBtn.setAttribute("aria-label", window.siyuan?.languages?.close ?? "关闭");
      closeBtn.textContent = "✕";
      closeBtn.style.cssText = "display:inline-flex;align-items:center;justify-content:center;min-width:32px;min-height:32px;margin-left:auto;border:none;background:transparent;color:var(--b3-theme-on-surface);cursor:pointer;border-radius:6px;touch-action:manipulation;";
      closeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!closed) {
          closed = true;
          popSurface();
          dialog.destroy();
        }
      });
      header.appendChild(closeBtn);
    }
  } catch { /* soft */ }
  return {
    dialog,
    close: () => {
      if (!closed) {
        closed = true;
        popSurface();
        dialog.destroy();
      }
    },
  };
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
