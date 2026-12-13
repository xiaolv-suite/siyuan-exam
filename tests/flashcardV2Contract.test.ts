// 思源 3.9.0 契约回归：插件 API/闪卡 V2/内置 AI 端点跨版本兼容
// 依据：siyuan-note/siyuan v3.9.0
// - 3.9 删除 /api/ai/chatGPT，新增 /api/ai/chat（请求/响应同构）
// - 闪卡 V2 无 /api/flashcard/saveEntity；createQuickSources 必填 createdAt；
//   setReviewSetMemberships 使用 cardIDs + mode；queryCards 不支持 reviewSetID 过滤字段
import { describe, it, expect, vi } from "vitest";
import { KernelApiClient, KernelError, type KernelTransport } from "../src/kernel/client";

type Call = { endpoint: string; payload: Record<string, any>; options?: Record<string, any> };

function makeClient(handlers: Record<string, (payload: Record<string, any>) => unknown>) {
  const calls: Call[] = [];
  const t: KernelTransport = {
    async post(endpoint, payload, options) {
      calls.push({ endpoint, payload: payload as Record<string, any>, options: options as Record<string, any> });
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
    // 3.9.0：sortBy 只走白名单枚举；groupBySource 与 sortBy 互斥，不能同时出现。
    expect(call.payload.options.sortBy).toBe("due");
    expect(call.payload.options.groupBySource).toBeUndefined();
    expect(call.payload.query).toBeUndefined();
    // 兼容性读请求静默，避免宿主把内核英文裸错弹成 toast。
    expect(call.options?.silent).toBe(true);
    expect(calls.some((c) => c.endpoint === "/api/flashcard/queryCards")).toBe(false);
  });

  it("getDueCards：超过单页 500 张时按 limit/offset 翻页取全，不只取首屏", async () => {
    const now = Date.now();
    const total = 503;
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": (payload) => {
        const limit = Number(payload.options.limit ?? 0);
        const offset = Number(payload.options.offset ?? 0);
        const count = Math.max(0, Math.min(limit, total - offset));
        return {
          cards: Array.from({ length: count }, (_, i) => {
            const idx = offset + i;
            return {
              card: { id: `c-${idx}`, sourceID: `s-${idx}` },
              reviewState: { state: "new", due: now - 1000 },
              sourceBlockID: `20260101120000-${String(idx).padStart(7, "0")}`,
            };
          }),
        };
      },
    });
    const due = await client.getDueCards("deck-big");
    expect(due).toHaveLength(total);
    const previews = calls.filter((c) => c.endpoint === "/api/flashcard/previewReviewSet");
    expect(previews).toHaveLength(2);
    expect(previews[0].payload.options.offset).toBe(0);
    expect(previews[0].payload.options.limit).toBe(500);
    expect(previews[1].payload.options.offset).toBe(500);
  });

  it("detectFlashcardV2State 迁移态探测带 silent:true，3.8 缺端点不弹英文裸错", async () => {
    const { calls } = await v2ActiveClient({});
    const migration = calls.find((c) => c.endpoint === "/api/flashcard/getMigrationStatus")!;
    expect(migration.options?.silent).toBe(true);
  });

  it("probe().riff 认 V2-only：V2 Active 不依赖旧 riff；V2 不可用时 legacy riff 仍保活", async () => {
    const v2Only = makeClient({
      "/api/system/version": () => ({ version: "3.9.0" }),
      "/api/flashcard/getMigrationStatus": () => ({ state: "Active" }),
      "/api/riff/getRiffDecks": () => { throw new Error("legacy riff unavailable"); },
    });
    const p1 = await v2Only.client.probe();
    expect(p1.riff).toBe(true);

    const legacyOnly = makeClient({
      "/api/system/version": () => ({ version: "3.8.5" }),
      "/api/flashcard/getMigrationStatus": () => { throw new Error("404 not found"); },
      "/api/riff/getRiffDecks": () => ({ decks: [] }),
    });
    const p2 = await legacyOnly.client.probe();
    expect(p2.riff).toBe(true);
  });

  it("getDueCards：3.9 内核拒绝 groupBySource+sortBy 组合时不会发送该组合，并返回到期卡", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const now = Date.now();
    const { client, calls } = await v2ActiveClient({
      // 复现 v3.9.0 kernel/flashcard/query_sql.go:171-181：
      // groupBySource 与 sortBy 同传即返回 "unsupported flashcard card sort"。
      "/api/flashcard/previewReviewSet": (payload) => {
        if (payload.options.sortBy && payload.options.groupBySource) {
          throw new KernelError("fatal", "/api/flashcard/previewReviewSet", "unsupported flashcard card sort", undefined, -1);
        }
        return {
          cards: [
            { card: { id: "c-due", sourceID: "20260101120000-ddddddd" }, reviewState: { state: "new", due: now }, sourceBlockID: "20260101120000-ddddddd" },
            { card: { id: "c-later", sourceID: "20260101120000-eeeeeee" }, reviewState: { state: "review", due: now + 3_600_000 }, sourceBlockID: "20260101120000-eeeeeee" },
          ],
        };
      },
    });
    const due = await client.getDueCards("deck-1");
    expect(due).toEqual([{ cardID: "c-due", blockID: "20260101120000-ddddddd" }]);
    for (const call of calls.filter((c) => c.endpoint === "/api/flashcard/previewReviewSet")) {
      expect(call.payload.options.groupBySource).toBeUndefined();
    }
    vi.restoreAllMocks();
  });

  it("getDueCards：内核拒绝 sortBy 时自动去参重试，仍返回到期卡且无英文裸错", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const now = Date.now();
    let previewCount = 0;
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": (payload) => {
        previewCount += 1;
        if (payload.options.sortBy) {
          throw new KernelError("fatal", "/api/flashcard/previewReviewSet", "unsupported flashcard card sort", undefined, -1);
        }
        return {
          cards: [
            { card: { id: "c-a", sourceID: "20260101120000-aaaaaaa" }, reviewState: { state: "new", due: now - 2000 }, sourceBlockID: "20260101120000-aaaaaaa" },
            { card: { id: "c-b", sourceID: "20260101120000-bbbbbbb" }, reviewState: { state: "new", due: now - 1000 }, sourceBlockID: "20260101120000-bbbbbbb" },
          ],
        };
      },
    });
    const due = await client.getDueCards("deck-1");
    expect(previewCount).toBe(2);
    const previews = calls.filter((c) => c.endpoint === "/api/flashcard/previewReviewSet");
    expect(previews).toHaveLength(2);
    expect(previews[0].payload.options.sortBy).toBe("due");
    expect(Object.hasOwn(previews[1].payload.options, "sortBy")).toBe(false);
    // 客户端按 due 升序：更早到期的 c-a 在前
    expect(due).toEqual([
      { cardID: "c-a", blockID: "20260101120000-aaaaaaa" },
      { cardID: "c-b", blockID: "20260101120000-bbbbbbb" },
    ]);
    expect(warn.mock.calls.some((args) => String(args[0]).includes("排序参数"))).toBe(true);
    vi.restoreAllMocks();
  });

  it("getDueCards：previewReviewSet 不回 sourceBlockID 时按 orderedCardIDs 反查来源块", async () => {
    const now = Date.now();
    const { client, calls } = await v2ActiveClient({
      // 3.9.0 preview 只回 CardSearchResult，没有 sourceBlockID（仅 queryCards 转化该字段）
      "/api/flashcard/previewReviewSet": () => ({
        cards: [
          { card: { id: "c-no-block-1", sourceID: "3efe7181-34a8-5b1e-afaf-c35847732b8c" }, reviewState: { state: "new", due: now - 1000 } },
          { card: { id: "c-no-block-2", sourceID: "3efe7181-34a8-5b1e-afaf-c35847732b9d" }, reviewState: { state: "review", due: now + 60_000 } },
        ],
      }),
      "/api/flashcard/queryCards": (payload) => ({
        cards: payload.options.orderedCardIDs.map((id: string) => ({
          card: { id },
          reviewState: { state: "new", due: now - 1000 },
          sourceBlockID: id === "c-no-block-1" ? "20260101120000-aaaaaaa" : "20260101120000-bbbbbbb",
        })),
      }),
    });
    const due = await client.getDueCards("deck-1");
    expect(due).toEqual([{ cardID: "c-no-block-1", blockID: "20260101120000-aaaaaaa" }]);
    const lookup = calls.find((c) => c.endpoint === "/api/flashcard/queryCards")!;
    expect(lookup.payload.options.orderedCardIDs).toEqual(["c-no-block-1"]);
    expect(lookup.payload.options.groupBySource).toBe(false);
    expect(lookup.payload.options.returnCards).toBe(true);
    expect(lookup.options?.silent).toBe(true);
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

  it("getCardIDsByBlockIDs：previewReviewSet 不回 sourceBlockID 时按 orderedCardIDs 反查来源块（r6 P1#2）", async () => {
    const BLOCK = "20260101120000-aaaaaaa";
    const { client, calls } = await v2ActiveClient({
      // 3.9.0 previewReviewSet 只回 CardSearchResult，没有 sourceBlockID（仅 queryCards 转化该字段）
      "/api/flashcard/previewReviewSet": () => ({
        cards: [{ card: { id: "c-recite", sourceID: "3efe7181-34a8-5b1e-afaf-c35847732b8c" }, reviewState: { state: "new" } }],
      }),
      "/api/flashcard/queryCards": (payload) => ({
        cards: payload.options.orderedCardIDs.map((id: string) => ({
          card: { id },
          reviewState: { state: "new" },
          sourceBlockID: BLOCK,
        })),
      }),
    });

    const map = await client.getCardIDsByBlockIDs([BLOCK], "deck-recite");

    expect(map.get(BLOCK)).toBe("c-recite");
    const lookup = calls.find((c) => c.endpoint === "/api/flashcard/queryCards")!;
    expect(lookup.payload.options.orderedCardIDs).toEqual(["c-recite"]);
    expect(lookup.payload.options.groupBySource).toBe(false);
    expect(lookup.payload.options.returnCards).toBe(true);
    expect(lookup.options?.silent).toBe(true);
  });

  it("getCardIDsByBlockIDs：来源块反查按 100 分片，250 张卡不丢卡（r6 P1#2）", async () => {
    const blocks = Array.from({ length: 250 }, (_, i) => `20260101${String(i).padStart(6, "0")}-abcdefg`);
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": () => ({
        cards: blocks.map((_, i) => ({ card: { id: `c-${i}`, sourceID: `uuid-${i}` }, reviewState: { state: "new" } })),
      }),
      "/api/flashcard/queryCards": (payload) => ({
        cards: payload.options.orderedCardIDs.map((id: string) => {
          const index = Number(id.replace("c-", ""));
          return { card: { id }, reviewState: { state: "new" }, sourceBlockID: blocks[index] };
        }),
      }),
    });

    const map = await client.getCardIDsByBlockIDs(blocks, "deck-big");

    expect(map.size).toBe(250);
    for (const block of blocks) expect(map.has(block)).toBe(true);
    const lookups = calls.filter((c) => c.endpoint === "/api/flashcard/queryCards");
    expect(lookups.map((c) => c.payload.options.orderedCardIDs.length)).toEqual([100, 100, 50]);
    for (const lookup of lookups) {
      expect(lookup.payload.options.orderedCardIDs.length).toBeLessThanOrEqual(100);
      expect(lookup.payload.options.limit).toBe(lookup.payload.options.orderedCardIDs.length);
    }
  });

  it("getCardIDsByBlockIDs：来源块反查失败时上抛，不返回空 Map 静默当成功（r6 P1#2）", async () => {
    const BLOCK = "20260101120000-aaaaaaa";
    const { client } = await v2ActiveClient({
      "/api/flashcard/previewReviewSet": () => ({
        cards: [{ card: { id: "c-unknown", sourceID: "3efe7181-34a8-5b1e-afaf-c35847732b8c" }, reviewState: { state: "new" } }],
      }),
      "/api/flashcard/queryCards": () => {
        throw new Error("queryCards down");
      },
    });

    await expect(client.getCardIDsByBlockIDs([BLOCK], "deck-broken")).rejects.toThrow();
  });
});

