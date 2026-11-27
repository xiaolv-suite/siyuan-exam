import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSingleClozeSentence } from "@/core/cloze";
import { cleanSiyuanDocMarkdown, parseQuestionsFromSiyuanDoc } from "@/core/siyuanDocImporter";
import { assemblePdfPageLines } from "@/core/pdfImport";
import { extractJsonArray } from "@/ai/gen";
import { renderMathInText } from "@/core/math";
import {
  buildCompactQuestionSheetPro,
  buildInteractiveReviewSheetPro,
  buildStudentHomeworkSheetPro,
  buildTeacherLectureSheetPro,
  buildWrongbookRetestSheetPro,
} from "@/core/printPro";
import { splitRawOptionsText } from "@/core/textDiff";
import { processOcrImageUpload } from "@/ui/practice/services/manualOcrService";
import { extractPdfPaperTextWithFallback, recognizeImageBlobWithFallback } from "@/ui/practice/services/pdfOcrService";
import type { Question } from "@/core/types";

describe("deep-scout-hydrogen-4 实机 P0/P1/P2 全量修复回归套件", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. [P0] PracticeTab.svelte 外部导入与扫描回退均直接 await parseImportTextCore() 无 importBusy 自锁", () => {
    const src = readFileSync(resolve(process.cwd(), "src/ui/practice/PracticeTab.svelte"), "utf8");
    const coreMatch = src.match(/async function parseImportTextCore\(\)\s*\{[\s\S]*?\n    \}/);
    expect(coreMatch).not.toBeNull();
    expect(coreMatch![0]).not.toContain("if (importBusy) return");
    expect(src).toMatch(/await parseImportTextCore\(\)/);
    // onExcelFile 的 .txt 和 .docx 分支不再无 await 调用被自锁的 doParseText()
    const onExcelMatch = src.match(/async function onExcelFile\(e: Event\)\s*\{[\s\S]*?\n    async function doSegmentPaperText/);
    expect(onExcelMatch).not.toBeNull();
    expect(onExcelMatch![0]).not.toContain("doParseText()");
    const segMatch = src.match(/async function doSegmentPaperText[\s\S]*?\n    let paperOcrAbortCtrl/);
    expect(segMatch).not.toBeNull();
    expect(segMatch![0]).not.toContain("doParseText()");
  });

  it("2. [P1] ReportTab 复用 createAiChannel 且 PracticeTab 取消出题先于 aiQueue/persistAiQueue 返回", () => {
    const reportSrc = readFileSync(resolve(process.cwd(), "src/ui/report/ReportTab.svelte"), "utf8");
    expect(reportSrc).not.toContain("new OpenAiChannel");
    expect(reportSrc).not.toContain("new SiyuanAiChannel");
    expect(reportSrc).toContain("createAiChannel(");

    const practiceSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/PracticeTab.svelte"), "utf8");
    const genBlock = practiceSrc.match(/executeAiQuestionGeneration\([\s\S]*?persistAiQueue\(\)/);
    expect(genBlock).not.toBeNull();
    expect(genBlock![0].indexOf("if (aiCancel.aborted)")).toBeLessThan(genBlock![0].indexOf("aiQueue ="));

    const retryBlock = practiceSrc.match(/executeAiIssueRepair\([\s\S]*?persistAiQueue\(\)/);
    expect(retryBlock).not.toBeNull();
    expect(retryBlock![0].indexOf("if (aiCancel.aborted)")).toBeLessThan(retryBlock![0].indexOf("aiQueue ="));
  });

  it("3. [P1] cloze.ts 入口共享 @@CLOZEMASK@@ 掩码，不误切 LaTeX $\\frac{1}{{2}}$ 与代码 ==", () => {
    // 默认 curly + highlight 模式下保护公式与代码
    expect(parseSingleClozeSentence("已知分式 $\\frac{1}{{2}}$ 与矩阵 $$\\begin{pmatrix}1\\\\{{2}}\\end{pmatrix}$$")).toBeNull();
    expect(parseSingleClozeSentence("JavaScript 中判断相等请用 `a == b` 或 ```js\nif (x == y) {}\n```")).toBeNull();

    // 混合真实挖空与公式/代码时仅提取真实挖空
    const mixed = parseSingleClozeSentence("已知 $\\frac{1}{{2}}$，且判断相等用 `a == b`，核心概念是 ==严格相等== 和 {{类型转换}}。");
    expect(mixed).not.toBeNull();
    expect(mixed!.stem).toContain("$\\frac{1}{{2}}$");
    expect(mixed!.stem).toContain("`a == b`");
    expect(mixed!.answers).toEqual(["类型转换", "严格相等"]);
  });

  it("4. [P1] siyuanDocImporter 仅非 paper 模式改写术语且排除 解法一/思路 等解题词", async () => {
    const paperMd = [
      "1. 已知方程 $x^2 - 5x + 6 = 0$，求解。",
      "**解法一**：因式分解得 $(x-2)(x-3)=0$，故 $x_1=2, x_2=3$。",
      "**思路**：也可利用求根公式验证结果。",
      "**法定公积金**：本题无关术语。",
    ].join("\n");

    const cleaned = cleanSiyuanDocMarkdown(paperMd);
    expect(cleaned).not.toContain("简述 法定公积金 的概念与定义");
    expect(cleaned).not.toContain("简述 解法一 的概念与定义");

    const paperReport = await parseQuestionsFromSiyuanDoc(paperMd, { docId: "d1", title: "数学试卷" }, { profile: "paper" });
    expect(paperReport.ok.some((q) => q.stem.includes("简述 法定公积金"))).toBe(false);
    expect(paperReport.ok.some((q) => q.stem.includes("简述 解法一"))).toBe(false);

    const allReport = await parseQuestionsFromSiyuanDoc(paperMd, { docId: "d2", title: "综合文档" }, { profile: "all" });
    expect(allReport.ok.some((q) => q.stem.includes("简述 解法一"))).toBe(false);
    expect(allReport.ok.some((q) => q.stem.includes("简述 思路"))).toBe(false);
  });

  it("5. [P1] pdfImport.ts 双栏模式保留跨中线大标题/大题号并按纵坐标穿插排序", () => {
    const lines = assemblePdfPageLines(
      [
        { str: "2026年全国统一模拟考试", transform: [1, 0, 0, 1, 180, 760], width: 240 },
        { str: "Left-1", transform: [1, 0, 0, 1, 50, 700], width: 40 },
        { str: "Right-1", transform: [1, 0, 0, 1, 350, 700], width: 45 },
        { str: "Left-2", transform: [1, 0, 0, 1, 50, 660], width: 40 },
        { str: "Right-2", transform: [1, 0, 0, 1, 350, 660], width: 45 },
        { str: "Left-3", transform: [1, 0, 0, 1, 50, 620], width: 40 },
        { str: "Right-3", transform: [1, 0, 0, 1, 350, 620], width: 45 },
        { str: "Left-4", transform: [1, 0, 0, 1, 50, 580], width: 40 },
        { str: "Right-4", transform: [1, 0, 0, 1, 350, 580], width: 45 },
        { str: "二、解答题（共30分）", transform: [1, 0, 0, 1, 200, 540], width: 200 },
        { str: "Left-5", transform: [1, 0, 0, 1, 50, 500], width: 40 },
        { str: "Right-5", transform: [1, 0, 0, 1, 350, 500], width: 45 },
        { str: "Left-6", transform: [1, 0, 0, 1, 50, 460], width: 40 },
        { str: "Right-6", transform: [1, 0, 0, 1, 350, 460], width: 45 },
        { str: "Left-7", transform: [1, 0, 0, 1, 50, 420], width: 40 },
        { str: "Right-7", transform: [1, 0, 0, 1, 350, 420], width: 45 },
        { str: "Left-8", transform: [1, 0, 0, 1, 50, 380], width: 40 },
        { str: "Right-8", transform: [1, 0, 0, 1, 350, 380], width: 45 },
      ],
      600,
    );
    expect(lines).toEqual([
      "2026年全国统一模拟考试",
      "Left-1",
      "Left-2",
      "Left-3",
      "Left-4",
      "Right-1",
      "Right-2",
      "Right-3",
      "Right-4",
      "二、解答题（共30分）",
      "Left-5",
      "Left-6",
      "Left-7",
      "Left-8",
      "Right-5",
      "Right-6",
      "Right-7",
      "Right-8",
    ]);
  });

  it("6. [P1] gen.ts 不再将合法 JSON 转义 \\nTherefore 错改为字面量 \\\\nTherefore", () => {
    const rawJson = String.raw`[
      {
        "type": "short",
        "stem": "求解 $\sin\theta + \frac{1}{2}$。",
        "answer": "1",
        "analysis": "First compute.\nTherefore the result is $\frac{5}{6}$."
      }
    ]`;
    const parsed = extractJsonArray(rawJson) as Array<{ stem: string; analysis: string }>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].stem).toContain("\\theta");
    expect(parsed[0].analysis).toContain("\nTherefore the result is");
    expect(parsed[0].analysis).not.toContain("\\nTherefore");
    expect(parsed[0].analysis).toContain("\\frac{5}{6}");
  });

  it("7. [P1] renderMathInText 安全渲染图片、printPro 材料取 stem、交互卷跳过 material 计分且支持 I/J 与 XSS 转义", () => {
    const imgHtml = renderMathInText("如图 ![实验图(A)](assets/fx(x).png) 与 $x^2$，拒绝 ![bad](javascript:alert(1))");
    expect(imgHtml).toContain('<img class="lv-math-img" src="assets/fx(x).png" alt="实验图(A)"');
    expect(imgHtml).not.toContain('src="javascript:');
    expect(renderMathInText("![xss](javascript:alert(1))")).not.toContain("<img");
    expect(renderMathInText("![trav](../etc/passwd)")).not.toContain("<img");

    const matStemOnly: Question = {
      id: "mat-stem",
      type: "material",
      stem: "材料正文存放在 stem 字段 ![材料图](assets/mat.png)",
      options: [],
      answer: "",
      analysis: "",
      group: "g-stem",
      origin: "manual",
      hash: "h-mat",
    };
    const subTenOpts: Question = {
      id: 'q"1<script>',
      type: "single",
      stem: "10选项测试题",
      options: ["1", "2", "3", "4", "5", "6", "7", "8", "第九项", "第十项"],
      answer: "J",
      group: "g-stem",
      score: 5,
      origin: "manual",
      hash: "h-sub",
    };

    for (const builder of [
      buildCompactQuestionSheetPro,
      buildTeacherLectureSheetPro,
      buildStudentHomeworkSheetPro,
      buildWrongbookRetestSheetPro,
    ]) {
      const sheet = builder("测试卷", [matStemOnly, subTenOpts]);
      expect(sheet).toContain("材料正文存放在 stem 字段");
      expect(sheet).toContain('<img class="lv-math-img" src="assets/mat.png"');
    }

    const interactive = buildInteractiveReviewSheetPro("交互卷", [matStemOnly, subTenOpts]);
    expect(interactive).toContain("共 1 题");
    expect(interactive).toContain("总计 5 分");
    expect(interactive).toContain("材料正文存放在 stem 字段");
    expect(interactive).toContain("I.");
    expect(interactive).toContain("J.");
    expect(interactive).not.toContain("undefined.");
    expect(interactive).not.toContain('name="ans_q"1<script>"');
    expect(interactive).toContain('name="ans_q&quot;1&lt;script&gt;"');

    const modalSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    expect(modalSrc).toContain('<title>${escapeHtml(mainTitle || "试卷")}</title>');
  });

  it("8. [P1] splitRawOptionsText 不误切内文 (B) 且保留紧凑 (A)(B) 兜底；ImportReviewPanel 归零复位", () => {
    const inlineParen = splitRawOptionsText("A. 维生素(B)群 B. 维生素C C. 钙 D. 铁 答案：A");
    expect(inlineParen.options).toEqual(["维生素(B)群", "维生素C", "钙", "铁"]);
    expect(inlineParen.answer).toBe("A");

    const compactParen = splitRawOptionsText("（A）甲（B）乙（C）丙（D）丁");
    expect(compactParen.options).toEqual(["甲", "乙", "丙", "丁"]);

    const panelSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/ImportReviewPanel.svelte"), "utf8");
    expect(panelSrc).toContain("confidenceFilter === \"need_review\" && needReviewCount === 0");
    expect(panelSrc).toContain("confidenceFilter === \"malformed\" && malformedCount === 0");
  });

  it("9. [P2] manualOcrService 复用 assetPath 并回退 ocrEndpoint；pdfOcrService 先探活不留废图", async () => {
    // manualOcrService: 复用已上传 assetPath 且走 ocrEndpoint 降级
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 100, data: [{ text: "1. Umi 识别题干\nA. 1 B. 2\n答案：B" }] }),
    }) as any;
    try {
      const mockApp = {
        uploadAndOcrQuestion: vi.fn(),
        ocrAndParseQuestion: vi.fn().mockRejectedValue(new Error("OCR provider is unavailable: tesseract (fatal)")),
      };
      const file = new File(["img"], "paste.png", { type: "image/png" });
      const res = await processOcrImageUpload(mockApp, file, (k) => k, undefined, {
        assetPath: "assets/already-uploaded.png",
        ocrEndpoint: "http://127.0.0.1:1224/api/ocr",
      });
      expect(mockApp.uploadAndOcrQuestion).not.toHaveBeenCalled();
      expect(mockApp.ocrAndParseQuestion).toHaveBeenCalledWith("assets/already-uploaded.png");
      expect(res.success).toBe(true);
      expect(res.form?.answer).toBe("B");
    } finally {
      globalThis.fetch = origFetch;
    }

    // pdfOcrService: extractPdfPaperTextWithFallback 探活思源 OCR 不可用时不调用 uploadAsset，直接转 Umi-OCR
    const origDoc = globalThis.document;
    (globalThis as any).document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({}),
        toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"], { type: "image/png" })),
      }),
    };
    const origFetch2 = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 100, data: [{ text: "1. 扫描卷Umi识别\nA. 甲 B. 乙\n答案：A" }] }),
    }) as any;
    try {
      const fakePdfjs = {
        getDocument: () => ({
          promise: Promise.resolve({
            numPages: 1,
            getPage: async () => ({
              getViewport: () => ({ width: 600, height: 800 }),
              getTextContent: async () => ({ items: [] }),
              render: () => ({ promise: Promise.resolve() }),
            }),
            destroy: async () => {},
          }),
        }),
      };
      const pdfApp = {
        kernelOnline: true,
        bridge: {
          assetOcr: vi.fn().mockRejectedValue(new Error("OCR provider is unavailable: tesseract (fatal)")),
          uploadAsset: vi.fn(),
        },
      };
      const out = await extractPdfPaperTextWithFallback(pdfApp, new Uint8Array([1, 2, 3]), {
        fileName: "scan.pdf",
        umiOcrEndpoint: "http://127.0.0.1:1224/api/ocr",
        pdfjsOverride: fakePdfjs as any,
      });
      expect(pdfApp.bridge.uploadAsset).not.toHaveBeenCalled();
      expect(out.ocrPagesCount).toBe(1);
      expect(out.text).toContain("扫描卷Umi识别");

      // recognizeImageBlobWithFallback 非不可用异常也清理废图并平滑降级 Umi-OCR
      const singleApp = {
        kernelOnline: true,
        bridge: {
          uploadAsset: vi.fn().mockResolvedValue("assets/temp-fail.png"),
          assetOcr: vi.fn().mockRejectedValue(new Error("HTTP 500 internal error")),
          removeFile: vi.fn().mockResolvedValue(undefined),
        },
      };
      const singleRes = await recognizeImageBlobWithFallback(singleApp, new Blob(["x"], { type: "image/png" }), {
        umiOcrEndpoint: "http://127.0.0.1:1224/api/ocr",
      });
      expect(singleApp.bridge.removeFile).toHaveBeenCalledWith("/data/assets/temp-fail.png");
      expect(singleRes.text).toContain("扫描卷Umi识别");
    } finally {
      (globalThis as any).document = origDoc;
      globalThis.fetch = origFetch2;
    }

    // MaterialsView / PracticeTab / ecosystemBridge 源码接线核验
    const matViewSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/MaterialsView.svelte"), "utf8");
    expect(matViewSrc).toContain("onbridgeToAi(selectedMaterial, txt)");
    const bridgeSrc = readFileSync(resolve(process.cwd(), "src/bootstrap/ecosystemBridge.ts"), "utf8");
    expect(bridgeSrc).toContain("lvLaunchpad.registerHostApi(");
  });
});
