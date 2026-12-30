/**
 * 低频分析/导入/导出工具 IIFE 分包（chunks/analysis.js）
 * 这些重型纯函数此前仅由主包内 `await import(...)` 按需调用，但因主包 codeSplitting:false
 * 被内联进 index.js；现统一迁至本独立 0-require 分包，由主包 loadExamTools() 懒加载。
 * 覆盖：备考体检/自适应密卷/考点图谱通关/思源文档导入/题目质量审计/AB 卷/里程碑/
 * 多格式导出/蓝图预设/试卷体检/摘录制卡/薄弱点抽题/诊断卡面数学图。
 */
import * as readinessRadar from "@/core/readinessRadar";
import * as adaptiveMockAssembler from "@/core/adaptiveMockAssembler";
import * as knowledgeGraphPath from "@/core/knowledgeGraphPath";
import * as siyuanDocImporter from "@/core/siyuanDocImporter";
import * as itemAnalysis from "@/core/itemAnalysis";
import * as paperSnapshot from "@/core/paperSnapshot";
import * as milestones from "@/core/milestones";
import * as formatExporter from "@/core/formatExporter";
import * as examPresets from "@/core/examPresets";
import * as paperAudit from "@/core/paperAudit";
import * as excerptCard from "@/core/excerptCard";
import * as weakSpot from "@/core/weakSpot";
import * as report from "@/core/report";
import * as mathDiagram from "@/core/mathDiagram";

const analysisModule = {
  ...readinessRadar,
  ...adaptiveMockAssembler,
  ...knowledgeGraphPath,
  ...siyuanDocImporter,
  ...itemAnalysis,
  ...paperSnapshot,
  ...milestones,
  ...formatExporter,
  ...examPresets,
  ...paperAudit,
  ...excerptCard,
  ...weakSpot,
  ...report,
  ...mathDiagram,
};

export type ExamToolsModule = typeof analysisModule;

const w = (typeof window !== "undefined" ? window : globalThis) as unknown as {
  __lvChunks?: Record<string, unknown>;
};
(w.__lvChunks ??= {})["siyuan-exam:analysis"] = analysisModule;

export default analysisModule;
