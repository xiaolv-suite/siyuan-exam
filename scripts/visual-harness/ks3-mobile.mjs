// KS3 手机入口回归：390×844 打开模考「更多工具」并触达印卷。
// 用法：先 pnpm build:harness，再 node scripts/visual-harness/ks3-mobile.mjs
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { launchHarnessBrowser } from "./browser.mjs";

const ROOT = resolve(import.meta.dirname, "../../output/harness");
if (!existsSync(join(ROOT, "index.html"))) {
  console.error("先构建 harness：pnpm build:harness");
  process.exit(1);
}
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const pathname = req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    res.writeHead(200, { "content-type": MIME[extname(pathname)] ?? "application/octet-stream" });
    res.end(readFileSync(join(ROOT, pathname)));
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(4218, r));
const browser = await launchHarnessBrowser();
let exitCode = 0;
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err?.stack ?? String(err)));
  await page.goto("http://127.0.0.1:4218/");
  await page.waitForFunction(() => window.__app && window.__plugin, null, { timeout: 15000 });
  // 浏览器 harness 的 listQuestions 桩在本 HEAD 有既有问题（返回 0），这里用同形状假数据只验证手机入口/印卷链路。
  await page.evaluate(() => {
    const mk = (id, type) => ({
      id,
      type,
      stem: `题干-${id}`,
      options: type === "single" || type === "multiple" ? ["A1", "B1", "C1", "D1"] : [],
      answer: type === "multiple" ? "AB" : type === "judge" ? "对" : "A",
      score: 1,
      origin: "imported",
      sourceKind: "mock",
      hash: id,
      blockId: id,
      rootId: id,
      hpath: "/示例章节",
    });
    const list = [];
    for (let i = 0; i < 8; i++) list.push(mk(`s${i}`, "single"));
    for (let i = 0; i < 8; i++) list.push(mk(`m${i}`, "multiple"));
    for (let i = 0; i < 8; i++) list.push(mk(`j${i}`, "judge"));
    for (let i = 0; i < 8; i++) list.push(mk(`f${i}`, "fill"));
    window.__app.listQuestions = async () => list;
  });
  await page.evaluate(() => window.__show("mock"));
  await page.waitForSelector('#app button:has-text("更多工具")', { timeout: 10000 });

  const toggle = page.locator('#app button:has-text("更多工具")').first();
  const visible = await toggle.isVisible();
  const box = await toggle.boundingBox();
  const inside = !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844;
  if (!visible || !inside) throw new Error(`更多工具不可达 visible=${visible} box=${JSON.stringify(box)}`);
  await toggle.tap();
  await page.waitForTimeout(300);

  const toolbar = page.locator("#lv-mock-desktop-toolbar");
  const toolbarVisible = await toolbar.isVisible();
  const printButton = toolbar.locator('button:has-text("双栏排版试卷")');
  const printVisible = await printButton.isVisible();
  if (!toolbarVisible || !printVisible) throw new Error(`印卷入口不可见 toolbar=${toolbarVisible} print=${printVisible}`);

  // 拦截 window.open，拿到实际印卷 HTML。
  await page.evaluate(() => {
    window.__ks3Writes = [];
    window.open = () => ({
      document: { write: (html) => window.__ks3Writes.push(String(html)), close() {} },
      focus() {},
    });
  });
  await printButton.tap();
  await page.waitForFunction(() => (window.__ks3Writes ?? []).join("").length > 0, null, { timeout: 10000 });
  const html = await page.evaluate(() => window.__ks3Writes.join(""));
  const questions = (html.match(/class="q-no"/g) ?? []).length;
  const header = html.match(/共 (\d+) 题/)?.[1] ?? "";
  const sectionTitles = [...html.matchAll(/class="paper-section-title">([^<]+)</g)].map((m) => m[1]);
  const shotDir = process.env.KS3_SHOT_DIR || resolve(import.meta.dirname, "../../output/ks3-evidence");
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, "ks3-mobile-390x844-tools.png"), fullPage: false });
  console.log(JSON.stringify({
    ok: true,
    viewport: "390x844",
    toggleVisible: visible,
    toggleBox: box,
    toolbarVisible,
    printVisible,
    printQuestions: questions,
    printHeaderCount: header,
    sectionTitles,
    pageErrors: errors,
    screenshot: join(shotDir, "ks3-mobile-390x844-tools.png"),
  }, null, 2));
  if (questions <= 0 || String(questions) !== header) throw new Error(`印卷题数与页头不一致 q=${questions} header=${header}`);
} catch (error) {
  exitCode = 1;
  console.error(error?.stack ?? String(error));
} finally {
  await browser.close();
  server.close();
}
process.exit(exitCode);



