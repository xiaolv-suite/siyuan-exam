import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { buildPrompt, extractJsonArray, PROMPT_PRESETS } from "../src/ai/gen";
import { buildGenOptionsSnapshot } from "../src/ui/practice/services/aiStudioService";
import { splitRawOptionsText } from "../src/core/textDiff";
import { uploadManualAssetImage } from "../src/ui/practice/services/manualOcrService";
import {
  assemblePdfPageLines,
  extractPdfPagesFromBytes,
  isOcrUnavailableError,
  callUmiOcr,
} from "../src/core/pdfImport";
import { loadChunk } from "../src/libs/chunk-loader";
import {
  extractPdfPaperTextWithFallback,
  recognizeImageBlobWithFallback,
} from "../src/ui/practice/services/pdfOcrService";
import {
  extractDocxTextFromBytes,
  extractMaterialDocText,
  bridgeMaterialToAiAsync,
} from "../src/ui/practice/services/materialManagementService";
import type { MaterialDoc } from "../src/core/materials";

function buildMinimalPdfBytes(pageStreams: string[]): Uint8Array {
  const objects: string[] = [];
  const kidsRefs = pageStreams.map((_, i) => `${3 + i * 2} 0 R`).join(" ");
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
  objects.push(`2 0 obj << /Type /Pages /Kids [${kidsRefs}] /Count ${pageStreams.length} >> endobj\n`);
  const fontObjNum = 3 + pageStreams.length * 2;
  for (let i = 0; i < pageStreams.length; i++) {
    const pageObjNum = 3 + i * 2;
    const contentObjNum = pageObjNum + 1;
    const stream = pageStreams[i];
    objects.push(
      `${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjNum} 0 R /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> >> endobj\n`,
    );
    objects.push(
      `${contentObjNum} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`,
    );
  }
  objects.push(`${fontObjNum} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n`);

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, "latin1"));
}

function buildBit3ZipWithCentralDirectory(entries: Array<{ name: string; content: Uint8Array }>): Uint8Array {
  const localChunks: Buffer[] = [];
  const cdChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const compressed = deflateRawSync(entry.content);

    // Local File Header with Bit-3 Data Descriptor flag (0x0008) & compressedSize=0
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0008, 6); // Bit-3 flag
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt32LE(0, 18); // compressedSize intentionally 0 in LFH
    lfh.writeUInt32LE(0, 22); // uncompressedSize intentionally 0 in LFH
    lfh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lfh, 30);

    // Data Descriptor (PK\x07\x08)
    const dd = Buffer.alloc(16);
    dd.writeUInt32LE(0x08074b50, 0);
    dd.writeUInt32LE(0, 4);
    dd.writeUInt32LE(compressed.length, 8);
    dd.writeUInt32LE(entry.content.length, 12);

    localChunks.push(lfh, compressed, dd);

    // Central Directory Header (PK\x01\x02) holds true compressedSize & localHeaderOffset
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0008, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(entry.content.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdChunks.push(cd);

    offset += lfh.length + compressed.length + dd.length;
  }

  const cdBuf = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localChunks, cdBuf, eocd]));
}

