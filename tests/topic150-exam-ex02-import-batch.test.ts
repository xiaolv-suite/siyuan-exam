// topic#150 考试 P1 快修（第 2 批）EX-02 回归：
// 千题导入：pending 建 Map 消除 O(n²)；元数据（含 exam-source-id）随 questionToMarkdown 的 IAL 一次写入，
// 不再逐题串行 setExamAttrs（N=200 spy 计数为 0）；重复导入幂等、EX-01 相关契约不回归。
import { describe, expect, it, vi } from "vitest";
import { ImportCommitDomainService } from "../src/domain/importCommitService";
import { ialOf, makeQuestion, parseIal, questionToMarkdown } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";

function buildQuestion(i: number, id = `q-${i}`): Question {
    const base = makeQuestion({ type: "single", stem: `第 ${i} 题`, options: ["A 选项", "B 选项"], answer: "A" });
    return {
        ...base,
        id,
        hash: `hash-${i}`,
        kp: undefined,
        answerSpec: { v: 1, kind: "numeric", unit: "m/s", absTol: 0.01 + i },
        rubric: { items: [{ point: `要点-${i}`, score: 1 }] },
        studyMeta: { cbm: 1, note: `meta-${i}` },
        secondaryKps: [`二级考点-${i}`],
        occlusion: { regions: [] },
        family: { parentId: `parent-${i}` },
        sourceBlockId: `source-block-${i}`,
        sourceId: `source-id-${i}`,
    } as unknown as Question;
}

function setupImportApp() {
    let appended: Question[] = [];
    let written: Array<{ id: string; blockId: string }> = [];
    const setExamAttrs = vi.fn(async () => undefined);
    const appendQuestions = vi.fn(async (_docId: string, qs: Question[]) => {
        appended = qs.slice();
        written = qs.map((item) => ({ id: item.id, blockId: `blk-${item.id}` }));
        return qs.map((item) => ({ qid: item.id, blockId: `blk-${item.id}` }));
    });
    const app: any = {
        assertBankWritable: async () => undefined,
        kernelOnline: true,
        deps: { now: () => 1_700_000_000_000 },
        listQuestions: async () => written.map((w) => ({ id: w.id, blockId: w.blockId, rootId: "r", hpath: "" })),
        bridge: {
            getBlockKramdown: async () => "<div>" + written.map((w) => `custom-exam-id="${w.id}"`).join("\n") + "</div>",
            appendQuestions,
            setExamAttrs,
        },
        ensureDoc: async () => "doc-1",
        invalidate: () => undefined,
        loadAux: async () => null,
        saveAux: async () => undefined,
    };
    return { app, appended: () => appended, setExamAttrs, appendQuestions };
}

describe("EX-02 导入提交批量优化（N=200）", () => {
    it("200 题全元数据导入：setExamAttrs 调用 0 次，映射/8 项属性 IAL 完整等价，二次提交幂等", async () => {
        const questions = Array.from({ length: 200 }, (_, i) => buildQuestion(i));
        const { app, appended, setExamAttrs, appendQuestions } = setupImportApp();
        const svc = new ImportCommitDomainService(app);
        const report = { ok: questions, errors: [], duplicates: 0, batch: "b-ex02-200" };

        const res = await svc.commitImport("bank-1", report);
        expect(res.written).toBe(200);
        expect(res.readback).toMatchObject({ verified: true, missing: [] });
        expect(res.readback.confirmed).toHaveLength(200);
        expect(appendQuestions).toHaveBeenCalledTimes(1);
        expect(setExamAttrs, "元数据已并入 IAL，不应再有逐题 N+1 setExamAttrs").not.toHaveBeenCalled();
        expect(appended().map((q) => q.id)).toEqual(questions.map((q) => q.id));

        // 核对映射块与 8 项属性（含 sourceId→custom-exam-source-id）通过 IAL 完整写入且逐题对齐。
        for (const [i, q] of appended().entries()) {
            const attrs = parseIal(ialOf(q));
            expect(attrs["custom-exam-id"], `q-${i} IAL id`).toBe(`q-${i}`);
            expect(attrs["custom-exam-answer-spec"]).toBe(JSON.stringify(questions[i].answerSpec));
            expect(attrs["custom-exam-rubric"]).toBe(JSON.stringify(questions[i].rubric));
            expect(attrs["custom-exam-study-meta"]).toBe(JSON.stringify(questions[i].studyMeta));
            expect(attrs["custom-exam-secondary-kps"]).toBe(`二级考点-${i}`);
            expect(attrs["custom-exam-occlusion"]).toBe(JSON.stringify(questions[i].occlusion));
            expect(attrs["custom-exam-family"]).toBe(JSON.stringify(questions[i].family));
            expect(attrs["custom-exam-source-block"]).toBe(`source-block-${i}`);
            expect(attrs["custom-exam-source-id"]).toBe(`source-id-${i}`);
            if (i === 0 || i === 199) {
                const md = questionToMarkdown(q);
                expect(md).toContain(`custom-exam-source-id="source-id-${i}"`);
                expect(md).toContain("custom-exam-answer-spec=");
            }
        }

        // 重复导入同一批：listQuestions/文档原文已含 200 题 → pending 为空，不再重插/再写属性，读回仍确认。
        const res2 = await svc.commitImport("bank-1", report);
        expect(appendQuestions).toHaveBeenCalledTimes(1);
        expect(setExamAttrs).not.toHaveBeenCalled();
        expect(res2.readback).toMatchObject({ verified: true, missing: [] });
        expect(res2.readback.confirmed).toHaveLength(200);
    });

    it("同批重复 qid 去重后只写一次，属性 IAL 与去重语义保持", async () => {
        const q0 = buildQuestion(0);
        const q1Dup = buildQuestion(1, q0.id);
        const q2 = buildQuestion(2);
        const { app, appended, setExamAttrs, appendQuestions } = setupImportApp();
        const svc = new ImportCommitDomainService(app);
        const res = await svc.commitImport("bank-1", { ok: [q0, q1Dup, q2], errors: [], duplicates: 0, batch: "b-dup" });
        expect(appendQuestions).toHaveBeenCalledTimes(1);
        expect(setExamAttrs).not.toHaveBeenCalled();
        expect(appended().map((q) => q.id)).toEqual([q0.id, q2.id]);
        expect(res.written).toBe(2);
        expect(res.readback.confirmed).toHaveLength(2);
        // 同批重复 qid 由 Map 后值覆盖（沿用既有去重口径），属性随保留题对象写入。
        expect(parseIal(ialOf(appended()[0]))["custom-exam-source-id"]).toBe("source-id-1");
    });
});
