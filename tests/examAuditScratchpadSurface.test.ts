// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lvSurfaceStack } from "@/libs/lv-notice-kit";
import { registerExpandedScratchpad } from "@/ui/practice/services/scratchpadSurface";

function escape(init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe("expanded exam scratchpad surface", () => {
  it("uses host-relative z-index, leaves IME alone, and closes only the top surface per Esc", () => {
    (window as unknown as { siyuan: { zIndex: number } }).siyuan = { zIndex: 1500 };
    const closeParent = vi.fn();
    const closeScratchpad = vi.fn();
    const popParent = lvSurfaceStack.push({ id: "exam-test-parent", type: "dialog", dismiss: closeParent });
    const scratchpad = registerExpandedScratchpad(lvSurfaceStack, 1500, closeScratchpad);
    const closeConfirmation = vi.fn();
    const popConfirmation = lvSurfaceStack.push({ id: "exam-test-confirm", type: "dialog", dismiss: closeConfirmation });
    try {
      expect(scratchpad.zIndex).toBe(1502);
      expect((window.siyuan as { zIndex?: number }).zIndex).toBe(1502);
      expect(escape({ isComposing: true }).defaultPrevented).toBe(false);
      expect(closeConfirmation).not.toHaveBeenCalled();
      expect(escape().defaultPrevented).toBe(true);
      expect(closeConfirmation).toHaveBeenCalledTimes(1);
      expect(closeScratchpad).not.toHaveBeenCalled();
      escape();
      expect(closeScratchpad).toHaveBeenCalledTimes(1);
      expect(closeParent).not.toHaveBeenCalled();
      escape();
      expect(closeParent).toHaveBeenCalledTimes(1);
    } finally {
      popConfirmation();
      scratchpad.dispose();
      popParent();
    }
  });

  it("unregisters without closing and does not intercept subsequent native Esc", () => {
    (window as unknown as { siyuan: { zIndex: number } }).siyuan = { zIndex: 200 };
    const close = vi.fn();
    const surface = registerExpandedScratchpad(lvSurfaceStack, Number.NaN, close);
    try {
      expect(surface.zIndex).toBe(202);
      expect(lvSurfaceStack.top()?.id).toMatch(/^lv-exam-scratchpad-/);
    } finally {
      surface.dispose();
    }
    expect(escape().defaultPrevented).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it("wires cleanup to expanded state and suspends the drawer before opening the native hand-in dialog", () => {
    const drawer = readFileSync(resolve(process.cwd(), "src/ui/practice/ScratchpadDrawer.svelte"), "utf8");
    const mock = readFileSync(resolve(process.cwd(), "src/ui/mock/MockTab.svelte"), "utf8");
    expect(drawer).toContain("open && isExpanded && !suspended");
    expect(drawer).toContain("return surface.dispose;");
    expect(drawer).not.toMatch(/z-index:\s*990/);
    expect(mock).toContain("suspended={handInConfirming}");
    expect(mock).toMatch(/if \(scratchpadOpen\) await tick\(\);\s*if \(!\(await confirmDialogSync/);
  });
});
