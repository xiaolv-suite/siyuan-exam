import type { Question } from "../core/types";

export type DuplicateStrategy = "skip" | "coexist" | "update";
export type TextParserKind = "markdownExam" | "examSegmenter" | "gift" | "aiken" | "tsv";

export interface ImportOptions {
  kp?: string; // 整批兜底考点
  difficulty?: number;
  source?: string;
  sourceKind?: "real" | "mock";
  dedupe?: boolean; // 默认 true：批内 + 与已存在 hash 集合去重
  /** 38-03：重复合并策略（默认 skip；coexist 由调用方以空 existingHashes 表达） */
  duplicateStrategy?: DuplicateStrategy;
  /** Wave 1B: 显式指定或自动分流解析器 */
  parser?: "auto" | TextParserKind;
  existingHashes?: Set<string>;
  /** 内部：材料组自动分组的进行中组 ID（parseExcelRows 维护） */
  _pendingGroup?: string;
  /** 内部：显式材料组题号前缀（如 "M1" / "4"） */
  _pendingGroupPrefix?: string;
  /** Excel 单元格内嵌图片映射（`${row0based}:${col0based}` -> 预览/资产 URL 列表） */
  cellImages?: Map<string, string[]>;
  /** 相对图片文件名解析器（用于 ZIP 图文包 / 题干配图列） */
  resolveImageRef?: (ref: string) => string | undefined;
}

export interface ImportError {
  row: number; // 1-based 数据行
  reason: string;
  raw: string;
}

export interface ImportReport {
  ok: Question[];
  errors: ImportError[];
  duplicates: number;
  batch: string;
  /** Wave 1B: 本次文本导入命中的解析器 */
  detectedParser?: TextParserKind;
  /** 已有题摘要回灌（TODO 2.3）：与题库/本批重复的行样本（上限 20；text 路径暂不收集） */
  dupeSamples?: { row: number; stem: string }[];
  /** 38-03 更新式重导：重复指纹但内容可更新答案/解析的行（duplicateStrategy="update" 时产出） */
  updates?: { row: number; q: Question }[];
  /** 外部 .lvcards 导入回执：同 qid 冲突统计（重命名/去重），供预览与回执展示 */
  lvcardsConflict?: { conflicts: number; renamed: number; deduped: number };
  /** 统一近似重复检查命中（Manual/Import/AI 同口径 ≥0.78）；策略共存时保留并警告，跳过/覆盖时已按策略处置 */
  nearDuplicates?: Array<{ questionId: string; existingId: string; existingStem: string; similarity: number }>;
}

/** 38-04 / U08 导入断点检查点：记录中途取消、写入故障或未完成入库的批次状态 */
export interface ImportCheckpoint {
  v: 1;
  batch: string;
  bankId: string;
  createdAt: number;
  confirmedIds: string[];
  pendingQuestions: Question[];
  docs: string[];
}

/** 纯函数：根据当前批次全量题目与已读回确认的 ID 清单构造断点，无剩余题返回 null */
export function buildImportCheckpoint(params: {
  batch: string;
  bankId: string;
  allQuestions: Question[];
  confirmedIds: string[];
  docs?: string[];
  now?: number;
}): ImportCheckpoint | null {
  const confirmedSet = new Set(params.confirmedIds);
  const pending = params.allQuestions.filter((q) => !confirmedSet.has(q.id));
  if (!pending.length) return null;
  return {
    v: 1,
    batch: params.batch,
    bankId: params.bankId,
    createdAt: params.now ?? Date.now(),
    confirmedIds: params.confirmedIds,
    pendingQuestions: pending,
    docs: params.docs ?? [],
  };
}

/** Excel 列契约映射（v2 兼容 v1：支持 A-J 选项、单列选项、同义答案、解题思路、配图与标签） */
export interface ExcelColumnMap {
  qNum?: number;
  type: number;
  stem: number;
  answer: number;
  options: number[]; // 2-10 个列下标（A-J）
  singleOptionsCol?: number; // 单列「选项」（换行或 | 分隔）
  alt?: number; // 同义答案 / 可接受别名
  analysis?: number;
  expansion?: number; // 解题思路 / 拓展
  stemImages?: number; // 题干配图文件名列
  analysisImages?: number; // 解析配图文件名列
  difficulty?: number;
  kp?: number;
  score?: number;
  source?: number;
  tags?: number; // 标签
}
