import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  computePostSaveManualReset,
  createBlankManualFormState,
} from "@/ui/practice/services/manualStudioService";

const ROOT = path.resolve(__dirname, "..");

describe("Round 3 UX regressions: pinAttributes persistence & clearManualFormWithoutConfirm consistency", () => {
  it("1. PracticeTab.svelte 持久化锁定属性偏好 lv-exam/pin-attributes（含 try/catch 安全守卫）", () => {
    const tabSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const manualSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/ManualStudioView.svelte"), "utf8");

    // 读取与双向绑定
    expect(tabSrc).toContain('let pinAttributes = $state(readLocal("lv-exam/pin-attributes") === "1")');
    expect(tabSrc).toContain("bind:pinAttributes");
    expect(manualSrc).toContain("pinAttributes = $bindable(false)");
    expect(manualSrc).toContain("pinAttributes = !pinAttributes");

    // 变更时写回 localStorage("lv-exam/pin-attributes")，且 readLocal/writeLocal 均带 try/catch 守卫
    expect(tabSrc).toMatch(
      /\$effect\(\(\)\s*=>\s*\{\s*writeLocal\("lv-exam\/pin-attributes",\s*pinAttributes\s*\?\s*"1"\s*:\s*"0"\);\s*\}\);/,
    );
    expect(tabSrc).toMatch(/const readLocal = \(key: string\): string \| null => \{\s*try \{ return globalThis\.localStorage\?\.getItem\(key\) \?\? null; \} catch \{ return null; \}/);
    expect(tabSrc).toMatch(/const writeLocal = \(key: string, value: string\): boolean => \{\s*try \{ globalThis\.localStorage\?\.setItem\(key, value\); return true; \} catch \{ return false; \}/);
  });

  it("2. pinAttributes 偏好读写往返与受限存储异常降级验证", () => {
    const store = new Map<string, string>();
    const readSafe = (storage: { getItem: (k: string) => string | null } | undefined, key: string): string | null => {
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    };
    const writeSafe = (storage: { setItem: (k: string, v: string) => void } | undefined, key: string, value: string): boolean => {
      try { storage?.setItem(key, value); return true; } catch { return false; }
    };

    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };

    expect(readSafe(mockStorage, "lv-exam/pin-attributes") === "1").toBe(false);
    expect(writeSafe(mockStorage, "lv-exam/pin-attributes", "1")).toBe(true);
    expect(readSafe(mockStorage, "lv-exam/pin-attributes") === "1").toBe(true);
    expect(writeSafe(mockStorage, "lv-exam/pin-attributes", "0")).toBe(true);
    expect(readSafe(mockStorage, "lv-exam/pin-attributes") === "1").toBe(false);

    const brokenStorage = {
      getItem: () => { throw new DOMException("SecurityError"); },
      setItem: () => { throw new DOMException("QuotaExceededError"); },
    };
    expect(() => readSafe(brokenStorage, "lv-exam/pin-attributes")).not.toThrow();
    expect(readSafe(brokenStorage, "lv-exam/pin-attributes") === "1").toBe(false);
    expect(writeSafe(brokenStorage, "lv-exam/pin-attributes", "1")).toBe(false);
  });

  it("3. 未锁定状态下普通入库 clearManualFormWithoutConfirm 与连录下一题清空字段完全对齐", () => {
    const tabSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const manualSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/ManualStudioView.svelte"), "utf8");

    const fnMatch = tabSrc.match(/function clearManualFormWithoutConfirm\(\)\s*\{[\s\S]*?\n    \}/);
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];

    // 必须同时清空题干/选项/答案/解析/拓展及元字段（mKp/mSecondaryKps/mPrerequisites/mSource/mGroup）
    for (const assignment of [
      "mStem = b.stem",
      "mOptions = b.options",
      "mAnswer = b.answer",
      "mAnalysis = b.analysis",
      "mExpansion = b.expansion",
      "mKp = b.kp",
      "mSecondaryKps = b.secondaryKps",
      "mPrerequisites = b.prerequisites",
      "mSource = b.source",
      "mGroup = b.group",
      "mSourceBlockId = \"\"",
      "mFamily = undefined",
    ]) {
      expect(fnBody).toContain(assignment);
    }

    // createBlankManualFormState 与 computePostSaveManualReset(..., false) 对齐
    const blank = createBlankManualFormState();
    const unpinnedReset = computePostSaveManualReset("single", false);
    expect(unpinnedReset.clearUnpinnedMeta).toBe(true);
    expect(blank.stem).toBe(unpinnedReset.stem);
    expect(blank.options).toEqual(unpinnedReset.options);
    expect(blank.answer).toBe(unpinnedReset.answer);
    expect(blank.analysis).toBe(unpinnedReset.analysis);
    expect(blank.expansion).toBe(unpinnedReset.expansion);
    expect(blank.kp).toBe("");
    expect(blank.secondaryKps).toBe("");
    expect(blank.prerequisites).toBe("");
    expect(blank.source).toBe("");
    expect(blank.group).toBe("");

    // 连录路径同样清空相同元字段
    expect(manualSrc).toContain("if (reset.clearUnpinnedMeta)");
    expect(manualSrc).toContain('mKp = "";');
    expect(manualSrc).toContain('mSource = "";');
    expect(manualSrc).toContain('mGroup = "";');
  });
});
