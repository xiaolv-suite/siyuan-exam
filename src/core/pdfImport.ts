import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
/**
 * 纯函数 PDF 文本层坐标排序、双栏布局还原与扫描页探测引擎 (PDF Import Core)
 * 职责：
 * 1. 基于 pdf.js 文本项 (x, y, width, str) 智能还原单栏/双栏阅读顺序；
 * 2. 判定每页文字密度，自动分流「L1 免费直提文本页」与「L2 需要图像 OCR 的扫描页」；
 * 3. 提供 Umi-OCR HTTP 调用与友好的非崩溃扫描件兜底引导文案。
 */

export const PDF_MAX_RENDER_DIMENSION = 2400;

/**
 * PDF.js 初始化与解析前无损免疫外部插件对 Array.prototype 的可枚举属性污染
 * （如第三方插件挂载的 groupedParallelExecute，避免 pdfjs-dist 断言崩溃）。
 * 仅将 enumerable 且 configurable 的自有属性改为 enumerable: false，原方法功能 100% 保留。
 */
export function sanitizeArrayPrototypeForPdfJs(): string[] {
  const hidden: string[] = [];
  for (const key of Object.keys(Array.prototype)) {
    const desc = Object.getOwnPropertyDescriptor(Array.prototype, key);
    if (desc && desc.enumerable && desc.configurable) {
      Object.defineProperty(Array.prototype, key, { ...desc, enumerable: false });
      hidden.push(key);
    }
  }
  return hidden;
}

export interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export interface PdfViewportLike {
  width: number;
  height: number;
}

export interface PdfRenderTaskLike {
  promise: Promise<void>;
  cancel?: () => void;
}

export interface PdfPageLike {
  getViewport: (opts: { scale: number }) => PdfViewportLike;
  getTextContent: () => Promise<{ items: PdfTextItemLike[] }>;
  render?: (opts: { canvasContext: CanvasRenderingContext2D; viewport: PdfViewportLike }) => PdfRenderTaskLike;
  cleanup?: () => void;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNum: number) => Promise<PdfPageLike>;
  cleanup?: () => Promise<void> | void;
  destroy?: () => Promise<void> | void;
}

export interface PdfLoadingTaskLike {
  promise: Promise<PdfDocumentLike>;
  destroy?: () => Promise<void> | void;
  onPassword?: (updatePassword: (pw: string) => void, reason: number) => void;
}

export interface PdfJsModuleLike {
  getDocument: (src: {
    data: Uint8Array;
    useSystemFonts?: boolean;
    disableFontFace?: boolean;
    verbosity?: number;
  }) => PdfLoadingTaskLike;
}

export class PdfEncryptedError extends Error {
  constructor(message = "该 PDF 已加密受密码保护，请先解除密码后再导入，或使用截图粘贴功能。") {
    super(message);
    this.name = "PdfEncryptedError";
  }
}

export function isPdfEncryptedError(err: unknown): boolean {
  if (err instanceof PdfEncryptedError) return true;
  const e = err as { name?: unknown; message?: unknown } | null;
  const name = String(e?.name ?? "");
  const msg = String(e?.message ?? err ?? "").toLowerCase();
  return name === "PasswordException" || msg.includes("password") || msg.includes("encrypted");
}

/**
 * 预检 PDF 字节尾部交叉引用/trailer 字典是否含 /Encrypt 加密标记，提前拦截密码保护文件
 */
export function hasPdfTrailerEncryptMarker(bytes: Uint8Array): boolean {
  if (!bytes || bytes.byteLength < 16) return false;
  const tailStart = Math.max(0, bytes.byteLength - 4096);
  let tail = "";
  for (let i = tailStart; i < bytes.byteLength; i++) {
    tail += String.fromCharCode(bytes[i]);
  }
  return /\/Encrypt(?:\s+\d+\s+\d+\s+R|\s*<<)/.test(tail);
}

/**
 * 计算钳位后的渲染倍率，保证长边不超过 maxDimension（默认 2400px，防止移动端画布 OOM）
 */
export function computeClampedPdfScale(
  pageWidth: number,
  pageHeight: number,
  desiredScale = 2.0,
  maxDimension = PDF_MAX_RENDER_DIMENSION,
): number {
  const safeScale = Number.isFinite(desiredScale) && desiredScale > 0 ? desiredScale : 1.0;
  const maxDim = Math.max(Number(pageWidth) || 0, Number(pageHeight) || 0);
  if (maxDim <= 0 || !Number.isFinite(maxDimension) || maxDimension <= 0) return safeScale;
  if (maxDim * safeScale > maxDimension) {
    return maxDimension / maxDim;
  }
  return safeScale;
}

