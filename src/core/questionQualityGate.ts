/**
 * 统一出题质检硬门禁 (QuestionQualityGate)
 * 收敛原本分散在 validator / questionLinter / reviewQueue / revision 的 4 套口径，
 * 为 5 条出题链路（手工、思源文档、外部文件/文本、AI 出题、PDF 框选/OCR）提供唯一质检准绳。
 *
 * 分级：
 * - L1 硬拦截 (block)：禁止直接勾选入库，禁止发布为 published
 * - L2 警告 (warn) ：允许进入审校台，但必须显式确认或一键自愈修复
 * - L3 提示 (info) ：仅展示轻量优化建议，不阻断入库
 */

import type { Question } from "./types";
import { foldText, normalizeAnswer, OPTION_LETTERS, questionHash } from "./answer";
import { hasStemAnswerLeak } from "./stemLeak";
import { autoFixQuestion, hasBlankPlaceholder } from "./questionLinter";
import { normalizeLatexFormula } from "./math";

export type QualityLevel = "L1" | "L2" | "L3";
export type QualitySeverity = "block" | "warn" | "info";

export interface QualityIssue {
  level: QualityLevel;
  severity: QualitySeverity;
  code: string;
  message: string;
  autoFixable?: boolean;
}

export interface QualityGateContext {
  /** 允许草稿缺答案（显式 status === "draft" 时） */
  allowDraftMissingAnswer?: boolean;
  /** 已知材料组 ID 集合（校验孤儿材料题） */
  knownGroupIds?: ReadonlySet<string>;
  /** 共用材料母题干或同组上下文（含图/表时免误杀子题“如图”） */
  materialContextText?: string;
  /** 预览阶段已匹配到待上传的本地图片资源 */
  hasPendingMedia?: boolean;
  /** 是否源自弱规则笔记摘录（如列表定义/粗体概念） */
  isWeakExtraction?: boolean;
  /** 有效题干最小字符数（默认 4；兼容历史极短手工测试可传较小值） */
  minStemChars?: number;
}

export interface QualityGateReport {
  level: "pass" | "info" | "warn" | "block";
  canCommit: boolean;
  canPublish: boolean;
  score: number;
  issues: QualityIssue[];
  blocks: QualityIssue[];
  warnings: QualityIssue[];
  infos: QualityIssue[];
}

const PLACEHOLDER_STEM_RE = /(?:题目内容待补充|未提取到题干内容|【识别题目】未提取到题干内容)/;
const PROHIBITED_OPTION_RE = /(?:以上都[是对错]|以上选项都|以上都不是|以上全部|以上均正确|以上均错误|以上全[对错])/;
const BLIND_MEDIA_REF_RE = /(?:如\s*(?:上|下|左|右)?\s*图|见\s*(?:上|下|左|右)?\s*图|图\s*[（(]?\s*\d+\s*[)）]?\s*所示|如\s*(?:上|下)?\s*表|见\s*(?:上|下)?\s*表|表\s*[（(]?\s*\d+\s*[)）]?\s*所示|(?:上|下|左|右)\s*图\s*中|(?:上|下)\s*表\s*中|如图所示|如下表所示|如下(?:图表|曲线|波形|电路|流程图|示意图))/;

/**
 * 判断文本中是否实际包含图片、矢量图、图表代码或 Markdown/LaTeX 表格
 */
