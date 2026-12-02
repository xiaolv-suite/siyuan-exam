// ============================================================
// WrongbookService: 错题本与自诊断复盘领域服务（S6 切片架构解耦）
// - 错因分类标签与艾宾浩斯复仇演练
// - 错题手动处置、顽固题封存归档与解除
// - 四要素个人复盘短模板与时间轴持久化
// ============================================================
import type { IHostBridge } from "../bridge/hostBridge";
import type { StorageGateway } from "../storage/storageGateway";
import { WRONG_REASON_KEY } from "../constants";
import type { WrongItem } from "../core/types";
import {
  filterEffectiveActiveWrongs,
  isWrongArchived as checkWrongArchived,
  type WrongOverlayRecord,
} from "../core/wrongState";
import {
  createDiagnosisEntry,
  appendDiagnosisToDoc,
  removeDiagnosisFromDoc,
  getLatestDiagnosis as findLatestDiagnosis,
  EMPTY_DIAGNOSIS_DOC,
  type SelfDiagnosisHistoryDoc,
} from "../core/selfDiagnosis";
import { emitExamEvent } from "../core/bus";
import { sanitizeSuperblockText } from "../core/blockTemplate";
import { sha256Hex } from "../core/attempt-shards";

export interface ReflectionMigrationReport {
  originalCount: number;
  migratedCount: number;
  skippedNoBlockCount: number;
  conflictCount: number;
  rollbackAnchors: Array<{ bakKey: string; sha256: string; createdAt: number; expiresAt: number }>;
  reconciled: boolean;
  summaryText: string;
}

const REFLECTION_BAK_RETENTION_MS = 30 * 86_400_000;

function extractReflectionTextFromBlock(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/^\{\{\{row\s*/i, "")
    .replace(/\s*\}\}\}\s*$/i, "")
    .replace(/\{:[^}]*\}\s*$/g, "")
    .trim();
  return cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/^>\s?(?:✍️\s*【我的复盘反思】)?/, ""))
    .join("\n")
    .trim();
}

export interface WrongbookDeps {
  bridge: IHostBridge;
  storage: StorageGateway;
  ensureTier2Loaded: () => Promise<void>;
  assertStorageWritable: () => void;
  isKernelOnline: () => boolean;
  questionBlockMap?: Map<string, string>;
  getDerivedWrongbook: () => Map<string, WrongItem>;
  syncQuestionStudyStateToBlock?: (qid: string) => Promise<void>;
  onInvalidate?: () => void;
  now?: () => number;
}

export class WrongbookService {
  diagnosisDoc: SelfDiagnosisHistoryDoc = EMPTY_DIAGNOSIS_DOC;
  wrongReflections: Record<string, { text: string; at: number }> = {};
  wrongOverlay = new Map<string, { status: string; at: number; wrongCount: number; until?: number }>();
  wrongReasons = new Map<string, "careless" | "unknown" | "trap">();
  readonly reflectionNoteBlockIds = new Map<string, string>();
  private readonly reflectionWriteLocks = new Map<string, Promise<void>>();

  constructor(private readonly deps: WrongbookDeps) {}

  private withReflectionLock(qid: string, fn: () => Promise<void>): Promise<void> {
    const prev = this.reflectionWriteLocks.get(qid) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    const tail = run.catch(() => undefined);
    this.reflectionWriteLocks.set(qid, tail);
    return run.finally(() => {
      if (this.reflectionWriteLocks.get(qid) === tail) {
        this.reflectionWriteLocks.delete(qid);
      }
    });
  }

  activeReopenAt(): Map<string, number> | undefined {
    let reopenAt: Map<string, number> | undefined;
    for (const [qid, ov] of this.wrongOverlay.entries()) {
      if (ov?.status === "active" && typeof ov.at === "number") {
        reopenAt ??= new Map<string, number>();
        reopenAt.set(qid, ov.at);
      }
    }
    return reopenAt;
  }

  wrongItems(): WrongItem[] {
    const now = this.deps.now?.() ?? Date.now();
    return filterEffectiveActiveWrongs(
      [...this.deps.getDerivedWrongbook().values()],
      this.wrongOverlay as Map<string, WrongOverlayRecord>,
      now,
    ).sort((a, b) => b.wrongCount - a.wrongCount || b.firstWrongAt - a.firstWrongAt);
  }