describe("Stage 1 · AI / 手工 / PDF / DOCX / 学习资料 / 思源工作台闭环回归", () => {
  const root = process.cwd();

  it("1. AI 出题：AiStudioView 命题风格键值与 gen.ts + zh-CN/en 完全对齐，无空白按钮", () => {
    const zh = JSON.parse(readFileSync(join(root, "public/i18n/zh-CN.json"), "utf8"));
    const en = JSON.parse(readFileSync(join(root, "public/i18n/en.json"), "utf8"));
    const aiView = readFileSync(join(root, "src/ui/practice/AiStudioView.svelte"), "utf8");

    expect(aiView).not.toContain('"medical"');
    expect(aiView).not.toContain('"legal"');
    expect(aiView).not.toContain('"exam_cn"');
    expect(aiView).toContain("PROMPT_PRESETS");

    for (const key of Object.keys(PROMPT_PRESETS)) {
      expect(zh[`ai.preset.${key}`]?.trim().length).toBeGreaterThan(0);
      expect(en[`ai.preset.${key}`]?.trim().length).toBeGreaterThan(0);
      const msgs = buildPrompt("测试材料", {
        types: ["single", "fill", "short"],
        count: 3,
        difficulty: "medium",
        preset: key,
      });
      if (PROMPT_PRESETS[key].hint) {
        expect(msgs[0].content).toContain(PROMPT_PRESETS[key].hint);
      }
      expect(msgs[1].content).toContain("填空");
      expect(msgs[1].content).toContain("简答");
    }
  });

  it("2. AI 出题：解除题型硬编码限制并容错 LaTeX 反斜杠与尾随逗号 JSON", () => {
    const optsAll = buildGenOptionsSnapshot({
      types: ["single", "multiple", "judge", "fill", "short"],
      count: 5,
      difficulty: "mixed",
      kp: "微积分",
      sourceTitle: "教材",
      preset: "default",
      quality: "standard",
    });
    expect(optsAll.types).toEqual(["single", "multiple", "judge", "fill", "short"]);

    const dirtyLlmOutput = `以下是为您命制的试题：
\`\`\`json
[
  {
    "type": "fill",
    "stem": "计算 $\\frac{1}{2} + \\sqrt{4}$ 与 \\times 运算，结果是 ____。",
    "options": [],
    "answer": "2.5",
    "analysis": "先算 $\\sqrt{4}=2$，再与 $\\frac{1}{2}$ 相加。",
  },
  {
    "type": "short",
    "stem": "已知 $\\theta = \\frac{\\pi}{6}$ 且 $x \\neq 0$，求 $\\tan\\theta$。",
    "options": [],
    "answer": "$\\frac{\\sqrt{3}}{3}$",
    "analysis": "由三角函数定义直接得出 $\\frac{\\sqrt{3}}{3}$。",
  },
]`;
    // 故意把部分反斜杠改为单斜杠模拟 LLM 未转义输出
    const unescapedLatexOutput = dirtyLlmOutput
      .replace(/\\\\frac/g, "\\frac")
      .replace(/\\\\sqrt/g, "\\sqrt")
      .replace(/\\\\times/g, "\\times")
      .replace(/\\\\theta/g, "\\theta")
      .replace(/\\\\pi/g, "\\pi")
      .replace(/\\\\neq/g, "\\neq")
      .replace(/\\\\tan/g, "\\tan");

    const parsed = extractJsonArray(unescapedLatexOutput) as Array<{ type: string; stem: string }>;
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].type).toBe("fill");
    expect(parsed[0].stem).toContain("\\frac{1}{2}");
    expect(parsed[1].type).toBe("short");
    expect(parsed[1].stem).toContain("\\theta");
  });

  it("3. 手工录题：(A)(B)(C)(D) 与（A）（B）（C）（D）选项秒拆精准，支持直接粘贴配图", async () => {
    const res1 = splitRawOptionsText("(A) 10 (B) 20 (C) 30 (D) 40");
    expect(res1.options).toEqual(["10", "20", "30", "40"]);

    const res2 = splitRawOptionsText("（A）$x^2+1$（B）$2x$（C）$0$（D）$1$ 答案：B");
    expect(res2.options).toEqual(["$x^2+1$", "$2x$", "$0$", "$1$"]);
    expect(res2.answer).toBe("B");

    const mockApp = {
      kernelOnline: true,
      bridge: {
        uploadAsset: vi.fn().mockResolvedValue("assets/manual-fig-123.png"),
      },
    };
    const fakeBlob = new Blob(["png"], { type: "image/png" });
    const uploadRes = await uploadManualAssetImage(mockApp, fakeBlob);
    expect(uploadRes.success).toBe(true);
    expect(uploadRes.markdown).toBe("![配图](assets/manual-fig-123.png)");

    const practiceSrc = readFileSync(join(root, "src/ui/practice/PracticeTab.svelte"), "utf8");
    expect(practiceSrc).toContain("handleDirectPasteManualImage");
    const manualSrc = readFileSync(join(root, "src/ui/practice/ManualStudioView.svelte"), "utf8");
    expect(manualSrc).toContain("识图转文字 (OCR)");
  });

  it("4. PDF 文本层免费直提（含双栏坐标还原）与扫描件 OCR 优雅降级不崩溃", async () => {
    const pdfjs = await loadChunk<any>("pdfjs");
    const textPdf = buildMinimalPdfBytes([
      "BT /F1 12 Tf 72 720 Td (1. What is 2+2? A. 3 B. 4 C. 5 D. 6) Tj ET",
    ]);
    const l1 = await extractPdfPagesFromBytes(pdfjs, textPdf);
    expect(l1.totalPages).toBe(1);
    expect(l1.textPagesCount).toBe(1);
    expect(l1.scannedPages).toEqual([]);
    expect(l1.combinedText).toContain("1. What is 2+2?");

    // 双栏布局测试：先左栏从上到下，再右栏从上到下
    const twoColLines = assemblePdfPageLines(
      [
        { str: "Left-1", transform: [1, 0, 0, 1, 50, 700], width: 40 },
        { str: "Right-1", transform: [1, 0, 0, 1, 350, 700], width: 45 },
        { str: "Left-2", transform: [1, 0, 0, 1, 50, 660], width: 40 },
        { str: "Right-2", transform: [1, 0, 0, 1, 350, 660], width: 45 },
        { str: "Left-3", transform: [1, 0, 0, 1, 50, 620], width: 40 },
        { str: "Right-3", transform: [1, 0, 0, 1, 350, 620], width: 45 },
        { str: "Left-4", transform: [1, 0, 0, 1, 50, 580], width: 40 },
        { str: "Right-4", transform: [1, 0, 0, 1, 350, 580], width: 45 },
        { str: "Left-5", transform: [1, 0, 0, 1, 50, 540], width: 40 },
        { str: "Right-5", transform: [1, 0, 0, 1, 350, 540], width: 45 },
        { str: "Left-6", transform: [1, 0, 0, 1, 50, 500], width: 40 },
        { str: "Right-6", transform: [1, 0, 0, 1, 350, 500], width: 45 },
      ],
      600,
    );
    expect(twoColLines.slice(0, 6)).toEqual(["Left-1", "Left-2", "Left-3", "Left-4", "Left-5", "Left-6"]);
    expect(twoColLines.slice(6)).toEqual(["Right-1", "Right-2", "Right-3", "Right-4", "Right-5", "Right-6"]);

    // 扫描件/空白文字层 PDF + 思源 OCR 不可用：不崩溃，返回清晰引导提示
    const scannedPdf = buildMinimalPdfBytes(["BT /F1 12 Tf 72 720 Td () Tj ET"]);
    const outcome = await extractPdfPaperTextWithFallback(
      { kernelOnline: false },
      scannedPdf,
      { fileName: "scan.pdf", pdfjsOverride: pdfjs },
    );
    expect(outcome.scannedPagesCount).toBe(1);
    expect(outcome.notice).toContain("扫描件");
    expect(outcome.notice).not.toContain("tesseract (fatal)");

    // 图片 OCR：优先复用 getImageOCRText 缓存，不可用时不崩溃
    expect(isOcrUnavailableError(new Error("OCR provider is unavailable: tesseract (fatal)"))).toBe(true);
    const cachedApp = {
      kernelOnline: true,
      bridge: {
        uploadAsset: vi.fn().mockResolvedValue("assets/q1.png"),
        getImageOcrText: vi.fn().mockResolvedValue("1. 缓存识别题目\nA. 1 B. 2\n答案：B"),
        assetOcr: vi.fn(),
      },
    };
    const imgRes = await recognizeImageBlobWithFallback(cachedApp, new Blob(["img"], { type: "image/png" }));
    expect(imgRes.text).toContain("缓存识别题目");
    expect(cachedApp.bridge.assetOcr).not.toHaveBeenCalled();

    // Umi-OCR HTTP 调用容错
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 100, data: [{ text: "1. Umi识别题干" }, { text: "A. 10 B. 20" }] }),
    }) as any;
    try {
      const umiText = await callUmiOcr("http://127.0.0.1:1224/api/ocr", "AAAA");
      expect(umiText).toContain("Umi识别题干");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("5. Word (.docx) 兼容 Bit-3 流式 ZIP、XML 实体解码、OMML 公式与内嵌图片占位", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                  xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
                  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <w:body>
          <w:p>
            <w:r><w:t>1. 已知 a &lt; b &amp; c &gt; 0，求 </w:t></w:r>
            <m:oMath>
              <m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f>
            </m:oMath>
          </w:p>
          <w:p>
            <w:drawing><a:blip r:embed="rId1"/></w:drawing>
          </w:p>
        </w:body>
      </w:document>`;
    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Target="media/image1.png"/>
      </Relationships>`;

    const zipBytes = buildBit3ZipWithCentralDirectory([
      { name: "word/document.xml", content: new TextEncoder().encode(docXml) },
      { name: "word/_rels/document.xml.rels", content: new TextEncoder().encode(relsXml) },
    ]);

    const extracted = await extractDocxTextFromBytes(zipBytes);
    expect(extracted).toContain("a < b & c > 0");
    expect(extracted).toContain("$\\frac{a}{b}$");
    expect(extracted).toContain("[图片: image1.png]");
  });

  it("6. 学习资料 PDF 正文直提并完整带入 AI 出题，思源出题支持原地审校与 4 条书写提示卡", async () => {
    const pdfBytes = buildMinimalPdfBytes([
      "BT /F1 12 Tf 72 720 Td (Calculus Chapter 1: Limit and Continuity core theorem explanation.) Tj ET",
    ]);
    const mockApp = {
      listMaterialNotes: vi.fn().mockReturnValue([]),
      bridge: {
        getFileBytes: vi.fn().mockResolvedValue(pdfBytes),
      },
    };
    const mat: MaterialDoc = {
      id: "mat-pdf-1",
      title: "高等数学讲义",
      kind: "pdf",
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
      locations: [{ kind: "assets", path: "assets/lv-exam/calc.pdf", mime: "application/pdf", size: pdfBytes.length }],
    };

    const text = await extractMaterialDocText(mockApp, mat);
    expect(text).toContain("Limit and Continuity");

    const bridged = await bridgeMaterialToAiAsync(mockApp, mat);
    expect(bridged.content).toContain("【资料出处】高等数学讲义");
    expect(bridged.content).toContain("Limit and Continuity");
    expect(bridged.content.length).toBeGreaterThan(40);

    const siyuanViewSrc = readFileSync(join(root, "src/ui/practice/SiyuanStudioView.svelte"), "utf8");
    expect(siyuanViewSrc).toContain("零破坏书写建议");
    expect(siyuanViewSrc).toContain("<ImportReviewPanel");

    const practiceSrc = readFileSync(join(root, "src/ui/practice/PracticeTab.svelte"), "utf8");
    expect(practiceSrc).toContain("siyuanImportReport = res.report");
    const importHostSrc = readFileSync(join(root, "src/chunks/StudioImportHost.svelte"), "utf8");
    expect(importHostSrc).toContain("importReport = res.report");
  });
});
