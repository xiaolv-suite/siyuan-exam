import type { Question } from "@/core/types";
import { assemble, type Blueprint } from "@/core/mock";
import type { PrintSectionPlanItem } from "@/core/printPro";

export type MockPrintFormat = "exam" | "card" | "answer" | "lecture" | "homework" | "interactive";

export interface MockBlueprintPaper {
  paper: Question[];
  sectionPlan: PrintSectionPlanItem[];
  totalQuestions: number;
  totalScore: number;
  shortages: { name: string; need: number; have: number; filledFromMixed: number }[];
}

const SECTION_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

function sectionNotice(count: number, scoreEach: number, total: number): string {
  return `本大题共 ${count} 小题，每题 ${scoreEach} 分，共 ${total} 分。`;
}

/**
 * 按当前蓝图装配 20 题的印卷版本：
 * - 题序、题型来自 assemble（与开考使用同一套蓝图规则），不再按题型重排；
 * - 每题分值取蓝图 scoreEach，而不是题库题目的默认分值。
 * 固定随机源，保证打印预览在同一蓝图/题库下可复现。
 */
export function buildMockPaperForBlueprint(
  bp: Blueprint,
  bank: readonly Question[],
  rnd: () => number = () => 0,
): MockBlueprintPaper {
  const r = assemble(bp, [...bank], rnd);
  return {
    ...buildMockPaperFromPaper(bp, r.paper, (id) => r.sectionOf.get(id), (id) => r.scoreOf.get(id)),
    shortages: r.shortages,
  };
}

/** 用已开考/已交卷的实际 paper 生成印卷，保证「考试用的题 = 印出来的题」。 */
export function buildMockPaperFromPaper(
  bp: Blueprint,
  sourcePaper: readonly Question[],
  sectionOf: (qid: string) => string | undefined,
  scoreOf: (qid: string) => number | undefined,
): MockBlueprintPaper {
  const paper = sourcePaper.map((q) => ({ ...q, score: scoreOf(q.id) ?? q.score ?? 1 }));
  const bySection = new Map<string, Question[]>();
  for (const q of paper) {
    const name = sectionOf(q.id) ?? "";
    const list = bySection.get(name);
    if (list) list.push(q);
    else bySection.set(name, [q]);
  }
  const sectionPlan: PrintSectionPlanItem[] = [];
  let index = 0;
  for (const section of bp.sections) {
    const questions = bySection.get(section.name) ?? [];
    if (!questions.length) continue;
    bySection.delete(section.name);
    const total = questions.reduce((sum, q) => sum + (q.score ?? 0), 0);
    const roman = SECTION_NUMERALS[index] ?? String(index + 1);
    sectionPlan.push({
      title: `${roman}、${section.name}（${questions.length} 题，每题 ${section.scoreEach} 分，共 ${total} 分）`,
      notice: sectionNotice(questions.length, section.scoreEach, total),
      questions,
    });
    index++;
  }
  // 蓝图外残留（旧快照/手改蓝图）也要印出，避免静默丢题。
  for (const [name, questions] of bySection) {
    if (!questions.length) continue;
    const total = questions.reduce((sum, q) => sum + (q.score ?? 0), 0);
    const roman = SECTION_NUMERALS[index] ?? String(index + 1);
    sectionPlan.push({
      title: `${roman}、${name || "其他"}（${questions.length} 题，共 ${total} 分）`,
      notice: `本大题共 ${questions.length} 小题，共 ${total} 分。`,
      questions,
    });
    index++;
  }
  return {
    paper,
    sectionPlan,
    totalQuestions: paper.length,
    totalScore: paper.reduce((sum, q) => sum + (q.score ?? 0), 0),
    shortages: [],
  };
}

/**
 * 生成当前模考选择的打印版本。
 * 关键约定：只打印本次模考装配后的 paper（20 题/蓝图大题顺序/蓝图分值），
 * 防止把整个题库（或题型重排后的顺序）带进印卷，确保「选卷 = 组卷 = 印卷 = 成绩」。
 */
export async function buildMockPaperHtml(
  format: MockPrintFormat,
  title: string,
  questions: readonly Question[],
  sectionPlan?: readonly PrintSectionPlanItem[],
): Promise<{ html: string; suffix: string }> {
  const {
    buildCompactQuestionSheetPro,
    buildStandardAnswerCardPro,
    buildCompactAnswerSheetPro,
    buildTeacherLectureSheetPro,
    buildStudentHomeworkSheetPro,
    buildInteractiveReviewSheetPro,
  } = await import("@/core/printPro");

  switch (format) {
    case "card":
      return {
        html: buildStandardAnswerCardPro(title, questions, { paperSize: "A4", columns: "single" }),
        suffix: "标准答题卡",
      };
    case "interactive":
      return { html: buildInteractiveReviewSheetPro(title, questions), suffix: "交互式讲题自测卷" };
    case "answer":
      return { html: buildCompactAnswerSheetPro(title, questions), suffix: "独立答案版" };
    case "lecture":
      return { html: buildTeacherLectureSheetPro(title, questions), suffix: "授课讲义版" };
    case "homework":
      return { html: buildStudentHomeworkSheetPro(title, questions), suffix: "留白作业版" };
    case "exam":
    default:
      return {
        html: buildCompactQuestionSheetPro(title, questions, {
          showScore: true,
          ...(sectionPlan?.length ? { sectionPlan } : {}),
        }),
        suffix: "标准测试卷",
      };
  }
}
