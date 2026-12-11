// P0（topic#98）：第 5 级本地规则草稿必须可见且带来源标记；插件私有端点/Key 不得写穿生态共享配置。
import { describe, it, expect, vi, afterEach } from "vitest";
import { SiyuanAiChannel, LvGatewayAiChannel } from "@/ai/client";
import { AiTaskRunner, type AiTaskContext } from "@/ai/task";
import { CountingChannel } from "@/ai/counting";
import { createAiChannel } from "@/ui/practice/services/aiWorkflowService";
import { lvAi } from "@/libs/lv-notice-kit";
import * as aiRouterMod from "@/libs/lv-ai-router";
import type { KernelApiClient } from "@/kernel/client";

const DRAFT = "[离线启发式回复] 已识别到您的请求。系统已在离线保护模式下记录您的输入：\n> 请解释这道题";

function mockRouterResult(result: Record<string, unknown>) {
  const chat = vi.fn(async () => result);
  vi.spyOn(aiRouterMod, "getSharedAiRouter").mockReturnValue({
    chat,
  } as unknown as ReturnType<typeof aiRouterMod.getSharedAiRouter>);
  return chat;
}

const ctx: AiTaskContext = {
  templateId: "practice.explain",
  templateVersion: 2,
  qid: "q-1",
  questionRevision: "rev-1",
  learnerAnswer: "A",
  submitted: true,
  mode: "practice",
  sessionId: "s-1",
};

function kernelFailing(): KernelApiClient {
  return {
    aiChat: vi.fn(async () => {
      throw new Error("思源 /api/ai/chatGPT 当前不可用");
    }),
  } as unknown as KernelApiClient;
}

afterEach(() => {
  vi.restoreAllMocks();
  lvAi.setConfig(null as never);
});

describe("第 5 级离线草稿可见（考试）", () => {
  it("思源通道在路由返回 rule_fallback 时返回草稿并标记来源，而不是抛「未配置」", async () => {
    mockRouterResult({
      ok: false,
      isFallback: true,
      content: DRAFT,
      provider: "rule_fallback",
      model: "local-heuristic-engine",
      latencyMs: 1,
    });
    const ch = new SiyuanAiChannel(kernelFailing());
    const text = await ch.chat([{ role: "user", content: "请解释这道题" }]);
    expect(text).toBe(DRAFT);
    expect(ch.lastChatMeta).toEqual({ offlineDraft: true, provider: "rule_fallback" });
  });

  it("统一网关通道同样把规则草稿交还并标记；在线成功时不带草稿标记", async () => {
    vi.spyOn(lvAi, "getConfig").mockReturnValue(null as never);
    mockRouterResult({
      ok: false,
      isFallback: true,
      content: DRAFT,
      provider: "rule_fallback",
      model: "local-heuristic-engine",
      latencyMs: 1,
    });
    const ch = new LvGatewayAiChannel("考试");
    expect(await ch.chat([{ role: "user", content: "请解释这道题" }])).toBe(DRAFT);
    expect(ch.lastChatMeta?.offlineDraft).toBe(true);

    mockRouterResult({
      ok: true,
      isFallback: false,
      content: "真实 AI 讲解",
      provider: "siyuan",
      model: "gpt-4o",
      latencyMs: 1,
    });
    expect(await ch.chat([{ role: "user", content: "请解释这道题" }])).toBe("真实 AI 讲解");
    expect(ch.lastChatMeta).toBeUndefined();
  });

  it("任务信封带上 offlineDraft / provider，且计数装饰通道不吞标记", async () => {
    mockRouterResult({
      ok: false,
      isFallback: true,
      content: DRAFT,
      provider: "rule_fallback",
      model: "local-heuristic-engine",
      latencyMs: 1,
    });
    const runner = new AiTaskRunner(new CountingChannel(new SiyuanAiChannel(kernelFailing())));
    const env = await runner.run(ctx, [{ role: "user", content: "请解释这道题" }]);
    expect(env.status).toBe("ok");
    expect(env.data.text).toBe(DRAFT);
    expect(env.offlineDraft).toBe(true);
    expect(env.provider).toBe("rule_fallback");
    expect(env.summary).toContain("离线草稿");
    expect(env.summary).toContain("非 AI 生成");
  });
});

describe("插件私有 AI 配置不写穿生态共享配置", () => {
  it("createAiChannel 使用插件专属端点+Key 时绝不调用 lvAi.setConfig", async () => {
    const setConfig = vi.spyOn(lvAi, "setConfig");
    const ch = await createAiChannel({} as unknown as KernelApiClient, {
      endpoint: "https://api.example.com/v1",
      apiKey: "sk-plugin-private",
      model: "gpt-4o-mini",
    });
    expect(ch.id).toBe("openai");
    expect(setConfig).not.toHaveBeenCalled();
  });
});