interface ActivePdfSession {
  task: PdfLoadingTaskLike | null;
  doc: PdfDocumentLike | null;
}

const activePdfSession: ActivePdfSession = { task: null, doc: null };

/**
 * 关闭并销毁当前活跃的单例 PDF 文档与加载任务，防止连续上传大 PDF 时 worker/内存持续上涨
 */
export async function destroyActivePdfSession(): Promise<void> {
  const prevDoc = activePdfSession.doc;
  const prevTask = activePdfSession.task;
  activePdfSession.doc = null;
  activePdfSession.task = null;
  if (prevDoc) {
    try {
      await prevDoc.cleanup?.();
    } catch {
      /* ignore */
    }
    try {
      await prevDoc.destroy?.();
    } catch {
      /* ignore */
    }
  }
  if (prevTask) {
    try {
      await prevTask.destroy?.();
    } catch {
      /* ignore */
    }
  }
}

export interface ManagedPdfHandle {
  doc: PdfDocumentLike;
  task: PdfLoadingTaskLike;
  close: () => Promise<void>;
}

/**
 * 打开单实例托管 PDFDocumentProxy：
 * 1) 打开前自动清理旧会话实例；
 * 2) 预检 trailer / onPassword 加密保护；
 * 3) 支持 AbortSignal 取消 loadingTask.destroy()；
 * 4) 结束时调用 close() 彻底释放 doc.cleanup + doc.destroy + loadingTask.destroy。
 */
