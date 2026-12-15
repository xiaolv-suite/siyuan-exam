import {
  EXTERNAL_QUIZ_DRAFT_POOL_KEY,
  KNOWN_STORAGE_KEYS,
  MOCK_RUN_KEY,
  PENDING_RATING_KEY,
  SESSION_KEY,
} from "../constants";

type StorageKey = (typeof KNOWN_STORAGE_KEYS)[number];

// Preserve the v1 top-level fields and their existing domain-specific merge rules.
// Newer stores use the auxiliary section, keyed by exact storage key.
export const LEGACY_TRANSFER_FIELDS = {
  banks: "banks",
  "attempts/log": "attempts",
  "wrongbook/overlays": "wrongbookOverlays",
  "wrongbook/reasons": "wrongReasons",
  "wrongbook/reflections": "wrongReflections",
  "wrongbook/diagnosis": "wrongDiagnosis",
  revisions: "revisions",
  "actions/items": "actions",
  "mock/blueprint": "mockBlueprint",
  "mock/results": "mockResults",
  "ai/misdiagnosis": "misdiagnoses",
  "estimate/history": "estimateHistory",
  "import/mappings": "importMappings",
  "browse/smartViews": "smartViews",
  "materials/registry": "materials",
  "materials/notes": "materialNotes",
  "materials/qrefs": "materialLinks",
  "syllabus/tree": "syllabus",
  "kp/relations": "kpRelations",
  "checkin/bridge/sessions-v1": "sessionCheckin",
} as const satisfies Partial<Record<StorageKey, string>>;

type AuxiliaryKey = Exclude<StorageKey, keyof typeof LEGACY_TRANSFER_FIELDS>;
const auxiliaryShapes: Record<AuxiliaryKey, "object" | "list"> = {
  [MOCK_RUN_KEY]: "object",
  [SESSION_KEY]: "object",
  "ai/usage": "object",
  "ai/review-queue": "object",
  "ai/task-log": "list",
  "ai/explain-history": "object",
  "import/checkpoint": "object",
  "batchedit/last": "object",
  [PENDING_RATING_KEY]: "list",
  [EXTERNAL_QUIZ_DRAFT_POOL_KEY]: "list",
  "rubric/assessments": "object",
  "draft/manual": "object",
  "recite/active": "object",
  "plan/trace": "object",
  "checkin/bridge/pending": "object",
};

export const AUXILIARY_TRANSFER_KEYS = KNOWN_STORAGE_KEYS.filter((key): key is AuxiliaryKey =>
  Object.prototype.hasOwnProperty.call(auxiliaryShapes, key),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readAuxiliaryTransferEntries(raw: unknown): [AuxiliaryKey, unknown][] {
  if (raw === undefined) return []; // Legacy v1 archives have no auxiliary section.
  if (!isRecord(raw)) throw new Error("Invalid auxiliary backup section");

  const entries: [AuxiliaryKey, unknown][] = [];
  for (const key of AUXILIARY_TRANSFER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (value == null) continue; // A backup may never delete a local slot.
    if (!(auxiliaryShapes[key] === "list" ? Array.isArray(value) && value.every(isRecord) : isRecord(value))) {
      throw new Error(`Invalid auxiliary backup value: ${key}`);
    }
    entries.push([key, value]);
  }
  return entries;
}
