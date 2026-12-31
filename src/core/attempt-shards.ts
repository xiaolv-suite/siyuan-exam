import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
// ============================================================
// 作答流水按设备写月分片存储与无损迁移引擎 (Wave 1B)
// - 分片键：(deviceId, YYYY-MM)，YYYY-MM 严格取写入月 recordedAt
// - 设备隔离：每设备只写、只压缩自身分片，物理消除多端 LWW 静默覆写
// - 冲突自愈：自动扫描并幂等重放 sync-conflict / 冲突副本，消费后清理
// - 迁移铁律：30 天 .bak（含 SHA-256）+ 双读合并 + 结构化对账单摘要
// ============================================================
import type { AttemptEvent } from "./types";
import { sha256Hex, utf8Encode } from "./sha256";
export { sha256Hex } from "./sha256";
import { DATA_SCHEMA_VERSION, migrateAttemptLog } from "./migrations";

export const ATTEMPT_SHARD_PREFIX = "attempts/shards/";
export const ATTEMPT_BAK_PREFIX = "attempts/bak-";
export const ATTEMPT_BAK_RETENTION_DAYS = 30;
export const ATTEMPT_BAK_RETENTION_MS = ATTEMPT_BAK_RETENTION_DAYS * 86_400_000;

export interface AttemptShardStorage {
  load(key: string): Promise<unknown>;
  save(key: string, value: unknown): Promise<void>;
  listKeys?(prefix?: string): Promise<string[]>;
  remove?(key: string): Promise<void>;
}

export interface AttemptShardOpRecord {
  v: 1;
  eventId: string;
  deviceId: string;
  seq: number;
  op: "append" | "pop" | "update" | "remap" | "prune";
  recordedAt: string;
  event?: AttemptEvent;
  targetEventId?: string;
  sessionId?: string;
  qid?: string;
  patch?: { verdict: AttemptEvent["verdict"]; selfRating?: number };
  fromQid?: string;
  toQid?: string;
  qids?: string[];
}

export interface AttemptShardFile {
  v: 1;
  deviceId: string;
  month: string;
  records: AttemptShardOpRecord[];
}

export interface AttemptBackupSnapshot {
  schema: "attempts-bak-v1";
  createdAt: number;
  expiresAt: number;
  sha256: string;
  events: AttemptEvent[];
}

/** 单次分片读取/对账异常阶段 */
export type AttemptShardReadPhase = "list" | "load" | "conflict" | "readback" | "remove";

export interface AttemptShardReadError {
  key: string;
  phase: AttemptShardReadPhase;
  message: string;
}

export interface CompactAttemptShardsResult {
  compactedKeys: string[];
  removedRecords: number;
  failedShards: number;
  readErrors: AttemptShardReadError[];
}

export interface AttemptMigrationReport {
  originalCount: number;
  migratedCount: number;
  shardTotalCount: number;
  conflictCount: number;
  rollbackAnchor: {
    bakKey: string;
    sha256: string;
    createdAt: number;
    expiresAt: number;
  } | null;
  deviceShardsWritten: string[];
  reconciled: boolean;
  /** 读取/对账失败或需核对的分片/冲突副本键数（按 readErrors 去重） */
  failedShards: number;
  /** 静默点明细：保留损坏分片/冲突副本（fail-closed），由调用方非阻断提示 */
  readErrors: AttemptShardReadError[];
  summaryText: string;
}

export interface ShardedAttemptManifest {
  v: number;
  sharded: true;
  shardKeys: string[];
  bakAnchor?: AttemptMigrationReport["rollbackAnchor"];
  lastMigrationReport?: AttemptMigrationReport;
}

export function sanitizeAttemptDeviceId(raw: string): string {
  const input = raw == null ? "" : String(raw);
  if (input === "") return "enc__empty";
  if (/^[A-Za-z0-9_-]{1,64}$/.test(input) && !input.startsWith("enc__")) {
    return input;
  }
  const bytes = utf8Encode(input);
  if (bytes.length <= 48) {
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return `enc__h__${hex}`;
  }
  return `enc__s__${sha256Hex(input)}`;
}

export function getAttemptWriteShardMonth(recordedAt: string | number): string {
  if (typeof recordedAt === "number") {
    if (!Number.isFinite(recordedAt)) {
      throw new Error(`[ATTEMPT-SHARD-DATE] Invalid numeric recordedAt: ${recordedAt}`);
    }
    return new Date(recordedAt).toISOString().slice(0, 7);
  }
  const raw = String(recordedAt || "").trim();
  const m = raw.match(/^(\d{4}-\d{2})-/);
  if (!m) {
    throw new Error(`[ATTEMPT-SHARD-DATE] Invalid recordedAt timestamp: "${recordedAt}"`);
  }
  return m[1];
}

