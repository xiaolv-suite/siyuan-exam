import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
/**
 * 小驴考试与小驴闪卡双向通用协议桥接器 (LvCards Bridge)
 * 严格对齐 siyuan-lv-cards 官方规范格式 format: "lvcards.v1"
 * 
 * 核心目标：
 * 1. 结构零损互通：考试题库（Question）与记忆闪卡（LvPackageCard）无缝双向互转；
 * 2. 纯逻辑零依赖：不引用 DOM、思源内核或浏览器 API，在 Node、端侧或网页中通用于双方插件；
 * 3. 架构合规：100% 静态类型安全，零任意隐式类型强转，零硬编码。
 */

import type { Question, QuestionType } from "./types";
import type { MarketplaceItem } from "./marketplace";
import { makeQuestion } from "./blockTemplate";
import { normalizeJudge } from "./answer";
import { parseSingleClozeSentence } from "./cloze";
import { evaluateQuestionQuality } from "./questionQualityGate";
import { PLUGIN_VERSION } from "../libs/const";

export type LvCardKind = "qa" | "cloze" | "code" | "list";

export interface LvPackageCard {
  /** 卡片唯一标识（导入时供幂等与引用对齐） */
  id: string;
  /** 卡片正文（Markdown 格式，含 ==挖空== 或 问答排版） */
  markdown: string;
  /** 卡片题型 */
  kind: LvCardKind;
  /** 提炼的问题题干（可选） */
  question?: string;
  /** 提炼的参考答案（可选） */
  answer?: string;
  /** 助记便签 / 记忆线索（随卡流转） */
  memo?: string;
  /** 标签列表 */
  tags?: string[];
  /** 推荐的初始调度参数（供导入方参考） */
  fsrsParams?: {
    difficulty?: number;
    stability?: number;
  };
  /** 附加块属性（跨插件双向溯源，如 custom-exam-qid / custom-exam-card-qid） */
  extraAttrs?: Record<string, string>;
}

export interface LvCardsPackage {
  /** 规范版本声明 */
  format: "lvcards.v1";
  /** 规范版本号 */
  version: number;
  /** 打包时间戳（毫秒） */
  createdAt: number;
  /** 生成工具声明 */
  generator: string;
  /** 卡组定义 */
  deck: {
    id: string;
    name: string;
    description?: string;
  };
  /** 卡片清单 */
  cards: LvPackageCard[];
  /** 统计元信息 */
  metadata?: {
    cardCount: number;
    tags?: string[];
  };
}

export const LVCARDS_FORMAT_VERSION = "lvcards.v1" as const;
// 版本随仓内单一常量走，避免再次出现 v0.15.0 之类过期字面量（审查 E4）。
export const BRIDGE_GENERATOR_TAG = `siyuan-exam/v${PLUGIN_VERSION}`;

/**
 * 格式化题目的选项列表为纯文本
 */
function formatOptionsText(options: readonly string[]): string {
  if (!options || options.length === 0) return "";
  return options
    .map((opt, idx) => {
      const letter = String.fromCharCode(65 + idx);
      return `${letter}. ${opt}`;
    })
    .join("\n");
}

/**
 * 推断卡片类型 (kind)
 */
function inferCardKind(stem: string, type: QuestionType): LvCardKind {
  if (stem.includes("```")) return "code";
  if (stem.includes("==") || (type === "fill" && stem.includes("____"))) return "cloze";
  return "qa";
}

/**
 * 将单个小驴考试试题 (Question) 转换为小驴闪卡卡片 (LvPackageCard)
 */
