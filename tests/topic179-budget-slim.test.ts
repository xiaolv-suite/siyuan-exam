// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

describe("12.41 预算瘦身：示例题库数据随 samples 分包懒加载", () => {
  it("samples 分包注册 sampleBankQuestions，六类示例题库都可产出非空题目", async () => {
    await import("../src/chunks/samples");
    const mod = (window as any).__lvChunks?.samples;
    expect(mod).toBeTruthy();
    expect(typeof mod.sampleBankQuestions).toBe("function");
    for (const kind of ["general", "cantonese", "english", "qualification", "k12", "higher"] as const) {
      const list = mod.sampleBankQuestions(kind);
      expect(Array.isArray(list), kind).toBe(true);
      expect(list.length, kind).toBeGreaterThan(0);
      expect(list[0]?.hash, kind).toBeTruthy();
    }
  });

  it("主包 BankDomainService 不再静态引用题目数据函数，生产路径经 loadChunk('samples')", () => {
    const src = readFileSync(join(ROOT, "src/domain/bankService.ts"), "utf8");
    expect(src).not.toMatch(/import\s*\{[^}]*sampleQuestions[^}]*\}\s*from\s*"\.\.\/core\/sampleBank"/);
    expect(src).not.toMatch(/import\s*\{[^}]*SampleQuestions[^}]*\}\s*from\s*"\.\.\/core\/(cantonese|english|qualification|k12|higher)Sample"/);
    expect(src).toMatch(/loadChunk<[\s\S]*?>\("samples"\)/);
  });

  it("samples 分包已登记到发布资源与构建脚本及 chunk 类型", () => {
    const plugin = JSON.parse(readFileSync(join(ROOT, "plugin.json"), "utf8"));
    expect(plugin.publish?.resources).toContain("chunks/samples.js");
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts?.["build:chunks"]).toContain("VITE_CHUNK=samples vite build");
    expect(readFileSync(join(ROOT, "src/libs/chunk-loader.ts"), "utf8")).toMatch(/\|\s*"samples"/);
  });
});
