import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import type { Question } from "../src/core/types";
import {
  autoMapExcel,
  parseExcelRows,
} from "../src/importer/pipeline";
import {
  buildPrintProCss,
  buildCompactQuestionSheetPro,
  buildCompactAnswerSheetPro,
  buildTeacherLectureSheetPro,
  buildStudentHomeworkSheetPro,
  auditQuestionSheetSafety,
} from "../src/core/printPro";
import { loadChunk } from "../src/libs/chunk-loader";
import { extractPdfPagesFromBytes, hasPdfTrailerEncryptMarker } from "../src/core/pdfImport";
import {
  importBankFromSyZipFile,
  resolveGlobalTabDropAction,
} from "../src/ui/practice/services/bankPackageService";
import { AttemptLog, type StorageAdapter } from "../src/core/attemptLog";

const root = path.resolve(import.meta.dirname, "..");
const fixtureDir = path.join(root, "tests/fixtures/w3");
const readFixture = (name: string) => fs.readFileSync(path.join(fixtureDir, name));

class MemoryShardStorage implements StorageAdapter {
  readonly map = new Map<string, unknown>();
  async load(key: string): Promise<unknown> {
    return this.map.has(key) ? JSON.parse(JSON.stringify(this.map.get(key))) : undefined;
  }
  async save(key: string, value: unknown): Promise<void> {
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }
  async listKeys(prefix = ""): Promise<string[]> {
    return [...this.map.keys()].filter((k) => !prefix || k.startsWith(prefix)).sort();
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}

function makeQuestion(i: number, overrides: Partial<Question> = {}): Question {
  return {
    id: `w3-print-${i}`,
    type: "single",
    stem: `【W3-PRINT-Q${i}】这是一道用于分页回归的自造脱敏样题，题干包含足够长的说明文字以模拟真实试卷排版换行。`,
    options: ["甲选项内容", "乙选项内容", "丙选项内容", "丁选项内容"],
    answer: "B",
    analysis: `W3-PRINT-ANALYSIS-${i}：本题考查基础概念，解析保持完整不截断。`,
    score: 2,
    origin: "manual",
    hash: `w3-print-hash-${i}`,
    ...overrides,
  };
}

function listZipEntryNames(bytes: Buffer): string[] {
  const names: string[] = [];
  for (let i = 0; i + 46 <= bytes.length; i++) {
    if (bytes.readUInt32LE(i) !== 0x02014b50) continue;
    const nameLen = bytes.readUInt16LE(i + 28);
    const extraLen = bytes.readUInt16LE(i + 30);
    const commentLen = bytes.readUInt16LE(i + 32);
    names.push(bytes.subarray(i + 46, i + 46 + nameLen).toString("utf8"));
    i += 45 + nameLen + extraLen + commentLen;
  }
  return names;
}

describe("T-W3-04 自造脱敏夹具与印卷分页回归", () => {
  it("夹具均为自造脱敏二进制/文本包，不含加密或外部版权文件", () => {
    const xlsx = readFixture("redacted-questions.xlsx");
    const pdf = readFixture("redacted-paper.pdf");
    const syzip = readFixture("redacted-bank.sy.zip");
    expect(xlsx.length).toBeGreaterThan(2000);
    expect(pdf.length).toBeGreaterThan(500);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(hasPdfTrailerEncryptMarker(new Uint8Array(pdf))).toBe(false);
    expect(pdf.toString("latin1")).toContain("W3-REDACTED");
    expect(syzip.readUInt32LE(0)).toBe(0x04034b50);
    expect(listZipEntryNames(syzip)).toEqual([
      "redacted-bank/README.txt",
      "redacted-bank/question-001.md",
      "redacted-bank/question-002.md",
    ]);
    expect(syzip.toString("utf8")).toContain("W3-REDACTED");
  });

  it("脱敏 xlsx 夹具可经 autoMapExcel + parseExcelRows 解析为 3 道有效题目", () => {
    const workbook = XLSX.read(readFixture("redacted-questions.xlsx"), {type: "buffer"});
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {header: 1, raw: false, defval: ""});
    const header = rows[0].map((v) => String(v));
    const {map, missing} = autoMapExcel(header);
    expect(missing).toEqual([]);
    const report = parseExcelRows(
      rows.slice(1).map((row) => row.map((v) => String(v))),
      map,
    );
    expect(report.errors).toEqual([]);
    expect(report.ok).toHaveLength(3);
    expect(report.ok.map((q) => q.type)).toEqual(["single", "multiple", "judge"]);
    expect(report.ok[0].stem).toContain("W3-REDACTED-1");
    expect(report.ok[0].answer).toBe("C");
  });

  it("脱敏 pdf 夹具可被现代 pdfjs build 直接提取文本层", async () => {
    const pdfjs = await loadChunk<any>("pdfjs");
    const bytes = new Uint8Array(readFixture("redacted-paper.pdf"));
    const result = await extractPdfPagesFromBytes(pdfjs, bytes);
    expect(result.totalPages).toBe(2);
    expect(result.textPagesCount).toBe(2);
    expect(result.combinedText).toContain("W3-REDACTED PDF PAPER");
    expect(result.combinedText).toContain("W3-REDACTED PAGE 2");
  });

  it("脱敏 .sy.zip 夹具走拖拽识别与题库包导入包装路径", async () => {
    const bytes = readFixture("redacted-bank.sy.zip");
    const file = new File([bytes], "redacted-bank.sy.zip", {type: "application/zip"});
    expect(resolveGlobalTabDropAction("redacted-bank.sy.zip", file, true)).toEqual({action: "zip", file});
    const uploaded: File[] = [];
    const mockApp = {
      importBankSyZip: async (blob: File, name: string) => {
        uploaded.push(blob);
        expect(name).toBe("redacted-bank.sy.zip");
        return {registered: ["脱敏样题库"]};
      },
    };
    const res = await importBankFromSyZipFile(mockApp, file, (key: string) => key === "share.importRegistered" ? "已导入：{names}" : key);
    expect(uploaded).toHaveLength(1);
    expect(res.registered).toEqual(["脱敏样题库"]);
    expect(res.message).toBe("已导入：脱敏样题库");
  });

  it("长卷印卷分页回归：四版式保留分页防断规则且不截断题目/答案", () => {
    const questions: Question[] = [];
    for (let i = 1; i <= 120; i++) questions.push(makeQuestion(i));
    // 材料组：母题只出现一次，子题仍逐题分页保护
    const material = makeQuestion(500, {type: "material", options: [], answer: "", stem: "【W3-PRINT-MATERIAL】共用材料：一段用于跨页保护检查的自造脱敏材料。", group: "w3-group"});
    questions.push(material, makeQuestion(501, {group: "w3-group"}), makeQuestion(502, {group: "w3-group"}));

    const css = buildPrintProCss();
    expect(css).toContain("@page");
    expect(css).toContain("page-break-inside: avoid");
    expect(css).toContain("break-inside: avoid");
    expect(css).toContain("page-break-after: avoid");

    const exam = buildCompactQuestionSheetPro("W3 分页回归卷", questions);
    for (let i = 1; i <= 120; i++) {
      expect(exam).toContain(`W3-PRINT-Q${i}`);
    }
    expect((exam.match(/W3-PRINT-MATERIAL/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect(exam).not.toContain("W3-PRINT-ANALYSIS-1");
    expect(auditQuestionSheetSafety(exam, questions).safe).toBe(true);

    const answer = buildCompactAnswerSheetPro("W3 分页回归卷", questions);
    expect(answer).toContain("W3-PRINT-ANALYSIS-1");
    expect(answer).toContain("W3-PRINT-ANALYSIS-120");
    expect(answer).toContain("page-break-inside: avoid");

    const lecture = buildTeacherLectureSheetPro("W3 分页回归卷", questions);
    expect(lecture).toContain("W3-PRINT-Q120");
    expect(lecture).toContain("W3-PRINT-ANALYSIS-120");

    const homework = buildStudentHomeworkSheetPro("W3 分页回归卷", questions);
    expect(homework).toContain("W3-PRINT-Q120");
    expect(homework).toContain("page-break-inside: avoid");
  });

  it("attempts/log 分片多端写入不互相覆盖（app 组合根已启用 enableSharding）", async () => {
    const bundleSrc = fs.readFileSync(path.join(root, "src/domain/appServiceBundle.ts"), "utf8");
    expect(bundleSrc).toContain("{ enableSharding: true }");
    const storage = new MemoryShardStorage();
    const clock = Date.UTC(2026, 11, 30, 8, 0, 0);
    const deviceA = new AttemptLog(storage, "attempts/log", () => clock + 1000, 1, 0, undefined, undefined, {enableSharding: true});
    const deviceB = new AttemptLog(storage, "attempts/log", () => clock + 2000, 1, 0, undefined, undefined, {enableSharding: true});
    await deviceA.load("device-a");
    await deviceB.load("device-b");
    deviceA.append({qid: "q-a", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "sess-a"});
    deviceB.append({qid: "q-b", kind: "practice", mode: "drill", verdict: "wrong", myAnswer: "B", sessionId: "sess-b"});
    await deviceA.flush();
    await deviceB.flush();
    const shardKeys = await storage.listKeys("attempts/shards/");
    expect(shardKeys.some((k) => k.includes("device-a-2026-12"))).toBe(true);
    expect(shardKeys.some((k) => k.includes("device-b-2026-12"))).toBe(true);
    const reader = new AttemptLog(storage, "attempts/log", () => clock + 3000, 1, 0, undefined, undefined, {enableSharding: true});
    await reader.load("device-reader");
    expect(reader.all().map((e) => e.qid).sort()).toEqual(["q-a", "q-b"]);
    const manifest = (await storage.load("attempts/log")) as {sharded?: boolean; shardKeys?: string[]};
    expect(manifest.sharded).toBe(true);
    expect(manifest.shardKeys?.length).toBeGreaterThanOrEqual(1);
  });
});
