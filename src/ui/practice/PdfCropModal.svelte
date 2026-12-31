<script lang="ts">
  import { isImeComposing } from "@/libs/core/lv-ime";
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import { onDestroy } from "svelte";
  import Icon from "../shared/Icon.svelte";
  import { loadChunk } from "@/libs/chunk-loader";
  import {
    openManagedPdfDocument,
    type ManagedPdfHandle,
    type PdfJsModuleLike,
    type PdfRenderTaskLike,
  } from "@/core/pdfImport";
  import { renderPdfPageOnCanvas, releaseCanvasMemory } from "./services/pdfOcrService";
  import {
    normalizeCropRect,
    clampNumber,
    createKeyboardCropRect,
    adjustCropRectByKeyboard,
    mapNormalizedRectToCanvasPixels,
    type CropRect,
  } from "@/core/pdfCrop";
  import {
    ZOOM_MIN_SCALE,
    ZOOM_MAX_SCALE,
    clampZoomScale,
    computePinchDistance,
    computePinchScale,
    computeDoubleTapZoomScale,
  } from "@/core/pinchZoom";
  import { lvSurfaceStack } from "@/libs/lv-notice-kit";
  import { createFocusTrap, type FocusTrapInstance } from "@/libs/lv-focus-trap";

  interface CropQueueItem {
    id: string;
    pageNum: number;
    blob: Blob;
    previewUrl: string;
    attachImage: boolean;
    sizeLabel: string;
  }

  interface Props {
    open: boolean;
    file: File | Blob | null;
    fileName?: string;
    onclose: () => void;
    onInsertImageToManual?: (blob: Blob, dataUrl: string, pageNum: number) => void | Promise<void>;
    onOcrCropToManual?: (blob: Blob, pageNum: number, attachCropImage?: boolean) => void | Promise<void>;
    onOcrCropToImport?: (blob: Blob, pageNum: number, attachCropImage?: boolean) => void | Promise<void>;
    onBatchOcrToImport?: (items: Array<{ blob: Blob; pageNum: number; attachImage: boolean }>) => void | Promise<void>;
    showMessage?: (msg: string, timeout?: number, type?: "info" | "error") => void;
    t?: (key: string, fallback?: string) => string;
  }

  let {
    open,
    file,
    fileName = "paper.pdf",
    onclose,
    onInsertImageToManual,
    onOcrCropToManual,
    onOcrCropToImport,
    onBatchOcrToImport,
    showMessage,
    t,
  }: Props = $props();
  const tr = (key: string, fallback = ""): string => t?.(key, fallback) ?? fallback;

  let dialogEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let overlayEl = $state<HTMLDivElement | null>(null);

  let loadingDoc = $state(false);
  let renderingPage = $state(false);
  let actionBusy = $state(false);
  let errorMsg = $state("");
  let currentPage = $state(1);
  let totalPages = $state(0);

  let zoomScale = $state(1);
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let isPinching = false;
  let lastTapTs = 0;

  let activePointerId: number | null = null;
  let dragStartPt: { x: number; y: number } | null = null;
  let selectionDisplayRect = $state<CropRect | null>(null);
  let selectionNormalized = $state<CropRect | null>(null);
  let croppedPreviewUrl = $state("");
  let croppedBlob = $state<Blob | null>(null);
  let croppedPixelSize = $state<{ width: number; height: number } | null>(null);
  let attachCropImage = $state(true);
  let cropQueue = $state<CropQueueItem[]>([]);

  function addCurrentCropToQueue() {
    if (!croppedBlob || !croppedPreviewUrl) return;
    if (cropQueue.length >= 10) {
      showMessage?.(tr("e2.pdfCrop.queueLimit", "待识别框选篮最多连续添加 10 个区域，请先批量送审校"), 3000, "info");
      return;
    }
    cropQueue = [
      ...cropQueue,
      {
        id: `crop-${Date.now().toString(36)}-${cropQueue.length + 1}`,
        pageNum: currentPage,
        blob: croppedBlob,
        previewUrl: croppedPreviewUrl,
        attachImage: attachCropImage,
        sizeLabel: croppedPixelSize ? `${croppedPixelSize.width}×${croppedPixelSize.height}` : "",
      },
    ];
    clearSelection();
    showMessage?.(tr("e2.pdfCrop.addedPrefix", "已加入第 ") + cropQueue.length + tr("e2.pdfCrop.addedSuffix", " 个待识别区域（可继续翻页框选）"), 2200, "info");
  }

  function removeCropQueueItem(id: string) {
    cropQueue = cropQueue.filter((it) => it.id !== id);
  }

  async function submitBatchCropQueue() {
    if (!cropQueue.length || actionBusy || !onBatchOcrToImport) return;
    actionBusy = true;
    try {
      const payload = cropQueue.map((it) => ({ blob: it.blob, pageNum: it.pageNum, attachImage: it.attachImage }));
      await onBatchOcrToImport(payload);
      cropQueue = [];
    } catch (e) {
      showMessage?.(tr("e2.pdfCrop.batchOcrFailedPrefix", "批量识别失败：") + sanitizeLvUserError(e), 3600, "error");
    } finally {
      actionBusy = false;
    }
  }

  let managedPdf: ManagedPdfHandle | null = null;
  let activeRenderTask: PdfRenderTaskLike | null = null;
  let loadAbortCtrl: AbortController | null = null;
  let focusTrap: FocusTrapInstance | null = null;
  let surfaceCleanup: (() => void) | null = null;

  function clearSelection() {
    dragStartPt = null;
    activePointerId = null;
    selectionDisplayRect = null;
    selectionNormalized = null;
    croppedPreviewUrl = "";
    croppedBlob = null;
    croppedPixelSize = null;
  }

  async function cleanupPdfResources() {
    loadAbortCtrl?.abort();
    loadAbortCtrl = null;
    try {
      activeRenderTask?.cancel?.();
    } catch {
      /* ignore */
    }
    activeRenderTask = null;
    clearSelection();
    releaseCanvasMemory(canvasEl);
    if (managedPdf) {
      const m = managedPdf;
      managedPdf = null;
      await m.close().catch(() => undefined);
    }
    totalPages = 0;
    currentPage = 1;
  }

  async function renderCurrentPage(pageNum: number) {
    if (!managedPdf || !canvasEl) return;
    const ctrl = loadAbortCtrl ?? new AbortController();
    renderingPage = true;
    errorMsg = "";
    clearSelection();
    try {
      activeRenderTask?.cancel?.();
    } catch {
      /* ignore */
    }
    try {
      await renderPdfPageOnCanvas(managedPdf.doc, pageNum, canvasEl, {
        scale: 2.0,
        signal: ctrl.signal,
        onRenderTask: (task) => {
          activeRenderTask = task;
        },
      });
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) {
        errorMsg = `渲染第 ${pageNum} 页失败：${sanitizeLvUserError(e)}`;
      }
    } finally {
      renderingPage = false;
    }
  }

  async function loadPdfFile(targetFile: File | Blob) {
    await cleanupPdfResources();
    const ctrl = new AbortController();
    loadAbortCtrl = ctrl;
    loadingDoc = true;
    errorMsg = "";
    zoomScale = 1;
    try {
      const pdfjs = await loadChunk<PdfJsModuleLike>("pdfjs");
      const bytes = new Uint8Array(await targetFile.arrayBuffer());
      if (ctrl.signal.aborted) return;
      const handle = await openManagedPdfDocument(pdfjs, bytes, { signal: ctrl.signal });
      if (ctrl.signal.aborted) {
        await handle.close();
        return;
      }
      managedPdf = handle;
      totalPages = handle.doc.numPages;
      currentPage = 1;
      loadingDoc = false;
      await renderCurrentPage(1);
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) {
        errorMsg = sanitizeLvUserError(e);
      }
    } finally {
      loadingDoc = false;
    }
  }

  function goPage(nextPage: number) {
    if (loadingDoc || renderingPage || !managedPdf) return;
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === currentPage) return;
    currentPage = clamped;
    void renderCurrentPage(clamped);
  }

  function getRelativePoint(clientX: number, clientY: number): { x: number; y: number; w: number; h: number } | null {
    if (!overlayEl) return null;
    const rect = overlayEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
  }

  function handlePointerDown(e: PointerEvent) {
    if (isPinching || loadingDoc || renderingPage || !canvasEl || !overlayEl) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const pt = getRelativePoint(e.clientX, e.clientY);
    if (!pt) return;
    try {
      overlayEl.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
    activePointerId = e.pointerId;
    dragStartPt = { x: pt.x, y: pt.y };
    selectionDisplayRect = { x: pt.x, y: pt.y, width: 0, height: 0 };
    selectionNormalized = null;
    croppedPreviewUrl = "";
    croppedBlob = null;
    try {
      overlayEl.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (isPinching || activePointerId !== e.pointerId || !dragStartPt) return;
    e.preventDefault();
    const pt = getRelativePoint(e.clientX, e.clientY);
    if (!pt) return;
    const res = normalizeCropRect(dragStartPt.x, dragStartPt.y, pt.x, pt.y, pt.w, pt.h, 12);
    selectionDisplayRect = res.rect;
    selectionNormalized = res.valid ? res.normalized : null;
  }

  async function finalizeCropFromNormalized(normalized: CropRect) {
    if (!canvasEl || canvasEl.width <= 0 || canvasEl.height <= 0) return;
    const px = mapNormalizedRectToCanvasPixels(normalized, canvasEl.width, canvasEl.height);
    const outCanvas = document.createElement("canvas");
    outCanvas.width = px.width;
    outCanvas.height = px.height;
    const ctx = outCanvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(canvasEl, px.x, px.y, px.width, px.height, 0, 0, px.width, px.height);
    const dataUrl = outCanvas.toDataURL("image/png");
    const blob = await new Promise<Blob | null>((resolve) => outCanvas.toBlob((b) => resolve(b), "image/png"));
    releaseCanvasMemory(outCanvas);
    if (blob) {
      croppedBlob = blob;
      croppedPreviewUrl = dataUrl;
      croppedPixelSize = { width: px.width, height: px.height };
    }
  }

  function handlePointerUp(e: PointerEvent) {
    if (activePointerId !== e.pointerId) return;
    e.preventDefault();
    try {
      overlayEl?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const pt = getRelativePoint(e.clientX, e.clientY);
    if (dragStartPt && pt) {
      const res = normalizeCropRect(dragStartPt.x, dragStartPt.y, pt.x, pt.y, pt.w, pt.h, 12);
      if (res.valid) {
        selectionDisplayRect = res.rect;
        selectionNormalized = res.normalized;
        void finalizeCropFromNormalized(res.normalized);
      } else {
        clearSelection();
      }
    }
    dragStartPt = null;
    activePointerId = null;
  }

  function handleTouchStart(e: TouchEvent) {
    e.stopPropagation();
    if (e.touches.length === 2) {
      isPinching = true;
      dragStartPt = null;
      activePointerId = null;
      pinchStartDist = computePinchDistance(e.touches[0]!, e.touches[1]!);
      pinchStartScale = zoomScale;
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTs < 280) {
        lastTapTs = 0;
        zoomScale = computeDoubleTapZoomScale(zoomScale, 1, 1.75);
      } else {
        lastTapTs = now;
      }
    }
  }

  function handleTouchMove(e: TouchEvent) {
    e.stopPropagation();
    if (isPinching && e.touches.length === 2) {
      e.preventDefault();
      const dist = computePinchDistance(e.touches[0]!, e.touches[1]!);
      zoomScale = computePinchScale(pinchStartDist, dist, pinchStartScale, ZOOM_MIN_SCALE, ZOOM_MAX_SCALE);
    }
  }

  function handleTouchEnd(e: TouchEvent) {
    e.stopPropagation();
    if (e.touches.length < 2) {
      isPinching = false;
    }
  }

  async function runCropAction(kind: "image" | "manual-ocr" | "import-ocr") {
    if (!croppedBlob || actionBusy) return;
    actionBusy = true;
    try {
      if (kind === "image" && onInsertImageToManual) {
        await onInsertImageToManual(croppedBlob, croppedPreviewUrl, currentPage);
      } else if (kind === "manual-ocr" && onOcrCropToManual) {
        await onOcrCropToManual(croppedBlob, currentPage, attachCropImage);
      } else if (kind === "import-ocr" && onOcrCropToImport) {
        await onOcrCropToImport(croppedBlob, currentPage, attachCropImage);
      }
    } catch (e) {
      showMessage?.(tr("e2.pdfCrop.cropFailedPrefix", "框选处理失败：") + sanitizeLvUserError(e), 3600, "error");
    } finally {
      actionBusy = false;
    }
  }

  function applyKeyboardRect(next: CropRect, boundsWidth: number, boundsHeight: number) {
    selectionDisplayRect = next;
    selectionNormalized = {
      x: clampNumber(next.x / boundsWidth, 0, 1),
      y: clampNumber(next.y / boundsHeight, 0, 1),
      width: clampNumber(next.width / boundsWidth, 0, 1),
      height: clampNumber(next.height / boundsHeight, 0, 1),
    };
    croppedPreviewUrl = "";
    croppedBlob = null;
    croppedPixelSize = null;
  }

  function commitKeyboardSelection() {
    if (!overlayEl || !canvasEl || loadingDoc || renderingPage) return;
    const bounds = overlayEl.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const base = selectionDisplayRect ?? createKeyboardCropRect(bounds.width, bounds.height);
    const res = normalizeCropRect(base.x, base.y, base.x + base.width, base.y + base.height, bounds.width, bounds.height, 12);
    if (!res.valid) return;
    selectionDisplayRect = res.rect;
    selectionNormalized = res.normalized;
    void finalizeCropFromNormalized(res.normalized);
  }

  function handleCanvasKeydown(e: KeyboardEvent) {
    if (!open || isImeComposing(e)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (selectionDisplayRect) {
        clearSelection();
      } else {
        onclose();
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      commitKeyboardSelection();
      return;
    }
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      e.stopPropagation();
      goPage(currentPage + (e.key === "PageDown" ? 1 : -1));
      return;
    }
    if (!overlayEl || loadingDoc || renderingPage) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    const bounds = overlayEl.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const base = selectionDisplayRect ?? createKeyboardCropRect(bounds.width, bounds.height);
    const next = adjustCropRectByKeyboard(base, e.key, e.shiftKey, bounds.width, bounds.height, e.altKey ? 24 : 8, 12);
    if (next) applyKeyboardRect(next, bounds.width, bounds.height);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (!open) return;
    if (isImeComposing(e)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (selectionDisplayRect) {
        clearSelection();
      } else {
        onclose();
      }
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      goPage(currentPage - 1);
    } else if (e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      goPage(currentPage + 1);
    }
  }

  let lastLoadedFile: File | Blob | null = null;
  $effect(() => {
    if (open && file && file !== lastLoadedFile) {
      lastLoadedFile = file;
      void loadPdfFile(file);
    }
    if (!open) {
      lastLoadedFile = null;
      void cleanupPdfResources();
      surfaceCleanup?.();
      surfaceCleanup = null;
      focusTrap?.release();
      focusTrap = null;
    } else {
      surfaceCleanup?.();
      surfaceCleanup = lvSurfaceStack.push({
        id: "lv-exam-pdf-crop-modal",
        type: "dialog",
        dismiss: () => {
          onclose();
          return true;
        },
      });
    }
  });

  $effect(() => {
    if (open && dialogEl) {
      focusTrap?.release();
      focusTrap = createFocusTrap(dialogEl, { restoreFocus: true, fallbackToContainer: true });
      focusTrap.activate();
    }
  });

  let maskPointerDownTarget: EventTarget | null = null;

  onDestroy(() => {
    surfaceCleanup?.();
    focusTrap?.release();
    void cleanupPdfResources();
  });
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div
    bind:this={dialogEl}
    class="lv-crop-mask"
    role="dialog"
    aria-modal="true"
    aria-labelledby="lv-pdf-crop-title"
    tabindex="-1"
    onpointerdown={(e) => { maskPointerDownTarget = e.target; }}
    onpointerup={() => { setTimeout(() => { maskPointerDownTarget = null; }, 0); }}
    onpointercancel={() => { maskPointerDownTarget = null; }}
    onclick={(e) => {
      const target = maskPointerDownTarget;
      maskPointerDownTarget = null;
      if (e.target === e.currentTarget && (target === null || target === e.currentTarget)) onclose();
    }}
    onkeydown={handleKeydown}
  >
    <div class="lv-crop-card">
      <header class="lv-crop-head">
        <div class="lv-row" style="margin:0;gap:8px;align-items:center;min-width:0">
          <Icon name="camera" size={16} />
          <b id="lv-pdf-crop-title" style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            {tr("e2.pdfCrop.titlePrefix", "PDF 框选截题 · ")}{fileName}
          </b>
          {#if totalPages > 0}
            <span class="lv-chip sm num">{tr("e2.pdfCrop.pagePrefix", "第 ")}{currentPage} / {totalPages}{tr("e2.pdfCrop.pageSuffix", " 页")}</span>
          {/if}
        </div>
        <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
          <button type="button" class="lv-btn sm" disabled={loadingDoc || renderingPage || currentPage <= 1} onclick={() => goPage(currentPage - 1)}>{tr("e2.pdfCrop.previousPage", "上一页")}</button>
          <button type="button" class="lv-btn sm" disabled={loadingDoc || renderingPage || currentPage >= totalPages} onclick={() => goPage(currentPage + 1)}>{tr("e2.pdfCrop.nextPage", "下一页")}</button>
          <span class="lv-chip sm num">{Math.round(zoomScale * 100)}%</span>
          <button type="button" class="lv-btn sm" onclick={() => (zoomScale = clampZoomScale(zoomScale - 0.25))}>－</button>
          <button type="button" class="lv-btn sm" onclick={() => (zoomScale = 1)}>100%</button>
          <button type="button" class="lv-btn sm" onclick={() => (zoomScale = clampZoomScale(zoomScale + 0.25))}>＋</button>
          <button type="button" class="lv-btn sm lv-btn--ghost" onclick={() => overlayEl?.focus()} title={tr("e2.pdfCrop.keyboardFocusTitle", "聚焦 PDF 框选画布，使用键盘框选")}>{tr("e2.pdfCrop.keyboardCrop", "⌨ 键盘框选")}</button>
          <button type="button" class="lv-btn sm lv-btn--ghost" onclick={onclose} aria-label="关闭"><Icon name="close" size={14} /></button>
        </div>
      </header>

      <div class="lv-crop-tip">
        <span>{tr("e2.pdfCrop.tip", "💡 拖拽矩形框选整道题目区域，松手后即可裁剪为题干插图或送入 OCR 识图；移动端支持双指捏合缩放与双击复原。")}</span>
        {#if selectionDisplayRect && croppedPixelSize}
          <span class="lv-chip lv-chip--grn sm num">{tr("e2.pdfCrop.selectedPrefix", "已框选 ")}{croppedPixelSize.width} × {croppedPixelSize.height} px</span>
        {/if}
        <span id="lv-crop-keyboard-hint" class="lv-crop-kb-hint">{tr("e2.pdfCrop.keyboardHint", "键盘：聚焦画布后方向键移动选区，Shift+方向键调整大小，Alt 加速，Enter 确认裁剪，Esc 取消选区/关闭，PageUp/PageDown 翻页。")}</span>
        <span class="lv-crop-sr-only" role="status" aria-live="polite">
          {selectionDisplayRect
            ? `已选区域 ${Math.round(selectionDisplayRect.width)} × ${Math.round(selectionDisplayRect.height)} 像素`
            : "画布已就绪，按方向键开始框选"}
        </span>
      </div>

      {#if errorMsg}
        <div class="lv-error" role="alert" style="margin:8px 14px">{errorMsg}</div>
      {/if}

      <div class="lv-crop-body">
        <div
          class="lv-crop-canvas-scroll"
          role="region"
          aria-label="PDF 页面缩放与预览区"
          ontouchstart={handleTouchStart}
          ontouchmove={handleTouchMove}
          ontouchend={handleTouchEnd}
          ontouchcancel={handleTouchEnd}
        >
          {#if loadingDoc || renderingPage}
            <div class="lv-crop-loading">
              <span>{loadingDoc ? "正在安全载入 PDF 文档…" : `正在渲染第 ${currentPage} 页…`}</span>
            </div>
          {/if}
          <div class="lv-crop-canvas-wrap" style="transform:scale({zoomScale});transform-origin:top center">
            <canvas bind:this={canvasEl} class="lv-crop-canvas"></canvas>
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <div
              bind:this={overlayEl}
              class="lv-crop-overlay"
              role="application"
              tabindex="0"
              aria-label="PDF 页面矩形框选画布：方向键移动选区，Shift+方向键调整大小，Enter 确认裁剪，Esc 取消"
              aria-describedby="lv-crop-keyboard-hint"
              onkeydown={handleCanvasKeydown}
              onpointerdown={handlePointerDown}
              onpointermove={handlePointerMove}
              onpointerup={handlePointerUp}
              onpointercancel={handlePointerUp}
            >
              {#if selectionDisplayRect && selectionDisplayRect.width > 0 && selectionDisplayRect.height > 0}
                <div
                  class="lv-crop-box"
                  style="left:{selectionDisplayRect.x}px;top:{selectionDisplayRect.y}px;width:{selectionDisplayRect.width}px;height:{selectionDisplayRect.height}px"
                >
                  {#if selectionNormalized}
                    <span class="lv-crop-badge num">
                      {Math.round(selectionNormalized.width * 100)}% × {Math.round(selectionNormalized.height * 100)}%
                    </span>
                  {/if}
                </div>
              {/if}
            </div>
          </div>
        </div>

        {#if croppedPreviewUrl || cropQueue.length > 0}
          <aside class="lv-crop-sidebar">
            {#if croppedPreviewUrl}
              <b style="font-size:13px">{tr("e2.pdfCrop.previewTitle", "当前裁剪区域预览")}</b>
              <img src={croppedPreviewUrl} alt="已框选 PDF 区域预览" class="lv-crop-preview-img" />
              <label class="lv-row" style="margin:2px 0;gap:6px;font-size:12px;align-items:center;cursor:pointer">
                <input type="checkbox" bind:checked={attachCropImage} />
                <span>{tr("e2.pdfCrop.attachCrop", "OCR 识别时同时附带框选配图")}</span>
              </label>
              <div style="display:grid;gap:6px;margin-top:4px">
                {#if onBatchOcrToImport}
                  <button type="button" class="lv-btn lv-btn--primary sm" disabled={actionBusy || cropQueue.length >= 10} onclick={addCurrentCropToQueue}>
                    {tr("e2.pdfCrop.addToQueuePrefix", "➕ 加入待识别框选篮 (")}{cropQueue.length}/10)
                  </button>
                {/if}
                {#if onInsertImageToManual}
                  <button type="button" class="lv-btn sm" disabled={actionBusy} onclick={() => void runCropAction("image")}>
                    {tr("e2.pdfCrop.insertAsStemImage", "📸 插入为题干配图")}
                  </button>
                {/if}
                {#if onOcrCropToManual}
                  <button type="button" class="lv-btn sm" disabled={actionBusy} onclick={() => void runCropAction("manual-ocr")}>
                    {tr("e2.pdfCrop.cropOcrManual", "🔍 裁剪区识图录题")}
                  </button>
                {/if}
                {#if onOcrCropToImport}
                  <button type="button" class="lv-btn sm" disabled={actionBusy} onclick={() => void runCropAction("import-ocr")}>
                    {tr("e2.pdfCrop.cropOcrImport", "📄 单区识别送审校")}
                  </button>
                {/if}
                <button type="button" class="lv-btn sm lv-btn--ghost" disabled={actionBusy} onclick={clearSelection}>
                  {tr("e2.pdfCrop.reselectArea", "重选区域 (Esc)")}
                </button>
              </div>
            {/if}

            {#if cropQueue.length > 0}
              <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--lv-border-subtle);display:flex;flex-direction:column;gap:6px">
                <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0">
                  <b style="font-size:12.5px">{tr("e2.pdfCrop.queueTitlePrefix", "🧺 待识别框选篮 (")}{cropQueue.length})</b>
                  <button type="button" class="lv-btn sm lv-btn--ghost" style="font-size:12px;padding:1px 6px" disabled={actionBusy} onclick={() => { cropQueue = []; }}>{tr("e2.pdfCrop.clear", "清空")}</button>
                </div>
                <div style="display:grid;gap:6px;max-height:180px;overflow-y:auto">
                  {#each cropQueue as item, idx (item.id)}
                    <div class="lv-row" style="margin:0;padding:4px 6px;border:1px solid var(--lv-border-subtle);border-radius:4px;background:var(--lv-surface-2);align-items:center;gap:6px">
                      <span class="lv-chip sm lv-chip--acc num" style="font-weight:700">{idx + 1}</span>
                      <img src={item.previewUrl} alt={`框选 ${idx + 1}`} style="width:40px;height:28px;object-fit:cover;border-radius:2px;flex-shrink:0" />
                      <span class="lv-muted num" style="font-size:12px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">P.{item.pageNum} {item.sizeLabel}</span>
                      <button type="button" class="lv-btn sm lv-btn--ghost" style="padding:1px 4px" disabled={actionBusy} onclick={() => removeCropQueueItem(item.id)} aria-label="移出框选篮"><Icon name="close" size={11} /></button>
                    </div>
                  {/each}
                </div>
                {#if onBatchOcrToImport}
                  <button type="button" class="lv-btn lv-btn--primary sm lv-touch-minh-40"  disabled={actionBusy} onclick={() => void submitBatchCropQueue()}>
                    {actionBusy ? "批量识别中…" : `🚀 批量 OCR 送审校 (${cropQueue.length} 题)`}
                  </button>
                {/if}
              </div>
            {/if}
          </aside>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .lv-crop-mask {
    position: fixed;
    inset: 0;
    /* Q-01：统一模态层令牌（1300），低于确认框 1350 */
    z-index: var(--lv-z-modal, 1300);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--lv-modal-mask-bg, color-mix(in srgb, var(--lv-text, #0f172a) 45%, transparent));
    padding: 12px;
  }
  .lv-crop-card {
    width: min(96vw, 1180px);
    height: min(92dvh, 880px);
    display: flex;
    flex-direction: column;
    background: var(--lv-surface);
    color: var(--lv-text);
    border: 1px solid var(--lv-border);
    border-radius: var(--lv-r-2);
    box-shadow: var(--lv-sh-pop);
    overflow: hidden;
  }
  .lv-crop-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    background: var(--lv-surface-2);
    border-bottom: 1px solid var(--lv-border);
  }
  .lv-crop-tip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 6px 16px;
    font-size: 12px;
    color: var(--lv-text-2);
    background: var(--lv-surface);
    border-bottom: 1px solid var(--lv-border-subtle);
  }
  .lv-crop-kb-hint {
    flex: 1 1 100%;
    min-width: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--lv-text-3);
  }
  .lv-crop-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  .lv-crop-body {
    flex: 1;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }
  .lv-crop-canvas-scroll {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    padding: 16px;
    background: var(--lv-surface-2);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    touch-action: pan-x pan-y;
  }
  .lv-crop-loading {
    position: absolute;
    top: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    padding: 6px 14px;
    border-radius: var(--lv-radius-pill, 999px);
    background: var(--lv-surface);
    border: 1px solid var(--lv-border);
    box-shadow: var(--lv-sh-2);
    font-size: 12.5px;
  }
  .lv-crop-canvas-wrap {
    position: relative;
    display: inline-block;
    box-shadow: var(--lv-sh-2);
    border-radius: 4px;
    background: var(--lv-surface);
  }
  .lv-crop-canvas {
    display: block;
    max-width: min(86vw, 760px);
    height: auto;
  }
  .lv-crop-overlay {
    position: absolute;
    inset: 0;
    cursor: crosshair;
    touch-action: none;
    user-select: none;
  }
  .lv-crop-overlay:focus-visible {
    outline: 2px solid var(--lv-brand, var(--lv-accent));
    outline-offset: -2px;
  }
  .lv-crop-box {
    position: absolute;
    border: 2px solid var(--lv-brand, var(--lv-accent));
    background: color-mix(in srgb, var(--lv-brand, var(--lv-accent)) 18%, transparent);
    pointer-events: none;
  }
  .lv-crop-badge {
    position: absolute;
    top: -22px;
    left: 0;
    font-size: 12px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--lv-brand, var(--lv-accent));
    color: var(--lv-on-brand, var(--lv-surface));
    white-space: nowrap;
  }
  .lv-crop-sidebar {
    width: 260px;
    flex-shrink: 0;
    padding: 14px;
    border-left: 1px solid var(--lv-border);
    background: var(--lv-surface);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lv-crop-preview-img {
    width: 100%;
    max-height: 240px;
    object-fit: contain;
    border: 1px solid var(--lv-border);
    border-radius: var(--lv-r-1);
    background: var(--lv-surface-2);
  }
  @media (max-width: 760px) {
    .lv-crop-mask {
      padding: 0;
    }
    .lv-crop-card {
      width: 100vw;
      height: 100dvh;
      border-radius: 0;
    }
    .lv-crop-body {
      flex-direction: column;
    }
    .lv-crop-sidebar {
      width: 100%;
      max-height: 36vh;
      max-height: 36dvh;
      border-left: none;
      border-top: 1px solid var(--lv-border);
      padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
    }
  }
</style>
