import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
import type { ExamApp } from "@/app";
import type { ImportReport } from "@/importer/pipeline";
import { errorsToCsv } from "@/core/importErrorsCsv";
import { downloadBlobFile } from "./bankExportService";
import { localDateKeyOf } from "@/core/checkinBridge";
import type { MessageReporter } from "./printPaperService";

/**
 * 导入错误清单导出 CSV（Excel 友好，BOM 头）
 */
export function exportImportErrorsCsv(report: ImportReport | null): void {
  if (!report?.errors.length) return;
  const csv = errorsToCsv(report.errors);
  downloadBlobFile(csv, `导入错误清单 ${localDateKeyOf(Date.now())}.csv`, "text/csv;charset=utf-8");
}

/**
 * 题库包分享（.sy.zip 原生格式下载）
 */
export async function exportBankPackageZip(
  app: ExamApp,
  activeBankId: string,
  showMessage: MessageReporter,
  offline: boolean,
  t: (key: string) => string,
): Promise<void> {
  if (!activeBankId) return;
  try {
    const { zipPath, filename } = await app.exportBankSyZip(activeBankId);
    if (!zipPath?.trim()) {
      throw new Error("导出响应缺少有效下载路径");
    }
    const resolvedHref = /^https?:|^blob:|^data:/i.test(zipPath)
      ? zipPath
      : (() => {
          const normalized = zipPath.startsWith("/") ? zipPath : `/${zipPath}`;
          return typeof window !== "undefined" ? `${window.location.origin}${normalized}` : normalized;
        })();
    if (typeof document !== "undefined") {
      const a = document.createElement("a");
      a.href = resolvedHref;
      a.download = filename || "bank.sy.zip";
      a.click();
    }
    showMessage(t("share.exportDone") + (filename || "bank.sy.zip"), 4000, "info");
  } catch (e) {
    showMessage(offline ? t("state.offlineHint") : sanitizeLvUserError(e), 4200, "error");
  }
}

export function makeFileEventProxy(file: File): { target: { files: File[]; value: string } } {
  return {
    target: {
      files: [file],
      value: "",
    },
  };
}

export function filterUnconfirmedQuestions(
  questions: import("@/core/types").Question[],
  confirmedIds: string[],
): import("@/core/types").Question[] {
  if (!confirmedIds.length) return questions;
  const set = new Set(confirmedIds);
  return questions.filter((q) => !set.has(q.id));
}

export function buildTrialImportReport(
  questions: import("@/core/types").Question[],
  originalBatch: string,
  size = 5,
): ImportReport {
  return {
    ok: questions.slice(0, size),
    errors: [],
    duplicates: 0,
    batch: `${originalBatch}-t5`,
  };
}

export function formatTrialReadbackNote(
  confirmedCount: number,
  missingCount: number,
  verified: boolean,
  t: (k: string) => string,
): string {
  if (!verified) return t("import.readbackUnknown");
  return t("import.trialDone")
    .replace("{c}", String(confirmedCount))
    .replace("{m}", String(missingCount));
}

export function resolveDroppedFileType(fileName: string): "excel" | "zip" | "unsupported" {
  if (/\.xlsx$|\.xls$|\.csv$/i.test(fileName)) return "excel";
  if (/\.zip$/i.test(fileName)) return "zip";
  return "unsupported";
}

export interface BankZipImportResult {
  registered: string[];
  message: string;
}

export async function importBankFromSyZipFile(
  app: any,
  file: File,
  t: (k: string) => string,
): Promise<BankZipImportResult> {
  const { registered } = await app.importBankSyZip(file, file.name);
  const message = registered.length
    ? t("share.importRegistered").replace("{names}", registered.join("、"))
    : t("share.importDone");

  return {
    registered,
    message,
  };
}

export type GlobalTabDropAction =
  | { action: "need_bank"; errorKey: "guard.needBankFirst" }
  | { action: "excel"; file: File }
  | { action: "zip"; file: File }
  | { action: "unsupported"; errorKey: "import.unsupportedDrop" };

export function resolveGlobalTabDropAction(
  fileName: string,
  file: File,
  hasBank: boolean,
): GlobalTabDropAction {
  const type = resolveDroppedFileType(fileName);
  if (!hasBank && type !== "zip") {
    return { action: "need_bank", errorKey: "guard.needBankFirst" };
  }
  if (type === "excel") {
    return { action: "excel", file };
  }
  if (type === "zip") {
    return { action: "zip", file };
  }
  return { action: "unsupported", errorKey: "import.unsupportedDrop" };
}

export async function executeTrialImport(
  app: any,
  targetBankId: string,
  remainingQuestions: import("@/core/types").Question[],
  batch: string,
  t: (k: string) => string,
): Promise<{ confirmedIds: string[]; note: string }> {
  const trial = buildTrialImportReport(remainingQuestions, batch, 5);
  const r = await app.commitImport(targetBankId, trial);
  const note = formatTrialReadbackNote(r.readback.confirmed.length, r.readback.missing.length, r.readback.verified, t);
  return { confirmedIds: r.readback.confirmed, note };
}
