import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { matchesBrowseFilter } from "../src/core/browseFilter";
import { executeBrowseQuestionFilter } from "../src/ui/practice/services/browseFilterService";
import { createEmptyBrowseFilters } from "../src/ui/practice/services/smartViewManagementService";
import { pickDrillQuestions } from "../src/ui/practice/services/drillLauncherService";
import type { Question } from "../src/core/types";

const root = resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

function makeQ(id: string, difficulty?: number): Question {
  return {
    id,
    type: "single",
    stem: `Stem ${id}`,
    options: ["A1", "B1", "C1", "D1"],
    answer: "A",
    score: 1,
    origin: "manual",
    hash: `h-${id}`,
    ...(difficulty !== undefined ? { difficulty } : {}),
  };
}

describe("T-P0-05 & T-P0-03：死语言包清理、难度开练、错题默认乱序与 390px 移动全链路", () => {
  it("已删除死副本 public/i18n/zh-CN.json，zh_CN/en 单行且新增键对齐", () => {
    expect(existsSync(resolve(root, "public/i18n/zh-CN.json"))).toBe(false);
    expect(existsSync(resolve(root, "public/i18n/zh_CN.json"))).toBe(true);
    expect(read("yaml-plugin.js")).not.toContain("['zh-CN.json', 'zh_CN.json']");

    const zh = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
    const en = JSON.parse(read("public/i18n/en.json")) as Record<string, string>;
    expect(new Set(Object.keys(zh))).toEqual(new Set(Object.keys(en)));

    const requiredKeys = [
      "browse.diffLabel",
      "browse.diffAll",
      "browse.diffEasy",
      "browse.diffMedium",
      "browse.diffHard",
      "session.shuffleOptions",
      "session.shuffleTip",
      "session.shuffleOn",
      "session.shuffleOff",
      "wrongbook.shuffleDefault",
      "mock.sheetDrawerToggle",
      "mock.closeSheetDrawer",
    ];
    for (const key of requiredKeys) {
      expect(zh[key], `zh_CN missing ${key}`).toBeTruthy();
      expect(en[key], `en missing ${key}`).toBeTruthy();
      expect(/[\u4e00-\u9fff]/.test(en[key]), `en has CJK in ${key}`).toBe(false);
    }
  });

  it("R-考试-01：难度过滤覆盖 easy(1-2)/medium(3)/hard(4-5)/精确档位，且空值重置干净", () => {
    const qs = [makeQ("q1", 1), makeQ("q2", 2), makeQ("q3", 3), makeQ("q4", 4), makeQ("q5", 5), makeQ("q0")];

    expect(matchesBrowseFilter(qs[0], { difficulty: "easy" })).toBe(true);
    expect(matchesBrowseFilter(qs[1], { difficulty: "easy" })).toBe(true);
    expect(matchesBrowseFilter(qs[2], { difficulty: "easy" })).toBe(false);
    expect(matchesBrowseFilter(qs[5], { difficulty: "easy" })).toBe(false);

    expect(executeBrowseQuestionFilter(qs, { favOnly: false, filterDifficulty: "easy" }).map((q) => q.id)).toEqual(["q1", "q2"]);
    expect(executeBrowseQuestionFilter(qs, { favOnly: false, filterDifficulty: "medium" }).map((q) => q.id)).toEqual(["q3"]);
    expect(executeBrowseQuestionFilter(qs, { favOnly: false, filterDifficulty: "hard" }).map((q) => q.id)).toEqual(["q4", "q5"]);
    expect(executeBrowseQuestionFilter(qs, { favOnly: false, filterDifficulty: "2" }).map((q) => q.id)).toEqual(["q2"]);
    expect(executeBrowseQuestionFilter(qs, { favOnly: false, filterDifficulty: "" }).map((q) => q.id)).toHaveLength(6);

    expect(createEmptyBrowseFilters().filterDifficulty).toBe("");

    const fakeApp = {
      wrongDrill: (list: Question[]) => list,
      cramDrill: (list: Question[]) => list,
      favDrill: (list: Question[]) => list,
      quickDrill: (list: Question[]) => list,
      dueQuestions: async () => [],
    } as any;
    const picked = pickDrillQuestions({ app: fakeApp, questions: qs, mode: "wrong", sessionSeed: "s1", difficulty: "hard" });
    expect(picked.picked.map((q) => q.id)).toEqual(["q4", "q5"]);
  });

  it("显露选项乱序开关，错题重练默认开启且不破坏普通练习偏好", () => {
    const practiceTab = read("src/ui/practice/PracticeTab.svelte");
    const ctrl = read("src/ui/practice/controllers/PracticeSessionController.svelte.ts");
    const entry = read("src/ui/practice/EntryStudioView.svelte");
    const wrongbook = read("src/ui/practice/WrongbookStudioView.svelte");
    const session = read("src/ui/practice/PracticeSessionView.svelte");

    expect(practiceTab).toContain('readLocal("lv-exam/wrong-shuffle-options") !== "0"');
    expect(practiceTab).toContain('writeLocal("lv-exam/wrong-shuffle-options", wrongShuffleOptions ? "1" : "0")');
    expect((ctrl.match(/host\.shuffleOptions = host\.wrongShuffleOptions \?\? true;/g) ?? []).length).toBeGreaterThanOrEqual(5);

    expect(entry).toContain('t("session.shuffleOptions")');
    expect(entry).toContain('"browse.diffEasy"');
    expect(wrongbook).toContain('t("wrongbook.shuffleDefault")');
    expect(session).toContain('t("session.shuffleOptions")');
    expect(session).toContain("onshuffleToggle?.(shuffleOptions)");
  });

  it("390×844 移动端全链路：48px 选项、底栏 safe-area、模考底抽屉答题卡与错题横滑", () => {
    const session = read("src/ui/practice/PracticeSessionView.svelte");
    const mock = read("src/ui/mock/MockTab.svelte");
    const entry = read("src/ui/practice/EntryStudioView.svelte");
    const wrongbook = read("src/ui/practice/WrongbookStudioView.svelte");

    expect(session).toMatch(/@media \(max-width: 640px\)[\s\S]*\.lv-opt\s*\{[^}]*min-height:\s*48px\s*!important;[^}]*padding:\s*10px 12px\s*!important;/);
    expect(session).toMatch(/\.lv-answer-actions\s*\{[^}]*env\(safe-area-inset-bottom, 0px\)/);

    expect(mock).toContain('class="lv-mock-inline-sheet"');
    expect(mock).toContain("lv-mock-sheet-drawer");
    expect(mock).toMatch(/@media \(max-width: 640px\)\s*\{[\s\S]*\.lv-opt\s*\{\s*min-height:\s*48px;/);
    expect(mock).toMatch(/\.lv-mock-inline-sheet\s*\{\s*display:\s*none;\s*\}/);
    expect(mock).toMatch(/\.lv-mock-sheet-drawer\s*\{[^}]*env\(safe-area-inset-bottom, 0px\)/);

    expect(entry).toMatch(/@media \(max-width: 640px\)[\s\S]*min-height:\s*44px/);
    expect(wrongbook).toMatch(/@media \(max-width: 640px\)[\s\S]*\[role="tablist"\][\s\S]*overflow-x:\s*auto/);
  });
});
