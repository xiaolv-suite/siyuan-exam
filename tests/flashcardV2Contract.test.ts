// 思源 3.9.0 契约回归：插件 API/闪卡 V2/内置 AI 端点跨版本兼容
// 依据：siyuan-note/siyuan v3.9.0
// - 3.9 删除 /api/ai/chatGPT，新增 /api/ai/chat（请求/响应同构）
// - 闪卡 V2 无 /api/flashcard/saveEntity；createQuickSources 必填 createdAt；
//   setReviewSetMemberships 使用 cardIDs + mode；queryCards 不支持 reviewSetID 过滤字段
import { describe, it, expect } from "vitest";
import { KernelApiClient, KernelError, type KernelTransport } from "../src/kernel/client";

type Call = { endpoint: string; payload: Record<string, any> };

function makeClient(handlers: Record<string, (payload: Record<string, any>) => unknown>) {
  const calls: Call[] = [];
  const t: KernelTransport = {
    async post(endpoint, payload) {
      calls.push({ endpoint, payload: payload as Record<string, any> });
      const handler = handlers[endpoint];
      if (handler) return { code: 0, msg: "", data: handler(payload as Record<string, any>) };
      return { code: 0, msg: "", data: null };
    },
  };
  return { client: new KernelApiClient(t), calls };
}

async function v2ActiveClient(handlers: Record<string, (payload: Record<string, any>) => unknown>) {
  const made = makeClient({
    "/api/flashcard/getMigrationStatus": () => ({ state: "Active" }),
    ...handlers,
  });
  await made.client.detectFlashcardV2State();
  return made;
}

describe("3.9.0 闪卡 V2 契约", () => {
  it("createRiffDeck 走 mutateEntities 建复习集，payload 带 id/name/限额/默认模式", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/mutateEntities": (payload) => ({
        revisions: [{ entityID: payload.mutations[0].entityID }],
      }),
    });
    const id = await client.createRiffDeck("小驴考试·题库A");
    expect(id).toBeTruthy();
    const call = calls.find((c) => c.endpoint === "/api/flashcard/mutateEntities")!;
    const mutation = call.payload.mutations[0];
    expect(mutation.entityType).toBe("reviewSet");
    expect(mutation.entityID).toBe(id);
    expect(mutation.requireAbsent).toBe(true);
    expect(mutation.payload.id).toBe(id);
    expect(mutation.payload.name).toBe("小驴考试·题库A");
    expect(mutation.payload.defaultReviewMode).toBe("normal");
    expect(typeof mutation.payload.newLimit).toBe("number");
    expect(typeof mutation.payload.reviewLimit).toBe("number");
  });

  it("createRiffDeck 不再请求已删除的 saveEntity", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/mutateEntities": (payload) => ({ revisions: [{ entityID: payload.mutations[0].entityID }] }),
    });
    await client.createRiffDeck("题库B");
    expect(calls.some((c) => c.endpoint === "/api/flashcard/saveEntity")).toBe(false);
  });

  it("addRiffCards：createQuickSources 带必填 createdAt、不带 reviewSetIDs；入组用 cardIDs + mode", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/createQuickSources": () => ({ sourceIDs: ["s1", "s2"], cardIDs: ["c1", "c2"], action: "created" }),
      "/api/flashcard/setReviewSetMemberships": () => ({ memberships: {} }),
    });
    await client.addRiffCards("deck-1", ["20260101120000-ddddddd", "20260101120000-eeeeeee"]);
    const create = calls.find((c) => c.endpoint === "/api/flashcard/createQuickSources")!;
    expect(typeof create.payload.createdAt).toBe("number");
    expect(create.payload.createdAt).toBeGreaterThan(0);
    expect(Object.hasOwn(create.payload, "reviewSetIDs")).toBe(false);
    expect(create.payload.blockIDs).toEqual(["20260101120000-ddddddd", "20260101120000-eeeeeee"]);
    const membership = calls.find((c) => c.endpoint === "/api/flashcard/setReviewSetMemberships")!;
    expect(membership.payload.reviewSetID).toBe("deck-1");
    expect(membership.payload.cardIDs).toEqual(["c1", "c2"]);
    expect(membership.payload.mode).toBe("include");
    expect(Object.hasOwn(membership.payload, "sourceIDs")).toBe(false);
    expect(Object.hasOwn(membership.payload, "action")).toBe(false);
  });

  it("addRiffCards 幂等场景：createQuickSources 不回 cardIDs 时按块反查后入组", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/createQuickSources": () => ({ sourceIDs: [], cardIDs: [], action: "created" }),
      "/api/flashcard/queryCards": () => ({
        cards: [{ card: { id: "existing-c", sourceID: "20260101120000-bbbbbbb" }, reviewState: { state: "new" }, sourceBlockID: "20260101120000-bbbbbbb" }],
      }),
      "/api/flashcard/setReviewSetMemberships": () => ({ memberships: {} }),
    });
    await client.addRiffCards("deck-9", ["20260101120000-bbbbbbb"]);
    const membership = calls.find((c) => c.endpoint === "/api/flashcard/setReviewSetMemberships")!;
    expect(membership.payload.cardIDs).toEqual(["existing-c"]);
    expect(membership.payload.mode).toBe("include");
  });

  it("getDueCards：卡包范围走 previewReviewSet，options 带 returnCards，且无 reviewSetID 过滤字段", async () => {
    const now = Date.now();
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": () => ({
        cards: [
          { card: { id: "c1", sourceID: "20260101120000-ddddddd" }, reviewState: { state: "new", due: now }, sourceBlockID: "20260101120000-ddddddd" },
          { card: { id: "c2", sourceID: "20260101120000-eeeeeee" }, reviewState: { state: "review", due: now + 86_400_000 }, sourceBlockID: "20260101120000-eeeeeee" },
        ],
      }),
    });
    const due = await client.getDueCards("deck-1");
    expect(due).toEqual([{ cardID: "c1", blockID: "20260101120000-ddddddd" }]);
    const call = calls.find((c) => c.endpoint === "/api/flashcard/previewReviewSet")!;
    expect(call.payload.reviewSetID).toBe("deck-1");
    expect(call.payload.options.returnCards).toBe(true);
    expect(call.payload.query).toBeUndefined();
    expect(calls.some((c) => c.endpoint === "/api/flashcard/queryCards")).toBe(false);
  });

  it("getCardIDsByBlockIDs：卡包范围同样走 previewReviewSet，不产生 unsupported 字段", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": () => ({
        cards: [{ card: { id: "c7", sourceID: "20260101120000-aaaaaaa" }, reviewState: { state: "new", stateRevisionID: "r7" }, sourceBlockID: "20260101120000-aaaaaaa" }],
      }),
    });
    const map = await client.getCardIDsByBlockIDs(["20260101120000-aaaaaaa"], "deck-7");
    expect(map.get("20260101120000-aaaaaaa")).toBe("c7");
    const call = calls.find((c) => c.endpoint === "/api/flashcard/previewReviewSet")!;
    expect(call.payload.options.returnCards).toBe(true);
    const queryCalls = calls.filter((c) => c.endpoint === "/api/flashcard/queryCards");
    for (const q of queryCalls) {
      expect(JSON.stringify(q.payload)).not.toContain('"field":"reviewSetID"');
    }
  });
});

