/**
 * 确定性 IIFE 懒加载分包器（S7 / v4 切片架构分包）
 * - 通过 <script> 与 <link> 离线按需加载 dist/chunks/<name>.js(.css)，零 eval/CSP 依赖；
 * - 优先使用根绝对路径 /plugins/siyuan-exam/（适配 Electron /stage/build/app/ 与移动 WebView），
 *   并兼容相对路径回退（./plugins/siyuan-exam/、./）；
 * - 加载失败、超时或注册表缺失时清理脏节点并抛出明确错误，绝不静默假装为空，支持用户点击重试重新请求。
 */
import { sanitizeArrayPrototypeForPdfJs } from "../core/pdfImport";
import { installPdfJsTypedArrayPolyfills } from "../core/pdfjsPolyfills";
export { sanitizeArrayPrototypeForPdfJs };

const PLUGIN_ID = "siyuan-exam";

/** 共享 window.__lvChunks 中的考试专属键前缀：避免与闪卡/人脉/拾遗的 libs/hub/settings 裸键互覆盖。 */
export const EXAM_CHUNK_REGISTRY_PREFIX = "siyuan-exam:";
export function examChunkRegistryKey(name: ChunkName | "sheetjsMedia"): string {
  return `${EXAM_CHUNK_REGISTRY_PREFIX}${name}`;
}

/** 共享 DOM 的脚本/样式节点 id 专属前缀，防止跨插件 existing.remove() 互删节点。 */
export const EXAM_CHUNK_DOM_ID_PREFIX = "siyuan-exam-chunk";
export function examChunkDomId(kind: "js" | "css", name: ChunkName): string {
  return `${EXAM_CHUNK_DOM_ID_PREFIX}-${kind}-${name}`;
}

/** 考试共享 libs 是否含 lvAiRouter 底座；其它插件写入的空表/半成品不能误判为已就绪。 */
export function hasCompleteExamLibs(): boolean {
  const scope = (typeof window !== "undefined" ? window : globalThis) as unknown as {
    __lvLibs?: Record<string, unknown>;
  };
  const libs = scope.__lvLibs;
  return Boolean(libs && typeof libs === "object" && libs.lvAiRouter !== undefined && libs.lvAiRouter !== null);
}

export type ChunkName =
  | "libs"
  | "sheetjs"
  | "pdfjs"
  | "practice"
  | "mock"
  | "report"
  | "print-pro"
  | "paper-assemble"
  | "pdf-crop"
  | "studio-market"
  | "studio-ai"
  | "studio-materials"
  | "studio-import"
  | "bank-manager"
  | "recite"
  | "wrongbook"
  | "samples"
  | "analysis"
  | "diary-footprint";

// 非 UI 分包（纯脚本/数据/打印）不注入 CSS；其余分包（含全部 UI 视图）按需注入同名样式
export const NON_CSS_CHUNKS = new Set<ChunkName>(["libs", "sheetjs", "pdfjs", "print-pro", "samples", "analysis", "diary-footprint"]);

export interface ExamChunkMount {
  mount(
    target: HTMLElement,
    props: Record<string, unknown>,
  ): {
    update?(nextProps: Record<string, unknown>): void;
    destroy(): void;
  };
}

export interface LoadChunkOptions {
  version?: string;
  timeoutMs?: number;
  baseCandidates?: readonly string[];
  scriptInjector?: (name: ChunkName, baseUrl: string, version: string, timeoutMs: number) => Promise<void>;
  cssInjector?: (name: ChunkName, baseUrl: string, version: string) => void;
}

declare global {
  interface Window {
    __lvChunks?: Record<string, any>;
    __lvLibs?: Record<string, any>;
    __lvSiyuan?: unknown;
  }
}

const pending: Partial<Record<ChunkName, Promise<any>>> = {};

export function resolveExamAssetBase(): string {
  try {
    const loc =
      typeof window !== "undefined" && window.location
        ? window.location
        : typeof location !== "undefined"
          ? location
          : undefined;
    const proto = String(loc?.protocol || "").toLowerCase();
    if (proto !== "http:" && proto !== "https:") return "./";
    const pathname = String(loc?.pathname || "");
    const stageIdx = pathname.indexOf("/stage/");
    const basePrefix = stageIdx >= 0 ? pathname.slice(0, stageIdx) : "";
    return `${basePrefix}/plugins/${encodeURIComponent(PLUGIN_ID)}/`;
  } catch {
    return "./";
  }
}

export function buildExamChunkBaseCandidates(): string[] {
  const candidates: string[] = [];
  const resolved = resolveExamAssetBase();
  if (resolved) candidates.push(resolved.endsWith("/") ? resolved : `${resolved}/`);
  candidates.push(`/plugins/${PLUGIN_ID}/`);
  candidates.push(`./plugins/${PLUGIN_ID}/`);
  candidates.push("./");
  return [...new Set(candidates)];
}

