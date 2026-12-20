// topic#150 考试 P1 快修（第 1 批）回归：
// EX-01 批量插块回滚原子化：删除失败中止重插并抛含部分状态错误；逐题降级失败保留已确认 (qid, blockId) 回调与 partial。
// EX-03 OpenAI 通道 200 非 JSON 响应捕获为可读错误（非裸 SyntaxError），带状态码与裁剪摘要。
import { describe, expect, it } from "vitest";
import { AppendQuestionsError, KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { OpenAiChannel } from "../src/ai/client";
import type { Question } from "../src/core/types";

function q(id: string): Question {
    return {
        id,
        type: "single",
        stem: `stem-${id}`,
        options: ["a", "b"],
        answer: "A",
        hash: `h-${id}`,
        score: 1,
        origin: "imported",
    } as unknown as Question;
}

describe("EX-01 appendQuestions 回滚原子化", () => {
    it("回滚删除返回非零 code → 立即中止逐题重插，抛错含部分状态", async () => {
        const calls: Array<{ endpoint: string; payload: Record<string, unknown> }> = [];
        let insertCalls = 0;
        const transport: KernelTransport = {
            async post(endpoint, payload) {
                const p = (payload ?? {}) as Record<string, unknown>;
                calls.push({ endpoint, payload: p });
                if (endpoint === "/api/block/insertBlock") {
                    insertCalls += 1;
                    return { code: 0, msg: "", data: [{ doOperations: [{ id: "bad-1" }, { id: "bad-2" }, { id: "bad-3" }] }] };
                }
                if (endpoint === "/api/block/deleteBlock") {
                    if (String(p.id) === "bad-2") return { code: -1, msg: "delete blocked", data: null };
                    return { code: 0, msg: "", data: null };
                }
                if (endpoint === "/api/attr/getBlockAttrs") return { code: 0, msg: "", data: {} };
                return { code: 0, msg: "", data: null };
            },
        };
        const client = new KernelApiClient(transport);
        const snapshots: { qid: string; blockId: string }[][] = [];
        let err: unknown;
        try {
            await client.appendQuestions("doc-1", [q("q1"), q("q2")], { onWritten: (w) => snapshots.push(w) });
        } catch (e) {
            err = e;
        }
        expect(err).toBeInstanceOf(AppendQuestionsError);
        const appendErr = err as AppendQuestionsError;
        expect(snapshots).toEqual([]);
        expect(insertCalls, "删除失败后不得再逐题重插").toBe(1);
        const deleted = calls.filter((c) => c.endpoint === "/api/block/deleteBlock").map((c) => String(c.payload.id));
        expect(deleted, "应在 bad-2 删除失败处中止，不得继续删 bad-3").toEqual(["bad-1", "bad-2"]);
        expect(appendErr.partial).toEqual({
            written: [],
            stage: "rollback-remove",
            failedBlockId: "bad-2",
            removedBlockIds: ["bad-1"],
            remainingBlockIds: ["bad-2", "bad-3"],
        });
        expect(appendErr.message).toContain("已中止逐题重插");
    });

    it("回滚删除抛异常 → 同样中止重插并携带已删/剩余块状态", async () => {
        let insertCalls = 0;
        const deleted: string[] = [];
        const transport: KernelTransport = {
            async post(endpoint, payload) {
                const p = (payload ?? {}) as Record<string, unknown>;
                if (endpoint === "/api/block/insertBlock") {
                    insertCalls += 1;
                    return { code: 0, msg: "", data: [{ doOperations: [{ id: "bad-1" }, { id: "bad-2" }, { id: "bad-3" }] }] };
                }
                if (endpoint === "/api/block/deleteBlock") {
                    const id = String(p.id ?? "");
                    deleted.push(id);
                    if (id === "bad-1") throw new Error("network lost");
                    return { code: 0, msg: "", data: null };
                }
                return { code: 0, msg: "", data: null };
            },
        };
        const client = new KernelApiClient(transport);
        await expect(client.appendQuestions("doc-1", [q("q1"), q("q2")])).rejects.toMatchObject({
            name: "AppendQuestionsError",
            partial: {
                written: [],
                stage: "rollback-remove",
                failedBlockId: "bad-1",
                removedBlockIds: [],
                remainingBlockIds: ["bad-1", "bad-2", "bad-3"],
            },
        });
        expect(insertCalls).toBe(1);
        expect(deleted).toEqual(["bad-1"]);
    });

    it("逐题重插中途失败 → 已成功 (qid, blockId) 通过 onWritten 回调保留，抛错含部分状态", async () => {
        let insertCalls = 0;
        const removed: string[] = [];
        const transport: KernelTransport = {
            async post(endpoint, payload) {
                const p = (payload ?? {}) as Record<string, unknown>;
                if (endpoint === "/api/block/insertBlock") {
                    insertCalls += 1;
                    if (insertCalls === 1) {
                        return { code: 0, msg: "", data: [{ doOperations: [{ id: "bad-1" }, { id: "bad-2" }, { id: "bad-3" }] }] };
                    }
                    const data = String(p.data ?? "");
                    const qid = /custom-exam-id="([^"]+)"/.exec(data)?.[1] ?? "";
                    if (qid === "q1") return { code: 0, msg: "", data: [{ doOperations: [{ id: "real-1" }] }] };
                    return { code: -1, msg: "insert failed", data: null };
                }
                if (endpoint === "/api/block/deleteBlock") {
                    removed.push(String(p.id ?? ""));
                    return { code: 0, msg: "", data: null };
                }
                if (endpoint === "/api/attr/getBlockAttrs") return { code: 0, msg: "", data: { "custom-exam-id": "q1" } };
                return { code: 0, msg: "", data: null };
            },
        };
        const client = new KernelApiClient(transport);
        const snapshots: { qid: string; blockId: string }[][] = [];
        let err: unknown;
        try {
            await client.appendQuestions("doc-1", [q("q1"), q("q2")], { onWritten: (w) => snapshots.push(w) });
        } catch (e) {
            err = e;
        }
        expect(err).toBeInstanceOf(AppendQuestionsError);
        const appendErr = err as AppendQuestionsError;
        expect(removed).toEqual(["bad-1", "bad-2", "bad-3"]);
        expect(snapshots).toEqual([[{ qid: "q1", blockId: "real-1" }]]);
        expect(appendErr.partial).toEqual({
            written: [{ qid: "q1", blockId: "real-1" }],
            stage: "fallback-insert",
            failedQid: "q2",
            removedBlockIds: ["bad-1", "bad-2", "bad-3"],
        });
        expect(insertCalls, "批量 1 次 + q1 降级 1 次 + q2 失败 1 次，不再继续后续题").toBe(3);
        expect(appendErr.message).toContain("逐题重插失败");
    });
});