export function questionToLvPackageCard(q: Question): LvPackageCard {
  const kind = inferCardKind(q.stem, q.type);
  const optionsBlock = formatOptionsText(q.options);
  
  // 提炼题干
  const questionPart = optionsBlock ? `${q.stem}\n\n${optionsBlock}` : q.stem;

  // 提炼答案呈现
  let answerPart: string;
  if (q.type === "judge") {
    const isTrue = normalizeJudge(q.answer) === "对" || q.answer === "1";
    answerPart = `**判断结果**：${isTrue ? "正确 ✓" : "错误 ✕"}`;
  } else if (q.type === "single" || q.type === "multiple") {
    answerPart = `**正确答案**：${q.answer}`;
  } else {
    answerPart = `**参考答案**：${q.answer}`;
  }

  if (q.analysis && q.analysis.trim()) {
    answerPart += `\n\n**解析**：\n${q.analysis.trim()}`;
  }

  // 构建便签/思路拓展
  const memo = q.expansion?.trim() || q.analysis?.trim() || undefined;

  // 折叠题面与答案内部多余空行（保护代码围栏），确保整个卡片在思源中恒为单块超级块 {{{row ... }}}，
  // 从而 100% 通过小驴闪卡 validateCardEntry 与 pairLvCardsBlocks 单块指纹对齐门禁
  const collapseBlankLines = (text: string): string => {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    const out: string[] = [];
    let inFence = false;
    for (const line of lines) {
      if (line.trim().startsWith("```") || line.trim().startsWith("$$")) {
        inFence = !inFence;
        out.push(line);
        continue;
      }
      if (!inFence && line.trim() === "") continue;
      out.push(line);
    }
    return out.join("\n").trim();
  };

  const singleBlockQuestion = collapseBlankLines(questionPart);
  let singleBlockAnswer = collapseBlankLines(answerPart);
  if (q.expansion && q.expansion.trim()) {
    const expLines = collapseBlankLines(q.expansion.trim())
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    singleBlockAnswer += `\n> 💡 **思路拓展与秒杀技巧**：\n${expLines}`;
  }

  const markdown = `{{{row\n${singleBlockQuestion}\n\n${singleBlockAnswer}\n}}}`;

  // 汇聚标签
  const tagSet = new Set<string>();
  if (Array.isArray(q.tags)) {
    for (const t of q.tags) if (t) tagSet.add(t.trim());
  }
  if (q.kp) {
    const parts = q.kp.split(/[/|#]/).map((s) => s.trim()).filter(Boolean);
    for (const p of parts) tagSet.add(p);
  }
  if (Array.isArray(q.secondaryKps)) {
    for (const skp of q.secondaryKps) if (skp) tagSet.add(skp.trim());
  }

  // 映射难度系数 (1-5 -> 2-10)
  const difficulty = typeof q.difficulty === "number" && q.difficulty >= 1
    ? Math.min(10, Math.max(1, Math.round(q.difficulty * 2)))
    : undefined;

  const extraAttrs: Record<string, string> = {
    "custom-exam-qid": q.id,
    "custom-exam-card-qid": q.id,
  };
  if (q.kp) extraAttrs["custom-exam-kp"] = q.kp;
  if (q.rootId) extraAttrs["custom-exam-root-id"] = q.rootId;

  return {
    id: q.id,
    markdown,
    kind,
    question: questionPart,
    answer: answerPart,
    memo,
    tags: Array.from(tagSet),
    fsrsParams: difficulty ? { difficulty } : undefined,
    extraAttrs,
  };
}

/**
 * 将试题集合打包为规范的 LvCardsPackage
 */
export function questionsToLvCardsPackage(
  deck: { id: string; name: string; description?: string },
  questions: readonly Question[],
  generator: string = BRIDGE_GENERATOR_TAG,
): LvCardsPackage {
  const cards = questions.map((q) => questionToLvPackageCard(q));
  const tagSet = new Set<string>();
  for (const card of cards) {
    if (card.tags) {
      for (const t of card.tags) tagSet.add(t);
    }
  }

  return {
    format: LVCARDS_FORMAT_VERSION,
    version: 1,
    createdAt: Date.now(),
    generator,
    deck: {
      id: deck.id.trim(),
      name: deck.name.trim(),
      description: deck.description?.trim(),
    },
    cards,
    metadata: {
      cardCount: cards.length,
      tags: Array.from(tagSet),
    },
  };
}

/**
 * 将集市资源项 (MarketplaceItem) 转化为标准的 LvCardsPackage
 */
export function marketplaceItemToLvCardsPackage(
  item: MarketplaceItem,
  generator: string = BRIDGE_GENERATOR_TAG,
): LvCardsPackage {
  const questions: Question[] = item.embeddedQuestions && item.embeddedQuestions.length > 0
    ? item.embeddedQuestions
    : (item.previewItems || []).map((prev, idx) => ({
        id: `${item.id}-prev-${idx + 1}`,
        type: prev.options && prev.options.length > 0 ? "single" : "short",
        stem: prev.stem,
        options: prev.options || [],
        answer: prev.answer || "见解析",
        analysis: prev.analysis,
        score: 2,
        origin: "imported",
        tags: item.tags,
        hash: `h-${item.id}-prev-${idx + 1}`,
      }));

  return questionsToLvCardsPackage(
    {
      id: item.id,
      name: item.title,
      description: `${item.subtitle ? item.subtitle + "。\n" : ""}${item.description}`,
    },
    questions,
    generator,
  );
}

/**
 * 序列化小驴闪卡分享包为 JSON 字符串
 */
export function serializeLvCardsPackage(pkg: LvCardsPackage): string {
  return JSON.stringify(pkg, null, 2);
}

/**
 * 解析并校验小驴闪卡分享包
 */
export function parseLvCardsPackage(rawJson: string): {
  valid: boolean;
  package?: LvCardsPackage;
  error?: string;
} {
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") {
      return { valid: false, error: "不是合法的 JSON 格式" };
    }
    if (obj.format !== "lvcards.v1") {
      return { valid: false, error: `不支持的分享包格式: ${String(obj.format)}，仅支持 lvcards.v1` };
    }
    const deck = obj.deck as Record<string, unknown> | undefined;
    if (!deck || typeof deck.name !== "string" || !deck.name.trim()) {
      return { valid: false, error: "分享包缺少卡组名称 (deck.name)" };
    }
    if (!Array.isArray(obj.cards)) {
      return { valid: false, error: "分享包缺少卡片清单 (cards)" };
    }

    const cards: LvPackageCard[] = [];
    for (let i = 0; i < obj.cards.length; i++) {
      const c = obj.cards[i] as Record<string, unknown>;
      if (!c || typeof c.markdown !== "string") {
        return { valid: false, error: `第 ${i + 1} 张卡片缺少正文 (markdown)` };
      }
      const safeKind: LvCardKind = c.kind === "cloze" || c.kind === "code" || c.kind === "list" ? c.kind : "qa";
      const rawExtra = c.extraAttrs;
      let extraAttrs: Record<string, string> | undefined;
      if (rawExtra && typeof rawExtra === "object" && !Array.isArray(rawExtra)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawExtra as Record<string, unknown>)) {
          if (typeof v === "string" && k.trim()) clean[k.trim()] = v;
        }
        if (Object.keys(clean).length > 0) extraAttrs = clean;
      }
      cards.push({
        id: typeof c.id === "string" ? c.id : `card-${i + 1}`,
        markdown: c.markdown,
        kind: safeKind,
        question: typeof c.question === "string" ? c.question : undefined,
        answer: typeof c.answer === "string" ? c.answer : undefined,
        memo: typeof c.memo === "string" ? c.memo : undefined,
        tags: Array.isArray(c.tags) ? c.tags.map(String) : undefined,
        fsrsParams: typeof c.fsrsParams === "object" && c.fsrsParams !== null
          ? {
              difficulty: typeof (c.fsrsParams as Record<string, unknown>).difficulty === "number"
                ? Number((c.fsrsParams as Record<string, unknown>).difficulty)
                : undefined,
              stability: typeof (c.fsrsParams as Record<string, unknown>).stability === "number"
                ? Number((c.fsrsParams as Record<string, unknown>).stability)
                : undefined,
            }
          : undefined,
        ...(extraAttrs ? { extraAttrs } : {}),
      });
    }

    return {
      valid: true,
      package: {
        format: "lvcards.v1",
        version: typeof obj.version === "number" ? obj.version : 1,
        createdAt: typeof obj.createdAt === "number" ? obj.createdAt : Date.now(),
        generator: typeof obj.generator === "string" ? obj.generator : "unknown",
        deck: {
          id: typeof deck.id === "string" ? deck.id : `deck-${Date.now()}`,
          name: deck.name.trim(),
          description: typeof deck.description === "string" ? deck.description : undefined,
        },
        cards,
        metadata: {
          cardCount: cards.length,
          tags: Array.isArray((obj.metadata as Record<string, unknown> | undefined)?.tags)
            ? ((obj.metadata as Record<string, unknown>).tags as unknown[]).map(String)
            : undefined,
        },
      },
    };
  } catch (e) {
    return { valid: false, error: sanitizeLvUserError(e) };
  }
}