export function attemptShardKey(deviceId: string, month: string): string {
  return `${ATTEMPT_SHARD_PREFIX}${sanitizeAttemptDeviceId(deviceId)}-${month}`;
}

export function isAttemptConflictKey(key: string): boolean {
  return /(?:sync-conflict|conflict|冲突|\(\d+\))/i.test(String(key || ""));
}

export function isAttemptShardKey(key: string): boolean {
  return key.startsWith(ATTEMPT_SHARD_PREFIX) && !isAttemptConflictKey(key);
}

export function isOwnAttemptShardKey(key: string, deviceId: string): boolean {
  const safeDev = sanitizeAttemptDeviceId(deviceId);
  const escaped = safeDev.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^attempts/shards/${escaped}-\\d{4}-\\d{2}$`).test(key) && !isAttemptConflictKey(key);
}

export function isShardedAttemptManifest(raw: unknown): raw is ShardedAttemptManifest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Partial<ShardedAttemptManifest>;
  return obj.sharded === true && Array.isArray(obj.shardKeys);
}

function isValidAttemptEvent(e: unknown): e is AttemptEvent {
  if (!e || typeof e !== "object" || Array.isArray(e)) return false;
  const o = e as Partial<AttemptEvent>;
  return typeof o.eid === "string" && typeof o.qid === "string" && typeof o.ts === "number";
}

function shardReadError(key: string, phase: AttemptShardReadPhase, error: unknown): AttemptShardReadError {
  const message = error instanceof Error ? error.message : sanitizeLvUserError(error);
  return { key, phase, message: message || "unknown error" };
}

function countFailedShards(readErrors: AttemptShardReadError[]): number {
  return new Set(readErrors.map((error) => error.key)).size;
}

function isValidShardPayload(raw: unknown): boolean {
  if (Array.isArray(raw)) return true;
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as { records?: unknown; events?: unknown };
  return Array.isArray(obj.records) || Array.isArray(obj.events);
}

function extractShardRecords(raw: unknown, fallbackDevice: string): AttemptShardOpRecord[] {
  if (!raw) return [];
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "object") {
    const obj = raw as { records?: unknown; events?: unknown };
    if (Array.isArray(obj.records)) {
      list = obj.records;
    } else if (Array.isArray(obj.events)) {
      const out: AttemptShardOpRecord[] = [];
      for (let i = 0; i < obj.events.length; i++) {
        const ev = obj.events[i];
        if (!isValidAttemptEvent(ev)) continue;
        out.push({
          v: 1,
          eventId: ev.eid,
          deviceId: sanitizeAttemptDeviceId(ev.device || fallbackDevice),
          seq: ev.seq ?? i + 1,
          op: "append",
          recordedAt: new Date(ev.ts).toISOString(),
          event: ev,
        });
      }
      return out;
    }
  }

  const out: AttemptShardOpRecord[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Partial<AttemptShardOpRecord>;
    const dev = sanitizeAttemptDeviceId(typeof rec.deviceId === "string" ? rec.deviceId : fallbackDevice);
    const seq = typeof rec.seq === "number" && Number.isFinite(rec.seq) ? rec.seq : i + 1;
    const recordedAt = typeof rec.recordedAt === "string" && rec.recordedAt.trim()
      ? rec.recordedAt.trim()
      : new Date().toISOString();
    const op = rec.op ?? "append";
    if (op === "append") {
      const ev = rec.event && isValidAttemptEvent(rec.event) ? rec.event : (isValidAttemptEvent(item) ? item : null);
      if (!ev) continue;
      out.push({
        v: 1,
        eventId: typeof rec.eventId === "string" && rec.eventId.trim() ? rec.eventId.trim() : ev.eid,
        deviceId: dev,
        seq,
        op: "append",
        recordedAt,
        event: ev,
      });
    } else if (op === "pop" || op === "update" || op === "remap" || op === "prune") {
      if (typeof rec.eventId !== "string" || !rec.eventId.trim()) continue;
      out.push({
        v: 1,
        eventId: rec.eventId,
        deviceId: dev,
        seq,
        op,
        recordedAt,
        targetEventId: rec.targetEventId,
        sessionId: rec.sessionId,
        qid: rec.qid,
        patch: rec.patch,
        fromQid: rec.fromQid,
        toQid: rec.toQid,
        qids: rec.qids,
      });
    }
  }
  return out;
}

export async function pruneExpiredAttemptBackups(
  storage: AttemptShardStorage,
  now = Date.now(),
): Promise<string[]> {
  const removed: string[] = [];
  if (!storage.listKeys || !storage.remove) return removed;
  const keys = await storage.listKeys(ATTEMPT_BAK_PREFIX).catch(() => [] as string[]);
  for (const key of keys) {
    if (!key.startsWith(ATTEMPT_BAK_PREFIX)) continue;
    try {
      const raw = (await storage.load(key)) as Partial<AttemptBackupSnapshot> | null | undefined;
      if (raw && typeof raw.expiresAt === "number" && raw.expiresAt > 0 && raw.expiresAt < now) {
        await storage.remove(key);
        removed.push(key);
      }
    } catch {
      // 忽略单个损坏备份读失败
    }
  }
  return removed;
}

export async function createAttemptBackupSnapshot(
  storage: AttemptShardStorage,
  events: AttemptEvent[],
  now = Date.now(),
): Promise<{ bakKey: string; sha256: string; createdAt: number; expiresAt: number }> {
  const serialized = JSON.stringify(events);
  const sha256 = sha256Hex(serialized);
  const d = new Date(now);
  const stamp = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}`;
  const bakKey = `${ATTEMPT_BAK_PREFIX}${stamp}`;
  const expiresAt = now + ATTEMPT_BAK_RETENTION_MS;
  const snapshot: AttemptBackupSnapshot = {
    schema: "attempts-bak-v1",
    createdAt: now,
    expiresAt,
    sha256,
    events: events.slice(),
  };
  await storage.save(bakKey, snapshot);
  await pruneExpiredAttemptBackups(storage, now).catch(() => []);
  return { bakKey, sha256, createdAt: now, expiresAt };
}

