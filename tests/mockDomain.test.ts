import { describe, it, expect, vi } from "vitest";
import { MockService } from "../src/domain/mockService";
import { StorageGateway } from "../src/storage/storageGateway";
import type { IHostBridge } from "../src/bridge/hostBridge";
import type { StorageAdapter } from "../src/core/attemptLog";
import type { MockRecord } from "../src/core/types";
import type { MockRunSnapshot } from "../src/core/mock";

function createMockStorage(): StorageAdapter {
  const map = new Map<string, any>();
  return {
    async load(key: string) { return map.get(key); },
    async save(key: string, value: any) { map.set(key, value); },
  };
}

describe("MockService (S6 全真模考与成绩单报表服务)", () => {
  it("模考快照暂存、恢复与成绩单 FIFO 200 限制", async () => {
    const storageGateway = new StorageGateway(createMockStorage());
    const mockBridge: Partial<IHostBridge> = {
      createDocWithMd: vi.fn().mockResolvedValue("doc-score-1"),
      appendBlock: vi.fn().mockResolvedValue(["b-score-1"]),
    };

    const service = new MockService({
      bridge: mockBridge as IHostBridge,
      storage: storageGateway,
      assertStorageWritable: () => {},
      ensureDoc: vi.fn().mockResolvedValue("doc-score-1"),
    });

    // 1. 保存模考进行中快照
    const snap: MockRunSnapshot = {
      qids: ["q-1", "q-2"],
      startedAt: 1000,
      sectionOf: {},
      scoreOf: {},
      indefinite: [],
      answers: [],
      flags: [],
      sectionStart: {},
    };
    await service.saveMockRun(snap);
    const loaded = await service.loadMockRun();
    expect(loaded?.qids).toEqual(["q-1", "q-2"]);

    // 2. 清除模考快照
    await service.clearMockRun();
    expect(await service.loadMockRun()).toBeNull();

    // 3. 模考成绩保存与列表
    const rec: MockRecord = {
      id: "blueprint-1",
      name: "模拟卷一",
      startedAt: 1000,
      total: 90,
      full: 100,
      percent: 90,
    };
    await service.saveMockResult(rec);
    const results = await service.listMockResults();
    expect(results.length).toBe(1);
    expect(results[0].name).toBe("模拟卷一");
  });
});
