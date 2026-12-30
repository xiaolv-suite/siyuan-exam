// T-W1-08：共享 kit chunk（对齐闪卡 chunks/libs.js）——把 UI/分析分包重复内联的 lv-ai-router 抽成一份。
import * as lvAiRouter from "@/libs/lv-ai-router";

type LibsRegistry = Record<string, unknown>;
const w = (typeof window !== "undefined" ? window : globalThis) as unknown as {
  __lvLibs?: LibsRegistry;
  __lvChunks?: Record<string, unknown>;
};
const g = globalThis as unknown as { __lvLibs?: LibsRegistry };

const registry: LibsRegistry = { lvAiRouter };
// 按键合并，禁止整表覆盖（与 __lvChunks 同约定）。
const merged: LibsRegistry = { ...(w.__lvLibs ?? g.__lvLibs ?? {}), ...registry };
w.__lvLibs = merged;
g.__lvLibs = merged;
w.__lvChunks ??= {};
w.__lvChunks["siyuan-exam:libs"] = { shared: Object.keys(registry) };
