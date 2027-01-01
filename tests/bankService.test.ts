import { describe, it, expect, vi } from "vitest";
import { BankDomainService } from "../src/domain/bankService";
import { HostBridge, type IHostBridge } from "../src/bridge/hostBridge";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { StorageGateway } from "../src/storage/storageGateway";
import type { StorageAdapter } from "../src/core/attemptLog";

function createMockStorage(): StorageAdapter {
  const map = new Map<string, any>();
  return {
    async load(key: string) { return map.get(key); },
    async save(key: string, value: any) { map.set(key, value); },
  };
}

describe("BankDomainService (S4 题库中心领域服务)", () => {
  it("创建题库、重命名与移除完整生命周期", async () => {
    const storageGateway = new StorageGateway(createMockStorage());
    const mockBridge: Partial<IHostBridge> = {
      listNotebooks: vi.fn().mockResolvedValue([]),
      createNotebook: vi.fn().mockResolvedValue("nb-123"),
      createDocWithMd: vi.fn().mockResolvedValue("doc-123"),
      appendQuestions: vi.fn().mockResolvedValue([]),
      listQuestions: vi.fn().mockResolvedValue([]),
    };

    const service = new BankDomainService({
      bridge: mockBridge as IHostBridge,
      storage: storageGateway,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
    });

    // 1. 创建题库
    const bank = await service.createBank("考研政治");
    expect(bank.id).toBe("nb-123");
    expect(bank.name).toBe("考研政治");
    expect(service.listBanks().length).toBe(1);

    // 2. 路径限定
    const qualified = service.qualifyBankHPath("nb-123", "第一章/马原");
    expect(qualified).toEqual({ notebookId: "nb-123", hpath: "/第一章/马原" });

    // 3. 重命名题库
    const renamed = await service.renameBank("nb-123", "2026考研政治");
    expect(renamed.name).toBe("2026考研政治");
    expect(service.getBank("nb-123")?.name).toBe("2026考研政治");

    // 4. 移除题库
    const removed = await service.removeBank("nb-123");
    expect(removed).toBe(true);
    expect(service.listBanks().length).toBe(0);
  });

  it("统一空间子目录题库导出回退查询经 sqlPaged 强制 LIMIT/OFFSET 分页", async () => {
    const sqlStmts: string[] = [];
    const transport: KernelTransport = {
      async post(endpoint, payload) {
        if (endpoint === "/api/query/sql") {
          const stmt = String((payload as any)?.stmt ?? "");
          sqlStmts.push(stmt);
          if (stmt.startsWith("SELECT id, hpath FROM blocks WHERE box='nb-1' AND type='d'")) {
            return {
              code: 0,
              data: [
                { id: "doc-root", hpath: "/子题库/根" },
                { id: "doc-child", hpath: "/子题库/根/子" },
              ],
            };
          }
          return { code: 0, data: [] };
        }
        if (endpoint === "/api/export/exportSY") {
          return { code: 0, msg: "", data: { zip: "/export/子题库.sy.zip" } };
        }
        return { code: 0, msg: "", data: null };
      },
    };
    const bridge = new HostBridge(new KernelApiClient(transport));
    const service = new BankDomainService({
      bridge,
      storage: new StorageGateway(createMockStorage()),
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
    });
    service.setBanks([
      {
        id: "bank-sub-1",
        notebookId: "nb-1",
        rootHPath: "/子题库/根",
        name: "子题库",
        createdAt: 1_700_000_000_000,
      },
    ]);

    const res = await service.exportBankSyZip("bank-sub-1");
    expect(res.filename).toBe("子题库.sy.zip");
    const fallbackStmt = sqlStmts.find((stmt) =>
      stmt.startsWith("SELECT id, hpath FROM blocks WHERE box='nb-1' AND type='d'"),
    );
    expect(fallbackStmt).toBeDefined();
    expect(fallbackStmt).toMatch(/LIMIT\s+1000\s+OFFSET\s+0/i);
  });
});
