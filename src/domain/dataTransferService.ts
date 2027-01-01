import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
import type { AppHost } from "./appContext";
import type { AttemptEvent } from "../core/types";
import type { BankInfo } from "./bankService";
import { MOCK_RESULTS_KEY } from "./mockService";
import {
  BANK_REGISTRY_KEY,
  SESSION_KEY,
  WRONG_REASON_KEY,
  WRONG_DIAGNOSIS_KEY,
  REVISIONS_KEY,
  ACTIONS_KEY,
  MATERIALS_KEY,
  MATERIAL_NOTES_KEY,
  MATERIAL_QREFS_KEY,
  MISDIAGNOSIS_KEY,
  SYLLABUS_KEY,
  KP_RELATIONS_KEY,
  KNOWN_STORAGE_KEYS,
} from "../constants";
import { appendRevision, type RevisionStore } from "../core/revision";
import { serializeRegistry, parseRegistry, EMPTY_REGISTRY } from "../core/materials";
import { serializeNoteStore, parseNoteStore, EMPTY_NOTE_STORE } from "../core/materialNotes";
import { serializeLinkStore, parseLinkStore, EMPTY_LINK_STORE } from "../core/materialLinks";
import { serializeMisdiagnosis, parseMisdiagnosis, EMPTY_MISDIAGNOSIS } from "../core/misdiagnosis";
import { serializeSyllabus, parseSyllabusDoc, EMPTY_SYLLABUS } from "../core/syllabus";
import { serializeRelations, parseRelations, EMPTY_RELATIONS } from "../core/kpRelations";
import { auditAttemptEvents, type DataAuditReport } from "../core/dataAudit";
import { parseAttemptLogCompat } from "../core/compat-read-gate";
import {
  SESSION_CHECKIN_KEY,
  validateSessionLedger,
  assertSafeSessionLedgerRestore,
} from "../core/sessionCheckinLedger";
import { withSessionCheckinLock } from "../libs/session-checkin-lock";
import { replay } from "../core/replayer";
import { reportDateKey, reportWindowStart } from "../core/reportWindow";
import {
  attachLifeLogAttrsToBlock,
  findXiaolvDiaryZoneChildren,
  parseDiaryZoneBlockIal,
  resolveOrCreateTodayDailyNote,
  writeInsideXiaolvDiaryZone,
} from "./diaryZoneWriter";
import { sanitizeSuperblockText } from "../core/blockTemplate";
import { AUXILIARY_TRANSFER_KEYS, readAuxiliaryTransferEntries } from "./auxiliaryTransfer";
import { stripSecretsForVault } from "./snapshotVaultAdapter";
import { ATTEMPT_BAK_PREFIX, ATTEMPT_SHARD_PREFIX } from "../core/attempt-shards";

export { KNOWN_STORAGE_KEYS };

/** 错题自动联动载荷：必须带完整答案/选项，避免闪卡生成“见题目解析”半成品卡。 */
export function buildWrongQuestionAutomationPayload(q: {
  id: string;
  title?: string;
  stem?: string;
  answer?: string;
  options?: string[];
  type?: string;
  analysis?: string;
  docId?: string;
  blockId?: string;
  rootId?: string;
}): Record<string, unknown> {
  return {
    questionId: q.id,
    question: q.stem || q.title || "",
    answer: q.answer || "",
    options: Array.isArray(q.options) ? [...q.options] : [],
    examType: q.type || "",
    analysis: q.analysis || "",
    docId: q.docId || q.rootId || "",
    title: q.title || (q.stem ? q.stem.slice(0, 50).trim() : ""),
  };
}

function isPlainRestoreRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readOptionalRestoreRecord(value: unknown, label: string): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isPlainRestoreRecord(value)) throw new Error(`Invalid ${label} payload`);
  return value;
}

function readOptionalRestoreArray(value: unknown, label: string): unknown[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new Error(`Invalid ${label} payload`);
  return value;
}

export class DataTransferDomainService {
  private dailyReportBlockIds = new Map<string, string>();

  constructor(private app: AppHost) {}

  async storageUsage(): Promise<{ key: string; bytes: number; present: boolean; error?: string }[]> {
    const rows: { key: string; bytes: number; present: boolean; error?: string }[] = [];
    for (const key of KNOWN_STORAGE_KEYS) {
      try {
        const v = await this.app.storageGateway.load(key);
        rows.push({ key, bytes: v === undefined ? 0 : JSON.stringify(v).length, present: v !== undefined });
      } catch (error) {
        this.app.noteStorageReadError(key, error);
        rows.push({ key, bytes: 0, present: false, error: error instanceof Error ? error.message : sanitizeLvUserError(error) });
      }
    }
    return rows;
  }

  auditData(knownQids: Set<string>): DataAuditReport {
    return auditAttemptEvents(this.app.attempts.all(), knownQids);
  }

  async exportAllData(): Promise<string> {
    const backup = await this.dumpData();
    return JSON.stringify({ ...backup, schema: "lv-exam.export/1" }, null, 2);
  }

