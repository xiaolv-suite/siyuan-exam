import * as pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs";
import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";
import { installPdfJsTypedArrayPolyfills } from "../core/pdfjsPolyfills";

installPdfJsTypedArrayPolyfills();

declare global {
  interface Window {
    __lvChunks?: Record<string, any>;
  }
}

if (typeof globalThis !== "undefined") {
  (globalThis as Record<string, unknown>).pdfjsWorker = pdfjsWorker;
}

if (typeof window !== "undefined") {
  window.__lvChunks = window.__lvChunks || {};
  window.__lvChunks["siyuan-exam:pdfjs"] = pdfjsLib;
}

export default pdfjsLib;
