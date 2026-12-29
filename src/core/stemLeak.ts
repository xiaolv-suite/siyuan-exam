import { foldText } from "./answer";

/**
 * 纯数学/公式/数值表达式：不应按“中文正文答案逐字出现在题干”判题干泄漏。
 * 例：y=3x²、8.6×10⁵、3(x + y)、120°、10分钟、(-1,2)、x < -1。
 * 仅含数字开头/数学符号/Latin 变量/上下标等才算；普通中文正文句子（即使带数字）不命中。
 */
const MATH_ANSWER_SIGNAL = /[=+×÷±<>≤≥≠≈√∛π°%^²³/\\$]|[A-Za-z]|[△∠⊙⊥∥≌∽]/;
const NUMERIC_ANSWER_START = /^[（(]?\s*[+\-−±]?(?:\d+(?:\.\d+)?(?:\s*\/\s*\d+)?|\.\d+)/;
const MATH_DEGREE_OR_IDIOM = /[△∠⊙⊥∥≌∽°]|[A-Za-z]\s*[=<>≤≥+\-×÷]/;

/** 选项本身就是数学表达式/数值/公式（非中文正文句子） */
function isMathExpression(text: string): boolean {
  return MATH_ANSWER_SIGNAL.test(text) || NUMERIC_ANSWER_START.test(text) || /\d+\s*倍/.test(text);
}

/** 数学正文答案泄题拦截（importer 校验与 QuestionQualityGate 共用同一套精准豁免） */
export function hasStemAnswerLeak(
  stemRaw: string,
  options: readonly (string | null | undefined)[],
  answerIndex: number,
): boolean {
  const stem = foldText(stemRaw ?? "");
  const folded = options.map((o) => foldText(String(o ?? "")));
  const ansText = folded[answerIndex] ?? "";
  if (ansText.length < 4 || !stem.includes(ansText)) return false;

  // ① 纯数学/公式/数值/符号表达式：题干自然引用数值或表达式，不算中文泄题。
  if (isMathExpression(ansText)) return false;

  // ② 命题“若……则……”的条件/结论题：题干必然引用原命题分句，不是泄题。
  if (stem.includes("命题") && (stem.includes("条件") || stem.includes("结论"))) return false;

  // ③ 比较/引用题：其他干扰项文本同样出现在题干中，说明题干在并列引用多个选项，
  //    不属于只把正确答案原文写进题干的泄题。
  if (folded.some((opt, i) => i !== answerIndex && opt.length >= 4 && !ansText.includes(opt) && stem.includes(opt))) return false;

  // ④ 短中文数学术语（如“等边三角形”“完全重合”）出现在含强数学记号的几何/公式题干中。
  if (ansText.length <= 6 && MATH_DEGREE_OR_IDIOM.test(stem)) return false;

  // 其余中文正文答案逐字出现在题干中：严格保留泄题拦截。
  return true;
}
