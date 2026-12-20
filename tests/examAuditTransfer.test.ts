import { describe, expect, it, vi } from "vitest";
import { ExamApp } from "@/app";
import { KNOWN_STORAGE_KEYS } from "@/constants";
import { MemoryStorage } from "@/core/attemptLog";
import { AUXILIARY_TRANSFER_KEYS, LEGACY_TRANSFER_FIELDS } from "@/domain/auxiliaryTransfer";
import { countExamSnapshotRecords } from "@/domain/snapshotVaultAdapter";

const auxiliary = {
  "mock/run": { v: 1, runId: "run-1", qids: ["q1"], cursor: 0 },
  "session/active": { id: "session-1", mode: "single", qids: ["q1"], drafts: { q1: "A" } },
  "ai/usage": { totalTokens: 100, totalCalls: 1 },
  "ai/review-queue": { queue: [{ id: "q1" }], rejected: [], duplicates: 0, bankId: "b1" },
  "ai/task-log": [{ qid: "q1", at: 1, messages: [] }],
  "ai/explain-history": { q1: [{ role: "assistant", content: "Sample explanation" }] },
  "import/checkpoint": { v: 1, batch: "batch-1", bankId: "b1", pendingQuestions: [], confirmedIds: [], docs: [] },
  "batchedit/last": { changes: [{ qid: "q1" }], bankId: "b1", at: 1 },
  "riff/pending-ratings": [{ sessionId: "session-1", qid: "q1", requestedAt: 1 }],
  "external/quiz-draft-pool": [{ text: "Sample question", queuedAt: 1 }],
  "rubric/assessments": { q1: { qid: "q1", finalScore: 8, fullScore: 10 } },
  "draft/manual": { v: 1, type: "short", stem: "草稿题干", answer: "草稿答案", at: 1 },
  "recite/active": {
    v: 1,
    bankId: "b1",
    qids: ["q1"],
    cursor: 0,
    revealed: false,
    done: false,
    hint: 0,
    ratings: [],
    sessionId: "s-recite-1",
    updatedAt: 1,
  },
  "plan/trace": { date: "2026-12-15", planned: 10, done: 3, absentStreak: 0 },
  "checkin/bridge/pending": {
    itemId: "item-1",
    value: 12,
    unit: "题",
    source: "api",
    externalRef: "exam:item-1:2026-12-16",
    occurredAt: "2026-12-16T01:00:00.000Z",
  },
};

function makeApp() {
  const storage = new MemoryStorage();
  const app = new ExamApp({ client: { sql: async () => [] } as never, storage });
  return { app, storage };
}

describe("exam transfer coverage", () => {
  it("round-trips auxiliary data in both v1 envelopes and preserves all legacy fields", async () => {
    expect([...Object.keys(LEGACY_TRANSFER_FIELDS), ...AUXILIARY_TRANSFER_KEYS].sort()).toEqual([...KNOWN_STORAGE_KEYS].sort());
    expect([...AUXILIARY_TRANSFER_KEYS].sort()).toEqual(Object.keys(auxiliary).sort());
    const { app, storage } = makeApp();
    for (const [key, value] of Object.entries(auxiliary)) await storage.save(key, value);
    await storage.save("wrongbook/reflections", { q1: [{ text: "Reflect" }] });
    await storage.save("revisions", { q1: [{ ts: 1, stem: "Original" }] });
    await storage.save("setting", { apiKey: "credential-not-for-transfer" });

    for (const [schema, archived] of [
      ["lv-exam.backup/1", await app.dumpData()],
      ["lv-exam.export/1", JSON.parse(await app.exportAllData()) as Record<string, unknown>],
    ] as const) {
      expect(archived.schema).toBe(schema);
      expect(archived.auxiliary).toEqual(auxiliary);
      expect(Object.keys(archived)).toEqual(expect.arrayContaining(Object.values(LEGACY_TRANSFER_FIELDS)));
      expect(JSON.stringify(archived)).not.toContain("credential-not-for-transfer");
      const restored = makeApp();
      expect(await restored.app.restoreData(archived)).toBe(true);
      for (const [key, value] of Object.entries(auxiliary)) expect(await restored.storage.load(key)).toEqual(value);
      expect(await restored.storage.load("wrongbook/reflections")).toEqual(archived.wrongReflections);
      expect(await restored.storage.load("revisions")).toEqual(archived.revisions);
    }
    expect(countExamSnapshotRecords({ auxiliary })).toBe(Object.keys(auxiliary).length);
  });

  it("preserves local checkpoints/queues, ignores non-allowlisted keys, and accepts legacy archives", async () => {
    const { app, storage } = makeApp();
    const existing = { id: "new-local-session", qids: ["q2"] };
    await storage.save("session/active", existing);
    await storage.save("riff/pending-ratings", []);
    expect(await app.restoreData({ auxiliary: { ...auxiliary, setting: { unexpected: true }, "wrongbook/reflections": { bad: true } } })).toBe(true);
    expect(await storage.load("session/active")).toEqual(existing);
    expect(await storage.load("riff/pending-ratings")).toEqual([]);
    expect(await storage.load("setting")).toBeUndefined();
    expect(await storage.load("wrongbook/reflections")).toBeUndefined();
    expect(await app.restoreData({ wrongReflections: { q2: [] } })).toBe(true);
    expect(await storage.load("wrongbook/reflections")).toEqual({ q2: [] });
  });

  it("rejects malformed auxiliary values before writes and preserves nested fields losslessly (KIT-02)", async () => {
    const { app, storage } = makeApp();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await app.restoreData({ wrongReflections: { q1: [] }, auxiliary: { "ai/task-log": {} } })).toBe(false);
    } finally {
      log.mockRestore();
    }
    expect(await storage.load("wrongbook/reflections")).toBeUndefined();
    await storage.save("ai/review-queue", { queue: [], nested: { apiKey: "credential-not-for-transfer" } });
    expect(JSON.stringify(await app.dumpData())).toContain("credential-not-for-transfer");
    expect(await storage.load("ai/review-queue")).toMatchObject({ nested: { apiKey: "credential-not-for-transfer" } });
    const dumped = await app.dumpData();
    expect((dumped.auxiliary as Record<string, any>)["ai/review-queue"].nested.apiKey).toBe("credential-not-for-transfer");
  });
});
