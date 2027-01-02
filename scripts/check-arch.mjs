// check-arch.mjs —— 架构一致性检查（TODO 26.3 P1）：设计承诺 ↔ 实际文件
// 规则集可随实现进度更新；失败=退出 1 并列出断言
import { existsSync, readFileSync } from "node:fs";

const checks = [];
const must = (name, ok) => {
  checks.push({ name, ok });
  console.log((ok ? "✓" : "✗") + " " + name);
};

// 1. docs/03 承载的模块树关键文件存在
for (const f of [
  "src/app.ts",
  "src/app-runtime.ts",
  "src/core/types.ts",
  "src/core/answer.ts",
  "src/core/attemptLog.ts",
  "src/core/replayer.ts",
  "src/core/session.ts",
  "src/core/memory.ts",
  "src/core/blockTemplate.ts",
  "src/core/planner.ts",
  "src/core/mock.ts",
  "src/core/disposer.ts",
  "src/kernel/client.ts",
  "src/bridge/hostBridge.ts",
  "src/storage/storageGateway.ts",
  "src/domain/bankService.ts",
  "src/domain/sessionFlowService.ts",
  "src/domain/wrongbookService.ts",
  "src/domain/mockService.ts",
  "src/libs/chunk-loader.ts",
  "src/chunks/sheetjs.ts",
  "src/importer/pipeline.ts",
  "src/importer/types.ts",
  "src/importer/validator.ts",
  "src/importer/tabular.ts",
  "src/ai/client.ts",
  "src/ai/gen.ts",
  // v0.6-dev 新增契约模块（2026-10-03 与 docs/03 实际模块清单同步）
  "src/core/saveGate.ts",
  "src/core/migrations.ts",
  "src/core/logger.ts",
  "src/core/bankHealth.ts",
  "src/core/bankCsv.ts",
  "src/core/batchEdit.ts",
  "src/core/actions.ts",
  "src/core/practiceTimer.ts",
  "src/ai/task.ts",
  "src/ui/shared/SaveStatus.svelte",
])
  must(`存在 ${f}`, existsSync(f));

// 2. 构建入口与 plugin.json 声明一致（只读 MCP：内核插件 kernel.js + src/kernel.ts）
const manifest = JSON.parse(readFileSync("plugin.json", "utf8"));
must(
  "plugin.json kernels 声明 windows/linux/darwin",
  Array.isArray(manifest.kernels) && manifest.kernels.length > 0 && ["windows", "linux", "darwin"].every((k) => manifest.kernels.includes(k)),
);
must("存在 src/kernel.ts 内核入口", existsSync("src/kernel.ts"));
must(
  "vite.config 支持 kernel target",
  readFileSync("vite.config.ts", "utf8").includes('VITE_BUILD_TARGET === "kernel"'),
);
must("publish.resources 不含 kernel.js / plugin.json", !(Array.isArray(manifest.publish?.resources) && manifest.publish.resources.some((r) => r === "kernel.js" || r === "plugin.json")));

// 3. i18n 路径与双语文件
for (const f of ["public/i18n/zh_CN.json", "public/i18n/en.json"]) must(`存在 ${f}`, existsSync(f));

// 4. UI 入口：三 Tab 组件真实存在（非占位判定=包含 lv- 组件类消费）
for (const f of [
  "src/ui/practice/PracticeTab.svelte",
  "src/ui/mock/MockTab.svelte",
  "src/ui/report/ReportTab.svelte",
]) {
  must(`存在 ${f}`, existsSync(f));
}
must("MockTab 已实现（含答题卡）", readFileSync("src/ui/mock/MockTab.svelte", "utf8").includes("lv-sheet"));

// 5. 无硬编码十六进制色值进 src（token 文件与原型除外）
const hexRe = /#[0-9a-fA-F]{6}\b/;
const offenders = [];
for (const f of [
  "src/index.ts",
  "src/app.ts",
  "src/ui/practice/PracticeTab.svelte",
  "src/ui/mock/MockTab.svelte",
  "src/ui/report/ReportTab.svelte",
]) {
  const src = readFileSync(f, "utf8");
  // 允许：白名单内语义色原型值（--green 等 fallback 已在 token 层）——组件层零容忍
  const lines = src.split("\n");
  lines.forEach((l, i) => {
    if (hexRe.test(l) && !l.includes("xlink") && !l.includes("http")) offenders.push(`${f}:${i + 1}`);
  });
}
must("组件层零硬编码色值", offenders.length === 0);
if (offenders.length) console.error("  违规行:\n" + offenders.map((o) => "  - " + o).join("\n"));

// 6. core/ 纯函数层禁 import "siyuan"（可搬内核/可单测的保障，ADR 0002）
let coreViolation = false;
const { readdirSync } = await import("node:fs");
const walkCore = (dir) => {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = dir + "/" + f.name;
    if (f.isDirectory()) walkCore(p);
    else if (f.name.endsWith(".ts") && /from\s+["']siyuan["']/.test(readFileSync(p, "utf8"))) {
      console.error("  ✗ core 层引入 siyuan: " + p);
      coreViolation = true;
    }
  }
};
walkCore("src/core");
must("core 层不依赖 siyuan 包", !coreViolation);