describe("3.9.0 V2 同源多卡与评级修订自愈（WO-04）", () => {
  const BLOCK_A = "20260101120000-abcdefg";
  const BLOCK_B = "20260101120001-bcdefgh";

  it("addRiffCards 按块反查时把同源多卡全部纳入卡包", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/createQuickSources": () => ({ sourceIDs: [], cardIDs: ["c-new"], action: "created" }),
      "/api/flashcard/queryCards": () => ({
        cards: [
          { card: { id: "c-a1" }, reviewState: { stateRevisionID: "r-a1" }, sourceBlockID: BLOCK_A },
          { card: { id: "c-a2" }, reviewState: { stateRevisionID: "r-a2" }, sourceBlockID: BLOCK_A },
          { card: { id: "c-b1" }, reviewState: {}, sourceBlockID: BLOCK_B },
        ],
      }),
      "/api/flashcard/setReviewSetMemberships": () => ({ memberships: {} }),
    });

    await client.addRiffCards("deck-multi", [BLOCK_A]);

    const membership = calls.find((c) => c.endpoint === "/api/flashcard/setReviewSetMemberships")!;
    expect(new Set(membership.payload.cardIDs)).toEqual(new Set(["c-new", "c-a1", "c-a2"]));
    expect(membership.payload.cardIDs).not.toContain("c-b1");
    expect(membership.payload.reviewSetID).toBe("deck-multi");
    expect(membership.payload.mode).toBe("include");
  });

  it("reviewRiffCard 缓存未命中时按 cardId 反查一次 stateRevisionID 再评级", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({
        session: { id: payload.sessionID },
        // 会话卡不带修订时走卡片反查兜底（冷启动场景）。
        sessionCards: [{ cardID: "c-cold", stateRevisionID: "" }],
      }),
      "/api/flashcard/queryCards": () => ({
        cards: [{ card: { id: "c-cold" }, reviewState: { stateRevisionID: "rev-live" }, sourceBlockID: BLOCK_A }],
      }),
      "/api/flashcard/reviewCard": () => ({ reviewState: { stateRevisionID: "rev-next" } }),
    });

    await client.reviewRiffCard("c-cold", "deck-1", 3);

    const lookup = calls.find((c) => c.endpoint === "/api/flashcard/queryCards")!;
    expect(lookup.payload.options.orderedCardIDs).toEqual(["c-cold"]);
    expect(lookup.payload.options.returnCards).toBe(true);
    const review = calls.find((c) => c.endpoint === "/api/flashcard/reviewCard")!;
    expect(review.payload.cardID).toBe("c-cold");
    expect(review.payload.stateRevisionID).toBe("rev-live");
    expect(typeof review.payload.sessionID).toBe("string");
  });

  it("修订缓存上限 2000：超限淘汰最旧条目，评级时按需反查最新 revision", async () => {
    const blocks = Array.from({ length: 2001 }, (_, i) => `20260101${String(i).padStart(6, "0")}-abcdefg`);
    const cards = blocks.map((blockID, i) => ({
      card: { id: `c-${i}` },
      reviewState: { stateRevisionID: `rev-${i}` },
      sourceBlockID: blockID,
    }));
    let lookupCalls = 0;
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({
        session: { id: payload.sessionID },
        sessionCards: [{ cardID: "c-0", stateRevisionID: "" }],
      }),
      "/api/flashcard/previewReviewSet": () => ({ cards }),
      "/api/flashcard/queryCards": () => {
        lookupCalls++;
        return {
          cards: [{ card: { id: "c-0" }, reviewState: { stateRevisionID: "rev-0-live" }, sourceBlockID: blocks[0] }],
        };
      },
      "/api/flashcard/reviewCard": () => ({ reviewState: { stateRevisionID: "rev-next" } }),
    });

    await client.getCardIDsByBlockIDs(blocks, "deck-cap");
    expect(lookupCalls).toBe(0);

    await client.reviewRiffCard("c-0", "deck-cap", 3);
    expect(lookupCalls).toBe(1);
    const review = calls.find((c) => c.endpoint === "/api/flashcard/reviewCard")!;
    expect(review.payload.stateRevisionID).toBe("rev-0-live");
  });

  it("reviewRiffCard 已有缓存修订时不再多发 queryCards 反查", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({
        session: { id: payload.sessionID },
        sessionCards: [{ cardID: "c-cached", stateRevisionID: "" }],
      }),
      "/api/flashcard/previewReviewSet": () => ({
        cards: [{ card: { id: "c-cached" }, reviewState: { stateRevisionID: "rev-cached" }, sourceBlockID: BLOCK_A }],
      }),
      "/api/flashcard/reviewCard": () => ({ reviewState: { stateRevisionID: "rev-next" } }),
    });

    await client.getCardIDsByBlockIDs([BLOCK_A], "deck-1");
    await client.reviewRiffCard("c-cached", "deck-1", 4);

    expect(calls.some((c) => c.endpoint === "/api/flashcard/queryCards")).toBe(false);
    const review = calls.find((c) => c.endpoint === "/api/flashcard/reviewCard")!;
    expect(review.payload.stateRevisionID).toBe("rev-cached");
  });
});

