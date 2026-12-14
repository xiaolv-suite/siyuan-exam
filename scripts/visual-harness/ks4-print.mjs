// KS4 手机/桌面打印偏好与草稿场次隔离视觉回归：390×844 深浅色 + 1440×900 桌面预览。
// 用法：先 pnpm build:harness，再 node scripts/visual-harness/ks4-print.mjs
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { launchHarnessBrowser } from "./browser.mjs";

const ROOT = resolve(import.meta.dirname, "../../output/harness");
if (!existsSync(join(ROOT, "index.html"))) {
  console.error("先构建 harness：pnpm build:harness");
  process.exit(1);
}
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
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
await new Promise((r) => server.listen(4219, r));
const browser = await launchHarnessBrowser();
const shotDir = process.env.KS4_SHOT_DIR || resolve(import.meta.dirname, "../../output/ks4-evidence");
mkdirSync(shotDir, { recursive: true });
let exitCode = 0;

const PREFS_KEY = "lv-exam/print-layout-prefs-v1";

async function seedQuestions(page) {
  await page.evaluate(() => {
    const mk = (id, type) => ({
      id, type, stem: `题干-${id}`,
      options: type === "single" || type === "multiple" ? ["A1", "B1", "C1", "D1"] : [],
      answer: type === "multiple" ? "AB" : type === "judge" ? "对" : "A",
      score: 1, origin: "imported", sourceKind: "mock", hash: id, blockId: id, rootId: id, hpath: "/示例章节",
    });
    const list = [];
    for (let i = 0; i < 8; i++) list.push(mk(`s${i}`, "single"));
    for (let i = 0; i < 8; i++) list.push(mk(`m${i}`, "multiple"));
    for (let i = 0; i < 8; i++) list.push(mk(`j${i}`, "judge"));
    for (let i = 0; i < 8; i++) list.push(mk(`f${i}`, "fill"));
    window.__app.listQuestions = async () => list;
  });
}

