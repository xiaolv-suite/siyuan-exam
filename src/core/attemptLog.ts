import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
// ============================================================
// 作答流水：append-only 事件集合 + 批量落盘（docs/02 §3.1 修订版）
// 存储经 StorageAdapter 抽象（renderer=plugin.loadData/saveData，测试=内存）
// 语义：事件只追加；同 eid 重复写入被幂等吸收；落盘按节流批量执行
// ============================================================
import type { AttemptEvent } from "./types";
import { SCHEMA_VERSION } from "./types";
import { newDeviceId, newEventId } from "./ids";
import { DATA_SCHEMA_VERSION, migrateAttemptLog } from "./migrations";
import { parseAttemptLogCompat } from "./compat-read-gate";
import {
  appendAttemptOpsToShard,
  compactOwnAttemptShards,
  getAttemptWriteShardMonth,
  loadAndMergeAttemptShards,
  sanitizeAttemptDeviceId,
  type AttemptMigrationReport,
  type AttemptShardOpRecord,
  type AttemptShardReadError,
  type CompactAttemptShardsResult,
  type ShardedAttemptManifest,
} from "./attempt-shards";

export interface StorageAdapter {
  load(key: string): Promise<unknown>;
  save(key: string, value: unknown): Promise<void>;
  listKeys?(prefix?: string): Promise<string[]>;
  remove?(key: string): Promise<void>;
}

export class MemoryStorage implements StorageAdapter {
  readonly map = new Map<string, unknown>();
  async load(key: string) {
    return this.map.get(key);
  }
  async save(key: string, value: unknown) {
    this.map.set(key, value);
  }
}

export interface AppendInput {
  qid: string;
  kind: AttemptEvent["kind"];
  mode: string;
  verdict: AttemptEvent["verdict"];
  myAnswer: string | null;
  sessionId: string;
  queue?: AttemptEvent["queue"];
  timeMs?: number;
  selfRating?: number;
  examId?: string | null;
  changes?: number;
  /** 43-01 / 55-07 题版不可变快照 */
  qVersion?: AttemptEvent["qVersion"];
  /** 44-04 延迟回炉标记 */
  delayedReview?: AttemptEvent["delayedReview"];
  /** 63-03 改答轨迹：首答 + 每次修改（终答=myAnswer）；上限截断如实标注 */
  firstAnswer?: string;
  edits?: AttemptEvent["edits"];
  confidence?: AttemptEvent["confidence"];
  help?: AttemptEvent["help"];
  recall?: AttemptEvent["recall"];
  exposure?: AttemptEvent["exposure"];
}

export class AttemptLog {
  private events: AttemptEvent[] = [];
  private seen = new Set<string>();
  private device = "";
  private seq = 0;
  private dirty = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  /** 写入协调（37-03）：串行 flush + 代次检查——写入期间追加的事件不会被误标已保存 */
  private flushing = false;
  private activeFlushPromise: Promise<void> | null = null;
  private generation = 0;
  /** 最近一次后台落盘失败摘要（重试语义：dirty 保持，直到成功） */
  lastFlushError = "";
  /** 时钟回拨检测：事件 ts 相对上一条倒退超过 60s 计为异常（保留事件，不丢弃） */
  clockAnomalies = 0;
  /** Wave 1B: 按 (deviceId, YYYY-MM) 写月分片队列与迁移对账单 */
  private readonly enableSharding: boolean;
  private pendingShardOps: AttemptShardOpRecord[] = [];
  private knownShardKeys = new Set<string>();
  private manifestSynced = false;
  private bakAnchor: AttemptMigrationReport["rollbackAnchor"] = null;
  private retryCount = 0;
  private disposed = false;
  lastMigrationReport: AttemptMigrationReport | null = null;
  private shardStatus: { failedShards: number; readErrors: AttemptShardReadError[] } = { failedShards: 0, readErrors: [] };

  /** 只读：最近一次分片加载/压缩探测到的读取或对账异常（成功且无失败时清空） */
  get shardReadStatus() {
    return this.shardStatus;
  }

  constructor(
    private readonly storage: StorageAdapter,
    private readonly key = "attempts/log",
    private readonly now: () => number = () => Date.now(),
    private readonly flushLimit = 10,
    private readonly flushDelayMs = 30_000,
    private readonly onFlushError?: (err: Error) => void,
    private readonly onFlushSuccess?: () => void,
    options?: { enableSharding?: boolean },
  ) {
    this.enableSharding = Boolean(options?.enableSharding);
  }

