// ============================================================
// 成绩单导出 Markdown（可存档/打印；P2 成绩单导出）
// ============================================================
import type { MockScore } from "./mock";
import type { Blueprint } from "./mock";
import type { Question } from "./types";
import { formatSiyuanBlockRef } from "./siyuanSyncDoc";

function escSingleLine(v: unknown): string {
  return String(v ?? "").replace(/[\r\n]+/g, " ").trim();
}

function escTableCell(v: unknown): string {
  return escSingleLine(v).replace(/\|/g, "\\|");
}

function wrapInlineCode(v: unknown): string {
  const clean = escSingleLine(v);
  if (!clean.includes("`")) return `\`${clean}\``;
  const maxRun = Math.max(...(clean.match(/`+/g) ?? [""]).map((m) => m.length));
  const fence = "`".repeat(maxRun + 1);
  const padded = clean.startsWith("`") || clean.endsWith("`") ? ` ${clean} ` : clean;
  return `${fence}${padded}${fence}`;
}

export interface ScoreMarkdownDetails {
  wrongItems?: { q: Question; myAnswer: string | null; flagged?: boolean }[];
  flaggedItems?: { q: Question; myAnswer: string | null }[];
}

export function scoreToMarkdown(
  bp: Blueprint,
  score: MockScore,
  startedAt: number,
  details?: ScoreMarkdownDetails,
  submittedAt?: number,
): string {
  const d = new Date(startedAt);
  const when = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // 2026-11-21 走查修复（P2）：「用时」原先误填得分百分比（total/full×100 与下行重复）。
  // 补 submittedAt 形参，用时 = 交卷时刻 − 开考时刻；缺失时如实显示 —。
  const durationText = submittedAt && submittedAt > startedAt
    ? `${Math.max(1, Math.round((submittedAt - startedAt) / 1000))}s`
    : "—";
  const lines = [
    `# 模考成绩单 · ${escSingleLine(bp.name)}`,
    ``,
    `- 考试时间：${when} · 用时 ${durationText}`,
    `- **总分：${score.total} / ${score.full}（${score.percent}%）**`,
    `- 判定：${score.pass ? "✅ 通过" : "❌ 未通过"}（及格线 ${bp.passLine}）`,
    ``,
    `## 分模块`,
    ``,
    `| 模块 | 得分 | 满分 | 正确 | 用时 |`,
    `|---|---|---|---|---|`,
  ];
  for (const s of score.sections) {
    lines.push(
      `| ${escTableCell(s.name)} | ${s.score} | ${s.full} | ${s.correct}/${s.total} | ${Math.round(s.timeSpentMs / 1000)}s |`,
    );
  }
  lines.push(
    ``,
    `## 行为数据`,
    ``,
    `- 标旗 ${score.flagsUsed} · 改答 ${score.changes} · 切屏 ${score.screenSwitches}`,
    `- 最后 20 分钟：做 ${score.last20min.attempted} 对 ${score.last20min.correct}`,
  );
  if (details?.wrongItems?.length) {
    lines.push(
      ``,
      `## 本场失分题目订正清单（点击双链直达源题块）`,
      ``,
    );
    details.wrongItems.forEach((item, idx) => {
      const qRef = formatSiyuanBlockRef(item.q.blockId, item.q.stem, 38);
      const kpPart = item.q.kp ? ` · 考点：${wrapInlineCode(item.q.kp)}` : "";
      const flagPart = item.flagged ? ` · 🚩 考场存疑标旗` : "";
      lines.push(
        `- [ ] **#${idx + 1}** ${qRef} — 考生作答：${wrapInlineCode(item.myAnswer || "未作答")} | 标准答案：${wrapInlineCode(item.q.answer)}${kpPart}${flagPart}`,
      );
    });
  }
  if (details?.flaggedItems?.length) {
    lines.push(
      ``,
      `## 考场标旗存疑但蒙对题目（警惕伪掌握）`,
      ``,
    );
    details.flaggedItems.forEach((item, idx) => {
      const qRef = formatSiyuanBlockRef(item.q.blockId, item.q.stem, 38);
      lines.push(
        `- [ ] **#${idx + 1}** ${qRef} — 作答：${wrapInlineCode(item.myAnswer || "—")}（建议复核推导过程）`,
      );
    });
  }
  return lines.join("\n");
}
