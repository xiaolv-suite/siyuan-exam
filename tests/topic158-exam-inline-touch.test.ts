// topic#158 WP2：考试 42 处 inline 触控热区收敛到命名工具类 + coarse/窄屏 ≥44×44。
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith(".svelte")) out.push(p);
  }
  return out;
}

function interactiveTags(source: string): string[] {
  const tags: string[] = [];
  const re = /<(button|select|input|textarea|summary)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    let j = re.lastIndex;
    let depth = 0;
    let quote: string | null = null;
    for (; j < source.length; j++) {
      const ch = source[j];
      if (quote) {
        if (ch === quote && source[j - 1] !== "\\") quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      else if (ch === ">" && depth === 0) break;
    }
    tags.push(source.slice(m.index, j + 1));
    re.lastIndex = j + 1;
  }
  return tags;
}

describe("topic#158 考试：WP2 inline 触控热区收敛", () => {
  it("交互元素内联 style 不再含 <44px 的 width/min-width/height/min-height 固定尺寸", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(ROOT, "src"))) {
      for (const tag of interactiveTags(fs.readFileSync(file, "utf8"))) {
        const style = /\bstyle\s*=\s*"([^"]*)"/.exec(tag)?.[1] ?? "";
        for (const m of style.matchAll(/(?:min-)?(?:height|width)\s*:\s*([0-9.]+)px/g)) {
          if (parseFloat(m[1]) < 44) offenders.push(`${path.relative(ROOT, file)} :: ${tag.replace(/\s+/g, " ").slice(0, 120)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("工具类保留桌面原尺寸，并定义 coarse/窄屏 44px 覆盖", () => {
    const base = read("src/scss/lv-base.scss");
    for (const cls of [
      "lv-touch-minh-24", "lv-touch-minh-28", "lv-touch-minh-30", "lv-touch-minh-32",
      "lv-touch-minh-36", "lv-touch-minh-40", "lv-touch-h-28", "lv-touch-h-30", "lv-touch-h-36",
      "lv-touch-minw-28", "lv-touch-minw-30", "lv-touch-minw-36", "lv-touch-sq-30",
    ]) {
      expect(base, `缺少桌面工具类 .${cls}`).toMatch(new RegExp(`\\.${cls}\\s*\\{[^}]*`));
    }
    const coarse = base.slice(base.lastIndexOf("@media (max-width: 680px), (pointer: coarse)"));
    expect(coarse).toMatch(/\.lv-btn,\s*\n\s*\.lv-chip,\s*\n\s*\.lv-select,\s*\n\s*\.lv-input,\s*\n\s*\.lv-textarea\s*\{[^}]*min-height:\s*44px\s*!important;/s);
    expect(coarse).toMatch(/\.lv-touch-h-28,\s*\n\s*\.lv-touch-h-30,\s*\n\s*\.lv-touch-h-36\s*\{[^}]*height:\s*44px\s*!important;/s);
    expect(coarse).toMatch(/\.lv-touch-sq-30\s*\{[^}]*width:\s*44px\s*!important;[^}]*height:\s*44px\s*!important;[^}]*min-width:\s*44px\s*!important;[^}]*min-height:\s*44px\s*!important;/s);
  });
});