export function invalidateChunk(name: ChunkName): void {
  delete pending[name];
  if (typeof document !== "undefined" && typeof document.getElementById === "function") {
    document.getElementById(examChunkDomId("js", name))?.remove();
    document.getElementById(examChunkDomId("css", name))?.remove();
  }
  const registryKey = examChunkRegistryKey(name);
  const windowRegistry = typeof window !== "undefined"
    ? (window as unknown as { __lvChunks?: Record<string, unknown> }).__lvChunks
    : undefined;
  if (windowRegistry) delete windowRegistry[registryKey];
  const globalRegistry = (globalThis as { __lvChunks?: Record<string, unknown> }).__lvChunks;
  if (globalRegistry) delete globalRegistry[registryKey];
  if (name === "libs") {
    if (typeof window !== "undefined") delete window.__lvLibs;
    if (typeof globalThis !== "undefined") delete (globalThis as { __lvLibs?: unknown }).__lvLibs;
  }
}

function injectCss(name: ChunkName, baseUrl: string, version: string): void {
  if (NON_CSS_CHUNKS.has(name)) return;
  if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) {
    return;
  }
  const id = examChunkDomId("css", name);
  const href = `${baseUrl}chunks/${name}.css?v=${encodeURIComponent(version)}`;
  const existing = document.getElementById(id) as HTMLLinkElement | null;
  if (existing) {
    const currentHref = existing.getAttribute("href");
    try {
      if (!currentHref || new URL(currentHref, document.baseURI).href === new URL(href, document.baseURI).href) {
        return;
      }
    } catch {
      if (currentHref === href) return;
    }
    existing.remove();
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

function injectScript(
  name: ChunkName,
  baseUrl: string,
  version: string,
  timeoutMs = 15000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head) {
      reject(new Error(`当前运行环境无 DOM，无法加载分包：${name}`));
      return;
    }
    const id = examChunkDomId("js", name);
    const registryKey = examChunkRegistryKey(name);
    const windowRegistry = (window as unknown as { __lvChunks?: Record<string, unknown> }).__lvChunks;
    const src = `${baseUrl}chunks/${name}.js?v=${encodeURIComponent(version)}`;
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      const currentSrc = existing.getAttribute("src");
      let sameSrc = !currentSrc || currentSrc === src;
      if (!sameSrc && currentSrc) {
        try {
          sameSrc = new URL(currentSrc, document.baseURI).href === new URL(src, document.baseURI).href;
        } catch {
          /* baseURI/URL 解析失败时按不同源处理，走重建 */
        }
      }
      if (sameSrc && windowRegistry?.[registryKey]) {
        resolve();
        return;
      }
      existing.remove();
      if (windowRegistry) {
        delete windowRegistry[registryKey];
      }
    }
    const s = document.createElement("script");
    s.id = id;
    s.src = src;
    s.async = false;
    const timer = setTimeout(() => {
      s.remove();
      reject(new Error(`分包加载超时（${src}）`));
    }, timeoutMs);
    s.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    s.onerror = () => {
      clearTimeout(timer);
      s.remove();
      reject(new Error(`分包加载失败（${src}）`));
    };
    document.head.appendChild(s);
  });
}

export type SheetJsMediaHelper = typeof import("../chunks/sheetjs")["mediaHelpers"];

export async function loadSheetJsMedia(): Promise<SheetJsMediaHelper> {
  if (typeof window !== "undefined" && window.__lvChunks?.[examChunkRegistryKey("sheetjsMedia")]) {
    return window.__lvChunks[examChunkRegistryKey("sheetjsMedia")] as SheetJsMediaHelper;
  }
  if (process.env.NODE_ENV === "test") {
    const mod = await import("../chunks/zipMediaHelper");
    return mod as unknown as SheetJsMediaHelper;
  }
  await loadChunk("sheetjs");
  const reg = typeof window !== "undefined" ? window.__lvChunks : undefined;
  if (!reg?.[examChunkRegistryKey("sheetjsMedia")]) {
    throw new Error("lv chunk missing export: sheetjsMedia");
  }
  return reg[examChunkRegistryKey("sheetjsMedia")] as SheetJsMediaHelper;
}

export type ExamToolsModule = import("../chunks/analysis").ExamToolsModule;

/**
 * 懒加载低频分析/导入/导出工具分包（chunks/analysis.js）。
 * 首次点击相关导出/体检/导入操作时才注入脚本；测试环境缺 DOM 时回源加载同一模块。
 */