// 6b. core/ 纯函数层禁 `as any` 强转（类型安全守卫）
let anyCast = false;
for (const f of readdirSync("src/core", { withFileTypes: true })) {
  const p = "src/core/" + f.name;
  if (f.isDirectory() || !f.name.endsWith(".ts")) continue;
  const src = readFileSync(p, "utf8");
  const count = (src.match(/as any/g) || []).length;
  if (count > 0) {
    console.error("  ✗ core 层 as any: " + p + " (" + count + " 处)");
    anyCast = true;
  }
}
must("core 层无 as any 强转", !anyCast);

// 7. 跨插件事件前缀（预留通道契约，ADR/10 §3.3）：凡 emit 自定义事件必须 lv-exam: 前缀
const srcFiles = ["src/index.ts", "src/app.ts"];
const badEvents = [];
for (const f of srcFiles) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/eventBus\.(?:emit|on)\(\s*["']([^"']+)["']/g)) {
    const ev = m[1];
    if (ev !== "click-blockicon" && !ev.startsWith("lv-exam:") && !/^ws-|^open-|^click-|^locked-/.test(ev)) {
      badEvents.push(`${f}: ${ev}`);
    }
  }
}
must("自定义事件带 lv-exam: 前缀", badEvents.length === 0);
if (badEvents.length) console.error("  违规:\n" + badEvents.map((b) => "  - " + b).join("\n"));

// 8. 114-02 严格模考跨入口 AI 禁用：模考场不得出现题目级 AI 发送入口
//（全部题目级 AI 帮助走 AiTaskRunner → helpAllowed 的 session 模式闸门；模考 UI 任何 AI 入口都算违规）
const mockSrc = readFileSync("src/ui/mock/MockTab.svelte", "utf8");
const aiEntryPatterns = [
  /AiTaskRunner/, /aiChat\(/, /explainCurrent/, /requestHint/, /runMisdiagnosis/,
  /buildExplainMessages/, /buildHintMessages/, /buildMisdiagnosisMessages/, /\.chat\(/,
];
const aiHits = aiEntryPatterns.filter((re) => re.test(mockSrc));
must("114-02 模考场无题目级 AI 发送入口", aiHits.length === 0);
if (aiHits.length) console.error("  违规模式:\n" + aiHits.map((re) => "  - " + re).join("\n"));

// 9. 114-02 闸门共用：UI 层不得绕过 AiTaskRunner 直连通道发题目级 AI（.chat 只允许出现在 ai/ 服务层）
const uiFiles = ["src/ui/practice/PracticeTab.svelte", "src/ui/report/ReportTab.svelte", "src/ui/mock/MockTab.svelte"];
for (const f of uiFiles) {
  const direct = /\.chat\(/.test(readFileSync(f, "utf8"));
  must(`114-02 ${f.split("/").pop()} 无直连 .chat（AI 经闸门）`, !direct);
}

// 10. 版本一致性（发版前置）：package.json 与 plugin.json 必须同版本
//（v0.6.0 发布时曾漂移：package.json 停在 0.5.1，release.yml 的 tag==双文件校验会因此挂）
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const pluginJson = JSON.parse(readFileSync("plugin.json", "utf8"));
must(
  "版本一致性 package.json == plugin.json",
  pkg.version === pluginJson.version,
);
if (pkg.version !== pluginJson.version) {
  console.error(`  漂移: package.json=${pkg.version} vs plugin.json=${pluginJson.version}`);
}

// 11. madge 循环依赖防腐守卫（S0 防腐，依赖本地声明 madge）
let cycles = null;
let madgeExecOk = true;
try {
  const madge = (await import("madge")).default;
  const res = await madge("src/", { fileExtensions: ["ts", "js", "svelte"] });
  cycles = res.circular();
} catch (err) {
  console.error("  ✗ 执行 madge 依赖分析失败:", err.message);
  madgeExecOk = false;
}

must("madge 模块分析成功且输出有效数组", madgeExecOk && Array.isArray(cycles));
// S8 彻底解除既有 3 环循环依赖，达成 0 环标准
must("madge 循环依赖彻底清零（0 环无循环依赖）", Array.isArray(cycles) && cycles.length === 0);
if (Array.isArray(cycles) && cycles.length > 0) {
  console.error(`  ✗ 发现循环依赖！目标为 0 环，当前检测到 ${cycles.length} 环:\n` + JSON.stringify(cycles, null, 2));
}

// 12. 包体预算守卫（dist/index.js ≤ 3,500 KB，S7 降至 2.44 MB，S9 降至 1.85 MB）
if (existsSync("dist/index.js")) {
  const { statSync } = await import("node:fs");
  const size = statSync("dist/index.js").size;
  const budget = 3500 * 1024;
  must(`产物 dist/index.js 处于体积预算内 (${(size / 1024).toFixed(1)} KB ≤ 3,500 KB)`, size <= budget);
  if (size > budget) {
    console.error(`  ✗ dist/index.js 体积超标: ${(size / 1024).toFixed(1)} KB > 3,500 KB`);
  }
} else {
  must("产物 dist/index.js 尚未构建（通过前置门禁，构建后由 check:bundle 守卫）", true);
}

// 13. S7 独立 IIFE 分包产物与资源声明守卫
must("plugin.json 包含 publish.resources 分包资源声明", Array.isArray(pluginJson.publish?.resources) && pluginJson.publish.resources.includes("chunks/sheetjs.js"));
if (existsSync("dist")) {
  must("独立 IIFE 分包产物 dist/chunks/sheetjs.js 存在", existsSync("dist/chunks/sheetjs.js"));
}

const failedAll = checks.filter((c) => !c.ok);
if (failedAll.length) process.exit(1);
console.log(`✓ 架构一致性 ${checks.length} 项全部通过`);
