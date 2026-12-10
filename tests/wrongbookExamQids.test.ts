import { describe, expect, it } from "vitest";
import { AppSyncExportService } from "../src/domain/appSyncExportService";
import { makeQuestion } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";

const q = (id: string): Question => ({
  ...makeQuestion({ type: "single", stem: `错题 ${id}`, options: ["1", "2"], answer: "A" }),
  id,
  sourceKind: "mock",
  kp: "常识",
});

/**
 * P1-2 回归：错题本「专属限时模考卷」必须只取当前筛选出的错题（qids 参数），
 * 并且蓝图段带固定 qids，开考时不再从整库重抽。
 */
describe("错题专属模考卷：当前筛选 qids 接参", () => {
  const q1 = q("w1");
  const q2 = q("w2");
  const questions = [q1, q2, q("other")];
  const wrongItems = [
    { qid: q1.id, wrongCount: 2, firstWrongAt: 1, lastWrongAt: 2, status: "active" },
    { qid: q2.id, wrongCount: 3, firstWrongAt: 1, lastWrongAt: 2, status: "active" },
  ];

  const makeService = () =>
    new AppSyncExportService({
      listBanks: () => [{ id: "b1", name: "题库" }],
      listQuestions: async () => questions,
      wrongItems: () => wrongItems,
    } as any);

  it("只把传入的 qid 集合组进卷，且蓝图段携带固定 qids", async () => {
    const res = await makeService().assembleWrongbookExam("b1", { qids: [q1.id] });
    expect(res.totalCount).toBe(1);
    expect(res.targetQuestions.map((x) => x.id)).toEqual([q1.id]);
    const allQids = res.blueprint.sections.flatMap((s) => s.qids ?? []);
    expect(allQids).toEqual([q1.id]);
  });

  it("不传 qids 时保持旧行为：全部在册错题", async () => {
    const res = await makeService().assembleWrongbookExam("b1");
    expect(res.totalCount).toBe(2);
    expect(res.targetQuestions.map((x) => x.id).sort()).toEqual([q1.id, q2.id].sort());
  });
});
