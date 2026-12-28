// 考试「跳原笔记暂停单题秒表」真实浏览器回归（隔离 harness，无需思源 GUI）。
// 运行前先构建：pnpm build && pnpm run build:harness（背诵分包取自 dist/chunks）
// 用法：node scripts/visual-harness/smoke-practice-timer.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { launchHarnessBrowser } from "./browser.mjs";

const root = resolve(import.meta.dirname, "../../output/harness");
const distRoot = resolve(import.meta.dirname, "../../dist");
if (!existsSync(join(root, "index.html"))) {
  console.error("✗ 先构建 harness：pnpm run build:harness");
  process.exit(1);
}
if (!existsSync(join(distRoot, "chunks", "recite.js"))) {
  console.error("✗ 先构建分包：pnpm build");
  process.exit(1);
}
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = createServer((req, res) => {
  const path = req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0];
  const candidates = [join(root, path)];
  if (path.includes("/chunks/")) {
    const chunkPath = path.slice(path.lastIndexOf("/chunks/") + "/chunks/".length);
    candidates.push(join(distRoot, "chunks", chunkPath));
  }
  for (const file of candidates) {
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": mime[extname(path)] ?? "application/octet-stream" });
      res.end(body);
      return;
    } catch {
      /* try next */
    }
  }
  if (path === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(404);
  res.end();
});
await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
const shotsDir = process.env.EXAM_TIMER_SHOTS_DIR
  ? resolve(process.env.EXAM_TIMER_SHOTS_DIR)
  : resolve(import.meta.dirname, "../../output/playwright");
mkdirSync(shotsDir, { recursive: true });
const errors = [];
let browser;

