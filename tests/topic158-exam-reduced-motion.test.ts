import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const base = fs.readFileSync(path.join(ROOT, "src", "scss", "lv-base.scss"), "utf8");

function reducedBlock(): string {
    const start = base.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(start).toBeGreaterThanOrEqual(0);
    const open = base.indexOf("{", start);
    let depth = 0;
    for (let i = open; i < base.length; i += 1) {
        if (base[i] === "{") depth += 1;
        else if (base[i] === "}") {
            depth -= 1;
            if (depth === 0) return base.slice(start, i + 1);
        }
    }
    throw new Error("unterminated reduced-motion block");
}

describe("topic#158 WP3 · 考试 reduced-motion 统一", () => {
    it("body 级 .lv-exam-trace-overlay 纳入根列表并命中自身/伪元素/后代", () => {
        const block = reducedBlock();
        expect(block).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*:where\([\s\S]*?\.lv-exam-trace-overlay\s*\)/);
        expect(block).toMatch(/&,\s*&::before,\s*&::after,\s*\*,\s*\*::before,\s*\*::after\s*\{/);
    });

    it("关闭循环/位移动画并保留 authored opacity 过渡（不再 blanket transition:none）", () => {
        const block = reducedBlock();
        expect(block).toContain("animation: none !important;");
        expect(block).toContain("transition-property: opacity !important;");
        expect(block).not.toMatch(/transition:\s*none\s*!important/);
        // 原 body 级脉冲动画仍存在于基础样式，但在 reduced 下被上述规则关闭
        expect(base).toMatch(/\.lv-exam-trace-overlay\s*\{[\s\S]*?animation:\s*lvExamTracePulse\s+1\.6s/);
    });
});
