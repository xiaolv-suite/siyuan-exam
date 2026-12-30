// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

describe("12.41 预算瘦身：示例题库数据随 samples 分包懒加载", () => {
  beforeEach(() => {
    // T-W1-08：共享 libs 底座视为已就位，聚焦 samples 分包注入与重试。
    (window as any).__lvLibs = { lvAiRouter: {} };
  });

  it("samples 分包注册 sampleBankQuestions，六类示例题库都可产出非空题目", async () => {
    await import("../src/chunks/samples");
    const mod = (window as any).__lvChunks?.["siyuan-exam:samples"];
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
    // 门禁清单（防漏打包 404 不受检）：verify-package requiredChunks + 分包回归必含列表
    expect(readFileSync(join(ROOT, "scripts/verify-package.mjs"), "utf8")).toMatch(/"chunks\/samples\.js"/);
    expect(readFileSync(join(ROOT, "tests/v4-slim-exam-chunks.test.ts"), "utf8")).toMatch(/"chunks\/samples\.js"/);
  });

  it("loadChunk('samples') 生产注入失败清 pending/占位节点，二次重试成功且不注入多余 CSS", async () => {
    const { loadChunk, invalidateChunk } = await import("../src/libs/chunk-loader");
    delete (window as any).__lvChunks?.["siyuan-exam:samples"];
    invalidateChunk("samples");
    const tried: string[] = [];
    await expect(loadChunk("samples", {
      version: "2026.12.56",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (name, baseUrl) => {
        tried.push(`${baseUrl}chunks/${name}.js`);
        const s = document.createElement("script");
        s.id = `siyuan-exam-chunk-js-${name}`;
        document.head.appendChild(s);
        throw new Error("network down");
      },
    })).rejects.toThrow("network down");
    expect(tried).toEqual(["/plugins/siyuan-exam/chunks/samples.js"]);
    expect(document.getElementById("siyuan-exam-chunk-js-samples")).toBeNull();
    expect(document.getElementById("siyuan-exam-chunk-css-samples")).toBeNull();
    expect((window as any).__lvChunks?.["siyuan-exam:samples"]).toBeUndefined();

    const fakeSamples = { sampleBankQuestions: () => [] };
    let retryCalls = 0;
    const mod = await loadChunk("samples", {
      version: "2026.12.56",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (name) => {
        retryCalls += 1;
        (window as any).__lvChunks = { ...(window as any).__lvChunks, ["siyuan-exam:" + name]: fakeSamples };
      },
    });
    expect(retryCalls).toBe(1);
    expect(mod).toBe(fakeSamples);
    expect((window as any).__lvChunks["siyuan-exam:samples"]).toBe(fakeSamples);
    expect(document.getElementById("siyuan-exam-chunk-css-samples"), "samples 不是 UI chunk，不注入 CSS").toBeNull();
  });
});
