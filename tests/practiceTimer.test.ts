import { describe, expect, it } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import * as fs from "node:fs";
import * as path from "node:path";
import { elapsedClockMs, idleClock, isClockPaused, pauseClock, resumeClock, startClock } from "@/core/practiceTimer";

const repoRoot = path.resolve(__dirname, "..");

describe("practiceTimer（跳原笔记暂停单题秒表）", () => {
  it("活动期间以壁钟累计，空闲时钟返回 0", () => {
    expect(elapsedClockMs(idleClock(), 5000)).toBe(0);
    const clock = startClock(10_000);
    expect(elapsedClockMs(clock, 15_250)).toBe(5_250);
    expect(elapsedClockMs(clock, 9_000)).toBe(0);
  });

  it("暂停期间冻结，恢复后扣除全部暂停时长（多次暂停累计）", () => {
    let clock = startClock(1_000);
    expect(elapsedClockMs(clock, 6_000)).toBe(5_000); // 作答 5s
    clock = pauseClock(clock, 6_000);
    expect(isClockPaused(clock)).toBe(true);
    expect(elapsedClockMs(clock, 36_000)).toBe(5_000); // 看原笔记 30s，仍冻结在 5s
    clock = resumeClock(clock, 36_000);
    expect(elapsedClockMs(clock, 41_000)).toBe(10_000); // 回来再作答 5s
    // 第二次跳转
    clock = pauseClock(clock, 41_000);
    expect(elapsedClockMs(clock, 51_000)).toBe(10_000);
    clock = resumeClock(clock, 51_000);
    expect(elapsedClockMs(clock, 52_500)).toBe(11_500);
  });

  it("暂停/恢复幂等，未启动/空闲时钟不被暂停，异常时间钳制为 0", () => {
    const idle = idleClock();
    expect(pauseClock(idle, 5_000)).toEqual(idle);
    expect(resumeClock(idle, 5_000)).toEqual(idle);

    const started = startClock(10_000);
    const paused = pauseClock(started, 12_000);
    expect(pauseClock(paused, 15_000)).toBe(paused); // 重复暂停不推进暂停点
    expect(resumeClock(started, 12_000)).toBe(started); // 未暂停时恢复无副作用
    expect(resumeClock(paused, 12_000)).toEqual({ ...paused, pausedAt: 0, pausedMs: 0 });
    expect(resumeClock(paused, 11_000).pausedMs).toBe(0); // 时间回退不产生负暂停
    expect(isClockPaused(resumeClock(paused, 20_000))).toBe(false);
    expect(pauseClock(started, 9_000).pausedAt).toBe(10_000); // 暂停点不早于开始
  });

  it("悬停/提交前恢复：暂停期间提交仍只计活动时长", () => {
    let clock = startClock(1_000);
    clock = pauseClock(clock, 4_000); // 作答 3s 后跳原笔记
    // 模拟 submitAnswer / rateSelf 在未收到焦点/点击事件时先恢复再读时长
    const resumed = resumeClock(clock, 84_000);
    expect(elapsedClockMs(resumed, 84_000)).toBe(3_000);
    expect(elapsedClockMs(resumed, 87_000)).toBe(6_000);
  });
});

describe("PracticeTab 接线与全真模考隔离（源码契约）", () => {
  const tabSrc = readPracticeSource();
  const sessionSrc = fs.readFileSync(path.join(repoRoot, "src/ui/practice/PracticeSessionView.svelte"), "utf8");

  it("练习/背诵计时改用可暂停时钟，不再遗留旧壁钟变量", () => {
    expect(tabSrc).toContain('from "../../core/practiceTimer"');
    expect(tabSrc).not.toMatch(/\banswerStart\b|\breciteCardStart\b/);
    expect(tabSrc).toContain("elapsedClockMs(answerClock)");
    expect(tabSrc).toContain("elapsedClockMs(reciteClock)");
    expect(tabSrc).toContain(
      "qElapsedS = $derived.by(() => { void qTick; return Math.floor(elapsedClockMs(answerClock) / 1000); })",
    );
  });

  it("跳原笔记走 openInSiYuan 暂停，返回通过窗口/焦点/交互恢复", () => {
    expect(tabSrc).toMatch(/const openInSiYuan = [\s\S]*?pauseActivePracticeClock\(\)[\s\S]*?openSiYuanTarget/);
    expect(tabSrc).toMatch(/function jumpToSource[\s\S]*?openInSiYuan\(q\.rootId/);
    expect(tabSrc).toMatch(/onHostFocusOrVisible = \(\) => \{[\s\S]*?resumePausedPracticeClocks\(\)/);
    expect(tabSrc).toMatch(
      /bind:this=\{tabRoot\}[\s\S]{0,260}onpointerdown=\{\(\) => resumePausedPracticeClocks\(\)\}/,
    );
    expect(tabSrc).toMatch(/onfocusin=\{\(\) => resumePausedPracticeClocks\(\)\}/);
    expect(tabSrc).toMatch(/function submitAnswer\(\)[\s\S]*?resumePausedPracticeClocks\(\)/);
    expect(tabSrc).toMatch(
      /async function rateSelf[\s\S]*?resumePausedPracticeClocks\(\)[\s\S]*?elapsedClockMs\(reciteClock\)/,
    );
  });

  it("练习会话仍把题面和来源按钮交给 openInSiYuan，不绕开暂停包装", () => {
    expect(sessionSrc).toContain("onopenInSiYuan");
    expect(tabSrc).toContain("onopenInSiYuan={(rid, bid) => openInSiYuan(rid, bid)}");
  });

  it("全真模考倒计时未接入暂停时钟（MockTab/MockSession 保持真实壁钟）", () => {
    const mockTab = fs.readFileSync(path.join(repoRoot, "src/ui/mock/MockTab.svelte"), "utf8");
    const mockCore = fs.readFileSync(path.join(repoRoot, "src/core/mock.ts"), "utf8");
    expect(mockTab).not.toContain("practiceTimer");
    expect(mockCore).not.toContain("practiceTimer");
    expect(mockTab).not.toMatch(/pauseActivePracticeClock|resumePausedPracticeClocks/);
    expect(mockCore).not.toMatch(/pauseClock|resumeClock/);
  });
});
