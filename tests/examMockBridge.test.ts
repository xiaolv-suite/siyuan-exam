import { describe, it, expect, vi } from "vitest";
import {
  buildLvExamBridge,
  buildMockScoresResult,
  type ExamBridgeHost,
} from "../src/core/examBridge";
import type { MockRecord } from "../src/domain/mockService";

function record(partial: Partial<MockRecord> & Pick<MockRecord, "id" | "startedAt" | "total" | "full">): MockRecord {
  return {
    name: "模考",
    percent: Math.round((partial.total / partial.full) * 1000) / 10,
    ...partial,
  };
}

function host(overrides: Partial<ExamBridgeHost> = {}): ExamBridgeHost {
  return {
    version: "0.10.4",
    openPractice: vi.fn(),
    openWrongbook: vi.fn(),
    openMock: vi.fn(),
    openReport: vi.fn(),
    getStats: vi.fn(),
    statsRead: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
}

describe("exam getMockScores 只读 DTO", () => {
  it("空列表返回 protocol 1 / generatedAt / items=[]", () => {
    const result = buildMockScoresResult([], {}, 1700000000000);
    expect(result).toEqual({ protocol: 1, generatedAt: 1700000000000, items: [] });
  });

  it("过滤无效记录、按提交时间倒序、limit 截断、旧记录补稳定 runId", () => {
    const records = [
      record({ id: "b1", startedAt: 1000, submittedAt: 3000, total: 80, full: 100, name: "A" }),
      record({ id: "b2", startedAt: 2000, submittedAt: 2000, total: 90, full: 100, name: "B", runId: "run-b" }),
      record({ id: "bad-full", startedAt: 4000, total: 1, full: 0 }),
      record({ id: "bad-total", startedAt: 4000, total: -1, full: 100 }),
      record({ id: "bad-over", startedAt: 4000, total: 101, full: 100 }),
    ];
    const result = buildMockScoresResult(records, { limit: 1 }, 5000);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "b1",
      runId: "legacy-b1-1000",
      name: "A",
      total: 80,
      full: 100,
      percent: 80,
    });
    expect(result.items[0]).not.toHaveProperty("stem");
    expect(result.items[0]).not.toHaveProperty("answer");
  });

  it("since 过滤与 limit 默认/上限", () => {
    const records = Array.from({ length: 250 }, (_, i) =>
      record({ id: `b-${i}`, startedAt: i + 1, total: 60, full: 100 }));
    expect(buildMockScoresResult(records, {}, 1000).items).toHaveLength(50);
    expect(buildMockScoresResult(records, { limit: 999 }, 1000).items).toHaveLength(200);
    const recent = buildMockScoresResult(records, { since: 241 }, 1000);
    expect(recent.items.length).toBe(10);
  });

  it("sections 只保留成绩元数据字段，不泄漏题目内容", () => {
    const result = buildMockScoresResult([
      record({
        id: "b1", startedAt: 1000, total: 90, full: 100,
        sections: [{ name: "数学", score: 45, full: 50, correct: 9, total: 10 }],
      }),
    ], {}, 2000);
    expect(result.items[0].sections).toEqual([
      { name: "数学", score: 45, full: 50, correct: 9, total: 10 },
    ]);
  });

  it("旧记录 null/空字符串时间字段不误判为 0", () => {
    const records = [
      record({ id: "null-start", startedAt: null as any, total: 80, full: 100 }),
      record({ id: "empty-start", startedAt: "" as any, total: 80, full: 100 }),
      record({
        id: "ok",
        startedAt: 1000,
        submittedAt: "" as any,
        total: 80,
        full: 100,
        extraTimeS: "" as any,
      }),
      record({
        id: "null-extra",
        startedAt: 2000,
        submittedAt: null as any,
        total: 90,
        full: 100,
        extraTimeS: null as any,
      }),
    ];
    const result = buildMockScoresResult(records, { since: 0 }, 5000);
    expect(result.items.map((item) => item.id)).toEqual(["null-extra", "ok"]);
    expect(result.items[1]).not.toHaveProperty("submittedAt");
    expect(result.items[1]).not.toHaveProperty("extraTimeS");
    expect(result.items[0]).not.toHaveProperty("extraTimeS");
  });

  it("bridge.getMockScores 有 host 用 host，无 host 返回空且能力已声明", async () => {
    const custom = { protocol: 1 as const, generatedAt: 1, items: [record({ id: "x", startedAt: 1, total: 1, full: 1 })] };
    const withHost = buildLvExamBridge(host({ getMockScores: vi.fn().mockResolvedValue(custom) }));
    await expect(withHost.getMockScores()).resolves.toBe(custom);
    expect(withHost.hasCapability("getMockScores")).toBe(true);
    expect(withHost.capabilities).toContain("getMockScores");

    const empty = await buildLvExamBridge(host()).getMockScores();
    expect(empty.protocol).toBe(1);
    expect(empty.items).toEqual([]);
  });
});
