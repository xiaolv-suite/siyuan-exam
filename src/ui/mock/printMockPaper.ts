import type { Question } from "@/core/types";

export type MockPrintFormat = "exam" | "card" | "answer" | "lecture" | "homework" | "interactive";

/**
 * 按当前模考“所选题目”生成打印卷面。
 * 关键约束：只接收本次模考装配出的 questions，禁止回退到题库全量，
 * 确保「所选 = 所考 = 所印 = 所存」。
 */
export async function buildMockPaperHtml(
  format: MockPrintFormat,
  title: string,
  questions: readonly Question[],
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
      return { html: buildCompactAnswerSheetPro(title, questions), suffix: "独立答案册" };
    case "lecture":
      return { html: buildTeacherLectureSheetPro(title, questions), suffix: "授课讲义卷" };
    case "homework":
      return { html: buildStudentHomeworkSheetPro(title, questions), suffix: "留白作业单" };
    case "exam":
    default:
      return { html: buildCompactQuestionSheetPro(title, questions), suffix: "标准测试卷" };
  }
}
