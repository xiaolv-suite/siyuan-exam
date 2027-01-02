// ============================================================
// GIFT 解析器（TODO 5 组）：Moodle GIFT 格式 → Question[]
// 支持：单选 / 多选（=答案%）/ 判断（TRUE/FALSE）/ 短答 / 填空
// 不支持（原样跳过并报告）：数值区间、匹配题、::标题/分类行保留为 kp 参考
// 纯函数；与 parseAiken 同输出 ImportReport，走同一 validate/去重漏斗
// ============================================================
import type { Question } from "../core/types";
import { normalizeAnswer, questionHash, OPTION_LETTERS } from "../core/answer";
import { newQuestionId, newBatchId } from "../core/ids";
import type { ImportOptions, ImportReport, ImportError } from "./types";
import { validate } from "./validator";
import { assertImportTextWithinLimits } from "../core/import-sanitize";

interface GiftParsed {
  type: Question["type"];
  stem: string;
  options: { text: string; correct: boolean; weight?: number }[];
  answer: string;          // judge: 对/错；short: 文本；单选/多选: 字母串
  analysis: string;
}

function findUnescapedBrace(s: string, target: "{" | "}", fromEnd = false): number {
  const indices: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === target) indices.push(i);
  }
  if (!indices.length) return -1;
  return fromEnd ? indices[indices.length - 1] : indices[0];
}

function findUnescapedChar(s: string, target: string): number {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === target) return i;
  }
  return -1;
}

