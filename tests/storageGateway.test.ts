import { describe, it, expect, vi } from "vitest";
import { StorageGateway } from "../src/storage/storageGateway";
import type { StorageAdapter } from "../src/core/attemptLog";

function createMockStorage(): StorageAdapter & { data: Map<string, any>; loadCount: number; saveCount: number } {
  const data = new Map<string, any>();
  return {
    data,
    loadCount: 0,
    saveCount: 0,
    async load(key: string) {
      this.loadCount++;
      return data.get(key);
    },
    async save(key: string, value: any) {
      this.saveCount++;
      data.set(key, value);
    },
  };
}

describe("StorageGateway (S2 存储网关与锁收敛)", () => {
  it("读写串行化与 SaveGate 集成", async () => {
    const storage = createMockStorage();
    const gateway = new StorageGateway(storage);

    await gateway.saveAux("test-key", { hello: "world" });
    const loaded = await gateway.loadAux<{ hello: string }>("test-key");
    expect(loaded).toEqual({ hello: "world" });
    expect(gateway.saves.state("test-key")).toBe("confirmed");
  });

  it("读取失败时记录错误并阻断覆盖写入 (assertStorageWritable)", async () => {
    const storage: StorageAdapter = {
      async load() {
        throw new Error("Disk I/O error");
      },
      async save() {},
    };
    const gateway = new StorageGateway(storage);

    await expect(gateway.loadAux("banks")).rejects.toThrow("Disk I/O error");
    expect(gateway.storageReadErrors.has("banks")).toBe(true);
    expect(gateway.storageReadonly).toBe(true);

    expect(() => gateway.assertStorageWritable()).toThrow("插件数据读取失败，已暂停写入");
    await expect(gateway.saveAux("banks", [])).rejects.toThrow("读取失败，已暂停覆盖写入");
  });

  it("flush 使用 Promise.allSettled 排空慢链与失败链", async () => {
    const storage = createMockStorage();
    const gateway = new StorageGateway(storage);

    let slowResolved = false;
    let failedSettled = false;

    // 慢链
    gateway.queueStorageWrite("slow-key", async () => {
      await new Promise((r) => setTimeout(r, 50));
      slowResolved = true;
    });

    // 失败链
    gateway.queueStorageWrite("fail-key", async () => {
      await new Promise((r) => setTimeout(r, 20));
      failedSettled = true;
      throw new Error("Write failed intentional");
    });

    expect(gateway.getActiveWriteKeys().length).toBe(2);

    await gateway.flush();

    expect(slowResolved).toBe(true);
    expect(failedSettled).toBe(true);
    expect(gateway.getActiveWriteKeys().length).toBe(0);
  });

  it("flush 能够排空在排空期间并发注入的新写链（多轮循环全排空）", async () => {
    const storage = createMockStorage();
    const gateway = new StorageGateway(storage);

    let round1Done = false;
    let round2Done = false;

    gateway.queueStorageWrite("round1", async () => {
      await new Promise((r) => setTimeout(r, 20));
      round1Done = true;
      // 写入期间并发触发新写入
      gateway.queueStorageWrite("round2", async () => {
        await new Promise((r) => setTimeout(r, 20));
        round2Done = true;
      });
    });

    await gateway.flush();

    expect(round1Done).toBe(true);
    expect(round2Done).toBe(true);
    expect(gateway.getActiveWriteKeys().length).toBe(0);
  });

  it("flush 超出最大轮次限制时显式抛错", async () => {
    const storage = createMockStorage();
    const gateway = new StorageGateway(storage);

    let chainCount = 0;
    const addChainedWrite = () => {
      chainCount++;
      if (chainCount <= 5) {
        gateway.queueStorageWrite(`chained-${chainCount}`, async () => {
          await new Promise((r) => setTimeout(r, 10));
          addChainedWrite();
        });
      }
    };
    addChainedWrite();

    // 限制仅允许 2 轮排空，预期因新写链继续进入而抛错
    await expect(gateway.flush(2, 2000)).rejects.toThrow(/超出最大排空轮次限制/);
  });

  it("createAdapter 使 AttemptLog 等子系统写入全量纳入网关并在 flush 中可靠排空", async () => {
    const storage = createMockStorage();
    const gateway = new StorageGateway(storage);

    const adapter = gateway.createAdapter();
    const writePromise = adapter.save("attempts/log", { events: [1, 2, 3] });

    // 验证写入已被网关的 storageWriteTails 纳管
    expect(gateway.getActiveWriteKeys()).toContain("attempts/log");

    await gateway.flush();
    await writePromise;

    expect(gateway.getActiveWriteKeys().length).toBe(0);
    expect(storage.data.get("attempts/log")).toEqual({ events: [1, 2, 3] });
  });
});