async function openWorkshop(page) {
  await page.evaluate(() => window.__show("mock"));
  const more = page.locator('#app button:has-text("更多工具")');
  if (await more.count() && await more.first().isVisible()) {
    await more.first().click();
    await page.waitForTimeout(250);
  }
  const entry = page.locator('button:has-text("组卷排版工坊")').first();
  await entry.waitFor({ state: "visible", timeout: 10000 });
  await entry.click();
  await page.waitForSelector('text=专业组卷排版与打印工坊', { timeout: 15000 });
  await page.waitForFunction(() => {
    const iframe = document.querySelector('iframe[title="试卷排版实时预览"]');
    return !!iframe && !!iframe.contentDocument?.querySelector(".q-no");
  }, null, { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function previewMetrics(page) {
  return await page.evaluate(() => {
    const iframe = document.querySelector('iframe[title="试卷排版实时预览"]');
    const doc = iframe?.contentDocument;
    const questions = doc?.querySelectorAll(".q-no").length ?? 0;
    const bodyText = doc?.body?.innerText ?? "";
    const header = bodyText.match(/共\s*(\d+)\s*题/)?.[1] ?? "";
    const score = bodyText.match(/共\s*(\d+)\s*分/)?.[1] ?? "";
    const preflight = [...document.querySelectorAll("span")].find((el) => el.textContent?.includes("卷面满分"))?.parentElement?.innerText ?? "";
    const scoreBanner = preflight.match(/卷面满分:\s*(\d+)/)?.[1] ?? "";
    const card = document.querySelector(".lv-assemble-card")?.getBoundingClientRect();
    const footerSave = document.querySelector('[data-testid="print-prefs-save"]')?.getBoundingClientRect();
    const footerReset = document.querySelector('[data-testid="print-prefs-reset"]')?.getBoundingClientRect();
    return {
      questions, header, score, scoreBanner,
      cardWidth: Math.round(card?.width ?? 0), cardHeight: Math.round(card?.height ?? 0),
      saveVisible: !!footerSave && footerSave.width > 0 && footerSave.height > 0,
      resetVisible: !!footerReset && footerReset.width > 0 && footerReset.height > 0,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      prefs: localStorage.getItem("lv-exam/print-layout-prefs-v1"),
    };
  });
}

try {
  // ---------- 390×844 手机入口 ----------
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await mobileCtx.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err?.stack ?? String(err)));
  await page.goto("http://127.0.0.1:4219/");
  await page.waitForFunction(() => window.__app && window.__plugin, null, { timeout: 20000 });
  await seedQuestions(page);
  await page.evaluate(() => window.__theme(false));
  await page.evaluate(() => localStorage.removeItem("lv-exam/print-layout-prefs-v1"));

  await openWorkshop(page);
  const initial = await previewMetrics(page);
  if (!initial.questions || initial.questions !== Number(initial.header)) throw new Error(`预览题数与页头不一致 ${JSON.stringify(initial)}`);
  if (!initial.saveVisible || !initial.resetVisible) throw new Error(`保存/重置按钮不可见 ${JSON.stringify(initial)}`);
  await page.screenshot({ path: join(shotDir, "ks4-mobile-390x844-light.png") });

  // 取消不改原设置：改成双栏/紧凑后 Esc 关闭，重开仍是默认单栏/标准
  await page.locator('button:has-text("极速省纸")').first().click();
  await page.waitForTimeout(200);
  const dirty = await page.evaluate(() => localStorage.getItem("lv-exam/print-layout-prefs-v1"));
  if (dirty) throw new Error(`取消前就落盘了：${dirty}`);
  await page.keyboard.press("Escape");
  await page.waitForSelector("text=专业组卷排版与打印工坊", { state: "detached", timeout: 5000 });
  if ((await page.evaluate(() => localStorage.getItem("lv-exam/print-layout-prefs-v1"))) !== null) throw new Error("取消关闭后原设置被改写");

  await openWorkshop(page);
  const afterCancel = await page.evaluate(() => {
    const selects = [...document.querySelectorAll(".lv-assemble-sidebar select")];
    return { columns: selects[0]?.value, font: selects[1]?.value };
  });
  if (afterCancel.columns !== "single" || afterCancel.font !== "standard") throw new Error(`取消后重开未回到原设置：${JSON.stringify(afterCancel)}`);

  // 保存后重开沿用
  await page.locator('button:has-text("极速省纸")').first().click();
  await page.locator('[data-testid="print-prefs-save"]').click();
  await page.waitForTimeout(250);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("lv-exam/print-layout-prefs-v1") ?? "null"));
  if (saved?.columns !== "double" || saved?.fontSizeMode !== "compact") throw new Error(`保存未落盘：${JSON.stringify(saved)}`);
  await page.keyboard.press("Escape");
  await page.waitForSelector("text=专业组卷排版与打印工坊", { state: "detached", timeout: 5000 });
  await openWorkshop(page);
  const afterSave = await page.evaluate(() => {
    const selects = [...document.querySelectorAll(".lv-assemble-sidebar select")];
    return { columns: selects[0]?.value, font: selects[1]?.value };
  });
  if (afterSave.columns !== "double" || afterSave.font !== "compact") throw new Error(`重开未沿用保存设置：${JSON.stringify(afterSave)}`);

  // 重置不影响试题与评分；重置本身也不立即落盘（取消仍可保留原设置）
  const beforeReset = await previewMetrics(page);
  await page.locator('[data-testid="print-prefs-reset"]').click();
  await page.waitForTimeout(300);
  const afterReset = await previewMetrics(page);
  if (afterReset.questions !== beforeReset.questions || afterReset.header !== beforeReset.header) {
    throw new Error(`重置改变了试题：before=${JSON.stringify(beforeReset)} after=${JSON.stringify(afterReset)}`);
  }
  if (afterReset.scoreBanner !== beforeReset.scoreBanner || afterReset.score !== beforeReset.score) {
    throw new Error(`重置改变了评分：before=${JSON.stringify(beforeReset)} after=${JSON.stringify(afterReset)}`);
  }
  const afterResetSelects = await page.evaluate(() => {
    const selects = [...document.querySelectorAll(".lv-assemble-sidebar select")];
    return { columns: selects[0]?.value, font: selects[1]?.value };
  });
  if (afterResetSelects.columns !== "single" || afterResetSelects.font !== "standard") throw new Error(`重置未恢复默认：${JSON.stringify(afterResetSelects)}`);
  const prefsAfterReset = await page.evaluate(() => JSON.parse(localStorage.getItem("lv-exam/print-layout-prefs-v1") ?? "null"));
  if (prefsAfterReset?.columns !== "double") throw new Error(`重置未经保存就改了原设置：${JSON.stringify(prefsAfterReset)}`);

  // 保存重置后的默认值
  await page.locator('[data-testid="print-prefs-save"]').click();
  await page.waitForTimeout(200);
  const prefsSavedDefault = await page.evaluate(() => JSON.parse(localStorage.getItem("lv-exam/print-layout-prefs-v1") ?? "null"));
  if (prefsSavedDefault?.columns !== "single" || prefsSavedDefault?.fontSizeMode !== "standard") throw new Error(`重置保存失败：${JSON.stringify(prefsSavedDefault)}`);
  await page.screenshot({ path: join(shotDir, "ks4-mobile-390x844-light-after-reset.png") });

  // 深色 390×844
  await page.evaluate(() => window.__theme(true));
  await page.waitForTimeout(400);
  const dark = await previewMetrics(page);
  await page.screenshot({ path: join(shotDir, "ks4-mobile-390x844-dark.png") });
  if (dark.scrollWidth > dark.innerWidth + 1) throw new Error(`手机深色横向溢出 ${dark.scrollWidth} > ${dark.innerWidth}`);

  await mobileCtx.close();

  // ---------- 1440×900 桌面预览 ----------
  const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desk = await deskCtx.newPage();
  const deskErrors = [];
  desk.on("pageerror", (err) => deskErrors.push(err?.stack ?? String(err)));
  await desk.goto("http://127.0.0.1:4219/");
  await desk.waitForFunction(() => window.__app && window.__plugin, null, { timeout: 20000 });
  await seedQuestions(desk);
  await desk.evaluate(() => window.__theme(false));
  await openWorkshop(desk);
  const desktop = await previewMetrics(desk);
  await desk.screenshot({ path: join(shotDir, "ks4-desktop-1440x900-light.png") });
  if (!desktop.questions || desktop.scrollWidth > desktop.innerWidth + 1) throw new Error(`桌面预览异常 ${JSON.stringify(desktop)}`);
  await deskCtx.close();

  console.log(JSON.stringify({
    ok: true,
    mobile: { viewport: "390x844", initial, afterCancel, afterSave, beforeReset, afterReset, afterResetSelects, dark, pageErrors: errors },
    desktop: { viewport: "1440x900", metrics: desktop, pageErrors: deskErrors },
    shots: [
      "ks4-mobile-390x844-light.png",
      "ks4-mobile-390x844-light-after-reset.png",
      "ks4-mobile-390x844-dark.png",
      "ks4-desktop-1440x900-light.png",
    ].map((name) => join(shotDir, name)),
  }, null, 2));
} catch (error) {
  exitCode = 1;
  console.error(error?.stack ?? String(error));
} finally {
  await browser.close();
  server.close();
}
process.exit(exitCode);
