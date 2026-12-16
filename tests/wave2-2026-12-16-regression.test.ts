/**
 * wave2 2026-12-16 回归（M-07 零拷贝泄题 / M-08 .lvcards 答案误判与挖空/QA 解析）
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { CardBridgeService } from "@/domain/cardBridgeService";
import { initExamBridgeCallerProof, clearExamBridgeCallerProof } from "@/core/bridge-caller-proof";
import { lvPackageCardToQuestion } from "@/core/lvcardsBridge";

const fakePlugin = { name: "siyuan-exam", loadData: async () => null, saveData: async () => {} };

function makeApp() {
    return {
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
    } as any;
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

afterEach(() => {
    clearExamBridgeCallerProof(fakePlugin);
    vi.unstubAllGlobals();
});

describe("wave2 M-07 考试错题推送闪卡：有解析时不走零拷贝泄题", () => {
    it("含 analysis 的题不传 sourceBlockId，走独立原子卡并保留 qid 映射与答案内容", async () => {
        const calls: any[] = [];
        stubCards(async (input: any) => {
            calls.push(input);
            return { ok: true, data: { createdBlockID: "new-card-blk", kind: "atomic", enrolled: true } };
        });
        const app = makeApp();
        const bridge = new CardBridgeService(app);
        const q: any = {
            id: "q-leak",
            type: "single",
            stem: "题干",
            options: ["A", "B"],
            answer: "A",
            analysis: "这是解析线索：应选 A",
            status: "published",
            origin: "manual",
            hash: "h-1",
            blockId: "20261210100000-qblk",
            rootId: "20261210100000-qdoc",
        };

        const n = await bridge.convertToCards("nb-1", "测试库", [q]);

        expect(n).toBe(1);
        expect(calls).toHaveLength(1);
        expect(calls[0].sourceBlockId).toBeUndefined();
        expect(calls[0].qid).toBe("q-leak");
        expect(calls[0].back).toContain("A");
        expect(calls[0].back).toContain("这是解析线索：应选 A");
        await expect(bridge.resolveQidForCardBlock("new-card-blk")).resolves.toBe("q-leak");
    });

    it("无 analysis 的题仍保留零拷贝快路径（sourceBlockId 透传）", async () => {
        const calls: any[] = [];
        stubCards(async (input: any) => {
            calls.push(input);
            return { ok: true, data: { createdBlockID: "20261210100000-qblk", kind: "atomic", enrolled: true } };
        });
        const app = makeApp();
        const bridge = new CardBridgeService(app);
        const q: any = {
            id: "q-clean",
            type: "single",
            stem: "题干",
            options: ["A", "B"],
            answer: "A",
            status: "published",
            origin: "manual",
            hash: "h-2",
            blockId: "20261210100000-qclean",
            rootId: "20261210100000-qdoc",
        };

        await bridge.convertToCards("nb-1", "测试库", [q]);

        expect(calls).toHaveLength(1);
        expect(calls[0].sourceBlockId).toBe("20261210100000-qclean");
    });
});

describe("wave2 M-08 .lvcards 导入答案判定与挖空/QA 解析", () => {
    it("含“正确/错误”子串的简答答案不得被强转为判断题", () => {
        const q = lvPackageCardToQuestion({
            id: "c-short",
            kind: "qa",
            markdown: "请说明操作流程。\n\n**参考答案**：正确操作步骤是检查电源再启动\n\n**解析**：先确认安全。",
        } as any);
        expect(q.type).toBe("short");
        expect(q.answer).toContain("正确操作步骤是检查电源再启动");
        expect(q.answer).not.toBe("对");
    });

    it("填空答案 1/0 不得被当作判断题对/错", () => {
        const one = lvPackageCardToQuestion({
            id: "c-fill-1",
            kind: "qa",
            markdown: "二进制中 1 与 1 相加的结果为 ____\n\n**参考答案**：1",
        } as any);
        expect(one.type).toBe("fill");
        expect(one.answer).toBe("1");
        const zero = lvPackageCardToQuestion({
            id: "c-fill-0",
            kind: "qa",
            markdown: "0 的相反数是 ____\n\n**参考答案**：0",
        } as any);
        expect(zero.type).toBe("fill");
        expect(zero.answer).toBe("0");
    });

    it("多行简答答案完整保留，不截断为首行", () => {
        const q = lvPackageCardToQuestion({
            id: "c-multi",
            kind: "qa",
            markdown: "简述两点注意事项。\n\n**参考答案**：第一行要点甲\n第二行要点乙\n\n**解析**：综合说明。",
        } as any);
        expect(q.answer).toContain("第一行要点甲");
        expect(q.answer).toContain("第二行要点乙");
        expect(q.answer).not.toContain("综合说明");
    });

    it("真正的判断题真值（含判断结果标记/严格 token）仍规范化为 judge", () => {
        const q = lvPackageCardToQuestion({
            id: "c-judge",
            kind: "qa",
            markdown: "地球是圆的。\n\n**判断结果**：正确 ✓",
        } as any);
        expect(q.type).toBe("judge");
        expect(q.answer).toBe("对");

        const explicit = lvPackageCardToQuestion({
            id: "c-judge-2",
            kind: "qa",
            markdown: "1+1=3。",
            answer: "错误",
        } as any);
        expect(explicit.type).toBe("judge");
        expect(explicit.answer).toBe("错");
    });

    it("识别闪卡原生 ==挖空== 导出：恢复 ____ 题干、答案与多空 answerSpec，且忽略代码围栏", () => {
        const single = lvPackageCardToQuestion({
            id: "c-cloze",
            kind: "cloze",
            markdown: "HTTP 默认端口是 ==80==。",
        } as any);
        expect(single.type).toBe("fill");
        expect(single.stem).toContain("____");
        expect(single.stem).not.toContain("==80==");
        expect(single.answer).toBe("80");
        expect(single.status).not.toBe("draft");

        const multi = lvPackageCardToQuestion({
            id: "c-cloze-multi",
            kind: "cloze",
            markdown: "HTTP 默认端口是 ==80==，HTTPS 默认端口是 ==443==。\n\n```\na == b\n```",
        } as any);
        expect(multi.type).toBe("fill");
        expect(multi.answerSpec?.kind).toBe("multiBlank");
        if (multi.answerSpec?.kind === "multiBlank") {
            expect(multi.answerSpec.blanks.map((b) => b.answers[0])).toEqual(["80", "443"]);
        }
        // 代码围栏内的 == 保持原样（不挖空、不计入答案）
        expect(multi.stem).toContain("a == b");
        expect(multi.stem).toContain("```");

        const codeOnly = lvPackageCardToQuestion({
            id: "c-code-eq",
            kind: "code",
            markdown: "```ts\nconst ok = a == b;\n```",
        } as any);
        expect(codeOnly.stem).toContain("a == b");
    });

    it("识别闪卡普通分隔 QA Markdown（:: / Q: A:）并恢复题干与答案", () => {
        const colon = lvPackageCardToQuestion({
            id: "c-colon",
            kind: "qa",
            markdown: "TCP 三次握手 :: 建立可靠连接前同步双方序列号",
        } as any);
        expect(colon.type).toBe("short");
        expect(colon.stem).toBe("TCP 三次握手");
        expect(colon.answer).toBe("建立可靠连接前同步双方序列号");
        expect(colon.status).not.toBe("draft");

        const qa = lvPackageCardToQuestion({
            id: "c-qa-prefix",
            kind: "qa",
            markdown: "Q: 什么是闭包？\nA: 捕获外部作用域变量的函数",
        } as any);
        expect(qa.type).toBe("short");
        expect(qa.stem).toBe("什么是闭包？");
        expect(qa.answer).toBe("捕获外部作用域变量的函数");
    });
});
