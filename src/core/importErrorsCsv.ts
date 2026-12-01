import type { ImportError } from "@/importer/types";

/** 错误清单导出 CSV（BOM 头保证 Excel 中文不乱码） */
export function errorsToCsv(errors: ImportError[]): string {
  const esc = (raw: string) => {
    let s = String(raw ?? "");
    if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(?:\.\d+)?$/.test(s)) {
      s = "'" + s;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = "行号,原因,原值";
  const body = errors.map((e) => [e.row, esc(e.reason), esc(e.raw)].join(","));
  return "\uFEFF" + [head, ...body].join("\r\n");
}
