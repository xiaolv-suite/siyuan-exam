import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSingleClozeSentence } from "../src/core/cloze";
import { splitMarkdownTableRow } from "../src/core/siyuanDocImporter";

const ROOT = resolve(import.meta.dirname, "..");

describe("F8 混合挖空按原文左→右顺序", () => {
  it("高亮与花括号混合时 answers / spec.blanks 同序", () => {
    const item = parseSingleClozeSentence("==A== 和 {{B}}");
    expect(item).not.toBeNull();
    expect(item?.answers).toEqual(["A", "B"]);
    expect(item?.combinedAnswer).toBe("A;;B");
    expect(item?.stem).toBe("____ 和 ____");
    expect(item?.spec?.blanks.map((b) => b.answers[0])).toEqual(["A", "B"]);
  });

  it("三段混合挖空（花括号 → 高亮 → 花括号）保持左→右", () => {
    const item = parseSingleClozeSentence("{{甲}}、==乙== 与 {{丙}}");
    expect(item?.answers).toEqual(["甲", "乙", "丙"]);
    expect(item?.spec?.blanks.map((b) => b.answers[0])).toEqual(["甲", "乙", "丙"]);
  });
});

describe("F9 挖空掩码占位符碰撞", () => {
  it("原文中的 @@CLOZEMASK_0@@ 字面量不被代码块掩码吞改", () => {
    const item = parseSingleClozeSentence("`code` ==ans== @@CLOZEMASK_0@@");
    expect(item).not.toBeNull();
    expect(item?.answers).toEqual(["ans"]);
    expect(item?.stem).toBe("`code` ____ @@CLOZEMASK_0@@");
  });

  it("原文同时含多个掩码样式字面量也保持原样", () => {
    const item = parseSingleClozeSentence("@@CLOZEMASK_0@@ `x` ==答案== @@CLOZEMASK_1_@@");
    expect(item?.answers).toEqual(["答案"]);
    expect(item?.stem).toBe("@@CLOZEMASK_0@@ `x` ____ @@CLOZEMASK_1_@@");
  });
});

describe("F10 Markdown 表格分列 sentinel 与奇数反斜杠边界", () => {
  it("字面量 @@ESCAPED_TABLE_PIPE@@ / @@ESCAPED_TABLE_SLASH@@ 不被改写", () => {
    expect(splitMarkdownTableRow("| a@@ESCAPED_TABLE_PIPE@@b | c@@ESCAPED_TABLE_SLASH@@d |")).toEqual([
      "a@@ESCAPED_TABLE_PIPE@@b",
      "c@@ESCAPED_TABLE_SLASH@@d",
    ]);
  });

  it("奇数个反斜杠紧邻 |：1 个转义为字面量，3 个保留 2 个反斜杠 + 字面量", () => {
    expect(splitMarkdownTableRow(String.raw`| a \| b | c |`)).toEqual(["a | b", "c"]);
    expect(splitMarkdownTableRow(String.raw`| a \\\| b | c |`)).toEqual([String.raw`a \\| b`, "c"]);
    expect(splitMarkdownTableRow(String.raw`| a \\| b | c |`)).toEqual([String.raw`a \\`, "b", "c"]);
  });

  it("行尾转义管道不被误当外框分隔符；受保护 span 与字面量 DOCMASK 共存", () => {
    expect(splitMarkdownTableRow(String.raw`| a \|`)).toEqual(["a |"]);
    expect(splitMarkdownTableRow("| `x|y` @@DOCMASK_0@@ | c |")).toEqual(["`x|y` @@DOCMASK_0@@", "c"]);
  });
});

describe("AXE-EXAM-01 对比度与可访问名称静态守门", () => {
  function channel(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }
  function contrast(fg: string, bg: string): number {
    const rgb = (h: string) => [0, 2, 4].map((i) => Number.parseInt(h.replace("#", "").slice(i, i + 2), 16));
    const lum = (h: string) => {
      const [r, g, b] = rgb(h);
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const a = lum(fg);
    const b = lum(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  const tokensScss = readFileSync(resolve(ROOT, "src/scss/lv-tokens.scss"), "utf8");
  const darkStart = tokensScss.indexOf('&[data-lv-theme="dark"]');
  const lightBlock = tokensScss.slice(0, darkStart);
  const darkBlock = tokensScss.slice(darkStart);
  function token(block: string, name: string): string {
    const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
    if (!m) throw new Error(`缺少 token ${name}`);
    return m[1];
  }

  it("accent-deep 对 surface/surface-2 的对比度：引导 ≥3:1，激活项/暗色文本 ≥4.5:1", () => {
    for (const [name, block] of [["light", lightBlock], ["dark", darkBlock]] as const) {
      const deep = token(block, "--lv-accent-deep");
      const surface = token(block, "--lv-surface");
      const surface2 = token(block, "--lv-surface-2");
      expect(contrast(deep, surface2), `${name} onboarding surface-2`).toBeGreaterThanOrEqual(3);
      expect(contrast(deep, surface), `${name} surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(deep, surface2), `${name} surface-2`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("引导数字与轨道暗色激活态使用高对比 accent-deep token", () => {
    const entry = readFileSync(resolve(ROOT, "src/ui/practice/EntryStudioView.svelte"), "utf8");
    const rail = readFileSync(resolve(ROOT, "src/ui/shared/Rail.svelte"), "utf8");
    expect(entry).toContain(".lv-onboard-no { position: absolute; right: 12px; top: 8px; font-size: 26px; font-weight: var(--lv-font-weight-bold); letter-spacing: -0.02em; color: var(--lv-accent-deep); }");
    expect(rail).toMatch(/\.lv-quick-create \{[\s\S]*?background: var\(--lv-accent-soft\);[\s\S]*?color: var\(--lv-accent-deep\);/);
    expect(rail).toMatch(/\.lv-rail-btn\.on \{[\s\S]*?background: var\(--lv-accent-soft\);[\s\S]*?color: var\(--lv-accent-deep\);/);
  });

  it("三处 palette 按钮不再用不含可见文字的 aria-label 覆盖可访问名称", () => {
    for (const rel of ["src/ui/mock/MockTab.svelte", "src/ui/practice/PracticeTopBar.svelte", "src/ui/report/ReportTab.svelte"]) {
      const src = readFileSync(resolve(ROOT, rel), "utf8");
      expect(src, rel).toContain("lv-palette-btn");
      expect(src, rel).toContain("lv-palette-label");
      expect(src, rel).not.toContain('aria-label="打开全局命令面板"');
    }
  });
});
