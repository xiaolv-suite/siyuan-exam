// topic#158 WP3 交互信任：放弃练习 / 放弃背诵必须先二次确认，避免误触直接清空未完成进度。
import { describe, expect, it } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const readJson = (rel: string) => JSON.parse(read(rel)) as Record<string, string>;

const practice = readPracticeSource();
const entry = read("src/ui/practice/EntryStudioView.svelte");

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  if (start < 0) return "";
  const rest = source.slice(start);
  const next = rest.slice(1).search(/\n {4}(?:async function|function|let |const )/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

describe("topic#158 考试：放弃练习 / 背诵确认", () => {
  it("放弃练习先二次确认，取消不清空会话", () => {
    const fn = functionBody(practice, "discardSessionWithConfirm");
    expect(fn).not.toBe("");
    expect(fn).toContain('t("session.discardTitle"');
    expect(fn).toContain('t("session.discardConfirm"');
    expect(fn).toContain("await confirmDialogSync(");
    expect(fn).toContain('confirmText: t("resume.discard"');
    expect(fn).toContain('dialogClass: "lv-exam-exit-dialog"');
    expect(fn).toContain("if (!ok) return;");
    expect(fn.indexOf("confirmDialogSync")).toBeLessThan(fn.indexOf(".discardSession"));
    expect(fn.indexOf("if (!ok) return;")).toBeLessThan(fn.indexOf(".discardSession"));
    expect(fn).toContain("exitBusy = false");
  });

  it("放弃背诵先二次确认，取消不清空快照", () => {
    const fn = functionBody(practice, "discardRecite");
    expect(fn).not.toBe("");
    expect(fn).toContain('t("recite.discardTitle"');
    expect(fn).toContain('t("recite.discardConfirm"');
    expect(fn).toContain("await confirmDialogSync(");
    expect(fn).toContain('confirmText: t("resume.discard"');
    expect(fn).toContain('dialogClass: "lv-exam-exit-dialog"');
    expect(fn).toContain("if (!ok) return;");
    expect(fn.indexOf("confirmDialogSync")).toBeLessThan(fn.indexOf("clearReciteSnapshot"));
    expect(fn.indexOf("if (!ok) return;")).toBeLessThan(fn.indexOf("clearReciteSnapshot"));
    expect(fn).not.toMatch(/clearReciteSnapshot\(app\)\.catch/);
    expect(fn).not.toMatch(/app\?\.flush\(\)\.catch/);
    expect(fn).toContain("reciteDiscardBusy = false");
  });

  it("续做卡两个放弃按钮接线到确认处理器，不再直接调用清理", () => {
    expect(practice).toContain("ondiscardSession={() => { void discardSessionWithConfirm(); }}");
    expect(practice).toContain("ondiscardRecite={() => { void discardRecite(); }}");
    expect(practice).not.toContain("ondiscardSession={async () =>");
    expect(entry).toContain("ondiscardSession");
    expect(entry).toContain("ondiscardRecite");
    expect(entry).toMatch(/<button\b[^>]*\bdisabled=\{reciteDiscardBusy\}[^>]*\bonclick=\{onResumeRecite\}/);
  });

  it("确认文案双语齐全且三份词典同步", () => {
    const zh = readJson("public/i18n/zh-CN.json");
    const zhUnderscore = readJson("public/i18n/zh_CN.json");
    const en = readJson("public/i18n/en.json");
    const keys = ["session.discardTitle", "session.discardConfirm", "recite.discardTitle", "recite.discardConfirm"];
    for (const key of keys) {
      expect(zh[key], `zh-CN 缺少 ${key}`).toBeTruthy();
      expect(zhUnderscore[key], `zh_CN 缺少 ${key}`).toBeTruthy();
      expect(en[key], `en 缺少 ${key}`).toBeTruthy();
      expect(zhUnderscore[key]).toBe(zh[key]);
    }
  });
});