describe("3.9.0 闪卡学习会话（r6 P1）", () => {
  it("reviewRiffCard：先 startSession（显式 cardIDs）→ 带 sessionID 评分 → finishSession", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({
        session: { id: payload.sessionID },
        sessionCards: [{ cardID: "c-recite", stateRevisionID: "rev-session", status: "queued" }],
      }),
      "/api/flashcard/reviewCard": () => ({ event: { eventID: "evt-1" }, reviewState: { stateRevisionID: "rev-next" } }),
      "/api/flashcard/finishSession": () => ({ status: "completed" }),
    });

    await client.reviewRiffCard("c-recite", "deck-1", 3);

    const starts = calls.filter((c) => c.endpoint === "/api/flashcard/startSession");
    const reviews = calls.filter((c) => c.endpoint === "/api/flashcard/reviewCard");
    const finishes = calls.filter((c) => c.endpoint === "/api/flashcard/finishSession");
    expect(starts).toHaveLength(1);
    expect(reviews).toHaveLength(1);
    expect(finishes).toHaveLength(1);

    const start = starts[0].payload;
    expect(typeof start.sessionID).toBe("string");
    expect(start.sessionID.length).toBeGreaterThan(0);
    expect(start.cardIDs).toEqual(["c-recite"]);
    expect(start.reviewSetID).toBe("deck-1");
    expect(start.reviewMode).toBe("normal");
    expect(start.newLimit).toBeGreaterThan(0);
    expect(start.reviewLimit).toBeGreaterThan(0);
    expect(start.includeBuried).toBe(false);
    expect(start.includeSuspended).toBe(false);
    expect(start.includePaused).toBe(false);

    const review = reviews[0].payload;
    expect(review.sessionID).toBe(start.sessionID);
    expect(review.cardID).toBe("c-recite");
    expect(review.stateRevisionID).toBe("rev-session");
    expect(review.reviewMode).toBe("normal");
    expect(review.reviewSetID).toBe("deck-1");

    expect(finishes[0].payload.sessionID).toBe(start.sessionID);
    expect(finishes[0].payload.status).toBe("completed");
  });

  it("内核以 requires a study session 拒绝时自动重建会话并重试一次", async () => {
    let reviewAttempts = 0;
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({
        session: { id: payload.sessionID },
        sessionCards: [{ cardID: "c-retry", stateRevisionID: "" }],
      }),
      "/api/flashcard/reviewCard": () => {
        reviewAttempts += 1;
        if (reviewAttempts === 1) {
          throw new KernelError("fatal", "/api/flashcard/reviewCard", "flashcard review set requires a study session", undefined, -1);
        }
        return { reviewState: { stateRevisionID: "rev-ok" } };
      },
      "/api/flashcard/finishSession": () => ({}),
    });

    await client.reviewRiffCard("c-retry", "deck-1", 4);

    const starts = calls.filter((c) => c.endpoint === "/api/flashcard/startSession");
    const reviews = calls.filter((c) => c.endpoint === "/api/flashcard/reviewCard");
    expect(reviewAttempts).toBe(2);
    expect(starts).toHaveLength(2);
    expect(reviews).toHaveLength(2);
    expect(reviews[1].payload.sessionID).not.toBe(reviews[0].payload.sessionID);
    expect(reviews[1].payload.sessionID).toBe(starts[1].payload.sessionID);
  });

  it("startSession 失败时抛中文可重试错误，不直出内核英文原文", async () => {
    const { client } = await v2ActiveClient({
      "/api/flashcard/startSession": () => {
        throw new KernelError("fatal", "/api/flashcard/startSession", "scheduler preset []", undefined, -1);
      },
    });

    await expect(client.reviewRiffCard("c-x", "deck-1", 3)).rejects.toMatchObject({
      name: "FlashcardStudySessionError",
    });
    await expect(client.reviewRiffCard("c-x", "deck-1", 3)).rejects.toThrowError(/复习会话/);
  });

  it("卡片未进入到期会话时抛中文错误，并放弃该会话", async () => {
    const { client, calls } = await v2ActiveClient({
      "/api/flashcard/startSession": (payload) => ({ session: { id: payload.sessionID }, sessionCards: [] }),
      "/api/flashcard/finishSession": () => ({}),
    });

    await expect(client.reviewRiffCard("c-not-due", "deck-1", 3)).rejects.toThrowError(/到期复习队列/);
    const finish = calls.find((c) => c.endpoint === "/api/flashcard/finishSession")!;
    expect(finish.payload.status).toBe("abandoned");
  });

  it("Legacy / V2 未激活时保持原 /api/riff/reviewRiffCard 路径，不建会话", async () => {
    const { client, calls } = makeClient({
      "/api/riff/reviewRiffCard": () => ({}),
    });

    await client.reviewRiffCard("c-legacy", "deck-legacy", 3);

    expect(calls.map((c) => c.endpoint)).toEqual(["/api/riff/reviewRiffCard"]);
    expect(calls[0].payload).toEqual({
      cardID: "c-legacy",
      deckID: "deck-legacy",
      rating: 3,
      reviewedCards: [],
    });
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


