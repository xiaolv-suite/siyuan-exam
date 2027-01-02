import type { Question, QuestionType } from "../core/types";
import { normalizeAnswer, questionHash, foldText, OPTION_LETTERS } from "../core/answer";
import { inferAnswerSpec } from "../core/structuredAnswer";
import { newQuestionId, newBatchId } from "../core/ids";
import { newGroupId } from "../core/cbt";
import type { ImportOptions, ImportError, ImportReport, ExcelColumnMap } from "./types";
import { validate } from "./validator";
import { assertImportTextWithinLimits, IMPORT_SECURITY_LIMITS } from "../core/import-sanitize";

export const TYPE_ALIASES: Record<string, QuestionType> = {
  单选: "single",
  单选题: "single",
  single: "single",
  单项选择题: "single",
  多选: "multiple",
  多选题: "multiple",
  不定项: "multiple",
  不定项选择: "multiple",
  不定项选择题: "multiple",
  multiple: "multiple",
  多项选择题: "multiple",
  判断: "judge",
  判断题: "judge",
  judge: "judge",
  truefalse: "judge",
  填空: "fill",
  填空题: "fill",
  fill: "fill",
  简答: "short",
  简答题: "short",
  short: "short",
  问答: "short",
  问答题: "short",
  论述: "short",
  论述题: "short",
  材料: "material",
  材料题: "material",
  material: "material",
  共用题干: "material",
  共用备选答案: "material",
};

export function parseType(raw: string): QuestionType | null {
  const s = foldText(raw).toLowerCase().replace(/\s/g, "");
  return TYPE_ALIASES[s] ?? null;
}

export function build(
  raw: Omit<Question, "id" | "hash" | "origin" | "score"> & { score?: number },
  opt: ImportOptions,
): Question {
  // 54 第三刀：填空答案的结构化识别（";;" 多空 / 纯数值±单位）→ answerSpec 随导入写块属性
  const spec = inferAnswerSpec(raw.type, raw.answer);
  return {
    ...raw,
    ...(spec ? { answerSpec: spec } : {}),
    id: newQuestionId(),
    score: raw.score ?? 1,
    origin: "imported",
    kp: raw.kp || opt.kp,
    difficulty: raw.difficulty ?? opt.difficulty,
    source: raw.source || opt.source,
    sourceKind: raw.sourceKind ?? opt.sourceKind,
    hash: questionHash(raw.stem, raw.options),
  };
}

function splitSingleOptionsCell(raw: string): string[] {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const parts = text.includes("\n")
    ? text.split("\n")
    : text.split("|");
  return parts
    .map((p) => p.trim().replace(/^[（(]?[A-J][)）.、:：]\s*/i, "").trim())
    .filter(Boolean)
    .slice(0, 10);
}

function appendImagesToText(base: string, urls: string[]): string {
  if (!urls.length) return base;
  const imgMd = urls.map((u) => `![配图](${u})`).join("\n");
  return base ? `${base}\n${imgMd}` : imgMd;
}

function resolveRefImages(rawRefText: string, resolver?: (ref: string) => string | undefined): string[] {
  if (!rawRefText.trim() || !resolver) return [];
  const refs = rawRefText
    .split(/[;；,\n|]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const resolved: string[] = [];
  for (const r of refs) {
    const url = resolver(r);
    if (url && !resolved.includes(url)) resolved.push(url);
  }
  return resolved;
}

function resolveInlineRelativeImages(text: string, resolver?: (ref: string) => string | undefined): string {
  if (!text || !resolver) return text;
  let out = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (full, alt: string, dest: string) => {
    const resolved = resolver(dest);
    return resolved ? `![${alt || "配图"}](${resolved})` : full;
  });
  out = out.replace(/!\[\[([^\]]+)\]\]/g, (full, target: string) => {
    const clean = target.split("|")[0].trim();
    const resolved = resolver(clean);
    return resolved ? `![配图](${resolved})` : full;
  });
  out = out.replace(/\{\{img:([^}]+)\}\}/gi, (full, target: string) => {
    const resolved = resolver(target.trim());
    return resolved ? `![配图](${resolved})` : full;
  });
  return out;
}

