/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_CHUNK_MAX_CHARS,
  sliceText,
  truncateAtNaturalBoundary,
  reviewQuestions,
} from "@/ai/gen";
import { OpenAiChannel } from "@/ai/client";
import {
  PdfEncryptedError,
  computeClampedPdfScale,
  hasPdfTrailerEncryptMarker,
  openManagedPdfDocument,
  destroyActivePdfSession,
} from "@/core/pdfImport";
import { extractPdfPaperTextWithFallback } from "@/ui/practice/services/pdfOcrService";
import {
  MAX_MATERIAL_AI_CHARS,
  bridgeMaterialToAiAsync,
} from "@/ui/practice/services/materialManagementService";
import {
  classifyReviewQueue,
  batchConfirmNonWarning,
  getQuestionReviewWarnings,
} from "@/core/reviewQueue";
import {
  normalizeCropRect,
  mapNormalizedRectToCanvasPixels,
  computeHorizontalQuestionStrips,
} from "@/core/pdfCrop";
import {
  clampZoomScale,
  computePinchDistance,
  computePinchScale,
  computeDoubleTapZoomScale,
  computeFitWidthZoomPercent,
  clampPanOffset,
} from "@/core/pinchZoom";
import {
  createExamVaultAdapter,
  countExamSnapshotRecords,
  stripSecretsForVault,
} from "@/domain/snapshotVaultAdapter";
import {
  LV_ECOSYSTEM_TOGGLES_KEY,
  LvAiPolicyBlockedError,
  setLvEcosystemToggles,
  createDefaultLvEcosystemToggles,
} from "@/libs/lv-ai-gate";
import { createAiChannel } from "@/ui/practice/services/aiWorkflowService";
import { ensureAiEndpointConsent } from "@/ui/practice/services/aiStudioService";
import { makeQuestion } from "@/core/blockTemplate";
import { handleDrawerTabKey, handleDrawerNavKey } from "@/ui/shared/drawerAccessibility";

const ROOT = process.cwd();