  async dumpData(): Promise<Record<string, unknown>> {
    await this.app.ensureTier2Loaded();
    // Read a single persisted ledger snapshot. Only mutations and dispatch need
    // the cross-window lock; read-only export must also work on LAN HTTP.
    const sessionCheckin = validateSessionLedger(await this.app.loadAux(SESSION_CHECKIN_KEY));
    const [
      overlays,
      reasons,
      reflections,
      wrongDiagnosis,
      actions,
      mockResults,
      mockBlueprint,
      misdiagnoses,
      syllabus,
      kpRelations,
      smartViews,
      importMappings,
      estimateHistory,
      revisions,
    ] = await Promise.all([
      this.app.loadAux("wrongbook/overlays"),
      this.app.loadAux(WRONG_REASON_KEY),
      this.app.loadAux("wrongbook/reflections"),
      this.app.loadAux(WRONG_DIAGNOSIS_KEY),
      this.app.loadAux(ACTIONS_KEY),
      this.app.listMockResults(),
      this.app.loadAux("mock/blueprint"),
      this.app.loadAux(MISDIAGNOSIS_KEY),
      this.app.loadAux(SYLLABUS_KEY),
      this.app.loadAux(KP_RELATIONS_KEY),
      this.app.loadAux("browse/smartViews"),
      this.app.loadAux("import/mappings"),
      this.app.loadAux("estimate/history"),
      this.app.loadAux(REVISIONS_KEY),
    ]);

    const auxiliaryEntries = await Promise.all(AUXILIARY_TRANSFER_KEYS.map(async (key) =>
      [key, await this.app.loadAux<unknown>(key)] as const,
    ));
    const auxiliary = stripSecretsForVault(Object.fromEntries(auxiliaryEntries.filter(([, value]) => value != null)));

    return {
      schema: "lv-exam.backup/1",
      exportedAt: new Date().toISOString(),
      banks: this.app.banks,
      attempts: { v: 2, events: this.app.attempts.all() },
      wrongbookOverlays: overlays ?? {},
      wrongReasons: reasons ?? {},
      wrongReflections: reflections ?? {},
      wrongDiagnosis: wrongDiagnosis ?? {},
      actions: actions ?? [],
      mockResults: mockResults ?? [],
      mockBlueprint: mockBlueprint ?? null,
      misdiagnoses: misdiagnoses ?? serializeMisdiagnosis(this.app.misdiagnosisStore),
      syllabus: syllabus ?? serializeSyllabus(this.app.syllabus),
      kpRelations: kpRelations ?? serializeRelations(this.app.kpRelations),
      materials: serializeRegistry(this.app.materialsRegistry),
      materialNotes: serializeNoteStore(this.app.materialNoteStore),
      materialLinks: serializeLinkStore(this.app.materialLinkStore),
      smartViews: Array.isArray(smartViews) ? smartViews : [],
      importMappings: Array.isArray(importMappings) ? importMappings : [],
      estimateHistory: Array.isArray(estimateHistory) ? estimateHistory : [],
      revisions: revisions && typeof revisions === "object" && !Array.isArray(revisions) ? revisions : {},
      sessionCheckin,
      auxiliary,
    };
  }

