import type { Question } from "./types";
import { normalizeAnswer } from "./answer";

export function isChoiceQuestion(q: Pick<Question, "type">): boolean {
  return q.type === "single" || q.type === "multiple" || q.type === "judge";
}

/** 判断题存对/错；字母只是界面与快捷键位置，不应作为判断答案提交。 */
export function answerChoices(q: Pick<Question, "type" | "options">) {
  const options = q.type === "judge" ? ["对", "错"] : q.options;
  return options.map((text, index) => {
    const letter = String.fromCharCode(65 + index);
    return { letter, text, value: q.type === "judge" ? text : letter };
  });
}

/**
 * 选项随机打乱算法（Fisher-Yates）：基于题目特征种子实现稳定洗牌
 * 保留每个选项真实的原始值 (value: A, B, C...)，仅变更渲染显示字母 (letter: A, B, C...)
 * 从而在不改变题目存储答案和判分数据的前提下，彻底打破考生的“位置记忆/选项死记硬背”
 */
export function shuffleAnswerChoices<T extends { letter: string; value: string; text: string }>(
  choices: T[],
  seedStr?: string,
): T[] {
  if (choices.length <= 1 || !seedStr) return choices;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
    hash |= 0;
  }
  const result = [...choices];
  for (let i = result.length - 1; i > 0; i--) {
    hash = (hash * 9301 + 49297) % 233280;
    const rnd = Math.abs(hash) / 233280;
    const j = Math.floor(rnd * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result.map((c, idx) => ({
    ...c,
    letter: String.fromCharCode(65 + idx),
  }));
}

/** 根据是否启用选项随机乱序返回展示顺序（判断题不参与乱序） */
export function displayedAnswerChoices(
  q: Pick<Question, "id" | "type" | "options">,
  shuffleOptions: boolean,
) {
  const base = answerChoices(q);
  return shuffleOptions && q.type !== "judge" ? shuffleAnswerChoices(base, q.id) : base;
}

/**
 * 把存储用的原始字母（value）映射成乱序后界面显示的字母（letter）。
 * 反馈条、多选汇总等"展示答案键"的地方必须走这里，否则乱序时会给出与选项不符的字母。
 */
export function displayLettersForAnswer(
  q: Pick<Question, "id" | "type" | "options"> | null | undefined,
  raw: string | null | undefined,
  shuffleOptions: boolean,
): string {
  const text = String(raw ?? "");
  if (!text || !q || !shuffleOptions || q.type === "judge" || !isChoiceQuestion(q)) return text;
  const map = new Map(displayedAnswerChoices(q, shuffleOptions).map((c) => [c.value, c.letter] as const));
  return text.toUpperCase().split("").map((ch) => map.get(ch) ?? ch).join("");
}

export function toggleChoice(type: Question["type"], selected: string, value: string): string {
  if (type !== "multiple") return value;
  const values = new Set(selected.split(""));
  if (values.has(value)) values.delete(value);
  else values.add(value);
  return [...values].sort().join("");
}

/** 删除选项时按原位置迁移答案；被删的正确项需要作者重新指定，不能误指向后续选项。 */
export function removeChoiceOption(type: Question["type"], options: string[], answer: string, removedIndex: number): { options: string[]; answer: string } {
  if (!Number.isInteger(removedIndex) || removedIndex < 0 || removedIndex >= options.length) {
    return { options: [...options], answer };
  }
  const nextOptions = options.filter((_, index) => index !== removedIndex);
  if (type !== "single" && type !== "multiple") return { options: nextOptions, answer };
  const nextAnswer = (normalizeAnswer(type, answer) ?? "").split("").flatMap((letter) => {
    const oldIndex = letter.charCodeAt(0) - 65;
    if (oldIndex === removedIndex || oldIndex >= options.length) return [];
    return [String.fromCharCode(65 + (oldIndex > removedIndex ? oldIndex - 1 : oldIndex))];
  }).join("");
  return { options: nextOptions, answer: nextAnswer };
}