  listArchivedWrongs(): WrongItem[] {
    const overlay = this.wrongOverlay;
    const all = [...this.deps.getDerivedWrongbook().values()];
    return all.filter((w) => checkWrongArchived(overlay.get(w.qid), w));
  }

  async loadDiagnosisDoc(): Promise<void> {
    const v = await this.deps.storage.load<SelfDiagnosisHistoryDoc>("wrongbook/diagnosis");
    if (v && v.v === 1 && v.records) {
      this.diagnosisDoc = v;
    } else {
      this.diagnosisDoc = { v: 1, records: {} };
    }
  }

  async loadWrongReflections(): Promise<void> {
    const v = await this.deps.storage.load<Record<string, { text: string; at: number }>>("wrongbook/reflections");
    const merged: Record<string, { text: string; at: number }> = { ...(v ?? {}) };
    if (this.deps.isKernelOnline() && typeof this.deps.bridge.querySql === "function") {
      try {
        const rows = await this.deps.bridge.querySql<{ id?: string; content?: string; markdown?: string; ial?: string; updated?: string }>(
          `SELECT id, content, markdown, ial, updated FROM blocks WHERE instr(ial, 'custom-exam-note-kind="note"') > 0 AND instr(ial, '-reflection"') > 0 LIMIT 500`,
        );
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const ial = String(row?.ial ?? "");
            const m = ial.match(/custom-exam-note-id="([^"]+)-reflection"/);
            const qid = m?.[1];
            if (!qid) continue;
            if (row.id) this.reflectionNoteBlockIds.set(qid, String(row.id));
            const rawText = extractReflectionTextFromBlock(String(row.markdown || row.content || ""));
            if (rawText) {
              merged[qid] = { text: rawText, at: Number(row.updated) || merged[qid]?.at || Date.now() };
            }
          }
        }
      } catch {
        /* 仅读兜底失败时保持旧 JSON 读回 */
      }
    }
    this.wrongReflections = merged;
  }

  /**
   * 存量 wrongbook/reflections & wrongbook/diagnosis 迁移至题目块下受控反思子块：
   * ① 30 天 .bak 快照（含 SHA-256）；② 按 qid 幂等写入/冲突计数；③ 结构化对账单摘要。
   */
  async migrateLegacyReflectionsToBlocks(now = Date.now()): Promise<ReflectionMigrationReport> {
    await this.deps.ensureTier2Loaded();
    const legacyReflections = (await this.deps.storage.load<Record<string, { text: string; at: number }>>("wrongbook/reflections")) ?? {};
    const legacyDiagnosis = (await this.deps.storage.load<SelfDiagnosisHistoryDoc>("wrongbook/diagnosis")) ?? null;

    const candidates = new Map<string, { text: string; at: number }>();
    for (const [qid, item] of Object.entries(legacyReflections)) {
      if (item?.text?.trim()) candidates.set(qid, { text: item.text.trim(), at: item.at || now });
    }
    if (legacyDiagnosis?.records) {
      for (const [qid, list] of Object.entries(legacyDiagnosis.records)) {
        if (!candidates.has(qid) && Array.isArray(list) && list.length > 0) {
          const latest = list[list.length - 1];
          if (latest?.thought?.trim()) candidates.set(qid, { text: latest.thought.trim(), at: latest.at || now });
        }
      }
    }

    const originalCount = candidates.size;
    const rollbackAnchors: ReflectionMigrationReport["rollbackAnchors"] = [];
    if (originalCount > 0) {
      const d = new Date(now);
      const stamp = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}`;
      const expiresAt = now + REFLECTION_BAK_RETENTION_MS;
      if (Object.keys(legacyReflections).length > 0) {
        const bakKey = `wrongbook/reflections.bak.${stamp}`;
        const sha256 = sha256Hex(JSON.stringify(legacyReflections));
        await this.deps.storage.save(bakKey, { schema: "reflections-bak-v1", createdAt: now, expiresAt, sha256, data: legacyReflections });
        rollbackAnchors.push({ bakKey, sha256, createdAt: now, expiresAt });
      }
      if (legacyDiagnosis && Object.keys(legacyDiagnosis.records || {}).length > 0) {
        const bakKey = `wrongbook/diagnosis.bak.${stamp}`;
        const sha256 = sha256Hex(JSON.stringify(legacyDiagnosis));
        await this.deps.storage.save(bakKey, { schema: "diagnosis-bak-v1", createdAt: now, expiresAt, sha256, data: legacyDiagnosis });
        rollbackAnchors.push({ bakKey, sha256, createdAt: now, expiresAt });
      }
    }

    let migratedCount = 0;
    let skippedNoBlockCount = 0;
    let conflictCount = 0;

    for (const [qid, rec] of candidates.entries()) {
      const blockId = this.deps.questionBlockMap?.get(qid);
      if (!blockId || !this.deps.isKernelOnline() || typeof this.deps.bridge.appendBlock !== "function" || typeof this.deps.bridge.querySql !== "function") {
        skippedNoBlockCount++;
        continue;
      }
      const safeBlockId = blockId.replace(/'/g, "''");
      const safeQid = qid.replace(/'/g, "''");
      let existingChildId = this.reflectionNoteBlockIds.get(qid);
      let existingText = "";
      const rows = await this.deps.bridge.querySql<{ id?: string; content?: string; markdown?: string }>(
        `SELECT id, content, markdown FROM blocks WHERE (parent_id='${safeBlockId}' OR root_id=(SELECT root_id FROM blocks WHERE id='${safeBlockId}' LIMIT 1)) AND instr(ial, 'custom-exam-note-id="${safeQid}-reflection"') > 0 LIMIT 1`,
      );
      if (!Array.isArray(rows)) {
        skippedNoBlockCount++;
        continue;
      }
      if (rows[0]?.id) {
        existingChildId = String(rows[0].id);
        this.reflectionNoteBlockIds.set(qid, existingChildId);
        existingText = extractReflectionTextFromBlock(String(rows[0].markdown || rows[0].content || ""));
      }
      if (existingChildId) {
        if (existingText && existingText !== rec.text) {
          conflictCount++;
        }
        continue;
      }
      const quoted = sanitizeSuperblockText(rec.text)
        .split(/\r?\n/)
        .map((line, i) => {
          const cleanLine = line.replace(/^>\s?/, "");
          return i === 0 ? `> ✍️ 【我的复盘反思】${cleanLine}` : `> ${cleanLine}`;
        })
        .join("\n");
      const noteMd = `{{{row\n${quoted}\n}}}\n{: custom-exam-note-id="${qid}-reflection" custom-exam-note-kind="note"}`;
      const added = await this.deps.bridge.appendBlock(blockId, noteMd);
      const newId = Array.isArray(added) ? added[0] : (typeof added === "string" ? added : "");
      if (newId) this.reflectionNoteBlockIds.set(qid, String(newId));
      this.wrongReflections[qid] = rec;
      migratedCount++;
    }

    const reconciled = migratedCount + skippedNoBlockCount + conflictCount <= originalCount;
    return {
      originalCount,
      migratedCount,
      skippedNoBlockCount,
      conflictCount,
      rollbackAnchors,
      reconciled,
      summaryText: `原反思 ${originalCount} 条 · 已迁子块 ${migratedCount} 条 · 无块跳过 ${skippedNoBlockCount} · 冲突保留 ${conflictCount}`,
    };
  }

  async loadWrongOverlay(): Promise<void> {
    const v = await this.deps.storage.load<Record<string, { status: string; at: number; wrongCount: number; until?: number }>>("wrongbook/overlays");
    this.wrongOverlay = new Map(Object.entries(v ?? {}));
    this.deps.onInvalidate?.();
  }

  async loadWrongReasons(): Promise<void> {
    const map = await this.deps.storage.load<Record<string, { reason?: string }>>(WRONG_REASON_KEY);
    this.wrongReasons = new Map(
      Object.entries(map ?? {})
        .filter((e): e is [string, { reason: "careless" | "unknown" | "trap" }] => !!e[1]?.reason)
        .map(([k, v]) => [k, v.reason as "careless" | "unknown" | "trap"]),
    );
  }

  isWrongArchived(qid: string): boolean {
    const o = this.wrongOverlay.get(qid);
    const w = this.deps.getDerivedWrongbook().get(qid);
    return checkWrongArchived(o as WrongOverlayRecord | undefined, w);
  }

  async archiveWrong(qid: string): Promise<void> {
    await this.deps.ensureTier2Loaded();
    this.deps.assertStorageWritable();
    const key = "wrongbook/overlays";
    await this.deps.storage.queueStorageWrite(key, async (token) => {
      const current = this.deps.getDerivedWrongbook().get(qid);
      const v = await this.deps.storage.load<Record<string, { status: string; at: number; wrongCount: number; until?: number }>>(key);
      const previous = this.wrongOverlay;
      const map = { ...(v ?? {}) };
      const at = Math.max(this.deps.now?.() ?? Date.now(), current?.lastWrongAt ?? 0);
      map[qid] = { status: "archived", at, wrongCount: current?.wrongCount ?? 0 };
      try {
        await this.deps.storage.save(key, map, token);
        this.wrongOverlay = new Map(Object.entries(map));
        this.deps.onInvalidate?.();
      } catch (e) {
        this.wrongOverlay = previous;
        throw e;
      }
    });
    if (this.deps.syncQuestionStudyStateToBlock) {
      await this.deps.syncQuestionStudyStateToBlock(qid);
    }
    emitExamEvent("wrongbook-changed", { qid, status: "archived" });
  }

  async unarchiveWrong(qid: string): Promise<void> {
    await this.setWrongStatus(qid, "active");
  }

  async setWrongStatus(qid: string, status: "mastered" | "removed" | "active"): Promise<void> {
    await this.deps.ensureTier2Loaded();
    this.deps.assertStorageWritable();
    const key = "wrongbook/overlays";
    await this.deps.storage.queueStorageWrite(key, async (token) => {
      const current = this.deps.getDerivedWrongbook().get(qid);
      const v = await this.deps.storage.load<Record<string, { status: string; at: number; wrongCount: number; until?: number }>>(key);
      const previous = this.wrongOverlay;
      const map = { ...(v ?? {}) };
      if (status === "active") {
        if (current?.status === "eliminated" || current?.status === "mastered") {
          const at = Math.max(this.deps.now?.() ?? Date.now(), current?.lastWrongAt ?? 0, current?.eliminatedAt ?? 0);
          map[qid] = { status: "active", at, wrongCount: current?.wrongCount ?? 0 };
        } else {
          delete map[qid];
        }
      } else {
        const at = Math.max(this.deps.now?.() ?? Date.now(), current?.lastWrongAt ?? 0);
        map[qid] = { status, at, wrongCount: current?.wrongCount ?? 0 };
      }
      try {
        await this.deps.storage.save(key, map, token);
        this.wrongOverlay = new Map(Object.entries(map));
        this.deps.onInvalidate?.();
      } catch (e) {
        this.wrongOverlay = previous;
        throw e;
      }
    });
    if (this.deps.syncQuestionStudyStateToBlock) {
      await this.deps.syncQuestionStudyStateToBlock(qid);
    }
    emitExamEvent("wrongbook-changed", { qid, status });
  }

  async snoozeWrong(qid: string, days = 7): Promise<void> {
    if (!Number.isFinite(days) || days < 1 || days > 3650) throw new Error("暂缓天数应为 1–3650 的有限数字");
    await this.deps.ensureTier2Loaded();
    this.deps.assertStorageWritable();
    const key = "wrongbook/overlays";
    await this.deps.storage.queueStorageWrite(key, async (token) => {
      const current = this.deps.getDerivedWrongbook().get(qid);
      const v = await this.deps.storage.load<Record<string, { status: string; at: number; wrongCount: number; until?: number }>>(key);
      const previous = this.wrongOverlay;
      const map = { ...(v ?? {}) };
      const at = Math.max(this.deps.now?.() ?? Date.now(), current?.lastWrongAt ?? 0);
      map[qid] = { status: "snoozed", at, wrongCount: current?.wrongCount ?? 0, until: at + days * 86_400_000 };
      try {
        await this.deps.storage.save(key, map, token);
        this.wrongOverlay = new Map(Object.entries(map));
        this.deps.onInvalidate?.();
      } catch (e) {
        this.wrongOverlay = previous;
        throw e;
      }
    });
    if (this.deps.syncQuestionStudyStateToBlock) {
      await this.deps.syncQuestionStudyStateToBlock(qid);
    }
    emitExamEvent("wrongbook-changed", { qid, status: "snoozed" });
  }

  async saveWrongReflection(qid: string, text: string): Promise<void> {
    await this.deps.ensureTier2Loaded();
    this.deps.assertStorageWritable();
    return this.withReflectionLock(qid, () => this.saveWrongReflectionLocked(qid, text));
  }

  private async saveWrongReflectionLocked(qid: string, text: string): Promise<void> {
    const trimmed = text.trim();
    const blockId = this.deps.questionBlockMap?.get(qid);
    const canWriteChildBlock = Boolean(
      blockId
      && this.deps.isKernelOnline()
      && (typeof this.deps.bridge.appendBlock === "function" || typeof this.deps.bridge.updateBlock === "function"),
    );

    if (canWriteChildBlock && blockId) {
      // Wave 1B SSOT 零双写：错题反思唯一落题目块下受控反思子块，停止双写冗余 reflections.json / diagnosis.json
      const safeBlockId = blockId.replace(/'/g, "''");
      let prevNoteBlockId = this.reflectionNoteBlockIds.get(qid);
      if (!prevNoteBlockId) {
        if (typeof this.deps.bridge.querySql !== "function") {
          throw new Error("复盘子笔记写前 SQL 查重能力不可用，已中止写入以防重复");
        }
        const safeQid = qid.replace(/'/g, "''");
        const rows = await this.deps.bridge.querySql<{ id: string }>(
          `SELECT id FROM blocks WHERE (parent_id='${safeBlockId}' OR root_id=(SELECT root_id FROM blocks WHERE id='${safeBlockId}' LIMIT 1)) AND instr(ial, 'custom-exam-note-id="${safeQid}-reflection"') > 0 LIMIT 1`,
        );
        if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
          throw new Error("复盘子笔记写前 SQL 查重返回非法非数组响应，已中止写入以防重复");
        }
        if (rows[0]?.id) {
          prevNoteBlockId = String(rows[0].id);
          this.reflectionNoteBlockIds.set(qid, prevNoteBlockId);
        }
      }

      if (!trimmed) {
        if (prevNoteBlockId) {
          if (typeof this.deps.bridge.deleteBlock === "function") {
            await this.deps.bridge.deleteBlock(prevNoteBlockId);
            this.reflectionNoteBlockIds.delete(qid);
          } else if (typeof this.deps.bridge.updateBlock === "function") {
            await this.deps.bridge.updateBlock(prevNoteBlockId, `{: custom-exam-note-id="${qid}-reflection" custom-exam-note-kind="note"}`);
          }
        }
        const nextMap = { ...this.wrongReflections };
        delete nextMap[qid];
        this.wrongReflections = nextMap;
        this.diagnosisDoc = removeDiagnosisFromDoc(this.diagnosisDoc, qid);
      } else {
        const quoted = sanitizeSuperblockText(trimmed)
          .split(/\r?\n/)
          .map((line, i) => {
            const cleanLine = line.replace(/^>\s?/, "");
            return i === 0 ? `> ✍️ 【我的复盘反思】${cleanLine}` : `> ${cleanLine}`;
          })
          .join("\n");
        const noteMd = `{{{row\n${quoted}\n}}}\n{: custom-exam-note-id="${qid}-reflection" custom-exam-note-kind="note"}`;
        if (prevNoteBlockId && typeof this.deps.bridge.updateBlock === "function") {
          await this.deps.bridge.updateBlock(prevNoteBlockId, noteMd);
        } else if (typeof this.deps.bridge.appendBlock === "function") {
          const added = await this.deps.bridge.appendBlock(blockId, noteMd);
          if (Array.isArray(added) && added[0]) {
            this.reflectionNoteBlockIds.set(qid, added[0]);
          } else if (typeof added === "string" && added) {
            this.reflectionNoteBlockIds.set(qid, added);
          }
        }
        const at = this.deps.now?.() ?? Date.now();
        this.wrongReflections = { ...this.wrongReflections, [qid]: { text: trimmed, at } };
        this.diagnosisDoc = appendDiagnosisToDoc(this.diagnosisDoc, createDiagnosisEntry(qid, { thought: trimmed }, at));
      }

      if (this.deps.syncQuestionStudyStateToBlock) {
        await this.deps.syncQuestionStudyStateToBlock(qid);
      }
      return;
    }

    // 离线或题目尚无 blockId 时的兜底存储写入
    const key = "wrongbook/reflections";
    await this.deps.storage.queueStorageWrite(key, async (token) => {
      const v = await this.deps.storage.load<Record<string, { text: string; at: number }>>(key);
      const previousReflections = { ...this.wrongReflections };
      const previousDiagnosisDoc = this.diagnosisDoc;
      const map = { ...(v ?? {}) };
      const at = this.deps.now?.() ?? Date.now();
      let nextDiagnosisDoc = this.diagnosisDoc;
      if (!trimmed) {
        delete map[qid];
        nextDiagnosisDoc = removeDiagnosisFromDoc(nextDiagnosisDoc, qid);
      } else {
        map[qid] = { text: trimmed, at };
        const entry = createDiagnosisEntry(qid, { thought: trimmed }, at);
        nextDiagnosisDoc = appendDiagnosisToDoc(nextDiagnosisDoc, entry);
      }
      try {
        await this.deps.storage.save(key, map, token);
        this.wrongReflections = map;
        this.diagnosisDoc = nextDiagnosisDoc;
      } catch (e) {
        this.wrongReflections = previousReflections;
        this.diagnosisDoc = previousDiagnosisDoc;
        throw e;
      }
    });
    if (this.deps.syncQuestionStudyStateToBlock) {
      await this.deps.syncQuestionStudyStateToBlock(qid);
    }
  }

  async loadWrongReflection(qid: string): Promise<{ text: string; at: number } | null> {
    const v = (this.wrongReflections[qid] ?? null) as { text: string; at: number } | null;
    if (v) return v;
    const latest = findLatestDiagnosis(this.diagnosisDoc, qid);
    if (latest && latest.thought) {
      return { text: latest.thought, at: latest.at };
    }
    return null;
  }

  async saveWrongReason(qid: string, reason: "careless" | "unknown" | "trap"): Promise<void> {
    await this.deps.ensureTier2Loaded();
    this.deps.assertStorageWritable();
    await this.deps.storage.queueStorageWrite(WRONG_REASON_KEY, async (token) => {
      const map = { ...((await this.deps.storage.load<Record<string, { reason: string; at: number }>>(WRONG_REASON_KEY)) ?? {}) };
      const previous = this.wrongReasons;
      map[qid] = { reason, at: this.deps.now?.() ?? Date.now() };
      try {
        await this.deps.storage.save(WRONG_REASON_KEY, map, token);
        this.wrongReasons = new Map(Object.entries(map).map(([k, v]) => [k, v.reason as "careless" | "unknown" | "trap"]));
        this.deps.onInvalidate?.();
      } catch (e) {
        this.wrongReasons = previous;
        throw e;
      }
    });
    if (this.deps.syncQuestionStudyStateToBlock) {
      await this.deps.syncQuestionStudyStateToBlock(qid);
    }
  }

  async loadWrongReason(qid: string): Promise<string | undefined> {
    const map = await this.deps.storage.load<Record<string, { reason?: string }>>(WRONG_REASON_KEY);
    return map?.[qid]?.reason;
  }

  wrongReasonMap(): Map<string, "careless" | "unknown" | "trap"> {
    return new Map(this.wrongReasons);
  }

  async cleanupBankAuxData(qids: Set<string>): Promise<void> {
    if (!qids.size) return;
    try {
      await this.deps.storage.queueStorageWrite(WRONG_REASON_KEY, async (token) => {
        const reasons = await this.deps.storage.load<Record<string, unknown>>(WRONG_REASON_KEY);
        if (reasons) {
          let changed = false;
          for (const qid of qids) {
            if (qid in reasons) { delete reasons[qid]; changed = true; }
          }
          if (changed) {
            await this.deps.storage.save(WRONG_REASON_KEY, reasons, token);
            this.wrongReasons = new Map(Object.entries(reasons as Record<string, "careless" | "unknown" | "trap">));
          }
        }
      });
      await this.deps.storage.queueStorageWrite("wrongbook/reflections", async (token) => {
        const refs = await this.deps.storage.load<Record<string, unknown>>("wrongbook/reflections");
        if (refs) {
          let changed = false;
          for (const qid of qids) {
            if (qid in refs) { delete refs[qid]; changed = true; }
          }
          if (changed) {
            await this.deps.storage.save("wrongbook/reflections", refs, token);
            this.wrongReflections = refs as Record<string, { text: string; at: number }>;
          }
        }
      });
      await this.deps.storage.queueStorageWrite("wrongbook/overlays", async (token) => {
        const overlays = await this.deps.storage.load<Record<string, unknown>>("wrongbook/overlays");
        if (overlays) {
          let changed = false;
          for (const qid of qids) {
            if (qid in overlays) { delete overlays[qid]; changed = true; }
          }
          if (changed) {
            await this.deps.storage.save("wrongbook/overlays", overlays, token);
            this.wrongOverlay = new Map(Object.entries(overlays as any));
          }
        }
      });
    } catch {
      /* 辅助数据清理尽力而为 */
    }
  }
}