describe("Wave 1 · 小驴考试阶段 2 体验加强 + 跨机容灾 + AI 隐私统一闸门", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    await destroyActivePdfSession();
  });

  it("1.1 PDF.js 单例复用、page.cleanup、loadingTask.destroy、2400px 钳位与加密预检", async () => {
    // 2400px 钳位纯函数
    expect(computeClampedPdfScale(800, 1000, 2.0, 2400)).toBe(2.0);
    expect(computeClampedPdfScale(1500, 2000, 2.0, 2400)).toBeCloseTo(1.2, 5);

    // 加密 PDF trailer 预检
    const encBytes = new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\ntrailer << /Size 2 /Encrypt 5 0 R >>\n%%EOF", "latin1"));
    expect(hasPdfTrailerEncryptMarker(encBytes)).toBe(true);
    const plainBytes = new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\ntrailer << /Size 2 /Root 1 0 R >>\n%%EOF", "latin1"));
    expect(hasPdfTrailerEncryptMarker(plainBytes)).toBe(false);

    // 加密 PDF 在 openManagedPdfDocument 时直接抛出 PdfEncryptedError
    const dummyPdfjs = { getDocument: vi.fn() };
    await expect(openManagedPdfDocument(dummyPdfjs as any, encBytes)).rejects.toThrow(PdfEncryptedError);
    expect(dummyPdfjs.getDocument).not.toHaveBeenCalled();

    // 单例复用 + page.cleanup + loadingTask.destroy + 单画布复用 + canvas.width=0 释放
    const pageCleanup = vi.fn();
    const docCleanup = vi.fn();
    const docDestroy = vi.fn();
    const taskDestroy = vi.fn();
    const renderCancel = vi.fn();
    let getDocCalls = 0;

    const fakePdfjs = {
      getDocument: vi.fn(() => {
        getDocCalls++;
        return {
          destroy: taskDestroy,
          promise: Promise.resolve({
            numPages: 2,
            cleanup: docCleanup,
            destroy: docDestroy,
            getPage: async (p: number) => ({
              getViewport: ({ scale }: { scale: number }) => ({ width: 1500 * scale, height: 2000 * scale }),
              getTextContent: async () => ({ items: [] }),
              render: () => ({ promise: Promise.resolve(), cancel: renderCancel }),
              cleanup: pageCleanup,
              _pageNum: p,
            }),
          }),
        };
      }),
    };

    const createdCanvases: Array<{ width: number; height: number }> = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (tag === "canvas") {
        const c = {
          width: 0,
          height: 0,
          getContext: () => ({}),
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"], { type: "image/png" })),
        };
        createdCanvases.push(c);
        return c as unknown as HTMLElement;
      }
      return origCreateElement(tag);
    }) as any);

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 100, data: [{ text: "1. 扫描题\nA. 1 B. 2\n答案：A" }] }),
    }) as any;

    try {
      const outcome = await extractPdfPaperTextWithFallback(
        { kernelOnline: false },
        plainBytes,
        {
          fileName: "big.pdf",
          umiOcrEndpoint: "http://127.0.0.1:1224/api/ocr",
          pdfjsOverride: fakePdfjs as any,
        },
      );
      expect(getDocCalls).toBe(1); // L1 + L2 共用单实例 pdfDoc
      expect(createdCanvases).toHaveLength(1); // 全程仅创建 1 块画布复用
      expect(createdCanvases[0]!.width).toBe(0); // 结束后释放 GPU 显存
      expect(createdCanvases[0]!.height).toBe(0);
      expect(pageCleanup).toHaveBeenCalledTimes(4); // 2 页 L1 + 2 页 L2
      expect(docCleanup).toHaveBeenCalledTimes(1);
      expect(docDestroy).toHaveBeenCalledTimes(1);
      expect(taskDestroy).toHaveBeenCalledTimes(1);
      expect(outcome.ocrPagesCount).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 重复打开新 PDF 时，旧单例自动销毁
    const oldDocDestroy = vi.fn();
    const oldTaskDestroy = vi.fn();
    const secondPdfjs = {
      getDocument: vi
        .fn()
        .mockReturnValueOnce({
          destroy: oldTaskDestroy,
          promise: Promise.resolve({ numPages: 1, destroy: oldDocDestroy, getPage: vi.fn() }),
        })
        .mockReturnValueOnce({
          destroy: vi.fn(),
          promise: Promise.resolve({ numPages: 1, destroy: vi.fn(), getPage: vi.fn() }),
        }),
    };
    await openManagedPdfDocument(secondPdfjs as any, plainBytes);
    const secondHandle = await openManagedPdfDocument(secondPdfjs as any, plainBytes);
    expect(oldDocDestroy).toHaveBeenCalledTimes(1);
    expect(oldTaskDestroy).toHaveBeenCalledTimes(1);
    await secondHandle.close();
  });

  it("1.2 PDF 3000 字自然边界分段、二遍审题对齐与 24,000 字学习资料分页桥接", async () => {
    expect(AI_CHUNK_MAX_CHARS).toBe(3000);
    expect(MAX_MATERIAL_AI_CHARS).toBe(24000);

    // 构造多道题目：保证切分点落在题号边界，不在题干和选项中间硬截断
    const questionsText = Array.from({ length: 18 }, (_, i) =>
      `${i + 1}. 这是第 ${i + 1} 道完整选择题题干，描述一段核心知识点原理用于边界对齐验证。` +
      "补充说明细节。".repeat(25) +
      `\nA. 选项甲${i + 1}\nB. 选项乙${i + 1}\nC. 选项丙${i + 1}\nD. 选项丁${i + 1}\n答案：A`,
    ).join("\n\n");

    const chunks = sliceText(questionsText, AI_CHUNK_MAX_CHARS);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(AI_CHUNK_MAX_CHARS);
      // 每个分片结尾必须是完整题目结尾（以答案：A 结尾），不被硬切
      expect(c.trim().endsWith("答案：A")).toBe(true);
    }

    const trunc = truncateAtNaturalBoundary(questionsText, 3000);
    expect(trunc.truncated).toBe(true);
    expect(trunc.text.length).toBeLessThanOrEqual(3000);
    expect(trunc.text.endsWith("答案：A")).toBe(true);

    // reviewQuestions 与 3000 字自然边界对齐
    let sentReviewPrompt = "";
    const q = makeQuestion({ type: "single", stem: "测试", options: ["1", "2"], answer: "A" });
    await reviewQuestions(
      {
        id: "siyuan",
        chat: async (msgs) => {
          sentReviewPrompt = msgs[1]!.content;
          return JSON.stringify([{ id: q.id, confidence: 0.95, pass: true }]);
        },
      },
      [q],
      questionsText,
    );
    expect(sentReviewPrompt).toContain("答案：A\n\n【待核题目】");

    // 学习资料带入 AI：24,000 字放宽 + 真实截取页码与续拆元数据
    const fakePdfBytes = new Uint8Array(Buffer.from("%PDF-1.4\n%%EOF", "latin1"));
    const pageLongText = "某知识点正文段落内容。".repeat(320); // ~3520 字/页，10 页 ~35,200 字 > 24,000
    const mockPdfjs = {
      getDocument: () => ({
        destroy: vi.fn(),
        promise: Promise.resolve({
          numPages: 10,
          destroy: vi.fn(),
          getPage: async () => ({
            getViewport: () => ({ width: 600, height: 800 }),
            getTextContent: async () => ({
              items: [{ str: pageLongText, transform: [1, 0, 0, 1, 50, 700], width: 400 }],
            }),
            cleanup: vi.fn(),
          }),
        }),
      }),
    };
    const { invalidateChunk, loadChunk } = await import("@/libs/chunk-loader");
    invalidateChunk("pdfjs");
    delete (window as any).__lvChunks;
    // T-W1-08：本用例聚焦 pdfjs 注入链，共享 libs 底座视为已就位。
    (window as any).__lvLibs = { lvAiRouter: {} };

    const injectedScripts: string[] = [];
    let failNextScriptRegistration = false;
    const origAppendChild = document.head.appendChild.bind(document.head);
    const appendSpy = vi.spyOn(document.head, "appendChild").mockImplementation(((node: Node) => {
      const res = origAppendChild(node);
      if (node instanceof HTMLScriptElement && node.id === "siyuan-exam-chunk-js-pdfjs") {
        injectedScripts.push(node.src || node.getAttribute("src") || "");
        queueMicrotask(() => {
          if (!failNextScriptRegistration) {
            (window as any).__lvChunks = { ...(window as any).__lvChunks, "siyuan-exam:pdfjs": mockPdfjs };
          }
          node.onload?.(new Event("load"));
        });
      }
      return res;
    }) as typeof document.head.appendChild);

    try {
      // 负向门禁：脚本加载后未注册 window.__lvChunks.pdfjs 必须 fail-closed 抛错并清理脏 script 节点
      failNextScriptRegistration = true;
      await expect(loadChunk("pdfjs", { baseCandidates: ["/plugins/siyuan-exam/"] })).rejects.toThrow(/分包缺少有效注册导出/);
      expect(document.getElementById("siyuan-exam-chunk-js-pdfjs")).toBeNull();

      // 正向：经真实 loadChunk("pdfjs") <script> 注入链按需注册，不得直接预赋值 window.__lvChunks
      failNextScriptRegistration = false;
      const bridged = await bridgeMaterialToAiAsync(
        {
          listMaterialNotes: () => [],
          bridge: { getFileBytes: async () => fakePdfBytes },
        },
        {
          id: "m-pdf",
          title: "高数讲义",
          kind: "pdf",
          subject: "数学",
          chapter: "第一章",
          locations: [{ kind: "assets", path: "assets/math.pdf" }],
          revision: 1,
          addedAt: Date.now(),
        } as any,
      );
      expect(injectedScripts.some((src) => /\/plugins\/siyuan-exam\/chunks\/pdfjs\.js\?v=/.test(src))).toBe(true);
      expect(bridged.meta.totalPages).toBe(10);
      expect(bridged.meta.pageStart).toBe(1);
      expect(bridged.meta.pageEnd).toBeLessThan(10);
      expect(bridged.meta.hasMorePages).toBe(true);
      expect(bridged.meta.nextStartPage).toBe((bridged.meta.pageEnd ?? 1) + 1);
      expect(bridged.content.length).toBeGreaterThan(20000);
      expect(bridged.content.length).toBeLessThanOrEqual(24500);
      expect(bridged.toast).toContain("第 1–");
      expect(bridged.toast).toContain("共 10 页");
    } finally {
      appendSpy.mockRestore();
      invalidateChunk("pdfjs");
      delete (window as any).__lvLibs;
    }
  });

  it("1.3 双指缩放纯函数 & 1.5 PDF 手动框选坐标归一化与边界钳制纯函数", () => {
    // 双指缩放
    expect(clampZoomScale(10)).toBe(3.5);
    expect(clampZoomScale(0.1)).toBe(0.4);
    const d1 = computePinchDistance({ clientX: 0, clientY: 0 }, { clientX: 0, clientY: 100 });
    const d2 = computePinchDistance({ clientX: 0, clientY: 0 }, { clientX: 0, clientY: 200 });
    expect(d1).toBe(100);
    expect(d2).toBe(200);
    expect(computePinchScale(d1, d2, 1.0)).toBe(2.0);
    expect(computePinchScale(100, 1000, 1.0, 0.4, 3.5)).toBe(3.5);
    expect(computeDoubleTapZoomScale(1.0, 1, 2)).toBe(2);
    expect(computeDoubleTapZoomScale(2.0, 1, 2)).toBe(1);
    expect(computeFitWidthZoomPercent(390, 794, 40, 100)).toBe(46);
    expect(clampPanOffset(999, -999, 2, 300, 400)).toEqual({ x: 150, y: -200 });

    // PDF 框选归一化与钳制（含反向拖拽）
    const crop = normalizeCropRect(350, 420, -20, 120, 400, 500, 12);
    expect(crop.valid).toBe(true);
    expect(crop.rect).toEqual({ x: 0, y: 120, width: 350, height: 300 });
    expect(crop.normalized.x).toBe(0);
    expect(crop.normalized.width).toBeCloseTo(0.875, 5);

    const tiny = normalizeCropRect(10, 10, 15, 14, 400, 500, 12);
    expect(tiny.valid).toBe(false);

    const canvasPx = mapNormalizedRectToCanvasPixels(crop.normalized, 1200, 1500);
    expect(canvasPx).toEqual({ x: 0, y: 360, width: 1050, height: 900 });

    const strips = computeHorizontalQuestionStrips([0.3, 0.7], 0.04);
    expect(strips).toHaveLength(3);
    expect(strips[0]!.y).toBe(0);
    expect(strips[0]!.height).toBeCloseTo(0.3, 5);

    // 验证源码 touch-action 策略与双页审校隔离（PaperAssembleModal 允许单指滚动 pan-x pan-y）
    const lightboxSrc = readFileSync(resolve(ROOT, "src/ui/shared/ImageZoomLightbox.svelte"), "utf8");
    const cropSrc = readFileSync(resolve(ROOT, "src/ui/practice/PdfCropModal.svelte"), "utf8");
    const assembleSrc = readFileSync(resolve(ROOT, "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    const practiceSrc = readFileSync(resolve(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    expect(lightboxSrc).toContain("touch-action: none");
    expect(cropSrc).toContain("touch-action: none");
    expect(assembleSrc).toContain("touch-action:pan-x pan-y");
    expect(practiceSrc).toContain("siyuanImportReport");
  });

  it("1.4 审核队列三态分类（已确认 / 待校对 / 有警告）与批量确认非警告题", () => {
    const clean1 = makeQuestion({ type: "single", stem: "1+1=?", options: ["1", "2"], answer: "B" });
    const clean2 = makeQuestion({ type: "judge", stem: "地球是圆的。", answer: "对" });
    const warnMissingAns = makeQuestion({ type: "single", stem: "缺答案题", options: ["甲", "乙"], answer: "" });
    const warnDupOpts = makeQuestion({ type: "single", stem: "选项重复题", options: ["相同", "相同"], answer: "A" });
    const warnEmptyStem = makeQuestion({ type: "single", stem: "   ", options: ["1", "2"], answer: "A" });

    expect(getQuestionReviewWarnings(warnMissingAns)).toContain("缺答案");
    expect(getQuestionReviewWarnings(warnDupOpts)).toContain("选项重复");
    expect(getQuestionReviewWarnings(warnEmptyStem)).toContain("空题干");

    const all = [clean1, clean2, warnMissingAns, warnDupOpts, warnEmptyStem];
    const summary1 = classifyReviewQueue(all, { confirmedIds: [clean1.id] });
    expect(summary1.counts).toEqual({ all: 5, confirmed: 1, pending: 1, warning: 3 });
    expect(summary1.filterBy("warning").map((x) => x.question.id)).toEqual([
      warnMissingAns.id,
      warnDupOpts.id,
      warnEmptyStem.id,
    ]);

    const batchRes = batchConfirmNonWarning(all, [clean1.id]);
    expect(batchRes.addedCount).toBe(1);
    expect(batchRes.skippedWarningCount).toBe(3);
    expect(batchRes.nextConfirmedIds).toEqual([clean1.id, clean2.id]);

    const summary2 = classifyReviewQueue(all, { confirmedIds: batchRes.nextConfirmedIds });
    expect(summary2.counts).toEqual({ all: 5, confirmed: 2, pending: 0, warning: 3 });
  });

  it("2. lvSnapshotVault 接入：KIT-02 无损导出（偏好白名单）、空库计数 0、diff 预览、幂等恢复合并与卸载清理", async () => {
    let store: Record<string, unknown> = {
      banks: [],
      attempts: { v: 2, events: [] },
      wrongbookOverlays: {},
      mockResults: [],
      smartViews: [],
      importMappings: [],
    };
    const restoreSpy = vi.fn(async (data: Record<string, unknown>) => {
      store = { ...store, ...data };
      return true;
    });
    const mergePrefsSpy = vi.fn();
    const invalidateSpy = vi.fn();
    const statsSpy = vi.fn();

    const adapter = createExamVaultAdapter({
      dumpData: async () => ({
        ...store,
        aiKey: "sk-1234567890abcdef",
        nested: { apiKey: "secret-abc", token: "Bearer xyz123456" },
      }),
      restoreData: restoreSpy,
      readSafePreferences: () => ({
        dailyGoal: 20,
        aiKey: "sk-must-not-export",
        aiEndpoint: "https://secret.example.com/v1",
      }),
      mergeSafePreferences: mergePrefsSpy,
      invalidateApp: invalidateSpy,
      dispatchPublicStats: statsSpy,
    });

    expect(adapter.pluginId).toBe("siyuan-exam");
    expect(adapter.label).toBe("小驴考试");
    expect(adapter.schemaVersion).toBe(1);

    // 空库快照计数严格为 0；KIT-02 raw 普通字段/文本无损，preferences 仍遵守白名单
    const emptySnap = await adapter.exportSnapshot();
    expect(adapter.countRecords(emptySnap)).toBe(0);
    const emptyJson = JSON.stringify(emptySnap);
    expect(emptyJson).toContain("sk-1234567890abcdef");
    expect(emptyJson).toContain("secret-abc");
    expect(emptyJson).toContain("xyz123456");
    expect((emptySnap as Record<string, unknown>).aiKey).toBe("sk-1234567890abcdef");
    expect((emptySnap as Record<string, unknown>).nested).toEqual({ apiKey: "secret-abc", token: "Bearer xyz123456" });
    expect(emptyJson).not.toContain("sk-must-not-export");
    expect(emptyJson).not.toContain("secret.example.com");
    expect((emptySnap.preferences as Record<string, unknown>).dailyGoal).toBe(20);
    expect((emptySnap.preferences as Record<string, unknown>).aiKey).toBeUndefined();
    expect((emptySnap.preferences as Record<string, unknown>).aiEndpoint).toBeUndefined();

    // 有数据时计数与 diff 预览准确
    const incomingSnap = {
      banks: [{ id: "b1", name: "408" }],
      attempts: { v: 2, events: [{ eid: "e1" }, { eid: "e2" }] },
      wrongbookOverlays: { q1: { status: "active" } },
      mockResults: [{ runId: "r1" }],
      smartViews: [{ id: "sv1", name: "错题视图" }],
      importMappings: [{ name: "默认模板" }],
      preferences: { dailyGoal: 30, aiKey: "sk-injected-should-strip" },
    };
    expect(countExamSnapshotRecords(incomingSnap)).toBe(7);

    const diff = await adapter.previewDiff(incomingSnap);
    expect(diff.currentCount).toBe(0);
    expect(diff.incomingCount).toBe(7);
    expect(diff.summary).toContain("题库 0");
    expect(diff.summary).toContain("题库 1");
    expect(diff.summary).toContain("刷题 2");

    // 恢复合并并触发视图刷新与安全偏好合并（restoreData 收无损 incoming；偏好合并仍走白名单）
    const ok = await adapter.importMerge(incomingSnap);
    expect(ok).toBe(true);
    expect(restoreSpy).toHaveBeenCalledTimes(1);
    const restoredArg = restoreSpy.mock.calls[0]![0];
    expect(JSON.stringify(restoredArg)).toContain("sk-injected-should-strip");
    expect((restoredArg.preferences as Record<string, unknown>).aiKey).toBe("sk-injected-should-strip");
    expect(mergePrefsSpy).toHaveBeenCalledWith({ dailyGoal: 30 });
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(statsSpy).toHaveBeenCalledTimes(1);

    // KIT-02：无损副本校验
    const rawForClone = {
      a: "Bearer abcdefgh",
      apiKey: "123",
      safe: "ok",
      nested: { token: "t", secret: "s" },
      note: "task-list-template risk-assessment-2025",
    };
    const stripped = stripSecretsForVault(rawForClone);
    expect(stripped).toEqual(rawForClone);
    expect(stripped).not.toBe(rawForClone);

    // 验证源码接线与 onunload 注销
    const bridgeSrc = readFileSync(resolve(ROOT, "src/bootstrap/ecosystemBridge.ts"), "utf8");
    const indexSrc = readFileSync(resolve(ROOT, "src/index.ts"), "utf8");
    const settingsSrc = readFileSync(resolve(ROOT, "src/bootstrap/settingsSetup.ts"), "utf8");
    const reportSrc = readFileSync(resolve(ROOT, "src/ui/report/ReportTab.svelte"), "utf8");
    expect(bridgeSrc).toContain("lvSnapshotVault.register(");
    expect(bridgeSrc).toContain("lvSnapshotVault.scheduleAutoBackup(EXAM_VAULT_PLUGIN_ID)");
    expect(indexSrc).toContain('lvSnapshotVault.unregister("siyuan-exam")');
    expect(settingsSrc).toContain("lvSnapshotVault.runBackupNow");
    expect(settingsSrc).toContain("lvSnapshotVault.openRestoreWizardDialog");
    expect(reportSrc).toContain("lvSnapshotVault.runBackupNow");
    expect(reportSrc).toContain("lvSnapshotVault.openRestoreWizardDialog");
  });

  it("3. AI 隐私统一闸门：aiSiyuanOnly=true 与未授权共享 Key 时 100% 硬拦截，且焦点陷阱护栏对齐", async () => {
    // 1) 开启 aiSiyuanOnly = true
    setLvEcosystemToggles({
      ...createDefaultLvEcosystemToggles(),
      aiSiyuanOnly: true,
    });
    expect(JSON.parse(localStorage.getItem(LV_ECOSYSTEM_TOGGLES_KEY)!).aiSiyuanOnly).toBe(true);

    // createAiChannel 硬拦截自定义 OpenAI 端点
    await expect(
      createAiChannel({} as any, { endpoint: "https://api.openai.com/v1/chat/completions", apiKey: "sk-test-123456" }, "考试"),
    ).rejects.toThrow(LvAiPolicyBlockedError);

    // OpenAiChannel.chat 硬拦截直连请求
    const fetchMock = vi.fn();
    const oai = new OpenAiChannel(
      { endpoint: "https://api.openai.com/v1/chat/completions", apiKey: "sk-test-123456", model: "gpt-4o-mini" },
      fetchMock,
    );
    await expect(oai.chat([{ role: "user", content: "hi" }])).rejects.toThrow(LvAiPolicyBlockedError);
    expect(fetchMock).not.toHaveBeenCalled();

    // ensureAiEndpointConsent 对外部端点在弹窗前即拦截
    const onBlocked = vi.fn();
    const confirmMock = vi.fn().mockResolvedValue(true);
    const consentOk = await ensureAiEndpointConsent(
      "https://api.deepseek.com/v1/chat/completions",
      confirmMock,
      () => null,
      () => {},
      (k) => k,
      { onBlocked },
    );
    expect(consentOk).toBe(false);
    expect(confirmMock).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith(expect.stringContaining("仅允许思源本体 AI"));

    // 思源内置 AI 通道允许通行
    const syCh = await createAiChannel({} as any, {}, "考试");
    expect(syCh.id).toBe("siyuan");

    // 2) 关闭 aiSiyuanOnly，但撤销 siyuan-exam 的共享 Key 授权
    setLvEcosystemToggles({
      ...createDefaultLvEcosystemToggles(),
      aiSiyuanOnly: false,
      aiSharedKeyAllowedPlugins: { "siyuan-exam": false },
    });
    const deniedBlocked = vi.fn();
    const consentDenied = await ensureAiEndpointConsent(
      "https://api.siliconflow.cn/v1/chat/completions",
      confirmMock,
      () => null,
      () => {},
      (k) => k,
      { onBlocked: deniedBlocked, usesSharedKey: true },
    );
    expect(consentDenied).toBe(false);
    expect(deniedBlocked).toHaveBeenCalledWith(expect.stringContaining("未授权共享 AI Key"));

    // 3) 恢复默认后，授权弹层明示真实目标标签：专属端点单跳直连，失败不静默降级到共享路由
    setLvEcosystemToggles(createDefaultLvEcosystemToggles());
    let shownContent = "";
    const consentAllow = await ensureAiEndpointConsent(
      "https://api.siliconflow.cn/v1/chat/completions",
      async (opts) => {
        shownContent = opts.content;
        return true;
      },
      () => null,
      () => {},
      (_k, fb) => fb || "",
    );
    expect(consentAllow).toBe(true);
    // 新文案：明示这是插件专属端点（真实 host + 全路径），且明确「失败不会自动切换到共享路由」
    expect(shownContent).toContain("插件专属端点 https://api.siliconflow.cn");
    expect(shownContent).toContain("失败不会自动切换到共享路由");

    // 4) drawerAccessibility IME 合成期放行
    const closeSpy = vi.fn();
    const escIme = new KeyboardEvent("keydown", { key: "Escape", isComposing: true });
    handleDrawerNavKey(escIme, { onClose: closeSpy });
    expect(closeSpy).not.toHaveBeenCalled();

    const drawer = document.createElement("div");
    const tabIme = new KeyboardEvent("keydown", { key: "Tab", isComposing: true });
    const preventSpy = vi.spyOn(tabIme, "preventDefault");
    handleDrawerTabKey(drawer, tabIme);
    expect(preventSpy).not.toHaveBeenCalled();
  });
});
