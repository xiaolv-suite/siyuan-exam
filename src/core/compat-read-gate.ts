/**
 * 小驴考试 · 持久化边界兼容读门禁（四原语第二批 · kit #99）
 *
 * 主持久化边界：attempts/log（含备份/快照恢复 attempts 载荷）。
 * - v1：≤0.6.0-dev 第五批的裸事件数组（旧 AttemptLog.flush 直接保存 this.events）；
 * - v2：当前 { v, events } 信封（DATA_SCHEMA_VERSION = 2）。
 * 通过 @/libs/core/lv-boundary-schema 的 compatVersions=[1] + migrate 串行迁移；
 * 未知版本、未来版本、非法 JSON、畸形信封一律 fail-closed（隔离/报错）。
 *
 * 历史依据：git v0.5.1 src/core/attemptLog.ts flush() 写 `this.events` 裸数组；
 * commit 5b46d9dd7（v0.6.0）引入 migrateAttemptLog / DATA_SCHEMA_VERSION 与 v2 信封。
 * 仓内不存在 v0 或 v3 历史格式。
 */
import {
  parseLvBoundaryJson,
  type LvBoundaryParseResult,
  type LvBoundaryQuarantine,
  type LvSchema,
} from "@/libs/core/lv-boundary-schema";
import { DATA_SCHEMA_VERSION, type AttemptLogEnvelope } from "./migrations";

export const ATTEMPT_LOG_SCHEMA_VERSION = DATA_SCHEMA_VERSION;
export const ATTEMPT_LOG_COMPAT_VERSIONS = [1] as const;

/**
 * 信封 schema 只钉住版本与 events 数组边界；单条事件字段合法性沿用各加载器既有校验
 * （AttemptLog.isValid / restoreData 的 eid+qid+ts 校验 / shard 的 isValidAttemptEvent），
 * 避免单条坏记录导致整份合法流水被拒绝。
 */
export const attemptLogEnvelopeSchema: LvSchema = {
  type: "object",
  required: ["v", "events"],
  properties: {
    v: { type: "literal", value: ATTEMPT_LOG_SCHEMA_VERSION },
    events: { type: "array" },
  },
  additionalProperties: false,
};

/** v1 裸数组/旧信封 → v2 信封的串行迁移步骤（fromVersion 必须为 1） */
export function migrateAttemptLogV1ToV2(fromVersion: number, value: unknown): Record<string, unknown> {
  if (fromVersion !== 1) {
    throw new Error(`unsupported attempts/log source version v${fromVersion}`);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("attempts/log v1 value must be an object");
  }
  const events = (value as { events?: unknown }).events;
  if (!Array.isArray(events)) {
    throw new TypeError("attempts/log v1 envelope events must be an array");
  }
  return { v: 2, events };
}

export interface AttemptLogCompatOptions {
  source?: string;
  boundary?: "storage-load" | "import-file";
  quarantine?: LvBoundaryQuarantine;
}

function rawTextOf(raw: unknown): string {
  if (typeof raw === "string") return raw;
  try {
    return JSON.stringify(raw) ?? String(raw);
  } catch {
    return String(raw);
  }
}

/**
 * attempts/log 兼容读门禁（接受已解析值或 JSON 文本）。
 * v1 裸数组先归一化为 { v: 1, events }，再交给 parseLvBoundaryJson 做 compatVersions + 串行 migrate。
 */
export function parseAttemptLogCompat(
  raw: unknown,
  options: AttemptLogCompatOptions = {},
): LvBoundaryParseResult<AttemptLogEnvelope> {
  const boundary = options.boundary ?? "storage-load";
  const source = options.source ?? "attempts/log";
  const originalRawText = rawTextOf(raw);

  const baseOptions = {
    boundary,
    source,
    schema: attemptLogEnvelopeSchema,
    expectedSchemaVersion: ATTEMPT_LOG_SCHEMA_VERSION,
    schemaVersionField: "v",
    compatVersions: ATTEMPT_LOG_COMPAT_VERSIONS,
    migrate: migrateAttemptLogV1ToV2,
  } as const;

  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return parseLvBoundaryJson<AttemptLogEnvelope>(raw as string, baseOptions);
  }

  let normalizedText: string;
  const valueForShape = typeof raw === "string" ? (() => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return undefined;
    }
  })() : raw;

  if (Array.isArray(valueForShape)) {
    // v1 历史真格式：裸事件数组 → 包成带 v:1 的信封后走统一 compat 迁移链
    normalizedText = JSON.stringify({ v: 1, events: valueForShape });
  } else if (typeof raw === "string") {
    normalizedText = raw;
  } else {
    normalizedText = originalRawText;
  }

  return parseLvBoundaryJson<AttemptLogEnvelope>(normalizedText, {
    ...baseOptions,
    quarantine: options.quarantine
      ? (input) => options.quarantine!({ ...input, raw: originalRawText })
      : undefined,
  });
}
