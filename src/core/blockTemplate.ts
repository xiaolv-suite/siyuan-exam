// ============================================================
// 题块模板：Question ↔ 思源超级块 markdown + exam-* IAL（双向编解码）
// 红线（docs/02 §2.2）：题干/选项/解析永远在块内容里，属性只存元数据
// 注意：思源 3.8.5 实测——IAL 与 setBlockAttrs 都必须写 custom-exam-* 全名，
//       attributes 表只索引 custom- 前缀属性（裸 exam-id 不入表 → listQuestions 查不到）。
//       读侧 stripCustom 归一后按 exam-* 取值。
// ============================================================
import type { Question, QuestionType } from "./types";
import { OPTION_LETTERS, normalizeAnswer, questionHash } from "./answer";
import { inferAnswerSpec } from "./structuredAnswer";
import { parseRubricAttr } from "./rubric";
import { newQuestionId, newBatchId } from "./ids";
import { sha256Hex } from "./attempt-shards";
import { sanitizeImportedMarkdown } from "./import-sanitize";

export const QUESTION_TYPES: QuestionType[] = ["single", "multiple", "judge", "fill", "short", "material"];

/**
 * 转义题目正文（题干/选项/解析）中的危险 Markdown 语法：
 * 超级块围栏（{{{ / }}}）、JS/SQL 查询嵌入（{{...}}）、原始内联 HTML 与 callout 标记。
 */
export function sanitizeSuperblockText(text: string): string {
  return sanitizeImportedMarkdown(String(text ?? ""));
}

const WIN_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** 从知识点路径提取并清洗首段文档名，防止 "/"、"/第一章"、"."、".."、"%" 或控制字符产出空路径/非法文档名 */
export function sanitizeKpDocSegment(kp: string | undefined, fallback: string): string {
  const cleanSeg = (seg: string): string => {
    let clean = seg
      // 控制字符正是要清除的非法文件名字符，必须出现在字符类里
      // eslint-disable-next-line no-control-regex
      .replace(/[<>:"/\\|?*\u0000-\u001f\r\n\t#~%]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+|[. ]+$/g, "");
    if (WIN_RESERVED_NAMES.test(clean)) clean = `_${clean}`;
    return clean.slice(0, 80).trim();
  };
  const firstValid = String(kp ?? "")
    .split("/")
    .map(cleanSeg)
    .find(Boolean);
  return firstValid || cleanSeg(fallback) || "未命名";
}

/** Question → 超级块 markdown（写入 createDocWithMd / appendBlock） */
export function questionToMarkdown(q: Question): string {
  let md = `{{{row\n${sanitizeSuperblockText(q.stem)}\n`;
  if (q.options.length) {
    md += q.options.map((o, i) => `- ${OPTION_LETTERS[i]}. ${sanitizeSuperblockText(o)}`).join("\n") + "\n";
  }
  if (q.analysis) md += `{{{row\n> ${sanitizeSuperblockText(q.analysis).replace(/\n/g, "\n> ")}\n}}}\n`;
  // IAL 必须闭合（{: ...}）：缺右花括号时 kramdown 不解析为块属性而是落成纯文本段落，
  // 真机 3.8.6 实测所有写入题目因此在 attributes 表不可见、练习台永远空库
  md += `}}}\n{: ${ialOf(q)}}`;
  return md;
}

/** Question → IAL 属性串（不含花括号） */
export function ialOf(q: Question): string {
  const attrs: Record<string, string> = {
    "exam-id": q.id,
    "exam-type": q.type,
    "exam-answer": q.answer,
    "exam-origin": q.origin,
    "exam-score": String(q.score),
  };
  if (q.difficulty) attrs["exam-difficulty"] = String(q.difficulty);
  if (q.source) attrs["exam-source"] = q.source;
  if (q.sourceKind) attrs["exam-source-kind"] = q.sourceKind;
  if (q.year) attrs["exam-year"] = q.year;
  if (q.kp) attrs["exam-kp"] = q.kp;
  if (q.secondaryKps?.length) attrs["exam-secondary-kps"] = q.secondaryKps.join(",");
  if (q.batch) attrs["exam-batch"] = q.batch;
  if (q.group) attrs["exam-group"] = q.group;
  if (q.review) attrs["exam-review"] = q.review;
  if (q.status) attrs["exam-status"] = q.status;
  if (q.dispute) attrs["exam-dispute"] = JSON.stringify(q.dispute);
  if (q.analysis) attrs["exam-analysis"] = q.analysis;
  if (q.expansion) attrs["exam-expansion"] = q.expansion;
  if (q.prerequisites?.length) attrs["exam-prereqs"] = q.prerequisites.join(",");
  if (q.alt?.length) attrs["exam-alt"] = q.alt.join("|");
  if (q.userTags?.length) attrs["exam-tags"] = q.userTags.join(",");
  if (q.answerSpec) attrs["exam-answer-spec"] = JSON.stringify(q.answerSpec);
  if (q.rubric) attrs["exam-rubric"] = JSON.stringify(q.rubric);
  if (q.studyMeta) attrs["exam-study-meta"] = JSON.stringify(q.studyMeta);
  if (q.occlusion) attrs["exam-occlusion"] = JSON.stringify(q.occlusion);
  if (q.family) attrs["exam-family"] = JSON.stringify(q.family);
  if (q.sourceBlockId) attrs["exam-source-block"] = q.sourceBlockId;
  if (q.sourceId) attrs["exam-source-id"] = q.sourceId;
  if (typeof q.confidence === "number") attrs["exam-confidence"] = q.confidence.toFixed(2);
  const qhash = sha256Hex(
    JSON.stringify({
      stem: String(q.stem ?? "").trim(),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o ?? "").trim()) : [],
      answer: String(q.answer ?? "").trim(),
      analysis: String(q.analysis ?? "").trim(),
      kp: String(q.kp ?? "").trim(),
    }),
  ).slice(0, 16);
  attrs["exam-qhash"] = qhash;
  return Object.entries(attrs)
    .map(([k, v]) => `custom-${k}="${escapeAttr(v)}"`)
    .join(" ");
}

