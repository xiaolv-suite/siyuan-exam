// ============================================================
// AI 双通道客户端（docs/03 决策 #3；26.2 AI 数据流约束）
// - 通道 A（默认）：思源内置 AI —— 3.9+ 内核 /api/ai/chat，3.8.x 自动回退 /api/ai/chatGPT（用户已在思源配置模型）
// - 通道 B（高级）：OpenAI 兼容端点，用户自带 key（仅存本地插件数据）
// 数据流承诺（README/设置文案一致）：题源本地；仅用户主动调用时发送所选内容
// ============================================================
import type { KernelApiClient } from "../kernel/client";
import { assertLvAiChannelAllowed } from "../libs/lv-ai-gate";
import { createLinkedTimeoutSignal } from "../libs/core/lv-http";
import {lvAi, sanitizeLvUserError} from "../libs/lv-notice-kit";


export interface OpenAiConfig {
  endpoint: string; // https://.../v1/chat/completions
  apiKey: string;
  model: string;
}

export type AiMessage = { role: "system" | "user" | "assistant"; content: string };

/** 通道来源元信息：offlineDraft=true 表示第 5 级本地规则离线草稿（非 AI 生成） */
export interface AiChatMeta {
  offlineDraft?: boolean;
  provider?: string;
}

/** 统一接口：三条通道各自实现 */
export interface AiChannel {
  readonly id: "siyuan" | "openai" | "lv-ai";
  chat(messages: AiMessage[], signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string>;
  /** 最近一次 chat() 的来源元信息；在线 AI 正常返回时为空 */
  readonly lastChatMeta?: AiChatMeta;
}

/** 解析 SSE 单行 data: {...} 中的 delta.content，忽略注释/[DONE]/非 JSON 行 */
function extractOpenAiSseDelta(line: string): string {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return "";
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return "";
  try {
    const obj = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }> };
    const delta = obj?.choices?.[0]?.delta?.content ?? obj?.choices?.[0]?.message?.content;
    return typeof delta === "string" ? delta : "";
  } catch {
    return "";
  }
}

async function consumeOpenAiSseStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal | undefined,
  onChunk: (chunk: string) => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let full = "";
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const delta = extractOpenAiSseDelta(line);
        if (delta) {
          full += delta;
          onChunk(delta);
        }
      }
    }
    if (buffer) {
      const delta = extractOpenAiSseDelta(buffer);
      if (delta) {
        full += delta;
        onChunk(delta);
      }
    }
  } finally {
    try { await reader.cancel(); } catch { /* ignore */ }
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  return full;
}

/** 路由结果是否为本地规则离线草稿（第 5 级） */
function isRuleFallbackResult(routed: { isFallback?: boolean; provider?: string } | null | undefined): boolean {
  return Boolean(routed && (routed.isFallback === true || routed.provider === "rule_fallback"));
}

/** 通道 A：内核代理（无 key 管理、无 CORS 问题；响应 data 为字符串或 {text}） */
export class SiyuanAiChannel implements AiChannel {
  readonly id = "siyuan" as const;
  lastChatMeta?: AiChatMeta;
  constructor(private readonly kernel: KernelApiClient) {}

  async chat(messages: AiMessage[], signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
    this.lastChatMeta = undefined;
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    // 思源 chatGPT 端点为单轮 msg 语义：拼接为一条消息（系统提示前缀）
    // 透传 signal 至 kernel.aiChat（非阻塞 fetch 层支持真中止 HTTP 请求）
    const msg = messages.map((m) => (m.role === "system" ? `[指令]\n${m.content}` : m.content)).join("\n\n");
    let data: unknown;
    try {
      data = await this.kernel.aiChat(msg, signal);
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw err;
      }
      // 思源内置 AI（/api/ai/chat 或旧宿主 /api/ai/chatGPT）不可用时，尝试通过统一 lv-ai-router 调度备用模型；仍不可用则抛出友好中文提示
      try {
        const { getSharedAiRouter } = await import("@/libs/lv-ai-router");
        const routed = await getSharedAiRouter().chat({
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          taskType: "chat",
          source: "考试",
          signal,
          stream: typeof onChunk === "function",
          onChunk,
        });
        if (routed.ok && !routed.isFallback && routed.content.trim()) {
          return routed.content.trim();
        }
        // 第 5 级：本地规则离线草稿不丢弃，原样交还并打上来源标记（UI 显示「离线草稿，非 AI 生成」）
        if (isRuleFallbackResult(routed) && routed.content.trim()) {
          this.lastChatMeta = { offlineDraft: true, provider: routed.provider || "rule_fallback" };
          return routed.content.trim();
        }
      } catch {
        /* 保持原有友好错误分类 */
      }
      const rawMsg = err instanceof Error ? err.message : sanitizeLvUserError(err);
      if (/\/api\/ai\/chatGPT|当前不可用|\(fatal\)/i.test(rawMsg)) {
        throw new Error("当前未配置可用 AI 模型，请在小驴罗盘或思源 AI 设置中配置后重试", { cause: err });
      }
      throw err;
    }
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (typeof data === "string") {
      const trimmed = data.trim();
      if (!trimmed) {
        throw new Error("思源内置 AI 未返回内容（未在思源「设置 → AI 服务」中启用并配置模型，或该模型不可用）");
      }
      onChunk?.(trimmed);
      return trimmed;
    }
    const rec = data as Record<string, unknown>;
    const text = String(rec?.text ?? rec?.content ?? "").trim();
    if (!text) {
      throw new Error("思源内置 AI 未返回内容（未在思源「设置 → AI 服务」中启用并配置模型，或该模型不可用）");
    }
    onChunk?.(text);
    return text;
  }
}

