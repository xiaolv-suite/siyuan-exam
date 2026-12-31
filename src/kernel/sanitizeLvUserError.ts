/**
 * 小驴考试 kernel 轻量本地错误脱敏器。
 *
 * 来源：packages/lv-kit/lv-notice-kit.ts → 投影到本仓 src/libs/lv-notice-kit.ts 的
 * `sanitizeLvUserError` / `isLvSyncLockError`（逻辑逐字同步，仅拆成零依赖单文件）。
 * 目的：kernel.js 是 goja plugin-worker 独立 IIFE 上下文，不能复用主包 window.__lvExamNoticeKit；
 * 仅用到一个 helper 时不应把整份 lv-notice-kit（约 180 KB raw / 62 KB gzip）打进 kernel.js。
 * 漂移防护：tests/kernel-sanitize-user-error.test.ts 对本地实现与 kit 实现做等价断言；
 * 若 lv-kit / src/libs/lv-notice-kit.ts 调整脱敏规则或同步锁判定逻辑，必须同步本文件。
 */
const isStr = (v: unknown): v is string => typeof v === "string";
const isObj = (v: unknown): v is Record<string, any> => typeof v === "object";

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
    try { raw = isStr(err) ? err : String((err as any)?.msg || (err as any)?.message || ""); } catch { /* ignore */ }
    if (!raw) return fallback;
    if (isLvSyncLockError(raw)) return "思源正在同步数据，请稍候再试";
    // P2-5：先脱敏凭据/PII，再清理内部路由/code/fatal，避免错误文本经通知/界面外泄。
    const cleaned = raw.replace(/(?:auth\w*|bearer|token|basic)[\s:=：]+\S+(?:\s+\S+)?|\b(?:[sr]k|g[hil]\w*|xox\w)[-_][\w-]{8,}|(?:key|tok|sec|sig|pass|pwd)[\w-]*\s*[:=：]\s*\S+|\S+@\S+\.\w+|\b(?:\d{11}|\d{17}\w)\b/gi, "***").replace(/\[?\/api\/[\w/-]+\]?/gi, "").replace(/kernel\s*error|\(?\bcode\s*[:=：]\s*-?\d+\)?|msg\s*[:=：]|\(\s*fatal\s*\)/gi, "").replace(/^[\s:：().,-]+|[\s:：().,-]+$/g, "");
    if (!cleaned || /^(\w*Error|Failed to fetch|HTTP\s+\d+)/i.test(cleaned)) {
        return /abort/i.test(raw) ? "操作已取消" : (/fetch|network|timeout/i.test(raw) ? "连接服务超时，请稍后重试" : fallback);
    }
    return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}