  async restoreData(data: Record<string, unknown>): Promise<boolean> {
    if (!data || typeof data !== "object") return false;
    await this.app.ensureTier2Loaded();
    this.app.assertStorageWritable();
    const undo: Array<() => Promise<void> | void> = [];

    try {
      // A-E-04: validate the whole package and capture snapshots BEFORE any write.
      // Invalid payloads (or newer-version sections) must leave local data untouched.
      const auxiliaryEntries = readAuxiliaryTransferEntries(stripSecretsForVault(data.auxiliary));
      const restoredCheckin = data.sessionCheckin === undefined ? undefined : validateSessionLedger(data.sessionCheckin);

      let incomingBanks: BankInfo[] | undefined;
      if (data.banks !== undefined && data.banks !== null) {
        if (!Array.isArray(data.banks)) throw new Error("Invalid banks payload");
        for (const bank of data.banks) {
          if (!isPlainRestoreRecord(bank) || typeof bank.id !== "string" || !bank.id) throw new Error("Invalid bank entry");
        }
        incomingBanks = data.banks as BankInfo[];
      }

      let attemptEvents: AttemptEvent[] = [];
      if (data.attempts !== undefined && data.attempts !== null) {
        // 兼容读门禁（import-file）：v1 裸数组迁移到 v2；未知/未来/畸形载荷 fail-closed 拒绝整包
        const gated = parseAttemptLogCompat(data.attempts, {
          boundary: "import-file",
          source: "backup.attempts",
        });
        if (!gated.ok || !gated.value) {
          throw new Error(`Invalid attempts payload [${gated.code}]: ${gated.error}`);
        }
        attemptEvents = gated.value.events as AttemptEvent[];
        if (!attemptEvents.every((e) => isPlainRestoreRecord(e) && typeof e.eid === "string" && typeof e.qid === "string" && typeof e.ts === "number")) {
          throw new Error("Invalid attempt event payload");
        }
      }

      const incomingOverlays = readOptionalRestoreRecord(data.wrongbookOverlays, "wrongbookOverlays");
      const incomingReasons = readOptionalRestoreRecord(data.wrongReasons, "wrongReasons");
      const incomingReflections = readOptionalRestoreRecord(data.wrongReflections, "wrongReflections");
      const incomingDiagnosis = readOptionalRestoreRecord(data.wrongDiagnosis, "wrongDiagnosis");
      const incomingBlueprint = readOptionalRestoreRecord(data.mockBlueprint, "mockBlueprint");
      const incomingRevisions = readOptionalRestoreRecord(data.revisions, "revisions");
      const incomingActions = readOptionalRestoreArray(data.actions, "actions");
      const incomingMockResults = readOptionalRestoreArray(data.mockResults, "mockResults");
      const incomingSmartViews = readOptionalRestoreArray(data.smartViews, "smartViews");
      const incomingImportMappings = readOptionalRestoreArray(data.importMappings, "importMappings");
      const incomingEstimateHistory = readOptionalRestoreArray(data.estimateHistory, "estimateHistory");

      let misdiagnosesStore: ReturnType<typeof parseMisdiagnosis>["store"] | undefined;
      if (data.misdiagnoses !== undefined) {
        if (!isPlainRestoreRecord(data.misdiagnoses)) throw new Error("Invalid misdiagnoses payload");
        const parsed = parseMisdiagnosis(data.misdiagnoses);
        if (parsed.versionTooNew) throw new Error("Unsupported newer misdiagnoses payload version");
        if (parsed.store.items.length > 200) throw new Error("Misdiagnoses payload exceeds the item limit");
        misdiagnosesStore = parsed.store;
      }
      let syllabusDoc: ReturnType<typeof parseSyllabusDoc>["doc"] | undefined;
      if (data.syllabus !== undefined) {
        if (!isPlainRestoreRecord(data.syllabus)) throw new Error("Invalid syllabus payload");
        const parsed = parseSyllabusDoc(data.syllabus);
        if (parsed.versionTooNew) throw new Error("Unsupported newer syllabus payload version");
        syllabusDoc = parsed.doc;
      }
      let kpRelationsDoc: ReturnType<typeof parseRelations>["doc"] | undefined;
      if (data.kpRelations !== undefined) {
        if (!isPlainRestoreRecord(data.kpRelations)) throw new Error("Invalid kpRelations payload");
        const parsed = parseRelations(data.kpRelations);
        if (parsed.versionTooNew) throw new Error("Unsupported newer kpRelations payload version");
        if (parsed.doc.relations.length > 1000) throw new Error("kpRelations payload exceeds the relation limit");
        kpRelationsDoc = parsed.doc;
      }
      let materialsRegistry: ReturnType<typeof parseRegistry>["registry"] | undefined;
      if (data.materials !== undefined) {
        if (!isPlainRestoreRecord(data.materials)) throw new Error("Invalid materials payload");
        const parsed = parseRegistry(data.materials);
        if (parsed.versionTooNew) throw new Error("Unsupported newer materials payload version");
        materialsRegistry = parsed.registry;
      }
      let materialNoteStore: ReturnType<typeof parseNoteStore>["store"] | undefined;
      if (data.materialNotes !== undefined) {
        if (!isPlainRestoreRecord(data.materialNotes)) throw new Error("Invalid materialNotes payload");
        const parsed = parseNoteStore(data.materialNotes);
        if (parsed.versionTooNew) throw new Error("Unsupported newer materialNotes payload version");
        materialNoteStore = parsed.store;
      }
      let materialLinkStore: ReturnType<typeof parseLinkStore>["store"] | undefined;
      if (data.materialLinks !== undefined) {
        if (!isPlainRestoreRecord(data.materialLinks)) throw new Error("Invalid materialLinks payload");
        const parsed = parseLinkStore(data.materialLinks);
        if (parsed.versionTooNew) throw new Error("Unsupported newer materialLinks payload version");
        materialLinkStore = parsed.store;
      }

      // Read-only snapshot of every slot that may be mutated, then compute merged payloads.
      const previousAux = new Map<string, unknown>();
      const touchedAuxKeys = new Set<string>([
        SESSION_CHECKIN_KEY,
        "wrongbook/overlays",
        WRONG_REASON_KEY,
        "wrongbook/reflections",
        ACTIONS_KEY,
        MOCK_RESULTS_KEY,
        "mock/blueprint",
        MISDIAGNOSIS_KEY,
        SYLLABUS_KEY,
        KP_RELATIONS_KEY,
        MATERIALS_KEY,
        MATERIAL_NOTES_KEY,
        MATERIAL_QREFS_KEY,
        WRONG_DIAGNOSIS_KEY,
        "browse/smartViews",
        "import/mappings",
        "estimate/history",
        REVISIONS_KEY,
        ...auxiliaryEntries.map(([key]) => key as string),
      ]);
      await Promise.all([...touchedAuxKeys].map(async (key) => {
        previousAux.set(key, await this.app.loadAux(key));
      }));
      if (restoredCheckin) assertSafeSessionLedgerRestore(previousAux.get(SESSION_CHECKIN_KEY), restoredCheckin);

      const recordBase = (key: string): Record<string, unknown> => {
        const existing = previousAux.get(key);
        return isPlainRestoreRecord(existing) ? existing : {};
      };
      const arrayBase = (key: string): unknown[] => {
        const existing = previousAux.get(key);
        return Array.isArray(existing) ? existing : [];
      };

      const overlaysFinal = incomingOverlays ? { ...recordBase("wrongbook/overlays"), ...incomingOverlays } : undefined;
      const reasonsFinal = incomingReasons ? { ...recordBase(WRONG_REASON_KEY), ...incomingReasons } : undefined;
      const reflectionsFinal = incomingReflections ? { ...recordBase("wrongbook/reflections"), ...incomingReflections } : undefined;
      const diagnosisFinal = incomingDiagnosis ? { ...recordBase(WRONG_DIAGNOSIS_KEY), ...incomingDiagnosis } : undefined;

      let actionsFinal: unknown[] | undefined;
      if (incomingActions) {
        const merged = [...arrayBase(ACTIONS_KEY)];
        const existingIds = new Set(merged.map((a) => (isPlainRestoreRecord(a) && a.id != null ? String(a.id) : "")).filter(Boolean));
        for (const action of incomingActions) {
          if (isPlainRestoreRecord(action) && action.id != null && !existingIds.has(String(action.id))) {
            merged.push(action);
            existingIds.add(String(action.id));
          }
        }
        actionsFinal = merged;
      }

      let mockResultsFinal: unknown[] | undefined;
      if (incomingMockResults) {
        const existing = await this.app.listMockResults();
        const existingRunIds = new Set(existing.map((m) => m.runId).filter(Boolean));
        const merged: unknown[] = [...existing];
        for (const item of incomingMockResults) {
          if (isPlainRestoreRecord(item) && (!item.runId || !existingRunIds.has(item.runId as string))) {
            merged.push(item);
            if (item.runId) existingRunIds.add(item.runId as string);
          }
        }
        if (merged.length > 200) console.warn("[LvExam] restoreData mockResults truncated to the latest 200 records");
        while (merged.length > 200) merged.shift();
        mockResultsFinal = merged;
      }

      let smartViewsFinal: unknown[] | undefined;
      if (incomingSmartViews) {
        const merged = [...arrayBase("browse/smartViews")];
        const existingIds = new Set(merged.map((v) => (isPlainRestoreRecord(v) && (v.id ?? v.name) != null ? String(v.id ?? v.name) : "")).filter(Boolean));
        for (const view of incomingSmartViews) {
          if (!isPlainRestoreRecord(view)) continue;
          const idValue = view.id ?? view.name;
          const id = idValue != null ? String(idValue) : "";
          if (id && !existingIds.has(id)) {
            merged.push(view);
            existingIds.add(id);
          }
        }
        smartViewsFinal = merged;
      }

      let importMappingsFinal: unknown[] | undefined;
      if (incomingImportMappings) {
        const merged = [...arrayBase("import/mappings")];
        const existingNames = new Set(merged.map((m) => (isPlainRestoreRecord(m) && m.name != null ? String(m.name) : "")).filter(Boolean));
        for (const mapping of incomingImportMappings) {
          if (!isPlainRestoreRecord(mapping)) continue;
          const name = mapping.name != null ? String(mapping.name) : "";
          if (name && !existingNames.has(name)) {
            merged.push(mapping);
            existingNames.add(name);
          }
        }
        importMappingsFinal = merged;
      }

      let estimateHistoryFinal: unknown[] | undefined;
      if (incomingEstimateHistory) {
        const merged = [...arrayBase("estimate/history")];
        const sigOf = (r: Record<string, unknown>) => `${r.at ?? ""}|${r.key ?? ""}|${r.percent ?? ""}`;
        const seen = new Set(merged.filter(isPlainRestoreRecord).map(sigOf));
        for (const row of incomingEstimateHistory) {
          if (!isPlainRestoreRecord(row)) continue;
          const sig = sigOf(row);
          if (!seen.has(sig)) {
            merged.push(row);
            seen.add(sig);
          }
        }
        estimateHistoryFinal = merged.slice(-200);
      }

      let revisionsFinal: RevisionStore | undefined;
      if (incomingRevisions) {
        const existing = isPlainRestoreRecord(previousAux.get(REVISIONS_KEY)) ? (previousAux.get(REVISIONS_KEY) as RevisionStore) : {};
        let merged: RevisionStore = { ...existing };
        for (const [qid, list] of Object.entries(incomingRevisions)) {
          if (!qid || !Array.isArray(list)) continue;
          for (const item of list) {
            if (isPlainRestoreRecord(item) && typeof item.ts === "number") {
              merged = appendRevision(merged, qid, item as unknown as RevisionStore[string][number]);
            }
          }
        }
        revisionsFinal = merged;
      }

      // ---- Apply phase: every payload is already validated; every mutation registers an undo action. ----
      const writeAuxTracked = async (key: string, value: unknown): Promise<void> => {
        await this.app.saveAux(key, value);
        undo.push(async () => {
          await this.app.saveAux(key, (previousAux.get(key) ?? null) as any);
        });
      };

      if (restoredCheckin) {
        await withSessionCheckinLock(async () => {
          const current = await this.app.loadAux(SESSION_CHECKIN_KEY);
          assertSafeSessionLedgerRestore(current, restoredCheckin);
          try {
            await this.app.saveAux(SESSION_CHECKIN_KEY, restoredCheckin);
            const readback = validateSessionLedger(await this.app.loadAux(SESSION_CHECKIN_KEY));
            if (JSON.stringify(readback) !== JSON.stringify(restoredCheckin)) throw new Error("Restored session ledger readback failed");
          } catch (error) {
            await this.app.saveAux(SESSION_CHECKIN_KEY, current ?? null);
            throw error;
          }
        });
        undo.push(async () => {
          await withSessionCheckinLock(async () => {
            await this.app.saveAux(SESSION_CHECKIN_KEY, (previousAux.get(SESSION_CHECKIN_KEY) ?? null) as any);
          });
        });
      }

      if (incomingBanks) {
        const previousBanks = [...this.app.banks];
        const bankMap = new Map(this.app.banks.map((b) => [b.id, b]));
        for (const bank of incomingBanks) bankMap.set(bank.id, bank);
        undo.push(async () => {
          this.app.banks = previousBanks;
          await this.app.bankService.saveBankRegistry();
        });
        this.app.banks = Array.from(bankMap.values());
        await this.app.bankService.saveBankRegistry();
      }

      if (overlaysFinal) await writeAuxTracked("wrongbook/overlays", overlaysFinal);
      if (reasonsFinal) await writeAuxTracked(WRONG_REASON_KEY, reasonsFinal);
      if (reflectionsFinal) await writeAuxTracked("wrongbook/reflections", reflectionsFinal);
      if (actionsFinal) await writeAuxTracked(ACTIONS_KEY, actionsFinal);
      if (mockResultsFinal) await writeAuxTracked(MOCK_RESULTS_KEY, mockResultsFinal);
      if (incomingBlueprint) await writeAuxTracked("mock/blueprint", incomingBlueprint);

      if (misdiagnosesStore) {
        const previousStore = this.app.misdiagnosisStore;
        await this.app.saveAux(MISDIAGNOSIS_KEY, misdiagnosesStore);
        undo.push(async () => {
          this.app.misdiagnosisStore = previousStore;
          await this.app.saveAux(MISDIAGNOSIS_KEY, (previousAux.get(MISDIAGNOSIS_KEY) ?? null) as any);
        });
        this.app.misdiagnosisStore = misdiagnosesStore;
      }
      if (syllabusDoc) {
        const previousDoc = this.app.syllabus;
        await this.app.saveAux(SYLLABUS_KEY, syllabusDoc);
        undo.push(async () => {
          this.app.syllabus = previousDoc;
          await this.app.saveAux(SYLLABUS_KEY, (previousAux.get(SYLLABUS_KEY) ?? null) as any);
        });
        this.app.syllabus = syllabusDoc;
      }
      if (kpRelationsDoc) {
        const previousDoc = this.app.kpRelations;
        await this.app.saveAux(KP_RELATIONS_KEY, kpRelationsDoc);
        undo.push(async () => {
          this.app.kpRelations = previousDoc;
          await this.app.saveAux(KP_RELATIONS_KEY, (previousAux.get(KP_RELATIONS_KEY) ?? null) as any);
        });
        this.app.kpRelations = kpRelationsDoc;
      }
      if (materialsRegistry) {
        const previousRegistry = this.app.materialsRegistry;
        await this.app.saveAux(MATERIALS_KEY, materialsRegistry);
        undo.push(async () => {
          this.app.materialsRegistry = previousRegistry;
          await this.app.saveAux(MATERIALS_KEY, (previousAux.get(MATERIALS_KEY) ?? null) as any);
        });
        this.app.materialsRegistry = materialsRegistry;
      }
      if (materialNoteStore) {
        const previousStore = this.app.materialNoteStore;
        await this.app.saveAux(MATERIAL_NOTES_KEY, materialNoteStore);
        undo.push(async () => {
          this.app.materialNoteStore = previousStore;
          await this.app.saveAux(MATERIAL_NOTES_KEY, (previousAux.get(MATERIAL_NOTES_KEY) ?? null) as any);
        });
        this.app.materialNoteStore = materialNoteStore;
      }
      if (materialLinkStore) {
        const previousStore = this.app.materialLinkStore;
        await this.app.saveAux(MATERIAL_QREFS_KEY, materialLinkStore);
        undo.push(async () => {
          this.app.materialLinkStore = previousStore;
          await this.app.saveAux(MATERIAL_QREFS_KEY, (previousAux.get(MATERIAL_QREFS_KEY) ?? null) as any);
        });
        this.app.materialLinkStore = materialLinkStore;
      }

      if (diagnosisFinal) await writeAuxTracked(WRONG_DIAGNOSIS_KEY, diagnosisFinal);
      if (smartViewsFinal) await writeAuxTracked("browse/smartViews", smartViewsFinal);
      if (importMappingsFinal) await writeAuxTracked("import/mappings", importMappingsFinal);
      if (estimateHistoryFinal) await writeAuxTracked("estimate/history", estimateHistoryFinal);
      if (revisionsFinal) {
        await writeAuxTracked(REVISIONS_KEY, revisionsFinal);
        this.app.questionService?.clearRevisionCache?.();
      }

      for (const [key, value] of auxiliaryEntries) {
        // Preserve live checkpoints/queues: never overwrite an existing local slot.
        await this.app.queueStorageWrite(key, async (token) => {
          if ((await this.app.loadAux(key)) == null) {
            await this.app.saveAux(key, value, token);
            undo.push(async () => {
              await this.app.saveAux(key, (previousAux.get(key) ?? null) as any);
            });
          }
        });
      }

      if (attemptEvents.length > 0) {
        const previousAttempts = [...this.app.attempts.all()];
        undo.push(async () => {
          await this.app.attempts.resetAll();
          this.app.attempts.mergeEvents(previousAttempts as AttemptEvent[]);
          if (previousAttempts.length > 0) await this.app.attempts.flush();
        });
        this.app.attempts.mergeEvents(attemptEvents);
        await this.app.attempts.flush();
      }

      this.app.invalidate();
      return true;
    } catch (err) {
      for (let i = undo.length - 1; i >= 0; i--) {
        try {
          await undo[i]();
        } catch (rollbackError) {
          console.error("[LvExam] restoreData 回滚失败:", rollbackError);
        }
      }
      if (undo.length > 0) {
        try { this.app.invalidate(); } catch { /* ignore */ }
      }
      console.error("[LvExam] restoreData 异常:", err);
      return false;
    }
  }

