import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

vi.mock("siyuan", () => ({
  openTab: vi.fn().mockResolvedValue({ id: "tab-backlink" }),
  openMobileFileById: vi.fn(),
}));

import { openTab, openMobileFileById } from "siyuan";
import {
  fetchBlockBacklinks,
  openSiYuanTarget,
  applyBacklinkFetchResult,
} from "@/ui/practice/services/backlinkNavigationService";

describe("backlinkNavigationService", () => {
  const dummyT = (k: string) =>
    k === "browse.backlinksFailed" ? "获取反向链接失败：{message}" : `[${k}]`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("fetchBlockBacklinks", () => {
    it("returns offline error when kernel is offline", async () => {
      const mockApp = { kernelOnline: false };
      const res = await fetchBlockBacklinks(mockApp, "block-1", dummyT);
      expect(res.error).toBe("[state.offlineHint]");
      expect(res.links).toBeUndefined();
    });

    it("fetches backlinks successfully from client", async () => {
      const mockLinks = [
        { docId: "doc-1", title: "错题集", content: "引用了题目" },
      ];
      const mockApp = {
        kernelOnline: true,
        bridge: {
          backlinks: vi.fn().mockResolvedValue(mockLinks),
        },
      };

      const res = await fetchBlockBacklinks(mockApp, "block-1", dummyT);
      expect(res.links).toEqual(mockLinks);
      expect(res.error).toBeUndefined();
    });

    it("handles client error gracefully", async () => {
      const mockApp = {
        kernelOnline: true,
        bridge: {
          backlinks: vi.fn().mockRejectedValue(new Error("RPC Timeout")),
        },
      };

      const res = await fetchBlockBacklinks(mockApp, "block-1", dummyT);
      expect(res.error).toContain("获取反向链接失败");
      expect(res.error).toContain("RPC Timeout");
    });
  });

  describe("openSiYuanTarget", () => {
    it("reports error when neither rootId nor blockId is given", () => {
      const showMsg = vi.fn();
      openSiYuanTarget({}, "", undefined, showMsg, dummyT);
      expect(showMsg).toHaveBeenCalledWith("[browse.docUnavailable]", 2600, "error");
    });

    it("prefers openTab when blockId is provided without host app (siyuan:// only as fallback)", () => {
      const plugin = {};
      openSiYuanTarget(plugin, "doc-1", "block-2026");
      expect(openTab).toHaveBeenCalledWith({
        app: plugin,
        doc: {
          id: "block-2026",
          action: ["cb-get-hl", "cb-get-focus", "cb-get-all"],
        },
      });
    });

    it("calls static openTab on desktop when host app is present (no dynamic import('siyuan'))", () => {
      const hostApp = { id: "host-app" };
      openSiYuanTarget({ app: hostApp }, "doc-1", "block-1", undefined, undefined, { position: "right" });
      expect(openTab).toHaveBeenCalledWith({
        app: hostApp,
        doc: {
          id: "block-1",
          action: ["cb-get-hl", "cb-get-focus", "cb-get-all"],
        },
        position: "right",
        openNewTab: true,
      });
    });

    it("calls static openMobileFileById on mobile", async () => {
      const hostApp = { id: "host-app" };
      openSiYuanTarget({ app: hostApp, isMobile: true }, "doc-1", "block-m1");
      await Promise.resolve();
      expect(openMobileFileById).toHaveBeenCalledWith(
        hostApp,
        "block-m1",
        ["cb-get-hl", "cb-get-focus", "cb-get-all"],
      );
    });

    it("source file contains zero dynamic import('siyuan')", () => {
      const src = fs.readFileSync(
        path.resolve(__dirname, "../src/ui/practice/services/backlinkNavigationService.ts"),
        "utf8",
      );
      expect(src).not.toMatch(/import\s*\(\s*["'`]siyuan["'`]\s*\)/);
    });

    it("WO-04：练习会话与错题溯源不再残留裸 siyuan://blocks 跳转，统一走 openSiYuanTarget", () => {
      const sessionViewPath = path.resolve(__dirname, "../src/ui/practice/PracticeSessionView.svelte");
      const tracebackPath = path.resolve(__dirname, "../src/ui/practice/services/tracebackService.ts");
      const sessionView = fs.readFileSync(sessionViewPath, "utf8");
      const traceback = fs.readFileSync(tracebackPath, "utf8");

      expect(sessionView).not.toMatch(/siyuan:\/\/blocks\//);
      expect(traceback).not.toMatch(/siyuan:\/\/blocks\//);
      expect(sessionView).toContain("openSiYuanTarget");
      expect(traceback).toContain("openSiYuanTarget");
    });
  });

  describe("applyBacklinkFetchResult", () => {
    it("updates backlink cache when links are present", () => {
      const cache = new Map();
      const error = {};
      const links = [{ docId: "d1", title: "标题", content: "引用内容" }];

      const res = applyBacklinkFetchResult(cache, error, "b1", { links });
      expect(res.nextCache.get("b1")).toEqual(links);
      expect(res.nextError.b1).toBe("");
    });

    it("updates error record when fetch fails", () => {
      const cache = new Map();
      const error = {};

      const res = applyBacklinkFetchResult(cache, error, "b1", { error: "网络中断" });
      expect(res.nextCache.has("b1")).toBe(false);
      expect(res.nextError.b1).toBe("网络中断");
    });
  });
});
