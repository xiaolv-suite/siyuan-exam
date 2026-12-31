import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isImeComposing } from '../src/libs/core/lv-ime';
import { handleNumericAnswerKeydown } from '../src/ui/practice/services/practiceKeyboardService';

/**
 * IME 合成期守卫契约（R18 全生态专项 / R19 固化为回归保护 / T-W2-16 统一共享 helper）：
 * 输入框挂载的 Enter 提交必须在 IME 合成期让路给输入法；
 * 各 View 统一复用 sync-kit 投影的 src/libs/core/lv-ime.ts 共享 isImeComposing，
 * 同时覆盖 isComposing、keyCode 229、which 229 与 key === "Process"。
 * 全局热键流已由 practiceKeyboardService.shouldBlockGlobalHotkeys 的输入目标门控覆盖。
 */
describe('IME Input Guard Contracts (R18/R19/T-W2-16)', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
  const inlineGuard = /(?:e|event)\.isComposing\s*\|\|\s*(?:e|event)\.keyCode === 229/g;
  const inlineCount = (src: string) => (src.match(inlineGuard) || []).length;
  const sharedCount = (src: string) => (src.match(/isImeComposing\(/g) || []).length;

  it('共享 isImeComposing 覆盖 isComposing / keyCode 229 / which 229 / Process 且放行正常事件', () => {
    expect(isImeComposing(null)).toBe(false);
    expect(isImeComposing(undefined)).toBe(false);
    expect(isImeComposing({ key: 'Enter', isComposing: false, keyCode: 13, which: 13 })).toBe(false);
    expect(isImeComposing({ key: 'Enter', isComposing: true, keyCode: 13, which: 13 })).toBe(true);
    expect(isImeComposing({ key: 'Enter', isComposing: false, keyCode: 229 })).toBe(true);
    expect(isImeComposing({ key: 'Enter', isComposing: false, which: 229 })).toBe(true);
    expect(isImeComposing({ key: 'Process', isComposing: false, keyCode: 13 })).toBe(true);
  });

  it('数值题 Enter 提交：合成期（isComposing / keyCode 229 / which 229 / Process）不提交，正常 Enter 才提交', () => {
    for (const event of [
      { key: 'Enter', isComposing: true },
      { key: 'Enter', keyCode: 229 },
      { key: 'Enter', which: 229 },
      { key: 'Process', keyCode: 13 },
    ]) {
      let submitted = 0;
      const handled = handleNumericAnswerKeydown({ ...event, preventDefault() {} } as any, true, () => { submitted += 1; });
      expect(handled, JSON.stringify(event)).toBe(false);
      expect(submitted, JSON.stringify(event)).toBe(0);
    }
    let submitted = 0;
    const handled = handleNumericAnswerKeydown({ key: 'Enter', preventDefault() {} } as any, true, () => { submitted += 1; });
    expect(handled).toBe(true);
    expect(submitted).toBe(1);
  });

  it('各输入框视图统一引用共享 isImeComposing 且不再内联旧守卫', () => {
    const files = [
      'src/ui/practice/ImportStudioView.svelte',
      'src/ui/practice/ManualStudioView.svelte',
      'src/ui/practice/OcclusionEditor.svelte',
      'src/ui/practice/BankManagerView.svelte',
      'src/ui/practice/PracticeSessionView.svelte',
      'src/ui/practice/VariantDrillModal.svelte',
      'src/ui/practice/SocraticGuidanceModal.svelte',
      'src/ui/practice/PdfCropModal.svelte',
      'src/ui/shared/Palette.svelte',
      'src/ui/report/ReportTab.svelte',
    ];
    for (const file of files) {
      const src = read(file);
      expect(sharedCount(src), `${file} must use shared isImeComposing`).toBeGreaterThan(0);
      expect(inlineCount(src), `${file} must not inline old IME guard`).toBe(0);
      expect(src, `${file} imports shared helper`).toContain('@/libs/core/lv-ime');
    }
  });
});
