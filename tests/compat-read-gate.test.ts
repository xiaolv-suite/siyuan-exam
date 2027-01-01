/**
 * 四原语第二批 · exam 兼容读门禁（kit #99 lv-boundary-schema）
 *
 * 真快照 fixtures（tests/fixtures/compat-read/）：
 * - exam-attempts-log-v1.json：由 git tag v0.5.1（commit df2346bb2）的旧 AttemptLog
 *   真实 append + flush 产出（裸事件数组，schema v1）；
 * - exam-attempts-log-v2.json：由当前 origin/main 的 AttemptLog 真实 append + flush 产出
 *   （{ v: 2, events } 信封，DATA_SCHEMA_VERSION = 2）。
 * 历史事实：attempts/log 仅存在 v1（≤0.6.0-dev 第五批裸数组）与 v2（当前信封）；
 * v2 由 commit 5b46d9dd7 引入，无 v0/v3 历史格式。
 */
import { describe, it, expect, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  parseAttemptLogCompat,
  attemptLogEnvelopeSchema,
} from "@/core/compat-read-gate";
import { AttemptLog, MemoryStorage } from "@/core/attemptLog";
import { loadAndMergeAttemptShards } from "@/core/attempt-shards";
import { ExamApp } from "@/app";
import type { LvBoundaryQuarantineInput } from "@/libs/core/lv-boundary-schema";

const FIXTURES = path.resolve(__dirname, "fixtures/compat-read");
const readFixture = (name: string) => fs.readFileSync(path.join(FIXTURES, name), "utf8");
const LOG_V1_TEXT = readFixture("exam-attempts-log-v1.json");
const LOG_V2_TEXT = readFixture("exam-attempts-log-v2.json");
const LOG_V1 = JSON.parse(LOG_V1_TEXT) as unknown[];
const LOG_V2 = JSON.parse(LOG_V2_TEXT) as { v: number; events: Array<Record<string, unknown>> };

