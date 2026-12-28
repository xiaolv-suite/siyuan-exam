import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ATTEMPT_SHARD_PREFIX,
  compactOwnAttemptShards,
  loadAndMergeAttemptShards,
  type AttemptShardOpRecord,
  type AttemptShardReadError,
  type AttemptShardStorage,
} from "../src/core/attempt-shards";
import { AttemptLog } from "../src/core/attemptLog";
import { StorageGateway } from "../src/storage/storageGateway";

const ROOT = path.resolve(import.meta.dirname, "..");

class MemoryShardStorage implements AttemptShardStorage {
  readonly map = new Map<string, unknown>();
  async load(key: string): Promise<unknown> {
    if (!this.map.has(key)) return undefined;
    return JSON.parse(JSON.stringify(this.map.get(key)));
  }
  async save(key: string, value: unknown): Promise<void> {
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }
  async listKeys(prefix = ""): Promise<string[]> {
    return [...this.map.keys()].filter((key) => key.startsWith(prefix)).sort();
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}

const op = (eventId: string, seq: number, recordedAt = "2026-12-02T09:00:00.000Z"): AttemptShardOpRecord => ({
  v: 1,
  eventId,
  deviceId: "dev-a",
  seq,
  op: "append",
  recordedAt,
  event: {
    v: 2,
    eid: eventId,
    ts: Date.parse(recordedAt),
    qid: "q1",
    kind: "practice",
    mode: "drill",
    verdict: "correct",
    myAnswer: "A",
    sessionId: "s1",
    examId: null,
    queue: "normal",
    device: "dev-a",
    seq,
  },
});

const shard = (records: AttemptShardOpRecord[], deviceId = "dev-a", month = "2026-12") => ({
  v: 1,
  deviceId,
  month,
  records,
});

function expectReadError(errors: AttemptShardReadError[], key: string, phase: AttemptShardReadError["phase"]) {
  const hit = errors.find((error) => error.key === key && error.phase === phase);
  expect(hit, `expected ${key} [${phase}] in ${JSON.stringify(errors)}`).toBeTruthy();
  expect(hit!.message.length).toBeGreaterThan(0);
}

describe("OBS-03 attempt shards read/reconcile observability", () => {
  it("损坏分片（非结构化分片内容）fail-closed 不删除，记录 failedShards/readErrors 并汇总 summaryText", async () => {
    const base = new MemoryShardStorage();
    const badKey = "attempts/shards/dev-a-2026-12";
    const goodKey = "attempts/shards/dev-b-2026-12";
    await base.save(badKey, "corrupt payload");
    await base.save(goodKey, shard([op("ev-good", 1)], "dev-b"));

    const result = await loadAndMergeAttemptShards({ storage: base, deviceId: "dev-a", now: 1_700_000_000_000 });
    expect(result.events.map((e) => e.eid)).toEqual(["ev-good"]);
    expect(result.report.failedShards).toBe(1);
    expect(result.report.readErrors).toHaveLength(1);
    expectReadError(result.report.readErrors, badKey, "load");
    expect(result.report.summaryText).toContain("1");
    expect(result.report.summaryText).toContain("load");
    expect(await base.load(badKey)).toBe("corrupt payload");
    expect(result.report.reconciled).toBe(true);
  });

  it("分片 load 抛错不吞：失败分片计入 failedShards/readErrors，其他分片照常合并", async () => {
    const base = new MemoryShardStorage();
    const failingKey = "attempts/shards/dev-a-2026-12";
    const goodKey = "attempts/shards/dev-b-2026-12";
    await base.save(failingKey, shard([op("ev-fail", 1)]));
    await base.save(goodKey, shard([op("ev-good", 1)], "dev-b"));
    const storage: AttemptShardStorage = {
      load: async (key) => {
        if (key === failingKey) throw new Error("shard load boom");
        return base.load(key);
      },
      save: (key, value) => base.save(key, value),
      listKeys: (prefix) => base.listKeys(prefix),
      remove: (key) => base.remove(key),
    };

    const result = await loadAndMergeAttemptShards({ storage, deviceId: "dev-a" });
    expect(result.events.map((e) => e.eid)).toEqual(["ev-good"]);
    expect(result.report.failedShards).toBe(1);
    expectReadError(result.report.readErrors, failingKey, "load");
    expect(result.report.readErrors.find((e) => e.key === failingKey)?.message).toContain("shard load boom");
    expect(result.report.summaryText).toContain("1");
    expect(await base.load(failingKey)).toBeTruthy();
    expect(result.report.reconciled).toBe(true);
  });

  it("listKeys 失败不静默：记录 list 阶段错误且不阻止其他读取", async () => {
    const base = new MemoryShardStorage();
    await base.save("attempts/log", {
      v: 2,
      events: [
        {
          v: 2, eid: "ev-legacy", ts: Date.parse("2026-12-01T08:00:00.000Z"), qid: "q1", kind: "practice",
          mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "s1", examId: null, queue: "normal", device: "dev-old", seq: 1,
        },
      ],
    });
    const storage: AttemptShardStorage = {
      load: (key) => base.load(key),
      save: (key, value) => base.save(key, value),
      listKeys: async () => { throw new Error("list boom"); },
    };
    const result = await loadAndMergeAttemptShards({ storage, deviceId: "dev-a", migrateLegacy: false });
    expect(result.report.failedShards).toBe(1);
    expectReadError(result.report.readErrors, "attempts/", "list");
    expect(result.events.map((e) => e.eid)).toEqual(["ev-legacy"]);
    expect(result.report.reconciled).toBe(true);
  });

  it("冲突副本读失败/损坏 fail-closed 保留，记录 conflict 错误且不删副本", async () => {
    const base = new MemoryShardStorage();
    const okKey = "attempts/shards/dev-b-2026-12 (sync-conflict-ok)";
    const failKey = "attempts/shards/dev-b-2026-12 (sync-conflict-load-fail)";
    const corruptKey = "attempts/shards/dev-b-2026-12 (sync-conflict-corrupt)";
    await base.save(okKey, shard([{ ...op("ev-ok-conflict", 1), deviceId: "dev-b" }], "dev-b"));
    await base.save(failKey, shard([{ ...op("ev-fail-conflict", 2), deviceId: "dev-b" }], "dev-b"));
    await base.save(corruptKey, "corrupt");
    const storage: AttemptShardStorage = {
      load: async (key) => {
        if (key === failKey) throw new Error("conflict load boom");
        return base.load(key);
      },
      save: (key, value) => base.save(key, value),
      listKeys: (prefix) => base.listKeys(prefix),
      remove: (key) => base.remove(key),
    };

    const result = await loadAndMergeAttemptShards({ storage, deviceId: "dev-a", now: 1_700_000_000_000 });
    expect(result.report.conflictCount).toBe(1);
    expect(result.report.failedShards).toBe(2);
    expectReadError(result.report.readErrors, failKey, "conflict");
    expectReadError(result.report.readErrors, corruptKey, "conflict");
    expect(result.report.readErrors.find((e) => e.key === failKey)?.message).toContain("conflict load boom");
    expect(await base.load(okKey)).toBeUndefined();
    expect(await base.load(failKey)).toBeTruthy();
    expect(await base.load(corruptKey)).toBe("corrupt");
    expect(result.events.some((e) => e.eid === "ev-ok-conflict")).toBe(true);
    expect(result.report.reconciled).toBe(true);
  });

  it("回读核验失败不删冲突副本，记录 readback 错误", async () => {
    const base = new MemoryShardStorage();
    const conflictKey = "attempts/shards/dev-a-2026-12 (sync-conflict)";
    const targetKey = "attempts/shards/dev-a-2026-12";
    await base.save(conflictKey, shard([op("ev-conflict", 1)]));
    let savedTarget = false;
    const storage: AttemptShardStorage = {
      load: async (key) => {
        if (key === targetKey && savedTarget) throw new Error("readback boom");
        return base.load(key);
      },
      save: async (key, value) => {
        if (key === targetKey) savedTarget = true;
        return base.save(key, value);
      },
      listKeys: (prefix) => base.listKeys(prefix),
      remove: async (key) => { throw new Error(`remove should not run: ${key}`); },
    };

    const result = await loadAndMergeAttemptShards({ storage, deviceId: "dev-a", now: 1_700_000_000_000 });
    expect(result.report.failedShards).toBe(1);
    expectReadError(result.report.readErrors, targetKey, "readback");
    expect(result.report.readErrors.find((e) => e.key === targetKey)?.message).toContain("readback boom");
    expect(await base.load(conflictKey)).toBeTruthy();
    expect(result.events.map((e) => e.eid)).toEqual(["ev-conflict"]);
  });

  it("remove 失败不吞且保留冲突副本，记录 remove 错误", async () => {
    const base = new MemoryShardStorage();
    const conflictKey = "attempts/shards/dev-a-2026-12 (sync-conflict)";
    await base.save(conflictKey, shard([op("ev-conflict-remove", 1)]));
    const storage: AttemptShardStorage = {
      load: (key) => base.load(key),
      save: (key, value) => base.save(key, value),
      listKeys: (prefix) => base.listKeys(prefix),
      remove: async () => { throw new Error("remove denied"); },
    };

    const result = await loadAndMergeAttemptShards({ storage, deviceId: "dev-a", now: 1_700_000_000_000 });
    expect(result.report.conflictCount).toBe(1);
    expect(result.report.failedShards).toBe(1);
    expectReadError(result.report.readErrors, conflictKey, "remove");
    expect(result.report.readErrors[0].message).toContain("remove denied");
    expect(await base.load(conflictKey)).toBeTruthy();
    expect(result.report.summaryText).toContain("remove");
  });

  it("compactOwnAttemptShards 返回 failedShards/readErrors：覆盖 list/load 失败且正常分片照常压缩", async () => {
    const base = new MemoryShardStorage();
    const compactKey = "attempts/shards/dev-a-2026-11";
    const badKey = "attempts/shards/dev-a-2026-12";
    const corruptKey = "attempts/shards/dev-a-2026-09";
    const validKey = "attempts/shards/dev-a-2026-10";
    const append = op("ev-append", 1, "2026-11-01T09:00:00.000Z");
    const pop: AttemptShardOpRecord = {
      v: 1, eventId: "ev-pop", deviceId: "dev-a", seq: 2, op: "pop", recordedAt: "2026-11-02T09:00:00.000Z", targetEventId: "ev-append",
    };
    await base.save(compactKey, shard([append, pop]));
    await base.save(badKey, "unused");
    await base.save(corruptKey, "corrupt compact payload");
    await base.save(validKey, shard([op("ev-other", 1, "2026-10-01T09:00:00.000Z")]));
    const storage: AttemptShardStorage = {
      load: async (key) => {
        if (key === badKey) throw new Error("compact load boom");
        return base.load(key);
      },
      save: (key, value) => base.save(key, value),
      listKeys: (prefix) => base.listKeys(prefix),
    };

    const result = await compactOwnAttemptShards(storage, "dev-a");
    expect(result.compactedKeys).toEqual([compactKey]);
    expect(result.removedRecords).toBe(2);
    expect(result.failedShards).toBe(2);
    expect(result.readErrors).toHaveLength(2);
    expectReadError(result.readErrors, badKey, "load");
    expectReadError(result.readErrors, corruptKey, "load");
    expect(result.readErrors.find((e) => e.key === badKey)?.message).toContain("compact load boom");
    expect((await base.load(compactKey) as { records: unknown[] }).records).toEqual([]);
    expect(await base.load(corruptKey)).toBe("corrupt compact payload");

    base.map.delete(badKey);
    base.map.delete(corruptKey);
    const compact2 = await compactOwnAttemptShards(base, "dev-a");
    expect(compact2.failedShards).toBe(0);
    expect(compact2.readErrors).toEqual([]);

    const listFailStorage: AttemptShardStorage = {
      load: (key) => base.load(key),
      save: (key, value) => base.save(key, value),
      listKeys: async () => { throw new Error("compact list boom"); },
    };
    const listFail = await compactOwnAttemptShards(listFailStorage, "dev-a");
    expect(listFail.compactedKeys).toEqual([]);
    expect(listFail.removedRecords).toBe(0);
    expect(listFail.failedShards).toBe(1);
    expectReadError(listFail.readErrors, ATTEMPT_SHARD_PREFIX, "list");
    expect(listFail.readErrors[0].message).toContain("compact list boom");
  });

  it("AttemptLog 暴露只读 shardReadStatus：失败不触发全局只读保护，成功且无失败后清除并回写 manifest", async () => {
    const base = new MemoryShardStorage();
    const failingKey = "attempts/shards/dev-a-2026-12";
    await base.save(failingKey, shard([op("ev-fail", 1)]));
    let failLoad = true;
    const storage: AttemptShardStorage = {
      load: async (key) => {
        if (failLoad && key === failingKey) throw new Error("shard io broken");
        return base.load(key);
      },
      save: (key, value) => base.save(key, value),
      listKeys: (prefix) => base.listKeys(prefix),
      remove: (key) => base.remove(key),
    };
    const gateway = new StorageGateway(storage);
    const log = new AttemptLog(gateway.createAdapter(), "attempts/log", () => 1_700_000_000_000, 10, 60_000, undefined, undefined, { enableSharding: true });

    await log.load("dev-a");
    expect(log.lastMigrationReport?.failedShards).toBe(1);
    expect(log.lastMigrationReport?.readErrors.length).toBe(1);
    expect(log.shardReadStatus.failedShards).toBe(1);
    expectReadError(log.shardReadStatus.readErrors, failingKey, "load");
    expect(gateway.storageReadonly).toBe(false);
    expect(gateway.storageReadErrors.has("attempts/log")).toBe(false);
    const manifestAfterFailure = (await base.load("attempts/log")) as { lastMigrationReport?: { failedShards: number; readErrors: AttemptShardReadError[] } };
    expect(manifestAfterFailure.lastMigrationReport?.failedShards).toBe(1);
    expect(manifestAfterFailure.lastMigrationReport?.readErrors.length).toBe(1);

    failLoad = false;
    await log.load("dev-a");
    expect(log.lastMigrationReport?.failedShards).toBe(0);
    expect(log.lastMigrationReport?.readErrors).toEqual([]);
    expect(log.shardReadStatus).toEqual({ failedShards: 0, readErrors: [] });
    const manifestAfterClean = (await base.load("attempts/log")) as { lastMigrationReport?: { failedShards: number; readErrors: unknown[] } };
    expect(manifestAfterClean.lastMigrationReport?.failedShards).toBe(0);
    expect(manifestAfterClean.lastMigrationReport?.readErrors).toEqual([]);

    // compact 失败也会更新只读状态；随后成功清除
    await base.save(failingKey, shard([op("ev-again", 1)]));
    failLoad = true;
    const compactFailed = await log.compactOwnShards();
    expect(compactFailed.failedShards).toBe(1);
    expect(log.shardReadStatus.failedShards).toBe(1);
    failLoad = false;
    const compactOk = await log.compactOwnShards();
    expect(compactOk.failedShards).toBe(0);
    expect(log.shardReadStatus).toEqual({ failedShards: 0, readErrors: [] });
  });

  it("契约：新错误不调用 noteStorageReadError，练习页非阻断提示与 i18n 三处键齐备", () => {
    const shardSrc = fs.readFileSync(path.join(ROOT, "src/core/attempt-shards.ts"), "utf8");
    expect(shardSrc).not.toContain("noteStorageReadError");
    const tabSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    expect(tabSrc).toContain("shardReadStatus");
    expect(tabSrc).toContain('data-testid="attempt-shard-issues"');
    expect(tabSrc).toContain('role="status"');
    expect(tabSrc).toContain("e2.practice.shardIssuesSummary");
    expect(tabSrc).toContain("e2.practice.shardIssuesHint");
    expect(tabSrc).toContain(".lv-attempt-shard-issues");
    const zh = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/zh-CN.json"), "utf8")) as Record<string, string>;
    const zhUnderscore = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/zh_CN.json"), "utf8")) as Record<string, string>;
    const en = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/en.json"), "utf8")) as Record<string, string>;
    for (const key of ["e2.practice.shardIssuesSummary", "e2.practice.shardIssuesHint"]) {
      expect(zh[key]).toBeTruthy();
      expect(zhUnderscore[key]).toBe(zh[key]);
      expect(en[key]).toBeTruthy();
      expect(en[key]).not.toMatch(/[\u4e00-\u9fff]/);
    }
    expect(zh["e2.practice.shardIssuesSummary"]).toContain("{n}");
    expect(en["e2.practice.shardIssuesSummary"]).toContain("{n}");
  });
});
