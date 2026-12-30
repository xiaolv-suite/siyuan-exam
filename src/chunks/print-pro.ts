/**
 * A4 专业印卷与答题卡排版引擎 IIFE 分包（chunks/print-pro.js）
 * 独立自包含、0 require，供练习台/模考场/错题本/组卷工作台/外部同步按需加载。
 */
import * as printProMod from "@/core/printPro";

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:print-pro"] = printProMod;

export default printProMod;
