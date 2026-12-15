import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ExamApp } from "../src/app";
import { KNOWN_STORAGE_KEYS } from "../src/constants";
import type { StorageAdapter } from "../src/core/attemptLog";
import { AUXILIARY_TRANSFER_KEYS } from "../src/domain/auxiliaryTransfer";

class PurgeTestStorage implements StorageAdapter {
  readonly map = new Map<string, unknown>();
  readonly failRemove = new Set<string>();
  readonly silentFailRemove = new Set<string>();

  async load(key: string): Promise<unknown> {
    if (!this.map.has(key)) return undefined;
    return JSON.parse(JSON.stringify(this.map.get(key)));
  }

  async save(key: string, value: unknown): Promise<void> {
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }

  async listKeys(prefix = ""): Promise<string[]> {
    return [...this.map.keys()].filter((k) => (!prefix ? true : k.startsWith(prefix))).sort();
  }

  async remove(key: string): Promise<void> {
    if (this.failRemove.has(key)) throw new Error(`injected remove failure: ${key}`);
    if (this.silentFailRemove.has(key)) return;
    this.map.delete(key);
  }
}

const makeApp = (storage: StorageAdapter, now: () => number) =>
  new ExamApp({ client: { sql: async () => [] } as never, storage, now });

const attemptFiles = async (storage: PurgeTestStorage) =>
  (await storage.listKeys("attempts/")).filter(
    (k) => k.startsWith("attempts/shards/") || k.startsWith("attempts/bak-"),
  );

const appendInput = (qid: string, sessionId = "sess-1") => ({
  qid,
  kind: "practice" as const,
  mode: "drill",
  verdict: "wrong" as const,
  myAnswer: "B",
  sessionId,
});

describe("audit M-01 · 考试清库必须清内存/分片/备份", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("append→flush→purge clears AttemptLog memory, shard files, conflict copies and bak snapshots; reload stays empty", async () => {
    vi.useFakeTimers();
    const clock = Date.UTC(2026, 11, 16, 9, 0, 0);
    const storage = new PurgeTestStorage();
    const app = makeApp(storage, () => clock);
    await app.attempts.load("dev-test");

    app.attempts.append(appendInput("q1"));
    app.attempts.append(appendInput("q2"));
    await app.attempts.flush();

    const shardKey = "attempts/shards/dev-test-2026-12";
    expect(await storage.load(shardKey)).toBeTruthy();
    const conflictKey = `${shardKey} (sync-conflict)`;
    await storage.save(conflictKey, await storage.load(shardKey));
    const bakKey = "attempts/bak-20261216-090000";
    await storage.save(bakKey, {
      schema: "attempts-bak-v1",
      createdAt: clock,
      expiresAt: clock + 86_400_000,
      sha256: "deadbeef",
      events: [{ eid: "old", qid: "q-old", ts: clock - 1000 }],
    });

    // A pending append (timer scheduled, not flushed) must be cancelled by purge.
    app.attempts.append(appendInput("q-pending"));
    expect(app.attempts.size).toBe(3);
    expect(app.attempts.isDirty).toBe(true);

    const receipts = await app.purgeAllData();
    expect(receipts.every((r) => r.ok)).toBe(true);
    expect(receipts.map((r) => r.key)).toEqual(
      expect.arrayContaining([shardKey, conflictKey, bakKey]),
    );
    expect(app.attempts.all()).toHaveLength(0);
    expect(app.attempts.size).toBe(0);
    expect(app.attempts.isDirty).toBe(false);
    expect(await attemptFiles(storage)).toEqual([]);

    // No timer/retry may resurrect a shard after purge.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await attemptFiles(storage)).toEqual([]);

    const reloaded = makeApp(storage, () => clock);
    await reloaded.attempts.load("dev-test");
    expect(reloaded.attempts.all()).toHaveLength(0);
    expect(reloaded.attempts.size).toBe(0);
  });

  it("reports ok:false receipt when shard removal fails and keeps a retry path", async () => {
    const clock = Date.UTC(2026, 11, 16, 9, 0, 0);
    const storage = new PurgeTestStorage();
    const app = makeApp(storage, () => clock);
    await app.attempts.load("dev-test");
    app.attempts.append(appendInput("q1"));
    await app.attempts.flush();
    const shardKey = "attempts/shards/dev-test-2026-12";
    storage.failRemove.add(shardKey);

    const receipts = await app.purgeAllData();
    expect(receipts.find((r) => r.key === shardKey)).toEqual({ key: shardKey, ok: false });
    expect(receipts.filter((r) => r.key === shardKey)).toHaveLength(1);
    expect(app.attempts.size).toBe(0);
    expect(await storage.load(shardKey)).toBeTruthy();

    storage.failRemove.delete(shardKey);
    const retry = await app.purgeAllData();
    expect(retry.every((r) => r.ok)).toBe(true);
    expect(await attemptFiles(storage)).toEqual([]);
  });

  it("reports ok:false when remove silently swallows the failure (key still readable)", async () => {
    const clock = Date.UTC(2026, 11, 16, 9, 0, 0);
    const storage = new PurgeTestStorage();
    const app = makeApp(storage, () => clock);
    await app.attempts.load("dev-test");
    app.attempts.append(appendInput("q1"));
    await app.attempts.flush();
    const shardKey = "attempts/shards/dev-test-2026-12";
    storage.silentFailRemove.add(shardKey);

    const receipts = await app.purgeAllData();
    expect(receipts.find((r) => r.key === shardKey)).toEqual({ key: shardKey, ok: false });
  });
});

