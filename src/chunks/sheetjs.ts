import * as XLSX from "xlsx";
import {
  extractXlsxImagesFromBytes,
  extractZipQuestionBundleFromBytes,
  listZipEntryMetas,
  readZipEntryBytes,
  guessMimeFromName,
} from "./zipMediaHelper";

const mediaHelpers = {
  extractXlsxImagesFromBytes,
  extractZipQuestionBundleFromBytes,
  listZipEntryMetas,
  readZipEntryBytes,
  guessMimeFromName,
};

declare global {
  interface Window {
    __lvChunks?: Record<string, any>;
  }
}

if (typeof window !== "undefined") {
  window.__lvChunks = window.__lvChunks || {};
  window.__lvChunks["siyuan-exam:sheetjs"] = XLSX;
  window.__lvChunks["siyuan-exam:sheetjsMedia"] = mediaHelpers;
}

export { mediaHelpers };
export default XLSX;
