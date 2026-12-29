import { describe, expect, it } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AppSyncExportService } from "@/domain/appSyncExportService";
import { sanitizeArrayPrototypeForPdfJs } from "@/libs/chunk-loader";
import { sanitizeArrayPrototypeForPdfJs as sanitizeInPdfCore } from "@/core/pdfImport";

const ROOT = resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 2 路2 · 小驴考试 3 项同类地雷全清回归", () => {
  it("1. 解除宽屏做题卡 660px 硬限，使用自适应容器宽度", () => {
    const sessionSvelte = read("src/ui/practice/PracticeSessionView.svelte");
    expect(sessionSvelte).not.toMatch(/\.lv-session-main\s+\.lv-card\s*\{[^}]*max-width:\s*660px/);
    expect(sessionSvelte).toMatch(/\.lv-session-main\s+\.lv-card\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*min\(100%,\s*clamp\(720px,\s*84cqi,\s*960px\)\)/);
  });

  it("2. 移除来源筛选 .slice(0, 30) 静默截断", () => {
    const practiceTab = readPracticeSource();
    expect(practiceTab).toMatch(/const sourceOptions = \$derived\([\s\S]*?filter\(Boolean\)\)\]\.sort\(/);
    expect(practiceTab).not.toMatch(/sourceOptions[\s\S]{0,160}\.slice\(0,\s*30\)/);
  });

  it("3. 导入文档空查询不自动拉取 100 篇文档并隐藏「全选」，且显式限制最近列表", async () => {
    const practiceTab = readPracticeSource();
    const host = read("src/chunks/StudioImportHost.svelte");
    const importView = read("src/ui/practice/ImportStudioView.svelte");
    const siyuanView = read("src/ui/practice/SiyuanStudioView.svelte");
    const drawer = read("src/ui/practice/QuestionPeekDrawer.svelte");

    // 切到 siyuan 视图不自动拉取空查询 100 篇文档
    expect(practiceTab).not.toMatch(/if\s*\(next === "siyuan"\)[\s\S]{0,120}doSearchDocs\(""\)/);
    expect(practiceTab).toMatch(/async function doSearchDocs[\s\S]{0,160}if\s*\(!query\)\s*\{\s*siyuanDocCandidates\s*=\s*\[\]/);
    expect(host).toMatch(/async function doSearchDocs[\s\S]{0,160}if\s*\(!query\)\s*\{\s*siyuanDocCandidates\s*=\s*\[\]/);
    expect(drawer).toMatch(/async function searchDocsForDrawer[\s\S]{0,160}if\s*\(!clean\)\s*\{\s*drawerDocCandidates\s*=\s*\[\]/);

    // 仅在关键词非空时展示「全选」与「全部提取」批量栏
    expect(importView).toMatch(/\{#if docSearchQuery\.trim\(\)\}[\s\S]*?onToggleSelectAllDocs/);
    expect(siyuanView).toMatch(/\{#if docSearchQuery\.trim\(\)\}[\s\S]*?onToggleSelectAllDocs/);

    // searchSiyuanDocs 支持显式小批量 limit=10
    let seenSql = "";
    const fakeApp = {
      kernelOnline: true,
      bridge: {
        async sql(stmt: string) {
          seenSql = stmt;
          return [];
        },
      },
    } as unknown as ConstructorParameters<typeof AppSyncExportService>[0];
    const svc = new AppSyncExportService(fakeApp);
    await svc.searchSiyuanDocs("", 10);
    expect(seenSql).toContain("LIMIT 10");
  });

  it("4. PDF.js 加载与解析前无损免疫 Array.prototype 可枚举属性污染（保留原方法可调用性）", () => {
    expect(sanitizeArrayPrototypeForPdfJs).toBe(sanitizeInPdfCore);
    const key = "groupedParallelExecute";
    const hadOwn = Object.prototype.hasOwnProperty.call(Array.prototype, key);
    const prevDesc = hadOwn ? Object.getOwnPropertyDescriptor(Array.prototype, key) : undefined;
    try {
      Object.defineProperty(Array.prototype, key, {
        value: function mockGrouped(this: unknown[], n: number) {
          return `${this.length}:${n}`;
        },
        enumerable: true,
        configurable: true,
        writable: true,
      });
      expect(Object.keys(Array.prototype)).toContain(key);

      const hidden = sanitizeArrayPrototypeForPdfJs();
      expect(hidden).toContain(key);
      expect(Object.keys(Array.prototype)).not.toContain(key);
      expect(typeof (Array.prototype as unknown as Record<string, unknown>)[key]).toBe("function");
      expect(([1, 2, 3] as unknown as { groupedParallelExecute: (n: number) => string }).groupedParallelExecute(2)).toBe("3:2");

      const chunkLoaderSrc = read("src/libs/chunk-loader.ts");
      const pdfImportSrc = read("src/core/pdfImport.ts");
      expect(chunkLoaderSrc).toMatch(/if\s*\(name === "pdfjs"\)\s*\{\s*sanitizeArrayPrototypeForPdfJs\(\);/);
      expect(pdfImportSrc).toMatch(/openManagedPdfDocument[\s\S]{0,180}sanitizeArrayPrototypeForPdfJs\(\)/);
    } finally {
      if (hadOwn && prevDesc) {
        Object.defineProperty(Array.prototype, key, prevDesc);
      } else {
        delete (Array.prototype as unknown as Record<string, unknown>)[key];
      }
    }
  });

  it("5. PracticeSessionView 的 cardResult 提示移出 .lv-answer-actions 按钮同行，且动作栏允许 wrap 防移动端竖排挤字", () => {
    const sessionSvelte = read("src/ui/practice/PracticeSessionView.svelte");
    const actionsBlock = sessionSvelte.match(/<div class="lv-row lv-answer-actions">([\s\S]*?)<\/div>\s*\{#if feedback\?\.verdict === "wrong" && cardResult/);
    expect(actionsBlock).toBeTruthy();
    expect(actionsBlock![1]).not.toContain("{cardResult}");
    expect(sessionSvelte).toContain("lv-card-result-note");
    expect(sessionSvelte).toMatch(/\.lv-answer-actions\s*\{[^}]*flex-wrap:\s*wrap;/);
  });
});