/** 仅明确判断题真值/严格 token 才归一化为对/错；禁止子串匹配与 1/0 特判（避免误伤简答/填空）。 */
function normalizeStrictJudgeAnswer(raw: string): "对" | "错" | null {
  const clean = String(raw ?? "").trim().replace(/^\*+|\*+$/g, "").trim();
  if (!clean) return null;
  const stripped = clean.replace(/\s*(?:✓|✔|✕|✘|√|×)\s*$/u, "").trim();
  const candidates = [clean, stripped];
  const trueTokens = new Set(["对", "正确", "✓", "✔", "√", "t", "true", "y", "yes", "是"]);
  const falseTokens = new Set(["错", "错误", "✕", "✘", "×", "f", "false", "n", "no", "否"]);
  for (const c of candidates) {
    if (!c) continue;
    const lower = c.toLowerCase();
    if (trueTokens.has(c) || trueTokens.has(lower)) return "对";
    if (falseTokens.has(c) || falseTokens.has(lower)) return "错";
  }
  return null;
}

/** 从闪卡原生 QA Markdown 拆出题干/答案（::: / :: / Q: A: / 问：答：），排除代码中的分隔符。 */
function parseCardMarkdownQa(markdown: string): { question: string; answer: string } | null {
  const raw = String(markdown ?? "").trim();
  if (!raw) return null;
  const spans: string[] = [];
  const tokenOf = (m: string) => `\uE000${spans.push(m) - 1}\uE001`;
  const masked = raw
    .replace(/```[\s\S]*?```/g, tokenOf)
    .replace(/`[^`\n]+`/g, tokenOf);
  const restore = (s: string) => s.replace(/\uE000(\d+)\uE001/g, (_m, i) => spans[Number(i)] ?? _m);
  if (!masked.replace(/\uE000\d+\uE001/g, "").trim()) return null;

  const triple = masked.match(/^([\s\S]+?)\s*:::\s*([\s\S]+)$/);
  if (triple && triple[1].trim() && triple[2].trim()) {
    return { question: restore(triple[1].trim()), answer: restore(triple[2].trim()) };
  }
  const colonRegex = /(?<![a-zA-Z0-9_])::(?![a-zA-Z0-9_])|\s+::\s+/;
  if (colonRegex.test(masked)) {
    const parts = masked.split(colonRegex);
    if (parts.length >= 2 && parts[0].trim() && parts.slice(1).join(" :: ").trim()) {
      return {
        question: restore(parts[0].trim()),
        answer: restore(parts.slice(1).join(" :: ").trim()),
      };
    }
  }
  const enMatch = masked.match(/(?:^|\n)\s*(?:\*{2})?(?:Q|q|Question)(?:\*{2})?[:：\s]+([\s\S]+?)(?:\n|\s{2,})(?:\*{2})?(?:A|a|Answer)(?:\*{2})?[:：\s]+([\s\S]+)$/i);
  if (enMatch && enMatch[1].trim() && enMatch[2].trim()) {
    return { question: restore(enMatch[1].trim()), answer: restore(enMatch[2].trim()) };
  }
  const zhMatch = masked.match(/(?:^|\n)\s*(?:\*{2})?(?:问|问题)(?:\*{2})?[:：\s]+([\s\S]+?)(?:\n|\s{2,})(?:\*{2})?(?:答|答案)(?:\*{2})?[:：\s]+([\s\S]+)$/);
  if (zhMatch && zhMatch[1].trim() && zhMatch[2].trim()) {
    return { question: restore(zhMatch[1].trim()), answer: restore(zhMatch[2].trim()) };
  }
  return null;
}

/**
 * 将单个小驴闪卡卡片 (LvPackageCard) 还原为小驴考试试题 (Question)
 */
export function lvPackageCardToQuestion(card: LvPackageCard, defaultDeckName?: string): Question {
  let stem = card.question?.trim() || "";
  let answer = "";
  let analysis: string | undefined;
  let expansion: string | undefined;
  let clozeSpec: Question["answerSpec"] | undefined;
  const options: string[] = [];

  // 如果没有单独的 question 字段，尝试从 markdown 解析（兼容新单超级块 {{{row ... }}} 与旧版 ## 题目 格式）
  let rawMarkdownBody = card.markdown || "";
  const superBlockMatch = rawMarkdownBody.trim().match(/^\{\{\{(?:row|col)\b[^\n]*\n([\s\S]*?)\n\}\}\}(?:\s*\{:[^}\n]*\})?$/);
  if (superBlockMatch) {
    rawMarkdownBody = superBlockMatch[1].trim();
  }

  const qMatch = rawMarkdownBody.match(/## 题目\s*([\s\S]*?)(?:\n\s*---\s*\n|## 答案|$)/i);
  const plainMarkerRe = /\*\*(?:正确答案|参考答案|判断结果)\*\*\s*[:：]/;
  const plainMarkerIdx = (!superBlockMatch && !qMatch && rawMarkdownBody) ? rawMarkdownBody.search(plainMarkerRe) : -1;

  if (!stem && rawMarkdownBody) {
    if (qMatch) {
      stem = qMatch[1].trim();
    } else if (superBlockMatch) {
      const sepIdx = rawMarkdownBody.indexOf("\n\n");
      stem = sepIdx >= 0 ? rawMarkdownBody.slice(0, sepIdx).trim() : rawMarkdownBody.trim();
    } else if (plainMarkerIdx > 0) {
      stem = rawMarkdownBody.slice(0, plainMarkerIdx).replace(/\n+\s*[-*_]{3,}\s*$/, "").trim();
    } else {
      stem = rawMarkdownBody.trim();
    }
  }

  // 尝试从 markdown 提取答案与解析（支持 ## 答案、超级块、以及普通 **参考答案** 标记）
  if (rawMarkdownBody) {
    const ansMatch = rawMarkdownBody.match(/## 答案\s*([\s\S]*?)(?:\n\s*> 💡|$)/i);
    const superAnsSection = superBlockMatch && rawMarkdownBody.includes("\n\n")
      ? rawMarkdownBody.slice(rawMarkdownBody.indexOf("\n\n") + 2).replace(/\n>\s*💡[\s\S]*$/, "").trim()
      : "";
    const plainAnsSection = plainMarkerIdx >= 0 ? rawMarkdownBody.slice(plainMarkerIdx) : "";
    const ansSection = ansMatch ? ansMatch[1].trim() : (superAnsSection || plainAnsSection);
    if (ansSection) {
      // 保留多行答案：捕获到 **解析** 或思路拓展/结尾为止（不再用 [^\n\r]+ 截断首行）。
      const directAnsMatch = ansSection.match(/\*\*(?:正确答案|参考答案|判断结果)\*\*\s*[:：]\s*([\s\S]*?)(?=\n\s*\*\*解析\*\*\s*[:：]|\n>\s*💡|$)/);
      if (directAnsMatch) {
        answer = directAnsMatch[1].trim();
      }
      const anaMatch = ansSection.match(/\*\*解析\*\*\s*[:：]\s*([\s\S]*?)(?=\n>\s*💡|$)/);
      if (anaMatch) {
        analysis = anaMatch[1].trim();
      }
    }
    const expMatch = rawMarkdownBody.match(/> 💡\s*\*\*思路拓展与秒杀技巧\*\*\s*[:：]\s*([\s\S]*?)(?:\n\n|$)/);
    if (expMatch) {
      expansion = expMatch[1].replace(/^>\s*/gm, "").trim();
    }
  }

  if (!answer && card.answer) {
    const directAnsMatch = card.answer.match(/\*\*(?:正确答案|参考答案|判断结果)\*\*\s*[:：]\s*([\s\S]*?)(?=\n\s*\*\*解析\*\*\s*[:：]|\n>\s*💡|$)/);
    if (directAnsMatch) {
      answer = directAnsMatch[1].trim();
      const anaMatch = card.answer.match(/\*\*解析\*\*\s*[:：]\s*([\s\S]*?)(?=\n>\s*💡|$)/);
      if (anaMatch && !analysis) {
        analysis = anaMatch[1].trim();
      }
    } else {
      answer = card.answer.trim();
    }
  }

  // 闪卡原生 ==挖空== Markdown（无显式 answer）：恢复 ____ 题干、答案与多空 answerSpec，跳过代码围栏/公式。
  if (!answer && rawMarkdownBody) {
    const cloze = parseSingleClozeSentence(rawMarkdownBody, { modes: ["highlight"] });
    if (cloze && cloze.answers.length > 0) {
      stem = cloze.stem;
      answer = cloze.combinedAnswer;
      clozeSpec = cloze.spec;
    }
  }

  // 闪卡普通分隔 QA Markdown（:: / Q: A: / 问：答：）：仅当无显式答案且无 == 挖空时解析。
  if (!answer && !clozeSpec && rawMarkdownBody && !/(?<!=)==(?!=)/.test(rawMarkdownBody)) {
    const parsedQa = parseCardMarkdownQa(rawMarkdownBody);
    if (parsedQa) {
      if (!card.question?.trim()) stem = parsedQa.question;
      answer = parsedQa.answer;
    }
  }

  // 如果仍未解析到 expansion，但 card.memo 存在且不同于 analysis，则 memo 作为 expansion 或 analysis
  if (card.memo) {
    const memoTrimmed = card.memo.trim();
    if (!analysis) {
      analysis = memoTrimmed;
    } else if (!expansion && memoTrimmed !== analysis) {
      expansion = memoTrimmed;
    }
  }

  // 答案清洗：仅明确判断题真值/严格 token 归一化为对/错，禁止子串匹配与 1/0 特判。
  const strictJudge = normalizeStrictJudgeAnswer(answer);
  if (strictJudge) {
    answer = strictJudge;
  }

  // 从 stem 中分离选项（A. / B. / C. / D.）
  const optRegex = /(?:^|\n)\s*([A-J])[.、:：]\s*([^\n]+)/g;
  let optMatch: RegExpExecArray | null;
  const parsedOptions: Array<{ letter: string; text: string; fullMatch: string; index: number }> = [];
  while ((optMatch = optRegex.exec(stem)) !== null) {
    parsedOptions.push({
      letter: optMatch[1].toUpperCase(),
      text: optMatch[2].trim(),
      fullMatch: optMatch[0],
      index: optMatch.index,
    });
  }

  if (parsedOptions.length >= 2 && parsedOptions[0].letter === "A" && parsedOptions[1].letter === "B") {
    // 成功匹配到连续选项
    const firstOptIdx = parsedOptions[0].index;
    for (const po of parsedOptions) {
      options.push(po.text);
    }
    stem = stem.slice(0, firstOptIdx).trim();
  }

  // 判定题型
  let type: QuestionType = "short";
  if (clozeSpec) {
    type = "fill";
  } else if (answer === "对" || answer === "错") {
    type = "judge";
  } else if (options.length >= 2) {
    type = answer.length > 1 ? "multiple" : "single";
  } else if (/_{2,}|（\s*）|\(\s*\)|【\s*】|\[\s*\]|==.*?==/.test(stem)) {
    type = "fill";
  }

  // 彻底铲除静默伪造假题逻辑：缺失题干或答案时保持空值并打 draft，交由 QuestionQualityGate L1 拦截待补全
  const cleanStem = stem.trim();
  const cleanAnswer = answer.trim();
  const attrKp = card.extraAttrs?.["custom-exam-kp"]?.trim();
  const attrQid = card.extraAttrs?.["custom-exam-qid"]?.trim() || card.extraAttrs?.["custom-exam-card-qid"]?.trim();
  const attrRootId = card.extraAttrs?.["custom-exam-root-id"]?.trim();
  const normalizedDeckName = defaultDeckName === "小驴考试错题回炉" ? "小驴考试错题回炉" : defaultDeckName;
  const q = makeQuestion({
    type,
    stem: cleanStem,
    options,
    answer: cleanAnswer,
    analysis,
    expansion,
    kp: attrKp || card.tags?.[0] || normalizedDeckName || "导入卡片",
    difficulty: card.fsrsParams?.difficulty ? Math.min(5, Math.max(1, Math.round(card.fsrsParams.difficulty / 2))) : 3,
    ...(clozeSpec ? { answerSpec: clozeSpec } : {}),
    ...(!cleanStem || !cleanAnswer ? { status: "draft" as const } : {}),
  });

  if (attrQid) q.id = attrQid;
  else if (card.id) q.id = card.id;
  if (attrRootId) q.rootId = attrRootId;
  if (Array.isArray(card.tags)) q.tags = card.tags;
  q.origin = "imported";
  q.sourceKind = "real";

  const gate = evaluateQuestionQuality(q, { allowDraftMissingAnswer: q.status === "draft" });
  q.confidence = Math.round(gate.score) / 100;
  q.lintIssues = [...gate.blocks, ...gate.warnings].map((i) => i.message);

  return q;
}

/**
 * 将整包小驴闪卡转换为小驴考试试题列表
 */
export function lvCardsPackageToQuestions(pkg: LvCardsPackage): Question[] {
  if (!pkg || !Array.isArray(pkg.cards)) return [];
  return pkg.cards.map((card) => lvPackageCardToQuestion(card, pkg.deck?.name));
}

function lvQuestionContentKey(q: Question): string {
  return [
    q.type,
    String(q.stem ?? "").replace(/\r\n/g, "\n").trim(),
    (q.options ?? []).map((o) => String(o ?? "").trim()).join("\u0001"),
    String(q.answer ?? "").trim(),
    String(q.analysis ?? "").trim(),
  ].join("\u0002");
}

export interface LvCardsImportConflictStats {
  /** 命中同 qid 的总条数（含去重与重命名） */
  conflicts: number;
  /** 内容不同 → 已重命名并保留 sourceId 的条数 */
  renamed: number;
  /** 内容相同 → 已去重的条数 */
  deduped: number;
}

/**
 * 外部 .lvcards 导入 qid 冲突治理：
 * - 与目标题库已有 qid 相同且内容一致 → 去重（计入 deduped，不静默丢弃）
 * - 与目标题库已有 qid 相同但内容不同（或批内同 id 不同题）→ 重命名为 `<id>-imp-<n>`，
 *   原 qid 记到 q.sourceId，入库时写回 custom-exam-source-id，避免串库/覆盖。
 */
export function resolveLvCardsImportConflicts(
  questions: Question[],
  existingQuestions: readonly Question[] = [],
  options?: { idFactory?: (baseId: string, seq: number) => string; reservedIds?: Iterable<string> },
): { questions: Question[]; stats: LvCardsImportConflictStats } {
  const existingById = new Map<string, Question>();
  for (const q of existingQuestions) {
    if (q?.id) existingById.set(q.id, q);
  }
  /** 其它题库已占用的 qid：即使内容相同也必须重命名，避免跨库串号 */
  const reservedIds = new Set<string>(options?.reservedIds ?? []);
  const usedIds = new Set<string>(existingById.keys());
  const batchById = new Map<string, Question>();
  const out: Question[] = [];
  let conflicts = 0;
  let renamed = 0;
  let deduped = 0;
  let seq = 0;
  for (const original of questions) {
    const q = { ...original };
    const id = String(q.id ?? "").trim();
    const clash = id ? (existingById.get(id) ?? batchById.get(id)) : undefined;
    if (id && !clash && !usedIds.has(id) && !reservedIds.has(id)) {
      usedIds.add(id);
      batchById.set(id, q);
      out.push(q);
      continue;
    }
    conflicts++;
    if (clash && lvQuestionContentKey(clash) === lvQuestionContentKey(q)) {
      deduped++;
      continue;
    }
    const baseId = id || "lv-import";
    let nextId: string;
    do {
      seq++;
      nextId = options?.idFactory ? options.idFactory(baseId, seq) : `${baseId}-imp-${seq}`;
    } while (!nextId || usedIds.has(nextId) || existingById.has(nextId) || batchById.has(nextId) || reservedIds.has(nextId));
    q.id = nextId;
    if (id) q.sourceId = id;
    usedIds.add(nextId);
    batchById.set(nextId, q);
    out.push(q);
    renamed++;
  }
  return { questions: out, stats: { conflicts, renamed, deduped } };
}

/**
 * 从 JSON 文本解析小驴闪卡包并转换为试题列表
 */
export function parseLvCardsJsonToQuestions(
  rawJson: string,
  options?: { existingQuestions?: readonly Question[]; reservedIds?: Iterable<string> },
): {
  valid: boolean;
  questions: Question[];
  count: number;
  deckName?: string;
  error?: string;
  conflictStats?: LvCardsImportConflictStats;
} {
  const parsed = parseLvCardsPackage(rawJson);
  if (!parsed.valid || !parsed.package) {
    return { valid: false, questions: [], count: 0, error: parsed.error };
  }
  let questions = lvCardsPackageToQuestions(parsed.package);
  let conflictStats: LvCardsImportConflictStats | undefined;
  if (options?.existingQuestions) {
    const resolved = resolveLvCardsImportConflicts(questions, options.existingQuestions, {
      reservedIds: options.reservedIds,
    });
    questions = resolved.questions;
    conflictStats = resolved.stats;
  }
  return {
    valid: true,
    questions,
    count: questions.length,
    deckName: parsed.package.deck.name,
    ...(conflictStats ? { conflictStats } : {}),
  };
}