describe("exam 兼容读门禁：attempts/log N-1/N-2 真快照", () => {
  it("历史 v1 裸数组真快照经 compatVersions=[1] 串行迁移为 v2 信封且事件不丢", () => {
    const res = parseAttemptLogCompat(LOG_V1_TEXT);
    expect(res.ok).toBe(true);
    expect(res.code).toBe("ok");
    expect(res.quarantined).toBe(false);
    expect(res.value?.v).toBe(2);
    expect(res.value?.events).toHaveLength(2);
    expect((res.value?.events[0] as Record<string, unknown>).eid).toBe(LOG_V1[0] && (LOG_V1[0] as Record<string, unknown>).eid);
    expect((res.value?.events[1] as Record<string, unknown>).qid).toBe("q-fixture-2");
    expect((res.value?.events[1] as Record<string, unknown>).verdict).toBe("wrong");
    // 已解析值路径（storage 适配器通常给解析后的值）结果一致
    const resValue = parseAttemptLogCompat(LOG_V1);
    expect(resValue.ok).toBe(true);
    expect(resValue.value?.events).toHaveLength(2);
  });

  it("当前 v2 信封真快照直接通过校验", () => {
    const res = parseAttemptLogCompat(LOG_V2_TEXT);
    expect(res.ok).toBe(true);
    expect(res.code).toBe("ok");
    expect(res.value?.v).toBe(2);
    expect(res.value?.events).toHaveLength(2);
    expect(res.value?.events.map((e) => e.qid)).toEqual(["q-fixture-1", "q-fixture-3"]);
  });

  it("未知版本 v0、未来版本 v3/v99、缺失/非整数 v 一律 fail-closed 并隔离原文", () => {
    for (const bad of [
      { ...LOG_V2, v: 0 },
      { ...LOG_V2, v: 3 },
      { ...LOG_V2, v: 99 },
      { ...LOG_V2, v: "2" },
      { ...LOG_V2, v: 1.5 },
      { events: LOG_V2.events },
    ]) {
      const raw = JSON.stringify(bad);
      const quarantined: LvBoundaryQuarantineInput[] = [];
      const res = parseAttemptLogCompat(raw, {
        quarantine: (input) => {
          quarantined.push(input);
          return "quarantine/attempts-log.json";
        },
      });
      expect(res.ok).toBe(false);
      expect(res.code).toBe("schema-version-mismatch");
      expect(res.value).toBeNull();
      expect(res.quarantined).toBe(true);
      expect(res.quarantinePath).toBe("quarantine/attempts-log.json");
      expect(quarantined).toHaveLength(1);
      expect(quarantined[0].raw).toBe(raw);
      expect(quarantined[0].code).toBe("schema-version-mismatch");
      expect(quarantined[0].boundary).toBe("storage-load");
    }
  });

  it("非法 JSON / 畸形信封 / v1 迁移失败 fail-closed 并隔离原始输入", () => {
    const q1: LvBoundaryQuarantineInput[] = [];
    const brokenRaw = "[{\"eid\":\"x\"";
    const r1 = parseAttemptLogCompat(brokenRaw, { quarantine: (i) => { q1.push(i); } });
    expect(r1.ok).toBe(false);
    expect(r1.code).toBe("invalid-json");
    expect(r1.quarantined).toBe(true);
    expect(q1[0].raw).toBe(brokenRaw);

    const q2: LvBoundaryQuarantineInput[] = [];
    const malformed = JSON.stringify({ v: 2, events: "not-an-array" });
    const r2 = parseAttemptLogCompat(malformed, { quarantine: (i) => { q2.push(i); } });
    expect(r2.ok).toBe(false);
    expect(r2.code).toBe("schema-mismatch");
    expect(r2.quarantined).toBe(true);
    expect(q2[0].raw).toBe(malformed);

    const q3: LvBoundaryQuarantineInput[] = [];
    const badV1 = JSON.stringify({ v: 1, events: { not: "array" } });
    const r3 = parseAttemptLogCompat(badV1, { quarantine: (i) => { q3.push(i); } });
    expect(r3.ok).toBe(false);
    expect(r3.code).toBe("schema-migration-failed");
    expect(r3.quarantined).toBe(true);
    expect(q3[0].raw).toBe(badV1);
  });

  it("schema 拒绝信封中的未声明字段（严格边界）", () => {
    const withExtra = JSON.stringify({ ...LOG_V2, unexpectedFutureField: true });
    const res = parseAttemptLogCompat(withExtra);
    expect(res.ok).toBe(false);
    expect(res.code).toBe("schema-mismatch");
    expect(res.issues.some((i) => i.message.includes("不允许的未声明字段"))).toBe(true);
    expect((attemptLogEnvelopeSchema as { type: string }).type).toBe("object");
  });
});

describe("exam 生产加载器接入", () => {
  it("AttemptLog.load 可读历史 v1 裸数组快照并迁移；新写入落盘为 v2 信封", async () => {
    const storage = new MemoryStorage();
    storage.map.set("attempts/log", LOG_V1);
    let now = Date.parse("2026-12-01T00:00:00Z");
    const log = new AttemptLog(storage, "attempts/log", () => now, 10, 60_000);
    const loaded = await log.load("dev-fixture-01");
    expect(loaded).toEqual({ loaded: 2, badLines: 0 });
    expect(log.all().map((e) => e.eid)).toEqual(LOG_V1.map((e) => (e as Record<string, unknown>).eid));
    expect(log.versionTooNew).toBe(false);

    now += 1000;
    log.append({
      qid: "q-fixture-new",
      kind: "practice",
      mode: "practice",
      verdict: "correct",
      myAnswer: "D",
      sessionId: "sess-fixture-2",
    });
    await log.flush();
    const persisted = storage.map.get("attempts/log") as { v: number; events: unknown[] };
    expect(persisted.v).toBe(2);
    expect(persisted.events).toHaveLength(3);
  });

  it("AttemptLog.load 可读当前 v2 信封快照", async () => {
    const storage = new MemoryStorage();
    storage.map.set("attempts/log", LOG_V2);
    const log = new AttemptLog(storage, "attempts/log", () => Date.now(), 10, 60_000);
    const loaded = await log.load("dev-fixture-01");
    expect(loaded).toEqual({ loaded: 2, badLines: 0 });
    expect(log.all().map((e) => e.qid)).toEqual(["q-fixture-1", "q-fixture-3"]);
  });

  it("AttemptLog.load 保留更高版本载荷非降级告警语义（versionTooNew=true，事件不丢）", async () => {
    const storage = new MemoryStorage();
    storage.map.set("attempts/log", { v: 3, events: LOG_V2.events });
    const log = new AttemptLog(storage, "attempts/log", () => Date.now(), 10, 60_000);
    const loaded = await log.load("dev-fixture-01");
    expect(loaded).toEqual({ loaded: 2, badLines: 0 });
    expect(log.versionTooNew).toBe(true);
  });

  it("AttemptLog.load 对未知 v0 载荷 fail-closed（不装载事件，计入 badLines）", async () => {
    const storage = new MemoryStorage();
    storage.map.set("attempts/log", { v: 0, events: LOG_V2.events });
    const log = new AttemptLog(storage, "attempts/log", () => Date.now(), 10, 60_000);
    const loaded = await log.load("dev-fixture-01");
    expect(loaded).toEqual({ loaded: 0, badLines: 1 });
    expect(log.all()).toHaveLength(0);
    expect(log.versionTooNew).toBe(false);
  });

  it("分片合并加载器同样经门禁读取旧 v1 legacy 数据", async () => {
    const storage = new MemoryStorage();
    const merged = await loadAndMergeAttemptShards({
      storage,
      deviceId: "dev-fixture-01",
      legacyRaw: LOG_V1,
      now: Date.parse("2026-12-01T00:00:00Z"),
    });
    expect(merged.badLines).toBe(0);
    expect(merged.versionTooNew).toBe(false);
    expect(merged.events).toHaveLength(2);
    expect(merged.events.map((e) => e.eid)).toEqual(LOG_V1.map((e) => (e as Record<string, unknown>).eid));
    expect(merged.report.originalCount).toBe(2);
  });
});

