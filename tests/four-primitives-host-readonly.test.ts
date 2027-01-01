import { afterEach, describe, expect, it } from "vitest";
import { HostBridge, HostBridgeReadOnlyError } from "../src/bridge/hostBridge";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { MemoryStorage } from "../src/core/attemptLog";
import { StorageGateway } from "../src/storage/storageGateway";
import { BankDomainService } from "../src/domain/bankService";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import { makeQuestion } from "../src/core/blockTemplate";
import { deckNameForBank } from "../src/core/memory";

function recordingTransport(): { transport: KernelTransport; calls: Array<{ endpoint: string; payload: any }> } {
  const calls: Array<{ endpoint: string; payload: any }> = [];
  const transport: KernelTransport = {
    async post(endpoint: string, payload: any) {
      calls.push({ endpoint, payload });
      if (endpoint === "/api/query/sql") return { code: 0, msg: "", data: [] };
      if (endpoint === "/api/notebook/lsNotebooks") return { code: 0, msg: "", data: { notebooks: [] } };
      if (endpoint === "/api/attr/getBlockAttrs") return { code: 0, msg: "", data: {} };
      if (endpoint === "/api/riff/getRiffDecks") return { code: 0, msg: "", data: [] };
      return { code: 0, msg: "", data: null };
    },
  };
  return { transport, calls };
}

function setHost(value: unknown): void {
  (globalThis as Record<string, unknown>).siyuan = value;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).siyuan;
});

describe("2027.1.0 四原语首批 · exam 宿主只读守卫", () => {
  it("宿主只读时文档写桥全部拒绝并返回结构化失败，零内核写调用", async () => {
    setHost({ isReadOnly: true });
    const { transport, calls } = recordingTransport();
    const bridge = new HostBridge(new KernelApiClient(transport));
    const docId = "20261201120000-doc0001";
    const q = makeQuestion({ type: "single", stem: "题", options: ["A"], answer: "A" });

    const writes: Array<[string, () => Promise<unknown>]> = [
      ["appendBlock", () => bridge.appendBlock(docId, "正文")],
      ["insertBlockAfter", () => bridge.insertBlockAfter(docId, "prev", "正文")],
      ["appendQuestions", () => bridge.appendQuestions(docId, [q])],
      ["updateBlock", () => bridge.updateBlock(docId, "正文")],
      ["removeBlock", () => bridge.removeBlock(docId)],
      ["deleteBlock", () => bridge.deleteBlock(docId)],
      ["createDocWithMd", () => bridge.createDocWithMd("nb-1", "/章节", "正文")],
      ["createNotebook", () => bridge.createNotebook("题库")],
      ["createDailyNote", () => bridge.createDailyNote("nb-1")],
      ["setBlockAttrs", () => bridge.setBlockAttrs(docId, { "custom-a": "1" })],
      ["setExamAttrs", () => bridge.setExamAttrs(docId, { "exam-a": "1" })],
      ["setExamFav", () => bridge.setExamFav(docId, true)],
      ["importSyUpload", () => bridge.importSyUpload(new Blob(["x"]), "bank.sy.zip")],
    ];
    for (const [name, fn] of writes) {
      await expect(fn(), name).rejects.toBeInstanceOf(HostBridgeReadOnlyError);
      await expect(fn(), name).rejects.toMatchObject({ code: "host-readonly", reason: "host-readonly", readOnly: true });
    }
    expect(calls).toEqual([]);
  });

  it("isPublish / isAdmin=false / config.readonly 等信号同样拦截；读路径保持可用", async () => {
    const { transport, calls } = recordingTransport();
    const bridge = new HostBridge(new KernelApiClient(transport));
    for (const signal of [
      { isPublish: true },
      { isAdmin: false },
      { config: { readonly: true } },
      { config: { readOnly: true } },
      { config: { isReadOnly: true } },
      { config: { isAdmin: false } },
    ]) {
      setHost(signal);
      await expect(bridge.appendBlock("doc", "x")).rejects.toMatchObject({ code: "host-readonly" });
    }
    expect(calls).toEqual([]);

    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = { siyuan: { isReadOnly: true } };
    try {
      delete (globalThis as Record<string, unknown>).siyuan;
      await expect(bridge.appendBlock("doc", "x")).rejects.toMatchObject({ code: "host-readonly" });
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = prevWindow;
    }

    setHost({ isReadOnly: true });
    await expect(bridge.sql("SELECT 1")).resolves.toEqual([]);
    await expect(bridge.getBlockAttrs("doc")).resolves.toEqual({});
    await expect(bridge.listNotebooks()).resolves.toEqual([]);
    expect(calls.map((c) => c.endpoint)).toEqual([
      "/api/query/sql",
      "/api/attr/getBlockAttrs",
      "/api/notebook/lsNotebooks",
    ]);
  });

  it("只拦文档写桥，不拦插件本地存储（作答/练习数据仍可落盘）", async () => {
    setHost({ isReadOnly: true });
    const { transport } = recordingTransport();
    const bridge = new HostBridge(new KernelApiClient(transport));
    const storage = new MemoryStorage();
    const gateway = new StorageGateway(storage);
    await gateway.saveAux("exam:session", { qid: "q-1", answer: "A" });
    expect(await gateway.loadAux("exam:session")).toEqual({ qid: "q-1", answer: "A" });
    await expect(bridge.createDocWithMd("nb", "/x", "md")).rejects.toMatchObject({ code: "host-readonly" });
    await storage.save("attempts", [{ qid: "q-1", ok: true }]);
    expect(await storage.load("attempts")).toEqual([{ qid: "q-1", ok: true }]);
  });

  it("bankService / cardBridgeService 保留失败容错：结构化失败可被捕获且不产生文档写", async () => {
    setHost({ isReadOnly: true });
    const { transport, calls } = recordingTransport();
    const bridge = new HostBridge(new KernelApiClient(transport));
    const storage = new StorageGateway(new MemoryStorage());
    const bankService = new BankDomainService({
      bridge,
      storage,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
    });

    await expect(bankService.createBank("行测")).rejects.toMatchObject({ code: "host-readonly" });
    await expect(bankService.upsertDocWithMd("nb-1", "/章节", "md")).rejects.toMatchObject({ code: "host-readonly" });
    expect(calls.some((c) => /create|append|update|delete|insert/i.test(c.endpoint))).toBe(false);

    // 本地题库注册仍能落盘（只读不拦插件本地状态）。
    await bankService.saveBankRegistry();

    const cardBridge = new CardBridgeService({
      kernelOnline: true,
      qualifyBankHPath: (bankId: string, sub: string) => ({ notebookId: bankId, hpath: sub.startsWith("/") ? sub : `/${sub}` }),
      assertBankWritable: async () => {},
      bridge,
    } as any);
    const deckName = deckNameForBank("测试库");
    (bridge as any).sql = async () => [];
    (bridge as any).getRiffDecks = async () => [{ id: "dk-1", name: deckName }];
    (bridge as any).addRiffCards = async () => undefined;

    await expect(cardBridge.createFlashCards("nb-1", "测试库", [{ type: "概念", front: "F", back: "B", source: "S" }]))
      .rejects.toMatchObject({ code: "host-readonly" });

    const q = { ...makeQuestion({ type: "single", stem: "q", options: ["A"], answer: "A" }), blockId: "20261201120000-qblk001" };
    await expect(cardBridge.convertToCards("nb-1", "测试库", [q])).resolves.toBe(1);
  });
});
