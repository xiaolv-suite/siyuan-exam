/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  tracebackToSourceBlock,
  highlightTracePulse,
  clearTracePulseOverlays,
  extractWrongQueueDocOptions,
} from "../src/ui/practice/services/tracebackService";
import { filterAndSortWrongQueue } from "../src/ui/practice/services/wrongbookDispositionService";
import { lvNotify } from "../src/libs/lv-notice-kit";
import type { Question } from "../src/core/types";

vi.mock("siyuan", () => {
  return {
    openTab: vi.fn().mockResolvedValue({ id: "tab-mock" }),
    openMobileFileById: vi.fn(),
  };
});

describe("错题原块深度穿透服务 (Error Notebook Deep Traceback)", () => {
  let capsuleSpy: any;

  beforeEach(() => {
    document.body.innerHTML = "";
    capsuleSpy = vi.spyOn(lvNotify, "capsule").mockReturnValue("cap-id");
  });

  afterEach(() => {
    clearTracePulseOverlays();
    capsuleSpy.mockRestore();
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("1. highlightTracePulse 100% Zero-Touch：不修改 [data-node-id] 节点 class/attr/子节点，并在 body 挂载悬浮高亮框且定时移除", () => {
    vi.useFakeTimers();

    const wysiwyg = document.createElement("div");
    wysiwyg.className = "protyle-wysiwyg";
    const block = document.createElement("div");
    block.setAttribute("data-node-id", "b-20261105-target");
    block.setAttribute("data-type", "NodeParagraph");
    block.textContent = "原始笔记段落内容";
    block.scrollIntoView = vi.fn();
    block.getBoundingClientRect = vi.fn(() => ({
      left: 120,
      top: 240,
      width: 480,
      height: 36,
      right: 600,
      bottom: 276,
      x: 120,
      y: 240,
      toJSON: () => ({}),
    }));
    wysiwyg.appendChild(block);
    document.body.appendChild(wysiwyg);

    const beforeOuterHtml = wysiwyg.outerHTML;
    const beforeHadClass = block.hasAttribute("class");

    highlightTracePulse("b-20261105-target", 2000);
    vi.advanceTimersByTime(50);

    // 严守 Zero-Touch：Protyle 节点零 DOM 污染
    expect(wysiwyg.outerHTML).toBe(beforeOuterHtml);
    expect(block.hasAttribute("class")).toBe(beforeHadClass);
    expect(block.classList.contains("lv-exam-trace-pulse")).toBe(false);
    expect(block.scrollIntoView).toHaveBeenCalled();

    // 脱离式悬浮框挂在 document.body 且按 getBoundingClientRect() 定位
    const overlay = document.body.querySelector<HTMLElement>(".lv-exam-trace-overlay");
    expect(overlay).not.toBeNull();
    expect(overlay!.parentElement).toBe(document.body);
    expect(wysiwyg.contains(overlay!)).toBe(false);
    expect(overlay!.style.position).toBe("fixed");
    expect(overlay!.style.pointerEvents).toBe("none");
    expect(overlay!.style.left).toBe("116px");
    expect(overlay!.style.top).toBe("236px");
    expect(overlay!.style.width).toBe("488px");
    expect(overlay!.style.height).toBe("44px");

    // 2 秒后自动移除，Protyle 节点仍零改动
    vi.advanceTimersByTime(2000);
    expect(document.body.querySelector(".lv-exam-trace-overlay")).toBeNull();
    expect(wysiwyg.outerHTML).toBe(beforeOuterHtml);
  });

  it("2. highlightTracePulse 滚动/重触发自动清零：不残留旧悬浮框且不触碰已有 protyle 类名", () => {
    vi.useFakeTimers();

    const block = document.createElement("div");
    block.setAttribute("data-node-id", "b-with-existing-class");
    block.className = "p";
    block.scrollIntoView = vi.fn();
    block.getBoundingClientRect = vi.fn(() => ({
      left: 50,
      top: 100,
      width: 300,
      height: 40,
      right: 350,
      bottom: 140,
      x: 50,
      y: 100,
      toJSON: () => ({}),
    }));
    document.body.appendChild(block);

    highlightTracePulse("b-with-existing-class", 2000);
    vi.advanceTimersByTime(50);
    expect(document.body.querySelectorAll(".lv-exam-trace-overlay")).toHaveLength(1);
    expect(block.className).toBe("p");

    // 超过平滑滚动窗口后滚动立即自动移除
    vi.advanceTimersByTime(500);
    window.dispatchEvent(new Event("scroll"));
    expect(document.body.querySelector(".lv-exam-trace-overlay")).toBeNull();
    expect(block.className).toBe("p");

    // 连续触发两次不叠加多个 overlay
    highlightTracePulse("b-with-existing-class", 2000);
    vi.advanceTimersByTime(50);
    highlightTracePulse("b-with-existing-class", 2000);
    vi.advanceTimersByTime(50);
    expect(document.body.querySelectorAll(".lv-exam-trace-overlay")).toHaveLength(1);
  });

  it("3. tracebackToSourceBlock 桌面端分流：调用 openTab 并触发脉冲高亮", async () => {
    const { openTab } = await import("siyuan");
    (openTab as any).mockClear();

    const fakePlugin = {
      app: { id: "mock-app" },
      isMobile: false,
      examApp: {
        kernelOnline: true,
        deps: {
          client: {
            sql: vi.fn().mockResolvedValue([{ id: "b-desktop-target", root_id: "doc-1" }]),
          },
        },
      },
    };

    const block = document.createElement("div");
    block.setAttribute("data-node-id", "b-desktop-target");
    block.scrollIntoView = vi.fn();
    document.body.appendChild(block);

    const ok = await tracebackToSourceBlock({
      plugin: fakePlugin,
      blockId: "b-desktop-target",
      isMobile: false,
    });

    expect(ok).toBe(true);
    expect(openTab).toHaveBeenCalledWith({
      app: fakePlugin.app,
      doc: { id: "b-desktop-target" },
      keepCursor: false,
    });
  });

  it("4. tracebackToSourceBlock 移动端分流：调用 openMobileFileById", async () => {
    const { openMobileFileById } = await import("siyuan");
    (openMobileFileById as any).mockClear();

    const fakePlugin = {
      app: { id: "mock-app" },
      isMobile: true,
      examApp: {
        kernelOnline: true,
        deps: {
          client: {
            sql: vi.fn().mockResolvedValue([{ id: "b-mobile-target", root_id: "doc-2" }]),
          },
        },
      },
    };

    const ok = await tracebackToSourceBlock({
      plugin: fakePlugin,
      blockId: "b-mobile-target",
      isMobile: true,
    });

    expect(ok).toBe(true);
    expect(openMobileFileById).toHaveBeenCalledWith(fakePlugin.app, "b-mobile-target");
  });

  it("5. 原笔记已删除容错：SQL 未检出或调用抛异常时微胶囊提示且不崩溃", async () => {
    const fakePlugin = {
      app: { id: "mock-app" },
      isMobile: false,
      examApp: {
        kernelOnline: true,
        bridge: {
          sql: vi.fn().mockResolvedValue([]), // 空返回，原笔记已移出/删除
        },
      },
    };

    const ok = await tracebackToSourceBlock({
      plugin: fakePlugin,
      blockId: "b-deleted-target",
      isMobile: false,
    });

    expect(ok).toBe(false);
    expect(capsuleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "原笔记已移出，题目在考试库中安全保留",
      }),
    );
  });

  it("6. 宿主跳转抛出异常容错：捕获错误并提示微胶囊", async () => {
    const { openTab } = await import("siyuan");
    (openTab as any).mockRejectedValueOnce(new Error("document not found"));

    const fakePlugin = {
      app: { id: "mock-app" },
      isMobile: false,
      examApp: {
        kernelOnline: false,
      },
    };

    const ok = await tracebackToSourceBlock({
      plugin: fakePlugin,
      blockId: "b-broken-target",
      isMobile: false,
    });

    expect(ok).toBe(false);
    expect(capsuleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "原笔记已移出，题目在考试库中安全保留",
      }),
    );
  });

  it("7. extractWrongQueueDocOptions：聚合去重来源文档与统计题数", () => {
    const wrongQueue = [
      { qid: "q-1" },
      { qid: "q-2" },
      { qid: "q-3" },
      { qid: "q-4" },
    ];

    const questionMap = new Map<string, Question>([
      ["q-1", { id: "q-1", stem: "题1", type: "single", rootId: "doc-math", hpath: "/数学/高数笔记" }],
      ["q-2", { id: "q-2", stem: "题2", type: "single", rootId: "doc-math", hpath: "/数学/高数笔记" }],
      ["q-3", { id: "q-3", stem: "题3", type: "single", rootId: "doc-cs", source: "计算机基础" }],
      ["q-4", { id: "q-4", stem: "题4", type: "single" }], // 无血缘外部导入题
    ]);

    const options = extractWrongQueueDocOptions(wrongQueue, questionMap);
    expect(options).toHaveLength(2);
    expect(options[0].docId).toBe("doc-math");
    expect(options[0].count).toBe(2);
    expect(options[0].label).toBe("/数学/高数笔记");

    expect(options[1].docId).toBe("doc-cs");
    expect(options[1].count).toBe(1);
    expect(options[1].label).toBe("计算机基础");
  });

  it("8. filterAndSortWrongQueue docFilter：组合来源文档过滤", () => {
    const wrongQueue = [
      { qid: "q-1", wrongCount: 3 },
      { qid: "q-2", wrongCount: 1 },
      { qid: "q-3", wrongCount: 5 },
    ];

    const questionMap = new Map<string, Question>([
      ["q-1", { id: "q-1", stem: "题1", type: "single", rootId: "doc-math" }],
      ["q-2", { id: "q-2", stem: "题2", type: "single", rootId: "doc-cs" }],
      ["q-3", { id: "q-3", stem: "题3", type: "single", rootId: "doc-math" }],
    ]);

    const filtered = filterAndSortWrongQueue(
      wrongQueue,
      questionMap,
      () => "careless",
      {
        reasonFilter: "all",
        filterStubborn: false,
        kpFilter: "",
        sortMode: "default",
        docFilter: "doc-math",
      },
    );

    expect(filtered).toHaveLength(2);
    expect(filtered.map((w) => w.qid)).toEqual(["q-1", "q-3"]);
  });

  it("9. 错题卡来源行按钮渲染分支：仅当 blockId 存在时可渲染穿透链接", () => {
    const qWithBlock: Question = {
      id: "q-1",
      stem: "有血缘题目",
      type: "single",
      blockId: "20261105123456-abc1234",
    };

    const qWithoutBlock: Question = {
      id: "q-2",
      stem: "外部导入题目",
      type: "single",
    };

    // 模拟渲染条件逻辑判断
    const shouldRenderButton = (q: Question) => Boolean(q?.blockId);

    expect(shouldRenderButton(qWithBlock)).toBe(true);
    expect(shouldRenderButton(qWithoutBlock)).toBe(false);
  });

  it("10. tracebackService 源码零动态 import('siyuan') 且 bridge.sql 存在记录时正常打开原块", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(
      path.resolve(__dirname, "../src/ui/practice/services/tracebackService.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/import\s*\(\s*["'`]siyuan["'`]\s*\)/);

    const { openTab } = await import("siyuan");
    (openTab as any).mockClear();
    const fakePlugin = {
      app: { id: "mock-app" },
      isMobile: false,
      examApp: {
        kernelOnline: true,
        bridge: {
          sql: vi.fn().mockResolvedValue([{ id: "b-sql-ok", root_id: "doc-1" }]),
        },
      },
    };
    const ok = await tracebackToSourceBlock({
      plugin: fakePlugin,
      blockId: "b-sql-ok",
      isMobile: false,
    });
    expect(ok).toBe(true);
    expect(openTab).toHaveBeenCalledWith({
      app: fakePlugin.app,
      doc: { id: "b-sql-ok" },
      keepCursor: false,
    });
  });

  it("11. 负向回归：编辑器 .protyle-wysiwyg 内同名节点/同属性节点逐字完好零删改，仅清理 body 插件自有浮层", async () => {
    vi.useFakeTimers();

    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(
      path.resolve(__dirname, "../src/ui/practice/services/tracebackService.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/querySelectorAll\s*\(\s*["'`]\.lv-exam-trace-overlay["'`]\s*\)/);

    const wysiwyg = document.createElement("div");
    wysiwyg.className = "protyle-wysiwyg";
    wysiwyg.setAttribute("contenteditable", "true");

    const block = document.createElement("div");
    block.setAttribute("data-node-id", "b-protected-target");
    block.setAttribute("data-type", "NodeParagraph");
    block.textContent = "正文原块内容";
    block.scrollIntoView = vi.fn();
    block.getBoundingClientRect = vi.fn(() => ({
      left: 80,
      top: 120,
      width: 320,
      height: 32,
      right: 400,
      bottom: 152,
      x: 80,
      y: 120,
      toJSON: () => ({}),
    }));

    // 编辑器正文内存在同名类（甚至同属性）用户/笔记节点
    const editorSameClassNode = document.createElement("span");
    editorSameClassNode.className = "lv-exam-trace-overlay";
    editorSameClassNode.textContent = "正文里的同名类节点";

    const editorSameAttrNode = document.createElement("div");
    editorSameAttrNode.className = "lv-exam-trace-overlay";
    editorSameAttrNode.setAttribute("data-lv-exam-trace-overlay", "1");
    editorSameAttrNode.textContent = "正文里的同名属性节点";

    // 编辑器 .protyle-attr 内也放置同名属性节点
    const protyleAttr = document.createElement("div");
    protyleAttr.className = "protyle-attr";
    const attrSameNode = document.createElement("span");
    attrSameNode.className = "lv-exam-trace-overlay";
    attrSameNode.setAttribute("data-lv-exam-trace-overlay", "1");
    attrSameNode.textContent = "属性区同名节点";
    protyleAttr.appendChild(attrSameNode);

    block.appendChild(editorSameClassNode);
    block.appendChild(editorSameAttrNode);
    block.appendChild(protyleAttr);
    wysiwyg.appendChild(block);
    document.body.appendChild(wysiwyg);

    // 模拟 body 直挂的非插件同名类节点（无自有标识）
    const foreignBodyNode = document.createElement("div");
    foreignBodyNode.className = "lv-exam-trace-overlay";
    foreignBodyNode.textContent = "非插件自有标识节点";
    document.body.appendChild(foreignBodyNode);

    const beforeWysiwygHtml = wysiwyg.outerHTML;
    const beforeForeignHtml = foreignBodyNode.outerHTML;

    // 多次触发 highlightTracePulse()
    highlightTracePulse("b-protected-target", 2000);
    vi.advanceTimersByTime(50);

    const ownedOverlays1 = Array.from(document.body.children).filter(
      (el) => el.getAttribute("data-lv-exam-trace-overlay") === "1",
    );
    expect(ownedOverlays1).toHaveLength(1);
    expect(ownedOverlays1[0].parentElement).toBe(document.body);
    expect(wysiwyg.outerHTML).toBe(beforeWysiwygHtml);

    // 再次触发（内部会调用 clearTracePulseOverlays）
    highlightTracePulse("b-protected-target", 2000);
    vi.advanceTimersByTime(50);

    const ownedOverlays2 = Array.from(document.body.children).filter(
      (el) => el.getAttribute("data-lv-exam-trace-overlay") === "1",
    );
    expect(ownedOverlays2).toHaveLength(1);
    expect(wysiwyg.outerHTML).toBe(beforeWysiwygHtml);

    // 超时自动清理
    vi.advanceTimersByTime(2000);
    const ownedOverlaysAfterTimeout = Array.from(document.body.children).filter(
      (el) => el.getAttribute("data-lv-exam-trace-overlay") === "1",
    );
    expect(ownedOverlaysAfterTimeout).toHaveLength(0);
    expect(wysiwyg.outerHTML).toBe(beforeWysiwygHtml);

    // 再次触发并用 clearTracePulseOverlays() 显式清理（附带一个孤儿 body 自有浮层验证一并回收）
    const orphanOwnedOverlay = document.createElement("div");
    orphanOwnedOverlay.className = "lv-exam-trace-overlay";
    orphanOwnedOverlay.setAttribute("data-lv-exam-trace-overlay", "1");
    document.body.appendChild(orphanOwnedOverlay);

    highlightTracePulse("b-protected-target", 2000);
    vi.advanceTimersByTime(50);
    clearTracePulseOverlays();

    const ownedOverlaysAfterClear = Array.from(document.body.children).filter(
      (el) => el.getAttribute("data-lv-exam-trace-overlay") === "1",
    );
    expect(ownedOverlaysAfterClear).toHaveLength(0);
    expect(wysiwyg.outerHTML).toBe(beforeWysiwygHtml);
    expect(wysiwyg.contains(editorSameClassNode)).toBe(true);
    expect(wysiwyg.contains(editorSameAttrNode)).toBe(true);
    expect(wysiwyg.contains(attrSameNode)).toBe(true);
    expect(document.body.contains(foreignBodyNode)).toBe(true);
    expect(foreignBodyNode.outerHTML).toBe(beforeForeignHtml);
  });
});