describe("audit M-01 · 5 个用户数据键进入权威清单/备份/清库/恢复", () => {
  const userKeys = [
    "rubric/assessments",
    "draft/manual",
    "recite/active",
    "plan/trace",
    "checkin/bridge/pending",
  ] as const;

  const seed: Record<(typeof userKeys)[number], Record<string, unknown>> = {
    "rubric/assessments": {
      q1: { qid: "q1", finalScore: 8, fullScore: 10, criteria: [{ id: "c1", rating: "full" }] },
    },
    "draft/manual": { v: 1, type: "short", stem: "草稿题干", answer: "草稿答案", at: 1 },
    "recite/active": {
      v: 1,
      bankId: "b1",
      qids: ["q1", "q2"],
      cursor: 1,
      revealed: false,
      done: false,
      hint: 0,
      ratings: [3],
      sessionId: "s-recite-1",
      updatedAt: 1,
    },
    "plan/trace": {
      date: "2026-12-15",
      planned: 10,
      done: 3,
      absentStreak: 0,
      hasYesterdayPlan: true,
      yesterdayPlanned: 12,
    },
    "checkin/bridge/pending": {
      itemId: "item-1",
      value: 12,
      unit: "题",
      source: "api",
      externalRef: "exam:item-1:2026-12-16",
      occurredAt: "2026-12-16T01:00:00.000Z",
    },
  };

  it("all 5 keys are registered as known storage keys and transferable auxiliary keys", () => {
    for (const key of userKeys) {
      expect(KNOWN_STORAGE_KEYS).toContain(key);
      expect(AUXILIARY_TRANSFER_KEYS).toContain(key);
    }
    const literalKeys = [
      "wrongbook/overlays",
      "mock/blueprint",
      "plan/trace",
      "browse/smartViews",
      "import/mappings",
      "estimate/history",
      "import/checkpoint",
      "batchedit/last",
      "draft/manual",
      "external/quiz-draft-pool",
    ];
    for (const key of literalKeys) expect(KNOWN_STORAGE_KEYS).toContain(key);
  });

  it("dumpData exports the 5 keys, purgeAllData clears them, restoreData round-trips them", async () => {
    const storage = new PurgeTestStorage();
    const app = makeApp(storage, () => Date.UTC(2026, 11, 16, 9, 0, 0));
    for (const key of userKeys) await storage.save(key, seed[key]);

    const usage = await app.storageUsage();
    for (const key of userKeys) {
      expect(usage.find((r) => r.key === key)?.present).toBe(true);
    }

    const dumped = await app.dumpData();
    const auxiliary = dumped.auxiliary as Record<string, unknown>;
    for (const key of userKeys) expect(auxiliary[key]).toEqual(seed[key]);

    const receipts = await app.purgeAllData();
    expect(receipts.every((r) => r.ok)).toBe(true);
    for (const key of userKeys) {
      const left = await storage.load(key);
      expect(left === null || left === undefined).toBe(true);
    }

    const restoredStorage = new PurgeTestStorage();
    const restored = makeApp(restoredStorage, () => Date.UTC(2026, 11, 16, 9, 0, 0));
    expect(await restored.restoreData(dumped)).toBe(true);
    for (const key of userKeys) expect(await restoredStorage.load(key)).toEqual(seed[key]);
  });

  it('every literal saveAux("key") in src is covered by KNOWN_STORAGE_KEYS', () => {
    const root = path.resolve(import.meta.dirname, "..", "src");
    const keys = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|svelte)$/.test(entry.name)) {
          const src = fs.readFileSync(full, "utf8");
          for (const m of src.matchAll(/saveAux(?:<[^>]*>)?\(\s*["'`]([^"'`]+)["'`]/g)) {
            keys.add(m[1]);
          }
        }
      }
    };
    walk(root);
    expect([...keys].sort()).toEqual(
      expect.arrayContaining(["draft/manual", "plan/trace", "import/checkpoint", "batchedit/last"]),
    );
    for (const key of keys) expect(KNOWN_STORAGE_KEYS).toContain(key);
  });
});