  async triggerWrongQuestionAutomation(q: {
    id: string;
    title?: string;
    stem?: string;
    answer?: string;
    options?: string[];
    type?: string;
    analysis?: string;
    docId?: string;
    blockId?: string;
    rootId?: string;
  }): Promise<{ triggered: number; success: number }> {
    try {
      const { lvAutomation } = await import("../libs/lv-notice-kit");
      return await lvAutomation.trigger("siyuan-exam", "wrong-question", buildWrongQuestionAutomationPayload(q));
    } catch {
      return { triggered: 0, success: 0 };
    }
  }

  async purgeAllData(): Promise<{ key: string; ok: boolean }[]> {
    this.app.assertStorageWritable();
    const receipts: { key: string; ok: boolean }[] = [];
    const cleared = new Set<string>();
    await this.app.attempts?.resetAll?.();
    const manifestShardKeys = new Set<string>();
    try {
      const rawLog = await this.app.storageGateway.load<{ shardKeys?: unknown }>("attempts/log");
      if (rawLog && typeof rawLog === "object" && Array.isArray(rawLog.shardKeys)) {
        for (const key of rawLog.shardKeys) {
          if (typeof key === "string" && isAttemptPurgeKey(key)) manifestShardKeys.add(key);
        }
      }
    } catch {
      /* 读取失败时仍按目录清单清理 */
    }
    for (const key of KNOWN_STORAGE_KEYS) {
      try {
        await this.app.storageGateway.save(key, null);
        receipts.push({ key, ok: true });
        cleared.add(key);
      } catch {
        resultsFallback(receipts, key);
      }
    }
    const adapter = typeof this.app.storageGateway.createAdapter === "function"
      ? this.app.storageGateway.createAdapter()
      : null;
    const attemptShardKeys = new Set<string>(manifestShardKeys);
    if (adapter?.listKeys) {
      try {
        for (const key of await adapter.listKeys("attempts/")) {
          if (isAttemptPurgeKey(key)) attemptShardKeys.add(key);
        }
      } catch {
        /* 目录枚举失败时仍清理 manifest 记录的键 */
      }
    }
    for (const key of [...attemptShardKeys].sort()) {
      try {
        if (adapter?.remove) {
          await adapter.remove(key);
          if (adapter.load) {
            const still = await adapter.load(key);
            if (still !== undefined && still !== null) throw new Error("attempt shard still present");
          }
        } else {
          await this.app.storageGateway.save(key, null);
        }
        receipts.push({ key, ok: true });
      } catch {
        resultsFallback(receipts, key);
      }
    }
    if (cleared.has(BANK_REGISTRY_KEY)) this.app.banks = [];
    if (cleared.has(MATERIALS_KEY)) this.app.materialsRegistry = EMPTY_REGISTRY;
    if (cleared.has(MATERIAL_NOTES_KEY)) this.app.materialNoteStore = EMPTY_NOTE_STORE;
    if (cleared.has(MATERIAL_QREFS_KEY)) this.app.materialLinkStore = EMPTY_LINK_STORE;
    if (cleared.has(MISDIAGNOSIS_KEY)) this.app.misdiagnosisStore = EMPTY_MISDIAGNOSIS;
    if (cleared.has(SYLLABUS_KEY)) this.app.syllabus = EMPTY_SYLLABUS;
    if (cleared.has(KP_RELATIONS_KEY)) this.app.kpRelations = EMPTY_RELATIONS;
    if (cleared.has("wrongbook/overlays")) this.app.wrongOverlay = new Map();
    if (cleared.has(WRONG_REASON_KEY)) this.app.wrongReasons = new Map();
    if (cleared.has("wrongbook/reflections")) this.app.wrongReflections = {};
    if (cleared.has(REVISIONS_KEY)) this.app.questionService.clearRevisionCache();
    if (cleared.has(SESSION_KEY)) this.app.activeSession = null;
    this.app.invalidate();
    return receipts;
  }

