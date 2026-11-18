import { describe, it, expect } from "vitest";
import {
  getEliminationStage,
  getLadderProgress,
  summarizeEliminationLadder,
  transitionLadderAttempt,
  ELIMINATION_STAGES,
  type EliminationStage,
} from "../src/core/eliminationLadder";
import {
  buildVariantPrompt,
  extractAndParseVariantJson,
  assembleVariantQuestion,
  generateOfflineVariantFallback,
  VARIANT_KINDS,
  type VariantKind,
} from "../src/core/variantGenerator";
import type { Question, WrongItem } from "../src/core/types";

describe("错题消除阶梯 (Elimination Ladder) 领域模型与状态机", () => {
  const dummyWrong: WrongItem = {
    qid: "q-test-001",
    kp: "行测/数量关系/工程问题",
    firstWrongAt: 1700000000000,
    lastWrongAt: 1700001000000,
    wrongCount: 3,
    streakCorrect: 0,
    myAnswer: "B",
    status: "active",
  };

  it("1. getEliminationStage 准确判定阶梯阶段 (待攻克 -> 强化中 -> 已掌握)", () => {
    // 连对 0 次 -> 待攻克
    expect(getEliminationStage({ status: "active", streakCorrect: 0 }, 2)).toBe("to_conquer");
    // 连对 1 次 -> 强化中
    expect(getEliminationStage({ status: "active", streakCorrect: 1 }, 2)).toBe("strengthening");
    // 连对 2 次 -> 已掌握 (达到门槛 2)
    expect(getEliminationStage({ status: "active", streakCorrect: 2 }, 2)).toBe("mastered");
    // 连对 3 次 -> 已掌握
    expect(getEliminationStage({ status: "active", streakCorrect: 3 }, 2)).toBe("mastered");
    // 原生 status 为 eliminated -> 已掌握
    expect(getEliminationStage({ status: "eliminated", streakCorrect: 0 }, 2)).toBe("mastered");
    // 手动处置覆盖 mastered -> 已掌握
    expect(getEliminationStage({ status: "active", streakCorrect: 0 }, 2, true)).toBe("mastered");
  });

  it("2. getLadderProgress 准确计算阶梯进度百分比与剩余出库数", () => {
    // 待攻克 (0/2)
    const p0 = getLadderProgress(dummyWrong, 2);
    expect(p0.stage).toBe("to_conquer");
    expect(p0.streakCorrect).toBe(0);
    expect(p0.progressPct).toBe(0);
    expect(p0.remainingToMaster).toBe(2);

    // 强化中 (1/2)
    const p1 = getLadderProgress({ ...dummyWrong, streakCorrect: 1 }, 2);
    expect(p1.stage).toBe("strengthening");
    expect(p1.streakCorrect).toBe(1);
    expect(p1.progressPct).toBe(50);
    expect(p1.remainingToMaster).toBe(1);

    // 已掌握 (2/2)
    const p2 = getLadderProgress({ ...dummyWrong, streakCorrect: 2 }, 2);
    expect(p2.stage).toBe("mastered");
    expect(p2.progressPct).toBe(100);
    expect(p2.remainingToMaster).toBe(0);
  });

  it("3. summarizeEliminationLadder 全景聚合三阶分布与加权攻坚度", () => {
    const items: WrongItem[] = [
      { ...dummyWrong, qid: "q-1", streakCorrect: 0, status: "active" }, // 待攻克
      { ...dummyWrong, qid: "q-2", streakCorrect: 0, status: "active" }, // 待攻克
      { ...dummyWrong, qid: "q-3", streakCorrect: 1, status: "active" }, // 强化中
      { ...dummyWrong, qid: "q-4", streakCorrect: 2, status: "eliminated" }, // 已掌握
    ];

    const summary = summarizeEliminationLadder(items, undefined, 2);
    expect(summary.total).toBe(4);
    expect(summary.toConquerCount).toBe(2);
    expect(summary.strengtheningCount).toBe(1);
    expect(summary.masteredCount).toBe(1);
    // 出库率: 1 / 4 = 25%
    expect(summary.masteryRate).toBe(25);
    // 加权综合攻克度: (0*2 + 0.5*1 + 1*1) / 4 = 1.5 / 4 = 38%
    expect(summary.weightedProgress).toBe(38);
    expect(summary.byStage.to_conquer.length).toBe(2);
    expect(summary.byStage.strengthening.length).toBe(1);
    expect(summary.byStage.mastered.length).toBe(1);
  });

  it("4. transitionLadderAttempt 状态跃迁：答错立即回退待攻克，独立答对稳步晋级，受助答对锁定状态", () => {
    // A: 强化中做错 -> 连对清零，回退至待攻克 (防止虚假自信)
    const strengtheningItem: WrongItem = { ...dummyWrong, streakCorrect: 1, status: "active" };
    const demoteRes = transitionLadderAttempt(strengtheningItem, "wrong", true, 2);
    expect(demoteRes.nextItem.streakCorrect).toBe(0);
    expect(demoteRes.nextStage).toBe("to_conquer");
    expect(demoteRes.demoted).toBe(true);
    expect(demoteRes.promoted).toBe(false);

    // B: 待攻克独立做对 -> 连对变 1，晋升至强化中
    const toConquerItem: WrongItem = { ...dummyWrong, streakCorrect: 0, status: "active" };
    const promote1 = transitionLadderAttempt(toConquerItem, "correct", true, 2);
    expect(promote1.nextItem.streakCorrect).toBe(1);
    expect(promote1.nextStage).toBe("strengthening");
    expect(promote1.promoted).toBe(true);

    // C: 强化中独立再次做对 -> 连对变 2，晋升至已掌握 (正式出库)
    const promote2 = transitionLadderAttempt(promote1.nextItem, "correct", true, 2);
    expect(promote2.nextItem.streakCorrect).toBe(2);
    expect(promote2.nextItem.status).toBe("eliminated");
    expect(promote2.nextStage).toBe("mastered");
    expect(promote2.promoted).toBe(true);

    // D: 受助答对 (看解析/看提示) -> 保持状态，不增加独立连对数
    const assisted = transitionLadderAttempt(toConquerItem, "correct", false, 2);
    expect(assisted.nextItem.streakCorrect).toBe(0);
    expect(assisted.nextStage).toBe("to_conquer");
    expect(assisted.unaltered).toBe(true);
  });
});

