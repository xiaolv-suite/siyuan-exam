import { describe, it, expect, vi, afterEach } from "vitest";
import { CardBridgeService } from "@/domain/cardBridgeService";
import { buildWrongQuestionAutomationPayload } from "@/domain/dataTransferService";
import { initExamBridgeCallerProof, clearExamBridgeCallerProof } from "@/core/bridge-caller-proof";

const fakePlugin = { name: "siyuan-exam", loadData: async () => null, saveData: async () => {} };

function makeApp() {
  const app: any = {
    kernelOnline: true,
    questionBlockMap: new Map<string, string>(),
    qualifyBankHPath: (_b: string, hpath: string) => ({ notebookId: "nb-1", hpath }),
    bridge: {
      sql: async () => [],
      setExamAttrs: async () => {},
      addRiffCards: vi.fn(async () => {}),
      getRiffDecks: async () => [],
      createRiffDeck: async () => "deck-1",
      createDocWithMd: async () => "doc-1",
      appendBlock: vi.fn(async () => ["blk-1"]),
    },
  };
  return app;
}

function stubCards(createCard: (...args: any[]) => Promise<any>) {
  vi.stubGlobal("window", {
    siyuan: { ws: { app: { plugins: [fakePlugin] } } },
    xiaolvCards: {
      protocol: 1,
      protocolName: "siyuan-lv-cards",
      capabilities: ["cards.read", "cards.write", "createCard"],
      whenReady: async () => true,
      hasCapability: () => true,
      createCard,
    },
  });
  initExamBridgeCallerProof(fakePlugin);
}

const question: any = {
  id: "q-1",
  type: "single",
  stem: "错题题干",
  options: ["A", "B"],
  answer: "A",
  status: "published",
  origin: "manual",
  hash: "h-1",
  blockId: "20261210100000-qblk",
  rootId: "20261210100000-qdoc",
};

afterEach(() => {
  clearExamBridgeCallerProof(fakePlugin);
  vi.unstubAllGlobals();
});

describe("跨插件：考试 → 闪卡自动联动与 write-unknown", () => {
  it("自动联动载荷携带完整答案/选项，且不带 blockId 走零拷贝", () => {
    const payload = buildWrongQuestionAutomationPayload(question);
    expect(payload).toMatchObject({
      questionId: "q-1",
      question: "错题题干",
      answer: "A",
      options: ["A", "B"],
      examType: "single",
    });
    expect("blockId" in payload).toBe(false);
  });

  it("write-unknown 带 createdBlockID：计入已建、登记映射、不再回退重复建卡", async () => {
    stubCards(async () => ({ ok: false, code: "write-unknown", details: { createdBlockID: "partial-card-1" } }));
    const app = makeApp();
    const bridge = new CardBridgeService(app);
    const n = await bridge.convertToCards("nb-1", "测试库", [question]);
    expect(n).toBe(1);
    expect(bridge.getLastPushOutcome()).toMatchObject({ created: 1, unknown: 0, failed: 0 });
    expect(app.bridge.addRiffCards).not.toHaveBeenCalled();
    expect(app.bridge.appendBlock).not.toHaveBeenCalled();
  });

  it("write-unknown 无块 ID：标记 unknown 且绝不回退重复建卡", async () => {
    stubCards(async () => ({ ok: false, code: "write-unknown" }));
    const app = makeApp();
    const bridge = new CardBridgeService(app);
    const n = await bridge.convertToCards("nb-1", "测试库", [question]);
    expect(n).toBe(0);
    expect(bridge.getLastPushOutcome()).toMatchObject({ created: 0, unknown: 1 });
    expect(app.bridge.addRiffCards).not.toHaveBeenCalled();
    expect(app.bridge.appendBlock).not.toHaveBeenCalled();
  });
});
