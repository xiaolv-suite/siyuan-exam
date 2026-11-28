import { describe, it, expect, vi } from "vitest";
import * as XLSX from "xlsx";
import type { Question, WrongItem } from "../src/core/types";
import { evaluateQuestionQuality, repairQuestionWithGate } from "../src/core/questionQualityGate";
import { classifyReviewQueue, batchConfirmNonWarning } from "../src/core/reviewQueue";
import { parseOcrQuestionText, ocrResultToQuestion } from "../src/core/ocr";
import { lvPackageCardToQuestion, questionToLvPackageCard } from "../src/core/lvcardsBridge";
import { parseQuestionsFromSiyuanDoc, parseInlineJudgeQuestions } from "../src/core/siyuanDocImporter";
import { generate, repairIssues, reviewQuestions } from "../src/ai/gen";
import type { AiChannel } from "../src/ai/client";
import { buildTemplateWorkbook } from "../src/importer/template";
import { autoMapExcel, parseExcelRows } from "../src/importer/tabular";
import { extractXlsxImagesFromBytes, extractZipQuestionBundleFromBytes } from "../src/chunks/zipMediaHelper";
import { extractDocxWithMediaFromBytes } from "../src/ui/practice/services/materialManagementService";
import { PendingMediaRegistry, resolvePendingMediaForCommit } from "../src/core/pendingMedia";
import { bucketWrongbookByEbbinghaus, computeWrongEbbinghausSchedule } from "../src/core/wrongState";
import { diagnoseQuestionRootCauses } from "../src/core/diagnosticEngine";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import type { KernelApiClient } from "../src/kernel/client";
import { checkPublishGuard } from "../src/core/revision";

function buildStoredZip(files: Array<{ name: string; content: string | Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const pushU16 = (arr: Uint8Array, pos: number, v: number) => {
    arr[pos] = v & 0xff;
    arr[pos + 1] = (v >> 8) & 0xff;
  };
  const pushU32 = (arr: Uint8Array, pos: number, v: number) => {
    arr[pos] = v & 0xff;
    arr[pos + 1] = (v >> 8) & 0xff;
    arr[pos + 2] = (v >> 16) & 0xff;
    arr[pos + 3] = (v >> 24) & 0xff;
  };

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const data = typeof f.content === "string" ? encoder.encode(f.content) : f.content;

    const lfh = new Uint8Array(30 + nameBytes.length);
    lfh[0] = 0x50; lfh[1] = 0x4b; lfh[2] = 0x03; lfh[3] = 0x04;
    pushU16(lfh, 4, 20);
    pushU16(lfh, 8, 0); // STORE
    pushU32(lfh, 18, data.length);
    pushU32(lfh, 22, data.length);
    pushU16(lfh, 26, nameBytes.length);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    cdh[0] = 0x50; cdh[1] = 0x4b; cdh[2] = 0x01; cdh[3] = 0x02;
    pushU16(cdh, 4, 20);
    pushU16(cdh, 6, 20);
    pushU16(cdh, 10, 0);
    pushU32(cdh, 20, data.length);
    pushU32(cdh, 24, data.length);
    pushU16(cdh, 28, nameBytes.length);
    pushU32(cdh, 42, offset);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, data);
    centralParts.push(cdh);
    offset += lfh.length + data.length;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  eocd[0] = 0x50; eocd[1] = 0x4b; eocd[2] = 0x05; eocd[3] = 0x06;
  pushU16(eocd, 8, files.length);
  pushU16(eocd, 10, files.length);
  pushU32(eocd, 12, cdSize);
  pushU32(eocd, 16, offset);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const p of localParts) { out.set(p, cursor); cursor += p.length; }
  for (const p of centralParts) { out.set(p, cursor); cursor += p.length; }
  out.set(eocd, cursor);
  return out;
}

