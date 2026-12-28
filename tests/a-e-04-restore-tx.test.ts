import { describe, expect, it, vi } from "vitest";
import { ExamApp } from "@/app";
import { MemoryStorage } from "@/core/attemptLog";

class FlakyStorage extends MemoryStorage {
  failKey = "";
  async save(key: string, value: unknown) {
    if (this.failKey && key === this.failKey) {
      this.failKey = "";
      throw new Error(`injected write failure: ${key}`);
    }
    return super.save(key, value);
  }
}

function makeApp(storage: MemoryStorage = new MemoryStorage()) {
  const app = new ExamApp({ client: { sql: async () => [], getRiffDecks: async () => [] } as never, storage });
  return { app, storage };
}

const seedPayload: Record<string, unknown> = {
  banks: [{ id: "b-old", name: "Old bank", createdAt: 1 }],
  attempts: {
    v: 2,
    events: [
      { eid: "e-old", qid: "q-old", ts: 1000, kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s-old" },
    ],
  },
  wrongbookOverlays: { q1: { status: "active" } },
  wrongReasons: { q1: "careless" },
  wrongReflections: { q1: [{ text: "old reflection" }] },
  wrongDiagnosis: { q1: { reason: "old diagnosis" } },
  actions: [{ id: "a-old", title: "Old action" }],
  mockResults: [{ id: "m-old", runId: "run-old", total: 1 }],
  mockBlueprint: { id: "bp-old" },
  misdiagnoses: { v: 1, items: [{ qid: "q1", text: "old misdiagnosis", at: 1 }] },
  syllabus: { v: 1, meta: { name: "old syllabus" }, roots: [], importedAt: 1 },
  kpRelations: { v: 1, relations: [] },
  materials: { v: 1, materials: [{ id: "mat-old", title: "Old material", kind: "pdf", locations: [], createdAt: 1 }] },
  materialNotes: { v: 1, notes: [] },
  materialLinks: { v: 1, refs: [] },
  smartViews: [{ id: "v-old" }],
  importMappings: [{ name: "map-old" }],
  estimateHistory: [{ at: 1, key: "k-old", percent: 50 }],
  revisions: { q1: [{ ts: 1, answer: "old" }] },
  auxiliary: {
    "ai/usage": { totalTokens: 10, totalCalls: 1 },
  },
};

const incomingPayload: Record<string, unknown> = {
  banks: [{ id: "b-new", name: "New bank", createdAt: 2 }],
  attempts: {
    v: 2,
    events: [
      { eid: "e-new", qid: "q-new", ts: 2000, kind: "practice", mode: "quick", verdict: "correct", myAnswer: "B", sessionId: "s-new" },
    ],
  },
  wrongbookOverlays: { q2: { status: "active" } },
  wrongReasons: { q2: "unknown" },
  wrongReflections: { q2: [{ text: "new reflection" }] },
  wrongDiagnosis: { q2: { reason: "new diagnosis" } },
  actions: [{ id: "a-new", title: "New action" }],
  mockResults: [{ id: "m-new", runId: "run-new", total: 2 }],
  mockBlueprint: { id: "bp-new" },
  misdiagnoses: { v: 1, items: [{ qid: "q2", text: "new misdiagnosis", at: 2 }] },
  syllabus: { v: 1, meta: { name: "new syllabus" }, roots: [], importedAt: 2 },
  kpRelations: { v: 1, relations: [] },
  materials: { v: 1, materials: [{ id: "mat-new", title: "New material", kind: "pdf", locations: [], createdAt: 2 }] },
  materialNotes: { v: 1, notes: [] },
  materialLinks: { v: 1, refs: [] },
  smartViews: [{ id: "v-new" }],
  importMappings: [{ name: "map-new" }],
  estimateHistory: [{ at: 2, key: "k-new", percent: 80 }],
  revisions: { q2: [{ ts: 2, answer: "new" }] },
  auxiliary: {
    "plan/trace": { date: "2026-12-28", planned: 5, done: 1, absentStreak: 0 },
  },
};

function snapshotStorage(storage: MemoryStorage): Record<string, unknown> {
  return Object.fromEntries([...storage.map.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function snapshotMemory(app: ExamApp): Record<string, unknown> {
  return JSON.parse(JSON.stringify({
    banks: app.banks,
    attempts: [...app.attempts.all()],
    misdiagnosisStore: app.misdiagnosisStore,
    syllabus: app.syllabus,
    kpRelations: app.kpRelations,
    materialsRegistry: app.materialsRegistry,
    materialNoteStore: app.materialNoteStore,
    materialLinkStore: app.materialLinkStore,
  }));
}

async function seeded(storage: MemoryStorage = new MemoryStorage()) {
  const { app } = makeApp(storage);
  expect(await app.restoreData(seedPayload)).toBe(true);
  return { app, storage, diskBefore: snapshotStorage(storage), memoryBefore: snapshotMemory(app) };
}

describe("A-E-04 restoreData transactionality", () => {
  it("late invalid payload leaves disk and in-memory state completely untouched", async () => {
    const { app, storage, diskBefore, memoryBefore } = await seeded();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const badPayload = {
        ...incomingPayload,
        misdiagnoses: "corrupted-string",
      };
      expect(await app.restoreData(badPayload)).toBe(false);
      expect(snapshotStorage(storage)).toEqual(diskBefore);
      expect(snapshotMemory(app)).toEqual(memoryBefore);
    } finally {
      log.mockRestore();
    }
  });

  it("rejects a newer-version section before writing anything", async () => {
    const { app, storage, diskBefore, memoryBefore } = await seeded();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const tooNewPayload = {
        ...incomingPayload,
        misdiagnoses: { v: 2, items: [] },
      };
      expect(await app.restoreData(tooNewPayload)).toBe(false);
      expect(snapshotStorage(storage)).toEqual(diskBefore);
      expect(snapshotMemory(app)).toEqual(memoryBefore);
    } finally {
      log.mockRestore();
    }
  });

  it("rolls back earlier writes and in-memory stores when a later write fails", async () => {
    const storage = new FlakyStorage();
    const { app, diskBefore, memoryBefore } = await seeded(storage);
    storage.failKey = "plan/trace";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await app.restoreData(incomingPayload)).toBe(false);
      expect(storage.failKey).toBe("");
      expect(snapshotStorage(storage)).toEqual(diskBefore);
      expect(snapshotMemory(app)).toEqual(memoryBefore);
    } finally {
      log.mockRestore();
    }
  });
});
