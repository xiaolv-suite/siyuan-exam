// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
    isLvSyncLockError as localIsSyncLock,
    safeDocTitleFromHPath as localSafeDocTitle,
    sanitizeLvUserError as localSanitize,
} from "../src/kernel/notice-kit-fallback";
import {
    isLvSyncLockError as kitIsSyncLock,
    safeDocTitleFromHPath as kitSafeDocTitle,
    sanitizeLvUserError as kitSanitize,
} from "../src/libs/lv-notice-kit";

const ROOT = join(import.meta.dirname, "..");
const NOTICE_KIT_MARKER = "lv-topbar-display-none";

const CORPUS: unknown[] = [
    "",
    null,
    undefined,
    "普通错误",
    "Error: something went wrong",
    "Failed to fetch",
    "TypeError: x is not a function",
    "HTTP 500 upstream failed",
    "AbortError: The operation was aborted",
    "network timeout while fetching",
    "token=sk-secret1234567890 failed",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
    "api_key: sk-abcdef1234567890",
    "https://user@example.com called /api/ai/chat?x=1",
    "kernel error code: -42 msg: boom (fatal)",
    "13800138000 身份证 310101199001011234",
    "正在应用同步改动，请稍后",
    "database is locked",
    "Resource locked by another process",
    "同步过程中被中止",
    "x".repeat(120),
    { msg: "token=abc failed at /api/file/putFile", code: 500 },
    { message: "database is locked" },
    { data: "同步中止" },
    new Error("Failed to load /api/block/getBlockKramdown token=secret"),
    new Error("正在同步"),
];

const TITLE_CORPUS: unknown[] = [
    null,
    undefined,
    "",
    "/2026/12/31/小驴考试.sy",
    "/归档/带 <b>标签</b> 的标题.sy",
    { title: "显式标题", hPath: "/a/b" },
    { name: "name 字段" },
    { hPath: "/a/b/目录末段.sy" },
    { hpath: "hpath 字段" },
    { path: "path 字段/" },
    { title: "" },
    { hPath: "" },
];

describe("W5-B2 路径 C 第二轮：kernel 轻量 notice-kit 替身与 kit 等价", () => {
    it("isLvSyncLockError 与 lv-notice-kit 同逻辑", () => {
        for (const item of CORPUS) {
            expect(localIsSyncLock(item)).toBe(kitIsSyncLock(item));
        }
    });

    it("sanitizeLvUserError 对同语料输出与 lv-notice-kit 完全一致（含 fallback 参数）", () => {
        for (const item of CORPUS) {
            expect(localSanitize(item)).toBe(kitSanitize(item));
            expect(localSanitize(item, "自定义回退")).toBe(kitSanitize(item, "自定义回退"));
        }
    });

    it("safeDocTitleFromHPath 对同语料输出与 lv-notice-kit 完全一致（含 fallback 参数）", () => {
        for (const item of TITLE_CORPUS) {
            expect(localSafeDocTitle(item)).toBe(kitSafeDocTitle(item));
            expect(localSafeDocTitle(item, "回退标题")).toBe(kitSafeDocTitle(item, "回退标题"));
        }
    });

    it("vite kernel 构建把 notice-kit 导入重定向到轻量替身，不内联整份 kit", () => {
        const config = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
        expect(config).toContain("kernelNoticeKitFallback");
        expect(config).toContain("src/kernel/notice-kit-fallback.ts");
        const kernelFile = join(ROOT, "dist/kernel.js");
        if (existsSync(kernelFile)) {
            const js = readFileSync(kernelFile, "utf8");
            expect(js).toContain("正在应用同步改动");
            expect(js).not.toContain(NOTICE_KIT_MARKER);
        }
    });
});