function isExplicitSubQuestionOf(qNum: string, prefix: string): boolean {
  if (!qNum || !prefix) return false;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}[.\\-_]\\d+$`, "i").test(qNum.trim());
}

export function parseExcelRows(rows: string[][], map: ExcelColumnMap, opt: ImportOptions = {}): ImportReport {
  {
    let totalChars = 0;
    for (const row of rows ?? []) {
      for (const cell of row ?? []) {
        const text = String(cell ?? "");
        totalChars += text.length;
        assertImportTextWithinLimits(text, "表格单元格");
        if (totalChars > IMPORT_SECURITY_LIMITS.maxInputChars) {
          throw new Error(`表格导入数据超过大小上限（最多 ${IMPORT_SECURITY_LIMITS.maxInputChars} 字符），已中止导入`);
        }
      }
    }
  }
  const errors: ImportError[] = [];
  const ok: Question[] = [];
  const seenHash = new Set(opt.existingHashes);
  const dedupe = opt.dedupe !== false;
  let duplicates = 0;
  const dupeSamples: { row: number; stem: string }[] = [];
  const updates: { row: number; q: Question }[] = [];
  const batch = newBatchId();
  let lastKp = ""; // 材料组内子题沿用材料的考点
  const groupStemById = new Map<string, string>();

  rows.forEach((row, i) => {
    const row0 = i + 1; // 0-based excel row index (header=0)
    const rowNo = i + 2; // 1-based data row number
    // Alt+Enter 净化：选项/答案/属性单行化；题干与解析保留真实换行（\r\n 归一为 \n）
    const cell = (n?: number) => (n == null || n < 0 ? "" : String(row[n] ?? "").replace(/\r\n?/g, " ").replace(/\n/g, " ").trim());
    const multilineCell = (n?: number) => (n == null || n < 0 ? "" : String(row[n] ?? "").replace(/\r\n?/g, "\n").trim());
    const cellImgs = (n?: number) => (n != null && n >= 0 ? opt.cellImages?.get(`${row0}:${n}`) ?? [] : []);
    try {
      const qNum = cell(map.qNum);
      const rawTypeStr = cell(map.type);
      const isExplicitSubMarker = /材料子题|子题/.test(rawTypeStr);
      let type = parseType(rawTypeStr);

      let stem = resolveInlineRelativeImages(multilineCell(map.stem), opt.resolveImageRef);
      const stemAnchoredImgs = [
        ...cellImgs(map.stem),
        ...cellImgs(map.stemImages),
        ...resolveRefImages(cell(map.stemImages), opt.resolveImageRef),
      ];
      stem = appendImagesToText(stem, stemAnchoredImgs);

      let options = map.options
        .map((n) => {
          const text = resolveInlineRelativeImages(cell(n), opt.resolveImageRef);
          const imgs = cellImgs(n);
          return appendImagesToText(text, imgs);
        })
        .filter((s) => s !== "");

      if (options.length === 0 && map.singleOptionsCol != null && map.singleOptionsCol >= 0) {
        options = splitSingleOptionsCell(multilineCell(map.singleOptionsCol)).map((s) =>
          resolveInlineRelativeImages(s, opt.resolveImageRef),
        );
      }

      if (!type && isExplicitSubMarker) {
        type = options.length >= 2 ? "single" : "short";
      }
      if (!type) throw new Error(`题型无法识别："${rawTypeStr}"`);

      // 共用题干（支持显式 M1 / M1-1 / 4.1 编号绑定 + 传统考点变化结束规则）
      let group: string | undefined;
      if (type === "material") {
        group = newGroupId();
        opt._pendingGroup = group;
        opt._pendingGroupPrefix = /^M\d+$/i.test(qNum) ? qNum : undefined;
        lastKp = cell(map.kp);
        groupStemById.set(group, stem);
      } else if (opt._pendingGroup != null) {
        const matchesExplicitPrefix =
          Boolean(opt._pendingGroupPrefix && qNum && isExplicitSubQuestionOf(qNum, opt._pendingGroupPrefix)) ||
          isExplicitSubMarker;
        if (matchesExplicitPrefix) {
          group = opt._pendingGroup;
        } else if (opt._pendingGroupPrefix && qNum && !isExplicitSubQuestionOf(qNum, opt._pendingGroupPrefix)) {
          // 显式 M* 材料组后遇到新独立题号（如 M2 或 2），主动结束上一段显式组
          opt._pendingGroup = undefined;
          opt._pendingGroupPrefix = undefined;
          group = undefined;
        } else {
          group = opt._pendingGroup;
          if (cell(map.kp) && cell(map.kp) !== lastKp) {
            opt._pendingGroup = undefined;
            opt._pendingGroupPrefix = undefined;
            group = undefined;
          }
        }
      }

      const rawAnswer = cell(map.answer);
      let answer = type === "material" ? "" : normalizeAnswer(type, rawAnswer);
      const altSet = new Set<string>();
      if ((type === "fill" || type === "short") && rawAnswer.includes("|") && !rawAnswer.includes(";;")) {
        const parts = rawAnswer.split("|").map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          answer = parts[0];
          for (const p of parts.slice(1)) altSet.add(p);
        }
      }
      const rawAlt = cell(map.alt);
      if (rawAlt) {
        const altParts = rawAlt.includes(";;")
          ? rawAlt.split(/[|｜]/).map((s) => s.trim()).filter(Boolean)
          : rawAlt.split(/[|｜;；]/).map((s) => s.trim()).filter(Boolean);
        for (const p of altParts) {
          if (p !== answer) altSet.add(p);
        }
      }

      if (type !== "material" && !answer) throw new Error(`答案无法识别："${rawAnswer}"`);

      let analysis = resolveInlineRelativeImages(multilineCell(map.analysis), opt.resolveImageRef);
      const analysisImgs = [
        ...cellImgs(map.analysis),
        ...cellImgs(map.analysisImages),
        ...resolveRefImages(cell(map.analysisImages), opt.resolveImageRef),
      ];
      analysis = appendImagesToText(analysis, analysisImgs);

      const expansion = multilineCell(map.expansion) || undefined;
      const rawTags = cell(map.tags);
      const userTags = rawTags
        ? rawTags.split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean)
        : undefined;

      const diffRaw = parseInt(cell(map.difficulty) || "", 10);
      const scoreRaw = parseFloat(cell(map.score) || "0");
      const q = build(
        {
          type,
          stem,
          options,
          answer,
          analysis,
          ...(expansion ? { expansion } : {}),
          ...(altSet.size > 0 ? { alt: [...altSet] } : {}),
          ...(userTags?.length ? { userTags } : {}),
          difficulty: Number.isFinite(diffRaw) ? Math.min(5, Math.max(1, diffRaw)) : undefined,
          kp: cell(map.kp) || (group ? lastKp : ""),
          score: Number.isFinite(scoreRaw) && scoreRaw > 0 ? scoreRaw : undefined,
          source: cell(map.source),
          group,
        },
        opt,
      );
      if (type === "material") lastKp = q.kp ?? "";
      // 若子题属于材料组且材料母体含配图，避免子题“如图”被误判缺图
      let bad: string | null = null;
      if (type === "material") {
        bad = foldText(stem) ? null : "材料题干为空";
      } else {
        bad = validate(q);
        if (bad && bad.includes("如图") && group && groupStemById.get(group)) {
          // 材料母体已带图/表时放行子题
          const matStem = groupStemById.get(group) ?? "";
          if (/!\[[^\]]*\]\([^)]+\)|\|[^\n]+\|/.test(matStem)) {
            bad = null;
          }
        }
      }
      if (bad) throw new Error(bad);
      if (dedupe && seenHash.has(q.hash)) {
        if (opt.duplicateStrategy === "update") {
          // 38-03 更新式重导：同指纹行进 updates（commit 按 hash 定位库内题，只更新答案/解析）
          updates.push({ row: rowNo, q });
        } else {
          duplicates++;
          // 已有题摘要回灌（TODO 2.3）：预览显示与题库重复的行，便于取消导入或删旧再导
          if (dupeSamples.length < 20) dupeSamples.push({ row: rowNo, stem: stem.slice(0, 40) });
        }
      } else {
        seenHash.add(q.hash);
        ok.push(q);
      }
    } catch (e) {
      errors.push({ row: rowNo, reason: (e as Error).message, raw: row.filter(Boolean).join(" | ").slice(0, 120) });
    }
  });
  return { ok, errors, duplicates, batch, dupeSamples, updates };
}

/** 官方 Excel 模板 v2：自动列映射（按表头名识别，中英文别名，兼容 v1 模板与问卷星单列选项） */
export function autoMapExcel(header: string[]): { map: ExcelColumnMap; missing: string[] } {
  const find = (...names: string[]) => header.findIndex((h) => names.includes(foldText(h).toLowerCase()));
  const options: number[] = [];
  for (const L of OPTION_LETTERS.split("")) {
    const idx = find(`选项${L.toLowerCase()}`, `选项${L}`, `option ${L.toLowerCase()}`, `option${L.toLowerCase()}`, L.toLowerCase());
    if (idx >= 0) options.push(idx);
  }
  const map: ExcelColumnMap = {
    qNum: find("题号", "编号", "序号", "no", "id"),
    type: find("题型", "type"),
    stem: find("题干", "stem", "题目", "question"),
    answer: find("答案", "参考答案", "answer"),
    options,
    singleOptionsCol: options.length === 0 ? find("选项", "候选项", "options") : -1,
    alt: find("同义答案", "可接受别名", "同义答案/可接受别名", "别名", "alt", "aliases"),
    analysis: find("解析", "试题解析", "analysis"),
    expansion: find("解题思路", "解题思路/拓展", "思路拓展", "拓展", "expansion"),
    stemImages: find("题干配图", "配图", "配图/附件", "题图", "图片", "images"),
    analysisImages: find("解析配图", "解析图片"),
    difficulty: find("难度", "difficulty"),
    kp: find("知识点", "考点", "kp"),
    score: find("分值", "score"),
    source: find("来源", "source"),
    tags: find("标签", "tag", "tags"),
  };
  const missing: string[] = [];
  if (map.type < 0) missing.push("题型");
  if (map.stem < 0) missing.push("题干");
  if (map.answer < 0) missing.push("答案");
  return { map, missing };
}