/** 通道 B：OpenAI 兼容 /chat/completions */
export class OpenAiChannel implements AiChannel {
  readonly id = "openai" as const;
  constructor(
    private readonly cfg: OpenAiConfig,
    private readonly fetchImpl: (
      url: string,
      init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
    ) => Promise<{
      ok: boolean;
      status: number;
      headers?: { get(name: string): string | null };
      body?: ReadableStream<Uint8Array> | null;
      text(): Promise<string>;
    }>,
    private readonly timeoutMs = 60_000,
  ) {}

  async chat(messages: AiMessage[], signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
    assertLvAiChannelAllowed({
      pluginId: "siyuan-exam",
      source: "siyuan-exam",
      channel: "user_custom",
      endpoint: this.cfg.endpoint,
    });
    if (!this.cfg.endpoint || !this.cfg.apiKey) {
      throw new Error("[LvExam] AI 端点或 Key 未配置");
    }
    const linked = createLinkedTimeoutSignal(signal, this.timeoutMs);
    const wantStream = typeof onChunk === "function";
    try {
      const payload: Record<string, unknown> = { model: this.cfg.model, messages, temperature: 0.7 };
      if (wantStream) payload.stream = true;
      const res = await this.fetchImpl(this.cfg.endpoint, {
        method: "POST",
        signal: linked.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.cfg.apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      }
      const contentType = res.headers?.get?.("content-type") ?? "";
      if (wantStream && res.body && typeof res.body.getReader === "function" && contentType.includes("event-stream")) {
        const streamed = await consumeOpenAiSseStream(res.body, linked.signal, onChunk);
        if (streamed) return streamed;
      }
      const text = await res.text();
      if (wantStream && /^\s*data:/m.test(text)) {
        let sseFull = "";
        for (const line of text.split(/\r?\n/)) {
          const delta = extractOpenAiSseDelta(line);
          if (delta) {
            sseFull += delta;
            onChunk(delta);
          }
        }
        if (sseFull) return sseFull;
      }
      let body: { choices?: Array<{ message?: { content?: unknown } }> };
      try {
        body = JSON.parse(text);
      } catch (cause) {
        const snippet = text.trim().slice(0, 200) || "(空响应)";
        throw new Error(`AI 返回非 JSON 响应（HTTP ${res.status}）：端点或代理可能返回了 HTML 错误页；${snippet}`, { cause });
      }
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new Error("响应缺少 choices[0].message.content");
      onChunk?.(content);
      return content;
    } finally {
      linked.cleanup();
    }
  }
}

/** 通道 C：小驴全生态统一 AI 网关 (lvAi)，支持免填 Key 继承与并发限流 */
export class LvGatewayAiChannel implements AiChannel {
  readonly id = "lv-ai" as const;
  lastChatMeta?: AiChatMeta;
  constructor(
    private readonly source = "考试",
    private readonly taskType: "chat" | "question_gen" | "socratic" | "summary" = "chat",
  ) {}

  async chat(messages: AiMessage[], signal?: AbortSignal, onChunk?: (chunk: string) => void): Promise<string> {
    this.lastChatMeta = undefined;
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const cfg = lvAi.getConfig?.() as { endpoint?: string; provider?: string; apiKey?: string; hasSecret?: boolean } | undefined;
    const ep = String(cfg?.endpoint ?? "").trim();
    const ch = String(cfg?.provider ?? "").trim() || (ep ? "user_custom" : "siyuan");
    const hasLvAiSecret = Boolean(
      cfg?.apiKey ||
      cfg?.hasSecret ||
      (typeof window !== "undefined" && (window as { hasTier2SecretConfigured?: () => boolean }).hasTier2SecretConfigured?.()),
    );
    if (hasLvAiSecret) {
      assertLvAiChannelAllowed({
        pluginId: "siyuan-exam",
        source: this.source,
        channel: ch,
        endpoint: ep,
        usesSharedKey: true,
      });
      const res = await lvAi.chat({
        source: this.source,
        messages,
        signal,
        priority: "high",
      });
      onChunk?.(res.content);
      return res.content;
    }

    // 统一路由调度通道（lv-ai-router）：覆盖思源 AI / 共享自定义 Key / Ollama / 公用池
    const { getSharedAiRouter } = await import("@/libs/lv-ai-router");
    const router = getSharedAiRouter();
    const routed = await router.chat({
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      taskType: this.taskType,
      source: this.source,
      signal,
      stream: typeof onChunk === "function",
      onChunk,
    });
    if (routed.ok && !routed.isFallback && routed.content.trim()) {
      return routed.content.trim();
    }
    // 第 5 级：本地规则离线草稿原样返回并标记来源，不当成正常 AI 成功
    if (isRuleFallbackResult(routed) && routed.content.trim()) {
      this.lastChatMeta = { offlineDraft: true, provider: routed.provider || "rule_fallback" };
      return routed.content.trim();
    }
    throw new Error("当前未配置可用 AI 模型，请在小驴罗盘或思源 AI 设置中配置后重试");
  }
}
