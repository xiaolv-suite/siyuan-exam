import { describe, it, expect, vi } from "vitest";
import { BankDomainService } from "../src/domain/bankService";
import type { IHostBridge } from "../src/bridge/hostBridge";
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
    let removedQidsCalled = false;
    const removed = await service.removeBank("nb-123", () => {
      removedQidsCalled = true;
    });
    expect(removed).toBe(true);
    expect(service.listBanks().length).toBe(0);
  });
});
