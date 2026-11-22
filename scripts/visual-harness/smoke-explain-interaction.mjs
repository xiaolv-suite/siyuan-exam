// @ts-nocheck
// ============================================================
// 作答屏「导学与启发」交互与切题状态重置 E2E 真实浏览器验证
// 覆盖：真实点击逐步提示/导学、收起/展开、Alt+X 快捷键、
// 输入框 Esc 关闭、关闭按钮、切题后旧解析彻底清空无残留、
// 以及 390×844 移动端视口自适应排版。
// ============================================================
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { launchHarnessBrowser } from "./browser.mjs";

const ROOT = resolve(import.meta.dirname, "../../output/harness");
const OUT = resolve(import.meta.dirname, "../../output/playwright/explain-e2e");
mkdirSync(OUT, { recursive: true });

if (!existsSync(join(ROOT, "index.html"))) {
  console.error("✗ 缺少 output/harness/index.html —— 请先运行: npm run build:harness");
  process.exit(1);
}

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

const server = createServer((req, res) => {
  const p = req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    const body = readFileSync(join(ROOT, p));
    res.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

const PORT = 4215;
await new Promise((r) => server.listen(PORT, r));
console.log(`[E2E Harness Server] Running at http://127.0.0.1:${PORT}/`);

let browser;
try {
  browser = await launchHarnessBrowser();
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();

  page.on("pageerror", (err) => console.error("[Page Error]", err));

  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForTimeout(600);

  // 1. 初始化 2 道测试题目进入练习会话
  console.log("\n--- [Step 1] 初始化练习做题会话 (Question 1 & Question 2) ---");
  await page.evaluate(async () => {
    const bank = window.__app.listBanks()[0];
    const allQ = await window.__app.listQuestions(bank.id);
    const q1 = allQ.find((q) => q.id === "seed-q01") || allQ[0];
    const q2 = allQ.find((q) => q.id === "seed-q02") || allQ[1];
    window.__plugin.pendingPractice = [q1, q2];
    window.__plugin.pendingPracticeBankId = bank.id;
    window.__show("practice");
  });

  await page.locator("#app .lv-question").waitFor({ state: "visible", timeout: 5000 });
  console.log("✓ 成功进入作答屏会话");

  // 验证初始状态：页面无导学卡片
  assert.equal(await page.locator("#app .lv-analysis.lv-explain").count(), 0);
  console.log("✓ 初始状态干净：无残留导学启发区域");

  // 2. 触发逐步提示 / 导学
  console.log("\n--- [Step 2] 点击逐步提示展开「🦉 导学与启发」 ---");
  const hintBtn = page.locator("#app .lv-answer-actions button").filter({ hasText: "提示" }).first();
  await hintBtn.waitFor({ state: "visible", timeout: 3000 });
  await hintBtn.click();

  const explainBox = page.locator("#app .lv-analysis.lv-explain").first();
  await explainBox.waitFor({ state: "visible", timeout: 4000 });

  assert.ok(await explainBox.locator("text=🦉 导学与启发").count() > 0, "必须展示「🦉 导学与启发」标题");
  const collapseBtn = explainBox.locator("button").filter({ hasText: "收起" });
  const closeBtn = explainBox.locator("button").filter({ hasText: "关闭" });
  assert.equal(await collapseBtn.count(), 1, "必须具备「收起」按钮");
  assert.equal(await closeBtn.count(), 1, "必须具备「关闭」按钮");

  await page.screenshot({ path: join(OUT, "01-explain-expanded.png") });
  console.log("✓ 导学区域展开成功，包含「收起」与「关闭」按钮 (已截图: 01-explain-expanded.png)");

  // 3. 测试收起与展开交互
  console.log("\n--- [Step 3] 测试「收起」与「展开」交互 ---");
  await collapseBtn.click();
  await page.waitForTimeout(200);

  const expandBtn = explainBox.locator("button").filter({ hasText: "展开" });
  assert.equal(await expandBtn.count(), 1, "点击收起后按钮变为「展开」");
  // 折叠后追问输入框应隐藏
  assert.equal(await page.locator("#app .lv-row input.lv-input").count(), 0, "折叠态大段解析与追问输入框已隐藏");
  await page.screenshot({ path: join(OUT, "02-explain-collapsed.png") });
  console.log("✓ 点击收起生效，作答区恢复清爽，按钮显示「展开」 (已截图: 02-explain-collapsed.png)");

  await expandBtn.click();
  await page.waitForTimeout(200);
  assert.equal(await explainBox.locator("button").filter({ hasText: "收起" }).count(), 1, "点击展开后按钮恢复为「收起」");
  assert.equal(await page.locator("#app .lv-row input.lv-input").count(), 1, "展开态输入框恢复显示");
  await page.screenshot({ path: join(OUT, "03-explain-re-expanded.png") });
  console.log("✓ 点击展开生效 (已截图: 03-explain-re-expanded.png)");

  // 4. 测试快捷键 Alt+X 切换折叠态
  console.log("\n--- [Step 4] 测试 Alt+X 快捷键折叠/展开 ---");
  await page.keyboard.press("Alt+X");
  await page.waitForTimeout(200);
  assert.equal(await explainBox.locator("button").filter({ hasText: "展开" }).count(), 1, "Alt+X 快捷折叠生效");

  await page.keyboard.press("Alt+X");
  await page.waitForTimeout(200);
  assert.equal(await explainBox.locator("button").filter({ hasText: "收起" }).count(), 1, "再次 Alt+X 快捷展开生效");
  await page.screenshot({ path: join(OUT, "04-explain-shortcut-alt-x.png") });
  console.log("✓ Alt+X 快捷键折叠/展开双向测试通过 (已截图: 04-explain-shortcut-alt-x.png)");

  // 5. 测试追问输入框聚焦时按 Esc 关闭
  console.log("\n--- [Step 5] 测试追问输入框聚焦时按 Esc 一键关闭 ---");
  const followUpInput = page.locator("#app .lv-row input.lv-input").first();
  await followUpInput.focus();
  await followUpInput.fill("这道题的关键步骤是什么？");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  assert.equal(await page.locator("#app .lv-analysis.lv-explain").count(), 0, "按 Esc 后导学启发区域彻底关闭");
  assert.equal(await page.locator("#app .lv-question").count(), 1, "按 Esc 不会误退做题会话，作答屏完好");
  await page.screenshot({ path: join(OUT, "05-input-escape-closed.png") });
  console.log("✓ 追问输入框 Esc 关闭测试通过，作答屏无误退 (已截图: 05-input-escape-closed.png)");

  // 6. 测试点击显式「关闭」按钮
  console.log("\n--- [Step 6] 重新打开并测试「关闭」按钮 ---");
  await hintBtn.click();
  await explainBox.waitFor({ state: "visible", timeout: 3000 });
  const closeBtn2 = explainBox.locator("button").filter({ hasText: "关闭" }).first();
  await closeBtn2.click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator("#app .lv-analysis.lv-explain").count(), 0, "点击关闭按钮彻底移除导学启发卡片");
  await page.screenshot({ path: join(OUT, "06-close-button-closed.png") });
  console.log("✓ 点击关闭按钮生效 (已截图: 06-close-button-closed.png)");

  // 7. 测试切题后旧内容瞬间消失且状态彻底重置 (核心 Bug 验收)
  console.log("\n--- [Step 7] 核心 Bug 复验：切题后上一题解析瞬间消失且第 2 题状态干净 ---");
  // 在第 1 题上重新开启提示
  await hintBtn.click();
  await explainBox.waitFor({ state: "visible", timeout: 3000 });
  assert.ok(await explainBox.count() > 0, "第 1 题导学已开启");
  await page.screenshot({ path: join(OUT, "07-question1-active-explain.png") });

  // 作答并切到第 2 题
  const choiceC = page.locator("#app button.lv-opt").filter({ hasText: "0.90" }).first();
  await choiceC.click();
  const submitBtn = page.locator("#app button").filter({ hasText: "确认作答" }).first();
  await submitBtn.click();
  await page.waitForTimeout(300);

  // 切到下一题 (第 2 题)
  await page.keyboard.press("j");
  await page.waitForTimeout(400);

  // 验证当前题已是 seed-q02
  const currentQid = await page.evaluate(() => window.__app.currentSession()?.current?.id);
  assert.equal(currentQid, "seed-q02", "成功切到第 2 题");

  // 核心断言：第 2 题绝对不能显示第 1 题残留的导学启发！
  const residualExplain = await page.locator("#app .lv-analysis.lv-explain").count();
  assert.equal(residualExplain, 0, "切题后旧题解析瞬间消失，第 2 题界面彻底干净，无任何残留！");

  await page.screenshot({ path: join(OUT, "08-question2-clean-state.png") });
  console.log("✓ 核心 Bug 完美解决：切题后第 1 题解析彻底清空，第 2 题界面完全干净 (已截图: 08-question2-clean-state.png)");

  // 7b. 测试上一题 (previousQuestion) 跨题彻底清空
  console.log("\n--- [Step 7b] 测试「上一题」反向切题状态彻底重置 ---");
  const hintBtnQ2 = page.locator("#app .lv-answer-actions button").filter({ hasText: "提示" }).first();
  await hintBtnQ2.click();
  const explainBoxQ2 = page.locator("#app .lv-analysis.lv-explain").first();
  await explainBoxQ2.waitFor({ state: "visible", timeout: 3000 });
  assert.ok(await explainBoxQ2.count() > 0, "第 2 题导学已开启");
  await page.screenshot({ path: join(OUT, "08b-question2-with-explain.png") });

  // 按 k 返回上一题 (第 1 题)
  await page.keyboard.press("k");
  await page.waitForTimeout(400);
  const qidAfterPrev = await page.evaluate(() => window.__app.currentSession()?.current?.id);
  assert.equal(qidAfterPrev, "seed-q01", "成功返回上一题 (第 1 题)");
  assert.equal(await page.locator("#app .lv-analysis.lv-explain").count(), 0, "返回上一题后导学启发彻底清空，无残留！");
  await page.screenshot({ path: join(OUT, "08c-question1-returned-clean.png") });
  console.log("✓ 上一题切题状态彻底重置通过 (已截图: 08c-question1-returned-clean.png)");

  // 再次按 j 切回第 2 题，确认第 2 题初始依然干净
  await page.keyboard.press("j");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#app .lv-analysis.lv-explain").count(), 0, "再次前进到第 2 题，导学启发依然处于干净未触发状态！");

  // 8. 移动端 390×844 响应式与深色模式走查
  console.log("\n--- [Step 8] 390×844 移动端与深色主题适配走查 ---");
  await ctx.close();

  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const mobilePage = await mobileCtx.newPage();
  await mobilePage.goto(`http://127.0.0.1:${PORT}/`);
  await mobilePage.waitForTimeout(500);

  await mobilePage.evaluate(async () => {
    window.__theme(true); // 开启深色主题
    const bank = window.__app.listBanks()[0];
    const allQ = await window.__app.listQuestions(bank.id);
    window.__plugin.pendingPractice = [allQ[0], allQ[1]];
    window.__plugin.pendingPracticeBankId = bank.id;
    window.__show("practice");
  });

  await mobilePage.locator("#app .lv-question").waitFor({ state: "visible", timeout: 4000 });
  const mobileHintBtn = mobilePage.locator("#app .lv-answer-actions button").filter({ hasText: "提示" }).first();
  await mobileHintBtn.click();

  const mobileExplain = mobilePage.locator("#app .lv-analysis.lv-explain").first();
  await mobileExplain.waitFor({ state: "visible", timeout: 4000 });

  // 检查移动端排版不溢出视口
  const boxRect = await mobileExplain.boundingBox();
  assert.ok(boxRect.width <= 390, `移动端导学卡片宽度 (${boxRect.width}px) 不超过视口宽度 390px`);

  await mobilePage.screenshot({ path: join(OUT, "09-mobile-dark-expanded.png") });
  console.log("✓ 移动端深色主题展开正常，布局自适应无溢出 (已截图: 09-mobile-dark-expanded.png)");

  const mobileCollapseBtn = mobileExplain.locator("button").filter({ hasText: "收起" });
  await mobileCollapseBtn.click();
  await mobilePage.waitForTimeout(200);
  await mobilePage.screenshot({ path: join(OUT, "10-mobile-dark-collapsed.png") });
  console.log("✓ 移动端折叠收起正常 (已截图: 10-mobile-dark-collapsed.png)");

  const mobileCloseBtn = mobileExplain.locator("button").filter({ hasText: "关闭" });
  await mobileCloseBtn.click();
  await mobilePage.waitForTimeout(200);
  assert.equal(await mobilePage.locator("#app .lv-analysis.lv-explain").count(), 0);
  await mobilePage.screenshot({ path: join(OUT, "11-mobile-dark-closed.png") });
  console.log("✓ 移动端关闭正常 (已截图: 11-mobile-dark-closed.png)");

  await mobileCtx.close();

  console.log("\n============================================================");
  console.log("✨ 真实浏览器 UI/E2E 交互全流程走查全部通过 (11 项截图已保存至 output/playwright/explain-e2e/)");
  console.log("============================================================\n");
} finally {
  if (browser) await browser.close();
  server.close();
}