  /** 启动加载：支持旧 attempts/log + 全设备写月分片双读去重合并与无损迁移 */
  async load(deviceId?: string): Promise<{ loaded: number; badLines: number }> {
    this.device = deviceId ?? this.readOrCreateDeviceId();
    let badLines = 0;
    const raw = await this.storage.load(this.key);

    if (this.enableSharding) {
      const merged = await loadAndMergeAttemptShards({
        storage: this.storage,
        deviceId: this.device,
        legacyRaw: raw,
        now: this.now(),
        migrateLegacy: true,
      });
      badLines = merged.badLines;
      if (merged.versionTooNew) this.versionTooNew = true;
      for (const e of merged.events) {
        if (!this.seen.has(e.eid)) {
          this.detectClockAnomaly(e.ts);
          this.seen.add(e.eid);
          this.events.push(e);
          this.seq = Math.max(this.seq, e.seq ?? 0);
        }
      }
      const safeDev = sanitizeAttemptDeviceId(this.device);
      this.seq = Math.max(this.seq, merged.maxSeqByDevice[safeDev] ?? 0);
      this.knownShardKeys = new Set(merged.shardKeys);
      this.bakAnchor = merged.report.rollbackAnchor;
      this.lastMigrationReport = merged.report;
      this.shardStatus = { failedShards: merged.report.failedShards, readErrors: merged.report.readErrors };
      this.manifestSynced = Boolean(raw && typeof raw === "object" && !Array.isArray(raw) && (raw as { sharded?: unknown }).sharded === true);

      const previousReport = this.manifestSynced
        ? (raw as ShardedAttemptManifest).lastMigrationReport
        : undefined;
      if (
        merged.report.migratedCount > 0 ||
        merged.report.conflictCount > 0 ||
        merged.report.failedShards > 0 ||
        Boolean(previousReport?.failedShards) ||
        Boolean(previousReport?.readErrors?.length)
      ) {
        const manifest: ShardedAttemptManifest = {
          v: DATA_SCHEMA_VERSION,
          sharded: true,
          shardKeys: [...this.knownShardKeys].sort(),
          bakAnchor: this.bakAnchor,
          lastMigrationReport: merged.report,
        };
        this.manifestSynced = true;
        await this.storage.save(this.key, manifest).catch(() => {
          this.manifestSynced = false;
        });
      }
      return { loaded: this.events.length, badLines };
    }

    // 兼容读门禁：v1 裸数组经 compatVersions=[1] 串行迁移到 v2；未知/未来版本 fail-closed
    const gated = parseAttemptLogCompat(raw, { source: this.key });
    if (gated.ok && gated.value) {
      badLines += this.ingestEvents(gated.value.events);
    } else if (gated.code !== "empty") {
      const m = migrateAttemptLog(raw);
      const futureVersion = m.kind === "envelope" && m.v > DATA_SCHEMA_VERSION;
      if (gated.code === "schema-version-mismatch" && futureVersion) {
        // 既有非降级保留语义：旧版读到新版写入的更高版本载荷，完整保留事件并仅标记告警
        this.versionTooNew = true;
        badLines += this.ingestEvents(m.events);
      } else {
        badLines++;
      }
    }
    return { loaded: this.events.length, badLines };
  }

  /** 载荷版本高于当前实现（新版插件写的数据被旧版读到）：数据完整保留，功能可能不识别新字段 */
  versionTooNew = false;

  private ingestEvents(events: unknown[]): number {
    let badLines = 0;
    for (const e of events) {
      if (this.isValid(e)) {
        if (!this.seen.has(e.eid)) {
          this.detectClockAnomaly(e.ts);
          this.seen.add(e.eid);
          this.events.push(e);
          this.seq = Math.max(this.seq, e.seq ?? 0);
        }
      } else badLines++;
    }
    return badLines;
  }

  private isValid(e: unknown): e is AttemptEvent {
    const o = e as Record<string, unknown>;
    return !!o && typeof o.eid === "string" && typeof o.qid === "string" && typeof o.ts === "number";
  }

  private detectClockAnomaly(ts: number) {
    const last = this.events[this.events.length - 1];
    if (last && ts < last.ts - 60_000) this.clockAnomalies++;
  }

  private readOrCreateDeviceId(): string {
    // device id 存独立 key；无法读 localStorage 的环境由调用方传入
    return this.device || newDeviceId();
  }

  get deviceId() {
    return this.device;
  }

