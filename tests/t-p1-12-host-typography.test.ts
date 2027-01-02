import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const tokensScss = read("src/scss/lv-tokens.scss");
const baseScss = read("src/scss/lv-base.scss");
const indexScss = read("src/index.scss");

function ratioOf(block: string, name: string): number {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`${escaped}\\s*:\\s*calc\\(var\\(--lvf\\)\\s*\\*\\s*([0-9]*\\.?[0-9]+)\\)\\s*;`));
  expect(match, `${name} should be calc(var(--lvf) * ratio)`).toBeTruthy();
  return Number(match![1]);
}

describe("T-P1-12 宿主字体/字号跟随", () => {
  it("根作用域声明 --lvf 跟随宿主 --b3-font-size，默认 16px", () => {
    expect(tokensScss).toMatch(/--lvf\s*:\s*var\(--b3-font-size\s*,\s*16px\)\s*;/);
  });

  it("所有命名字号 token 使用 calc(var(--lvf) * ratio)，16px 默认值不变", () => {
    const expected16: Record<string, number> = {
      "--lv-font-size-xs": 12,
      "--lv-font-size-sm": 12,
      "--lv-font-size-meta": 12.5,
      "--lv-font-size-body": 13.5,
      "--lv-font-size-md": 14,
      "--lv-font-size-h3": 15,
      "--lv-font-size-h2": 17,
      "--lv-font-size-h1": 28,
      "--lv-font-size-display": 46,
      "--lv-font-size-compact": 12,
      "--lv-font-size-label": 12,
      "--lv-font-size-caption": 12,
      "--lv-font-size-body-compact": 13,
      "--lv-font-size-body-emphasis": 14.5,
      "--lv-font-size-stat": 19,
      "--lv-font-size-kpi": 30,
      "--lv-font-size-kpi-mobile": 24,
      "--lv-font-size-paper": 18,
    };
    for (const [name, px] of Object.entries(expected16)) {
      const ratio = ratioOf(tokensScss, name);
      expect(ratio * 16, name).toBeCloseTo(px, 5);
    }
  });

  it("宿主 --b3-font-size 变为 20px 时整条字阶按 20/16 等比缩放", () => {
    const scale = 20 / 16;
    const tokens: Array<[string, number, number]> = [
      ["--lv-font-size-xs", 12, 15],
      ["--lv-font-size-meta", 12.5, 15.625],
      ["--lv-font-size-body", 13.5, 16.875],
      ["--lv-font-size-h1", 28, 35],
      ["--lv-font-size-display", 46, 57.5],
      ["--lv-font-size-kpi", 30, 37.5],
      ["--lv-font-size-paper", 18, 22.5],
    ];
    for (const [name, px16, px20] of tokens) {
      expect(ratioOf(tokensScss, name) * 20, name).toBeCloseTo(px20, 5);
      expect(ratioOf(tokensScss, name) * 20, name).toBeCloseTo(px16 * scale, 5);
    }
    for (const [name, px16] of [
      ["--lv-font-size-h1", 16],
      ["--lv-font-size-display", 20],
      ["--lv-font-size-kpi", 18],
      ["--lv-font-size-kpi-mobile", 18],
      ["--lv-font-size-xs", 12],
      ["--lv-font-size-label", 12],
      ["--lv-font-size-caption", 12],
    ] as const) {
      expect(ratioOf(indexScss, name) * 16).toBeCloseTo(px16, 5);
      expect(ratioOf(indexScss, name) * 20).toBeCloseTo(px16 * scale, 5);
    }
  });

  it("根容器字体族跟随宿主 --b3-font-family，字号跟随 --lvf", () => {
    expect(baseScss).toMatch(
      /\.lv-exam-tab,\s*\n\.lv-exam-root\s*\{[^}]*font-family:\s*var\(--b3-font-family,\s*-apple-system,[^;]*sans-serif\);[^}]*font-size:\s*var\(--lvf\);/s
    );
  });

  it("应用样式与组件的 font-family 使用宿主变量，保留导出/打印显式字体", () => {
    const appFiles = [
      "src/scss/lv-base.scss",
      "src/index.scss",
      ...fs
        .readdirSync(path.join(ROOT, "src/ui"), { recursive: true })
        .map((p) => String(p))
        .filter((p) => p.endsWith(".svelte"))
        .map((p) => `src/ui/${p.replace(/\\/g, "/")}`),
    ];
    for (const rel of appFiles) {
      const text = read(rel);
      for (const match of text.matchAll(/font-family\s*:\s*([^;"}]+)/g)) {
        const value = match[1].trim();
        if (value === "inherit") continue;
        expect(
          /^var\(--b3-font-family(-code)?\b/.test(value),
          `${rel}: font-family should use host var, got ${value}`
        ).toBe(true);
      }
    }
    for (const rel of ["src/core/printPro.ts", "src/core/printSheet.ts", "src/core/fullReportHtml.ts", "src/core/math.ts"]) {
      const text = read(rel);
      expect(text, rel).toMatch(/font-family\s*:/);
      expect(text, rel).not.toContain("var(--b3-font-family");
    }
  });
});
