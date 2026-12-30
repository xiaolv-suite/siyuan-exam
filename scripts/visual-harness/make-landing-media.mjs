// ============================================================
// 小驴考试独立中英文落地页真实截图与场景动图（GIF）生成脚本
// 用法：
//   pnpm run build:chunks && pnpm run build:harness
//   node scripts/visual-harness/make-landing-media.mjs
// 产出（docs/landing/assets/）：
//   - scene-practice-flow.gif  （场景动图 1：今日驾驶舱 → 快速刷题 → 选中作答 → 实时判分与解析 → 下一题）
//   - scene-mock-exam.gif      （场景动图 2：模考场蓝图配置 → 进入限时考场 → 作答与 CBT 答题卡跳题 → 标旗复查）
//   - scene-bank-report.gif    （场景动图 3：题库管理中心 → 紧凑清单/错题本 → 学情证据报告 亮/暗双主题与图表）
//   - shot-today-light.png     （静态高清图：今日备考驾驶舱 · 亮色）
//   - shot-bank-manager.png    （静态高清图：题库管理中心 · 亮色）
//   - shot-report-dark.png     （静态高清图：学情证据报告 · 暗色）
//   - shot-mobile-practice.png （静态高清图：390×844 Android 移动端响应界面）
// ============================================================
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { launchHarnessBrowser } from "./browser.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const HARNESS_DIR = resolve(REPO_ROOT, "output/harness");
const DIST_CHUNKS_DIR = resolve(REPO_ROOT, "dist/chunks");
const FRAMES_DIR = resolve(REPO_ROOT, "output/landing-frames");
const OUT_DIR = resolve(REPO_ROOT, "docs/landing/assets");

if (!existsSync(join(HARNESS_DIR, "index.html"))) {
  console.error("✗ 缺少 output/harness/index.html，请先运行：pnpm run build:harness");
  process.exit(1);
}