describe("exam restoreData 导入边界（import-file 兼容读门禁）", () => {
  function makeApp(storage = new MemoryStorage()) {
    const app = new ExamApp({
      client: { sql: async () => [], getRiffDecks: async () => [] } as never,
      storage,
    });
    return { app, storage };
  }
  const snapshotStorage = (storage: MemoryStorage) =>
    Object.fromEntries([...storage.map.entries()].sort(([a], [b]) => a.localeCompare(b)));

  it("接受历史 v1 裸数组 attempts 并完整恢复事件", async () => {
    const { app, storage } = makeApp();
    expect(await app.restoreData({ attempts: LOG_V1 })).toBe(true);
    expect(app.attempts.all().map((e) => e.qid)).toEqual(["q-fixture-1", "q-fixture-2"]);
    const persisted = storage.map.get("attempts/log") as { v?: number; events?: unknown[] } | undefined;
    expect(persisted?.v).toBe(2);
    if (Array.isArray(persisted?.events)) {
      expect(persisted.events).toHaveLength(2);
    } else {
      // 分片落盘：manifest 为 v2，事件写入分片文件
      expect((persisted as { sharded?: boolean }).sharded).toBe(true);
      const persistedText = JSON.stringify([...storage.map.values()]);
      for (const e of LOG_V1) {
        expect(persistedText).toContain((e as Record<string, unknown>).eid as string);
      }
    }
  });

  it("接受当前 v2 信封 attempts 并完整恢复事件", async () => {
    const { app } = makeApp();
    expect(await app.restoreData({ attempts: LOG_V2 })).toBe(true);
    expect(app.attempts.all().map((e) => e.qid)).toEqual(["q-fixture-1", "q-fixture-3"]);
  });

  it("未来 v3 / 未知 v0 attempts 载荷 fail-closed 拒绝整包，磁盘与内存零改写", async () => {
    const storage = new MemoryStorage();
    const { app } = makeApp(storage);
    expect(await app.restoreData({ attempts: LOG_V2 })).toBe(true);
    const beforeDisk = snapshotStorage(storage);
    const beforeEvents = JSON.stringify(app.attempts.all());
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const bad of [{ ...LOG_V2, v: 3 }, { ...LOG_V2, v: 0 }, "not-an-attempts-payload"]) {
        expect(await app.restoreData({ attempts: bad })).toBe(false);
        expect(snapshotStorage(storage)).toEqual(beforeDisk);
        expect(JSON.stringify(app.attempts.all())).toBe(beforeEvents);
      }
    } finally {
      log.mockRestore();
    }
  });
});