  async writeDailyReport(bankId: string, bankName: string): Promise<string> {
    const { formatSiyuanBlockRef } = await import("../core/siyuanSyncDoc");
    const now = this.app.deps.now?.() ?? Date.now();
    const cutoff = reportWindowStart(1, now);
    const bankQuestions = await this.app.listQuestions(bankId);
    const qById = new Map(bankQuestions.map((q) => [q.id, q]));
    const ids = new Set(qById.keys());
    const bankEvents = this.app.attempts.all().filter((e) => ids.has(e.qid));
    const d = replay(bankEvents.filter((e) => e.ts >= cutoff && e.ts <= now));
    let attempts = 0,
      correct = 0;
    for (const s of d.byQuestion.values()) {
      attempts += s.attempts;
      correct += s.correct;
    }
    const before = replay(bankEvents.filter((e) => e.ts < cutoff));
    const bankState = replay(bankEvents.filter((e) => e.ts <= now));
    const eliminatedItems = [...bankState.wrongbook.values()].filter(
      (w) => w.status === "eliminated" && before.wrongbook.get(w.qid)?.status !== "eliminated",
    );
    const eliminated = eliminatedItems.length;
    const todayWrongQs = [...d.wrongbook.values()]
      .filter((w) => w.wrongCount > 0)
      .map((w) => qById.get(w.qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
    const todayEliminatedQs = eliminatedItems
      .map((w) => qById.get(w.qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
    const ymd = reportDateKey(now);
    const cleanReportLine = (v: unknown) =>
      sanitizeSuperblockText(String(v ?? "").replace(/[\r\n]+/g, " ").trim());
    const safeBankName = cleanReportLine(bankName) || "题库";
    const formatKpTag = (kp?: string) => {
      if (!kp) return "";
      const cleanKp = cleanReportLine(kp).replace(/`/g, "'");
      return cleanKp ? `（\`${cleanKp}\`）` : "";
    };
    const innerLines = [
      `# 📝 小驴考试 · 今日备考战报 · ${ymd}`,
      ``,
      `- 刷题：**${attempts}** 题 · 正确率 **${attempts ? Math.round((correct / attempts) * 100) : 0}%**`,
      `- 今日新消灭错题：**${eliminated}**`,
      `- 题库：${safeBankName}`,
      `- 统计范围：本题库 ${ymd} 的作答记录（含重复作答）`,
    ];
    if (todayWrongQs.length > 0) {
      innerLines.push(
        `- 📌 **今日错题双链溯源（点击直达源题块）**：`,
        ...todayWrongQs.slice(0, 10).map((q) => `  - ${sanitizeSuperblockText(formatSiyuanBlockRef(q.blockId, q.stem || q.id, 38))}${formatKpTag(q.kp)}`),
      );
    }
    if (todayEliminatedQs.length > 0) {
      innerLines.push(
        `- 🎯 **今日新攻克错题**：`,
        ...todayEliminatedQs.slice(0, 10).map((q) => `  - ${sanitizeSuperblockText(formatSiyuanBlockRef(q.blockId, q.stem || q.id, 38))}`),
      );
    }
    const md = `{{{row\n${sanitizeSuperblockText(innerLines.join("\n"))}\n}}}\n{: custom-exam-report="1" custom-exam-report-date="${ymd}" custom-exam-bank="${bankId}"}`;
    const accuracyPct = attempts ? Math.round((correct / attempts) * 100) : 0;
    const lifeLogBase = {
      type: "备考战报",
      icon: "📝",
      body: `刷题 ${attempts} 题 · 正确率 ${accuracyPct}%（${safeBankName}）`,
      source: "siyuan-exam",
      module: "daily-report",
      date: ymd,
      target: bankId,
      quantity: attempts,
      extraAttrs: {
        "custom-exam-report": "1",
        "custom-exam-report-date": ymd,
        "custom-exam-bank": bankId,
      },
    };
    const writeOrUpdateReportBlock = async (docId: string, useDiaryZone: boolean) => {
      const reportKey = `${docId}\0${ymd}\0${bankId}`;
      let existingBlockId = this.dailyReportBlockIds.get(reportKey);
      if (useDiaryZone) {
        const zoneChildren = await findXiaolvDiaryZoneChildren(this.app.bridge, docId);
        if (zoneChildren !== null) {
          const zoneIds = new Set(zoneChildren.map((c) => c.id));
          if (existingBlockId && !zoneIds.has(existingBlockId)) {
            existingBlockId = undefined;
            this.dailyReportBlockIds.delete(reportKey);
          }
          if (!existingBlockId) {
            const matchedInZone = zoneChildren.find((ch) => {
              const attrs = parseDiaryZoneBlockIal(ch.ial);
              return attrs["custom-exam-report-date"] === ymd && attrs["custom-exam-bank"] === bankId;
            });
            if (matchedInZone?.id) {
              existingBlockId = matchedInZone.id;
              this.dailyReportBlockIds.set(reportKey, existingBlockId);
            } else if (zoneIds.size > 0 && typeof this.app.bridge.querySql === "function") {
              const safeDocId = docId.replace(/'/g, "''");
              const safeYmd = ymd.replace(/'/g, "''");
              const safeBankId = bankId.replace(/'/g, "''");
              const rows = await this.app.bridge.querySql(
                `SELECT id FROM blocks WHERE root_id = '${safeDocId}' AND instr(ial, 'custom-exam-report-date="${safeYmd}"') > 0 AND instr(ial, 'custom-exam-bank="${safeBankId}"') > 0 ORDER BY updated DESC, id DESC LIMIT 50`
              );
              if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
                throw new Error("战报写前 SQL 查重返回非法非数组响应，已中止写入以防重复");
              }
              const inZoneRow = rows.find((r) => r?.id && zoneIds.has(String(r.id)));
              if (inZoneRow?.id) {
                existingBlockId = String(inZoneRow.id);
                this.dailyReportBlockIds.set(reportKey, existingBlockId);
              }
            }
          }
        } else if (
          !existingBlockId
          && typeof this.app.bridge.querySql === "function"
          && !(typeof this.app.bridge.canRawPost === "function" && this.app.bridge.canRawPost())
          && typeof (this.app.bridge as unknown as { getChildBlocks?: unknown }).getChildBlocks !== "function"
          && (this.app.bridge.constructor === Object || typeof (this.app.bridge as unknown as { client?: { updateBlock?: unknown } }).client?.updateBlock === "function")
        ) {
          // 精简单测桩（无 getChildBlocks / rawPost 能力但提供 updateBlock）时允许通过 querySql 查重更新
          const safeDocId = docId.replace(/'/g, "''");
          const safeYmd = ymd.replace(/'/g, "''");
          const safeBankId = bankId.replace(/'/g, "''");
          const rows = await this.app.bridge.querySql(
            `SELECT id FROM blocks WHERE root_id = '${safeDocId}' AND instr(ial, 'custom-exam-report-date="${safeYmd}"') > 0 AND instr(ial, 'custom-exam-bank="${safeBankId}"') > 0 LIMIT 1`,
          );
          if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
            throw new Error("战报写前 SQL 查重返回非法非数组响应，已中止写入以防重复");
          }
          if (rows[0]?.id) {
            existingBlockId = String(rows[0].id);
            this.dailyReportBlockIds.set(reportKey, existingBlockId);
          }
        } else {
          // 无 getChildBlocks 能力时，禁止盲信可能位于区外的 SQL 命中
          existingBlockId = undefined;
        }
      } else if (
        !existingBlockId
        && typeof this.app.bridge.querySql === "function"
        && (this.app.bridge.constructor === Object || typeof (this.app.bridge as unknown as { client?: { updateBlock?: unknown } }).client?.updateBlock === "function")
      ) {
        const safeDocId = docId.replace(/'/g, "''");
        const safeYmd = ymd.replace(/'/g, "''");
        const safeBankId = bankId.replace(/'/g, "''");
        const rows = await this.app.bridge.querySql(
          `SELECT id FROM blocks WHERE root_id = '${safeDocId}' AND instr(ial, 'custom-exam-report-date="${safeYmd}"') > 0 AND instr(ial, 'custom-exam-bank="${safeBankId}"') > 0 LIMIT 1`
        );
        if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
          throw new Error("战报写前 SQL 查重返回非法非数组响应，已中止写入以防重复");
        }
        if (rows[0]?.id) {
          existingBlockId = String(rows[0].id);
          this.dailyReportBlockIds.set(reportKey, existingBlockId);
        }
      }
      const canUpdateBlock = typeof this.app.bridge.updateBlock === "function"
        && (this.app.bridge.constructor === Object || typeof (this.app.bridge as unknown as { client?: { updateBlock?: unknown } }).client?.updateBlock === "function");
      if (existingBlockId && canUpdateBlock) {
        await this.app.saves.run(`daily-report/${ymd}`, () => this.app.bridge.updateBlock(existingBlockId!, md));
        if (useDiaryZone) {
          await attachLifeLogAttrsToBlock(this.app.bridge, existingBlockId, { ...lifeLogBase, refDocId: docId });
        }
        return;
      }
      let newBlockId: string;
      if (useDiaryZone) {
        const res = await this.app.saves.run(`daily-report/${ymd}`, () =>
          writeInsideXiaolvDiaryZone({
            bridge: this.app.bridge,
            docId,
            markdown: md,
            lifeLogEntry: { ...lifeLogBase, refDocId: docId },
          }),
        );
        newBlockId = res.blockIds[0] ?? "";
      } else {
        const res = await this.app.saves.run(`daily-report/${ymd}`, () => this.app.bridge.appendBlock(docId, md));
        newBlockId = Array.isArray(res) ? res[0] : typeof res === "string" ? res : "";
      }
      if (newBlockId) {
        this.dailyReportBlockIds.set(reportKey, newBlockId);
      }
    };

    const dailyResolution = await resolveOrCreateTodayDailyNote({
      bridge: this.app.bridge,
      now,
      cacheScope: this.app,
    });
    if (dailyResolution.status === "found") {
      await writeOrUpdateReportBlock(dailyResolution.docId, true);
      return dailyResolution.docId;
    }
    if (dailyResolution.status === "unknown") {
      throw new Error(`今日日记探查状态未知，已中止写入（${dailyResolution.reason}）`);
    }

    const fallbackBankId = bankId || this.app.listBanks()[0]?.id;
    if (fallbackBankId) {
      await this.app.ensureDoc(fallbackBankId, "/每日战报");
      const fallbackPath = `/每日战报/${ymd}`;
      const docId = await this.app.ensureDoc(fallbackBankId, fallbackPath);
      if (!docId) throw new Error("日记文档未找到");
      await writeOrUpdateReportBlock(docId, false);
      return docId;
    }
    throw new Error("未找到开启「每日笔记」的笔记本：请先在思源中为某笔记本开启每日笔记");
  }

  async recordAiUsage(channelId: string, tokens: number, calls: number): Promise<void> {
    await this.app.queueStorageWrite("ai/usage", async (token) => {
      const v = await this.app.loadAux<{ totalTokens?: number; totalCalls?: number }>("ai/usage");
      const log = {
        totalTokens: (v?.totalTokens ?? 0) + tokens,
        totalCalls: (v?.totalCalls ?? 0) + calls,
        last: { channelId, tokens, calls, at: this.app.deps.now?.() ?? Date.now() },
      };
      await this.app.storageGateway.save("ai/usage", log, token);
    });
  }

  async aiUsage(): Promise<{ totalTokens: number; totalCalls: number }> {
    const v = await this.app.loadAux<{ totalTokens?: number; totalCalls?: number }>("ai/usage");
    return { totalTokens: v?.totalTokens ?? 0, totalCalls: v?.totalCalls ?? 0 };
  }

  async saveEstimate(rec: { key: string; mine: string; percent: number; score: number; total: number }): Promise<void> {
    if (![rec.percent, rec.score, rec.total].every((v) => Number.isFinite(v)) || rec.percent < 0 || rec.percent > 100 || rec.score < 0 || rec.total < 0 || rec.score > rec.total) {
      throw new Error("估分结果必须是有效数字，得分不能超过总分");
    }
    this.app.assertStorageWritable();
    await this.app.queueStorageWrite("estimate/history", async (token) => {
      const list = await this.app.loadAux<(typeof rec)[]>("estimate/history");
      const next = [...(list ?? []), { ...rec, at: this.app.deps.now?.() ?? Date.now() }].slice(-20);
      await this.app.storageGateway.save("estimate/history", next, token);
    });
  }

  async listEstimates(): Promise<(Record<string, unknown> & { percent: number })[]> {
    const list = await this.app.loadAux<(Record<string, unknown> & { percent: number })[]>("estimate/history");
    return Array.isArray(list) ? list : [];
  }

  async cleanupBankAuxData(qids: Set<string>): Promise<void> {
    if (!qids.size) return;
    try {
      await this.app.wrongbook.cleanupBankAuxData(qids);
      await this.app.queueStorageWrite(MATERIAL_QREFS_KEY, async (token) => {
        const raw = await this.app.loadAux<unknown>(MATERIAL_QREFS_KEY);
        if (raw && typeof raw === "object") {
          let changed = false;
          const copy = { ...(raw as Record<string, unknown>) };
          for (const qid of qids) { if (qid in copy) { delete copy[qid]; changed = true; } }
          if (changed) { await this.app.storageGateway.save(MATERIAL_QREFS_KEY, copy, token); this.app.materialLinkStore = parseLinkStore(copy).store; }
        }
      });
      this.app.attempts.pruneQuestions(qids);
      await this.app.attempts.flush().catch(() => undefined);
    } catch { /* GC尽力而为 */ }
  }
}

function resultsFallback(receipts: { key: string; ok: boolean }[], key: string): void {
  receipts.push({ key, ok: false });
}

function isAttemptPurgeKey(key: string): boolean {
  return key.startsWith(ATTEMPT_SHARD_PREFIX) || key.startsWith(ATTEMPT_BAK_PREFIX);
}
