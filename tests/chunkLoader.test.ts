import { describe, it, expect } from "vitest";
import { loadChunk, invalidateChunk } from "../src/libs/chunk-loader";
import { getXlsx, buildTemplateWorkbook } from "../src/importer/template";

describe("ChunkLoader (S7 独立 IIFE 动态加载器)", () => {
  it("无 DOM 环境下 loadChunk('sheetjs') 优雅回退并可解析 XLSX", async () => {
    invalidateChunk("sheetjs");
    const xlsx = await loadChunk("sheetjs");
    expect(xlsx).toBeDefined();
    expect(typeof xlsx.read).toBe("function");
    expect(typeof xlsx.write).toBe("function");
  });

  it("getXlsx 经由 loadChunk 获取模块并成功生成 Excel 导入模板", async () => {
    const mod = await getXlsx();
    expect(typeof mod.read).toBe("function");

    const tpl = await buildTemplateWorkbook();
    expect(tpl.filename).toBe("小驴考试-题库导入模板.xlsx");
    expect(tpl.buffer.byteLength).toBeGreaterThan(1000);
  });
});