describe("3.9.0 内置 AI 端点跨版本", () => {
  it("3.9：/api/ai/chat 命中后不请求旧端点", async () => {
    const { client, calls } = makeClient({ "/api/ai/chat": () => "AI 回复" });
    await expect(client.aiChat("你好")).resolves.toBe("AI 回复");
    expect(calls.map((c) => c.endpoint)).toEqual(["/api/ai/chat"]);
  });

  it("3.8：/api/ai/chat 404 时回退 /api/ai/chatGPT，并缓存旧端点", async () => {
    const { client, calls } = makeClient({
      "/api/ai/chat": () => {
        throw new KernelError("fatal", "/api/ai/chat", "HTTP 404", undefined, 404);
      },
      "/api/ai/chatGPT": () => "旧宿主回复",
    });
    await expect(client.aiChat("第一次")).resolves.toBe("旧宿主回复");
    await expect(client.aiChat("第二次")).resolves.toBe("旧宿主回复");
    expect(calls.map((c) => c.endpoint)).toEqual(["/api/ai/chat", "/api/ai/chatGPT", "/api/ai/chatGPT"]);
  });

  it("业务错误（非端点缺失）不回退旧端点", async () => {
    const { client, calls } = makeClient({
      "/api/ai/chat": () => {
        throw new KernelError("fatal", "/api/ai/chat", "人工智能服务未配置", undefined, -1);
      },
    });
    await expect(client.aiChat("你好")).rejects.toThrowError(KernelError);
    expect(calls.map((c) => c.endpoint)).toEqual(["/api/ai/chat"]);
  });

  it("gin 404 文本被当 JSON 解析失败（非 JSON 响应）同样触发回退", async () => {
    const { client, calls } = makeClient({
      "/api/ai/chat": () => {
        throw new KernelError("fatal", "/api/ai/chat", "非 JSON 响应");
      },
      "/api/ai/chatGPT": () => "旧宿主回复",
    });
    await expect(client.aiChat("你好")).resolves.toBe("旧宿主回复");
    expect(calls.map((c) => c.endpoint)).toEqual(["/api/ai/chat", "/api/ai/chatGPT"]);
  });
});