async function newPage(viewport, { dark = false, mobile = false } = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    ...(mobile
      ? {
          userAgent:
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        }
      : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  await page.goto(baseUrl);
  await page.evaluate(() => {
    try {
      localStorage.setItem("lv-exam/activeBank", "20260101000000-hhseedbk");
    } catch {
      /* ignore */
    }
  });
  await page.reload();
  await page.waitForFunction(() => window.__app && window.__plugin && window.__show);
  // harness 的 SQL 桩与现行 client 查询不一致时不会自动装载种子题；
  // 这里只注入两道真实结构的隔离题（不触碰真实题库/思源工作区）。
  await page.evaluate(() => {
    const mk = (id, no, stem, answer, blockId, rootId) => ({
      id,
      type: "single",
      stem,
      options: ["选项 A", "选项 B", "选项 C", "选项 D"],
      answer,
      analysis: "隔离 fixture 解析",
      kp: "练习/计时",
      score: 1,
      difficulty: 2,
      origin: "imported",
      status: "published",
      hash: `fixture-${no}`,
      source: `fixture-${no}`,
      sourceKind: "real",
      blockId,
      rootId,
    });
    window.__app.listQuestions = async () => [
      mk("seed-q01", "01", "跳转原笔记时单题秒表应如何处理？", "B", "20260101000000-q01", "20260101000000-doc1"),
      mk(
        "seed-q02",
        "02",
        "返回练习台后，暂停期间的时间是否计入作答耗时？",
        "C",
        "20260101000000-q02",
        "20260101000000-doc2",
      ),
    ];
  });
  await page.evaluate(async (isDark) => {
    window.__theme(isDark);
    await window.__show("practice");
  }, dark);
  await page.locator("#app .lv-mode").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  return page;
}

const readTimer = (page) =>
  page.locator(".lv-confidence-timer-row > .lv-chip.num").evaluate((el) => {
    const match = el.textContent?.match(/(\d+)\s*s/);
    return match ? Number(match[1]) : NaN;
  });

async function openFastSession(page) {
  await page.locator("#app button:has-text('快速自测')").first().click();
  await page.waitForSelector(".lv-confidence-timer-row");
  await page.waitForFunction(() => window.__app.currentSession()?.current?.id);
}

try {
  browser = await launchHarnessBrowser();

  // ---------- 1) 练习会话：跳原笔记冻结，返回恢复，timeMs 不含离开时段 ----------
  {
    const page = await newPage({ width: 1440, height: 900 });
    await openFastSession(page);
    const sessionVisibleAt = await page.evaluate(() => Date.now());
    await page.waitForTimeout(1150);
    const sourceBtn = page.locator('#app button[title*="定位并高亮原题块"]').first();
    assert.ok(await sourceBtn.isVisible(), "练习会话应显示原题定位按钮");
    const beforePause = await readTimer(page);
    const pauseAt = await page.evaluate(() => Date.now());
    await sourceBtn.click();
    await page.waitForTimeout(150);
    const pausedA = await readTimer(page);
    await page.waitForTimeout(1700);
    const pausedB = await readTimer(page);
    assert.equal(pausedB, pausedA, `跳原笔记期间秒表应冻结：${pausedA}s → ${pausedB}s`);
    assert.ok(pausedB <= beforePause + 1, `暂停后不应继续走秒：${beforePause}s → ${pausedB}s`);

    // 回到插件（不触发跳转）→ 根容器 pointerdown 恢复
    const resumeAt = await page.evaluate(() => Date.now());
    await page.locator(".lv-confidence-timer-row .lv-conf-label").click();
    await page.waitForFunction(
      (frozen) => {
        const el = document.querySelector(".lv-confidence-timer-row > .lv-chip.num");
        const n = Number(el?.textContent?.match(/(\d+)\s*s/)?.[1] ?? NaN);
        return Number.isFinite(n) && n > frozen;
      },
      pausedB,
      { timeout: 5000 },
    );
    const resumed = await readTimer(page);
    assert.ok(resumed > pausedB, `返回交互后秒表应恢复：${pausedB}s → ${resumed}s`);

    // 作答并提交，核对流水 timeMs
    const qid = await page.evaluate(() => window.__app.currentSession()?.current?.id);
    const tBeforeSubmit = await page.evaluate(() => Date.now());
    await page.locator("#app button.lv-opt").first().click();
    await page.getByRole("button", { name: "确认作答" }).click();
    await page.waitForFunction(
      (id) => {
        const events = window.__app.attempts.all();
        return events.some((ev) => ev.qid === id && typeof ev.timeMs === "number");
      },
      qid,
      { timeout: 5000 },
    );
    const attempt = await page.evaluate((id) => {
      const events = window.__app.attempts.all();
      return events.filter((ev) => ev.qid === id && typeof ev.timeMs === "number").at(-1);
    }, qid);
    const totalWall = tBeforeSubmit - sessionVisibleAt;
    const pausedWall = resumeAt - pauseAt;
    const expectedActive = pauseAt - sessionVisibleAt + (tBeforeSubmit - resumeAt);
    assert.ok(attempt.timeMs >= 500, `timeMs 应记录实际作答时间：${attempt.timeMs}`);
    assert.ok(
      totalWall - attempt.timeMs >= pausedWall - 800,
      `timeMs 应排除跳原笔记停留（总壁钟 ${totalWall}ms，暂停 ${pausedWall}ms，记录 ${attempt.timeMs}ms，排除 ${totalWall - attempt.timeMs}ms）`,
    );
    assert.ok(
      Math.abs(attempt.timeMs - expectedActive) <= 900,
      `timeMs 应约等于活动作答时长：期望约 ${expectedActive}ms，记录 ${attempt.timeMs}ms（总壁钟 ${totalWall}ms，暂停 ${pausedWall}ms）`,
    );
    console.log(
      `✓ 练习：暂停冻结 ${pausedA}s→${pausedB}s，返回恢复 ${resumed}s；timeMs=${attempt.timeMs}ms（总壁钟 ${totalWall}ms，原笔记停留 ${pausedWall}ms 已排除）`,
    );
    await page.context().close();
  }

  // ---------- 2) 背诵会话：跳原笔记同样暂停，自评 timeMs 不含离开时段 ----------
  {
    const page = await newPage({ width: 1440, height: 900 });
    await page.locator("#app .lv-mode").first().click();
    await page.waitForSelector(".lv-recite-head");
    const sessionVisibleAt = await page.evaluate(() => Date.now());
    await page.waitForTimeout(1050);
    const sourceBtn = page.locator('.lv-recite-head button[title*="定位并高亮原题块"]').first();
    assert.ok(await sourceBtn.isVisible(), "背诵页应显示原题定位按钮");
    const pauseAt = await page.evaluate(() => Date.now());
    await sourceBtn.click();
    await page.waitForTimeout(1650);
    const resumeAt = await page.evaluate(() => Date.now());
    await page.locator(".lv-recite-head .lv-chip.num").first().click();
    await page.waitForTimeout(650);
    await page.getByRole("button", { name: /翻开答案/ }).click();
    await page.waitForSelector(".lv-rate");
    const tBeforeRate = await page.evaluate(() => Date.now());
    const reciteBefore = await page.evaluate(
      () => window.__app.attempts.all().filter((ev) => ev.kind === "recite").length,
    );
    await page.locator(".lv-rate .r4").click();
    await page.waitForFunction(
      (n) => window.__app.attempts.all().filter((ev) => ev.kind === "recite").length > n,
      reciteBefore,
      { timeout: 5000 },
    );
    const attempt = await page.evaluate(() =>
      window.__app.attempts
        .all()
        .filter((ev) => ev.kind === "recite")
        .at(-1),
    );
    const totalWall = tBeforeRate - sessionVisibleAt;
    const pausedWall = resumeAt - pauseAt;
    const expectedActive = pauseAt - sessionVisibleAt + (tBeforeRate - resumeAt);
    assert.ok(attempt.timeMs >= 500, `背诵 timeMs 应记录实际时长：${attempt.timeMs}`);
    assert.ok(
      totalWall - attempt.timeMs >= pausedWall - 800,
      `背诵 timeMs 应排除跳原笔记停留（总壁钟 ${totalWall}ms，暂停 ${pausedWall}ms，记录 ${attempt.timeMs}ms，排除 ${totalWall - attempt.timeMs}ms）`,
    );
    assert.ok(
      Math.abs(attempt.timeMs - expectedActive) <= 900,
      `背诵 timeMs 应约等于活动作答时长：期望约 ${expectedActive}ms，记录 ${attempt.timeMs}ms（总壁钟 ${totalWall}ms，暂停 ${pausedWall}ms）`,
    );
    console.log(
      `✓ 背诵：跳原笔记暂停 ${pausedWall}ms，自评 timeMs=${attempt.timeMs}ms（总壁钟 ${totalWall}ms，离开时段已排除）`,
    );
    await page.context().close();
  }

  // ---------- 3) 实拍：桌面/移动 × 浅/深（隔离 harness fixture） ----------
  for (const [name, viewport, opts] of [
    ["exam-practice-timer-desktop-light", { width: 1440, height: 900 }, { dark: false }],
    ["exam-practice-timer-desktop-dark", { width: 1440, height: 900 }, { dark: true }],
    ["exam-practice-timer-mobile-light", { width: 390, height: 844 }, { dark: false, mobile: true }],
    ["exam-practice-timer-mobile-dark", { width: 390, height: 844 }, { dark: true, mobile: true }],
  ]) {
    const page = await newPage(viewport, opts);
    await openFastSession(page);
    await page.waitForTimeout(1250);
    const file = join(shotsDir, `${name}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    const timerVisible = await page.locator(".lv-confidence-timer-row > .lv-chip.num").isVisible();
    assert.ok(timerVisible, `${name}: 计时器应可见`);
    console.log(`✓ 截图 ${name}.png`);
    await page.context().close();
  }

  assert.deepEqual(errors, [], `harness 出现运行时错误：\n${errors.join("\n")}`);
  console.log("✓ 练习/背诵跳原笔记暂停秒表回归通过；截图输出 →", shotsDir);
} finally {
  if (browser) await browser.close().catch(() => {});
  await new Promise((resolveClose) => server.close(resolveClose));
}