export async function restoreAttemptBackupSnapshot(
  storage: AttemptShardStorage,
  bakKey: string,
): Promise<AttemptEvent[]> {
  const raw = (await storage.load(bakKey)) as Partial<AttemptBackupSnapshot> | null | undefined;
  if (!raw || raw.schema !== "attempts-bak-v1" || !Array.isArray(raw.events) || typeof raw.sha256 !== "string") {
    throw new Error(`[ATTEMPT-BAK-INVALID] Backup snapshot "${bakKey}" missing or invalid`);
  }
  const actual = sha256Hex(JSON.stringify(raw.events));
  if (actual !== raw.sha256) {
    throw new Error(`[ATTEMPT-BAK-CORRUPT] Backup snapshot "${bakKey}" SHA-256 mismatch`);
  }
  return raw.events;
}

export async function appendAttemptOpsToShard(
  storage: AttemptShardStorage,
  deviceId: string,
  month: string,
  newOps: AttemptShardOpRecord[],
): Promise<string> {
  const safeDev = sanitizeAttemptDeviceId(deviceId);
  const key = attemptShardKey(safeDev, month);
  const existingRaw = await storage.load(key).catch(() => null);
  const existing = extractShardRecords(existingRaw, safeDev);
  const seen = new Set(existing.map((r) => r.eventId));
  const merged = [...existing];
  for (const op of newOps) {
    if (seen.has(op.eventId)) continue;
    seen.add(op.eventId);
    merged.push(op);
  }
  const filePayload: AttemptShardFile = {
    v: 1,
    deviceId: safeDev,
    month,
    records: merged,
  };
  await storage.save(key, filePayload);
  return key;
}

