import { escapeHtml } from "@/libs/sanitize";
import { redactUrlForDisplay } from "@/core/urlRedaction";
import {
  assertLvAiChannelAllowed,
  resolveLvAiDestinationLabel,
  LvAiPolicyBlockedError,
} from "@/libs/lv-ai-gate";
import { describeAiRoute, loadAiRouterConfig, type AiRoutePlan, type AiRouterConfig } from "@/libs/lv-ai-router";
import { lvAi } from "@/libs/lv-notice-kit";

export const AI_CONSENT_KEY = "lv-exam-ai-consent";

/**
 * 仅供去向展示：把共享 Key 槽反映进只读计划（describeAiRoute 的 config.userCustom.apiKey 语义），
 * 不写入任何配置、不发任何请求。
 */
function buildRoutePreviewConfig(): AiRouterConfig {
  const base = loadAiRouterConfig();
  try {
    const shared = lvAi.getConfig() as { endpoint?: string; model?: string; apiKey?: string; hasSecret?: boolean } | null;
    const hasShared = Boolean(shared && (shared.apiKey || shared.hasSecret));
    if (!hasShared) return base;
    const custom = base.userCustom ?? {};
    return {
      ...base,
      userCustom: {
        ...custom,
        enabled: true,
        baseUrl: custom.baseUrl || String(shared?.endpoint ?? ""),
        model: custom.model || shared?.model,
        apiKey: custom.apiKey || "__shared_secret__",
      },
    };
  } catch {
    return base;
  }
}

/** 纯函数：把只读去向计划转成预检要显示的首跳/后续/出机标记 */
export function describeConsentRoute(plan: AiRoutePlan): {
  first: string;
  rest: string;
  leavesDevice: boolean;
  summary: string;
} {
  const names = plan.hops.map((h) => h.tierName);
  return {
    first: names[0] ?? "",
    rest: names.slice(1).join(" → "),
    leavesDevice: plan.leavesDevice,
    summary: plan.summary,
  };
}

/** consent 的绑定键：专属端点绑端点本身，共享路由绑实际 provider 链（配置变化即重新确认） */
export function buildAiConsentPlanKey(ep: string, hasPrivateKey: boolean, plan?: AiRoutePlan | null): string {
  if (ep && hasPrivateKey) return `private|${ep}`;
  const chain = (plan?.hops ?? []).map((h) => `${h.provider}:${h.endpoint}`).join(">");
  return `${ep ? "custom" : "auto"}|${chain}`;
}

/**
 * 首次调用 AI 数据流确认与端点绑定隐私闸（26.2 P0 / 41-06 / v200 单一真相隐私闸门）
 * 第二波：去向不再只按插件 aiEndpoint 猜，改为 describeAiRoute 的真实尝试链（首跳 + 后续降级）。
 */
export async function ensureAiEndpointConsent(
  rawEndpoint: string,
  confirmFn: (opts: { title: string; content: string }) => Promise<boolean>,
  readLocal: (k: string) => string | null,
  writeLocal: (k: string, v: string) => void,
  t: (k: string, fb?: string) => string,
  options?: { onBlocked?: (message: string) => void; usesSharedKey?: boolean; hasPrivateKey?: boolean },
): Promise<boolean> {
  const ep = rawEndpoint.trim();
  const hasPrivateKey = options?.hasPrivateKey ?? Boolean(ep);
  const privateRoute = Boolean(ep && hasPrivateKey);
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

  // 专属端点 = 单跳直连（失败不降级）；其余情况按共享路由的真实尝试链描述
  let plan: AiRoutePlan | null = null;
  if (!privateRoute) {
    try {
      plan = describeAiRoute(
        buildRoutePreviewConfig(),
        ep ? { preferredProvider: "user_custom", source: "siyuan-exam" } : { source: "siyuan-exam" },
      );
    } catch {
      plan = null;
    }
    if (plan && plan.hops.length === 0) {
      // 例如「仅允许思源本体 AI」+ 首选外部通道：如实提示直接失败，不承诺有任何后备
      options?.onBlocked?.(plan.blocked[0]?.blockedReason || plan.summary);
      return false;
    }
  }
  const route = plan ? describeConsentRoute(plan) : null;

  const currentEndpoint = ep || "(内置)";
  const planKey = buildAiConsentPlanKey(ep, hasPrivateKey, plan);
  let storedEndpoint: string | null = null;
  let storedPlan: string | null = null;
  const rawStored = readLocal(AI_CONSENT_KEY);
  try {
    const parsed = JSON.parse(rawStored ?? "") as { endpoint?: string; plan?: string } | null;
    if (parsed?.endpoint) {
      storedEndpoint = parsed.endpoint;
      storedPlan = parsed.plan ?? null;
    }
  } catch {
    // 旧格式（"1" 或裸端点）不含 plan：按未确认处理，重新确认一次
    storedEndpoint = null;
  }

  if (storedEndpoint !== currentEndpoint || storedPlan !== planKey) {
    const title = t("ai.consentTitle", "确认向 AI 发送内容？");
    const firstHop = privateRoute
      ? t("ai.consentRoutePrivate", "插件专属端点 {endpoint}（直接发往该地址，失败不会自动切换到共享路由）").replace(
          "{endpoint}",
          redactUrlForDisplay(ep),
        )
      : (route?.first || dest.label);
    const leavesDevice = privateRoute ? true : Boolean(route?.leavesDevice);
    const egressTag = leavesDevice
      ? t("ai.consentRouteLeaves", "（含数据出机）")
      : t("ai.consentRouteLocal", "（纯本地，不出机）");
    let destLine = `<div><b>${escapeHtml(
      t("ai.consentRoute", "发送去向：{route}").replace("{route}", firstHop),
    )}</b>${escapeHtml(egressTag)}</div>`;
    if (!privateRoute && route?.rest) {
      destLine += `<div>${escapeHtml(
        t("ai.consentRouteNext", "后续可能经：{rest}（共享 Key / 统一路由 / 免密公用池 / 离线草稿，视可用性降级）").replace(
          "{rest}",
          route.rest,
        ),
      )}</div>`;
    }
    const msg = ep
      ? `${destLine}<br>${title}<br>${t("ai.consentCustom", "自定义端点：")} ${escapeHtml(redactUrlForDisplay(ep))}`
      : `${destLine}<br>${title}<br>${t("ai.consentSiyuan", "将通过上方去向链发送所选题目或学习材料。")}`;

    const ok = await confirmFn({
      title,
      content: `${msg}<br><br>${t("ai.consentScope", "仅在你主动点击 AI 功能时外发当前题面/材料文本，绝不上传整个题库或私钥。")}`,
    });

    if (!ok) return false;
    writeLocal(AI_CONSENT_KEY, JSON.stringify({ endpoint: currentEndpoint, plan: planKey }));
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
