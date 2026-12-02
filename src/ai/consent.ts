import { escapeHtml } from "@/libs/sanitize";
import { redactUrlForDisplay } from "@/core/urlRedaction";
import {
  assertLvAiChannelAllowed,
  resolveLvAiDestinationLabel,
  LvAiPolicyBlockedError,
} from "@/libs/lv-ai-gate";

export const AI_CONSENT_KEY = "lv-exam-ai-consent";

/**
 * 首次调用 AI 数据流确认与端点绑定隐私闸（26.2 P0 / 41-06 / v200 单一真相隐私闸门）
 */
export async function ensureAiEndpointConsent(
  rawEndpoint: string,
  confirmFn: (opts: { title: string; content: string }) => Promise<boolean>,
  readLocal: (k: string) => string | null,
  writeLocal: (k: string, v: string) => void,
  t: (k: string, fb?: string) => string,
  options?: { onBlocked?: (message: string) => void; usesSharedKey?: boolean },
): Promise<boolean> {
  const ep = rawEndpoint.trim();
  const dest = resolveLvAiDestinationLabel({
    channel: ep ? "user_custom" : "siyuan",
    endpoint: ep,
  });

  try {
    assertLvAiChannelAllowed({
      pluginId: "siyuan-exam",
      source: "siyuan-exam",
      channel: dest.kind,
      endpoint: ep,
      usesSharedKey: options?.usesSharedKey,
    });
  } catch (err) {
    const msg =
      err instanceof LvAiPolicyBlockedError
        ? err.message
        : String(err instanceof Error ? err.message : err);
    options?.onBlocked?.(msg);
    return false;
  }

  const currentEndpoint = ep || "(内置)";
  let consented = readLocal(AI_CONSENT_KEY);

  try {
    const parsed = JSON.parse(consented ?? "") as { endpoint?: string } | null;
    if (parsed?.endpoint) consented = parsed.endpoint;
    else consented = null;
  } catch {
    if (consented !== null && consented !== "1") consented = null;
    else if (consented === "1") consented = "(legacy)";
  }

  if (consented !== currentEndpoint) {
    const title = t("ai.consentTitle", "确认向 AI 发送内容？");
    const destLine = `<div><b>发送去向：</b>${escapeHtml(dest.label)}</div>`;
    const msg = ep
      ? `${destLine}${title}<br>${t("ai.consentCustom", "自定义端点：")} ${escapeHtml(redactUrlForDisplay(ep))}`
      : `${destLine}${title}<br>${t("ai.consentSiyuan", "将通过思源笔记内置 AI 接口发送所选题目或学习材料。")}`;

    const ok = await confirmFn({
      title,
      content: `${msg}<br><br>${t("ai.consentScope", "仅在你主动点击 AI 功能时外发当前题面/材料文本，绝不上传整个题库或私钥。")}`,
    });

    if (!ok) return false;
    writeLocal(AI_CONSENT_KEY, JSON.stringify({ endpoint: currentEndpoint }));
  }

  return true;
}

export function createBrowserConsentStorage(): {
  readLocal: (k: string) => string | null;
  writeLocal: (k: string, v: string) => void;
} {
  return {
    readLocal: (k: string) => {
      try {
        return typeof window !== "undefined" ? window.localStorage?.getItem(k) ?? null : null;
      } catch {
        return null;
      }
    },
    writeLocal: (k: string, v: string) => {
      try {
        if (typeof window !== "undefined") window.localStorage?.setItem(k, v);
      } catch {
        /* 隐私模式静默 */
      }
    },
  };
}
