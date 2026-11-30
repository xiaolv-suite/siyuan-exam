import type { QuestionType } from "./types";

export function formatQuestionTypeLabel(type: QuestionType | string | undefined): string {
  if (type === "single") return "单选题";
  if (type === "multiple") return "多选题";
  if (type === "judge") return "判断题";
  if (type === "fill") return "填空题";
  return "主观题";
}

/** 拆分按钮文案中的桌面快捷键提示括号（如 "下一题 (Enter)" -> { label: "下一题", kbd: " (Enter)" }） */
export function splitShortcutHintLabel(text: string): { label: string; kbd: string } {
  const raw = String(text ?? "");
  const m = raw.match(/^(.*?)(\s*\([^)]*(?:Enter|Space|Esc|→|←)[^)]*\))$/i);
  if (!m) return { label: raw, kbd: "" };
  return { label: m[1].trimEnd(), kbd: m[2] };
}
