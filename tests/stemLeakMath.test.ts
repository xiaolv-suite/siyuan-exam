import { describe, expect, it } from "vitest";
import { validate } from "../src/importer/pipeline";
import { evaluateQuestionQuality } from "../src/core/questionQualityGate";
import { makeQuestion } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";

const q = (over: Partial<Question>): Question =>
  makeQuestion({
    type: "single",
    stem: "",
    options: [],
    answer: "A",
    ...over,
  } as Parameters<typeof makeQuestion>[0]);

const leaksWarning = (over: Partial<Question>): boolean =>
  evaluateQuestionQuality({ type: "single", answer: "A", ...over }).warnings.some((w) => w.code === "STEM_LEAKS_ANSWER");

describe("B-EXAM-01 题干泄漏启发式：数学/比较题精准豁免", () => {
  it("纯数学公式/数值/符号选项不误判（K12 真实误杀样例）", () => {
    const cases: Array<{ stem: string; options: string[]; answer: string }> = [
      {
        stem: "抛物线 y=3x² 与 y=−x² 相比，哪一条开口较窄？",
        options: ["y=−x²", "y=3x²", "两者一样宽", "仅凭系数符号无法比较"],
        answer: "B",
      },
      {
        stem: "某市人口约 8.6×10⁵ 人，若精确到万位，应表示为（ ）",
        options: ["8.6×10⁵", "8.60×10⁵", "86×10⁴", "8.6万"],
        answer: "A",
      },
      {
        stem: "化简 2(x + y) - 3(x + y) + 4(x + y) 的结果是（ ）",
        options: ["3x + 3y", "3(x + y)", "9(x + y)", "-3(x + y)"],
        answer: "B",
      },
      {
        stem: "用四舍五入法对 6.354 9 取近似数，若要求保留三位有效数字，结果是",
        options: ["6.35", "6.36", "6.354", "6.4"],
        answer: "A",
      },
      {
        stem: "点 Q 的坐标为 (a, b)，向右平移 2 个单位后得到点 (3, -1)，则对应坐标是（ ）",
        options: ["(3, -1)", "(1, 2)", "(5, -3)", "(3, 1)"],
        answer: "A",
      },
      {
        stem: "将三角形ABC平移得到三角形DEF，若平移距离为6 cm，则点A与对应点D之间的距离为（ ）",
        options: ["3 cm", "6 cm", "12 cm", "无法确定"],
        answer: "B",
      },
      {
        stem: "第一次拐弯公路方向改变了 120°，第二次拐弯后与原来方向相同，则第二次改变的角是（ ）",
        options: ["60°", "120°", "240°", "180°"],
        answer: "B",
      },
      {
        stem: "一个几何体的俯视图由 4 个小正方形排成一横行，它的主视图是（ ）",
        options: ["4 个小正方形排成一横行", "4 个小正方形排成一竖列", "3 个小正方形", "无法确定"],
        answer: "A",
      },
    ];
    for (const c of cases) {
      expect(validate(q(c)), c.stem).toBeNull();
      expect(leaksWarning(c), c.stem).toBe(false);
    }
  });

  it("命题条件/结论引用题与比较题不误判", () => {
    // 命题条件/结论必然引用原命题分句（无干扰项字面重合也属于引用，不是泄题）
    const proposition = q({
      stem: "命题“如果一个三角形是等边三角形，那么这个三角形的三个内角都相等”的结论是（ ）",
      options: ["这个三角形是等边三角形", "这个三角形的三个内角都相等", "这个三角形不是等边三角形", "这个三角形的三个内角都不相等"],
      answer: "B",
    });
    expect(validate(proposition)).toBeNull();
    expect(leaksWarning(proposition)).toBe(false);

    // 比较题：干扰项也出现在题干中，说明题干在并列引用选项而非直接泄露答案
    const comparison = q({
      stem: "关于“甲方案更优”和“乙方案更优”两种说法，下列判断正确的是（ ）",
      options: ["甲方案更优", "乙方案更优", "两者完全相同", "无法比较"],
      answer: "A",
    });
    expect(validate(comparison)).toBeNull();
    expect(leaksWarning(comparison)).toBe(false);

    // 几何题干中的短中文数学术语（“等边三角形”“完全重合”）
    expect(validate(q({
      stem: "在等边三角形ABC中，分别在边AB、BC、CA上取点D、E、F，使AD=BE=CF。连接DE、EF、FD，则△DEF是（ ）",
      options: ["等边三角形", "等腰但不等边的三角形", "直角三角形", "形状不能确定"],
      answer: "A",
    }))).toBeNull();
    expect(validate(q({
      stem: "用两个完全重合的三角形拼成一个平行四边形，若把其中一个三角形绕平行四边形对角线的交点旋转180°，它将与另一个三角形（ ）",
      options: ["关于某条边对称", "完全重合", "只部分重合", "无法重合"],
      answer: "B",
    }))).toBeNull();
  });

  it("严格保留中文正文答案泄题拦截（含正文带数字/数学符号题干也不放过长答案）", () => {
    const existing = q({
      stem: "我们都知道光合作用制造氧气，那么下列说法正确的是哪一项？",
      options: ["光合作用制造氧气", "呼吸作用放热", "蒸腾作用吸水"],
      answer: "A",
    });
    expect(validate(existing)).toContain("题干泄漏答案");
    expect(leaksWarning(existing)).toBe(true);

    const proseWithNumber = q({
      stem: "小明有5个苹果，吃了2个，还剩几个？下列说法正确的是（ ）",
      options: ["小明有5个苹果", "小明有3个苹果", "小明有2个苹果"],
      answer: "A",
    });
    expect(validate(proseWithNumber)).toContain("题干泄漏答案");

    const proseInMathStem = q({
      stem: "在△ABC中，小明说光合作用制造氧气，下列说法正确的是（ ）",
      options: ["光合作用制造氧气", "呼吸作用放热", "蒸腾作用吸水"],
      answer: "A",
    });
    expect(validate(proseInMathStem)).toContain("题干泄漏答案");

    // 干扰项只是正确答案的子串时，不算“题干引用另一独立选项”，仍应拦截
    const overlappingDistractor = q({
      stem: "光合作用制造氧气到底是什么？",
      options: ["光合作用制造氧气", "氧气", "呼吸作用"],
      answer: "A",
    });
    expect(validate(overlappingDistractor)).toContain("题干泄漏答案");
  });
});
