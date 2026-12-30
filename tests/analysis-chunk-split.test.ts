// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NON_CSS_CHUNKS, invalidateChunk, loadChunk, loadExamTools } from "@/libs/chunk-loader";
import { AppSyncExportService } from "@/domain/appSyncExportService";

const ROOT = join(import.meta.dirname, "..");

afterEach(() => {
  invalidateChunk("analysis");
});

describe("exam main-chunk slim: analysis lazy chunk", () => {
  it("manifest / build chain / chunk-loader declare the non-CSS analysis chunk", () => {
    const plugin = JSON.parse(readFileSync(join(ROOT, "plugin.json"), "utf8"));
    expect(plugin.publish.resources).toContain("chunks/analysis.js");
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts["build:chunks"]).toContain("VITE_CHUNK=analysis vite build");
    expect(readFileSync(join(ROOT, "vite.config.ts"), "utf8")).toContain('"analysis"');
    expect(readFileSync(join(ROOT, "scripts/verify-package.mjs"), "utf8")).toContain('"chunks/analysis.js"');
    expect(readFileSync(join(ROOT, "src/libs/chunk-loader.ts"), "utf8")).toMatch(/\|\s*"analysis"/);
    expect(NON_CSS_CHUNKS.has("analysis")).toBe(true);
  });

  it("loadExamTools returns all moved low-frequency functions (test-env source fallback) and registers the chunk module", async () => {
    const tools = await loadExamTools();
    for (const fn of [
      "generateReadinessReport",
      "exportReadinessReportMarkdown",
      "assembleAdaptiveSprintPaper",
      "buildKnowledgeGraph",
      "planClearancePath",
      "parseQuestionsFromSiyuanDoc",
      "parseQuestionsFromSiyuanDocBatch",
      "buildReportFromTaggedBlocks",
      "generateItemQualityAuditReport",
      "generateABExamPapers",
      "calculateMilestones",
      "exportQuestionsToGift",
      "listExamBlueprintPresets",
      "predictPaperDifficulty",
      "extractCardsFromExcerpt",
      "sampleWeakSpotDrill",
      "masteryByKp",
      "renderMathDiagramsInText",
    ]) {
      expect(typeof (tools as any)[fn], fn).toBe("function");
    }
    expect(typeof (window as any).__lvChunks?.["siyuan-exam:analysis"]).toBe("object");
  });

  it("loadChunk('analysis') failed injection fails explicitly; retry succeeds from registry", async () => {
    await expect(
      loadChunk("analysis", {
        version: "2026.12.56",
        baseCandidates: ["/plugins/siyuan-exam/"],
        scriptInjector: async () => {
          throw new Error("network down");
        },
      }),
    ).rejects.toThrow("network down");
    expect((window as any).__lvChunks?.["siyuan-exam:analysis"]).toBeUndefined();

    const fake = { generateReadinessReport: () => ({ ok: true }) };
    const mod = await loadChunk("analysis", {
      version: "2026.12.56",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (name) => {
        (window as any).__lvChunks = { ...(window as any).__lvChunks, ["siyuan-exam:" + name]: fake };
      },
    });
    expect(mod).toBe(fake);
    expect(await loadExamTools()).toBe(fake);
  });

  it("AppSyncExportService low-frequency export works through the analysis chunk without behavior change", async () => {
    const q = {
      id: "q1",
      type: "single",
      stem: "1+1=?",
      options: ["1", "2"],
      answer: "B",
      kp: "算术",
      difficulty: 1,
      score: 1,
    };
    const app: any = {
      listBanks: () => [{ id: "bank-1", name: "测试题库" }],
      listQuestions: async () => [q],
    };
    const svc = new AppSyncExportService(app);
    const gift = await svc.exportQuestionsToGift("bank-1");
    expect(gift).toContain("1+1=?");
    const presets = await svc.listExamBlueprintPresets();
    expect(Array.isArray(presets)).toBe(true);
  });

  it("main entry stops re-exporting unused app-exports and static analysis modules; AppSyncExportService routes through loadExamTools", () => {
    const appSrc = readFileSync(join(ROOT, "src/app.ts"), "utf8");
    expect(appSrc).not.toContain('export * from "./app-exports"');
    const syncSrc = readFileSync(join(ROOT, "src/domain/appSyncExportService.ts"), "utf8");
    expect(syncSrc).toContain("loadExamTools");
    for (const mod of [
      "readinessRadar",
      "adaptiveMockAssembler",
      "knowledgeGraphPath",
      "siyuanDocImporter",
      "itemAnalysis",
      "paperSnapshot",
      "milestones",
      "formatExporter",
      "examPresets",
      "paperAudit",
    ]) {
      expect(syncSrc).not.toContain(`await import("../core/${mod}")`);
    }
    expect(syncSrc).not.toContain('await import("../core/report")');
  });
});
