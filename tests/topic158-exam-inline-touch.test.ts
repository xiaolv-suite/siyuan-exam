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
    const coarse = base.slice(base.indexOf("/* —— 移动端与触控屏最小触控目标保护"));
    // topic#203（孙堃 msg#23143）：主按钮/输入/下拉保持 44px !important；真实交互 chip（button.lv-chip / [role="button"] / .lv-chip--tap）视觉收至 30px + 44px 纵向隐形热区，不再撑大视觉高度。
    expect(coarse).toMatch(/\.lv-btn,\s*\n\s*\.lv-select,\s*\n\s*\.lv-input,\s*\n\s*\.lv-textarea\s*\{[^}]*min-height:\s*44px\s*!important;/s);
    expect(coarse).toMatch(/\.lv-btn\s*\{[^}]*min-width:\s*44px\s*!important;/s);
    expect(coarse).toMatch(/button\.lv-chip,\s*\n\s*\.lv-chip\[role="button"\],\s*\n\s*\.lv-chip--tap\s*\{[^}]*min-height:\s*30px;[\s\S]*?&::before\s*\{[^}]*height:\s*44px;/s);
    // 不能再有裸 .lv-chip（通配会误伤 424 个静态 span + 9 div + 1 p 静态展示标签）。
    expect(coarse, "裸 .lv-chip 不得出现在 44px 规则里").not.toMatch(/(^|[\s,{])\.lv-chip\s*[,{]/m);
    expect(coarse).toMatch(/\.lv-touch-h-28,\s*\n\s*\.lv-touch-h-30,\s*\n\s*\.lv-touch-h-36\s*\{[^}]*height:\s*44px\s*!important;/s);
    expect(coarse).toMatch(/\.lv-touch-sq-30\s*\{[^}]*width:\s*44px\s*!important;[^}]*height:\s*44px\s*!important;[^}]*min-width:\s*44px\s*!important;[^}]*min-height:\s*44px\s*!important;/s);
  });

  it("可点 label.lv-chip（含 checkbox）带 .lv-chip--tap；静态 span/div/p.lv-chip 不带", () => {
    const tapTags: string[] = [];
    const missingTap: string[] = [];
    const labelRe = /<label\b[^>]*class\s*=\s*"[^"]*lv-chip[^"]*"[^>]*>[\s\S]*?<\/label>/g;
    for (const file of walk(path.join(ROOT, "src"))) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      let m: RegExpExecArray | null;
      while ((m = labelRe.exec(src))) {
        const block = m[0];
        const openTag = block.slice(0, block.indexOf(">"));
        const hasCheckbox = /<input\b[^>]*type\s*=\s*["']checkbox["']/.test(block);
        if (hasCheckbox && !/lv-chip--tap/.test(openTag)) missingTap.push(`${rel} :: ${openTag.replace(/\s+/g, " ").slice(0, 120)}`);
      }
      for (const t of src.matchAll(/<([a-z]+)\b[^>]*class\s*=\s*"[^"]*lv-chip--tap[^"]*"[^>]*>/g)) tapTags.push(`${rel} <${t[1]}>`);
    }
    expect(missingTap, missingTap.join("\n")).toEqual([]);
    expect(tapTags.length).toBe(3);
    expect(tapTags.every((t) => /<label>/.test(t)), tapTags.join("\n")).toBe(true);
  });
});