export async function loadExamTools(options: LoadChunkOptions = {}): Promise<ExamToolsModule> {
  if (typeof window !== "undefined" && window.__lvChunks?.[examChunkRegistryKey("analysis")]) {
    return window.__lvChunks[examChunkRegistryKey("analysis")] as ExamToolsModule;
  }
  if (process.env.NODE_ENV === "test" && !options.scriptInjector && !options.baseCandidates) {
    const modPath = "../chunks/" + "analysis";
    const mod = (await import(/* @vite-ignore */ modPath)) as { default?: ExamToolsModule } & Partial<ExamToolsModule>;
    return (mod.default ?? (mod as unknown as ExamToolsModule)) as ExamToolsModule;
  }
  return loadChunk<ExamToolsModule>("analysis", options);
}

export type PrintProModule = typeof import("../core/printPro");

export async function loadPrintPro(options: LoadChunkOptions = {}): Promise<PrintProModule> {
  if (typeof window !== "undefined" && window.__lvChunks?.[examChunkRegistryKey("print-pro")]) {
    return window.__lvChunks[examChunkRegistryKey("print-pro")] as PrintProModule;
  }
  if (process.env.NODE_ENV === "test" && !options.scriptInjector && !options.baseCandidates) {
    const modPath = "../core/" + "printPro";
    const mod = await import(/* @vite-ignore */ modPath);
    return mod as PrintProModule;
  }
  return loadChunk<PrintProModule>("print-pro", options);
}

/**
 * 动态加载独立 IIFE chunk（含相对路径回退、注册表校验与显式失败清理）
 */
export async function loadChunk<T = any>(name: ChunkName, options: LoadChunkOptions = {}): Promise<T> {
  if (name === "pdfjs") {
    sanitizeArrayPrototypeForPdfJs();
    installPdfJsTypedArrayPolyfills();
  }
  const registryKey = examChunkRegistryKey(name);
  const initialRegistry = ((typeof window !== "undefined"
    ? (window as unknown as { __lvChunks?: Record<string, unknown> }).__lvChunks
    : undefined) ?? (globalThis as { __lvChunks?: Record<string, unknown> }).__lvChunks);
  if (initialRegistry?.[registryKey]) {
    return initialRegistry[registryKey] as T;
  }
  if (
    !options.scriptInjector &&
    (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.head)
  ) {
    if (name === "sheetjs") {
      const mod = await import("xlsx");
      return (mod.default || mod) as unknown as T;
    }
    if (name === "pdfjs") {
      const worker = await import("pdfjs-dist/build/pdf.worker.mjs");
      (globalThis as Record<string, unknown>).pdfjsWorker = worker;
      const mod = await import("pdfjs-dist/build/pdf.mjs");
      return mod as unknown as T;
    }
    if (name === "print-pro") {
      const modPath = "../core/" + "printPro";
      const mod = await import(/* @vite-ignore */ modPath);
      return mod as unknown as T;
    }
    throw new Error(`当前环境无 DOM，无法加载分包：${name}`);
  }
  return (pending[name] ??= (async () => {
    const version =
      options.version ?? (typeof __LV_VERSION__ !== "undefined" ? __LV_VERSION__ : "2027.1.1");
    const timeoutMs = options.timeoutMs ?? 15000;
    const bases = options.baseCandidates ? [...options.baseCandidates] : buildExamChunkBaseCandidates();
    const runScript = options.scriptInjector ?? injectScript;
    const runCss = options.cssInjector ?? injectCss;

    // 分包把 lv-ai-router 外置到 __lvLibs：执行任何非 libs 分包前先确保共享底座就位。
    if (name !== "libs" && !hasCompleteExamLibs()) {
      await loadChunk("libs", options);
    }

    let lastError: unknown;
    for (const baseUrl of bases) {
      try {
        await runScript(name, baseUrl, version, timeoutMs);
        const reg = ((typeof window !== "undefined"
          ? (window as unknown as { __lvChunks?: Record<string, unknown> }).__lvChunks
          : undefined) ?? (globalThis as { __lvChunks?: Record<string, unknown> }).__lvChunks);
        const mod = reg?.[registryKey];
        if (!mod || (typeof mod !== "object" && typeof mod !== "function")) {
          lastError = new Error(`分包缺少有效注册导出：${name}（${baseUrl}）`);
          continue;
        }
        runCss(name, baseUrl, version);
        return mod as T;
      } catch (err) {
        lastError = err;
      }
    }
    invalidateChunk(name);
    throw lastError instanceof Error
      ? lastError
      : new Error(`分包加载失败：${name}`);
  })().catch((e) => {
    delete pending[name];
    throw e;
  }));
}

declare const __LV_VERSION__: string;