export function hasMediaOrDiagram(text: string): boolean {
  const s = String(text ?? "");
  if (!s.trim()) return false;
  // 1. Markdown 图片（含思源 assets/、blob:、data:、http、@@DOCX_MEDIA:...@@ 等）
  if (/!\[[^\]]*\]\(\s*[^)\s]+\s*\)/.test(s)) return true;
  if (/@@(?:DOCX_MEDIA|MEDIA):[^@]+@@/.test(s)) return true;
  // 2. HTML <img> / <svg>
  if (/<img\b[^>]*\bsrc\s*=\s*["'][^"']+["']/i.test(s) || /<svg\b[\s\S]*?>/i.test(s)) return true;
  // 3. Markdown 表格（表头 + 分隔行）
  if (/\|[^\n]+\|\s*\r?\n\s*\|(?:\s*:?-+:?\s*\|)+/.test(s)) return true;
  // 4. Mermaid / Chart / TikZ 等图表或 LaTeX 表格环境
  if (/```(?:mermaid|chart|echarts|vega|dot|graphviz|plantuml|tikz)\b/i.test(s)) return true;
  if (/\\begin\{(?:tikzpicture|tabular|array|matrix|pmatrix|bmatrix|cases)\}/.test(s)) return true;
  return false;
}

/**
 * 检测题干是否引用了“如图/见下图/见上表”等视觉媒介，但全题（含解析与材料上下文）并无图无表
 */
export function hasBlindMediaReference(
  stem: string,
  analysis?: string,
  materialContextText?: string,
  hasPendingMedia?: boolean,
  hasOcclusionImage?: boolean,
): boolean {
  if (hasPendingMedia || hasOcclusionImage) return false;
  if (!BLIND_MEDIA_REF_RE.test(stem)) return false;
  const combined = [stem, analysis ?? "", materialContextText ?? ""].join("\n");
  return !hasMediaOrDiagram(combined);
}

/**
 * 剥离题干中的填空占位符、标点与空白，计算有效语义字符长度
 */
export function countEffectiveStemChars(stem: string): number {
  const s = String(stem ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/@@(?:DOCX_MEDIA|MEDIA):[^@]+@@/g, "")
    .replace(/_{2,}|\\underline\s*\{[^}]*\}|\\rule\s*\{[^}]*\}(?:\s*\{[^}]*\})?/g, "")
    .replace(/[（(]\s*[)）]|【\s*】|\[\s*\]|［\s*］|\{\{c\d+::[^}]*\}\}/gi, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
  return s.length;
}

/**
 * 计算题干中的填空占位符数量（用于多空数目一致性校验）
 */
export function countBlankPlaceholders(stem: string): number {
  const withoutMedia = String(stem ?? "").replace(/!?\[[^\]]*\]\([^)]*\)/g, "");
  const matches = withoutMedia.match(/_{2,}|\\underline\s*\{[^}]*\}|\\rule\s*\{[^}]*\}(?:\s*\{[^}]*\})?|（\s*）|\(\s*\)|【\s*】|\[\s*\]|［\s*］|\{\{c\d+::/gi);
  return matches ? matches.length : 0;
}

/**
 * 检测解析结论与标准答案之间是否存在明显的自相矛盾（如答案写 A，但解析末句结论写“故选 C”）
 */
export function detectAiSelfContradiction(q: Partial<Question>): string | null {
  const analysis = String(q.analysis ?? "").trim();
  const answer = String(q.answer ?? "").trim().toUpperCase();
  if (!analysis || !answer) return null;

  if (q.type === "single" && /^[A-J]$/.test(answer)) {
    const conclusionRe = /(?:故(?:此)?选|所以(?:应该?)?选|因此(?:答案)?选|综上(?:所述)?选|正确答案为|正确答案是|答案选|应选)\s*[：:【(（]?\s*([A-J])(?![A-Za-z])/gi;
    let lastMatch: string | null = null;
    let m: RegExpExecArray | null;
    while ((m = conclusionRe.exec(analysis)) !== null) {
      lastMatch = m[1].toUpperCase();
    }
    if (lastMatch && lastMatch !== answer) {
      return `答案标注为 ${answer}，但解析结论推导出选 ${lastMatch}（答案与解析自相矛盾）`;
    }
  } else if (q.type === "judge" && (answer === "对" || answer === "错")) {
    const judgeConclRe = /(?:答案(?:为|是)|判断(?:为|结果)|综上[^。\n]{0,12}说法|故(?:此)?说法)\s*[：:]?\s*(正确|错误|对|错|√|×)/gi;
    let lastVerdict: "对" | "错" | null = null;
    let m: RegExpExecArray | null;
    while ((m = judgeConclRe.exec(analysis)) !== null) {
      const tok = m[1];
      lastVerdict = tok === "正确" || tok === "对" || tok === "√" ? "对" : "错";
    }
    if (lastVerdict && lastVerdict !== answer) {
      return `答案标注为「${answer}」，但解析结论为「${lastVerdict}」（答案与解析自相矛盾）`;
    }
  }
  return null;
}

/**
 * 检测疑似 OCR 断行乱码特征
 */
export function isOcrGarbledSuspect(stem: string): boolean {
  const s = String(stem ?? "").trim();
  if (!s) return false;
  if (/[□■]{2,}/.test(s)) return true;
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const singleCharLines = lines.filter((l) => l.length === 1 && !/^[A-J\d]$/.test(l)).length;
  if (singleCharLines >= 4 && singleCharLines >= lines.length * 0.5) return true;
  const openParens = (s.match(/[（(]/g) ?? []).length;
  const closeParens = (s.match(/[)）]/g) ?? []).length;
  if (Math.abs(openParens - closeParens) >= 3) return true;
  return false;
}

/**
 * 统一质检硬门禁入口：输出 L1 / L2 / L3 分级诊断与准入结论
 */
export function evaluateQuestionQuality(
  q: Partial<Question>,
  ctx: QualityGateContext = {},
): QualityGateReport {
  const issues: QualityIssue[] = [];
  const push = (issue: QualityIssue) => {
    if (!issues.some((x) => x.code === issue.code)) issues.push(issue);
  };

  const type = q.type;
  const stem = String(q.stem ?? "").trim();
  const options = Array.isArray(q.options) ? q.options : [];
  const answer = String(q.answer ?? "").trim();
  const analysis = String(q.analysis ?? "").trim();
  const isDraft = q.status === "draft";
  const allowDraftMissing = Boolean(isDraft && ctx.allowDraftMissingAnswer !== false);
  const minStemChars = ctx.minStemChars ?? 4;

  // 0. 题型合法性
  if (!type || !["single", "multiple", "judge", "fill", "short", "material"].includes(type)) {
    push({
      level: "L1",
      severity: "block",
      code: "INVALID_TYPE",
      message: "未指定有效的题型",
    });
  }

  // 1. L1 EMPTY_STEM
  const hasMedia = hasMediaOrDiagram(stem) || Boolean(q.occlusion?.imageUrl) || Boolean(ctx.hasPendingMedia);
  const effectiveChars = countEffectiveStemChars(stem);
  const hasMathFormula = /\$[^$]+\$|\\\([^)]+\\\)|(?:\d+\s*[+\-*/×÷=<>^]\s*|\s*[+\-*/×÷=<>^]\s*\d+)/.test(stem);
  if (!stem || PLACEHOLDER_STEM_RE.test(stem)) {
    push({
      level: "L1",
      severity: "block",
      code: "EMPTY_STEM",
      message: PLACEHOLDER_STEM_RE.test(stem)
        ? "题干为未识别占位词，请补全真实题干"
        : "题干为空",
    });
  } else if (!hasMedia && !hasMathFormula && (effectiveChars === 0 || effectiveChars < minStemChars)) {
    push({
      level: "L1",
      severity: "block",
      code: "EMPTY_STEM",
      message: effectiveChars === 0
        ? "题干仅含空白占位符或标点，缺少有效上下文"
        : `题干有效内容过短（仅 ${effectiveChars} 字符），疑似切题残缺`,
    });
  }

  // 2. 选择题（single / multiple）校验
  if (type === "single" || type === "multiple") {
    const foldedOpts = options.map((o) => foldText(o ?? ""));
    if (options.length < 2 || foldedOpts.some((o) => !o)) {
      push({
        level: "L1",
        severity: "block",
        code: "EMPTY_OR_FEW_OPTIONS",
        message: options.length < 2
          ? `${type === "single" ? "单选" : "多选"}题至少需要 2 个选项`
          : "选择题存在空白选项",
      });
    }

    // 重复选项检测（忽略空白与全半角差异）
    const seen = new Set<string>();
    let hasDuplicate = false;
    for (const fo of foldedOpts) {
      if (!fo) continue;
      if (seen.has(fo)) {
        hasDuplicate = true;
        break;
      }
      seen.add(fo);
    }
    if (hasDuplicate) {
      push({
        level: "L1",
        severity: "block",
        code: "DUPLICATE_OPTIONS",
        message: "存在完全重复的选项内容",
      });
    }

    // 禁用选项检测
    if (options.some((o) => PROHIBITED_OPTION_RE.test(String(o ?? "").trim()))) {
      push({
        level: "L1",
        severity: "block",
        code: "PROHIBITED_OPTION",
        message: "包含「以上都对/都不是/全部」类低质禁用选项",
      });
    }

    // 选项过多 -> L2
    if (options.length > 6) {
      push({
        level: "L2",
        severity: "warn",
        code: "TOO_MANY_OPTIONS",
        message: `选择题选项异常偏多（共 ${options.length} 项，疑似列表误切）`,
        autoFixable: true,
      });
    }

    // 答案校验
    if (!answer) {
      if (allowDraftMissing) {
        push({
          level: "L2",
          severity: "warn",
          code: "DRAFT_MISSING_ANSWER",
          message: "草稿题尚缺参考答案，入库后需补全方可发布",
        });
      } else {
        push({
          level: "L1",
          severity: "block",
          code: "ANSWER_OUT_OF_BOUNDS",
          message: "选择题未设置参考答案",
        });
      }
    } else {
      const normalizedAns = normalizeAnswer(type, answer) || answer.toUpperCase();
      const letters = normalizedAns.match(/[A-J]/g) ?? [];
      if (type === "single") {
        if (letters.length !== 1 || !/^[A-J]$/.test(normalizedAns)) {
          push({
            level: "L1",
            severity: "block",
            code: "ANSWER_OUT_OF_BOUNDS",
            message: `单选题答案「${answer}」不合法（应为单个选项字母）`,
            autoFixable: /^[a-j]$/.test(answer),
          });
        } else {
          const idx = normalizedAns.charCodeAt(0) - 65;
          if (idx < 0 || idx >= options.length) {
            push({
              level: "L1",
              severity: "block",
              code: "ANSWER_OUT_OF_BOUNDS",
              message: `答案 ${normalizedAns} 超出当前选项范围（A-${OPTION_LETTERS[Math.max(0, options.length - 1)] ?? "A"}）`,
            });
          } else {
            // L2: 题干泄漏答案（与 importer/validator 共用同一套数学/比较题豁免）
            if (hasStemAnswerLeak(stem, options, idx)) {
              push({
                level: "L2",
                severity: "warn",
                code: "STEM_LEAKS_ANSWER",
                message: "题干文本中直接包含正确选项内容，疑似泄题",
              });
            }
          }
        }
      } else {
        // multiple
        const uniqueLetters = [...new Set(letters)];
        if (uniqueLetters.length < 2) {
          push({
            level: "L1",
            severity: "block",
            code: "MULTIPLE_NEEDS_2_PLUS",
            message: "多选题答案至少需要 2 个不同选项字母",
          });
        }
        const outOfBounds = uniqueLetters.filter((l) => l.charCodeAt(0) - 65 >= options.length);
        if (outOfBounds.length > 0) {
          push({
            level: "L1",
            severity: "block",
            code: "ANSWER_OUT_OF_BOUNDS",
            message: `多选题答案含越界选项 ${outOfBounds.join(",")}`,
          });
        }
      }
    }
  } else if (type === "judge") {
    if (!answer) {
      if (allowDraftMissing) {
        push({
          level: "L2",
          severity: "warn",
          code: "DRAFT_MISSING_ANSWER",
          message: "判断题尚缺参考答案（对/错）",
        });
      } else {
        push({
          level: "L1",
          severity: "block",
          code: "ANSWER_OUT_OF_BOUNDS",
          message: "判断题未设置答案（对/错）",
        });
      }
    } else if (answer !== "对" && answer !== "错") {
      const normalized = normalizeAnswer("judge", answer);
      push({
        level: "L1",
        severity: "block",
        code: "ANSWER_OUT_OF_BOUNDS",
        message: `判断题答案「${answer}」不合法，必须为「对」或「错」`,
        autoFixable: normalized === "对" || normalized === "错",
      });
    }
  } else if (type === "fill") {
    if (!answer) {
      if (allowDraftMissing) {
        push({
          level: "L2",
          severity: "warn",
          code: "DRAFT_MISSING_ANSWER",
          message: "填空题尚缺参考答案",
        });
      } else {
        push({
          level: "L1",
          severity: "block",
          code: "ANSWER_OUT_OF_BOUNDS",
          message: "填空题答案不可为空",
        });
      }
    }
    if (stem && !hasBlankPlaceholder(stem)) {
      push({
        level: "L2",
        severity: "warn",
        code: "FILL_WITHOUT_BLANK",
        message: "填空题干缺少挖空占位符（如 ____ 或 （ ））",
        autoFixable: true,
      });
    } else if (stem && answer.includes(";;")) {
      const blankCount = countBlankPlaceholders(stem);
      const ansParts = answer.split(";;").map((s) => s.trim()).filter(Boolean);
      if (blankCount > 0 && blankCount !== ansParts.length) {
        push({
          level: "L2",
          severity: "warn",
          code: "FILL_BLANK_MISMATCH",
          message: `填空题空位数（${blankCount} 处）与多空答案数（${ansParts.length} 项）不一致`,
        });
      }
    }
  } else if (type === "short") {
    if (!answer) {
      if (allowDraftMissing) {
        push({
          level: "L2",
          severity: "warn",
          code: "DRAFT_MISSING_ANSWER",
          message: "简答题尚缺参考答案",
        });
      } else {
        push({
          level: "L1",
          severity: "block",
          code: "ANSWER_OUT_OF_BOUNDS",
          message: "简答题参考答案不可为空",
        });
      }
    }
  }

  // 3. 盲题拦截：题干含“如图/见下图/如上表”却无图无表
  if (hasBlindMediaReference(stem, analysis, ctx.materialContextText, ctx.hasPendingMedia, Boolean(q.occlusion?.imageUrl))) {
    push({
      level: "L1",
      severity: "block",
      code: "BLIND_MEDIA_REF",
      message: "题干引用了「如图/见下图/见上表」但缺少配图或表格，请补传配图或补充完整条件",
    });
  }

  // 4. AI 答案与解析自相矛盾检测
  const contradiction = detectAiSelfContradiction(q);
  if (contradiction) {
    push({
      level: "L1",
      severity: "block",
      code: "AI_SELF_CONTRADICTION",
      message: contradiction,
    });
  }

  // 5. 孤儿材料检测（仅当上下文提供了 knownGroupIds 时）
  if (q.group && ctx.knownGroupIds && !ctx.knownGroupIds.has(q.group)) {
    push({
      level: "L1",
      severity: "block",
      code: "ORPHAN_MATERIAL",
      message: `关联的材料组【${q.group}】不存在`,
    });
  }

  // 6. L2 弱规则抽题与 OCR 乱码疑似
  if (
    ctx.isWeakExtraction ||
    analysis.includes("列表概念摘录") ||
    analysis.includes("重点概念辨析") ||
    analysis.includes("粗体概念摘录")
  ) {
    push({
      level: "L2",
      severity: "warn",
      code: "WEAK_NOTE_EXTRACTION",
      message: "源自普通笔记定义句弱规则提取，建议人工核对是否为有效考题",
    });
  }

  if (isOcrGarbledSuspect(stem)) {
    push({
      level: "L2",
      severity: "warn",
      code: "OCR_GARBLED_SUSPECT",
      message: "题干存在疑似 OCR 断行或乱码字符，建议核对原文",
      autoFixable: true,
    });
  }

  // 7. L3 轻提示
  if (stem.length > 800) {
    push({
      level: "L3",
      severity: "info",
      code: "STEM_TOO_LONG",
      message: "题干超过 800 字，建议确认是否混入无关正文",
    });
  }
  if (type !== "material" && !analysis) {
    push({
      level: "L3",
      severity: "info",
      code: "MISSING_ANALYSIS",
      message: "尚未填写解析",
    });
  }
  if (!String(q.kp ?? "").trim()) {
    push({
      level: "L3",
      severity: "info",
      code: "MISSING_KP",
      message: "尚未标注知识点标签",
    });
  }
  const normStem = normalizeLatexFormula(stem);
  if (normStem !== stem) {
    push({
      level: "L3",
      severity: "info",
      code: "LATEX_NORMALIZABLE",
      message: "数学公式语法可一键规范化",
      autoFixable: true,
    });
  }

  const blocks = issues.filter((i) => i.level === "L1");
  const warnings = issues.filter((i) => i.level === "L2");
  const infos = issues.filter((i) => i.level === "L3");

  let score = 100;
  score -= blocks.length * 40;
  score -= warnings.length * 15;
  score -= infos.length * 3;
  score = Math.max(0, Math.min(100, score));

  const level: QualityGateReport["level"] = blocks.length > 0
    ? "block"
    : warnings.length > 0
      ? "warn"
      : infos.length > 0
        ? "info"
        : "pass";

  return {
    level,
    canCommit: blocks.length === 0,
    canPublish: blocks.length === 0 && !isDraft,
    score,
    issues,
    blocks,
    warnings,
    infos,
  };
}

/**
 * 结合 QuestionQualityGate 的自动自愈修复（规范化答案、清理断行/公式、无空位问答型填空转简答）
 */
export function repairQuestionWithGate(
  q: Question,
  ctx: QualityGateContext = {},
): { question: Question; fixed: string[]; report: QualityGateReport } {
  const { question: baseFixed, fixedIssues } = autoFixQuestion(q);
  const fixed = [...fixedIssues];
  const next: Question = { ...baseFixed };

  const normStem = normalizeLatexFormula(next.stem);
  if (normStem !== next.stem) {
    next.stem = normStem;
    fixed.push("LaTeX 公式语法规范化");
  }
  if (next.analysis) {
    const normAna = normalizeLatexFormula(next.analysis);
    if (normAna !== next.analysis) {
      next.analysis = normAna;
      fixed.push("解析公式语法规范化");
    }
  }
  if (isOcrGarbledSuspect(next.stem)) {
    const collapsed = next.stem
      .replace(/([^\n])\n([^\n])/g, (_m, a: string, b: string) => {
        if (/^[A-J][.、:：]/.test(b)) return `${a}\n${b}`;
        return `${a}${b}`;
      })
      .replace(/[□■]+/g, "")
      .trim();
    if (collapsed && collapsed !== next.stem) {
      next.stem = collapsed;
      next.hash = questionHash(next.stem, next.options);
      fixed.push("折叠 OCR 异常单字断行与乱码符号");
    }
  }

  const report = evaluateQuestionQuality(next, ctx);
  next.confidence = Math.round(report.score) / 100;
  next.lintIssues = [...report.blocks, ...report.warnings].map((i) => i.message);
  return { question: next, fixed, report };
}
