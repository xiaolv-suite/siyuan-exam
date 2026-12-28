<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import ImportStudioView from "@/ui/practice/ImportStudioView.svelte";
  import type { ExamApp, BankInfo } from "@/app";
  import type { Question } from "@/core/types";
  import { escapeHtml } from "@/libs/sanitize";
  import { getBridgeSafely } from "@/libs/ecosystem-bridge-kit";
  import { PendingMediaRegistry, resolvePendingMediaForCommit } from "@/core/pendingMedia";
  import { evaluateQuestionQuality } from "@/core/questionQualityGate";
  import { findNearDuplicates } from "@/core/questionDedup";
  import { newBatchId } from "@/core/ids";
  import { segmentExamPaper } from "@/importer/examSegmenter";
  import {
    parseText,
    extractTextRowAt,
    type ImportReport,
    type ImportCheckpoint,
    type DuplicateStrategy,
    type TextParserKind,
    type ExcelColumnMap,
    type ImportError,
  } from "@/importer/pipeline";
  import { columnLabel, emptyAssignment, type MapAssignment } from "@/importer/mapping";
  import {
    downloadImportTemplate,
    exportImportErrorsCsv,
    readClipboardImportText,
    makeFileEventProxy,
    filterUnconfirmedQuestions,
    executeTrialImport,
    importBankFromSyZipFile,
    processImportDrawerDrop,
  } from "@/ui/practice/services/bankImportService";
  import {
    executeCommitImport,
    executeAnswerUpdates,
    buildRetryMissingReport,
  } from "@/ui/practice/services/importExecutionService";
  import {
    executeSpotCheckRender,
    prepareRowFixInitialState,
    executeApplyRowFix,
  } from "@/ui/practice/services/importRepairService";
  import {
    parseSheetRowsWithStrategy,
    prepareMapAssignment,
    validateAndBuildManualMap,
    readAndParseWorkbookFile,
    readAndParseZipQuestionBundle,
  } from "@/ui/practice/services/excelParseWorkflowService";
  import {
    loadExcelMappingsAux,
    saveExcelMappingAux,
  } from "@/ui/practice/services/smartViewManagementService";
  import {
    searchSiyuanDocCandidates,
    extractFromSingleSiyuanDoc,
    extractFromBatchSiyuanDocs,
    parseClozeItems,
    assembleClozeImportReport,
    checkImportCheckpointAux,
    discardImportCheckpointAux,
    buildResumeCheckpointReport,
    toggleClozeSupportMode,
    toggleSelectAllDocCandidates,
    type SiyuanDocCandidate,
    type DocExtractResult,
    type ClozeModeKey,
  } from "@/ui/practice/services/docImportClozeService";
  import type { ParsedClozeItem } from "@/core/cloze";
  import {
    extractPdfPaperTextWithFallback,
    recognizeImageBlobWithFallback,
  } from "@/ui/practice/services/pdfOcrService";
  import { extractDocxWithMediaFromBytes } from "@/ui/practice/services/materialManagementService";
  import { fetchGleanClips, listGleanClipsSafely } from "@/ui/practice/services/gleanEcosystemService";
  import type { GleanClip } from "@/core/gleanBridge";

  export interface ImportSeedPayload {
    seq: number;
    subTab?: "standard" | "cloze" | "siyuan" | "tag" | "glean";
    file?: File;
    ocrSegment?: {
      text: string;
      sourceName: string;
      mediaItems?: Array<{ placeholder: string; blob: Blob; filename: string }>;
    };
  }

  export interface StudioImportHostProps {
    app: ExamApp | null;
    plugin: any;
    hasBank: boolean;
    activeBankId: string;
    bankName: string;
    banks: BankInfo[];
    questions: Question[];
    offline: boolean;
    initialSubTab?: "standard" | "cloze" | "siyuan" | "tag" | "glean";
    seedPayload?: ImportSeedPayload | null;
    t: (k: string, fb?: string) => string;
    showMessage: (msg: string, time?: number, type?: "info" | "error") => void;
    onback: () => void;
    onchangeView: (view: "manual" | "siyuan" | "materials" | "import" | "ai") => void;
    onOpenPdfCrop: (file: File) => void;
    onQuestionsChanged: (opts?: { refreshBanks?: boolean }) => Promise<void>;
    onGoPractice: () => void;
    onGoBrowse: () => void;
    onAiExtractDoc: (docId: string, title: string) => Promise<void>;
  }

  let { initialProps }: { initialProps: StudioImportHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<StudioImportHostProps>({ ...initialProps });
  const tr = (key: string, fallback = ""): string => currentProps.t?.(key, fallback) ?? fallback;
  let appliedSeedSeq = 0;

  let importFileInput = $state<HTMLInputElement | null>(null);
  let importSubTab = $state<"standard" | "cloze" | "siyuan" | "tag" | "glean">(
    // eslint-disable-next-line svelte/no-unused-svelte-ignore -- 构建期 Svelte 编译器仍告警 state_referenced_locally，仅取宿主入口初值
    // svelte-ignore state_referenced_locally
    initialProps.initialSubTab ?? "standard",
  );
  let importDocProfile = $state<"all" | "paper" | "notes" | "cloze" | "table">("all");
  let docSearchQuery = $state("");
  let siyuanDocBusy = $state(false);
  let siyuanDocCandidates = $state<SiyuanDocCandidate[]>([]);
  let selectedDocIds = $state<Record<string, boolean>>({});
  const selectedDocCount = $derived(Object.values(selectedDocIds).filter(Boolean).length);

  let clozeModes = $state<ClozeModeKey[]>(["highlight", "curly"]);
  let clozeInputText = $state("");
  let clozeImporting = $state(false);
  let clozeParsedItems = $state<ParsedClozeItem[]>([]);

  let importText = $state("");
  let selectedTextParser = $state<"auto" | TextParserKind>("auto");
  let importReport = $state<ImportReport | null>(null);
  let importError = $state("");
  let committing = $state(false);
  let importParsing = $state(false);
  let importPreviewBankId = $state("");
  let trialBusy = $state(false);
  let importDragOver = $state(false);
  const importBusy = $derived(committing || trialBusy || importParsing);
  let dupeStrategy = $state<DuplicateStrategy>("skip");
  let importResult = $state<null | {
    written: number;
    confirmed: number;
    missing: number;
    verified: boolean;
    cancelled?: boolean;
    unprocessed?: number;
    pendingIndex?: number;
  }>(null);
  let updateResult = $state<null | { ok: number; failed: number; missing: number; unprocessed?: number }>(null);
  let commitCancelRequested = false;
  let commitProgress = $state<{ done: number; total: number } | null>(null);

  let savedMappings = $state<{ name: string; map: ExcelColumnMap }[]>([]);
  let selectedMapping = $state("");
  let lastMap = $state<ExcelColumnMap | null>(null);
  let mappingBusy = $state(false);

  let activeSheet = $state("");
  let sheetRowsCache = $state(new Map<string, string[][]>());
  let mapEditorOpen = $state(false);
  let manualMap = $state<ExcelColumnMap | null>(null);
  let mapAssign = $state<MapAssignment>(emptyAssignment());
  let mapErrors = $state<string[]>([]);

  const MAP_FIELDS: {
    key: "type" | "stem" | "answer" | "analysis" | "difficulty" | "kp" | "score" | "source";
    i18n: string;
  }[] = [
    { key: "type", i18n: "import.f.type" },
    { key: "stem", i18n: "import.f.stem" },
    { key: "answer", i18n: "import.f.answer" },
    { key: "analysis", i18n: "import.f.analysis" },
    { key: "difficulty", i18n: "import.f.difficulty" },
    { key: "kp", i18n: "import.f.kp" },
    { key: "score", i18n: "import.f.score" },
    { key: "source", i18n: "import.f.source" },
  ];

  let spotIds = $state<string[]>([]);
  let spotHtml = $state<Record<string, string>>({});
  let spotBusy = $state(false);
  let fixRow = $state<number | null>(null);
  let fixCells = $state<string[]>([]);
  let fixText = $state("");
  let fixNote = $state("");

  let trialConfirmed = $state<string[]>([]);
  let trialNote = $state("");
  const remainingImportQuestions = $derived(
    importReport ? filterUnconfirmedQuestions(importReport.ok, trialConfirmed) : [],
  );

  let retryPool = $state<Question[]>([]);
  let retryBatch = $state("");
  let retryBankId = $state("");
  let importCheckpoint = $state<ImportCheckpoint | null>(null);

  let gleanClips = $state<GleanClip[]>([]);
  let gleanLoading = $state(false);
  let selectedGleanIds = $state<Record<string, boolean>>({});
  const selectedGleanCount = $derived(Object.values(selectedGleanIds).filter(Boolean).length);

  let selectedTag = $state("#考点");
  let customTagInput = $state("");
  let taggedBlocks = $state<Array<{ id: string; content: string; displayContent?: string; rootId: string; hpath: string }>>([]);
  let tagSearchBusy = $state(false);

  let paperOcrBusy = $state(false);
  let paperOcrStatusText = $state("");
  let paperOcrAbortCtrl: AbortController | null = null;

  const pendingImportMedia = new PendingMediaRegistry();
  let sheetCellImagesCache = $state(new Map<string, Map<string, string[]>>());
  let zipImageRefResolver = $state<((ref: string) => string | undefined) | undefined>(undefined);

  onDestroy(() => {
    paperOcrAbortCtrl?.abort();
    pendingImportMedia.clear();
  });

  function inputLike(file: File): { target: HTMLInputElement } {
    return makeFileEventProxy(file) as unknown as { target: HTMLInputElement };
  }

  function applySeedIfNew(seed?: ImportSeedPayload | null): void {
    if (!seed || seed.seq <= appliedSeedSeq) return;
    appliedSeedSeq = seed.seq;
    if (seed.subTab) importSubTab = seed.subTab;
    if (seed.file) {
      void onExcelFile(inputLike(seed.file) as unknown as Event);
    }
    if (seed.ocrSegment) {
      let text = seed.ocrSegment.text;
      if (seed.ocrSegment.mediaItems?.length) {
        for (const m of seed.ocrSegment.mediaItems) {
          const previewUrl = URL.createObjectURL(m.blob);
          pendingImportMedia.registerExplicitUrl(previewUrl, m.blob, m.filename);
          text = text.replace(m.placeholder, previewUrl);
        }
      }
      void doSegmentPaperText(text, seed.ocrSegment.sourceName);
    }
  }

  export function updateProps(nextProps: StudioImportHostProps): void {
    const prevBank = currentProps.activeBankId;
    currentProps = { ...nextProps };
    if (nextProps.activeBankId !== prevBank) {
      void checkImportCheckpoint();
    }
    applySeedIfNew(nextProps.seedPayload);
  }

  async function checkImportCheckpoint() {
    importCheckpoint = await checkImportCheckpointAux(currentProps.app, currentProps.activeBankId);
  }

  async function loadMappings() {
    if (!currentProps.app) return;
    savedMappings = await loadExcelMappingsAux(currentProps.app);
  }

  onMount(() => {
    void loadMappings();
    void checkImportCheckpoint();
    applySeedIfNew(currentProps.seedPayload);
  });

  function registerXlsxCellImagesToStore(
    cellImagesBySheet?: Map<string, Map<string, Array<{ name: string; path: string; mime: string; bytes: Uint8Array }>>>,
  ): Map<string, Map<string, string[]>> {
    const out = new SvelteMap<string, Map<string, string[]>>();
    if (!cellImagesBySheet) return out;
    for (const [sheetName, coordMap] of cellImagesBySheet) {
      const mapped = new SvelteMap<string, string[]>();
      for (const [coord, list] of coordMap) {
        const urls = list.map((item) => pendingImportMedia.registerBytes(item.bytes, item.name, item.mime));
        mapped.set(coord, urls);
      }
      out.set(sheetName, mapped);
    }
    return out;
  }

  function buildZipImageRefResolver(
    imageLookup: Map<string, { name: string; path: string; mime: string; bytes: Uint8Array }>,
  ): (ref: string) => string | undefined {
    const urlCache = new SvelteMap<string, string>();
    return (rawRef: string) => {
      const clean = rawRef.replace(/\\/g, "/").replace(/^\.\//, "").trim();
      if (!clean) return undefined;
      const found =
        imageLookup.get(clean) ??
        imageLookup.get(clean.toLowerCase()) ??
        imageLookup.get(clean.split("/").pop() || "") ??
        imageLookup.get((clean.split("/").pop() || "").toLowerCase());
      if (!found) return undefined;
      if (urlCache.has(found.path)) return urlCache.get(found.path);
      const url = pendingImportMedia.registerBytes(found.bytes, found.name, found.mime);
      urlCache.set(found.path, url);
      return url;
    };
  }

  function onImportStrategyChange() {
    if (importBusy) return;
    if (sheetRowsCache.get(activeSheet)?.length) parseActiveSheet();
    else {
      importReport = null;
      importPreviewBankId = "";
      importError = currentProps.t("import.repreview");
    }
  }

  /**
   * 统一近似重复策略（与 Manual/AI 同口径 findNearDuplicates ≥0.78）：
   * - coexist：保留新题并在预览里显示近似重复警告
   * - skip：跳过近似重复题（计入 duplicates，不写入）
   * - update（覆盖）：转为 updates 更新已有题的答案/解析（与既有更新式重导共用提交链路）
   */
  function applyNearDuplicatePolicy(report: ImportReport | null): ImportReport | null {
    if (!report) return report;
    const existing = currentProps.questions as Question[];
    if (!existing?.length || !report.ok?.length) return report;
    const hits = findNearDuplicates(report.ok, existing);
    if (!hits.length) return report;
    if (dupeStrategy === "coexist") {
      return { ...report, nearDuplicates: hits };
    }
    const hitById = new Map(hits.map((h) => [h.questionId, h]));
    const kept: Question[] = [];
    const updates = [...(report.updates ?? [])];
    let skipped = 0;
    for (let i = 0; i < report.ok.length; i++) {
      const q = report.ok[i]!;
      const hit = hitById.get(q.id);
      if (!hit) {
        kept.push(q);
        continue;
      }
      if (dupeStrategy === "update") {
        const existingQ = existing.find((e) => e.id === hit.existingId);
        if (existingQ) {
          updates.push({ row: i + 1, q: { ...q, id: existingQ.id, hash: existingQ.hash ?? q.hash } });
          continue;
        }
      }
      skipped++;
    }
    return {
      ...report,
      ok: kept,
      duplicates: report.duplicates + skipped,
      nearDuplicates: hits,
      ...(updates.length ? { updates } : {}),
    };
  }

  async function collectLvCardsReservedIds(): Promise<string[]> {
    const reserved: string[] = [];
    const app = currentProps.app;
    if (!app || typeof app.listBanks !== "function") return [];
    try {
      for (const bank of app.listBanks() ?? []) {
        if (!bank || bank.id === currentProps.activeBankId) continue;
        try {
          for (const q of await app.listQuestions(bank.id)) {
            if (q?.id && !reserved.includes(q.id)) reserved.push(q.id);
          }
        } catch {
          /* 单个题库读取失败不阻断本次导入 */
        }
      }
    } catch {
      /* 读取题库列表失败时退化为仅按目标题库判重 */
    }
    return reserved;
  }

  async function parseImportTextCore() {
    importError = "";
    importResult = null;
    retryPool = [];
    trialConfirmed = [];
    trialNote = "";
    if (!importText.trim()) {
      importError = currentProps.t("import.noInput");
      return;
    }
    const targetBankId = currentProps.activeBankId;
    importReport = null;
    updateResult = null;
    const trimmed = importText.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const { parseQCardsJson } = await import("@/core/qcard");
      const qres = parseQCardsJson(trimmed);
      if (qres.valid && qres.questions.length > 0) {
        importReport = {
          ok: qres.questions,
          errors: [],
          duplicates: 0,
          batch: `batch_${Date.now()}`,
        };
        importPreviewBankId = targetBankId;
        currentProps.showMessage(tr("e4.import.qcardLoadedPrefix", "已识别标准 Agent 题卡（QCard），成功载入 ") + qres.count + tr("e4.import.qcardLoadedSuffix", " 道试题 ✓"), 3500, "info");
        return;
      }
      const { parseLvCardsJsonToQuestions } = await import("@/core/lvcardsBridge");
      const reservedIds = await collectLvCardsReservedIds();
      const lvres = parseLvCardsJsonToQuestions(trimmed, {
        existingQuestions: currentProps.questions,
        reservedIds,
      });
      if (lvres.valid) {
        const conflict = lvres.conflictStats;
        importReport = {
          ok: lvres.questions,
          errors: [],
          duplicates: conflict?.deduped ?? 0,
          batch: `batch_${Date.now()}`,
          ...(conflict && conflict.conflicts > 0 ? { lvcardsConflict: conflict } : {}),
        };
        importPreviewBankId = targetBankId;
        const conflictNote =
          conflict && conflict.conflicts > 0
            ? tr("e4.import.lvConflictPrefix", "；同号冲突 ") + conflict.conflicts + tr("e4.import.lvConflictMid", " 道（重命名 ") + conflict.renamed + tr("e4.import.lvConflictMid2", " 道、内容相同去重 ") + conflict.deduped + tr("e4.import.lvConflictSuffix", " 道）")
            : "";
        const deckName = lvres.deckName || tr("e4.import.unnamedDeck", "未命名卡包");
        currentProps.showMessage(
          lvres.questions.length > 0
            ? tr("e4.import.lvLoadedPrefix", "已识别小驴闪卡包（.lvcards - 《") + deckName + tr("e4.import.lvLoadedMid", "》），成功载入 ") + lvres.count + tr("e4.import.lvLoadedSuffix", " 道试题 ✓") + conflictNote
            : tr("e4.import.lvDedupedPrefix", "已识别小驴闪卡包（.lvcards - 《") + deckName + tr("e4.import.lvDedupedMid", "》），") + (conflict?.deduped ?? 0) + tr("e4.import.lvDedupedSuffix", " 道与题库内容相同已去重") + conflictNote,
          4400,
          "info",
        );
        return;
      }
    }

    importReport = applyNearDuplicatePolicy(await parseText(importText, {
      existingHashes: dupeStrategy === "coexist" ? new Set<string>() : new Set(currentProps.questions.map((q) => q.hash)),
      duplicateStrategy: dupeStrategy,
      parser: selectedTextParser,
    }));
    importPreviewBankId = targetBankId;
  }

  async function doParseText() {
    if (importBusy) return;
    importParsing = true;
    try {
      await parseImportTextCore();
    } catch (e) {
      importError = String(e);
    } finally {
      importParsing = false;
    }
  }

  async function importBankSyZip(file: File) {
    if (!currentProps.app) return;
    try {
      const res = await importBankFromSyZipFile(currentProps.app, file, currentProps.t);
      currentProps.showMessage(res.message, 4600, "info");
      await currentProps.onQuestionsChanged({ refreshBanks: true });
    } catch (err) {
      currentProps.showMessage(String(err instanceof Error ? err.message : err), 4200, "error");
    }
  }

  async function onExcelFile(e: Event) {
    if (importBusy) return;
    importError = "";
    importResult = null;
    importReport = null;
    retryPool = [];
    trialConfirmed = [];
    trialNote = "";
    sheetRowsCache = new Map();
    sheetCellImagesCache = new Map();
    zipImageRefResolver = undefined;
    pendingImportMedia.clear();
    manualMap = null;
    mapEditorOpen = false;
    mapErrors = [];
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    if (/\.zip$/i.test(fileName)) {
      input.value = "";
      importParsing = true;
      try {
        const buf = await file.arrayBuffer();
        const bundle = await readAndParseZipQuestionBundle(new Uint8Array(buf));
        if (bundle.isSyNativePackage) {
          importParsing = false;
          await importBankSyZip(file);
          return;
        }
        if (!bundle.primaryFile) {
          importError = `压缩包《${file.name}》中未找到支持的试题文件（.xlsx / .csv / .tsv / .md / .txt）`;
          return;
        }
        const resolver = bundle.images.length > 0 ? buildZipImageRefResolver(bundle.imageLookup) : undefined;
        zipImageRefResolver = resolver;
        if (bundle.primaryFile.kind === "text") {
          let text = new TextDecoder().decode(bundle.primaryFile.bytes);
          if (resolver) {
            text = text
              .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (full, alt: string, dest: string) => {
                const u = resolver(dest);
                return u ? `![${alt || "配图"}](${u})` : full;
              })
              .replace(/!\[\[([^\]]+)\]\]/g, (full, target: string) => {
                const u = resolver(target.split("|")[0].trim());
                return u ? `![配图](${u})` : full;
              })
              .replace(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi, (full, src: string) => {
                const u = resolver(src);
                return u ? `![配图](${u})` : full;
              });
          }
          importText = text;
          importSubTab = "standard";
          currentProps.showMessage(tr("e4.import.zipLoadedPrefix", "已解压图文题库包《") + file.name + tr("e4.import.zipLoadedMid", "》（含 ") + bundle.images.length + tr("e4.import.zipLoadedSuffix", " 张配图），正在解析预览…"), 3400, "info");
          await parseImportTextCore();
          return;
        }
        const innerBytes = bundle.primaryFile.bytes;
        const innerSlice = innerBytes.buffer.slice(innerBytes.byteOffset, innerBytes.byteOffset + innerBytes.byteLength) as ArrayBuffer;
        const innerFileLike = { name: bundle.primaryFile.name, arrayBuffer: async () => innerSlice };
        const parsed = await readAndParseWorkbookFile(innerFileLike, currentProps.t, currentProps.showMessage);
        sheetRowsCache = parsed.sheets;
        sheetCellImagesCache = registerXlsxCellImagesToStore(parsed.cellImagesBySheet);
        activeSheet = parsed.activeSheet;
        parseActiveSheet();
        if (bundle.images.length > 0 || (parsed.totalImages ?? 0) > 0) {
          currentProps.showMessage(tr("e4.import.imagePkgLoadedPrefix", "已载入图文包《") + file.name + tr("e4.import.imagePkgLoadedMid", "》，共匹配图片 ") + ((parsed.totalImages ?? 0) + bundle.images.length) + tr("e4.import.imagePkgLoadedSuffix", " 张（入库时才上传思源）"), 3600, "info");
        }
      } catch (err) {
        importError = `ZIP 图文包解析失败：${String(err instanceof Error ? err.message : err)}`;
      } finally {
        importParsing = false;
      }
      return;
    }

    if (/\.(txt|gift|aiken|md|text|json|qcard|lvcards)$/i.test(fileName)) {
      input.value = "";
      importParsing = true;
      try {
        const content = await file.text();
        importText = content;
        importSubTab = "standard";
        currentProps.showMessage(tr("e4.import.fileLoadedPrefix", "已成功载入文件《") + file.name + tr("e4.import.fileLoadedSuffix", "》，正在自动解析预览…"), 3000, "info");
        await parseImportTextCore();
      } catch (err) {
        importError = `文本文件读取失败：${String(err instanceof Error ? err.message : err)}`;
      } finally {
        importParsing = false;
      }
      return;
    }

    if (/\.docx$/i.test(fileName)) {
      input.value = "";
      importParsing = true;
      try {
        const buf = await file.arrayBuffer();
        const { text: docxText, media } = await extractDocxWithMediaFromBytes(
          new Uint8Array(buf),
          (name, mediaBytes, mime) => pendingImportMedia.registerBytes(mediaBytes, name, mime),
        );
        if (!docxText.trim()) {
          importError = `Word 文档《${file.name}》中未提取到有效段落正文`;
        } else {
          importText = docxText;
          importSubTab = "standard";
          const imgNote = media.size > 0 ? tr("e4.import.docxImagesPrefix", "（含 ") + media.size + tr("e4.import.docxImagesSuffix", " 张内嵌图片，确认入库时自动上传思源）") : "";
          currentProps.showMessage(tr("e4.import.docxLoadedPrefix", "已成功提取 Word 文档《") + file.name + tr("e4.import.docxLoadedMid", "》正文") + imgNote + tr("e4.import.docxLoadedSuffix", "，正在自动解析试题…"), 3400, "info");
          await parseImportTextCore();
        }
      } catch (err) {
        importError = `Word 文档提取失败：${String(err instanceof Error ? err.message : err)}`;
      } finally {
        importParsing = false;
      }
      return;
    }

    if (/\.pdf$/i.test(fileName) || file.type === "application/pdf") {
      input.value = "";
      await handlePdfFileImport(file);
      return;
    }

    importParsing = true;
    updateResult = null;
    try {
      const parsed = await readAndParseWorkbookFile(file, currentProps.t, currentProps.showMessage);
      sheetRowsCache = parsed.sheets;
      sheetCellImagesCache = registerXlsxCellImagesToStore(parsed.cellImagesBySheet);
      activeSheet = parsed.activeSheet;
      parseActiveSheet();
      if ((parsed.totalImages ?? 0) > 0) {
        currentProps.showMessage(tr("e4.import.sheetImagesPrefix", "已提取表格内嵌图片 ") + parsed.totalImages + tr("e4.import.sheetImagesSuffix", " 张（预览走内存，确认入库才上传思源）"), 3400, "info");
      }
    } catch (err) {
      importError = String(err instanceof Error ? err.message : err);
    } finally {
      importParsing = false;
      input.value = "";
    }
  }

  async function doSegmentPaperText(text: string, sourceName = "纸质扫描试卷") {
    if (!text.trim()) return;
    importParsing = true;
    importError = "";
    try {
      const result = segmentExamPaper(text, {
        source: sourceName,
        defaultKp: currentProps.bankName || "纸质试卷",
      });
      if (!result.questions.length) {
        importText = text;
        importSubTab = "standard";
        await parseImportTextCore();
        if (importReport?.ok?.length) return;
        importError = "未检测到标准题号（如 1. / 2. / **1.** / 一、单选），已将提取文本填入下方文本框，可手动调整后点击「解析并预览」";
        return;
      }
      const seenHash = new SvelteSet(dupeStrategy === "coexist" ? [] : currentProps.questions.map((q) => q.hash));
      const ok: Question[] = [];
      const errors: ImportError[] = result.warnings.map((w, wi) => ({ row: wi + 1, reason: w, raw: "" }));
      let duplicates = 0;
      for (const q of result.questions) {
        if (seenHash.has(q.hash)) {
          duplicates++;
          continue;
        }
        seenHash.add(q.hash);
        const gate = evaluateQuestionQuality(q, { allowDraftMissingAnswer: q.status === "draft" });
        q.confidence = Math.round(gate.score) / 100;
        q.lintIssues = [...gate.blocks, ...gate.warnings].map((it) => it.message);
        ok.push(q);
      }
      importPreviewBankId = currentProps.activeBankId;
      importReport = applyNearDuplicatePolicy({
        batch: newBatchId(),
        ok,
        errors,
        duplicates,
      });
      importResult = null;
      updateResult = null;
      trialConfirmed = [];
      trialNote = "";
      retryPool = [];
      importText = "";
      importSubTab = "standard";
      currentProps.showMessage(tr("e4.import.examSegmentedPrefix", "整卷切题完成！已切出 ") + ok.length + tr("e4.import.examSegmentedSuffix", " 道试题（含质检标记），请在下方审校台核对！"), 4000, "info");
    } catch (err) {
      importError = `整卷切题失败：${String(err instanceof Error ? err.message : err)}`;
    } finally {
      importParsing = false;
    }
  }

  function cancelPaperOcr() {
    paperOcrAbortCtrl?.abort();
  }

  async function handlePdfFileImport(file: File | Blob) {
    if (paperOcrBusy || !currentProps.app) return;
    const ctrl = new AbortController();
    paperOcrAbortCtrl = ctrl;
    paperOcrBusy = true;
    paperOcrStatusText = "正在加载 PDF 解析引擎…";
    importError = "";
    try {
      const fileName = (file as File).name || "exam.pdf";
      const buf = new Uint8Array(await file.arrayBuffer());
      const umiEndpoint = String(currentProps.plugin?.settingUtils?.get?.("ocrEndpoint") ?? "");
      const res = await extractPdfPaperTextWithFallback(currentProps.app, buf, {
        fileName,
        umiOcrEndpoint: umiEndpoint,
        signal: ctrl.signal,
        onProgress: (p) => {
          paperOcrStatusText = p.message;
        },
      });
      if (ctrl.signal.aborted) return;
      if (!res.text.trim()) {
        importError = res.notice;
        currentProps.showMessage(res.notice, 5000, "info");
        return;
      }
      currentProps.showMessage(res.notice, res.failedOcrPages.length > 0 ? 5000 : 3500, "info");
      await doSegmentPaperText(res.text, fileName.replace(/\.pdf$/i, ""));
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        currentProps.showMessage(tr("e4.import.pdfCancelled", "已取消 PDF 解析识别"), 2400, "info");
        return;
      }
      const msg = `PDF 解析失败：${String(err instanceof Error ? err.message : err)}`;
      importError = msg;
      currentProps.showMessage(msg, 4200, "error");
    } finally {
      if (paperOcrAbortCtrl === ctrl) paperOcrAbortCtrl = null;
      paperOcrBusy = false;
      paperOcrStatusText = "";
    }
  }

  async function handlePaperImageFile(file: File | Blob) {
    if (paperOcrBusy) return;
    const fileName = (file as File).name || "scanned-paper.png";
    if (/\.pdf$/i.test(fileName) || file.type === "application/pdf") {
      await handlePdfFileImport(file);
      return;
    }
    if (!currentProps.app) return;
    const ctrl = new AbortController();
    paperOcrAbortCtrl = ctrl;
    paperOcrBusy = true;
    paperOcrStatusText = "正在上传试卷图片并识别文字…";
    try {
      const umiEndpoint = String(currentProps.plugin?.settingUtils?.get?.("ocrEndpoint") ?? "");
      const ocrRes = await recognizeImageBlobWithFallback(currentProps.app, file, {
        fileName,
        umiOcrEndpoint: umiEndpoint,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (!ocrRes.text.trim()) {
        const msg = ocrRes.warning || "OCR 未在试卷图片中识别到文字内容，请确保图片清晰且无强烈反光";
        importError = msg;
        currentProps.showMessage(msg, 5000, "info");
        return;
      }
      await doSegmentPaperText(ocrRes.text, fileName);
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        currentProps.showMessage(tr("e4.import.ocrCancelled", "已取消整卷 OCR 识别"), 2400, "info");
        return;
      }
      const msg = `试卷 OCR 识别失败：${String(err instanceof Error ? err.message : err)}`;
      importError = msg;
      currentProps.showMessage(msg, 4200, "error");
    } finally {
      if (paperOcrAbortCtrl === ctrl) paperOcrAbortCtrl = null;
      paperOcrBusy = false;
      paperOcrStatusText = "";
    }
  }

  function parseActiveSheet() {
    if (committing || trialBusy) return;
    importError = "";
    importReport = null;
    importResult = null;
    updateResult = null;
    importPreviewBankId = currentProps.activeBankId;
    trialConfirmed = [];
    trialNote = "";
    retryPool = [];
    const rows = sheetRowsCache.get(activeSheet);
    if (!rows?.length) {
      importError = currentProps.t("import.emptyFile");
      return;
    }
    const existing = dupeStrategy === "coexist" ? new Set<string>() : new Set(currentProps.questions.map((q) => q.hash));
    const saved = savedMappings.find((m) => m.name === selectedMapping);

    const res = parseSheetRowsWithStrategy({
      rows,
      manualMap,
      savedMap: saved?.map,
      dupeStrategy,
      existingHashes: existing,
      t: currentProps.t,
      cellImages: sheetCellImagesCache.get(activeSheet),
      resolveImageRef: zipImageRefResolver,
    });

    if (res.error) importError = res.error;
    if (res.mismatchFallback) {
      if (manualMap) manualMap = null;
      else if (selectedMapping) selectedMapping = "";
    }
    if (res.needManualEdit) {
      mapAssign = res.initialAssignment ?? emptyAssignment();
      mapErrors = [];
      mapEditorOpen = true;
      return;
    }
    if (res.usedMap) lastMap = res.usedMap;
    if (res.report) importReport = applyNearDuplicatePolicy(res.report);
  }

  function toggleMapEditor() {
    if (importBusy) return;
    mapEditorOpen = !mapEditorOpen;
    if (!mapEditorOpen) return;
    mapErrors = [];
    const rows = sheetRowsCache.get(activeSheet);
    const assign = prepareMapAssignment(rows, manualMap, savedMappings, selectedMapping);
    if (assign) mapAssign = assign;
  }

  function applyManualMap() {
    if (importBusy) return;
    const rows = sheetRowsCache.get(activeSheet);
    if (!rows?.length) return;
    const res = validateAndBuildManualMap(mapAssign, rows[0].length);
    if (!res.valid || !res.map) {
      mapErrors = res.errors;
      return;
    }
    manualMap = res.map;
    selectedMapping = "";
    mapEditorOpen = false;
    parseActiveSheet();
  }

  async function saveMapping() {
    if (!lastMap || mappingBusy || !currentProps.app) return;
    const { inputDialogSync } = await import("@/libs/dialog");
    const name = (
      await inputDialogSync({
        title: currentProps.t("import.mappingName"),
        placeholder: currentProps.t("import.mappingNameHint"),
      })
    )?.trim();
    if (!name) return;
    mappingBusy = true;
    try {
      const res = await saveExcelMappingAux(currentProps.app, savedMappings, name, lastMap, currentProps.t);
      savedMappings = res.next;
      currentProps.showMessage(res.message, res.success ? 2400 : 4200, res.success ? "info" : "error");
    } finally {
      mappingBusy = false;
    }
  }

  async function onImportFileDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    importDragOver = false;
    if (importBusy || !e.dataTransfer?.files?.length) return;
    const file = e.dataTransfer.files[0];
    const res = await processImportDrawerDrop(file);
    if (res.kind === "excel") {
      await onExcelFile(inputLike(res.file) as unknown as Event);
    } else if (res.kind === "text") {
      importText = res.text;
      currentProps.showMessage(currentProps.t("import.fileLoaded"), 2800, "info");
    } else if (res.kind === "error") {
      currentProps.showMessage(currentProps.t(res.messageKey), 3200, "error");
    } else {
      currentProps.showMessage(currentProps.t("import.dropUnsupported", currentProps.t("import.unsupportedDrop")), 3200, "info");
    }
  }

  async function pasteClipboardToImport() {
    const pasted = await readClipboardImportText(currentProps.showMessage, currentProps.t);
    if (pasted) importText = pasted;
  }

  async function doSearchDocs(q: string) {
    if (!currentProps.app) return;
    const query = q.trim();
    selectedDocIds = {};
    if (!query) {
      siyuanDocCandidates = [];
      siyuanDocBusy = false;
      return;
    }
    siyuanDocBusy = true;
    try {
      siyuanDocCandidates = await searchSiyuanDocCandidates(currentProps.app, query);
    } catch (e) {
      currentProps.showMessage(String(e instanceof Error ? e.message : e), 3000, "error");
    } finally {
      siyuanDocBusy = false;
    }
  }

  async function browseRecentDocs() {
    if (!currentProps.app) return;
    selectedDocIds = {};
    siyuanDocBusy = true;
    try {
      siyuanDocCandidates = (await (currentProps.app as any).syncExport?.searchSiyuanDocs?.("", 10))
        ?? (await currentProps.app.searchSiyuanDocs("")).slice(0, 10);
    } catch (e) {
      currentProps.showMessage(String(e instanceof Error ? e.message : e), 3000, "error");
    } finally {
      siyuanDocBusy = false;
    }
  }

  function applyDocExtractionResult(res: { report?: ImportReport | null; message: string; isError?: boolean }, toastTime = 4000) {
    if (res.report) {
      selectedDocIds = {};
      importError = "";
      importPreviewBankId = currentProps.activeBankId;
      importResult = null;
      updateResult = null;
      trialConfirmed = [];
      trialNote = "";
      retryPool = [];
      importReport = applyNearDuplicatePolicy(res.report);
      importText = "";
      importSubTab = "standard";
      currentProps.showMessage(res.message, 4200, "info");
    } else {
      currentProps.showMessage(res.message, toastTime, res.isError ? "error" : "info");
    }
  }

  async function runDocExtract(extractFn: () => Promise<DocExtractResult>, failPrefix: string, toastTime = 4000) {
    if (!currentProps.app || siyuanDocBusy) return;
    siyuanDocBusy = true;
    try {
      const res = await extractFn();
      applyDocExtractionResult(res, toastTime);
    } catch (e) {
      currentProps.showMessage(`${failPrefix}：${String(e instanceof Error ? e.message : e)}`, 4000, "error");
    } finally {
      siyuanDocBusy = false;
    }
  }

  async function importSelectedDocs() {
    const ids = Object.keys(selectedDocIds).filter((k) => selectedDocIds[k]);
    if (ids.length && currentProps.app) {
      await runDocExtract(() => extractFromBatchSiyuanDocs(currentProps.app, ids, { profile: importDocProfile }), "批量提取失败");
    }
  }

  function toggleSelectAllDocs() {
    selectedDocIds = toggleSelectAllDocCandidates(siyuanDocCandidates, selectedDocIds);
  }

  function pickAndImportSiyuanDoc(docId: string, title: string) {
    if (!currentProps.app) return;
    void runDocExtract(() => extractFromSingleSiyuanDoc(currentProps.app, docId, title, { profile: importDocProfile }), "提取失败");
  }

  function importAllSearchedDocs() {
    if (!siyuanDocCandidates.length || !currentProps.app) return;
    void runDocExtract(
      () => extractFromBatchSiyuanDocs(currentProps.app, siyuanDocCandidates.map((d) => d.id), { profile: importDocProfile }),
      "批量提取失败",
      3500,
    );
  }

  function toggleClozeMode(mode: ClozeModeKey) {
    clozeModes = toggleClozeSupportMode(clozeModes, mode);
    if (clozeInputText.trim()) doParseCloze();
  }

  function doParseCloze() {
    if (!clozeInputText.trim()) return;
    const res = parseClozeItems(clozeInputText, clozeModes, currentProps.t);
    clozeParsedItems = res.items;
    if (res.emptyNotice) currentProps.showMessage(res.emptyNotice, 3000, "info");
  }

  async function importClozeQuestions() {
    if (!clozeParsedItems.length || !currentProps.activeBankId || clozeImporting || committing) return;
    clozeImporting = true;
    try {
      const { report } = assembleClozeImportReport(clozeParsedItems);
      const ok = await runCommit(report);
      if (ok) {
        clozeInputText = "";
        clozeParsedItems = [];
      }
    } finally {
      clozeImporting = false;
    }
  }

  async function resumeCheckpoint() {
    if (!importCheckpoint || importBusy) return;
    const cp = importCheckpoint;
    const res = buildResumeCheckpointReport(cp);
    importError = "";
    importResult = null;
    importPreviewBankId = cp.bankId;
    trialConfirmed = res.confirmedIds;
    trialNote = currentProps.t("import.resumedCheckpoint", "已从断点恢复待入库队列，请点击确认入库");
    retryPool = [];
    importReport = res.report;
    importSubTab = "standard";
  }

  async function discardCheckpoint() {
    await discardImportCheckpointAux(currentProps.app);
    importCheckpoint = null;
  }

  async function runCommit(report: ImportReport): Promise<boolean> {
    if (importBusy || !currentProps.app) return false;
    const missingAnswerCount = report.ok.filter(
      (q) => (q.type === "single" || q.type === "multiple" || q.type === "judge") && !String(q.answer ?? "").trim(),
    ).length;
    if (missingAnswerCount > 0) {
      const msg = `有 ${missingAnswerCount} 道选择/判断题缺少参考答案，请先在预览区点击设答案按钮或移除后再入库。`;
      importError = msg;
      currentProps.showMessage(msg, 3600, "error");
      return false;
    }
    const targetBankId = currentProps.activeBankId;
    const targetQuestions = [...currentProps.questions];
    committing = true;
    importError = "";
    updateResult = null;
    commitCancelRequested = false;
    commitProgress = { done: 0, total: report.ok.length };
    const confirmedLen = trialConfirmed.length;
    try {
      let effectiveReport = report;
      if (pendingImportMedia.size > 0 && currentProps.app.kernelOnline && typeof currentProps.app.bridge?.uploadAsset === "function") {
        const mediaRes = await resolvePendingMediaForCommit(
          report.ok,
          pendingImportMedia,
          (blob, fname) => currentProps.app!.bridge.uploadAsset(blob, fname),
        );
        if (mediaRes.failedCount > 0) {
          const msg = `有 ${mediaRes.failedCount} 张配图上传思源失败，已拦截入库防止写入失效图片链接，请检查连接后重试。`;
          importError = msg;
          currentProps.showMessage(msg, 4200, "error");
          return false;
        }
        effectiveReport = { ...report, ok: mediaRes.questions };
      }
      const commitRes = await executeCommitImport(currentProps.app, targetBankId, effectiveReport, confirmedLen, {
        onProgress: (done, total) => {
          commitProgress = { done, total };
        },
        isCancelled: () => commitCancelRequested,
      });
      importResult = commitRes.importResult;
      retryPool = commitRes.retryPool;
      retryBatch = commitRes.retryBatch;
      retryBankId = commitRes.retryBankId;
      void checkImportCheckpoint();
      if (commitRes.cancelled) {
        importResult.cancelled = true;
        importReport = { ...report, ok: retryPool };
        await currentProps.onQuestionsChanged();
        return false;
      }
      if (report.updates?.length) {
        const updRes = await executeAnswerUpdates(currentProps.app, targetBankId, report.updates, targetQuestions, currentProps.t, {
          isCancelled: () => commitCancelRequested,
          onProgress: (done, total) => {
            commitProgress = { done, total };
          },
        });
        updateResult = updRes.updateResult;
        currentProps.showMessage(updRes.message, 5600, updRes.messageType);
        if (updRes.hasIssue) {
          if (updRes.updateResult.unprocessed) importResult.cancelled = true;
          importReport = { ...report, ok: retryPool, updates: report.updates };
          await currentProps.onQuestionsChanged();
          return false;
        }
      }
      importReport = null;
      importText = "";
      pendingImportMedia.clear();
      await currentProps.onQuestionsChanged();
      return true;
    } catch (e) {
      importError = currentProps.offline ? currentProps.t("state.offlineHint") : String(e instanceof Error ? e.message : e);
      return false;
    } finally {
      committing = false;
      commitProgress = null;
    }
  }

  async function commitImport(selectedQuestions?: Question[]) {
    const report = importReport;
    if (!report || importBusy) return;
    const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : report.ok;
    if (importPreviewBankId !== currentProps.activeBankId) {
      importError = currentProps.t("import.bankChanged");
      currentProps.showMessage(importError, 3600, "error");
      return;
    }
    const matByGroup = new SvelteMap<string, string>();
    for (const item of report.ok) {
      if (item.type === "material" && item.group && item.stem) matByGroup.set(item.group, item.stem);
    }
    const unblocked = sourceOk.filter((q) => {
      const hasPending = /!\[[^\]]*\]\((?:blob:|data:|assets\/|@@)/.test([q.stem ?? "", q.analysis ?? "", ...(q.options ?? [])].join("\n"));
      const gate = evaluateQuestionQuality(q, {
        allowDraftMissingAnswer: q.status === "draft",
        materialContextText: q.group ? matByGroup.get(q.group) : undefined,
        hasPendingMedia: hasPending,
      });
      return gate.canCommit;
    });
    if (unblocked.length < sourceOk.length && unblocked.length === 0 && !report.updates?.length) {
      const msg = "所选题目均存在 L1 质检阻断缺陷（空题干/重复选项/缺图等），请先修复后再入库";
      importError = msg;
      currentProps.showMessage(msg, 3600, "error");
      return;
    }
    const remaining = filterUnconfirmedQuestions(unblocked, trialConfirmed);
    if (!remaining.length && !report.updates?.length) {
      importResult = { written: trialConfirmed.length, confirmed: trialConfirmed.length, missing: 0, verified: true };
      retryPool = [];
      importReport = null;
      importText = "";
      trialConfirmed = [];
      trialNote = "";
      return;
    }
    if (await runCommit({ ...report, ok: remaining })) {
      trialConfirmed = [];
      trialNote = "";
    }
  }

  async function trialImport5(selectedQuestions?: Question[]) {
    const report = importReport;
    const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : (report?.ok ?? []);
    const targetPool = report ? filterUnconfirmedQuestions(sourceOk, trialConfirmed) : [];
    if (!report || importBusy || !targetPool.length || !currentProps.app) return;
    if (importPreviewBankId !== currentProps.activeBankId) {
      importError = currentProps.t("import.bankChanged");
      currentProps.showMessage(importError, 3600, "error");
      return;
    }
    trialBusy = true;
    importError = "";
    trialNote = "";
    try {
      let trialSlice = targetPool.slice(0, 5);
      if (pendingImportMedia.size > 0 && currentProps.app.kernelOnline && typeof currentProps.app.bridge?.uploadAsset === "function") {
        const mediaRes = await resolvePendingMediaForCommit(
          trialSlice,
          pendingImportMedia,
          (blob, fname) => currentProps.app!.bridge.uploadAsset(blob, fname),
        );
        if (mediaRes.failedCount > 0) {
          const msg = `有 ${mediaRes.failedCount} 张配图上传思源失败，已取消试导入以防止写入失效链接，请重试。`;
          importError = msg;
          currentProps.showMessage(msg, 4200, "error");
          return;
        }
        trialSlice = mediaRes.questions;
      }
      const res = await executeTrialImport(currentProps.app, currentProps.activeBankId, trialSlice, report.batch, currentProps.t);
      trialConfirmed = [...new Set([...trialConfirmed, ...res.confirmedIds])];
      trialNote = res.note;
      await currentProps.onQuestionsChanged();
    } catch (e) {
      importError = currentProps.offline ? currentProps.t("state.offlineHint") : String(e instanceof Error ? e.message : e);
    } finally {
      trialBusy = false;
    }
  }

  async function spotCheckRender() {
    if (!importReport?.ok.length || spotBusy || !currentProps.app) return;
    spotBusy = true;
    try {
      const res = await executeSpotCheckRender(currentProps.app, importReport.ok, 3);
      spotIds = res.spotIds;
      spotHtml = res.spotHtml;
    } finally {
      spotBusy = false;
    }
  }

  function startRowFix(row: number) {
    if (importBusy) return;
    const report = importReport;
    const sheet = sheetRowsCache.get(activeSheet);
    const abs = row - 1;
    const init = prepareRowFixInitialState(row, sheet?.[abs]);
    fixRow = init.row;
    fixCells = init.cells;
    fixText = init.text;
    fixNote = init.note;
    if (init.cells.length) return;
    void (async () => {
      const blk = await extractTextRowAt(importText, row);
      if (fixRow !== row || importReport !== report) return;
      if (!blk) {
        fixNote = currentProps.t("import.fixUnavailable");
        fixRow = null;
        return;
      }
      fixText = blk;
    })();
  }

  function cancelRowFix() {
    fixRow = null;
    fixCells = [];
    fixText = "";
    fixNote = "";
  }

  async function applyRowFix(errRow: number) {
    if (!importReport || fixRow == null || importBusy) return;
    const res = await executeApplyRowFix({
      currentReport: importReport,
      errRow,
      fixCells,
      fixText,
      sheetRowsCache,
      activeSheet,
      lastMap,
      questions: currentProps.questions,
      dupeStrategy,
      t: currentProps.t,
    });
    importReport = res.nextReport;
    if (res.nextSheetCache) sheetRowsCache = res.nextSheetCache;
    if (res.fixed) {
      cancelRowFix();
      currentProps.showMessage(currentProps.t("import.rowFixed"), 2600, "info");
    } else if (res.fixNote) {
      fixNote = res.fixNote;
    }
  }

  async function retryMissing() {
    if (committing || !retryPool.length) return;
    if (currentProps.activeBankId !== retryBankId) {
      importError = currentProps.t("import.retryWrongBank");
      return;
    }
    await runCommit(buildRetryMissingReport(retryPool, retryBatch, importReport?.updates));
  }

  async function loadGleanClips() {
    gleanLoading = true;
    selectedGleanIds = {};
    try {
      gleanClips = await listGleanClipsSafely(window, 50);
    } catch (err) {
      console.warn("[LvExam] loadGleanClips error:", err);
      void fetchGleanClips;
    } finally {
      gleanLoading = false;
    }
  }

  function toggleSelectAllGlean() {
    const allSelected = gleanClips.length > 0 && gleanClips.every((c) => selectedGleanIds[c.id]);
    const next: Record<string, boolean> = {};
    if (!allSelected) {
      for (const c of gleanClips) next[c.id] = true;
    }
    selectedGleanIds = next;
  }

  async function importSelectedGleanDocs() {
    const ids = Object.keys(selectedGleanIds).filter((id) => selectedGleanIds[id]);
    if (!ids.length || !currentProps.app) return;
    await runDocExtract(() => extractFromBatchSiyuanDocs(currentProps.app, ids, { profile: importDocProfile }), "拾遗文章提取失败");
  }

  async function doSearchTags(tag: string) {
    if (!currentProps.app) return;
    tagSearchBusy = true;
    try {
      const isRiff = tag.includes("闪卡");
      taggedBlocks = isRiff
        ? await currentProps.app.searchRiffCardBlocks()
        : await currentProps.app.searchBlocksByTag(tag);
      currentProps.showMessage(
        taggedBlocks.length ? tr("e4.import.tagFoundPrefix", "成功检索到 ") + taggedBlocks.length + tr("e4.import.tagFoundSuffix", " 个相关考点块！") : tr("e4.import.tagNotFoundPrefix", "未检索到包含 ") + tag + tr("e4.import.tagNotFoundSuffix", " 的内容块"),
        2500,
        "info",
      );
    } catch (err) {
      currentProps.showMessage(tr("e4.import.tagSearchFailedPrefix", "检索标签失败：") + String(err instanceof Error ? err.message : err), 3000, "error");
    } finally {
      tagSearchBusy = false;
    }
  }

  async function doImportTagQuestions(tag: string) {
    if (!currentProps.app || tagSearchBusy) return;
    tagSearchBusy = true;
    try {
      const report = await currentProps.app.importFromTaggedBlocks(tag);
      applyDocExtractionResult({
        report,
        message: `已从 ${tag} 成功提取 ${report.ok.length} 道试题！`,
      });
    } catch (err) {
      currentProps.showMessage(tr("e4.import.tagExtractFailedPrefix", "从标签提取试题失败：") + String(err instanceof Error ? err.message : err), 3500, "error");
    } finally {
      tagSearchBusy = false;
    }
  }
