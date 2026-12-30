/**
 * 示例题库题目数据 IIFE 分包（chunks/samples.js，12.41 预算瘦身）
 * 六个示例题库的题目种子体积大、仅在「创建示例题库」时使用，随懒加载分包移出主包；
 * 主包 BankDomainService 经 loadChunk("samples") 取同一份 sampleBankQuestions，行为不变。
 */
import type { Question } from "@/core/types";
import { sampleQuestions } from "@/core/sampleBank";
import { cantoneseSampleQuestions } from "@/core/cantoneseSample";
import { englishSampleQuestions } from "@/core/englishSample";
import { qualificationSampleQuestions } from "@/core/qualificationSample";
import { k12SampleQuestions } from "@/core/k12Sample";
import { higherSampleQuestions } from "@/core/higherSample";

export type SampleBankKind = "general" | "cantonese" | "english" | "qualification" | "k12" | "higher";

export function sampleBankQuestions(kind: SampleBankKind): Question[] {
  switch (kind) {
    case "cantonese": return cantoneseSampleQuestions();
    case "english": return englishSampleQuestions();
    case "qualification": return qualificationSampleQuestions();
    case "k12": return k12SampleQuestions();
    case "higher": return higherSampleQuestions();
    default: return sampleQuestions();
  }
}

const samplesModule = { sampleBankQuestions };

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:samples"] = samplesModule;

export default samplesModule;