  get size() {
    return this.events.length;
  }

  /** 追加一条作答事件（同 eid 幂等）；触发节流落盘 */
  append(input: AppendInput): AttemptEvent {
    const e: AttemptEvent = {
      v: SCHEMA_VERSION,
      eid: newEventId(),
      ts: this.now(),
      qid: input.qid,
      kind: input.kind,
      mode: input.mode,
      verdict: input.verdict,
      myAnswer: input.myAnswer,
      selfRating: input.selfRating,
      timeMs: input.timeMs != null && Number.isFinite(input.timeMs) ? Math.max(0, input.timeMs) : input.timeMs,
      sessionId: input.sessionId,
      examId: input.examId ?? null,
      queue: input.queue ?? "normal",
      device: this.device,
      seq: ++this.seq,
      changes: input.changes,
      qVersion: input.qVersion,
      delayedReview: input.delayedReview,
      firstAnswer: input.firstAnswer,
      edits: input.edits,
      confidence: input.confidence,
      help: input.help,
      recall: input.recall,
      exposure: input.exposure,
    };
    if (this.seen.has(e.eid)) return e;
    this.detectClockAnomaly(e.ts);
    this.seen.add(e.eid);
    this.events.push(e);
    this.generation++;
    this.dirty = true;
    if (this.enableSharding) {
      this.pendingShardOps.push({
        v: 1,
        eventId: e.eid,
        deviceId: sanitizeAttemptDeviceId(this.device || "dev-local"),
        seq: e.seq ?? this.seq,
        op: "append",
        recordedAt: new Date(this.now()).toISOString(),
        event: e,
      });
    }
    const batchCount = this.enableSharding ? this.pendingShardOps.length : this.events.length;
    if (batchCount > 0 && batchCount % this.flushLimit === 0)
      void this.flush().catch(() => {
        /* 后台节流失败：dirty 保持，由下次 flush 重试 */
      });
    else if (!this.flushTimer)
      this.flushTimer = setTimeout(
        () =>
          void this.flush().catch(() => {
            /* 同上 */
          }),
        this.flushDelayMs,
      );
    return e;
  }

  /** 44-09 撤销作答：安全回滚最近一条追加的作答事件（支持按 sessionId 与 qid 校验） */
  popLatest(sessionId?: string, qid?: string): AttemptEvent | null {
    if (!this.events.length) return null;
    const last = this.events[this.events.length - 1];
    if (sessionId && last.sessionId !== sessionId) return null;
    if (qid && last.qid !== qid) return null;

    this.events.pop();
    this.seen.delete(last.eid);
    this.generation++;
    this.dirty = true;
    if (this.enableSharding) {
      const seq = ++this.seq;
      this.pendingShardOps.push({
        v: 1,
        eventId: `pop-${last.eid}-${seq}`,
        deviceId: sanitizeAttemptDeviceId(this.device || "dev-local"),
        seq,
        op: "pop",
        recordedAt: new Date(this.now()).toISOString(),
        targetEventId: last.eid,
        sessionId: last.sessionId,
        qid: last.qid,
      });
    }
    this.flushTimer ??= setTimeout(
      () =>
        void this.flush().catch(() => {
          /* 后台节流失败：dirty 保持，由下次 flush 重试 */
        }),
      this.flushDelayMs,
    );
    return last;
  }

