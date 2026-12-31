/**
 * goja plugin-worker 的 notice-kit 轻量替身（kernel.js 专用）。
 *
 * 来源：同步自 packages/lv-kit/lv-notice-kit.ts（kitVersion 1.0.0 / v2026.12.69）的
 * sanitizeLvUserError + isLvSyncLockError + safeDocTitleFromHPath 逻辑，逐字保持行为等价。
 * 目的：kernel 依赖图（kernel.ts / kernel/client.ts / core/attempt-shards.ts）在独立的
 * plugin-worker（goja，无 window.__lvExamNoticeKit）里只用了上述两个纯 helper（及配套
 * isLvSyncLockError），却因静态 import 把整份 ~180 KB raw / ~62 KB gzip 的 lv-notice-kit
 * 打进 kernel.js。vite.config.ts 的 kernel 构建通过 kernelNoticeKitFallback() 把全部
 * notice-kit 导入重定向到本文件。
 *
 * 漂移防护：tests/kernel-sanitize-parity.test.ts 用等价语料逐项对比本文件与
 * src/libs/lv-notice-kit.ts 的输出；若 lv-kit 修改 sanitizeLvUserError / isLvSyncLockError，
 * 该测试会失败，此时必须同步更新本文件（并在 PR 说明）。
 */

const isStr = (v: unknown): v is string => typeof v === "string";
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object";

export function isLvSyncLockError(err: unknown): boolean {
    if (!err) return false;
    let msg = "";
    if (isStr(err)) {
        msg = err;
    } else if (err instanceof Error) {
        msg = `${err.message || ""} ${err.stack || ""}`;
    } else if (isObj(err)) {
        const obj = err as Record<string, unknown>;
        msg = `${String(obj.msg || "")} ${String(obj.message || "")} ${String(obj.data || "")}`;
    }
    const lower = msg.toLowerCase();
    return (
        msg.includes("正在应用同步改动") ||
        msg.includes("同步过程中") ||
        msg.includes("同步中止") ||
        msg.includes("正在同步") ||
        lower.includes("database is locked") ||
        lower.includes("busy") ||
        lower.includes("resource locked") ||
        lower.includes("file is locked")
    );
}

export function sanitizeLvUserError(err: unknown, fallback = "操作未完成，请稍后重试"): string {
    let raw = "";
    try {
        raw = isStr(err) ? err : String((err as any)?.msg || (err as any)?.message || "");
    } catch {
        /* ignore */
    }
    if (!raw) return fallback;
    if (isLvSyncLockError(raw)) return "思源正在同步数据，请稍候再试";
    // P2-5：先脱敏凭据/PII，再清理内部路由/code/fatal，避免错误文本经通知/界面外泄。
    const cleaned = raw
        .replace(
            /(?:auth\w*|bearer|token|basic)[\s:=：]+\S+(?:\s+\S+)?|\b(?:[sr]k|g[hil]\w*|xox\w)[-_][\w-]{8,}|(?:key|tok|sec|sig|pass|pwd)[\w-]*\s*[:=：]\s*\S+|\S+@\S+\.\w+|\b(?:\d{11}|\d{17}\w)\b/gi,
            "***"
        )
        .replace(/\[?\/api\/[\w/-]+\]?/gi, "")
        .replace(/kernel\s*error|\(?\bcode\s*[:=：]\s*-?\d+\)?|msg\s*[:=：]|\(\s*fatal\s*\)/gi, "")
        .replace(/^[\s:：().,-]+|[\s:：().,-]+$/g, "");
    if (!cleaned || /^(\w*Error|Failed to fetch|HTTP\s+\d+)/i.test(cleaned)) {
        return /abort/i.test(raw)
            ? "操作已取消"
            : /fetch|network|timeout/i.test(raw)
              ? "连接服务超时，请稍后重试"
              : fallback;
    }
    return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

export function safeDocTitleFromHPath(docOrPath: unknown, fallback = ""): string {
    if (!docOrPath) return fallback;

    let rawTitle = "";
    let rawPath = "";

    if (isObj(docOrPath) && docOrPath !== null) {
        const obj = docOrPath as Record<string, unknown>;
        if (isStr(obj.title) && obj.title.trim()) {
            rawTitle = obj.title.trim();
        } else if (isStr(obj.name) && obj.name.trim()) {
            rawTitle = obj.name.trim();
        }

        if (!rawTitle) {
            if (isStr(obj.hPath)) rawPath = obj.hPath;
            else if (isStr(obj.hpath)) rawPath = obj.hpath;
            else if (isStr(obj.path)) rawPath = obj.path;
        }
    } else if (isStr(docOrPath)) {
        rawPath = docOrPath;
    }

    if (!rawTitle && rawPath) {
        let clean = rawPath.trim().replace(/\.sy$/i, "");
        if (clean.endsWith("/")) clean = clean.slice(0, -1);
        const lastSlash = clean.lastIndexOf("/");
        rawTitle = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
    }

    if (!rawTitle) return fallback;

    const plain = rawTitle.replace(/<[^>]+>/g, "").trim();
    return plain || fallback;
}