describe("EX-03 OpenAI 非 JSON 响应", () => {
    it("200 返回 HTML 网关页 → 抛出可读错误（非裸 SyntaxError），带状态码与摘要", async () => {
        const ch = new OpenAiChannel(
            { endpoint: "https://x/v1/chat/completions", apiKey: "sk-test", model: "m" },
            async () => ({ ok: true, status: 200, text: async () => "<html><body>Gateway error: bad proxy</body></html>" }),
        );
        let err: unknown;
        try {
            await ch.chat([{ role: "user", content: "hi" }]);
        } catch (e) {
            err = e;
        }
        expect(err).toBeInstanceOf(Error);
        expect(err).not.toBeInstanceOf(SyntaxError);
        const message = (err as Error).message;
        expect(message).toMatch(/非 JSON 响应/);
        expect(message).toContain("HTTP 200");
        expect(message).toContain("Gateway error: bad proxy");
        expect(message.length).toBeLessThan(400);
    });

    it("200 返回空响应体 → 同样给出可读错误摘要", async () => {
        const ch = new OpenAiChannel(
            { endpoint: "https://x/v1/chat/completions", apiKey: "sk-test", model: "m" },
            async () => ({ ok: true, status: 200, text: async () => "   " }),
        );
        await expect(ch.chat([{ role: "user", content: "hi" }])).rejects.toThrow(/非 JSON 响应[\s\S]*空响应/);
    });
});
