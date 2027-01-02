import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXAM_SANDBOX_SIZE,
  answerExamSandbox,
  clearExamSandbox,
  createCleanExamSandboxState,
  enterExamSandbox,
  isExamSandboxClean,
  moveExamSandbox,
  restartExamSandbox,
  scoreExamSandbox,
  submitExamSandbox,
} from "@/core/sandboxMode";

describe("T-P1-09 考试 30 秒可逆体验沙盒", () => {
  it("空库一键进入：10 题卷、混合题型、幂等", () => {
    const first = enterExamSandbox(createCleanExamSandboxState(), 1_700_000_000_000);
    expect(first.active).toBe(true);
    expect(first.questions).toHaveLength(EXAM_SANDBOX_SIZE);
    expect(first.questions).toHaveLength(10);
    expect(new Set(first.questions.map((q) => q.type))).toEqual(new Set(["single", "judge", "fill"]));
    expect(new Set(first.questions.map((q) => q.id)).size).toBe(10);
    expect(first.answers).toEqual({});
    expect(first.currentIndex).toBe(0);
    const again = enterExamSandbox(first, 1_800_000_000_000);
    expect(again).toBe(first);
    expect(again.sessionId).toBe(first.sessionId);
  });

  it("体验使用：作答、翻题、交卷、计分与重来", () => {
    let s = enterExamSandbox(null, 1000);
    s = answerExamSandbox(s, s.questions[0].id, "A");
    s = answerExamSandbox(s, s.questions[1].id, "错");
    s = answerExamSandbox(s, s.questions[2].id, "B");
    s = answerExamSandbox(s, s.questions[3].id, " 5 ");
    expect(s.answers[s.questions[3].id]).toBe(" 5 ");
    s = moveExamSandbox(s, 1);
    expect(s.currentIndex).toBe(1);
    s = moveExamSandbox(s, 99);
    expect(s.currentIndex).toBe(9);
    s = moveExamSandbox(s, -99);
    expect(s.currentIndex).toBe(0);
    const submitted = submitExamSandbox(s, 2000);
    expect(submitted.submitted).toBe(true);
    expect(submitted.finishedAt).toBe(2000);
    expect(submitExamSandbox(submitted, 3000)).toBe(submitted);
    const score = scoreExamSandbox(submitted);
    expect(score.total).toBe(10);
    expect(score.answered).toBe(4);
    expect(score.correct).toBe(4);
    expect(score.accuracy).toBe(40);
    expect(score.wrongIds).toHaveLength(6);
    const restarted = restartExamSandbox(4000);
    expect(restarted.active).toBe(true);
    expect(restarted.questions).toHaveLength(10);
    expect(restarted.answers).toEqual({});
    expect(restarted.submitted).toBe(false);
  });

  it("一键清空：零残留、可重复清空幂等", () => {
    let s = enterExamSandbox(null, 1000);
    s = answerExamSandbox(s, s.questions[0].id, "A");
    s = submitExamSandbox(s, 2000);
    const clean = clearExamSandbox();
    expect(clean).toEqual(createCleanExamSandboxState());
    expect(isExamSandboxClean(clean)).toBe(true);
    expect(clean.active).toBe(false);
    expect(clean.sessionId).toBeNull();
    expect(clean.questions).toEqual([]);
    expect(clean.answers).toEqual({});
    expect(clean.startedAt).toBeNull();
    expect(clean.finishedAt).toBeNull();
    expect(clearExamSandbox()).toEqual(clean);
    expect(isExamSandboxClean(null)).toBe(true);
    expect(isExamSandboxClean(s)).toBe(false);
  });

  it("零持久化契约：模块源码不引用 storage/localStorage/sessionStorage/写库接口", () => {
    const src = readFileSync(resolve(process.cwd(), "src/core/sandboxMode.ts"), "utf8");
    expect(src).not.toMatch(/localStorage|sessionStorage|storageGateway|storage\.save|storage\.load|siyuan|bridge\./i);
  });
});