// IAL 必须保持在一行；多行解析转为 `\n`，双引号转为 `&quot;`（思源 Lute IAL 解析器按裸 `"` 切分属性，不支持 `\"`），读回时兼容还原。
const escapeAttr = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, "&quot;").replace(/\r\n?|\n/g, "\\n");
const unescapeAttr = (s: string) => {
  let out = "";
  let escaped = false;
  for (const ch of s) {
    if (!escaped) {
      if (ch === "\\") escaped = true;
      else out += ch;
      continue;
    }
    if (ch === "n") out += "\n";
    else if (ch === '"' || ch === "\\") out += ch;
    else out += `\\${ch}`;
    escaped = false;
  }
  return (escaped ? `${out}\\` : out).replace(/&quot;/g, '"');
};

/** 解析 IAL 串 → Record（容错：引号缺失/中文/转义） */
export function parseIal(ial: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z][\w-]*)="((?:[^"\\]|\\.)*)"/g;
  for (const m of ial.matchAll(re)) out[m[1]] = unescapeAttr(m[2]);
  return out;
}

export interface FromBlockInput {
  /** custom-exam-* 属性表（来自 SQL attributes 或 getBlockAttrs） */
  attrs: Record<string, string>;
  /** 超级块内文本行（题干 + "- X. 选项" 列表） */
  text: string;
  /** 当 attrs 来自 SiYuan SQL attributes 表（未经过 parseIal 反转义）时置为 true，对文本属性执行完整 unescapeAttr */
  unescapeTextAttrs?: boolean;
}

const TEXT_ATTR_KEYS = new Set([
  "exam-analysis",
  "exam-expansion",
  "exam-source",
  "exam-kp",
  "exam-answer",
  "exam-alt",
  "exam-tags",
  "exam-secondary-kps",
  "exam-prereqs",
]);

const LATEX_N_CMD_RE = /\\n(?:eq|e\b|u\b|abla|atural|ot\b|ewline|leq|geq|less|gtr|prec|succ|mid|parallel|sim|cong|subset|supset|subseteq|supseteq|vdash|models|i\b|triangleleft|triangleright)/;

