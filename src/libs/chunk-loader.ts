/**
 * 根绝对路径独立 IIFE chunk 加载器（S7 切片架构分包）
 * 映射: /plugins/siyuan-exam/chunks/[name].js
 */
const BASE = "/plugins/siyuan-exam";

export type ChunkName = "sheetjs" | "pdfjs" | "practice" | "mock" | "report";
const UI_CSS_CHUNKS = new Set<ChunkName>(["practice", "mock", "report"]);

declare global {
  interface Window {
    __lvChunks?: Record<string, any>;
    __lvSiyuan?: unknown;
  }
}

const pending: Partial<Record<ChunkName, Promise<any>>> = {};

export function invalidateChunk(name: ChunkName): void {
  delete pending[name];
  if (typeof document !== "undefined" && typeof document.getElementById === "function") {
    document.getElementById(`lv-chunk-js-${name}`)?.remove();
    document.getElementById(`lv-chunk-css-${name}`)?.remove();
  }
  if (typeof window !== "undefined" && window.__lvChunks) {
    delete window.__lvChunks[name];
  }
}

function injectCss(name: ChunkName, version: string): void {
  if (!UI_CSS_CHUNKS.has(name)) return;
  if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) {
    return;
  }
  const id = `lv-chunk-css-${name}`;
  const href = `${BASE}/chunks/${name}.css?v=${version}`;
  const existing = document.getElementById(id) as HTMLLinkElement | null;
  if (existing) {
    const currentHref = existing.getAttribute("href");
    if (!currentHref || new URL(currentHref, document.baseURI).href === new URL(href, document.baseURI).href) {
      return;
    }
    existing.remove();
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

function injectScript(name: ChunkName, version: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) {
      return resolve();
    }
    const id = `lv-chunk-js-${name}`;
    const src = `${BASE}/chunks/${name}.js?v=${version}`;
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      const currentSrc = existing.getAttribute("src");
      if (!currentSrc || new URL(currentSrc, document.baseURI).href === new URL(src, document.baseURI).href) {
        return resolve();
      }
      existing.remove();
      if (typeof window !== "undefined" && window.__lvChunks) {
        delete window.__lvChunks[name];
      }
    }
    const s = document.createElement("script");
    s.id = id;
    s.src = src;
    s.async = false;
    const timer = setTimeout(() => {
      s.remove();
      invalidateChunk(name);
      reject(new Error(`lv chunk load timeout: ${name}`));
    }, 15000);
    s.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    s.onerror = () => {
      clearTimeout(timer);
      s.remove();
      invalidateChunk(name);
      reject(new Error(`lv chunk load failed: ${name}`));
    };
    document.head.appendChild(s);
  });
}

export type SheetJsMediaHelper = typeof import("../chunks/sheetjs")["mediaHelpers"];

export async function loadSheetJsMedia(): Promise<SheetJsMediaHelper> {
  if (typeof window !== "undefined" && window.__lvChunks?.["sheetjsMedia"]) {
    return window.__lvChunks["sheetjsMedia"] as SheetJsMediaHelper;
  }
  if (process.env.NODE_ENV === "test") {
    const mod = await import("../chunks/zipMediaHelper");
    return mod as unknown as SheetJsMediaHelper;
  }
  await loadChunk("sheetjs");
  const reg = typeof window !== "undefined" ? window.__lvChunks : undefined;
  if (!reg?.["sheetjsMedia"]) {
    throw new Error("lv chunk missing export: sheetjsMedia");
  }
  return reg["sheetjsMedia"] as SheetJsMediaHelper;
}

/**
 * 动态加载独立 IIFE chunk
 */
export async function loadChunk<T = any>(name: ChunkName): Promise<T> {
  if (typeof window !== "undefined" && window.__lvChunks?.[name]) {
    return window.__lvChunks[name] as T;
  }
  if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) {
    if (name === "sheetjs") {
      const mod = await import("xlsx");
      return (mod.default || mod) as unknown as T;
    }
    if (name === "pdfjs") {
      const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
      (globalThis as Record<string, unknown>).pdfjsWorker = worker;
      const mod = await import("pdfjs-dist/legacy/build/pdf.mjs");
      return mod as unknown as T;
    }
    throw new Error(`unsupported chunk in headless environment: ${name}`);
  }
  return (pending[name] ??= (async () => {
    const version = typeof __LV_VERSION__ !== "undefined" ? __LV_VERSION__ : "0.15.10";
    await injectScript(name, version);
    injectCss(name, version);
    const reg = typeof window !== "undefined" ? window.__lvChunks : undefined;
    const mod = reg?.[name];
    if (!mod) {
      invalidateChunk(name);
      throw new Error(`lv chunk missing export: ${name}`);
    }
    return mod as T;
  })().catch((e) => {
    delete pending[name];
    throw e;
  }));
}

declare const __LV_VERSION__: string;