rmSync(FRAMES_DIR, { recursive: true, force: true });
mkdirSync(FRAMES_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

const server = createServer((req, res) => {
  const cleanPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
  let filePath = join(HARNESS_DIR, cleanPath === "/" ? "index.html" : cleanPath);

  const chunkMatch = cleanPath.match(/(?:\/plugins\/siyuan-exam)?\/chunks\/([a-zA-Z0-9_-]+\.(?:js|css))$/);
  if (chunkMatch) {
    filePath = join(DIST_CHUNKS_DIR, chunkMatch[1]);
  }

  try {
    const body = readFileSync(filePath);
    res.writeHead(200, { "content-type": MIME[extname(filePath)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const addr = server.address();
const baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 4215}/?landing=1`;

const browser = await launchHarnessBrowser({ headless: true });

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.122 Mobile Safari/537.36";

async function createCleanPage({ width = 1280, height = 800, scale = 1, mobile = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    ...(mobile
      ? {
          userAgent: ANDROID_UA,
          isMobile: true,
          hasTouch: true,
        }
      : {}),
  });
  await ctx.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "#bar{display:none!important}#stage{height:100vh!important}";
      document.head.appendChild(s);
    });
  });
  const page = await ctx.newPage();
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof window.__theme === "function" && typeof window.__show === "function", {
    timeout: 15000,
  });
  await page.locator(".lv-shell").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(700);
  return { ctx, page };
}

async function captureFrame(page, dir, idx) {
  const file = join(dir, `frame-${String(idx).padStart(2, "0")}.png`);
  await page.screenshot({ path: file });
  return file;
}

function encodeGifWithPillow(frameSpecs, outGifPath, targetWidth = 960) {
  const pyCode = `
import json, sys
from PIL import Image

specs = json.loads(sys.argv[1])
out_path = sys.argv[2]
target_w = int(sys.argv[3])

frames = []
durations = []
for item in specs:
    im = Image.open(item["path"]).convert("RGB")
    if im.width > target_w:
        ratio = target_w / im.width
        im = im.resize((target_w, max(1, int(round(im.height * ratio)))), Image.Resampling.LANCZOS)
    q = im.quantize(colors=160, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    frames.append(q)
    durations.append(int(item["ms"]))

frames[0].save(
    out_path,
    save_all=True,
    append_images=frames[1:],
    duration=durations,
    loop=0,
    optimize=True,
    disposal=2,
)
print(f"OK frames={len(frames)} size={frames[0].size[0]}x{frames[0].size[1]}")
`;
  const out = execFileSync("python", ["-c", pyCode, JSON.stringify(frameSpecs), outGifPath, String(targetWidth)], {
    encoding: "utf8",
  });
  console.log(`✓ GIF ${outGifPath.replace(REPO_ROOT + "\\", "")} (${(statSync(outGifPath).size / 1024).toFixed(1)} KB) ${out.trim()}`);
}

function optimizePngWithPillow(rawPath, outPngPath, targetWidth = 1280) {
  const pyCode = `
import sys
from PIL import Image

src, dst, max_w = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src).convert("RGBA")
if im.width > max_w:
    ratio = max_w / im.width
    im = im.resize((max_w, max(1, int(round(im.height * ratio)))), Image.Resampling.LANCZOS)
# Palette-quantized PNG keeps crisp UI edges at ~1/3 file size
pal = im.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
pal.save(dst, format="PNG", optimize=True)
print(f"OK size={pal.size[0]}x{pal.size[1]}")
`;
  const out = execFileSync("python", ["-c", pyCode, rawPath, outPngPath, String(targetWidth)], { encoding: "utf8" });
  console.log(`✓ PNG ${outPngPath.replace(REPO_ROOT + "\\", "")} (${(statSync(outPngPath).size / 1024).toFixed(1)} KB) ${out.trim()}`);
}

try {
  // =========================================================================
  // 场景 1：主动回忆刷题闭环（scene-practice-flow.gif + shot-today-light.png）
  // =========================================================================
  {
    const dir = join(FRAMES_DIR, "practice");
    mkdirSync(dir, { recursive: true });
    const { ctx, page } = await createCleanPage({ width: 1280, height: 800, scale: 1 });
    await page.evaluate(() => {
      window.__theme(false);
      window.__show("practice");
    });
    await page.waitForTimeout(900);

    const frames = [];
    // Frame 1: 今日备考驾驶舱
    const f1 = await captureFrame(page, dir, 1);
    frames.push({ path: f1, ms: 1700 });
    optimizePngWithPillow(f1, join(OUT_DIR, "shot-today-light.png"), 1280);

    // Frame 2: 点击「快速自测」进入主动回忆做题心流（避免首题必为数值/多空错题）
    const quickBtn = page.locator('#app button:has-text("快速自测")').first();
    if (await quickBtn.isVisible().catch(() => false)) {
      await quickBtn.click();
    } else {
      await page.locator("#app button.lv-btn--primary").first().click();
    }
    await page.waitForTimeout(900);
    frames.push({ path: await captureFrame(page, dir, 2), ms: 1500 });

    // Frame 3: 按当前题型自动作答（选择题点选项，填空/简答填文本，保证 100% 确定性）
    const optCount = await page.locator("#app button.lv-opt").count();
    if (optCount > 0) {
      await page.locator("#app button.lv-opt").nth(optCount > 2 ? 2 : 0).click();
    } else {
      const inputs = page.locator('#app input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), #app textarea');
      const inCount = await inputs.count();
      for (let i = 0; i < inCount; i++) {
        const el = inputs.nth(i);
        if (await el.isVisible().catch(() => false)) {
          await el.fill(i === 0 ? "340" : "光年");
        }
      }
    }
    await page.waitForTimeout(550);
    frames.push({ path: await captureFrame(page, dir, 3), ms: 1300 });

    // Frame 4: 确认作答，展示实时判分与解析反馈
    const submitBtn = page.locator('#app button:has-text("确认作答")').first();
    if ((await submitBtn.isVisible().catch(() => false)) && (await submitBtn.isEnabled().catch(() => false))) {
      await submitBtn.click();
      await page.waitForTimeout(750);
      frames.push({ path: await captureFrame(page, dir, 4), ms: 1900 });
    }

    // Frame 5: 进入下一题
    const nextBtn = page.locator('#app button:has-text("下一题")').first();
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(750);
      frames.push({ path: await captureFrame(page, dir, 5), ms: 1500 });
    }

    encodeGifWithPillow(frames, join(OUT_DIR, "scene-practice-flow.gif"), 960);
    await ctx.close();
  }

  // =========================================================================
  // 场景 2：全真限时模考闭环（scene-mock-exam.gif + shot-mock-light.png）
  // =========================================================================
  {
    const dir = join(FRAMES_DIR, "mock");
    mkdirSync(dir, { recursive: true });
    const { ctx, page } = await createCleanPage({ width: 1280, height: 800, scale: 1 });
    await page.evaluate(() => {
      window.__theme(false);
      window.__show("mock");
    });
    await page.waitForTimeout(1000);

    const frames = [];
    // Frame 1: 模考蓝图与组卷配置
    const f1 = await captureFrame(page, dir, 1);
    frames.push({ path: f1, ms: 1800 });
    optimizePngWithPillow(f1, join(OUT_DIR, "shot-mock-light.png"), 1280);

    // Frame 2: 开始限时模考
    const startBtn = page.locator('#app button:has-text("开始模考")').first();
    if (await startBtn.isVisible().catch(() => false)) {
      await startBtn.click();
      await page.waitForTimeout(1000);
      frames.push({ path: await captureFrame(page, dir, 2), ms: 1600 });

      // Frame 3: 第 1 题选答 + 标旗
      await page.locator("#app button.lv-opt").first().click().catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('#app button:has-text("标记此题")').first().click().catch(() => {});
      await page.waitForTimeout(450);
      frames.push({ path: await captureFrame(page, dir, 3), ms: 1500 });

      // Frame 4: 通过 CBT 答题卡跳到第 2 题并作答
      const cardBtn = page.locator("#app .lv-sheet button, #app .lv-card-grid button").nth(1);
      if (await cardBtn.isVisible().catch(() => false)) {
        await cardBtn.click();
      } else {
        await page.locator('#app button:has-text("下一题")').first().click().catch(() => {});
      }
      await page.waitForTimeout(600);
      await page.locator("#app button.lv-opt").nth(1).click().catch(() => {});
      await page.waitForTimeout(450);
      frames.push({ path: await captureFrame(page, dir, 4), ms: 1700 });
    }

    encodeGifWithPillow(frames, join(OUT_DIR, "scene-mock-exam.gif"), 960);
    await ctx.close();
  }

  // =========================================================================
  // 场景 3：题库管理 + 错题本 + 学情证据报告（亮/暗双主题）
  //   (scene-bank-report.gif + shot-bank-manager.png + shot-report-dark.png)
  // =========================================================================
  {
    const dir = join(FRAMES_DIR, "bank-report");
    mkdirSync(dir, { recursive: true });
    const { ctx, page } = await createCleanPage({ width: 1280, height: 800, scale: 1 });
    await page.evaluate(() => {
      window.__theme(false);
      window.__show("practice");
    });
    await page.waitForTimeout(800);

    const frames = [];

    // Frame 1: 点击左侧主导航「题库」打开全页题库管理中心（避开顶部“当前题库”项目卡）
    const bankNav = page.locator('.lv-rail button.lv-rail-btn:has-text("题库")').first();
    if (await bankNav.isVisible().catch(() => false)) {
      await bankNav.click();
      await page.waitForTimeout(1200);
      const fBank = await captureFrame(page, dir, 1);
      frames.push({ path: fBank, ms: 1800 });
      optimizePngWithPillow(fBank, join(OUT_DIR, "shot-bank-manager.png"), 1280);

      // Frame 2: 切到紧凑清单视图
      const listBtn = page.locator('#app button:has-text("清单")').first();
      if (await listBtn.isVisible().catch(() => false)) {
        await listBtn.click();
        await page.waitForTimeout(600);
        frames.push({ path: await captureFrame(page, dir, 2), ms: 1500 });
      }
    }

    // Frame 3: 点击左侧主导航「错题本」
    const wrongNav = page.locator('.lv-rail button.lv-rail-btn:has-text("错题本")').first();
    if (await wrongNav.isVisible().catch(() => false)) {
      await wrongNav.click();
      await page.waitForTimeout(1200);
      frames.push({ path: await captureFrame(page, dir, 3), ms: 1500 });
    }

    // Frame 4: 学情证据报告（亮色）
    await page.evaluate(() => {
      window.__theme(false);
      window.__show("report");
    });
    await page.waitForTimeout(1100);
    frames.push({ path: await captureFrame(page, dir, 4), ms: 1600 });

    // Frame 5: 学情证据报告（暗色 + 滚至图表与热力图）
    await page.evaluate(() => {
      window.__theme(true);
    });
    await page.waitForTimeout(500);
    const fReportDarkTop = await captureFrame(page, dir, 5);
    frames.push({ path: fReportDarkTop, ms: 1700 });
    optimizePngWithPillow(fReportDarkTop, join(OUT_DIR, "shot-report-dark.png"), 1280);

    await page.evaluate(() => {
      document.querySelectorAll(".lv-main, .lv-pad").forEach((el) => {
        el.scrollTop = 540;
      });
    });
    await page.waitForTimeout(500);
    frames.push({ path: await captureFrame(page, dir, 6), ms: 1800 });

    encodeGifWithPillow(frames, join(OUT_DIR, "scene-bank-report.gif"), 960);
    await ctx.close();
  }

  // =========================================================================
  // 静态高清图 4：390×844 Android 移动端响应视图（shot-mobile-practice.png）
  // =========================================================================
  {
    const dir = join(FRAMES_DIR, "mobile");
    mkdirSync(dir, { recursive: true });
    const { ctx, page } = await createCleanPage({ width: 390, height: 844, scale: 2, mobile: true });
    await page.evaluate(() => {
      window.__theme(false);
      window.__show("practice");
    });
    await page.waitForTimeout(900);
    const rawMobile = await captureFrame(page, dir, 1);
    optimizePngWithPillow(rawMobile, join(OUT_DIR, "shot-mobile-practice.png"), 780);
    await ctx.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  rmSync(FRAMES_DIR, { recursive: true, force: true });
}

console.log("完成全部落地页真实截图与场景动图生成 →", OUT_DIR);