function unescapeAttrSafeFallback(v: string): string {
  if (!v) return v;
  let out = v.replace(/&quot;/g, '"');
  if (out.includes("\\n")) {
    out = out.replace(/\\n(?=[!！\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef\d>#*\-+`\s]|[\u{1f300}-\u{1faff}]|$)/gu, "\n");
    out = out.replace(/\\n(?=[A-Z])/g, (m, offset: number, full: string) => {
      const slice = full.slice(offset);
      return LATEX_N_CMD_RE.test(slice) ? m : "\n";
    });
  }
  return out;
}

const stripCustom = (k: string) => (k.startsWith("custom-") ? k.slice(7) : k);

const KRAMDOWN_INLINE_IAL_RE = /\{:\s*(?:[a-zA-Z_][\w-]*="(?:[^"\\]|\\.)*"\s*)+\}/g;

/**
 * 剥离思源 Kramdown 行首/行内块属性 IAL（如 `{: id="..." updated="..."}`、`{: style="..."}`），
 * 保护代码围栏、行内代码、LaTeX 公式与图片语法，避免污染题干、选项、表格单元格与答案。
 */
export function stripInlineKramdownIal(text: string): string {
  if (!text || !text.includes("{:")) return text;
  const spans: string[] = [];
  const tokenOf = (raw: string) => {
    const idx = spans.length;
    spans.push(raw);
    return `@@IALMASK_${idx}@@`;
  };
  let masked = text;
  masked = masked.replace(/```[\s\S]*?```/g, tokenOf);
  masked = masked.replace(/`[^`\n\r]+?`/g, tokenOf);
  masked = masked.replace(/\$\$[\s\S]*?\$\$/g, tokenOf);
  masked = masked.replace(/\\\[[\s\S]*?\\\]/g, tokenOf);
  masked = masked.replace(/!\[[^\]]*\]\([^)]*\)/g, tokenOf);
  masked = masked.replace(/(?<!\\)\$[^$\n\r]+?\$/g, tokenOf);
  masked = masked.replace(/\\\([^\n\r]+?\\\)/g, tokenOf);
  masked = masked.replace(KRAMDOWN_INLINE_IAL_RE, "");
  return masked.replace(/@@IALMASK_(\d+)@@/g, (_m, i: string) => spans[Number(i)] ?? _m);
}

const SIYUAN_ENTITY_RE = /&(nbsp|amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-fA-F]+);/g;

function decodeSiYuanEntities(s: string): string {
  return s.replace(SIYUAN_ENTITY_RE, (_m, named?: string, dec?: string, hex?: string) => {
    if (named) {
      if (named === "nbsp") return " ";
      if (named === "amp") return "&";
      if (named === "lt") return "<";
      if (named === "gt") return ">";
      if (named === "quot") return '"';
      if (named === "apos") return "'";
    }
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : NaN;
    return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _m;
  });
}

/**
 * 剥离思源 SQL blocks.content / refs.content 中的行内 HTML 标签、Kramdown IAL（{: ...}），
 * 并单遍解码 HTML 实体，用于标题/摘要展示及截断前完整清洗。
 */
export function stripSiYuanInlineMarkup(raw: string): string {
  const text = String(raw ?? "");
  if (!text) return "";
  const noTags = text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, "");
  const noIal = stripInlineKramdownIal(noTags).replace(/\{:[^}\n]*\}/g, "");
  return decodeSiYuanEntities(noIal).replace(/\s+/g, " ").trim();
}

/** 块属性+文本 → Question（读取路径；hash 重算） */
export function questionFromBlock(input: FromBlockInput): Question | null {
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.attrs)) {
    const shortKey = stripCustom(k);
    const rawVal = String(v ?? "");
    if (TEXT_ATTR_KEYS.has(shortKey)) {
      attrs[shortKey] = input.unescapeTextAttrs ? unescapeAttr(rawVal) : unescapeAttrSafeFallback(rawVal);
    } else {
      attrs[shortKey] = rawVal;
    }
  }
  const id = attrs["exam-id"];
  const type = attrs["exam-type"] as QuestionType;
  if (!id || !QUESTION_TYPES.includes(type)) return null;

  // 每个子块都可能带 IAL；历史属性值还可能含换行；思源还可能在段落/列表行首内联 `{: id="..." updated="..."}正文本`。
  // 跳过完整属性段后保留同行剩余正文，且引号内的 JSON 花括号不算属性段结束。
  let inIal = false;
  let inQuote = false;
  let escaped = false;
  let scanCodeFence = false;
  let scanDisplayMath: "$$" | "\\]" | null = null;
  const rawLines: string[] = [];
  for (const raw of input.text.split("\n")) {
    const trimmedRaw = raw.trim();
    if (!inIal && !scanDisplayMath && trimmedRaw.startsWith("```")) {
      scanCodeFence = !scanCodeFence;
      rawLines.push(raw);
      continue;
    }
    if (scanCodeFence) {
      rawLines.push(raw);
      continue;
    }
    if (!inIal && !scanDisplayMath && trimmedRaw.startsWith("$$") && !trimmedRaw.slice(2).includes("$$")) {
      scanDisplayMath = "$$";
      rawLines.push(raw);
      continue;
    }
    if (!inIal && !scanDisplayMath && trimmedRaw.startsWith("\\[") && !trimmedRaw.includes("\\]")) {
      scanDisplayMath = "\\]";
      rawLines.push(raw);
      continue;
    }
    if (scanDisplayMath) {
      rawLines.push(raw);
      if ((scanDisplayMath === "$$" && trimmedRaw.includes("$$")) || (scanDisplayMath === "\\]" && trimmedRaw.includes("\\]"))) {
        scanDisplayMath = null;
      }
      continue;
    }
    let idx = 0;
    if (!inIal) {
      if (!/^\s*\{:\s/.test(raw)) {
        rawLines.push(raw);
        continue;
      }
      inIal = true;
      inQuote = false;
      escaped = false;
      idx = raw.indexOf("{:") + 2;
    }
    let closeIdx = -1;
    for (let i = idx; i < raw.length; i++) {
      const ch = raw[i];
      if (escaped) escaped = false;
      else if (ch === "\\" && inQuote) escaped = true;
      else if (ch === '"') inQuote = !inQuote;
      else if (ch === "}" && !inQuote) {
        inIal = false;
        closeIdx = i;
        break;
      }
    }
    if (!inIal && closeIdx >= 0) {
      const rest = raw.slice(closeIdx + 1).trimStart();
      if (rest) rawLines.push(rest);
    }
  }
  // 题块内容有两种来源：SQL content 通常只有外层 row 的文本，
  // 而 kramdown/fixture 可能包含完整的嵌套 row。只有明确进入第二层 row
  // 时才把内容当解析，避免把题干中的 Markdown blockquote 误吞掉。
  const hasNestedRow = rawLines.filter((l) => l.trim() === "{{{row").length > 1;
  let rowDepth = 0;
  let inCodeFence = false;
  let inDisplayMath: "$$" | "\\]" | null = null;
  const analysisLines: string[] = [];
  const options: string[] = [];
  const stemLines: string[] = [];
  for (const raw of rawLines) {
    const l = raw.trim();
    if (!inDisplayMath && l.startsWith("```")) {
      inCodeFence = !inCodeFence;
      if (hasNestedRow && rowDepth >= 2) analysisLines.push(raw.trimEnd());
      else stemLines.push(raw.trimEnd());
      continue;
    }
    if (inCodeFence) {
      if (hasNestedRow && rowDepth >= 2) analysisLines.push(raw.trimEnd());
      else stemLines.push(raw.trimEnd());
      continue;
    }
    if (!inDisplayMath && l.startsWith("$$") && !l.slice(2).includes("$$")) {
      inDisplayMath = "$$";
      if (hasNestedRow && rowDepth >= 2) analysisLines.push(raw.trimEnd());
      else stemLines.push(raw.trimEnd());
      continue;
    }
    if (!inDisplayMath && l.startsWith("\\[") && !l.includes("\\]")) {
      inDisplayMath = "\\]";
      if (hasNestedRow && rowDepth >= 2) analysisLines.push(raw.trimEnd());
      else stemLines.push(raw.trimEnd());
      continue;
    }
    if (inDisplayMath) {
      if (hasNestedRow && rowDepth >= 2) analysisLines.push(raw.trimEnd());
      else stemLines.push(raw.trimEnd());
      if ((inDisplayMath === "$$" && l.includes("$$")) || (inDisplayMath === "\\]" && l.includes("\\]"))) {
        inDisplayMath = null;
      }
      continue;
    }
    if (!l) continue;
    // 清理思源 Kramdown 段落/列表项/引用块/表格单元格中嵌入的行内 IAL（如 `{: id="..."}题干`、`* {: id="..."}A. 选项`、`> {: id="..."}解析`）
    const cleanedLine = stripInlineKramdownIal(l)
      .replace(/^([-*+]\s+)\{:\s*(?:[a-zA-Z_][\w-]*="(?:[^"\\]|\\.)*"\s*)+\}\s*/, "$1")
      .replace(/^(>\s*)\{:\s*(?:[a-zA-Z_][\w-]*="(?:[^"\\]|\\.)*"\s*)+\}\s*/, "$1")
      .replace(/^\s*\{:\s*(?:[a-zA-Z_][\w-]*="(?:[^"\\]|\\.)*"\s*)+\}\s*/, "")
      .replace(/\s*\{:\s*(?=[^}]*\bid=")(?:[a-zA-Z_][\w-]*="(?:[^"\\]|\\.)*"\s*)+\}\s*$/g, "")
      .trim();
    if (!cleanedLine) continue;
    if (cleanedLine === "{{{row") {
      rowDepth += 1;
      continue;
    }
    if (cleanedLine === "}}}") {
      rowDepth = Math.max(0, rowDepth - 1);
      continue;
    }
    if (hasNestedRow && rowDepth >= 2) {
      analysisLines.push(cleanedLine.startsWith(">") ? cleanedLine.replace(/^>\s?/, "") : cleanedLine);
      continue;
    }
    const m = cleanedLine.match(/^[-*+]\s*([A-J])[.)、]\s*(.+)$/);
    if (m) options[letterIdx(m[1])] = m[2];
    else stemLines.push(cleanedLine);
  }
  // 压缩稀疏数组
  const denseOptions: string[] = [];
  for (let i = 0; i < options.length; i++) denseOptions.push(options[i] ?? "");

  const stem = stemLines.join("\n");
  return {
    id,
    type,
    stem,
    options: denseOptions,
    answer: attrs["exam-answer"] ?? "",
    analysis: attrs["exam-analysis"] ?? (analysisLines.length ? analysisLines.join("\n") : undefined),
    expansion: attrs["exam-expansion"],
    difficulty: attrs["exam-difficulty"] ? parseInt(attrs["exam-difficulty"], 10) : undefined,
    score: attrs["exam-score"] ? parseFloat(attrs["exam-score"]) : 1,
    source: attrs["exam-source"],
    sourceKind: attrs["exam-source-kind"] as Question["sourceKind"],
    year: attrs["exam-year"],
    kp: attrs["exam-kp"],
    secondaryKps: attrs["exam-secondary-kps"]
      ? attrs["exam-secondary-kps"].split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean)
      : undefined,
    prerequisites: attrs["exam-prereqs"]
      ? attrs["exam-prereqs"].split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean)
      : undefined,
    group: attrs["exam-group"],
    origin: (attrs["exam-origin"] as Question["origin"]) ?? "imported",
    batch: attrs["exam-batch"],
    review: attrs["exam-review"] as Question["review"],
    status: (attrs["exam-status"] as Question["status"]) || undefined,
    dispute: parseDisputeAttr(attrs["exam-dispute"]),
    alt: attrs["exam-alt"] ? attrs["exam-alt"].split("|") : undefined,
    userTags: attrs["exam-tags"] ? attrs["exam-tags"].split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    fav: attrs["exam-fav"] === "1",
    /** 54-01：结构化作答规则（custom-exam-answer-spec JSON）；损坏/版本不符忽略，按旧口径判分 */
    answerSpec: parseAnswerSpecAttr(attrs["exam-answer-spec"]),
    /** 55-05：主观采分点规格（custom-exam-rubric JSON）；损坏/版本不符忽略 = 无 rubric */
    rubric: parseRubricRef(attrs["exam-rubric"]),
    /** 泛学习与多语言研学元数据（方言/发音注音/音频挂载） */
    studyMeta: parseStudyMetaAttr(attrs["exam-study-meta"]),
    /** 非破坏性 SVG 图片遮挡题规格与题族变式关系 */
    occlusion: parseOcclusionAttr(attrs["exam-occlusion"]),
    family: parseFamilyAttr(attrs["exam-family"]),
    ...(attrs["exam-source-block"] ? { sourceBlockId: attrs["exam-source-block"] } : {}),
    hash: questionHash(stem, denseOptions),
  };
}

/** 54-01/03：块属性 JSON → answerSpec（宽容解析：非对象/缺 v/kind/形状不符 → undefined）。
 *  numeric：{v,kind,unit?…}；multiBlank：blanks=非空数组（逐项含 answers 非空数组），保留 orderIndependent/caseSensitive。 */
function normalizeJsonAttr(raw: string | undefined): string | undefined {
  return raw ? raw.replace(/&quot;/g, '"') : undefined;
}

function parseAnswerSpecAttr(raw: string | undefined): Question["answerSpec"] {
  const norm = normalizeJsonAttr(raw);
  if (!norm) return undefined;
  try {
    const obj = JSON.parse(norm) as {
      v?: number;
      kind?: string;
      blanks?: { answers?: unknown; caseSensitive?: unknown }[];
      orderIndependent?: unknown;
    };
    if (!obj || obj.v !== 1) return undefined;
    if (obj.kind === "numeric") return obj as unknown as Question["answerSpec"];
    if (obj.kind === "multiBlank") {
      const blanks = Array.isArray(obj.blanks)
        ? obj.blanks.filter((b) => b && Array.isArray(b.answers) && b.answers.length > 0)
        : [];
      if (!blanks.length) return undefined;
      return {
        v: 1,
        kind: "multiBlank",
        blanks: blanks.map((b) => ({
          answers: (b.answers as string[]).map(String),
          ...(b.caseSensitive === true ? { caseSensitive: true } : {}),
        })),
        ...(obj.orderIndependent === true ? { orderIndependent: true } : {}),
      };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** 块属性 JSON → ImageOcclusionSpec（宽容解析） */
function parseOcclusionAttr(raw: string | undefined): Question["occlusion"] {
  const norm = normalizeJsonAttr(raw);
  if (!norm) return undefined;
  try {
    const obj = JSON.parse(norm) as Record<string, unknown>;
    if (!obj || obj.v !== 1 || obj.kind !== "imageOcclusion" || typeof obj.imageUrl !== "string" || !Array.isArray(obj.masks)) {
      return undefined;
    }
    const masks = obj.masks.filter(
      (m): m is NonNullable<Question["occlusion"]>["masks"][number] =>
        Boolean(m) &&
        typeof m === "object" &&
        typeof (m as Record<string, unknown>).id === "string" &&
        typeof (m as Record<string, unknown>).x === "number" &&
        typeof (m as Record<string, unknown>).y === "number" &&
        typeof (m as Record<string, unknown>).w === "number" &&
        typeof (m as Record<string, unknown>).h === "number" &&
        typeof (m as Record<string, unknown>).answer === "string",
    );
    if (!masks.length) return undefined;
    return {
      v: 1,
      kind: "imageOcclusion",
      imageUrl: obj.imageUrl,
      ...(typeof obj.activeMaskId === "string" ? { activeMaskId: obj.activeMaskId } : {}),
      masks,
    };
  } catch {
    return undefined;
  }
}

/** 块属性 JSON → QuestionFamilyRef（宽容解析） */
function parseFamilyAttr(raw: string | undefined): Question["family"] {
  const norm = normalizeJsonAttr(raw);
  if (!norm) return undefined;
  try {
    const obj = JSON.parse(norm) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return undefined;
    const parentId = typeof obj.parentId === "string" ? obj.parentId : undefined;
    const variantKind = typeof obj.variantKind === "string" ? (obj.variantKind as NonNullable<Question["family"]>["variantKind"]) : undefined;
    const verified = typeof obj.verified === "boolean" ? obj.verified : undefined;
    if (!parentId && !variantKind && verified === undefined) return undefined;
    return {
      ...(parentId ? { parentId } : {}),
      ...(variantKind ? { variantKind } : {}),
      ...(verified !== undefined ? { verified } : {}),
    };
  } catch {
    return undefined;
  }
}

/** 55-05：块属性 JSON → rubric 规格（宽容解析；复用 rubric 模块的归一与过滤规则）。 */
function parseRubricRef(raw: string | undefined): Question["rubric"] {
  return parseRubricAttr(normalizeJsonAttr(raw)) as Question["rubric"];
}

function parseStudyMetaAttr(raw: string | undefined): Question["studyMeta"] {
  const norm = normalizeJsonAttr(raw);
  if (!norm) return undefined;
  try {
    const obj = JSON.parse(norm) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return undefined;
    return {
      lang: typeof obj.lang === "string" ? obj.lang : undefined,
      audioUrl: typeof obj.audioUrl === "string" ? obj.audioUrl : undefined,
      phonetic: typeof obj.phonetic === "string" ? obj.phonetic : undefined,
    };
  } catch {
    return undefined;
  }
}

/** 57-04：块属性 JSON → dispute（宽容解析） */
function parseDisputeAttr(raw: string | undefined): Question["dispute"] {
  const norm = normalizeJsonAttr(raw);
  if (!norm) return undefined;
  try {
    const obj = JSON.parse(norm);
    if (obj && obj.v === 1 && typeof obj.reason === "string") return obj as Question["dispute"];
    return undefined;
  } catch {
    return undefined;
  }
}

const letterIdx = (L: string) => L.charCodeAt(0) - 65;

/** 便捷构造（手工录题/测试）：规范化答案后生成 Question */
export function makeQuestion(p: {
  type: QuestionType;
  stem: string;
  options?: string[];
  answer: string;
  analysis?: string;
  expansion?: string;
  kp?: string;
  prerequisites?: string[];
  source?: string;
  year?: string;
  difficulty?: number;
  alt?: string[];
  userTags?: string[];
  group?: string;
  /** 43-01：题目作者生命周期状态 */
  status?: Question["status"];
  /** 57-04：争议题状态与处置单 */
  dispute?: Question["dispute"];
  /** 54 第三刀：显式指定结构化作答规则（缺省时填空题按答案自动识别：;;多空 / 纯数值±单位） */
  answerSpec?: Question["answerSpec"];
  /** 55-05：主观采分点规格（简答/论述题自评依据） */
  rubric?: Question["rubric"];
  /** 泛学习与多语言研学元数据 */
  studyMeta?: Question["studyMeta"];
}): Question {
  const options = p.options ?? [];
  const answer = p.type === "material" ? "" : (normalizeAnswer(p.type, p.answer) ?? p.answer);
  const answerSpec =
    p.answerSpec ?? (p.type === "fill" ? inferAnswerSpec("fill", answer) : undefined);
  return {
    id: newQuestionId(),
    type: p.type,
    stem: p.stem,
    options,
    answer,
    analysis: p.analysis,
    expansion: p.expansion,
    difficulty: p.difficulty,
    score: 1,
    source: p.source,
    year: p.year,
    kp: p.kp,
    prerequisites: p.prerequisites,
    origin: "manual",
    group: p.group || undefined,
    batch: newBatchId(),
    review: "verified",
    status: p.status ?? "published",
    dispute: p.dispute,
    alt: p.alt,
    userTags: p.userTags,
    ...(answerSpec ? { answerSpec } : {}),
    ...(p.rubric ? { rubric: p.rubric } : {}),
    ...(p.studyMeta ? { studyMeta: p.studyMeta } : {}),
    hash: questionHash(p.stem, options),
  };
}
