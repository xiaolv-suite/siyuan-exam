// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync, mount, unmount } from "svelte";
import { get } from "svelte/store";
import ScratchpadDrawer from "@/ui/practice/ScratchpadDrawer.svelte";
import ScratchpadTestHost from "./helpers/ScratchpadTestHost.svelte";
import { scratchpadTestStores } from "./helpers/scratchpadTestStores";
import ShortcutsHelpModal from "@/ui/practice/ShortcutsHelpModal.svelte";

const zhDict = JSON.parse(readFileSync(resolve(process.cwd(), "public/i18n/zh-CN.json"), "utf8")) as Record<string, string>;
const enDict = JSON.parse(readFileSync(resolve(process.cwd(), "public/i18n/en.json"), "utf8")) as Record<string, string>;

const makeT = (dict: Record<string, string>) => (k: string, fb?: string) => dict[k] ?? fb ?? k;

let mounted: Array<Record<string, any>> = [];
let containers: HTMLElement[] = [];

function mountComp(Comp: any, props: Record<string, any>) {
  const target = document.createElement("div");
  document.body.appendChild(target);
  containers.push(target);
  const inst = mount(Comp, { target, props });
  mounted.push(inst);
  flushSync();
  return { target, inst };
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  scratchpadTestStores.qid.set("q1");
  scratchpadTestStores.text.set("");
  scratchpadTestStores.mode.set("per_question");
});

afterEach(() => {
  for (const inst of mounted) {
    try { unmount(inst); } catch { /* ignore */ }
  }
  mounted = [];
  for (const c of containers) c.remove();
  containers = [];
  document.body.innerHTML = "";
});

describe("EX-UX-12 StudioAiHost 确认框文案国际化", () => {
  it("approveAllAi 确认弹窗不再硬编码中文，zh/en 词典键齐全", () => {
    const src = readFileSync(resolve(process.cwd(), "src/chunks/StudioAiHost.svelte"), "utf8");
    expect(src).not.toContain('title: "含警告题，确认全部入库？"');
    expect(src).not.toContain('confirmText: "仍然全部入库"');
    expect(src).not.toContain('cancelText: "取消"');
    expect(src).toContain('currentProps.t("ai.batchWarnTitle")');
    expect(src).toContain('currentProps.t("ai.batchWarnContent")');
    expect(src).toContain('currentProps.t("ai.batchWarnConfirm")');
    expect(src).toContain('currentProps.t("common.cancel")');
    for (const k of ["ai.batchWarnTitle", "ai.batchWarnContent", "ai.batchWarnConfirm", "common.cancel", "common.close"]) {
      expect(zhDict[k], `zh missing ${k}`).toBeTruthy();
      expect(enDict[k], `en missing ${k}`).toBeTruthy();
    }
  });
});

