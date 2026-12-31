import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isLvSyncLockError as kitIsLvSyncLockError,
  sanitizeLvUserError as kitSanitizeLvUserError,
} from "@/libs/lv-notice-kit";
import {
  isLvSyncLockError as kernelIsLvSyncLockError,
  sanitizeLvUserError as kernelSanitizeLvUserError,
} from "@/kernel/sanitizeLvUserError";
import { sha256Hex } from "@/core/sha256";
import { sha256Hex as sha256HexFromAttemptShards } from "@/core/attempt-shards";

const ROOT = join(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

const ERROR_CASES: Array<[string, unknown, string?]> = [
  ["empty string", ""],
  ["empty object", {}],
  ["null", null],
  ["undefined", undefined],
  ["plain string", "题库写入失败"],
  ["Error instance", new Error("题库写入失败")],
  ["HTTP 503", "HTTP 503 Service Unavailable"],
  ["Failed to fetch", "Failed to fetch"],
  ["abort error", new Error("The operation was aborted")],
  ["AbortError name only", new Error("AbortError")],
  ["network timeout", "network timeout while fetching"],
  ["sync lock Chinese", "思源正在应用同步改动，请稍后"],
  ["sync in progress", "同步过程中无法写入"],
  ["sync abort", "同步中止"],
  ["sync now", "正在同步，请等待"],
  ["database locked", "database is locked"],
  ["busy", "SQLITE_BUSY"],
  ["resource locked", "resource locked"],
  ["file locked", "file is locked"],
  ["secret token", "token=abc123456 Authorization: Bearer xyzsecret"],
  ["github pat", "ghp_1234567890abcdefghij"],
  ["email", "failed for user@example.com"],
  ["phone", "phone 13812345678"],
  ["internal route", "POST /api/system/error failed code: 500 kernel error"],
  ["long text", "这是一个非常长的错误信息".repeat(10)],
  ["fallback custom", new Error(""), "自定义兜底"],
  ["object msg", { msg: "msg: failed (fatal) /api/foo", data: "x" }],
];

describe("kernel local sanitizeLvUserError matches lv-notice-kit", () => {
  it.each(ERROR_CASES)("sanitizeLvUserError equivalence: %s", (_label, input, fallback) => {
    const expected = fallback === undefined ? kitSanitizeLvUserError(input) : kitSanitizeLvUserError(input, fallback);
    const actual = fallback === undefined ? kernelSanitizeLvUserError(input) : kernelSanitizeLvUserError(input, fallback);
    expect(actual).toBe(expected);
    expect(kernelIsLvSyncLockError(input)).toBe(kitIsLvSyncLockError(input));
  });

  it("keeps key user-facing behaviors explicit", () => {
    expect(kernelSanitizeLvUserError(new Error("题库写入失败"))).toBe("题库写入失败");
    expect(kernelSanitizeLvUserError("HTTP 503 Service Unavailable")).toBe("操作未完成，请稍后重试");
    expect(kernelSanitizeLvUserError(new Error("AbortError"))).toBe("操作已取消");
    expect(kernelSanitizeLvUserError("Failed to fetch")).toBe("连接服务超时，请稍后重试");
    expect(kernelSanitizeLvUserError("database is locked")).toBe("思源正在同步数据，请稍候再试");
    expect(kernelSanitizeLvUserError("token=abc123456 failed")).not.toContain("abc123456");
    expect(kernelSanitizeLvUserError("phone 13812345678")).not.toContain("13812345678");
  });

  it("kernel.ts no longer bundles lv-notice-kit; blockTemplate's sha256 import no longer pulls attempt-shards", () => {
    const kernel = read("src/kernel.ts");
    expect(kernel).not.toContain('from "@/libs/lv-notice-kit"');
    expect(kernel).not.toContain("lv-notice-kit");
    expect(kernel).toContain('from "./kernel/sanitizeLvUserError"');
    const local = read("src/kernel/sanitizeLvUserError.ts");
    expect(local).toContain("来源：packages/lv-kit/lv-notice-kit.ts");
    expect(local).toContain("漂移防护");
    expect(local).toContain("tests/kernel-sanitize-user-error.test.ts");
    // blockTemplate 是 kernel.ts 唯一核心依赖；其 sha256Hex 直连 core/sha256，不再拖入 attempt-shards → lv-notice-kit。
    const blockTemplate = read("src/core/blockTemplate.ts");
    expect(blockTemplate).not.toContain("attempt-shards");
    expect(blockTemplate).toContain('from "./sha256"');
    // 拆出后 sha256 实现保持原样（标准向量 + attempt-shards 原导出仍可用）。
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("小驴考试")).toBe(sha256HexFromAttemptShards("小驴考试"));
    expect(sha256HexFromAttemptShards).toBe(sha256Hex);
  });
});
