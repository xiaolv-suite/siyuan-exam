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

  it("convertToCards 透传结构化题型字段（多选/判断）并保留选项换行、交互题不走零拷贝", async () => {
    const calls: any[] = [];
    stubCards(async (input: any) => {
      calls.push(input);
      return { ok: true, data: { kind: "atomic", createdBlockID: `blk-${input.qid}`, blockID: `blk-${input.qid}`, enrolled: true, ok: true } };
    });
    const app = makeApp();
    const bridge = new CardBridgeService(app);
    const multi: any = {
      ...question,
      id: "q-multi",
      type: "multiple",
      stem: "【多选示例】哪些做法有助于复盘？",
      options: ["记录具体错因", "重做一道相似题", "只抄答案，不思考原因", "过一段时间再次尝试独立作答"],
      answer: "ABD",
      analysis: "解析内容",
    };
    const judge: any = {
      ...question,
      id: "q-judge",
      type: "judge",
      stem: "【判断示例】地球是行星。",
      options: [],
      answer: "对",
      analysis: "判断解析",
    };
    const n = await bridge.convertToCards("nb-1", "测试库", [multi, judge]);
    expect(n).toBe(2);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      qid: "q-multi",
      examType: "multiple",
      options: multi.options,
      answerKeys: "ABD",
      analysis: "解析内容",
    });
    expect(calls[0].front).toContain("\nA. 记录具体错因\nB. 重做一道相似题");
    expect(calls[0].sourceBlockId).toBeUndefined();
    expect(calls[1]).toMatchObject({
      qid: "q-judge",
      examType: "judge",
      judgeAnswer: "对",
      answerKeys: "对",
      analysis: "判断解析",
    });
    expect(calls[1].front).toBe("【判断示例】地球是行星。");
    expect(calls[1].sourceBlockId).toBeUndefined();
  });

  it("无解析的交互题保留零拷贝快路径，同时仍透传结构化题型字段", async () => {
    const calls: any[] = [];
    stubCards(async (input: any) => {
      calls.push(input);
      return { ok: true, data: { kind: "atomic", createdBlockID: input.sourceBlockId, blockID: input.sourceBlockId, enrolled: true, ok: true } };
    });
    const app = makeApp();
    const bridge = new CardBridgeService(app);
    const cleanSingle: any = {
      ...question,
      id: "q-clean-single",
      type: "single",
      stem: "题干",
      options: ["A", "B"],
      answer: "A",
      analysis: "",
      blockId: "20261210100000-qclean",
    };
    const n = await bridge.convertToCards("nb-1", "测试库", [cleanSingle]);
    expect(n).toBe(1);
    expect(calls[0].sourceBlockId).toBe("20261210100000-qclean");
    expect(calls[0]).toMatchObject({ examType: "single", options: ["A", "B"], answerKeys: "A" });
  });
});
