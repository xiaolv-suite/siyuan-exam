import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MockService,
  matchesMockRun,
  findMockRunResult,
  type MockRecord,
} from "../src/domain/mockService";
import { StorageGateway } from "../src/storage/storageGateway";
import type { IHostBridge } from "../src/bridge/hostBridge";
import type { StorageAdapter } from "../src/core/attemptLog";
import { ExamApp } from "../src/app";
import { assemble, MockSession, type Blueprint, type MockRunSnapshot } from "../src/core/mock";
import { makeQuestion } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";

// KS1：交卷成绩补存。旧启动路径遇到已交卷快照直接 clearMockRun，补存分支永远到不了；
// 这里用同一份存储隔离回放「已交卷且无成绩 / 已有成绩 / 补存失败重启」三种快照。

const q = (id: string): Question & { blockId?: string } => ({
  ...makeQuestion({ type: "single", stem: `题${id}`, options: ["1", "2"], answer: "A" }),
  id,
  sourceKind: "mock" as const,
  kp: "言语",
});

const bank: Question[] = [q("k1"), q("k2"), q("k3"), q("k4")];

const bp: Blueprint = {
  id: "bp-ks1",
  name: "行测模拟",
  durationS: 1800,
  passLine: 60,
  shuffleOptions: false,
  sectionTimed: true,
  sections: [{ name: "言语", count: 4, scoreEach: 1, source: "mixed", types: [] }],
};

/** 交卷快照：3 对 1 错（k4 未答）= 3/4 分，percent 75 */
function submittedSnapshot(runId = "r-ks1-1"): MockRunSnapshot {
  const r = assemble(bp, bank, () => 0);
  const s = new MockSession(bp, r.paper, { sectionOf: r.sectionOf, scoreOf: r.scoreOf }, 1_000_000);
  s.setAnswer("k1", "A", 1_010_000);
  s.setAnswer("k2", "A", 1_020_000);
  s.setAnswer("k3", "B", 1_030_000); // 错
  s.submit(1_100_000);
  return JSON.parse(JSON.stringify(s.toSnapshot(runId, 1_100_500))) as MockRunSnapshot;
}

/** 组件侧按冻结卷面恢复并结算，得到待补存的成绩记录 */
function buildRecord(snap: MockRunSnapshot): MockRecord {
  const restored = MockSession.restore(snap, bank);
  expect(restored.alreadySubmitted).toBe(true);
  expect(restored.missingQids).toEqual([]);
  const sc = restored.session.score();
  return {
    id: snap.bp.id,
    runId: snap.runId,
    name: snap.bp.name,
    startedAt: snap.startedAt,
    submittedAt: snap.finishedAt,
    total: sc.total,
    full: sc.full,
    percent: sc.percent,
    pass: sc.pass,
  };
}

function memoryStorage(options: { failResultsOnce?: () => boolean; dropResultsWrites?: boolean } = {}) {
  const map = new Map<string, unknown>();
  const adapter: StorageAdapter = {
    // 与真实存储一致：读回的是 JSON 副本，调用方 push 不会污染磁盘值
    async load(key: string) {
      const value = map.get(key);
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    },
    async save(key: string, value: unknown) {
      if (key === "mock/results" && options.failResultsOnce?.()) throw new Error("磁盘暂不可写");
      if (key === "mock/results" && options.dropResultsWrites) return; // 写入被吞：读回校验必须发现
      map.set(key, value);
    },
  };
  return { map, adapter };
}

function makeService(adapter: StorageAdapter) {
  return new MockService({
    bridge: { createDocWithMd: async () => "doc-1", appendBlock: async () => ["b-1"] } as unknown as IHostBridge,
    storage: new StorageGateway(adapter),
    assertStorageWritable: () => {},
    ensureDoc: async () => "doc-1",
  });
}

