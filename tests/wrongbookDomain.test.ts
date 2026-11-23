import { describe, it, expect, vi } from "vitest";
import { WrongbookService } from "../src/domain/wrongbookService";
import { StorageGateway } from "../src/storage/storageGateway";
import type { IHostBridge } from "../src/bridge/hostBridge";
import type { StorageAdapter } from "../src/core/attemptLog";

function createMockStorage(): StorageAdapter {
  const map = new Map<string, any>();
  return {
    async load(key: string) { return map.get(key); },
    async save(key: string, value: any) { map.set(key, value); },
  };
}

describe("WrongbookService (S6 错题本与自诊断复盘服务)", () => {
  it("错因保存、覆盖层状态处置与自诊断反思闭环", async () => {
    const storageGateway = new StorageGateway(createMockStorage());
    const mockBridge: Partial<IHostBridge> = {
      sql: vi.fn().mockResolvedValue([]),
      querySql: vi.fn().mockResolvedValue([]),
      updateBlock: vi.fn().mockResolvedValue(undefined),
      appendBlock: vi.fn().mockResolvedValue(["n-1"]),
      setExamAttrs: vi.fn().mockResolvedValue(undefined),
    };

    const derivedWrongbook = new Map<string, any>();
    const service = new WrongbookService({
      bridge: mockBridge as IHostBridge,
      storage: storageGateway,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
      getDerivedWrongbook: () => derivedWrongbook,
      syncQuestionStudyStateToBlock: async () => {},
      onInvalidate: () => {},
      now: () => 1_000,
    });

    // 1. 记录错因
    await service.saveWrongReason("q-1", "careless");
    expect(await service.loadWrongReason("q-1")).toBe("careless");
    expect(service.wrongReasonMap().get("q-1")).toBe("careless");

    // 2. 处置覆盖层
    derivedWrongbook.set("q-1", { qid: "q-1", status: "active", wrongCount: 1, at: 1_000 });
    await service.setWrongStatus("q-1", "mastered");
    expect(service.wrongOverlay.get("q-1")?.status).toBe("mastered");

    // 3. 自诊断反思
    await service.saveWrongReflection("q-1", "注意审题抓关键字");
    const reflection = await service.loadWrongReflection("q-1");
    expect(reflection?.text).toBe("注意审题抓关键字");
  });
});
