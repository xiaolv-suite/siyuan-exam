import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = process.cwd();
const LANDING_DIR = join(ROOT, "docs/landing");
const ASSETS_DIR = join(LANDING_DIR, "assets");

const EXPECTED_GIFS = [
  "scene-practice-flow.gif",
  "scene-mock-exam.gif",
  "scene-bank-report.gif",
] as const;

const EXPECTED_PNGS = [
  "shot-today-light.png",
  "shot-mock-light.png",
  "shot-bank-manager.png",
  "shot-report-dark.png",
  "shot-mobile-practice.png",
] as const;

function countGifImageDescriptors(buf: Buffer): number {
  // 统计 GIF Graphic Control Extension 块 (21 F9 04) 数量作为动画帧数下界
  let count = 0;
  for (let i = 0; i < buf.length - 3; i++) {
    if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04) {
      count++;
    }
  }
  return count;
}

describe("T-W4-05 ②：siyuan-exam 独立中英文落地页与真实场景动图契约", () => {
  it("1. 独立中英文落地页存在、离线自包含（零外部 CDN/字体/脚本）且双向互链", () => {
    const zhPath = join(LANDING_DIR, "index.html");
    const enPath = join(LANDING_DIR, "index.en.html");
    expect(existsSync(zhPath)).toBe(true);
    expect(existsSync(enPath)).toBe(true);

    const zhHtml = readFileSync(zhPath, "utf8");
    const enHtml = readFileSync(enPath, "utf8");

    expect(zhHtml).toContain('<html lang="zh-CN">');
    expect(enHtml).toContain('<html lang="en">');

    // 中英互链与主题切换、移动端响应式规则
    expect(zhHtml).toContain('href="index.en.html"');
    expect(enHtml).toContain('href="index.html"');
    for (const [label, html] of [
      ["zh", zhHtml],
      ["en", enHtml],
    ] as const) {
      expect(html, `${label} missing theme toggle`).toContain('id="themeToggle"');
      expect(html, `${label} missing dark theme tokens`).toContain('html[data-theme="dark"]');
      expect(html, `${label} missing mobile responsive media query`).toContain("@media (max-width: 640px)");
      expect(html, `${label} missing reduced motion rule`).toContain("prefers-reduced-motion: reduce");
      expect(html, `${label} missing scene switcher`).toContain('role="tablist"');
      expect(html, `${label} missing lightbox preview`).toContain('id="lightbox"');

      // 离线自包含：禁止外部 CDN 样式、脚本或远程图片
      expect(html, `${label} must not load external scripts`).not.toMatch(/<script[^>]+src=["']https?:\/\//i);
      expect(html, `${label} must not load external stylesheets`).not.toMatch(/<link[^>]+href=["']https?:\/\//i);
      expect(html, `${label} must not embed remote images`).not.toMatch(/<img[^>]+src=["']https?:\/\//i);

      // 面向终端用户的克制文案，禁止内部开发黑话泄漏
      expect(html, `${label} leaked dev jargon`).not.toMatch(/\b(badgeProvider|data-av-id|as any|DOMPurify|LRU 500)\b/);
    }
  });

  it("2. 场景动图（GIF）均为有效多帧 GIF89a，且静态截图均为有效 PNG", () => {
    for (const file of EXPECTED_GIFS) {
      const full = join(ASSETS_DIR, file);
      expect(existsSync(full), `missing gif ${file}`).toBe(true);
      const buf = readFileSync(full);
      expect(buf.subarray(0, 6).toString("ascii"), `${file} must be GIF89a`).toBe("GIF89a");
      expect(countGifImageDescriptors(buf), `${file} must be multi-frame animated GIF`).toBeGreaterThanOrEqual(3);
      expect(statSync(full).size, `${file} should stay lean (<= 1.2 MB)`).toBeLessThanOrEqual(1_200_000);
    }

    const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const file of EXPECTED_PNGS) {
      const full = join(ASSETS_DIR, file);
      expect(existsSync(full), `missing png ${file}`).toBe(true);
      const buf = readFileSync(full);
      expect(buf.subarray(0, 8).equals(PNG_MAGIC), `${file} must be valid PNG`).toBe(true);
      expect(statSync(full).size, `${file} should stay lean (<= 300 KB)`).toBeLessThanOrEqual(300_000);
    }
  });

  it("3. 中英文落地页引用的全部本地资源与相对链接真实存在且无孤立资产", () => {
    const referencedAssets = new Set<string>();
    for (const pageFile of ["index.html", "index.en.html"]) {
      const html = readFileSync(join(LANDING_DIR, pageFile), "utf8");
      const assetMatches = [...html.matchAll(/assets\/([a-zA-Z0-9._-]+\.(?:gif|png|webp|jpg))/g)];
      expect(assetMatches.length, `${pageFile} should reference landing assets`).toBeGreaterThanOrEqual(8);
      for (const m of assetMatches) {
        const assetPath = join(ASSETS_DIR, m[1]);
        expect(existsSync(assetPath), `${pageFile} broken asset ref: ${m[0]}`).toBe(true);
        referencedAssets.add(m[1]);
      }

      // 校验站内相对 href 存在
      const hrefMatches = [...html.matchAll(/href="(?!https?:\/\/|#)([^"]+)"/g)];
      for (const m of hrefMatches) {
        const target = resolve(LANDING_DIR, m[1]);
        expect(existsSync(target), `${pageFile} broken relative href: ${m[1]}`).toBe(true);
      }
    }

    for (const expected of [...EXPECTED_GIFS, ...EXPECTED_PNGS]) {
      expect(referencedAssets.has(expected), `orphan asset not referenced by landing pages: ${expected}`).toBe(true);
    }
  });

  it("4. README.md 与 README.en-US.md 对齐链接到对应语言独立落地页", () => {
    const zhReadme = readFileSync(join(ROOT, "README.md"), "utf8");
    const enReadme = readFileSync(join(ROOT, "README.en-US.md"), "utf8");
    expect(zhReadme).toContain("docs/landing/index.html");
    expect(enReadme).toContain("docs/landing/index.en.html");
  });
});