describe("KS1 已交卷快照的成绩补存", () => {
  it("旧启动路径复现：直接清快照 = 成绩丢失（补存分支不可达的后果）", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    // 旧代码 loadMockData：if (snap?.finishedAt) await app.clearMockRun();
    const loaded = await service.loadMockRun();
    expect(loaded?.finishedAt).toBeTruthy();
    await service.clearMockRun();

    expect(await service.loadMockRun()).toBeNull();
    expect(await service.listMockResults()).toEqual([]); // 成绩确实丢了：这就是 KS1 要修的行为
  });

  it("已交卷且无成绩：补存一条（按 runId），读回确认后才清快照；重启不重复", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    const record = buildRecord(snap);
    expect(record.total).toBe(2);
    expect(record.full).toBe(4);

    expect(await service.recoverSubmittedRun(snap, record)).toBe("saved");
    const results = await service.listMockResults();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ runId: "r-ks1-1", total: 2, full: 4, percent: 50 });
    expect(await service.loadMockRun()).toBeNull();

    // 模拟重启：同一份存储新建服务，没有快照也没有新成绩
    const restarted = makeService(adapter);
    expect(await restarted.loadMockRun()).toBeNull();
    expect(await restarted.listMockResults()).toHaveLength(1);
  });

  it("已有成绩（旧记录无 runId）：升级 runId，不新增第二条，清快照", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    const legacy: MockRecord = {
      id: snap.bp.id,
      name: snap.bp.name,
      startedAt: snap.startedAt,
      submittedAt: snap.finishedAt,
      total: 2,
      full: 4,
      percent: 50,
    };
    map.set("mock/run", snap);
    map.set("mock/results", [legacy]);

    expect(await service.recoverSubmittedRun(snap, buildRecord(snap))).toBe("present");
    const results = await service.listMockResults();
    expect(results).toHaveLength(1);
    expect(results[0].runId).toBe("r-ks1-1");
    expect(results[0].percent).toBe(50);
    expect(await service.loadMockRun()).toBeNull();
  });

  it("已有同 runId 成绩：以历史记录为准，不覆写，只清快照", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", [{ id: snap.bp.id, runId: "r-ks1-1", name: "人工核对过", startedAt: 1, total: 1, full: 4, percent: 25 }]);

    expect(await service.recoverSubmittedRun(snap, buildRecord(snap))).toBe("present");
    const results = await service.listMockResults();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: "人工核对过", total: 1, percent: 25 });
    expect(await service.loadMockRun()).toBeNull();
  });

  it("补存失败重启可续：写失败保留快照，重启后补成且只有一条", async () => {
    let fail = true;
    const { map, adapter } = memoryStorage({ failResultsOnce: () => fail });
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    await expect(service.recoverSubmittedRun(snap, buildRecord(snap))).rejects.toThrow("磁盘暂不可写");
    expect(await service.listMockResults()).toEqual([]);
    expect((await service.loadMockRun())?.runId).toBe("r-ks1-1"); // 快照还在 → 重启可续

    fail = false; // 重启，存储恢复
    const restarted = makeService(adapter);
    const again = await restarted.loadMockRun();
    expect(again).not.toBeNull();
    expect(await restarted.recoverSubmittedRun(again!, buildRecord(again!))).toBe("saved");
    expect(await restarted.listMockResults()).toHaveLength(1);
    expect(await restarted.loadMockRun()).toBeNull();
  });

  it("写后读不回来：抛错并保留快照，宁可下次重试也不当成功清理", async () => {
    const { map, adapter } = memoryStorage({ dropResultsWrites: true });
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    await expect(service.recoverSubmittedRun(snap, buildRecord(snap))).rejects.toThrow("读回校验失败");
    expect(await service.listMockResults()).toEqual([]);
    expect((await service.loadMockRun())?.runId).toBe("r-ks1-1");
  });

  it("卷面读不全：不写降级成绩、不清快照", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    expect(await service.recoverSubmittedRun(snap, null)).toBe("unreadable");
    expect(await service.listMockResults()).toEqual([]);
    expect((await service.loadMockRun())?.runId).toBe("r-ks1-1");
  });

  it("saveMockResult 同一 run（含旧记录升级）只留一条", async () => {
    const { map, adapter } = memoryStorage();
    const service = makeService(adapter);
    map.set("mock/results", [{ id: "bp-ks1", name: "旧", startedAt: 7, total: 1, full: 4, percent: 25 }]);
    const rec: MockRecord = { id: "bp-ks1", runId: "r-x", name: "新", startedAt: 7, total: 3, full: 4, percent: 75 };
    await service.saveMockResult(rec);
    await service.saveMockResult({ ...rec, total: 4, percent: 100 });
    const results = await service.listMockResults();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ runId: "r-x", total: 4, percent: 100 });
  });

  it("判定键：有 runId 按 runId；旧记录按蓝图 + 开考时刻", () => {
    const key = { runId: "r-a", blueprintId: "bp", startedAt: 5 };
    expect(matchesMockRun({ id: "bp", runId: "r-a", startedAt: 6 } as MockRecord, key)).toBe(true);
    expect(matchesMockRun({ id: "bp", runId: "r-b", startedAt: 5 } as MockRecord, key)).toBe(false);
    expect(matchesMockRun({ id: "bp", startedAt: 5 } as MockRecord, key)).toBe(true);
    expect(matchesMockRun({ id: "bp", startedAt: 4 } as MockRecord, key)).toBe(false);
    expect(findMockRunResult([{ id: "bp", startedAt: 5 } as MockRecord], key)?.startedAt).toBe(5);
  });

  it("App 层隔离回放：已交卷快照补存一条，重启后仍是一条且无快照", async () => {
    const { map, adapter } = memoryStorage();
    const snap = submittedSnapshot();
    map.set("mock/run", snap);
    map.set("mock/results", []);

    const app = new ExamApp({ client: {} as never, storage: adapter });
    const loaded = await app.loadMockRun();
    expect(loaded?.runId).toBe("r-ks1-1");
    expect(await app.recoverSubmittedRun(loaded!, buildRecord(loaded!))).toBe("saved");
    expect(await app.loadMockRun()).toBeNull();
    expect(await app.listMockResults()).toHaveLength(1);

    const restarted = new ExamApp({ client: {} as never, storage: adapter });
    expect(await restarted.loadMockRun()).toBeNull();
    expect(await restarted.listMockResults()).toHaveLength(1);
  });

  it("接线守卫：启动路径不再直接清已交卷快照，而是先走补存", () => {
    const src = readFileSync(resolve(import.meta.dirname, "../src/ui/mock/MockTab.svelte"), "utf8");
    expect(src).not.toContain("if (snap?.finishedAt) await app.clearMockRun();");
    const start = src.indexOf("if (snap?.finishedAt) {");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, start + 260);
    expect(block).toContain("recoverFinishedRun(snap)");
    expect(src).toContain("recoverSubmittedRun(snap, record)");
    // 补存成功前不得清理快照：recoverFinishedRun 内没有直接 clearMockRun
    const fnStart = src.indexOf("async function recoverFinishedRun");
    const fnEnd = src.indexOf("async function loadMockData", fnStart);
    expect(fnStart).toBeGreaterThan(-1);
    expect(src.slice(fnStart, fnEnd)).not.toContain("clearMockRun");
  });
});