function unescapeGiftText(s: string): string {
  return s.replace(/\\([{}~#=:\\])/g, "$1");
}

/** 解析单题 GIFT 块（{...} 内的选项区） */
function parseGiftBody(body: string): GiftParsed | null {
  // 分离题干与选项区：首个未转义 { 到最后一个未转义 } 为答案区
  const braceStart = findUnescapedBrace(body, "{", false);
  const braceEnd = findUnescapedBrace(body, "}", true);
  if (braceStart < 0 || braceEnd <= braceStart) return null;
  const stem = unescapeGiftText(body.slice(0, braceStart).trim());
  // Moodle 常见行内选择式 {=对~错}：非转义 ~ 归一为换行，统一按多行解析
  const inner = body
    .slice(braceStart + 1, braceEnd)
    .trim()
    .replace(/((?:^|[^\\])(?:\\\\)*)~/g, "$1\n~");

  // 判断题：TRUE/FALSE（支持带 # 反馈解析，如 {TRUE#解析} 或 {FALSE#解析}）
  const judgeMatch = inner.match(/^(TRUE|FALSE|T|F)(?:#([\s\S]*))?$/i);
  if (judgeMatch) {
    const isTrue = /t/i.test(judgeMatch[1][0]);
    const feedback = judgeMatch[2] ? unescapeGiftText(judgeMatch[2].trim()) : "";
    return { type: "judge", stem, options: [], answer: isTrue ? "对" : "错", analysis: feedback };
  }

  // 题型预判：含 ~ 行 = 选择题；全部 = 行 = 短答
  const rawOpts = inner.split("\n").map((l) => l.trim()).filter(Boolean);
  const isChoice = rawOpts.some((l) => l.startsWith("~"));

  if (!isChoice) {
    // 短答/填空：= 答案 # 反馈（可多行 = 多可接受答案）
    const shorts: string[] = [];
    const analysisParts: string[] = [];
    for (const line of rawOpts) {
      if (!line.startsWith("=")) {
        if (analysisParts.length > 0) analysisParts[analysisParts.length - 1] += `\n${unescapeGiftText(line)}`;
        continue;
      }
      const hashIdx = findUnescapedChar(line, "#");
      const ans = unescapeGiftText((hashIdx > 0 ? line.slice(1, hashIdx) : line.slice(1)).trim());
      shorts.push(ans);
      if (hashIdx > 0) analysisParts.push(unescapeGiftText(line.slice(hashIdx + 1).trim()));
    }
    if (!shorts.length) return null;
    return { type: "short", stem, options: [], answer: shorts.join("|"), analysis: analysisParts.join(" ") };
  }

  // 选择题：= 正确 / ~ 干扰 / ~%50% 多选部分分
  const opts: { text: string; correct: boolean }[] = [];
  const analysisParts: string[] = [];
  for (const line of rawOpts) {
    if (!line.startsWith("=") && !line.startsWith("~")) {
      if (analysisParts.length > 0) analysisParts[analysisParts.length - 1] += `\n${unescapeGiftText(line)}`;
      continue;
    }
    let isCorrect = line.startsWith("=");
    let lineRest = line.slice(1).trim();
    if (!isCorrect) {
      // 兼容 Moodle GIFT 多选加权分值语法，如 ~%50% 或 ~%50.00% 表示正确选项
      const weightMatch = lineRest.match(/^%(-?\d+(?:\.\d+)?)%/);
      if (weightMatch) {
        const weightVal = parseFloat(weightMatch[1]);
        if (weightVal > 0) {
          isCorrect = true;
        }
        lineRest = lineRest.slice(weightMatch[0].length).trim();
      }
    }
    let text = lineRest;
    const hashIdx = findUnescapedChar(text, "#");
    if (hashIdx > 0) {
      const fb = unescapeGiftText(text.slice(hashIdx + 1).trim());
      if (isCorrect && fb) analysisParts.push(fb);
      text = text.slice(0, hashIdx).trim();
    }
    const cleanText = unescapeGiftText(text);
    if (cleanText) opts.push({ text: cleanText, correct: isCorrect });
  }

  if (opts.filter((o) => o.correct).length > 1) {
    return { type: "multiple", stem, options: opts, answer: "", analysis: analysisParts.join(" ") };
  }
  return { type: "single", stem, options: opts, answer: "", analysis: analysisParts.join(" ") };
}

/** GIFT 文本 → ImportReport（与 parseAiken 同输出） */
export function parseGift(text: string, opt: ImportOptions = {}): ImportReport {
  assertImportTextWithinLimits(text, "GIFT 导入文本");
  const errors: ImportError[] = [];
  const ok: Question[] = [];
  const seenHash = new Set(opt.existingHashes);
  const dedupe = opt.dedupe !== false;
  let duplicates = 0;
  const batch = newBatchId();

  // 按空行分隔题目块；若某块 { 尚未闭合且后续块包含闭合 }（如多段解析），合并为同一题块
  const rawBlocks = text.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const blocks: string[] = [];
  for (const b of rawBlocks) {
    if (blocks.length > 0) {
      const prev = blocks[blocks.length - 1];
      const prevOpen = findUnescapedBrace(prev, "{", false);
      const prevClose = findUnescapedBrace(prev, "}", true);
      if (prevOpen >= 0 && prevClose < prevOpen && findUnescapedBrace(b, "{", false) < 0 && findUnescapedBrace(b, "}", true) >= 0) {
        blocks[blocks.length - 1] = `${prev}\n${b}`;
        continue;
      }
    }
    blocks.push(b);
  }
  for (let bi = 0; bi < blocks.length; bi++) {
    const block = blocks[bi];
    const rowNo = bi + 1;
    try {
      // ::标题:: 前缀 → kp 候选
      let kp = "";
      let body = block;
      const titleMatch = body.match(/^::([^:]+)::/);
      if (titleMatch) { kp = titleMatch[1].trim(); body = body.slice(titleMatch[0].length).trim(); }
      // // 注释行跳过
      if (body.startsWith("//")) continue;

      const parsed = parseGiftBody(body);
      if (!parsed) throw new Error("GIFT 格式无法识别（缺少 {答案区}）");

      const options = parsed.type === "single" || parsed.type === "multiple"
        ? parsed.options.map((o) => o.text).filter(Boolean)
        : [];
      let answer: string;
      if (parsed.type === "single") {
        const ci = parsed.options.findIndex((o) => o.correct);
        if (ci < 0) throw new Error("单选题无正确答案（= 前缀）");
        answer = OPTION_LETTERS[ci];
      } else if (parsed.type === "multiple") {
        const letters = parsed.options.map((o, i) => (o.correct ? OPTION_LETTERS[i] : "")).filter(Boolean).sort().join("");
        if (!letters) throw new Error("多选题无正确答案");
        answer = letters;
      } else {
        answer = normalizeAnswer(parsed.type, parsed.answer) ?? "";
        if (!answer && parsed.type !== "short") throw new Error(`答案无法识别：${parsed.answer}`);
      }

      const analysis = parsed.analysis;
      const q: Question = {
        id: newQuestionId(),
        type: parsed.type,
        stem: parsed.stem,
        options,
        answer: parsed.type === "short" ? parsed.answer : answer,
        analysis,
        difficulty: opt.difficulty,
        score: 1,
        source: "GIFT 导入",
        sourceKind: "mock",
        kp,
        origin: "imported",
        batch,
        review: "verified",
        hash: questionHash(parsed.stem, options),
      };
      const bad = validate(q);
      if (bad) throw new Error(bad);
      if (dedupe && seenHash.has(q.hash)) { duplicates++; continue; }
      seenHash.add(q.hash);
      ok.push(q);
    } catch (e) {
      errors.push({ row: rowNo, reason: (e as Error).message, raw: block.slice(0, 120) });
    }
  }
  return { ok, errors, duplicates, batch, dupeSamples: [] };
}