describe("EX-UX-04 草稿纸防误清 + 手绘 i18n", () => {
  it("英文环境下清空/放大/还原/关闭/模式按钮走 i18n", () => {
    const { target } = mountComp(ScratchpadDrawer, {
      open: true,
      mode: "per_question",
      text: "1 + 1 = 2",
      qid: "q-i18n",
      t: makeT(enDict),
      onmodeChange: vi.fn(),
      oninput: vi.fn(),
      onclear: vi.fn(),
      oncopy: vi.fn(),
      onclose: vi.fn(),
    });
    expect(target.textContent).not.toContain("文本演算");
    expect(target.textContent).not.toContain("数理草图");
    expect(target.textContent).not.toContain("放大");
    expect(target.textContent).not.toContain("收起");
    expect(target.textContent).toContain(enDict["common.close"] ?? "Close");
  });

  it("非空文本清空先确认（取消不动），确认后支持一键撤销恢复", () => {
    const onclear = vi.fn();
    const oninput = vi.fn();
    const { target } = mountComp(ScratchpadDrawer, {
      open: true,
      mode: "per_question",
      text: "重要推导步骤 x = 42",
      qid: "q-text",
      t: makeT(zhDict),
      onmodeChange: vi.fn(),
      oninput,
      onclear,
      oncopy: vi.fn(),
      onclose: vi.fn(),
    });

    const clearBtn = [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草稿"))!;
    expect(clearBtn).toBeTruthy();
    clearBtn.click();
    flushSync();

    // 确认前绝不清空
    expect(onclear).not.toHaveBeenCalled();
    const confirmBar = target.querySelector('[data-testid="scratchpad-clear-confirm"]');
    expect(confirmBar).not.toBeNull();

    // 点取消：保持内容
    const cancelBtn = [...confirmBar!.querySelectorAll("button")].find((b) => b.textContent?.includes("取消"))!;
    cancelBtn.click();
    flushSync();
    expect(onclear).not.toHaveBeenCalled();
    expect(target.querySelector('[data-testid="scratchpad-clear-confirm"]')).toBeNull();

    // 再点清空并确认：执行清空并出现撤销条
    clearBtn.click();
    flushSync();
    const confirmBtn = [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!;
    confirmBtn.click();
    flushSync();
    expect(onclear).toHaveBeenCalledTimes(1);

    const undoBar = target.querySelector('[data-testid="scratchpad-undo-bar"]');
    expect(undoBar).not.toBeNull();
    const undoBtn = [...undoBar!.querySelectorAll("button")].find((b) => b.textContent?.includes("撤销"))!;
    undoBtn.click();
    flushSync();
    expect(oninput).toHaveBeenCalledWith("重要推导步骤 x = 42");
  });

  it("空文本点击清空直接跳过确认", () => {
    const onclear = vi.fn();
    const { target } = mountComp(ScratchpadDrawer, {
      open: true,
      mode: "per_question",
      text: "   ",
      qid: "q-empty",
      t: makeT(zhDict),
      onmodeChange: vi.fn(),
      oninput: vi.fn(),
      onclear,
      oncopy: vi.fn(),
      onclose: vi.fn(),
    });
    const clearBtn = [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草稿"))!;
    clearBtn.click();
    flushSync();
    expect(onclear).toHaveBeenCalledTimes(1);
    expect(target.querySelector('[data-testid="scratchpad-clear-confirm"]')).toBeNull();
  });

  it("非空手绘草图清空前不覆写 storage，确认后清除并可撤销恢复", () => {
    const key = "lv-exam-sketch:q-sketch";
    const dataUrl = "data:image/png;base64,iVBORw0KGgo=";
    localStorage.setItem(key, dataUrl);

    const { target } = mountComp(ScratchpadDrawer, {
      open: true,
      mode: "per_question",
      text: "",
      qid: "q-sketch",
      t: makeT(zhDict),
      onmodeChange: vi.fn(),
      oninput: vi.fn(),
      onclear: vi.fn(),
      oncopy: vi.fn(),
      onclose: vi.fn(),
    });
    const sketchTab = [...target.querySelectorAll('[role="tab"]')].find((b) => b.textContent?.includes("数理草图")) as HTMLButtonElement;
    sketchTab.click();
    flushSync();

    const clearSketchBtn = [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草图"))!;
    clearSketchBtn.click();
    flushSync();
    expect(localStorage.getItem(key)).toBe(dataUrl);
    expect(target.querySelector('[data-testid="scratchpad-clear-confirm"]')).not.toBeNull();

    const confirmBtn = [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!;
    confirmBtn.click();
    flushSync();
    expect(localStorage.getItem(key)).toBeNull();

    const undoBtn = [...target.querySelectorAll('[data-testid="scratchpad-undo-bar"] button')]
      .find((b) => b.textContent?.includes("撤销"))!;
    undoBtn.click();
    flushSync();
    expect(localStorage.getItem(key)).toBe(dataUrl);
  });

  it("清空确认后切题（qid 变化）撤销条消失，旧草稿不会写进新题", () => {
    const oninput = vi.fn();
    const onclear = vi.fn();
    scratchpadTestStores.qid.set("q1");
    scratchpadTestStores.text.set("Q1 的推导步骤");
    scratchpadTestStores.mode.set("per_question");
    const { target } = mountComp(ScratchpadTestHost, { t: makeT(zhDict), oninput, onclear });

    const clearBtn = [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草稿"))!;
    clearBtn.click();
    flushSync();
    [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!.click();
    flushSync();
    expect(onclear).toHaveBeenCalledTimes(1);
    expect(get(scratchpadTestStores.text)).toBe("");
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).not.toBeNull();

    // 同一组件实例切到下一题：旧快照必须作废，不得把 Q1 文本写进 Q2
    scratchpadTestStores.qid.set("q2");
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).toBeNull();
    expect(oninput).not.toHaveBeenCalled();
    expect(get(scratchpadTestStores.text)).toBe("");
  });

  it("清空确认后切共享模式/手绘模式同样作废旧撤销快照", () => {
    const oninput = vi.fn();
    const onclear = vi.fn();
    scratchpadTestStores.text.set("Q1 草稿");
    const { target } = mountComp(ScratchpadTestHost, { t: makeT(zhDict), oninput, onclear });
    [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草稿"))!.click();
    flushSync();
    [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!.click();
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).not.toBeNull();

    scratchpadTestStores.mode.set("shared");
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).toBeNull();
    expect(oninput).not.toHaveBeenCalled();
  });

  it("清空后手输新内容即作废旧撤销快照，撤销不会覆盖新草稿", () => {
    const oninput = vi.fn();
    const onclear = vi.fn();
    scratchpadTestStores.text.set("旧草稿");
    const { target } = mountComp(ScratchpadTestHost, { t: makeT(zhDict), oninput, onclear });
    [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草稿"))!.click();
    flushSync();
    [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!.click();
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).not.toBeNull();

    const ta = target.querySelector("textarea") as HTMLTextAreaElement;
    ta.value = "清空后重新输入的新草稿";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(oninput).toHaveBeenCalledWith("清空后重新输入的新草稿");
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).toBeNull();
  });

  it("手绘清空确认后切题：撤销条消失，不误恢复旧题草图或误判新题有草图", () => {
    const key = "lv-exam-sketch:q1";
    localStorage.setItem(key, "data:image/png;base64,iVBORw0KGgo=");
    scratchpadTestStores.qid.set("q1");
    scratchpadTestStores.text.set("");
    const { target } = mountComp(ScratchpadTestHost, { t: makeT(zhDict) });
    [...target.querySelectorAll('[role="tab"]')].find((b) => b.textContent?.includes("数理草图"))!.click();
    flushSync();
    [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草图"))!.click();
    flushSync();
    [...target.querySelectorAll('[data-testid="scratchpad-clear-confirm"] button')]
      .find((b) => b.textContent?.includes("确认清空"))!.click();
    flushSync();
    expect(localStorage.getItem(key)).toBeNull();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).not.toBeNull();

    scratchpadTestStores.qid.set("q2");
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-undo-bar"]')).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem("lv-exam-sketch:q2")).toBeNull();
    // 新题空画布点清空不应弹确认（hasSketchContent 未被旧题撤销误置真）
    [...target.querySelectorAll("button")].find((b) => b.textContent?.includes("清空草图"))!.click();
    flushSync();
    expect(target.querySelector('[data-testid="scratchpad-clear-confirm"]')).toBeNull();
  });
});

describe("EX-UX-03 ShortcutsHelpModal 快捷键速查契约", () => {
  it("打开态按 ? 可关闭，且说明错题/判断/把握度键位优先级", () => {
    const onclose = vi.fn();
    const { target } = mountComp(ShortcutsHelpModal, {
      open: true,
      version: "2026.12.42",
      title: "快捷键指南",
      onclose,
    });
    const ev = new KeyboardEvent("keydown", { key: "?", bubbles: true, cancelable: true });
    window.dispatchEvent(ev);
    expect(onclose).toHaveBeenCalledTimes(1);
    expect(target.textContent).toContain("错因");
    expect(target.textContent).toContain("优先级");
    expect(target.textContent).toMatch(/G.*7|7.*选项/);
  });

  it("焦点陷阱：背景不可聚焦、Tab/Shift+Tab 在弹窗内循环，Esc 触发关闭", async () => {
    const onclose = vi.fn();
    const { target } = mountComp(ShortcutsHelpModal, {
      open: true,
      version: "2026.12.42",
      title: "快捷键指南",
      onclose,
    });
    await Promise.resolve();
    flushSync();
    const backdrop = target.querySelector(".lv-hotkeys-backdrop") as HTMLElement;
    expect(backdrop.getAttribute("tabindex")).toBe("-1");
    expect(backdrop.getAttribute("aria-hidden")).toBe("true");
    const card = target.querySelector(".lv-hotkeys-card") as HTMLElement;
    expect(card).toBeTruthy();
    const focusables = [...card.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')];
    expect(focusables.length).toBeGreaterThan(1);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    last.focus();
    last.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(last);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(onclose).toHaveBeenCalled();
  });
});

describe("EX-UX-06 widget.html 去假数据 + 桥接契约 + 可读对比度", () => {
  it("未连接态展示「未连接/—」，无硬编码假数值，统一 lv-exam:* 消息与 e.source 校验，字号≥12px 且按钮≥44px", () => {
    const html = readFileSync(resolve(process.cwd(), "public/widget.html"), "utf8");
    expect(html).not.toContain("🔥 1 天");
    expect(html).not.toContain("10 题");
    expect(html).not.toContain("0 题");
    expect(html).not.toContain("lvexam-open-practice");
    expect(html).not.toContain("lvexam-stats");
    expect(html).toContain("未连接");
    expect(html).toContain("lv-exam:open-tab");
    expect(html).toContain("lv-exam:stats");
    expect(html).toContain("lv-exam:request-stats");
    expect(html).toContain("e.source !== window.parent");
    // 早于宿主首次统计加载时：有界重试请求 stats，收到真实 stats 即停（最多 5 次 / 1.5s 间隔）
    expect(html).toMatch(/requestTries\+\+\s*<\s*4/);
    expect(html).toContain("window.clearTimeout(requestTimer)");
    expect(html).toMatch(/min-height:\s*44px/);
    const fontSizes = [...html.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(fontSizes.length).toBeGreaterThan(0);
    for (const sz of fontSizes) {
      expect(sz, `font-size ${sz}px < 12px`).toBeGreaterThanOrEqual(12);
    }
    const indexSrc = readFileSync(resolve(process.cwd(), "src/index.ts"), "utf8");
    expect(indexSrc).toContain("lv-exam:request-stats");
    expect(indexSrc).toContain("lv-exam:stats");
    expect(indexSrc).toContain("contentWindow");
  });
});

describe("EX-UX-03 dialog.ts inputDialog 契约与 id 去重", () => {
  it("移除重复 id=confirmDialogConfirmBtn，inputDialog 复用 confirmDialog 公共逻辑（焦点/Esc/lvSurfaceStack）", () => {
    const dialogSrc = readFileSync(resolve(process.cwd(), "src/libs/dialog.ts"), "utf8");
    expect(dialogSrc).not.toContain('id="confirmDialogConfirmBtn"');
    expect(dialogSrc).toContain("lv-dialog-confirm-btn");
    expect(dialogSrc).toContain("scheduleDialogFocusRestore");
    expect(dialogSrc).toContain("lvSurfaceStack.push");
    const matches = dialogSrc.match(/openActionDialog\(/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });
});
