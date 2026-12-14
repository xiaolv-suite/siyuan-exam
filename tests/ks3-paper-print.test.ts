import { describe, it, expect } from "vitest";
import { assemble, blueprintTotals, type Blueprint } from "../src/core/mock";
import { buildMockPaperForBlueprint, buildMockPaperFromPaper, buildMockPaperHtml } from "../src/ui/mock/printMockPaper";
import type { Question } from "../src/core/types";

function q(id: string, type: Question["type"], kp: string): Question {
  return {
    id,
    type,
    stem: `题干-${id}`,
    options: type === "single" || type === "multiple" ? ["A1", "B1", "C1", "D1"] : undefined,
    answer: type === "multiple" ? "AB" : type === "judge" ? "对" : "A",
    kp,
    score: 1,
    sourceKind: "mock",
  } as Question;
}

/** 32 题题库：四种题型各 8 题，题库默认 1 分，蓝图需选 20 题并重新给分。 */
function bank(): Question[] {
  const out: Question[] = [];
  for (let i = 0; i < 8; i++) out.push(q(`s${i}`, "single", "kp/s"));
  for (let i = 0; i < 8; i++) out.push(q(`m${i}`, "multiple", "kp/m"));
  for (let i = 0; i < 8; i++) out.push(q(`j${i}`, "judge", "kp/j"));
  for (let i = 0; i < 8; i++) out.push(q(`f${i}`, "fill", "kp/f"));
  return out;
}

/** 固定 20 题：填空 5×3 + 单选 5×2 + 判断 5×1 + 多选 5×2 = 40 分，故意不按题型顺序。 */
const BP: Blueprint = {
  name: "KS3 固定 20 题",
  durationS: 3600,
  passLine: 24,
  sections: [
    { name: "填空题", count: 5, scoreEach: 3, source: "mixed", types: ["fill"] },
    { name: "单选题", count: 5, scoreEach: 2, source: "mixed", types: ["single"] },
    { name: "判断题", count: 5, scoreEach: 1, source: "mixed", types: ["judge"] },
    { name: "多选题", count: 5, scoreEach: 2, source: "mixed", types: ["multiple"] },
  ],
};

describe("KS3 组卷与印卷一致性", () => {
  it("固定 20 题：题序、题型、分值与蓝图一致", () => {
    const built = buildMockPaperForBlueprint(BP, bank());
    expect(blueprintTotals(BP)).toEqual({ questions: 20, score: 40 });
    expect(built.totalQuestions).toBe(20);
    expect(built.totalScore).toBe(40);
    expect(built.shortages).toEqual([]);

    // assemble 保留蓝图大题顺序：填空 → 单选 → 判断 → 多选。
    expect(built.paper.map((item) => item.id)).toEqual([
      "f0", "f1", "f2", "f3", "f4",
      "s0", "s1", "s2", "s3", "s4",
      "j0", "j1", "j2", "j3", "j4",
      "m0", "m1", "m2", "m3", "m4",
    ]);
    expect(built.paper.slice(0, 5).every((item) => item.type === "fill" && item.score === 3)).toBe(true);
    expect(built.paper.slice(5, 10).every((item) => item.type === "single" && item.score === 2)).toBe(true);
    expect(built.paper.slice(10, 15).every((item) => item.type === "judge" && item.score === 1)).toBe(true);
    expect(built.paper.slice(15).every((item) => item.type === "multiple" && item.score === 2)).toBe(true);
    expect(built.sectionPlan.map((section) => section.title)).toEqual([
      "一、填空题（5 题，每题 3 分，共 15 分）",
      "二、单选题（5 题，每题 2 分，共 10 分）",
      "三、判断题（5 题，每题 1 分，共 5 分）",
      "四、多选题（5 题，每题 2 分，共 10 分）",
    ]);
  });

  it("打印预览只含这 20 题，按蓝图大题顺序、用蓝图分值", async () => {
    const built = buildMockPaperForBlueprint(BP, bank());
    const { html, suffix } = await buildMockPaperHtml("exam", BP.name, built.paper, built.sectionPlan);
    expect(suffix).toBe("标准测试卷");
    expect(html).toContain("共 20 题");
    expect(html.match(/class="q-no"/g)).toHaveLength(20);

    // 蓝图大题标题按顺序出现。
    const order = ["一、填空题", "二、单选题", "三、判断题", "四、多选题"].map((title) => html.indexOf(title));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    // 只印选中的 20 题，题库其余同类型题不得混入。
    for (const id of ["f0", "f5", "s0", "s5", "j0", "j5", "m0", "m5"]) {
      const text = `题干-${id}`;
      if (["f0", "s0", "j0", "m0"].includes(id)) expect(html).toContain(text);
      else expect(html).not.toContain(text);
    }

    // 分值为蓝图 scoreEach，不是题库默认 1 分。
    expect(html).toContain("（3 分）");
    expect(html).toContain("（2 分）");
    expect(html).toContain("（1 分）");
    expect(html.match(/（3 分）/g)).toHaveLength(5);
    expect(html.match(/（2 分）/g)).toHaveLength(10);
    expect(html.match(/（1 分）/g)).toHaveLength(5);
  });

  it("已开考/已交卷：印实际作答的 paper，而不是重新抽一套", () => {
    const actual = assemble(BP, bank(), () => 0.42);
    const built = buildMockPaperFromPaper(
      BP,
      actual.paper,
      (id) => actual.sectionOf.get(id),
      (id) => actual.scoreOf.get(id),
    );
    expect(built.paper.map((item) => item.id)).toEqual(actual.paper.map((item) => item.id));
    expect(built.totalQuestions).toBe(20);
    expect(built.totalScore).toBe(40);
    expect(built.paper.every((item) => item.score === actual.scoreOf.get(item.id))).toBe(true);
  });

  it("负向：蓝图题源不足时不跨题型补题、不伪造满分", async () => {
    const thin = bank().filter((item) => item.type !== "fill" || ["f0", "f1", "f2"].includes(item.id));
    const built = buildMockPaperForBlueprint(BP, thin);
    expect(built.totalQuestions).toBe(18);
    expect(built.totalScore).toBe(34);
    expect(built.shortages).toEqual([{ name: "填空题", need: 5, have: 3, filledFromMixed: 0 }]);

    const { html } = await buildMockPaperHtml("exam", BP.name, built.paper, built.sectionPlan);
    expect(html).toContain("共 18 题");
    expect(html.match(/class="q-no"/g)).toHaveLength(18);
    expect(html).toContain("一、填空题（3 题，每题 3 分，共 9 分）");
    expect(html).not.toContain("题干-s5");
  });

  it("负向：旧调用（整库直接印）会多印题库题，不能作为印卷入口", async () => {
    const raw = bank();
    expect(assemble(BP, raw, () => 0).paper).toHaveLength(20);
    const { html } = await buildMockPaperHtml("exam", BP.name, raw);
    expect(html).toContain("共 32 题");
    expect(html).toContain("题干-s5");
  });
});
