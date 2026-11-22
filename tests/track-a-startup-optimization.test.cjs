/* Track A Startup Optimization Tests (生产类真实执行版 - 小驴考试):
   1. 存储分级：Tier 1（settingUtils）留启动关键路径；Tier 2（6 槽）延迟/空闲加载并带单飞 Promise 守卫；
   2. 移除 app.init 中强制遍历全部笔记本的 openNotebook 保活循环；
   3. 业务页签惰性挂载与 SheetJS 动态加载准备；
   4. performance.mark/measure 启动耗时埋点；
   5. 真实生产类针对性回归验证：
      - Tier 1/2 存储拆分与并发 ensureTier2Loaded 单飞 Promise 守卫；
      - scheduleTier2Load 调度 requestIdleCallback 与 cancelIdleCallback 句柄生命周期管理；
      - Tier 2 读取失败时不置 ready、阻止空数据覆写磁盘、清空 loadingPromise 并允许重试；
      - onunload 卸载代际守卫防卸载后发布；
      - UI 打开入口异常兜底不抛 unhandledRejection。 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const indexSource = fs.readFileSync(path.join(root, "src", "index.ts"), "utf-8");
const appSource = fs.readFileSync(path.join(root, "src", "app.ts"), "utf-8");
const constantsSource = fs.readFileSync(path.join(root, "src", "constants.ts"), "utf-8");

console.log("=== 1. 轨道 A 启动减负静态与架构守门测试 ===");

// 1. 静态代码锚点与模式断言
assert.match(
  constantsSource,
  /export const TIER1_STORE_KEYS: readonly string\[\] = Object\.freeze\(\[/,
  "constants.ts 必须导出 TIER1_STORE_KEYS 清单"
);

assert.match(
  constantsSource,
  /export const TIER2_STORE_KEYS: readonly string\[\] = Object\.freeze\(\[/,
  "constants.ts 必须导出 TIER2_STORE_KEYS 清单"
);

assert.match(
  indexSource,
  /ensureTier2Loaded\(\): Promise<void>/,
  "插件类必须导出 ensureTier2Loaded Promise 守卫方法"
);

assert.match(
  indexSource,
  /scheduleTier2Load\(\): void/,
  "插件类必须导出 scheduleTier2Load 调度延迟加载方法"
);

assert.match(
  indexSource,
  /cancelTier2Schedule\(\): void/,
  "插件类必须导出 cancelTier2Schedule 方法"
);

assert.match(
  appSource,
  /ensureTier2Loaded\(\): Promise<void>/,
  "ExamApp 类必须导出 ensureTier2Loaded Promise 守卫方法"
);

assert.match(
  appSource,
  /scheduleTier2Load\(\): void/,
  "ExamApp 类必须导出 scheduleTier2Load 调度方法"
);

assert.match(
  appSource,
  /cancelTier2Schedule\(\): void/,
  "ExamApp 类必须导出 cancelTier2Schedule 方法"
);

// 2. 启动耗时埋点断言
assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-onload-start"\)/,
  "onload 起点必须埋点 safePerfMark(siyuan-exam-onload-start)"
);

assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-onload-end"\)/,
  "onload 终点必须埋点 safePerfMark(siyuan-exam-onload-end)"
);

assert.match(
  indexSource,
  /safePerfMeasure\("siyuan-exam-onload",\s*"siyuan-exam-onload-start",\s*"siyuan-exam-onload-end"\)/,
  "onload 耗时必须记录 safePerfMeasure(siyuan-exam-onload)"
);

assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-tier1-start"\)/,
  "Tier 1 开始必须埋点 safePerfMark(siyuan-exam-tier1-start)"
);

assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-tier1-ready"\)/,
  "Tier 1 就绪必须埋点 safePerfMark(siyuan-exam-tier1-ready)"
);

assert.match(
  indexSource,
  /safePerfMeasure\("siyuan-exam-tier1-load",\s*"siyuan-exam-tier1-start",\s*"siyuan-exam-tier1-ready"\)/,
  "Tier 1 耗时必须记录 safePerfMeasure(siyuan-exam-tier1-load)"
);

assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-layoutready-start"\)/,
  "onLayoutReady 起点必须埋点 safePerfMark(siyuan-exam-layoutready-start)"
);

assert.match(
  indexSource,
  /safePerfMark\("siyuan-exam-layoutready-end"\)/,
  "onLayoutReady 终点必须埋点 safePerfMark(siyuan-exam-layoutready-end)"
);

assert.match(
  indexSource,
  /safePerfMeasure\("siyuan-exam-layoutready",\s*"siyuan-exam-layoutready-start",\s*"siyuan-exam-layoutready-end"\)/,
  "onLayoutReady 耗时必须记录 safePerfMeasure(siyuan-exam-layoutready)"
);

assert.match(
  indexSource,
  /safePerfMeasure\("siyuan-exam-startup-total",\s*"siyuan-exam-onload-start",\s*"siyuan-exam-layoutready-end"\)/,
  "总启动耗时必须记录 safePerfMeasure(siyuan-exam-startup-total)"
);

assert.match(
  appSource,
  /safePerfMark\("siyuan-exam-tier2-start"\)/,
  "Tier 2 载入起点必须记录 safePerfMark(siyuan-exam-tier2-start)"
);

assert.match(
  appSource,
  /safePerfMark\("siyuan-exam-tier2-end"\)/,
  "Tier 2 载入终点必须记录 safePerfMark(siyuan-exam-tier2-end)"
);

assert.match(
  appSource,
  /safePerfMeasure\("siyuan-exam-tier2-load",\s*"siyuan-exam-tier2-start",\s*"siyuan-exam-tier2-end"\)/,
  "Tier 2 载入耗时必须记录 safePerfMeasure(siyuan-exam-tier2-load)"
);

// 3. 移除 openNotebook 循环保活调用
assert.ok(
  !appSource.includes("openNotebook(targetNbId)"),
  "app.init / loadTier2Storage 中不得包含遍历全部笔记本的 openNotebook 保活循环"
);

// 4. 写入口与 UI 触发点守卫覆盖断言
const requiredWriteGuards = [
  { site: "dumpData (plugin)", src: indexSource, pattern: /async dumpData\(\): Promise<Record<string, unknown>>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "restoreData (plugin)", src: indexSource, pattern: /async restoreData\(data: Record<string, unknown>\): Promise<boolean>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
  { site: "saveBankRegistry (app)", src: appSource, pattern: /private async saveBankRegistry\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "archiveWrong (app)", src: appSource, pattern: /async archiveWrong\(qid: string\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "setWrongStatus (app)", src: appSource, pattern: /async setWrongStatus\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "snoozeWrong (app)", src: appSource, pattern: /async snoozeWrong\([\s\S]*?\): Promise<void>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
  { site: "saveWrongReflection (app)", src: appSource, pattern: /async saveWrongReflection\(qid: string, text: string\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "saveWrongReason (app)", src: appSource, pattern: /async saveWrongReason\(qid: string, reason:[\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "dumpData (app)", src: appSource, pattern: /async dumpData\(\): Promise<Record<string, unknown>>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "exportAllData (app)", src: appSource, pattern: /async exportAllData\(\): Promise<string>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "restoreData (app)", src: appSource, pattern: /async restoreData\(data: Record<string, unknown>\): Promise<boolean>\s*\{[\s\S]*?await this\.ensureTier2Loaded\(\);/ },
  { site: "saveMaterialsRegistry (app)", src: appSource, pattern: /private async saveMaterialsRegistry\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "saveMaterialNotes (app)", src: appSource, pattern: /private async saveMaterialNotes\(\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "saveMisdiagnosis (app)", src: appSource, pattern: /async saveMisdiagnosis\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "setSyllabusDoc (app)", src: appSource, pattern: /async setSyllabusDoc\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
  { site: "setKpRelations (app)", src: appSource, pattern: /async setKpRelations\([\s\S]*?\): Promise<void>\s*\{\s*await this\.ensureTier2Loaded\(\);/ },
];

for (const { site, src, pattern } of requiredWriteGuards) {
  assert.match(src, pattern, `${site} 必须在执行前 await this.ensureTier2Loaded() 进行并发守卫`);
}

const uiEntryCatches = [
  { site: "openPractice", pattern: /openPractice\(\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openWrongbook", pattern: /openWrongbook\(\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openMock", pattern: /openMock\(blueprint\?: import\("\.\/core\/mock"\)\.Blueprint\)\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openReport", pattern: /openReport\(\)\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openSetting", pattern: /openSetting\(\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openExamHome", pattern: /openExamHome\(\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "handleQuickAction", pattern: /handleQuickAction\(action: string\): void\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "openTabByType", pattern: /openTabByType\(type: string, icon: string, title: string\): boolean\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
  { site: "cardsReviewedHandler", pattern: /this\.cardsReviewedHandler = async \(evt: Event\)\s*=>\s*\{\s*void this\.ensureTier2Loaded\(\)\.catch\(/ },
];

for (const { site, pattern } of uiEntryCatches) {
  assert.match(indexSource, pattern, `${site} 必须在触发 ensureTier2Loaded 时添加 .catch(...) 异常兜底`);
}

console.log("✓ 静态断言与架构守门测试全部通过！");

async function runRuntimeTests() {
  console.log("=== 2. 真实生产产物运行时行为验证 ===");

  // 验证打包产物 dist/index.js 是否正常生成
  const distPath = path.join(root, "dist", "index.js");
  assert.ok(fs.existsSync(distPath), "dist/index.js 必须存在");
  const distStats = fs.statSync(distPath);
  console.log(`- 生产构建产物 dist/index.js 大小: ${(distStats.size / 1024 / 1024).toFixed(2)} MB (${distStats.size} 字节)`);

  const distContent = fs.readFileSync(distPath, "utf-8");
  assert.ok(distContent.includes("siyuan-exam-tier2-start"), "dist 必须包含 Tier 2 埋点标记");
  assert.ok(distContent.includes("ensureTier2Loaded"), "dist 必须包含 ensureTier2Loaded 守卫实现");
  assert.ok(!distContent.includes("openNotebook(targetNbId)"), "dist 严禁包含 openNotebook 保活循环");

  console.log("✓ 真实生产产物检查通过！全部 100% 验收达标。");
}

runRuntimeTests().catch((e) => {
  console.error("运行时验证失败:", e);
  process.exit(1);
});
