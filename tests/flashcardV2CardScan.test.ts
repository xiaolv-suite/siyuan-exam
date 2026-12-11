// 思源 3.9.0 闪卡 V2：`custom-riff-decks` 不再写入后的"已制卡块"发现链路。
// 依据：siyuan-note/siyuan v3.9.0
// - kernel/model/flashcard.go:1110-1130：V2 激活后旧事务入口直接 return，不写块属性
// - kernel/flashcard/query.go:66-95：queryCards 查询字段白名单（不含 reviewSetID）
// 目标：导入闪卡题 / 导出同步快照在 V2 下能看到 3.9 之后新增的卡片，Legacy 口径不变。
import { describe, it, expect } from "vitest";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { AppSyncExportService } from "../src/domain/appSyncExportService";

type Call = { endpoint: string; payload: Record<string, any> };

function makeClient(handlers: Record<string, (payload: Record<string, any>) => unknown>) {
  const calls: Call[] = [];
  const t: KernelTransport = {
    async post(endpoint, payload) {
      calls.push({ endpoint, payload: payload as Record<string, any> });
      const handler = handlers[endpoint];
      if (!handler) return { code: 0, msg: "", data: null };
      const data = handler(payload as Record<string, any>);
      if (data instanceof Error) throw data;
      return { code: 0, msg: "", data };
    },
  };
  return { client: new KernelApiClient(t), calls };
}

const BLOCK_A = "20260101120000-abcdefg";
const BLOCK_B = "20260101120001-bcdefgh";

describe("3.9.0 闪卡 V2 已制卡块发现", () => {
  it("V2 Active 时用 queryCards 返回去重后的合法源块 ID", async () => {
    const { client, calls } = makeClient({
      "/api/flashcard/getMigrationStatus": () => ({ state: "Active" }),
      "/api/flashcard/queryCards": () => ({
        cards: [
          { sourceBlockID: BLOCK_A },
          { card: { sourceID: BLOCK_B } },
          { primaryRefID: "20260101120002-cdefghi" },
          { sourceBlockID: BLOCK_A },
          { sourceBlockID: "not-a-block-id" },
        ],
      }),
    });
    const ids = await client.listFlashcardV2SourceBlockIDs(100);
    expect(ids).toEqual([BLOCK_A, BLOCK_B, "20260101120002-cdefghi"]);
    const query = calls.find((c) => c.endpoint === "/api/flashcard/queryCards")!;
    expect(query.payload.options.limit).toBe(100);
    expect(query.payload.options.offset).toBe(0);
    expect(Object.hasOwn(query.payload, "query")).toBe(false);
  });

  it("V2 超过单页上限时按 offset 翻页，取满上限即停", async () => {
    let seq = 0;
    const { client, calls } = makeClient({
      "/api/flashcard/getMigrationStatus": () => ({ state: "Active" }),
      "/api/flashcard/queryCards": (payload) => {
        const count = Math.min(100, 250 - Number(payload.options.offset ?? 0));
        return {
          cards: Array.from({ length: count }, () => {
            seq += 1;
            return { sourceBlockID: `20260101${String(seq).padStart(6, "0")}-abcdefg` };
          }),
        };
      },
    });
    const ids = await client.listFlashcardV2SourceBlockIDs(250);
    expect(ids).toHaveLength(250);
    const queries = calls.filter((c) => c.endpoint === "/api/flashcard/queryCards");
    expect(queries).toHaveLength(3);
    expect(queries.map((c) => c.payload.options.offset)).toEqual([0, 100, 200]);
  });

  it("Legacy 宿主不请求 V2 端点，返回空数组（调用方保持旧 SQL 口径）", async () => {
    const { client, calls } = makeClient({
      "/api/flashcard/getMigrationStatus": () => ({ state: "Legacy" }),
    });
    await expect(client.listFlashcardV2SourceBlockIDs()).resolves.toEqual([]);
    expect(calls.some((c) => c.endpoint === "/api/flashcard/queryCards")).toBe(false);
  });

  it("V2 查询异常时不抛错，退化为空数组", async () => {
    const { client } = makeClient({
      "/api/flashcard/getMigrationStatus": () => ({ state: "Active" }),
      "/api/flashcard/queryCards": () => new Error("boom"),
    });
    await expect(client.listFlashcardV2SourceBlockIDs()).resolves.toEqual([]);
  });
});

describe("AppSyncExportService.searchRiffCardBlocks 双轨合并", () => {
  function makeApp(options: {
    legacyRows: Array<Record<string, string>>;
    v2Ids?: string[];
    extraRows?: Array<Record<string, string>>;
    withV2Method?: boolean;
  }) {
    const sqlStatements: string[] = [];
    const app = {
      kernelOnline: true,
      bridge: {
        async sql(stmt: string) {
          sqlStatements.push(stmt);
          if (stmt.includes("JOIN attributes")) return options.legacyRows;
          return options.extraRows ?? [];
        },
        ...(options.withV2Method === false
          ? {}
          : { async listFlashcardV2SourceBlockIDs() { return options.v2Ids ?? []; } }),
      },
    } as unknown as ConstructorParameters<typeof AppSyncExportService>[0];
    return { svc: new AppSyncExportService(app), sqlStatements };
  }

  it("V2 新增卡按块 ID 补齐内容，与存量卡去重合并", async () => {
    const { svc, sqlStatements } = makeApp({
      legacyRows: [{ id: BLOCK_A, content: "存量卡", root_id: "root-a", hpath: "/A" }],
      v2Ids: [BLOCK_A, BLOCK_B],
      extraRows: [{ id: BLOCK_B, content: "V2 新卡", root_id: "root-b", hpath: "/B" }],
    });
    const blocks = await svc.searchRiffCardBlocks();
    expect(blocks.map((b) => b.id)).toEqual([BLOCK_A, BLOCK_B]);
    expect(blocks[1].displayContent).toBe("V2 新卡");
    expect(blocks[1].rootId).toBe("root-b");
    const backfillSql = sqlStatements.find((s) => s.includes("id IN ("));
    expect(backfillSql).toContain(`'${BLOCK_B}'`);
    expect(backfillSql).not.toContain(`'${BLOCK_A}'`);
  });

  it("宿主没有 V2 能力（Legacy/旧桥）时只返回存量卡", async () => {
    const { svc, sqlStatements } = makeApp({
      legacyRows: [{ id: BLOCK_A, content: "存量卡", root_id: "root-a", hpath: "/A" }],
      withV2Method: false,
    });
    const blocks = await svc.searchRiffCardBlocks();
    expect(blocks.map((b) => b.id)).toEqual([BLOCK_A]);
    expect(sqlStatements.some((s) => s.includes("id IN ("))).toBe(false);
  });
});