describe("AI 考点变式衍生题机 (AI Variant Question Generator)", () => {
  const seedQuestion: Question = {
    id: "q-seed-math-01",
    type: "single",
    stem: "甲乙两人分别从相距 100 公里的两地同时出发相向而行，甲速度为 30km/h，乙速度为 20km/h。问两人相遇需要多少小时？",
    options: ["1.5 小时", "2 小时", "2.5 小时", "3 小时"],
    answer: "B",
    analysis: "两人相向而行属于相遇问题，速度和为 30 + 20 = 50km/h。相遇时间 = 路程 ÷ 速度和 = 100 ÷ 50 = 2 小时。故选 B。",
    kp: "行测/数量关系/行程问题",
    difficulty: 3,
    score: 1,
    origin: "manual",
    hash: "h-seed-01",
  };

  it("1. buildVariantPrompt 生成完备结构化提示词 (覆盖 4 维变式)", () => {
    const kinds: VariantKind[] = ["numeric", "reverse", "distractor_swap", "near_transfer"];
    for (const kind of kinds) {
      const prompt = buildVariantPrompt(seedQuestion, kind);
      expect(prompt.systemPrompt).toContain(VARIANT_KINDS[kind].badge);
      expect(prompt.userPrompt).toContain(seedQuestion.stem);
      expect(prompt.userPrompt).toContain(seedQuestion.kp);
      expect(prompt.userPrompt).toContain("JSON Schema");
    }
  });

  it("2. extractAndParseVariantJson 容错解析 Markdown 代码块包裹的 JSON", () => {
    const mockJson = `\`\`\`json
{
  "stem": "甲乙两辆货车相距 240 公里同时相向行驶，甲车时速 70km/h，乙车时速 50km/h。两车多久后相遇？",
  "type": "single",
  "options": ["1.5 小时", "2 小时", "2.5 小时", "3 小时"],
  "answer": "B",
  "analysis": "速度和为 70 + 50 = 120km/h。相遇时间 = 240 / 120 = 2 小时。",
  "variantExplanation": "保持行程问题相遇模型一致，置换了路程与两车速度数值。",
  "difficulty": "medium",
  "kp": "行测/数量关系/行程问题"
}
\`\`\``;

    const parsed = extractAndParseVariantJson(mockJson);
    expect(parsed.stem).toContain("240 公里");
    expect(parsed.answer).toBe("B");
    expect(parsed.options?.length).toBe(4);
    expect(parsed.variantExplanation).toContain("置换了路程与两车速度数值");
  });

  it("3. assembleVariantQuestion 组装标准 Question 实体并挂载 Family 父题关联", () => {
    const raw = {
      stem: "反向逆推变式题干",
      options: ["选项A", "选项B", "选项C", "选项D"],
      answer: "A",
      analysis: "逆向分析推导过程",
      variantExplanation: "将相遇时间作为已知条件，反求两地初始间距。",
    };

    const variantQ = assembleVariantQuestion(raw, seedQuestion, "reverse");
    expect(variantQ.id).toMatch(/^q-/);
    expect(variantQ.type).toBe("single");
    expect(variantQ.family?.parentId).toBe(seedQuestion.id);
    expect(variantQ.family?.variantKind).toBe("reverse");
    expect(variantQ.family?.verified).toBe(true);
    expect(variantQ.analysis).toContain("💡 **变式考法剖析**");
    expect(variantQ.origin).toBe("ai");
    expect(variantQ.tags).toContain("AI变式题");
  });

  it("4. generateOfflineVariantFallback 离线降级引擎在断网或无AI时提供 100% 可用变式", () => {
    const kinds: VariantKind[] = ["numeric", "reverse", "distractor_swap", "near_transfer"];
    for (const kind of kinds) {
      const fallback = generateOfflineVariantFallback(seedQuestion, kind);
      expect(fallback.id).toMatch(/^q-/);
      expect(fallback.type).toBe("single");
      expect(fallback.family?.parentId).toBe(seedQuestion.id);
      expect(fallback.family?.variantKind).toBe(kind);
      expect(fallback.stem).toContain("变式训练");
      expect(fallback.analysis).toContain("离线变式提示");
    }
  });
});
