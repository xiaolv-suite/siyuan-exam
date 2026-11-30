import type { Question } from "@/core/types";

export interface RowFixInitialState {
  row: number;
  cells: string[];
  text: string;
  note: string;
}

/** 随机抽选 N 题用于真机/真实渲染管线抽查 */
export function pickRandomSpotCheckQuestions(
  pool: Question[],
  count = 3,
): Question[] {
  if (!pool.length) return [];
  const cloned = [...pool];
  const picks: Question[] = [];
  while (cloned.length && picks.length < count) {
    const idx = Math.floor(Math.random() * cloned.length);
    picks.push(cloned.splice(idx, 1)[0]);
  }
  return picks;
}

/** 批量渲染题目题干 HTML */
export async function renderSpotCheckHtml(
  app: any,
  questions: Question[],
): Promise<Record<string, string>> {
  const htmlMap: Record<string, string> = {};
  for (const q of questions) {
    try {
      htmlMap[q.id] = await app.renderStem(q);
    } catch {
      htmlMap[q.id] = "";
    }
  }
  return htmlMap;
}

/** 执行试题抽查渲染，返回抽检题目ID与对应的题干渲染HTML */
export async function executeSpotCheckRender(
  app: any,
  questions: Question[],
  count = 3,
): Promise<{ spotIds: string[]; spotHtml: Record<string, string> }> {
  const picks = pickRandomSpotCheckQuestions(questions, count);
  const spotIds = picks.map((q) => q.id);
  const spotHtml = await renderSpotCheckHtml(app, picks);
  return { spotIds, spotHtml };
}

/** 构造行修复初始化状态 */
export function prepareRowFixInitialState(
  row: number,
  sheetRow?: string[],
): RowFixInitialState {
  if (sheetRow) {
    return {
      row,
      cells: [...sheetRow],
      text: "",
      note: "",
    };
  }
  return {
    row,
    cells: [],
    text: "",
    note: "",
  };
}
