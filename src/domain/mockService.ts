// ============================================================
// MockService: 全真模考与成绩单报表领域服务（S6 切片架构解耦）
// - 模考进行中快照（MockRunSnapshot）暂存、恢复与清除
// - 历史成绩单汇总、FIFO 200 条限制与幂等覆盖
// - 成绩单自动导出题库文档与 Markdown 报告生成
// ============================================================
import type { IHostBridge } from "../bridge/hostBridge";
import type { StorageGateway } from "../storage/storageGateway";
import { SCHEMA_VERSION } from "../core/types";
import type { MockRunSnapshot } from "../core/mock";
import { MOCK_RUN_KEY } from "../constants";
import { withDocLock } from "../libs/lv-notice-kit";
import { localDateKeyOf } from "../core/checkinBridge";

export const MOCK_RESULTS_KEY = "mock/results";

export interface MockRecord {
  id: string; // 蓝图 id
  /** 本次考试运行 id（r-…；与蓝图分离，同蓝图多次考试互不覆盖；旧记录无此字段） */
  runId?: string;
  name: string;
  startedAt: number;
  /** 交卷完成时刻（支持跨日场次时间审计与日期归属，旧记录可选容错） */
  submittedAt?: number;
  total: number;
  full: number;
  percent: number;
  pass?: boolean;
  /** 科目提示（可选；供管家学业导入预选科目，旧记录缺失） */
  subjectHint?: string;
  sections?: { name: string; score: number; full: number; correct: number; total: number }[];
  extraTimeS?: number;
}

export interface MockDomainDeps {
  bridge: IHostBridge;
  storage: StorageGateway;
  assertStorageWritable: () => void;
  ensureDoc: (bankId: string, hpath: string) => Promise<string>;
}

/** 同一场考试的判定键：优先 runId；旧记录没有 runId 时退回「蓝图 + 开考时刻」 */
export interface MockRunKey {
  runId: string;
  blueprintId: string;
  startedAt: number;
}

export function mockRunKeyOf(snap: MockRunSnapshot): MockRunKey {
  return { runId: snap.runId || `mock-${snap.bp.id}`, blueprintId: snap.bp.id, startedAt: snap.startedAt };
}

export function matchesMockRun(item: MockRecord, key: MockRunKey): boolean {
  if (item.runId && key.runId) return item.runId === key.runId;
  return item.id === key.blueprintId && item.startedAt === key.startedAt;
}

export function findMockRunResult(list: MockRecord[], key: MockRunKey): MockRecord | undefined {
  return list.find((item) => matchesMockRun(item, key));
}

export class MockService {
  private mockRunSaveTail: Promise<void> = Promise.resolve();
  /** KS2：最近一次真正落盘的序号（按 runId 隔离），旧回包不得覆盖新选择 */
  private lastRunSave: { runId: string; seq: number } | null = null;

  constructor(private readonly deps: MockDomainDeps) {}

  async saveMockRun(snap: MockRunSnapshot): Promise<void> {
    this.deps.assertStorageWritable();
    const snapshot: MockRunSnapshot = {
      ...snap,
      qids: [...snap.qids],
      sectionOf: { ...snap.sectionOf },
      scoreOf: { ...snap.scoreOf },
      indefinite: [...snap.indefinite],
      answers: snap.answers.map((a) => ({ ...a })),
      flags: [...snap.flags],
      sectionStart: { ...snap.sectionStart },
      dwell: snap.dwell ? { ...snap.dwell } : snap.dwell,
      currentEnter: snap.currentEnter ? { ...snap.currentEnter } : snap.currentEnter,
      qVersions: snap.qVersions ? { ...snap.qVersions } : snap.qVersions,
    };
    const seq = typeof snapshot.saveSeq === "number" && Number.isFinite(snapshot.saveSeq) ? snapshot.saveSeq : null;
    const write = this.mockRunSaveTail.then(async () => {
      // 在真正写入前比对已落盘序号：即使旧快照晚到，也不能把最后一次有效选择改回去。
      // 明确抛错而不是静默丢弃，避免调用方把“未落盘”误当成“已保存”。
      if (seq !== null && this.lastRunSave?.runId === snapshot.runId && seq < this.lastRunSave.seq) {
        throw new Error(`模考快照 saveSeq ${seq} 小于已落盘 ${this.lastRunSave.seq}，已拒绝旧快照覆盖`);
      }
      // KS4：按开考时刻隔离场次。旧标签页/延迟回包不得用上一场（更早 startedAt）的快照
      // 覆盖新场次，否则重开会把上场答案、计时与草稿纸一起串回新场。
      const existing = await this.deps.storage.load<MockRunSnapshot | null>(MOCK_RUN_KEY);
      if (
        existing?.runId &&
        existing.runId !== snapshot.runId &&
        typeof existing.startedAt === "number" &&
        existing.startedAt > snapshot.startedAt
      ) {
        throw new Error(`模考快照已属于更新场次 ${existing.runId}，已拒绝旧场次 ${snapshot.runId} 覆盖`);
      }
      await this.deps.storage.save(MOCK_RUN_KEY, snapshot);
      if (seq !== null) this.lastRunSave = { runId: snapshot.runId, seq };
    });
    this.mockRunSaveTail = write.catch(() => undefined);
    await write;
  }