</script>

<ImportStudioView
  hasBank={currentProps.hasBank}
  banks={currentProps.banks}
  {importCheckpoint}
  {importBusy}
  bind:importDragOver
  bind:importSubTab
  bind:importDocProfile
  bind:docSearchQuery
  {siyuanDocBusy}
  {siyuanDocCandidates}
  bind:selectedDocIds
  {selectedDocCount}
  {clozeModes}
  bind:clozeInputText
  {clozeImporting}
  {clozeParsedItems}
  bind:importText
  {importParsing}
  bind:dupeStrategy
  {savedMappings}
  bind:selectedMapping
  {sheetRowsCache}
  {activeSheet}
  {manualMap}
  bind:mapEditorOpen
  {mapAssign}
  {MAP_FIELDS}
  {mapErrors}
  {importError}
  bind:importReport
  {importPreviewBankId}
  {spotBusy}
  {spotIds}
  {spotHtml}
  {fixRow}
  {fixCells}
  bind:fixText
  {fixNote}
  {lastMap}
  {mappingBusy}
  {committing}
  {remainingImportQuestions}
  {trialConfirmed}
  {trialBusy}
  {commitProgress}
  {trialNote}
  {importResult}
  {updateResult}
  {retryPool}
  t={currentProps.t}
  {escapeHtml}
  {columnLabel}
  onback={currentProps.onback}
  onchangeView={currentProps.onchangeView}
  onResumeCheckpoint={resumeCheckpoint}
  onDiscardCheckpoint={discardCheckpoint}
  onImportFileDrop={onImportFileDrop}
  onDoSearchDocs={(q) => void doSearchDocs(q)}
  onBrowseRecentDocs={() => void browseRecentDocs()}
  onToggleSelectAllDocs={toggleSelectAllDocs}
  onImportSelectedDocs={importSelectedDocs}
  onImportAllSearchedDocs={importAllSearchedDocs}
  onPickAndImportSiyuanDoc={(id, title) => void pickAndImportSiyuanDoc(id, title)}
  onAiExtractDoc={(id, title) => void currentProps.onAiExtractDoc(id, title)}
  hasGleanPlugin={Boolean(getBridgeSafely("glean") || (typeof window !== "undefined" && (window as any).siyuanGlean))}
  gleanClipsList={gleanClips}
  gleanClipsLoading={gleanLoading}
  bind:selectedGleanIds
  {selectedGleanCount}
  onloadGleanClips={() => void loadGleanClips()}
  onextractSelectedGlean={() => void importSelectedGleanDocs()}
  ontoggleGleanId={(id) => {
    selectedGleanIds[id] = !selectedGleanIds[id];
    selectedGleanIds = { ...selectedGleanIds };
  }}
  ontoggleSelectAllGlean={toggleSelectAllGlean}
  onPickGleanClip={(c) => void pickAndImportSiyuanDoc(c.id, c.title)}
  onAiExtractGleanClip={(c) => void currentProps.onAiExtractDoc(c.id, c.title)}
  onToggleClozeMode={(m) => toggleClozeMode(m)}
  onDoParseCloze={doParseCloze}
  onImportClozeQuestions={importClozeQuestions}
  bind:importFileInput
  onPickExcel={() => importFileInput?.click()}
  onExcelFile={onExcelFile}
  onDownloadTemplate={() => void downloadImportTemplate()}
  onPasteClipboard={pasteClipboardToImport}
  bind:selectedTextParser
  onDoParseText={doParseText}
  onImportStrategyChange={onImportStrategyChange}
  onToggleMapEditor={toggleMapEditor}
  onApplyManualMap={applyManualMap}
  onCancelMapEditor={() => (mapEditorOpen = false)}
  onSpotCheckRender={() => void spotCheckRender()}
  onStartRowFix={(row) => startRowFix(row)}
  onApplyRowFix={(row) => void applyRowFix(row)}
  onCancelRowFix={cancelRowFix}
  onDownloadErrorsCsv={() => exportImportErrorsCsv(importReport)}
  onSaveMapping={saveMapping}
  onCommitImport={(qs) => void commitImport(qs)}
  onCancelCommit={() => {
    commitCancelRequested = true;
  }}
  onTrialImport5={(qs) => void trialImport5(qs)}
  onRetryMissing={retryMissing}
  onGoPractice={currentProps.onGoPractice}
  onGoBrowse={currentProps.onGoBrowse}
  bind:selectedTag
  bind:customTagInput
  {taggedBlocks}
  {tagSearchBusy}
  onDoSearchTags={(tg) => void doSearchTags(tg)}
  onImportTagQuestions={(tg) => void doImportTagQuestions(tg)}
  {paperOcrBusy}
  {paperOcrStatusText}
  onSegmentPaperText={(txt, name) => void doSegmentPaperText(txt, name)}
  onPaperImageUpload={(file) => void handlePaperImageFile(file)}
  onOpenPdfCrop={currentProps.onOpenPdfCrop}
  onCancelPaperOcr={cancelPaperOcr}
/>
