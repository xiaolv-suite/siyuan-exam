// @vitest-environment jsdom
// 第二波：考试 AI 预检改为 describeAiRoute 的真实去向链，consent 绑定有效计划（配置变化重新确认）。
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AI_CONSENT_KEY, buildAiConsentPlanKey, describeConsentRoute, ensureAiEndpointConsent } from "@/ai/consent";
import { LV_AI_ROUTER_STORAGE_KEY } from "@/libs/lv-ai-router";
import type { AiRoutePlan } from "@/libs/lv-ai-router";

const t = (k: string, fb?: string) => fb ?? k;
const storage = new Map<string, string>();
const readLocal = (k: string) => storage.get(k) ?? null;
const writeLocal = (k: string, v: string) => { storage.set(k, v); };
const confirmTrue = vi.fn(async () => true);

function setRouterConfig(cfg: Record<string, unknown>) {
  localStorage.setItem(LV_AI_ROUTER_STORAGE_KEY, JSON.stringify(cfg));
}

beforeEach(() => {
  storage.clear();
  confirmTrue.mockClear();
  localStorage.clear();
  localStorage.removeItem("lv_ai_shared_config");
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("去向链纯函数", () => {
  it("describeConsentRoute 拆出首跳、后续与出机标记", () => {
    const plan = {
      hops: [
        { tierName: "思源内核智能体" },
        { tierName: "本地 Ollama" },
        { tierName: "离线规则兜底" },
      ],
      leavesDevice: true,
      summary: "思源内核智能体 → 本地 Ollama → 离线规则兜底",
    } as unknown as AiRoutePlan;
    expect(describeConsentRoute(plan)).toEqual({
      first: "思源内核智能体",
      rest: "本地 Ollama → 离线规则兜底",
      leavesDevice: true,
      summary: plan.summary,
    });
  });

  it("planKey 区分专属端点与共享路由链，链变化即换键", () => {
    const planA = { hops: [{ provider: "siyuan", endpoint: "/api/ai/chat" }, { provider: "rule_fallback", endpoint: "local" }] } as unknown as AiRoutePlan;
    const planB = { hops: [{ provider: "siyuan", endpoint: "/api/ai/chat" }, { provider: "public_free", endpoint: "https://text.pollinations.ai" }] } as unknown as AiRoutePlan;
    expect(buildAiConsentPlanKey("https://private.example/v1", true, null)).toBe("private|https://private.example/v1");
    expect(buildAiConsentPlanKey("", false, planA)).not.toBe(buildAiConsentPlanKey("", false, planB));
  });
});

describe("ensureAiEndpointConsent 绑定有效计划", () => {
  it("共享路由：首次确认，配置不变不再问，配置变化重新问", async () => {
    setRouterConfig({ enableSiyuan: true, enableRuleFallback: true, ollama: { enabled: true }, publicFree: { enabled: false } });
    expect(await ensureAiEndpointConsent("", confirmTrue, readLocal, writeLocal, t)).toBe(true);
    expect(confirmTrue).toHaveBeenCalledTimes(1);

    expect(await ensureAiEndpointConsent("", confirmTrue, readLocal, writeLocal, t)).toBe(true);
    expect(confirmTrue).toHaveBeenCalledTimes(1);

    // 开启免密公用池 → 尝试链变化 → 必须重新确认
    setRouterConfig({ enableSiyuan: true, enableRuleFallback: true, ollama: { enabled: true }, publicFree: { enabled: true } });
    expect(await ensureAiEndpointConsent("", confirmTrue, readLocal, writeLocal, t)).toBe(true);
    expect(confirmTrue).toHaveBeenCalledTimes(2);
  });

  it("专属端点：预检按单跳描述并绑定端点，改端点重新问", async () => {
    await ensureAiEndpointConsent(
      "https://private.example/v1",
      confirmTrue,
      readLocal,
      writeLocal,
      t,
      { hasPrivateKey: true },
    );
    expect(confirmTrue).toHaveBeenCalledTimes(1);
    const content = String(confirmTrue.mock.calls[0]?.[0]?.content ?? "");
    expect(content).toContain("插件专属端点");
    expect(content).toContain("不会自动切换");
    expect(JSON.parse(storage.get(AI_CONSENT_KEY) ?? "{}").plan).toBe("private|https://private.example/v1");

    await ensureAiEndpointConsent(
      "https://private.example/v2",
      confirmTrue,
      readLocal,
      writeLocal,
      t,
      { hasPrivateKey: true },
    );
    expect(confirmTrue).toHaveBeenCalledTimes(2);
  });

  it("旧格式同意（无 plan）视为未确认，重新问一次", async () => {
    storage.set(AI_CONSENT_KEY, "1");
    setRouterConfig({ enableSiyuan: true, enableRuleFallback: true, ollama: { enabled: true }, publicFree: { enabled: false } });
    await ensureAiEndpointConsent("", confirmTrue, readLocal, writeLocal, t);
    expect(confirmTrue).toHaveBeenCalledTimes(1);
  });
});