describe("v3 Wave 1 小驴考试全链路质检、图文导入、真艾宾浩斯与跨插件互通", () => {
  describe("1. QuestionQualityGate L1 硬拦截矩阵与静默假题铲除", () => {
    it("拦截空题干、历史占位词、过短残缺、重复选项、越界/少选/禁用选项与 AI 解析矛盾", () => {
      expect(evaluateQuestionQuality({ type: "single", stem: "", options: ["A", "B"], answer: "A" }).blocks.some((b) => b.code === "EMPTY_STEM")).toBe(true);
      expect(evaluateQuestionQuality({ type: "single", stem: "题目内容待补充", options: ["1", "2"], answer: "A" }).blocks.some((b) => b.code === "EMPTY_STEM")).toBe(true);
      expect(evaluateQuestionQuality({ type: "fill", stem: "____", options: [], answer: "x" }).blocks.some((b) => b.code === "EMPTY_STEM")).toBe(true);
      expect(evaluateQuestionQuality({ type: "single", stem: "重复选项的完整题干", options: ["苹果", " 苹果 ", "香蕉"], answer: "A" }).blocks.some((b) => b.code === "DUPLICATE_OPTIONS")).toBe(true);
      expect(evaluateQuestionQuality({ type: "multiple", stem: "多选最少两项的完整题干", options: ["甲", "乙", "丙"], answer: "A" }).blocks.some((b) => b.code === "MULTIPLE_NEEDS_2_PLUS")).toBe(true);
      expect(evaluateQuestionQuality({ type: "single", stem: "包含禁用兜底选项的完整题干", options: ["选项1", "以上都对"], answer: "A" }).blocks.some((b) => b.code === "PROHIBITED_OPTION")).toBe(true);
      expect(evaluateQuestionQuality({ type: "single", stem: "解析自相矛盾的完整题干", options: ["甲", "乙", "丙"], answer: "A", analysis: "经推理可得正确答案选 B，故选 B。" }).blocks.some((b) => b.code === "AI_SELF_CONTRADICTION")).toBe(true);
      expect(evaluateQuestionQuality({ type: "judge", stem: "判断题答案必须合法的完整题干", options: [], answer: "可能对" }).blocks.some((b) => b.code === "ANSWER_OUT_OF_BOUNDS")).toBe(true);
    });

    it("无图无表“如图/见上表”触发 L1 BLIND_MEDIA_REF；带图/带表/材料带图则放行", () => {
      const blind = evaluateQuestionQuality({
        type: "single",
        stem: "如图所示，下列关于电路电流的说法正确的是（  ）",
        options: ["变大", "变小"],
        answer: "A",
      });
      expect(blind.canCommit).toBe(false);
      expect(blind.blocks.some((b) => b.code === "BLIND_MEDIA_REF")).toBe(true);

      const withImg = evaluateQuestionQuality({
        type: "single",
        stem: "如图所示，下列关于电路电流的说法正确的是（  ）\n![电路](assets/circuit.png)",
        options: ["变大", "变小"],
        answer: "A",
      });
      expect(withImg.canCommit).toBe(true);

      const withMaterialImg = evaluateQuestionQuality(
        {
          type: "single",
          stem: "如上图所示，下列结论正确的是（  ）",
          options: ["甲", "乙"],
          answer: "A",
          group: "g-1",
        },
        { materialContextText: "实验统计图：\n![统计](assets/stat.png)" },
      );
      expect(withMaterialImg.canCommit).toBe(true);

      // 手工发布守卫同步拦截盲图题
      const pubGuard = checkPublishGuard({
        type: "single",
        stem: "见下图，曲线斜率代表什么物理量？",
        options: ["速度", "加速度"],
        answer: "A",
      });
      expect(pubGuard.valid).toBe(false);
      expect(pubGuard.errors.some((e) => e.includes("如图"))).toBe(true);
    });

    it("彻底铲除 lvcardsBridge 与 ocr.ts 静默伪造假题逻辑", () => {
      const cardQ = lvPackageCardToQuestion({
        id: "c-blank",
        markdown: "   ",
        kind: "qa",
      });
      expect(cardQ.stem).toBe("");
      expect(cardQ.answer).toBe("");
      expect(cardQ.status).toBe("draft");
      expect(evaluateQuestionQuality(cardQ).canCommit).toBe(false);

      const ocrParsed = parseOcrQuestionText("   ");
      const ocrQ = ocrResultToQuestion(ocrParsed);
      expect(ocrQ.stem).toBe("");
      expect(ocrQ.stem).not.toContain("未提取到题干内容");
      expect(evaluateQuestionQuality(ocrQ).canCommit).toBe(false);
    });

    it("reviewQueue 严守 L1 阻断与 committable 计数", () => {
      const good: Question = {
        id: "q-ok",
        type: "single",
        stem: "以下哪个协议属于传输层协议？",
        options: ["TCP", "IP"],
        answer: "A",
        score: 1,
        origin: "imported",
        hash: "h1",
      };
      const blocked: Question = {
        id: "q-blk",
        type: "single",
        stem: "如图所示，求电压值。",
        options: ["1V", "2V"],
        answer: "A",
        score: 1,
        origin: "imported",
        hash: "h2",
      };
      const summary = classifyReviewQueue([good, blocked]);
      expect(summary.committableCount).toBe(1);
      expect(summary.blockedCount).toBe(1);
      expect(summary.items[1].blocked).toBe(true);

      const batch = batchConfirmNonWarning([good, blocked]);
      expect(batch.nextConfirmedIds).toEqual(["q-ok"]);
      expect(batch.skippedWarningCount).toBe(1);
    });
  });

  describe("2. OCR ^A: 防误吞、文档规则收紧与 AI 分片修复", () => {
    it("ocr.ts 存在选项 B 时不把行首 A: 误吞为答案", () => {
      const raw = `1. 关于 TCP 的说法正确的是（ ）
A: 面向连接且可靠
B: 无连接且不可靠
【答案】A`;
      const parsed = parseOcrQuestionText(raw);
      expect(parsed.options).toHaveLength(2);
      expect(parsed.options[0]).toBe("面向连接且可靠");
      expect(parsed.options[1]).toBe("无连接且不可靠");
      expect(parsed.answer).toBe("A");
    });

    it("siyuanDocImporter parseInlineJudgeQuestions 不误杀 f(x) 与 测试版本(v)", async () => {
      const judges = parseInlineJudgeQuestions(
        "实现函数 f(x)\n测试版本(v)\n1. 地球绕太阳公转。(√)",
        { docId: "d1", title: "笔记" },
      );
      expect(judges).toHaveLength(1);
      expect(judges[0].stem).toBe("地球绕太阳公转。");
      expect(judges[0].answer).toBe("对");

      const report = await parseQuestionsFromSiyuanDoc(
        `## 一、单项选择题
1. TCP 的三次握手目的是（  ）
A. 建立连接  B. 释放连接
【答案】A
2. UDP 协议的特点是（  ）
A. 无连接  B. 面向连接
【答案】A
3. HTTP 默认端口是（  ）
A. 80  B. 443
【答案】A
- 方案：明天确认
- 待办：整理笔记`,
        { docId: "d2", title: "计算机网络" },
        { profile: "all" },
      );
      expect(report.ok.every((q) => !q.stem.includes("方案") && !q.stem.includes("待办"))).toBe(true);
    });

    it("AI 出题 economy 档拦截盲图题，reviewQuestions 校验 verified_answer，repairIssues 对齐分片上下文", async () => {
      const ecoChannel: AiChannel = {
        id: "mock",
        async chat() {
          return JSON.stringify([
            {
              type: "single",
              stem: "如图所示，求角 A 的度数？",
              options: ["30°", "60°"],
              answer: "A",
              analysis: "根据三角形内角和定理可得为 30°。",
            },
            {
              type: "single",
              stem: "三角形内角和等于多少度？",
              options: ["90°", "180°"],
              answer: "B",
              analysis: "平面几何基本定理，三角形内角和恒为 180 度。",
            },
          ]);
        },
      };
      const ecoRes = await generate(ecoChannel, "三角形基础性质材料", {
        types: ["single"],
        count: 2,
        difficulty: "easy",
        quality: "economy",
      });
      expect(ecoRes.pending).toHaveLength(1);
      expect(ecoRes.pending[0].stem).toContain("三角形内角和");
      expect(ecoRes.rejected.some((r) => r.reason.includes("如图"))).toBe(true);

      // reviewQuestions 检出 verified_answer 矛盾
      const qCheck = {
        id: "q-rev-1",
        type: "single" as const,
        stem: "1+1=?",
        options: ["1", "2"],
        answer: "A",
        analysis: "1+1=2，选B",
        score: 1,
        origin: "ai" as const,
        hash: "hr1",
      };
      const revMap = await reviewQuestions(
        {
          id: "mock",
          async chat() {
            return JSON.stringify([
              { id: "q-rev-1", verified_answer: "B", answer_matches_analysis: false, confidence: 0.95, pass: true },
            ]);
          },
        },
        [qCheck],
        "基础算术",
      );
      expect(revMap.get("q-rev-1")?.pass).toBe(false);

      // repairIssues 对齐第 2 分片原文（>3000 字）
      const part1 = "第一分片无关内容。".repeat(260); // > 2300 字
      const part2 = "第二分片核心知识点：量子力学薛定谔方程描述波函数演化。".repeat(30);
      const longSource = `${part1}\n\n${part2}`;
      const capturedUserPrompts: string[] = [];
      const repairCh: AiChannel = {
        id: "mock",
        async chat(msgs) {
          capturedUserPrompts.push(msgs[1]?.content ?? "");
          return JSON.stringify([
            {
              type: "single",
              stem: "量子力学中描述波函数演化的基本方程是？",
              options: ["牛顿第二定律", "薛定谔方程"],
              answer: "B",
              analysis: "根据材料所述，薛定谔方程用于描述量子体系波函数的演化。",
            },
          ]);
        },
      };
      const repRes = await repairIssues(
        repairCh,
        [{ index: 1, reason: "解析过短", raw: JSON.stringify({ type: "single", stem: "旧题", options: ["A", "B"], answer: "B" }), chunkIndex: 1 }],
        longSource,
        { types: ["single"], count: 1, difficulty: "medium", quality: "economy" },
      );
      expect(repRes.pending).toHaveLength(1);
      expect(capturedUserPrompts[0]).toContain("薛定谔方程");
      expect(capturedUserPrompts[0]).not.toContain("第一分片无关内容");
    });
  });

  describe("3. Excel v2 模板、三路带图提取与延迟上传闭环", () => {
    it("Excel v2 模板保留 Sheet1 兼容并内置 3 个 Sheet；支持 A-J、同义答案与显式 M1-1/M1-2 材料组", async () => {
      const { buffer } = await buildTemplateWorkbook(XLSX);
      const wb = XLSX.read(buffer, { type: "array" });
      expect(wb.SheetNames).toEqual(["题库模板", "分题型标准示例", "填写与配图说明"]);

      const exRows: string[][] = XLSX.utils.sheet_to_json(wb.Sheets["分题型标准示例"], { header: 1, defval: "" });
      const { map, missing } = autoMapExcel(exRows[0].map(String));
      expect(missing).toEqual([]);
      expect(map.options).toHaveLength(10); // A-J
      const report = parseExcelRows(exRows.slice(1), map);
      expect(report.errors).toEqual([]);
      expect(report.ok.length).toBeGreaterThanOrEqual(8);

      // 7 个选项的单选
      const s1 = report.ok.find((q) => q.stem.includes("关系型数据库"))!;
      expect(s1.options).toHaveLength(7);
      expect(s1.userTags).toEqual(["数据库", "核心"]);

      // 多空+同义答案
      const s4 = report.ok.find((q) => q.answer === "CO2;;O2")!;
      expect(s4.alt).toEqual(["二氧化碳;;氧气"]);

      // 显式材料组 M1-1 / M1-2 跨不同考点不掉组
      const mat = report.ok.find((q) => q.type === "material")!;
      const subs = report.ok.filter((q) => q.group === mat.group);
      expect(subs).toHaveLength(3);
      expect(subs.map((s) => s.kp)).toContain("宏观经济");
      expect(subs.map((s) => s.kp)).toContain("资料分析/增速");
    });

    it("Excel .xlsx 同时解析传统浮动图 (drawing.xml) 与 WPS DISPIMG 单元格图 (cellimages.xml)", async () => {
      const fakePng1 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
      const fakePng2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 4, 5, 6]);
      const xlsxBytes = buildStoredZip([
        {
          name: "xl/workbook.xml",
          content: `<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        },
        {
          name: "xl/_rels/workbook.xml.rels",
          content: `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
        },
        {
          name: "xl/worksheets/sheet1.xml",
          content: `<worksheet><sheetData><row r="2"><c r="C2"><f>DISPIMG("ID_WPS_1",1)</f></c></row></sheetData><drawing r:id="rIdDraw"/></worksheet>`,
        },
        {
          name: "xl/worksheets/_rels/sheet1.xml.rels",
          content: `<Relationships><Relationship Id="rIdDraw" Target="../drawings/drawing1.xml"/></Relationships>`,
        },
        {
          name: "xl/drawings/drawing1.xml",
          content: `<xdr:wsDr><xdr:twoCellAnchor><xdr:from><xdr:col>2</xdr:col><xdr:row>2</xdr:row></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rIdImg1"/></xdr:blipFill></xdr:pic></xdr:twoCellAnchor></xdr:wsDr>`,
        },
        {
          name: "xl/drawings/_rels/drawing1.xml.rels",
          content: `<Relationships><Relationship Id="rIdImg1" Target="../media/image1.png"/></Relationships>`,
        },
        {
          name: "xl/cellimages.xml",
          content: `<etc:cellImages><etc:cellImage><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="ID_WPS_1"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdWps"/></xdr:blipFill></xdr:pic></etc:cellImage></etc:cellImages>`,
        },
        {
          name: "xl/_rels/cellimages.xml.rels",
          content: `<Relationships><Relationship Id="rIdWps" Target="media/image2.png"/></Relationships>`,
        },
        { name: "xl/media/image1.png", content: fakePng1 },
        { name: "xl/media/image2.png", content: fakePng2 },
      ]);

      const extracted = await extractXlsxImagesFromBytes(xlsxBytes);
      expect(extracted.totalImages).toBe(2);
      const sheet1 = extracted.bySheet.get("Sheet1")!;
      // Row 2 (index 1), Col C (index 2) -> DISPIMG
      expect(sheet1.get("1:2")?.[0].name).toBe("image2.png");
      // Row 3 (index 2), Col C (index 2) -> drawing1 anchor
      expect(sheet1.get("2:2")?.[0].name).toBe("image1.png");
    });

    it("Word .docx 真提图 + ZIP 图文包 + 延迟上传（预览不调 uploadAsset，入库才上传）", async () => {
      const fakeImg = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7]);
      const docxBytes = buildStoredZip([
        {
          name: "word/document.xml",
          content: `<w:document><w:body><w:p><w:r><w:t>1. 如图所示电路图：</w:t></w:r><w:r><w:drawing><a:blip r:embed="rIdImg"/></w:drawing></w:r></w:p></w:body></w:document>`,
        },
        {
          name: "word/_rels/document.xml.rels",
          content: `<Relationships><Relationship Id="rIdImg" Target="media/circuit1.png"/></Relationships>`,
        },
        { name: "word/media/circuit1.png", content: fakeImg },
      ]);

      const registry = new PendingMediaRegistry();
      const uploadSpy = vi.fn(async (_blob: Blob, filename: string) => `assets/uploaded-${filename}`);

      const docxRes = await extractDocxWithMediaFromBytes(docxBytes, (name, bytes, mime) =>
        registry.registerBytes(bytes, name, mime),
      );
      expect(docxRes.media.size).toBe(1);
      expect(docxRes.text).toContain("![circuit1.png](blob:");
      expect(uploadSpy).not.toHaveBeenCalled(); // 预览阶段严禁上传

      const previewUrlMatch = docxRes.text.match(/\((blob:[^)]+)\)/);
      const previewUrl = previewUrlMatch![1];

      const zipBytes = buildStoredZip([
        { name: "exam.md", content: "1. 如图 ![](images/q1.png)\nA. 对  B. 错\n【答案】对" },
        { name: "images/q1.png", content: fakeImg },
      ]);
      const bundle = await extractZipQuestionBundleFromBytes(zipBytes);
      expect(bundle.isSyNativePackage).toBe(false);
      expect(bundle.primaryFile?.name).toBe("exam.md");
      expect(bundle.imageLookup.get("images/q1.png")?.name).toBe("q1.png");

      // 正式入库时只上传实际被引用的媒体
      const qToCommit: Question = {
        id: "q-img-1",
        type: "judge",
        stem: `如图所示\n![circuit1.png](${previewUrl})`,
        options: [],
        answer: "对",
        score: 1,
        origin: "imported",
        hash: "h-img",
      };
      const resolved = await resolvePendingMediaForCommit([qToCommit], registry, uploadSpy);
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(resolved.uploadedCount).toBe(1);
      expect(resolved.questions[0].stem).toContain("assets/uploaded-circuit1.png");
      expect(resolved.questions[0].stem).not.toContain("blob:");
    });
  });

  describe("4. 真艾宾浩斯调度、listQuestions 缓存与诊断 O(N)", () => {
    it("艾宾浩斯调度按 streakCorrect 与 lastAttemptAt 动态推算 nextDueAt 并分桶", () => {
      const day = 86_400_000;
      const t0 = 1_800_000_000_000;
      const w0: WrongItem = {
        qid: "q-w0",
        firstWrongAt: t0 - 2 * day,
        lastWrongAt: t0 - 2 * day,
        wrongCount: 1,
        streakCorrect: 0,
        myAnswer: "A",
        status: "active",
      };
      // 刚独立答对 1 次 -> streak=1, lastAttemptAt = t0 -> nextDueAt = t0 + 3 天（不再留在今日到期桶）
      const w1: WrongItem = {
        qid: "q-w1",
        firstWrongAt: t0 - 5 * day,
        lastWrongAt: t0 - 5 * day,
        wrongCount: 1,
        streakCorrect: 1,
        myAnswer: "A",
        status: "active",
      };
      const lastAttemptMap = new Map<string, number>([["q-w1", t0]]);

      const s0 = computeWrongEbbinghausSchedule(w0, lastAttemptMap, t0);
      expect(s0.isDue).toBe(true);
      expect(s0.bucketId).toBe("due_now");

      const s1 = computeWrongEbbinghausSchedule(w1, lastAttemptMap, t0);
      expect(s1.isDue).toBe(false);
      expect(s1.intervalDays).toBe(3);
      expect(s1.bucketId).toBe("1d_3d");

      const buckets = bucketWrongbookByEbbinghaus([w0, w1], lastAttemptMap, t0);
      expect(buckets[0].items.map((x) => x.item.qid)).toEqual(["q-w0"]);
      expect(buckets[1].items.map((x) => x.item.qid)).toEqual(["q-w1"]);
    });

    it("BankDomainService.listQuestions 30s 内存缓存生效并在写后/invalidate 时精准失效", async () => {
      let sqlCalls = 0;
      const sampleQ = {
        id: "q-cache-1",
        type: "single",
        stem: "缓存测试题干内容",
        options: ["A", "B"],
        answer: "A",
        score: 1,
        origin: "manual",
        hash: "hc1",
        blockId: "b-1",
        rootId: "r-1",
        hpath: "/题库",
      };
      const client = {
        listQuestions: vi.fn(async () => {
          sqlCalls++;
          return [sampleQ];
        }),
      } as unknown as KernelApiClient;
      const app = new ExamApp({ client, storage: new MemoryStorage(), now: () => 1_800_000_000_000 });
      app.kernelOnline = true;
      app.banks = [{ id: "nb-1", name: "测试库", createdAt: 1 }];

      // 连续调用 3 次命中同一缓存，SQL 仅执行 1 次
      await app.listQuestions("nb-1");
      await app.listQuestions("nb-1");
      await app.listQuestions("nb-1");
      expect(sqlCalls).toBe(1);

      // bypassCache 强制回读
      await app.listQuestions("nb-1", { bypassCache: true });
      expect(sqlCalls).toBe(2);

      // app.invalidate() 精准清缓存
      app.invalidate();
      await app.listQuestions("nb-1");
      expect(sqlCalls).toBe(3);
    });

    it("diagnosticEngine 在 3000 题 × 5000 条作答下保持 O(N) 毫秒级耗时", () => {
      const qs: Question[] = Array.from({ length: 3000 }, (_, i) => ({
        id: `q-${i}`,
        type: "single",
        stem: `题目 ${i}`,
        options: ["A", "B"],
        answer: "A",
        kp: `数学/章节${i % 20}`,
        prerequisites: i % 5 === 0 ? ["数学/前置基础"] : undefined,
        score: 1,
        origin: "imported",
        hash: `h-${i}`,
      }));
      const attempts = Array.from({ length: 5000 }, (_, i) => ({
        questionId: `q-${i % 3000}`,
        correct: i % 3 !== 0,
      }));
      const tStart = performance.now();
      const report = diagnoseQuestionRootCauses(qs[0], qs, attempts, new Set(["q-1"]));
      const elapsed = performance.now() - tStart;
      expect(report.targetQid).toBe("q-0");
      expect(elapsed).toBeLessThan(200);
    });

    it(".lvcards 导出满足单超级块规范且 repairQuestionWithGate 可自愈公式与格式化", () => {
      const q: Question = {
        id: "q-card-compat",
        type: "single",
        stem: "下列关于 HTTP 的说法正确的是（  ）",
        options: ["无状态协议", "仅支持二进制"],
        answer: "A",
        analysis: "HTTP 协议本身是无状态的。",
        score: 1,
        origin: "manual",
        hash: "h-compat",
      };
      const card = questionToLvPackageCard(q);
      // 整个 markdown 必须是一个单块超级块 {{{row ... }}}，不得包含多个顶层 --- 分隔块
      expect(card.markdown.startsWith("{{{row\n")).toBe(true);
      expect(card.markdown.endsWith("\n}}}")).toBe(true);
      expect(card.markdown).not.toContain("\n\n---\n\n");

      const { question: repaired } = repairQuestionWithGate({
        ...q,
        stem: "计算 \\( x^2 \\) 的导数",
        answer: "a",
      });
      expect(repaired.answer).toBe("A");
      expect(repaired.stem).toContain("$x^2$");
    });
  });
});