  /** KS2：续考重开 Tab 时取该 run 已落盘的最大保存序号，供 MockRunSync 续接。 */
  lastMockRunSaveSeq(runId: string): number {
    return this.lastRunSave?.runId === runId ? this.lastRunSave.seq : 0;
  }

  async loadMockRun(): Promise<MockRunSnapshot | null> {
    try {
      const v = await this.deps.storage.load<MockRunSnapshot | null>(MOCK_RUN_KEY);
      if (!v || !Array.isArray(v.qids) || typeof v.startedAt !== "number") return null;
      if (typeof v.v === "number" && v.v > SCHEMA_VERSION) {
        this.deps.storage.noteStorageReadError(
          MOCK_RUN_KEY,
          `模考快照版本 v${v.v} 高于当前支持版本 v${SCHEMA_VERSION}，已拒绝降级覆盖`,
        );
        return null;
      }
      return v;
    } catch {
      return null;
    }
  }

  async flush(): Promise<void> {
    await this.mockRunSaveTail.catch(() => undefined);
  }

  async clearMockRun(): Promise<void> {
    this.deps.assertStorageWritable();
    const clear = this.mockRunSaveTail.then(async () => {
      this.deps.storage.saves.clear(MOCK_RUN_KEY);
      await this.deps.storage.save(MOCK_RUN_KEY, null);
      this.lastRunSave = null;
    });
    this.mockRunSaveTail = clear.catch(() => undefined);
    await clear;
  }

  async saveMockResult(rec: MockRecord): Promise<void> {
    if (![rec.total, rec.full, rec.percent].every((v) => Number.isFinite(v)) || rec.total < 0 || rec.full <= 0 || rec.total > rec.full) {
      throw new Error("模考成绩包含无效数字，得分不能超过总分");
    }
    this.deps.assertStorageWritable();
    await this.deps.storage.queueStorageWrite(MOCK_RESULTS_KEY, async (token) => {
      const list = await this.listMockResults();
      const key: MockRunKey = { runId: rec.runId ?? "", blueprintId: rec.id, startedAt: rec.startedAt };
      const existing = list.findIndex((item) => matchesMockRun(item, key));
      if (existing >= 0) list[existing] = rec;
      else list.push(rec);
      while (list.length > 200) list.shift();
      await this.deps.storage.save(MOCK_RESULTS_KEY, list, token);
    });
  }

  async listMockResults(): Promise<MockRecord[]> {
    const v = await this.deps.storage.load<MockRecord[]>(MOCK_RESULTS_KEY);
    return Array.isArray(v) ? (v as MockRecord[]) : [];
  }

  /** 已交卷快照补存：已有成绩只做读回确认；缺失才按冻结卷面写入；写后读回一致才清快照。
   *  record=null 表示卷面读不全（不写降级成绩）；写或读回失败直接抛出，快照保留供下次启动重试。 */
  async recoverSubmittedRun(snap: MockRunSnapshot, record: MockRecord | null): Promise<"saved" | "present" | "unreadable"> {
    if (!snap.finishedAt) throw new Error("模考运行快照未交卷，不能补存成绩");
    const key = mockRunKeyOf(snap);
    const existing = findMockRunResult(await this.listMockResults(), key);
    if (existing) {
      // 旧记录补上 runId：之后按运行 ID 去重，不会再多记一条（升级失败不影响成绩本身）
      if (!existing.runId) {
        try { await this.saveMockResult({ ...existing, runId: key.runId }); } catch { /* 保持旧记录可读 */ }
      }
      await this.clearMockRun();
      return "present";
    }
    if (!record) return "unreadable";
    const rec: MockRecord = {
      ...record,
      id: key.blueprintId,
      runId: key.runId,
      startedAt: key.startedAt,
      submittedAt: record.submittedAt ?? snap.finishedAt,
    };
    await this.saveMockResult(rec);
    const saved = findMockRunResult(await this.listMockResults(), key);
    if (!saved || saved.runId !== rec.runId || saved.total !== rec.total || saved.full !== rec.full || saved.percent !== rec.percent) {
      throw new Error("模考成绩补存后读回校验失败，已保留运行快照待重试");
    }
    await this.clearMockRun();
    return "saved";
  }

  async writeScoreDoc(bankId: string, md: string): Promise<string> {
    return withDocLock(`${bankId}:export-score`, async () => {
      await this.deps.ensureDoc(bankId, "/导出");
      const docId = await this.deps.ensureDoc(bankId, `/导出/模考战报-${localDateKeyOf(Date.now())}`);
      await this.deps.bridge.appendBlock(docId, md);
      return docId;
    });
  }
}