export async function compactOwnAttemptShards(
  storage: AttemptShardStorage,
  deviceId: string,
): Promise<CompactAttemptShardsResult> {
  const safeDev = sanitizeAttemptDeviceId(deviceId);
  const readErrors: AttemptShardReadError[] = [];
  let keys: string[] = [];
  if (storage.listKeys) {
    try {
      keys = await storage.listKeys(ATTEMPT_SHARD_PREFIX);
    } catch (error) {
      readErrors.push(shardReadError(ATTEMPT_SHARD_PREFIX, "list", error));
    }
  }
  const ownKeys = keys.filter((k) => isOwnAttemptShardKey(k, safeDev));
  const compactedKeys: string[] = [];
  let removedRecords = 0;

  for (const key of ownKeys) {
    let raw: unknown;
    try {
      raw = await storage.load(key);
    } catch (error) {
      readErrors.push(shardReadError(key, "load", error));
      continue;
    }
    if (!isValidShardPayload(raw)) {
      readErrors.push(shardReadError(key, "load", "invalid shard payload"));
      continue;
    }
    const records = extractShardRecords(raw, safeDev);
    if (!records.length) continue;

    const byId = new Map<string, AttemptShardOpRecord>();
    for (const r of records) {
      if (!byId.has(r.eventId)) byId.set(r.eventId, r);
    }
    const deduped = [...byId.values()];
    const poppedIds = new Set<string>();
    const consumedPops = new Set<string>();
    for (const r of deduped) {
      if (r.op === "pop" && r.targetEventId && deduped.some((a) => a.op === "append" && a.eventId === r.targetEventId)) {
        poppedIds.add(r.targetEventId);
        consumedPops.add(r.eventId);
      }
    }
    const kept = deduped.filter((r) => {
      if (r.op === "append" && poppedIds.has(r.eventId)) return false;
      if (r.op === "pop" && consumedPops.has(r.eventId)) return false;
      return true;
    });
    if (kept.length !== records.length) {
      removedRecords += records.length - kept.length;
      const month = key.match(/(\d{4}-\d{2})$/)?.[1] ?? getAttemptWriteShardMonth(Date.now());
      await storage.save(key, {
        v: 1,
        deviceId: safeDev,
        month,
        records: kept,
      } satisfies AttemptShardFile);
      compactedKeys.push(key);
    }
  }
  return { compactedKeys, removedRecords, failedShards: countFailedShards(readErrors), readErrors };
}