  /** 更新指定会话中某题最近一次作答记录（用于模考主观题考后自评同步判定与错题联动） */
  updateSessionAttempt(
    sessionId: string,
    qid: string,
    patch: { verdict: AttemptEvent["verdict"]; selfRating?: number },
  ): AttemptEvent | null {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i];
      if (e.sessionId === sessionId && e.qid === qid) {
        e.verdict = patch.verdict;
        if (patch.selfRating !== undefined) e.selfRating = patch.selfRating;
        this.generation++;
        this.dirty = true;
        if (this.enableSharding) {
          const seq = ++this.seq;
          this.pendingShardOps.push({
            v: 1,
            eventId: `upd-${sessionId}-${qid}-${seq}`,
            deviceId: sanitizeAttemptDeviceId(this.device || "dev-local"),
            seq,
            op: "update",
            recordedAt: new Date(this.now()).toISOString(),
            sessionId,
            qid,
            patch: { ...patch },
          });
        }
        this.flushTimer ??= setTimeout(
          () =>
            void this.flush().catch(() => {
              /* 后台节流失败：dirty 保持，由下次 flush 重试 */
            }),
          this.flushDelayMs,
        );
        return e;
      }
    }
    return null;
  }

  /** 43-07 题目去重合并：将所有 fromQid 的历史作答事件迁移至 toQid，返回重定向事件数 */
  remapQuestionId(fromQid: string, toQid: string): number {
    if (fromQid === toQid) return 0;
    let count = 0;
    for (const e of this.events) {
      if (e.qid === fromQid) {
        e.qid = toQid;
        count++;
      }
    }
    if (count > 0) {
      this.generation++;
      this.dirty = true;
      if (this.enableSharding) {
        const seq = ++this.seq;
        this.pendingShardOps.push({
          v: 1,
          eventId: `remap-${fromQid}-${toQid}-${seq}`,
          deviceId: sanitizeAttemptDeviceId(this.device || "dev-local"),
          seq,
          op: "remap",
          recordedAt: new Date(this.now()).toISOString(),
          fromQid,
          toQid,
        });
      }
      this.flushTimer ??= setTimeout(
        () =>
          void this.flush().catch(() => {
            /* 后台节流失败：dirty 保持，由下次 flush 重试 */
          }),
        this.flushDelayMs,
      );
    }
    return count;
  }

  /** 删除题库或批量清理试题时：修剪移除属于指定 qids 的历史作答事件流水，返回清除条数 */
  pruneQuestions(qids: Set<string>): number {
    if (!qids.size || !this.events.length) return 0;
    const before = this.events.length;
    this.events = this.events.filter((e) => {
      if (qids.has(e.qid)) {
        this.seen.delete(e.eid);
        return false;
      }
      return true;
    });
    const pruned = before - this.events.length;
    if (pruned > 0) {
      this.generation++;
      this.dirty = true;
      if (this.enableSharding) {
        const seq = ++this.seq;
        this.pendingShardOps.push({
          v: 1,
          eventId: `prune-${seq}`,
          deviceId: sanitizeAttemptDeviceId(this.device || "dev-local"),
          seq,
          op: "prune",
          recordedAt: new Date(this.now()).toISOString(),
          qids: [...qids],
        });
      }
      this.flushTimer ??= setTimeout(
        () =>
          void this.flush().catch(() => {
            /* 保持 dirty */
          }),
        this.flushDelayMs,
      );
    }
    return pruned;
  }

  /** 灾备恢复/跨端合并：批量合并历史作答事件（按 eid 去重），返回新增事件数 */
  mergeEvents(events: AttemptEvent[]): number {
    let added = 0;
    for (const e of events) {
      if (this.isValid(e) && !this.seen.has(e.eid)) {
        this.detectClockAnomaly(e.ts);
        this.seen.add(e.eid);
        this.events.push(e);
        this.seq = Math.max(this.seq, e.seq ?? 0);
        if (this.enableSharding) {
          this.pendingShardOps.push({
            v: 1,
            eventId: e.eid,
            deviceId: sanitizeAttemptDeviceId(this.device || e.device || "dev-local"),
            seq: e.seq ?? ++this.seq,
            op: "append",
            recordedAt: new Date(this.now()).toISOString(),
            event: e,
          });
        }
        added++;
      }
    }
    if (added > 0) {
      this.generation++;
      this.dirty = true;
    }
    return added;
  }

  async compactOwnShards(): Promise<CompactAttemptShardsResult> {
    const result = await compactOwnAttemptShards(this.storage, this.device || "dev-local");
    this.shardStatus = { failedShards: result.failedShards, readErrors: result.readErrors };
    return result;
  }

  /** 立即落盘（会话结束/面板切走时调用）。37-03 在途协调：
   * - 快照写入：保存的是触发时刻的事件副本，写入期间新增事件不受影响
   * - 串行化：已在途时直接返回（新增事件由代次检查触发在途完成后的补写）
   * - 失败：dirty 保持 true（待保存标记不清），可重试；后台调用失败静默等重试
   * - 载荷为 v2 信封 { v, events }（0 组 schemaVersion；读回经 migrateAttemptLog 兼容 v1） */
  async flush(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.flushing && this.activeFlushPromise) {
      await this.activeFlushPromise;
      if (this.dirty) {
        await this.flush();
      }
      return;
    }
    if (!this.dirty) return;
    this.flushing = true;
    const flushOp = (async () => {
      const genAtStart = this.generation;
      if (this.enableSharding) {
        const batchOps = this.pendingShardOps.splice(0, this.pendingShardOps.length);
        try {
          const safeDev = sanitizeAttemptDeviceId(this.device || "dev-local");
          const byMonth = new Map<string, AttemptShardOpRecord[]>();
          for (const op of batchOps) {
            const month = getAttemptWriteShardMonth(op.recordedAt);
            const arr = byMonth.get(month) ?? [];
            arr.push(op);
            byMonth.set(month, arr);
          }
          let hasNewShard = false;
          for (const [month, ops] of byMonth) {
            const wk = await appendAttemptOpsToShard(this.storage, safeDev, month, ops);
            if (!this.knownShardKeys.has(wk)) {
              this.knownShardKeys.add(wk);
              hasNewShard = true;
            }
          }
          if (!this.manifestSynced || hasNewShard) {
            const manifest: ShardedAttemptManifest = {
              v: DATA_SCHEMA_VERSION,
              sharded: true,
              shardKeys: [...this.knownShardKeys].sort(),
              ...(this.bakAnchor ? { bakAnchor: this.bakAnchor } : {}),
              ...(this.lastMigrationReport ? { lastMigrationReport: this.lastMigrationReport } : {}),
            };
            await this.storage.save(this.key, manifest);
            this.manifestSynced = true;
          }
          this.lastFlushError = "";
          this.retryCount = 0;
          this.onFlushSuccess?.();
        } catch (e) {
          this.pendingShardOps.unshift(...batchOps);
          this.retryCount += 1;
          const err = e instanceof Error ? e : new Error(sanitizeLvUserError(e));
          this.lastFlushError = err.message;
          if (!this.disposed && this.retryCount <= 5 && !this.flushTimer) {
            const backoffMs = Math.min(30_000, Math.max(200, this.flushDelayMs) * Math.pow(2, this.retryCount - 1));
            this.flushTimer = setTimeout(() => {
              this.flushTimer = null;
              void this.flush().catch(() => {});
            }, backoffMs);
          }
          this.onFlushError?.(err);
          throw err;
        } finally {
          this.flushing = false;
          this.activeFlushPromise = null;
        }
      } else {
        const snapshot = { v: DATA_SCHEMA_VERSION, events: this.events.slice() };
        try {
          await this.storage.save(this.key, snapshot);
          this.lastFlushError = "";
          this.retryCount = 0;
          this.onFlushSuccess?.();
        } catch (e) {
          this.retryCount += 1;
          const err = e instanceof Error ? e : new Error(sanitizeLvUserError(e));
          this.lastFlushError = err.message;
          if (!this.disposed && this.retryCount <= 5 && !this.flushTimer) {
            const backoffMs = Math.min(60_000, Math.max(200, this.flushDelayMs) * Math.pow(2, this.retryCount - 1));
            this.flushTimer = setTimeout(() => {
              this.flushTimer = null;
              void this.flush().catch(() => {});
            }, backoffMs);
          }
          this.onFlushError?.(err);
          throw err;
        } finally {
          this.flushing = false;
          this.activeFlushPromise = null;
        }
      }
      if (this.generation === genAtStart) {
        this.dirty = false;
      } else if (this.dirty) {
        await this.flush(); // 写入期间有新增 → 补写（快照里已含新事件引用之外的部分）
      }
    })();
    this.activeFlushPromise = flushOp;
    await flushOp;
  }

  all(): readonly AttemptEvent[] {
    return this.events;
  }

  /** 清除全量作答数据：取消防抖/重试定时器，等待在途 flush 结束，清空内存流水、分片队列与 manifest 状态。 */
  async resetAll(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.activeFlushPromise) {
      try {
        await this.activeFlushPromise;
      } catch {
        /* 清库忽略在途写失败，随后统一校验落盘 */
      }
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.events = [];
    this.seen.clear();
    this.seq = 0;
    this.pendingShardOps = [];
    this.knownShardKeys.clear();
    this.manifestSynced = false;
    this.bakAnchor = null;
    this.lastMigrationReport = null;
    this.shardStatus = { failedShards: 0, readErrors: [] };
    this.lastFlushError = "";
    this.retryCount = 0;
    this.clockAnomalies = 0;
    this.versionTooNew = false;
    this.generation++;
    this.dirty = false;
  }

  get isDirty(): boolean {
    return this.dirty;
  }

  /** 卸载栅栏（27 组）：清掉节流定时器，防 unload 后仍触发 saveData；严禁在写失败时误将 dirty 置 false */
  dispose(): void {
    this.disposed = true;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }
}
