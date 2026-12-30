// T-W1-08：共享 kit chunk（对齐闪卡 chunks/libs.js）——把 UI/分析分包重复内联的 lv-ai-router 抽成一份。
// W5-B2 路径 C：按实际消费者缩窄注册表暴露面（describeAiRoute / getSharedAiRouter /
// installLvAiRouterRuntime / loadAiRouterConfig + 协议标识），避免整模块命名空间常驻。
import {
  LV_AI_ROUTER_PROTOCOL_ID,
  describeAiRoute,
  getSharedAiRouter,
  installLvAiRouterRuntime,
  loadAiRouterConfig,
} from "@/libs/lv-ai-router";

type LibsRegistry = Record<string, unknown>;
const w = (typeof window !== "undefined" ? window : globalThis) as unknown as {
  __lvLibs?: LibsRegistry;
  __lvChunks?: Record<string, unknown>;
};
const g = globalThis as unknown as { __lvLibs?: LibsRegistry };

const lvAiRouter = {
  LV_AI_ROUTER_PROTOCOL_ID,
  describeAiRoute,
  getSharedAiRouter,
  installLvAiRouterRuntime,
  loadAiRouterConfig,
};
const registry: LibsRegistry = { lvAiRouter };
// 按键合并，禁止整表覆盖（与 __lvChunks 同约定）。
const merged: LibsRegistry = { ...(w.__lvLibs ?? g.__lvLibs ?? {}), ...registry };
w.__lvLibs = merged;
g.__lvLibs = merged;
w.__lvChunks ??= {};
w.__lvChunks["siyuan-exam:libs"] = { shared: Object.keys(registry) };
