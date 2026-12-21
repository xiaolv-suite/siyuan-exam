// topic#158 WP4 考试：EX-04 postWithTimeout 防御性静默迟到 rejection（Promise.race 本身会消费；
// 显式挂静默 catch 防未来重构/非标准 thenable 漏接）+ 超时语义烟测；
// EX-05 hydrateQuestionBlocks 单坏块隔离跳过，不拖垮整库加载。
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("siyuan", () => ({
  fetchSyncPost: vi.fn(),
  Plugin: class {},
  showMessage: vi.fn(),
}));

import { fetchSyncPost } from "siyuan";
import { postWithTimeout } from "@/app-runtime";
import { KernelApiClient, type KernelTransport } from "@/kernel/client";

describe("topic#158 考试：EX-04 超时语义与防御性静默 rejection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("源码契约：aborted 与 requestPromise 在 Promise.race 前均预先挂静默 catch", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../src/app-runtime.ts"), "utf8");
    const raceIdx = source.indexOf("Promise.race([");
    const abortedCatch = source.indexOf("void aborted.catch(() => undefined)");
    const requestCatch = source.indexOf("void requestPromise.catch(() => undefined)");
    expect(raceIdx).toBeGreaterThan(-1);
    expect(abortedCatch).toBeGreaterThan(-1);
    expect(requestCatch).toBeGreaterThan(-1);
    expect(abortedCatch).toBeLessThan(raceIdx);
    expect(requestCatch).toBeLessThan(raceIdx);
  });

  it("防御性烟测：超时返回预期 timeout 错误、中止底层 signal，迟到 rejection 不外泄", async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.mocked(fetchSyncPost).mockImplementationOnce(((_url: string, _data: unknown, _cb?: unknown, _process?: boolean, signal?: AbortSignal) => {
      capturedSignal = signal;
      return new Promise((_, reject) => {
        signal?.addEventListener("abort", () => {
          setTimeout(() => reject(new Error("late request rejection after timeout")), 5);
        }, { once: true });
      });
    }) as unknown as typeof fetchSyncPost);

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    try {
      await expect(postWithTimeout("/api/query/sql", { stmt: "SELECT 1" }, { timeoutMs: 10 }))
        .rejects.toThrow(/timeout after 10ms/);
      expect(capturedSignal?.aborted).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 35));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("topic#158 考试：EX-05 hydrateQuestionBlocks 单坏块隔离", () => {
  const goodId = "20261201000000-good001";
  const badKramdownId = "20261201000000-badkram1";
  const badParseId = "20261201000000-badpars1";

  function makeTransport(): KernelTransport {
    return {
      async post(endpoint, payload) {
        const stmt = String((payload as { stmt?: string } | null)?.stmt ?? "");
        if (endpoint === "/api/query/sql" && stmt.includes("FROM blocks b")) {
          return {
            code: 0,
            msg: "",
            data: [
              { blockId: goodId, rootId: "doc-good", content: "正常题目", markdown: "正常题干\n- A. 正确选项\n- B. 干扰项", hpath: "/题库/正常" },
              { blockId: badKramdownId, rootId: "doc-good", content: "损坏块摘要", markdown: "", hpath: "/题库/正常" },
              { blockId: badParseId, rootId: "doc-good", content: "坏属性块", markdown: "坏属性题干\n- A. 甲\n- B. 乙", hpath: "/题库/正常" },
            ],
          };
        }
        if (endpoint === "/api/query/sql" && stmt.includes("FROM attributes a")) {
          const badAttr = { toString() { throw new Error("malformed attr value"); } };
          return {
            code: 0,
            msg: "",
            data: [
              { blockId: goodId, attrName: "custom-exam-id", attrValue: "q-good" },
              { blockId: goodId, attrName: "custom-exam-type", attrValue: "single" },
              { blockId: goodId, attrName: "custom-exam-answer", attrValue: "A" },
              { blockId: badKramdownId, attrName: "custom-exam-id", attrValue: "q-bad-kramdown" },
              { blockId: badKramdownId, attrName: "custom-exam-type", attrValue: "single" },
              { blockId: badKramdownId, attrName: "custom-exam-answer", attrValue: "A" },
              { blockId: badParseId, attrName: "custom-exam-id", attrValue: badAttr },
              { blockId: badParseId, attrName: "custom-exam-type", attrValue: "single" },
            ],
          };
        }
        if (endpoint === "/api/block/getBlockKramdown") {
          const id = String((payload as { id?: string } | null)?.id ?? "");
          if (id === badKramdownId) return { code: -1, msg: "block not found", data: null };
          return { code: 0, msg: "", data: { kramdown: "" } };
        }
        return { code: 0, msg: "", data: [] };
      },
    };
  }

  it("坏块（属性解析抛错 / kramdown 缺失）被跳过并记诊断，其余好题正常返回", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const client = new KernelApiClient(makeTransport());
      const items = await client.listQuestions("box-1");
      expect(items.map((q) => q.id)).toEqual(["q-good"]);
      expect(items[0]?.stem).toContain("正常题干");
      expect(items[0]?.blockId).toBe(goodId);
      const warnings = warnSpy.mock.calls.map((args) => args.join(" ")).join("\n");
      expect(warnings).toContain(badParseId);
      expect(warnings).toContain(badKramdownId);
      expect(warnings).not.toContain(goodId);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