export async function openManagedPdfDocument(
  pdfjs: PdfJsModuleLike,
  bytes: Uint8Array,
  options: { signal?: AbortSignal } = {},
): Promise<ManagedPdfHandle> {
  sanitizeArrayPrototypeForPdfJs();
  if (options.signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  await destroyActivePdfSession();
  if (options.signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  if (hasPdfTrailerEncryptMarker(bytes)) {
    throw new PdfEncryptedError();
  }

  // pdfjs.getDocument 会转移/消耗传入 TypedArray，克隆副本保护原始 bytes 供后续扫描页渲染
  const dataCopy = new Uint8Array(bytes.byteLength);
  dataCopy.set(bytes);

  const task = pdfjs.getDocument({
    data: dataCopy,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  activePdfSession.task = task;

  let rejectPassword: ((err: Error) => void) | null = null;
  const passwordPromise = new Promise<never>((_resolve, reject) => {
    rejectPassword = reject;
  });
  task.onPassword = () => {
    try {
      void task.destroy?.();
    } catch {
      /* ignore */
    }
    rejectPassword?.(new PdfEncryptedError());
  };

  const onAbort = () => {
    try {
      void task.destroy?.();
    } catch {
      /* ignore */
    }
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  let doc: PdfDocumentLike;
  try {
    doc = await Promise.race([task.promise, passwordPromise]);
  } catch (err) {
    options.signal?.removeEventListener("abort", onAbort);
    try {
      await task.destroy?.();
    } catch {
      /* ignore */
    }
    if (activePdfSession.task === task) {
      activePdfSession.task = null;
    }
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (isPdfEncryptedError(err)) {
      throw err instanceof PdfEncryptedError ? err : new PdfEncryptedError();
    }
    throw err;
  }

  activePdfSession.doc = doc;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    options.signal?.removeEventListener("abort", onAbort);
    if (activePdfSession.doc === doc) activePdfSession.doc = null;
    if (activePdfSession.task === task) activePdfSession.task = null;
    try {
      await doc.cleanup?.();
    } catch {
      /* ignore */
    }
    try {
      await doc.destroy?.();
    } catch {
      /* ignore */
    }
    try {
      await task.destroy?.();
    } catch {
      /* ignore */
    }
  };

  return { doc, task, close };
}

export interface ExtractedPdfPage {
  page: number;
  text: string;
  nonWsChars: number;
  needsOcr: boolean;
}

export interface ExtractedPdfResult {
  totalPages: number;
  totalDocumentPages?: number;
  pages: ExtractedPdfPage[];
  combinedText: string;
  textPagesCount: number;
  scannedPages: number[];
}

interface PositionedItem {
  str: string;
  x: number;
  y: number;
  w: number;
}

function joinLineItems(items: PositionedItem[]): string {
  if (items.length === 0) return "";
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let out = "";
  let prevRight = sorted[0].x;
  for (let i = 0; i < sorted.length; i++) {
    const it = sorted[i];
    const s = it.str;
    if (!s) continue;
    if (i > 0 && out.length > 0) {
      const gap = it.x - prevRight;
      const lastChar = out[out.length - 1];
      const firstChar = s[0];
      const bothAscii = /[\x21-\x7e]/.test(lastChar) && /[\x21-\x7e]/.test(firstChar);
      if (gap > (bothAscii ? 1.5 : 5)) {
        out += " ";
      }
    }
    out += s;
    prevRight = it.x + Math.max(it.w, s.length * 4);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

function groupPositionedItemsToLineEntries(items: PositionedItem[], yTolerance = 4): Array<{ y: number; text: string }> {
  if (items.length === 0) return [];
  // PDF 坐标原点在左下角，y 越大越靠上
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= yTolerance) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }
  return rows
    .map((row) => ({ y: row[0].y, text: joinLineItems(row) }))
    .filter((entry) => Boolean(entry.text));
}

function groupPositionedItemsToLines(items: PositionedItem[], yTolerance = 4): string[] {
  return groupPositionedItemsToLineEntries(items, yTolerance).map((e) => e.text);
}

/**
 * 将单页 PDF 文本项组装为按阅读顺序排列的行文本（自动探测并还原左右双栏排版）
 */
export function assemblePdfPageLines(items: readonly PdfTextItemLike[], pageWidth = 600): string[] {
  const positioned: PositionedItem[] = [];
  for (const raw of items) {
    const str = String(raw?.str ?? "");
    if (!str.trim()) continue;
    const tf = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
    positioned.push({
      str,
      x: Number(tf[4] ?? 0),
      y: Number(tf[5] ?? 0),
      w: Number(raw.width ?? 0),
    });
  }
  if (positioned.length === 0) return [];

  // 双栏探测：若左右两栏在中线附近存在明显空白沟壑且每栏均有充足文本项，则先左栏后右栏
  const midX = pageWidth / 2;
  const gutterHalf = Math.max(8, pageWidth * 0.02);
  const leftItems: PositionedItem[] = [];
  const rightItems: PositionedItem[] = [];
  const crossingList: PositionedItem[] = [];

  for (const it of positioned) {
    const rightEdge = it.x + it.w;
    if (rightEdge <= midX - gutterHalf) {
      leftItems.push(it);
    } else if (it.x >= midX + gutterHalf) {
      rightItems.push(it);
    } else {
      crossingList.push(it);
    }
  }

  const isTwoColumn =
    leftItems.length >= 6 &&
    rightItems.length >= 6 &&
    crossingList.length / positioned.length < 0.12;

  if (isTwoColumn) {
    if (crossingList.length === 0) {
      return [...groupPositionedItemsToLines(leftItems), ...groupPositionedItemsToLines(rightItems)];
    }
    // 保留跨中线大标题/大题号项，按纵坐标分段穿插排序（先栏段内左栏→右栏，再跨栏行）
    const crossingRows = groupPositionedItemsToLineEntries(crossingList);
    const out: string[] = [];
    let remLeft = [...leftItems];
    let remRight = [...rightItems];

    for (const cRow of crossingRows) {
      const aboveLeft = remLeft.filter((it) => it.y > cRow.y + 4);
      const aboveRight = remRight.filter((it) => it.y > cRow.y + 4);
      remLeft = remLeft.filter((it) => it.y <= cRow.y + 4);
      remRight = remRight.filter((it) => it.y <= cRow.y + 4);
      if (aboveLeft.length) out.push(...groupPositionedItemsToLines(aboveLeft));
      if (aboveRight.length) out.push(...groupPositionedItemsToLines(aboveRight));
      out.push(cRow.text);
    }
    if (remLeft.length) out.push(...groupPositionedItemsToLines(remLeft));
    if (remRight.length) out.push(...groupPositionedItemsToLines(remRight));
    return out;
  }

  return groupPositionedItemsToLines(positioned);
}

/**
 * 使用 pdfjs-dist 提取 PDF 各页文本层（L1 零外部依赖直提），自动识别纯扫描页
 */
export async function extractPdfPagesFromBytes(
  pdfjs: PdfJsModuleLike,
  bytes: Uint8Array,
  options: {
    startPage?: number;
    maxPages?: number;
    minTextCharsPerPage?: number;
    onProgress?: (info: { page: number; total: number }) => void;
    signal?: AbortSignal;
    docOverride?: PdfDocumentLike;
  } = {},
): Promise<ExtractedPdfResult> {
  const minChars = options.minTextCharsPerPage ?? 24;
  const managed = options.docOverride
    ? null
    : await openManagedPdfDocument(pdfjs, bytes, { signal: options.signal });
  const doc = options.docOverride ?? managed!.doc;

  try {
    const startPage = Math.max(1, options.startPage ?? 1);
    const totalDocumentPages = doc.numPages;
    const endPage = options.maxPages
      ? Math.min(totalDocumentPages, startPage + options.maxPages - 1)
      : totalDocumentPages;
    const totalPages = Math.max(0, endPage - startPage + 1);
    const pages: ExtractedPdfPage[] = [];
    const scannedPages: number[] = [];
    let textPagesCount = 0;

    for (let p = startPage; p <= endPage; p++) {
      if (options.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      options.onProgress?.({ page: p - startPage + 1, total: totalPages });
      const page = await doc.getPage(p);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        const lines = assemblePdfPageLines(tc.items ?? [], viewport.width || 600);
        const text = lines.join("\n").trim();
        const nonWsChars = text.replace(/\s+/g, "").length;
        const needsOcr = nonWsChars < minChars;
        if (needsOcr) scannedPages.push(p);
        else textPagesCount++;
        pages.push({ page: p, text, nonWsChars, needsOcr });
      } finally {
        try {
          page.cleanup?.();
        } catch {
          /* ignore */
        }
      }
    }

    const combinedText = pages
      .filter((p) => p.text)
      .map((p) => p.text)
      .join("\n\n");

    return {
      totalPages,
      totalDocumentPages,
      pages,
      combinedText,
      textPagesCount,
      scannedPages,
    };
  } finally {
    if (managed) {
      await managed.close();
    }
  }
}

export function isOcrUnavailableError(err: unknown): boolean {
  const msg = String(sanitizeLvUserError(err) ?? "").toLowerCase();
  return (
    msg.includes("ocr provider is unavailable") ||
    msg.includes("tesseract") ||
    (msg.includes("ocr") && (msg.includes("unavailable") || msg.includes("fatal")))
  );
}

export const DEFAULT_UMI_OCR_TIMEOUT_MS = 60_000;

/**
 * 调用本机 Umi-OCR HTTP 服务识别单张图片 Base64（默认端口 http://127.0.0.1:1224/api/ocr）
 */
export async function callUmiOcr(
  endpoint: string,
  imageBase64: string,
  signal?: AbortSignal,
  timeoutMs: number = DEFAULT_UMI_OCR_TIMEOUT_MS,
): Promise<string> {
  const cleanUrl = endpoint.trim();
  if (!cleanUrl) return "";
  const pureB64 = imageBase64.replace(/^data:image\/[^;]+;base64,/, "");
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const onExternalAbort = () => controller?.abort();
  if (controller && signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }
  try {
    const res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        base64: pureB64,
        options: { "tbpu.parser": "multi_para" },
      }),
      signal: controller?.signal ?? signal,
    });
    if (!res.ok) {
      throw new Error(`Umi-OCR HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      code?: number;
      data?: Array<{ text?: string }> | string;
    };
    if (json.code === 100 && Array.isArray(json.data)) {
      return json.data.map((item) => String(item?.text ?? "")).filter(Boolean).join("\n");
    }
    if (json.code === 101) {
      return "";
    }
    if (typeof json.data === "string" && json.code !== 100) {
      throw new Error(json.data);
    }
    return "";
  } catch (err) {
    if (timedOut) throw new Error(`Umi-OCR 请求超时（${timeoutMs}ms）`, { cause: err });
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener?.("abort", onExternalAbort);
  }
}

export function buildPdfScanGuidanceMessage(
  scannedCount: number,
  totalCount: number,
  extractedPagesCount = 0,
): string {
  const prefix = extractedPagesCount > 0
    ? `已从文字层提取 ${extractedPagesCount}/${totalCount} 页，另有 ${scannedCount} 页为图片/扫描件`
    : `该 PDF 共 ${totalCount} 页，均为图片型扫描件（未检测到内嵌文字层）`;
  return `${prefix}，且当前未启用可用 OCR 引擎。可在「思源设置 → OCR」开启内置识图，在插件设置填写本机 Umi-OCR（http://127.0.0.1:1224/api/ocr）地址，或截图粘贴到 AI 出题工作台使用视觉模型识图。`;
}