export async function loadAndMergeAttemptShards(options: {
  storage: AttemptShardStorage;
  deviceId: string;
  legacyRaw?: unknown;
  now?: number;
  migrateLegacy?: boolean;
}): Promise<{
  events: AttemptEvent[];
  badLines: number;
  versionTooNew: boolean;
  report: AttemptMigrationReport;
  shardKeys: string[];
  maxSeqByDevice: Record<string, number>;
}> {
  const { storage, now = Date.now(), migrateLegacy = true } = options;
  const safeDev = sanitizeAttemptDeviceId(options.deviceId);
  const legacyRaw = options.legacyRaw !== undefined ? options.legacyRaw : await storage.load("attempts/log");
  const manifest = isShardedAttemptManifest(legacyRaw) ? legacyRaw : null;

  let badLines = 0;
  let versionTooNew = false;
  const readErrors: AttemptShardReadError[] = [];
  const legacyEvents: AttemptEvent[] = [];

  if (manifest) {
    if (manifest.v > DATA_SCHEMA_VERSION) versionTooNew = true;
  } else if (legacyRaw !== undefined && legacyRaw !== null) {
    const m = migrateAttemptLog(legacyRaw);
    if (m.kind === "envelope") {
      if (m.v > DATA_SCHEMA_VERSION) versionTooNew = true;
      for (const rawEv of m.events) {
        if (isValidAttemptEvent(rawEv)) legacyEvents.push(rawEv);
        else badLines++;
      }
    } else if (m.kind === "invalid") {
      badLines++;
    }
  }

  const originalCount = legacyEvents.length;
  let listedKeys: string[] = [];
  if (storage.listKeys) {
    try {
      listedKeys = await storage.listKeys("attempts/");
    } catch (error) {
      readErrors.push(shardReadError("attempts/", "list", error));
    }
  }
  const allKeys = new Set<string>([
    ...listedKeys,
    ...(manifest?.shardKeys ?? []),
  ]);
  const shardKeys = [...allKeys].filter((k) => isAttemptShardKey(k)).sort();
  const conflictKeys = [...allKeys].filter((k) => isAttemptConflictKey(k)).sort();

  const allOps: AttemptShardOpRecord[] = [];
  for (const sk of shardKeys) {
    try {
      const raw = await storage.load(sk);
      if (!isValidShardPayload(raw)) {
        readErrors.push(shardReadError(sk, "load", "invalid shard payload"));
        continue;
      }
      allOps.push(...extractShardRecords(raw, safeDev));
    } catch (error) {
      readErrors.push(shardReadError(sk, "load", error));
    }
  }

  let conflictCount = 0;
  const consumableConflicts: Array<{ ck: string; byMonth: Map<string, AttemptShardOpRecord[]> }> = [];
  for (const ck of conflictKeys) {
    let raw: unknown;
    try {
      raw = await storage.load(ck);
    } catch (error) {
      // 读取/JSON 解析损坏：Fail-Closed 保留冲突副本绝不删除
      readErrors.push(shardReadError(ck, "conflict", error));
      continue;
    }
    if (!isValidShardPayload(raw)) {
      // 损坏或非结构化冲突副本：Fail-Closed 保留绝不删除
      readErrors.push(shardReadError(ck, "conflict", "invalid conflict payload"));
      continue;
    }
    const ops = extractShardRecords(raw, safeDev);
    if (ops.length === 0) {
      // 空或无有效记录冲突副本：Fail-Closed 保留绝不删除
      continue;
    }
    conflictCount += ops.length;
    const byMonth = new Map<string, AttemptShardOpRecord[]>();
    for (const op of ops) {
      allOps.push(op);
      const opToPersist: AttemptShardOpRecord = {
        ...op,
        deviceId: safeDev,
        recordedAt: op.recordedAt || new Date(now).toISOString(),
      };
      const month = getAttemptWriteShardMonth(opToPersist.recordedAt || now);
      const arr = byMonth.get(month) ?? [];
      arr.push(opToPersist);
      byMonth.set(month, arr);
    }
    consumableConflicts.push({ ck, byMonth });
  }

  // 严格先将目标设备月分片耐久写盘并回读核验成功，最后才删除已消费冲突副本
  const deviceShardsWrittenSet = new Set<string>();
  for (const item of consumableConflicts) {
    const writtenForItem: Array<{ key: string; expectedEventIds: string[] }> = [];
    for (const [month, ops] of item.byMonth) {
      const wk = await appendAttemptOpsToShard(storage, safeDev, month, ops);
      writtenForItem.push({ key: wk, expectedEventIds: ops.map((o) => o.eventId) });
      deviceShardsWrittenSet.add(wk);
      if (!shardKeys.includes(wk)) shardKeys.push(wk);
    }
    let verified = true;
    for (const w of writtenForItem) {
      let readbackRaw: unknown;
      try {
        readbackRaw = await storage.load(w.key);
      } catch (error) {
        readErrors.push(shardReadError(w.key, "readback", error));
        verified = false;
        break;
      }
      if (!isValidShardPayload(readbackRaw)) {
        readErrors.push(shardReadError(w.key, "readback", "readback payload invalid"));
        verified = false;
        break;
      }
      const readbackIds = new Set(extractShardRecords(readbackRaw, safeDev).map((r) => r.eventId));
      if (!w.expectedEventIds.every((id) => readbackIds.has(id))) {
        readErrors.push(shardReadError(w.key, "readback", "readback missing expected records"));
        verified = false;
        break;
      }
    }
    if (verified && storage.remove) {
      try {
        await storage.remove(item.ck);
      } catch (error) {
        readErrors.push(shardReadError(item.ck, "remove", error));
      }
    }
  }

  const existingOpIds = new Set(allOps.map((o) => o.eventId));
  const existingEventIds = new Set(allOps.filter((o) => o.op === "append" && o.event).map((o) => o.event!.eid));
  let rollbackAnchor: AttemptMigrationReport["rollbackAnchor"] = manifest?.bakAnchor ?? null;
  let migratedCount = 0;

  if (legacyEvents.length > 0) {
    const pendingLegacyOps: AttemptShardOpRecord[] = [];
    let seqCounter = allOps.reduce((m, r) => (r.deviceId === safeDev ? Math.max(m, r.seq) : m), 0);
    for (const ev of legacyEvents) {
      if (existingOpIds.has(ev.eid) || existingEventIds.has(ev.eid)) continue;
      pendingLegacyOps.push({
        v: 1,
        eventId: ev.eid,
        deviceId: safeDev,
        seq: ev.seq ?? ++seqCounter,
        op: "append",
        recordedAt: new Date(ev.ts || now).toISOString(),
        event: ev,
      });
      existingOpIds.add(ev.eid);
      existingEventIds.add(ev.eid);
    }

    if (migrateLegacy && pendingLegacyOps.length > 0) {
      rollbackAnchor = await createAttemptBackupSnapshot(storage, legacyEvents, now);
      const byMonth = new Map<string, AttemptShardOpRecord[]>();
      for (const op of pendingLegacyOps) {
        const month = getAttemptWriteShardMonth(op.recordedAt);
        const arr = byMonth.get(month) ?? [];
        arr.push(op);
        byMonth.set(month, arr);
      }
      for (const [month, ops] of byMonth) {
        const wk = await appendAttemptOpsToShard(storage, safeDev, month, ops);
        deviceShardsWrittenSet.add(wk);
        if (!shardKeys.includes(wk)) shardKeys.push(wk);
        migratedCount += ops.length;
      }
      allOps.push(...pendingLegacyOps);
    } else if (!migrateLegacy) {
      allOps.push(...pendingLegacyOps);
    }
  }

  const dedupedOps = new Map<string, AttemptShardOpRecord>();
  for (const op of allOps) {
    if (!dedupedOps.has(op.eventId)) dedupedOps.set(op.eventId, op);
  }
  const orderedOps = [...dedupedOps.values()].sort((a, b) => {
    const tA = a.event?.ts ?? Date.parse(a.recordedAt || "") ?? 0;
    const tB = b.event?.ts ?? Date.parse(b.recordedAt || "") ?? 0;
    if (tA !== tB) return tA - tB;
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.eventId.localeCompare(b.eventId);
  });

  const mergedEvents: AttemptEvent[] = [];
  const seenEids = new Set<string>();
  const maxSeqByDevice: Record<string, number> = {};

  for (const op of orderedOps) {
    maxSeqByDevice[op.deviceId] = Math.max(maxSeqByDevice[op.deviceId] ?? 0, op.seq);
    if (op.op === "append" && op.event) {
      if (!seenEids.has(op.event.eid)) {
        seenEids.add(op.event.eid);
        mergedEvents.push({ ...op.event });
      }
    } else if (op.op === "pop") {
      if (op.targetEventId) {
        const idx = mergedEvents.findIndex((e) => e.eid === op.targetEventId);
        if (idx >= 0) {
          seenEids.delete(mergedEvents[idx].eid);
          mergedEvents.splice(idx, 1);
        }
      } else if (mergedEvents.length > 0) {
        for (let i = mergedEvents.length - 1; i >= 0; i--) {
          const cur = mergedEvents[i];
          if ((!op.sessionId || cur.sessionId === op.sessionId) && (!op.qid || cur.qid === op.qid)) {
            seenEids.delete(cur.eid);
            mergedEvents.splice(i, 1);
            break;
          }
        }
      }
    } else if (op.op === "update" && op.sessionId && op.qid && op.patch) {
      for (let i = mergedEvents.length - 1; i >= 0; i--) {
        const cur = mergedEvents[i];
        if (cur.sessionId === op.sessionId && cur.qid === op.qid) {
          cur.verdict = op.patch.verdict;
          if (op.patch.selfRating !== undefined) cur.selfRating = op.patch.selfRating;
          break;
        }
      }
    } else if (op.op === "remap" && op.fromQid && op.toQid) {
      for (const cur of mergedEvents) {
        if (cur.qid === op.fromQid) cur.qid = op.toQid;
      }
    } else if (op.op === "prune" && Array.isArray(op.qids)) {
      const qset = new Set(op.qids);
      for (let i = mergedEvents.length - 1; i >= 0; i--) {
        if (qset.has(mergedEvents[i].qid)) {
          seenEids.delete(mergedEvents[i].eid);
          mergedEvents.splice(i, 1);
        }
      }
    }
  }

  const shardTotalCount = mergedEvents.length;
  const reconciled = shardTotalCount >= originalCount || originalCount === 0;
  const deviceShardsWritten = [...deviceShardsWrittenSet].sort();
  const failedShards = countFailedShards(readErrors);
  const errorSummary = failedShards
    ? ` · 需核对分片 ${failedShards}（${readErrors.slice(0, 2).map((e) => `${e.key}:${e.phase}`).join("、")}${readErrors.length > 2 ? "…" : ""}）`
    : "";
  const report: AttemptMigrationReport = {
    originalCount,
    migratedCount,
    shardTotalCount,
    conflictCount,
    rollbackAnchor,
    deviceShardsWritten,
    reconciled,
    failedShards,
    readErrors,
    summaryText: `原条数 ${originalCount} · 本次迁入分片 ${migratedCount} · 分片有效总条数 ${shardTotalCount} · 消费冲突副本 ${conflictCount}${rollbackAnchor ? ` · 回滚锚点 ${rollbackAnchor.bakKey} (SHA-256: ${rollbackAnchor.sha256.slice(0, 12)}…)` : ""}${errorSummary}`,
  };

  return {
    events: mergedEvents,
    badLines,
    versionTooNew,
    report,
    shardKeys: [...new Set(shardKeys)].sort(),
    maxSeqByDevice,
  };
}
