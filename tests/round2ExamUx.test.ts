import fs from "node:fs";
import { readPracticeSource } from "./helpers/practiceSource";

import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import {
  assembleManualFormData,
  computePostSaveManualReset,
  executeSaveAndContinueManual,
  processAndSaveManualQuestion,
} from "@/ui/practice/services/manualStudioService";
import {
  createDefaultWrongbookFilterState,
  filterAndSortWrongQueue,
  hasActiveWrongbookFilters,
} from "@/ui/practice/services/wrongbookDispositionService";
import type { ExamApp } from "@/app";
import type { Question } from "@/core/types";

const ROOT = path.resolve(__dirname, "..");

describe("Round 2 UX regressions: ManualStudio & WrongbookStudio", () => {
  it("1. 连录下一题端到端链路：校验失败与写入异常均完整保留用户草稿，成功才按 pinAttributes 重置并聚焦", async () => {
    const formState = {
      type: "single" as const,
      stem: "若 f(x)=x^2，则 f'(2)=？",
      options: ["2", ""],
      answer: "A",
      analysis: "求导得 2x",
      expansion: "幂函数求导",
      kp: "高数/导数",
      secondaryKps: "微积分",
      prerequisites: "极限",
      source: "考研真题",
      group: "grp-calc",
      status: "published" as const,
      specOpen: false,
      specUnit: "",
      specAbsTol: "",
      specRelPct: "",
      specAltUnits: "",
      orderIndependent: false,
      rubricOpen: false,
      rubricText: "",
      studyLang: "zh-CN",
      studyPhonetic: "",
    };
    let manualErrorMsg = "";
    let manualErrorField = "";
    let focusCount = 0;

    const writeManualQuestion = vi.fn().mockResolvedValue(undefined);
    const mockApp = { writeManualQuestion } as unknown as ExamApp;

    async function simulateSaveManual(): Promise<boolean> {
      const formData = assembleManualFormData(formState, "published");
      try {
        const res = await processAndSaveManualQuestion(mockApp, "bank-1", formData, 1);
        if (!res.success) {
          manualErrorMsg = res.errorMsg || "保存失败";
          manualErrorField = res.errorField || "";
          return false;
        }
        return true;
      } catch (e) {
        manualErrorMsg = e instanceof Error ? e.message : String(e);
        return false;
      }
    }

    async function simulateSaveAndContinue(pinAttributes: boolean): Promise<boolean> {
      return executeSaveAndContinueManual({
        save: simulateSaveManual,
        resetForm: () => {
          const reset = computePostSaveManualReset(formState.type, pinAttributes);
          formState.stem = reset.stem;
          formState.options = reset.options;
          formState.answer = reset.answer;
          formState.analysis = reset.analysis;
          formState.expansion = reset.expansion;
          if (reset.clearUnpinnedMeta) {
            formState.kp = "";
            formState.secondaryKps = "";
            formState.prerequisites = "";
            formState.source = "";
            formState.group = "";
          }
        },
        focusStem: () => {
          focusCount++;
        },
      });
    }

    // 1) 存在空选项导致校验失败 -> 完整保留草稿，设置 errorMsg/errorField，不聚焦题干
    const failValidation = await simulateSaveAndContinue(true);
    expect(failValidation).toBe(false);
    expect(writeManualQuestion).not.toHaveBeenCalled();
    expect(manualErrorMsg).toContain("空选项");
    expect(manualErrorField).toBe("option-1");
    expect(formState.stem).toBe("若 f(x)=x^2，则 f'(2)=？");
    expect(formState.options).toEqual(["2", ""]);
    expect(formState.analysis).toBe("求导得 2x");
    expect(focusCount).toBe(0);

    // 2) 补全选项但底层写入抛错 -> 依然完整保留草稿并提示错误
    formState.options = ["2", "4"];
    formState.answer = "B";
    writeManualQuestion.mockRejectedValueOnce(new Error("SiYuan kernel busy"));
    const failWrite = await simulateSaveAndContinue(true);
    expect(failWrite).toBe(false);
    expect(manualErrorMsg).toContain("SiYuan kernel busy");
    expect(formState.stem).toBe("若 f(x)=x^2，则 f'(2)=？");
    expect(formState.options).toEqual(["2", "4"]);
    expect(formState.answer).toBe("B");
    expect(focusCount).toBe(0);

    // 3) 保存成功（pinAttributes=true）-> 清空题干/选项/答案/解析/拓展，保留考点与出处，聚焦题干
    const okPinned = await simulateSaveAndContinue(true);
    expect(okPinned).toBe(true);
    expect(formState.stem).toBe("");
    expect(formState.options).toEqual(["", ""]);
    expect(formState.answer).toBe("");
    expect(formState.analysis).toBe("");
    expect(formState.expansion).toBe("");
    expect(formState.kp).toBe("高数/导数");
    expect(formState.source).toBe("考研真题");
    expect(formState.group).toBe("grp-calc");
    expect(focusCount).toBe(1);

    // 4) 保存成功（pinAttributes=false）-> 同时清空未锁定元字段并聚焦题干
    formState.stem = "第二题题干";
    formState.options = ["X", "Y"];
    formState.answer = "A";
    const okUnpinned = await simulateSaveAndContinue(false);
    expect(okUnpinned).toBe(true);
    expect(formState.stem).toBe("");
    expect(formState.kp).toBe("");
    expect(formState.secondaryKps).toBe("");
    expect(formState.prerequisites).toBe("");
    expect(formState.source).toBe("");
    expect(formState.group).toBe("");
    expect(focusCount).toBe(2);
  });

  it("2. ManualStudioView & PracticeTab 源码回归：连录按钮严格 await onsaveManual 返回成功后再重置，异常设置 manualErrorMsg", () => {
    const manualSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/ManualStudioView.svelte"), "utf8");
    const tabSrc = readPracticeSource();

    expect(manualSrc).toContain("executeSaveAndContinueManual");
    expect(manualSrc).toContain("handleSaveAndContinue");
    expect(manualSrc).toContain('await onsaveManual("published", { syncAppendToNote })');
    expect(manualSrc).not.toMatch(/onsaveManual\("published"[^)]*\);\s*mStem\s*=\s*""/);

    expect(tabSrc).toContain("async function saveManual(targetStatus?: QuestionLifecycleStatus, opts?: { syncAppendToNote?: boolean }): Promise<boolean>");
    expect(tabSrc).toContain("manualErrorMsg = errText;");
    expect(tabSrc).toContain("onsaveManual={(st, opts) => saveManual(st, opts)}");
  });

  it("3. 错题本 5 维筛选条件与「清空筛选」端到端回归：筛选无结果后一键复位恢复全部错题", () => {
    const qMap = new Map<string, Question>([
      ["q-1", { id: "q-1", type: "single", stem: "题1", options: ["A", "B"], answer: "A", kp: "代数/方程", userTags: ["mock-1"], rootId: "doc-1", hash: "h1" }],
      ["q-2", { id: "q-2", type: "single", stem: "题2", options: ["A", "B"], answer: "A", kp: "几何/圆", userTags: ["star"], rootId: "doc-2", hash: "h2" }],
    ]);
    const wrongQueue = [
      { qid: "q-1", wrongCount: 1, lastWrongAt: 100 },
      { qid: "q-2", wrongCount: 4, lastWrongAt: 200 },
    ];
    const reasonOf = (qid: string) => (qid === "q-1" ? "careless" : "unknown");

    // 组合全部 5 维条件筛选至 0 条命中
    const activeCriteria = {
      reasonFilter: "trap" as const,
      filterStubborn: true,
      kpFilter: "代数",
      tagFilter: "mock-1",
      docFilter: "doc-1",
      sortMode: "default" as const,
    };
    expect(hasActiveWrongbookFilters(activeCriteria)).toBe(true);
    const emptyFiltered = filterAndSortWrongQueue(wrongQueue, qMap, reasonOf, activeCriteria);
    expect(emptyFiltered).toHaveLength(0);

    // 一键清空全部 5 维筛选条件后恢复全部 2 条错题
    const defaults = createDefaultWrongbookFilterState();
    expect(hasActiveWrongbookFilters(defaults)).toBe(false);
    const restored = filterAndSortWrongQueue(wrongQueue, qMap, reasonOf, {
      ...defaults,
      sortMode: "default",
    });
    expect(restored.map((x) => x.qid)).toEqual(["q-1", "q-2"]);

    // 确认 WrongbookStudioView 工具栏与空状态卡片均有清空筛选按钮
    const wbSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/WrongbookStudioView.svelte"), "utf8");
    expect(wbSrc).toContain("hasActiveWbFilters");
    expect(wbSrc).toContain("clearAllWbFilters");
    expect((wbSrc.match(/清空筛选/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(wbSrc).toContain('class="lv-empty"');
  });
});
