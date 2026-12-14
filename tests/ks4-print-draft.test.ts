import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MockService } from "../src/domain/mockService";
import { StorageGateway } from "../src/storage/storageGateway";
import { assemble, MockSession, type Blueprint, type MockRunSnapshot } from "../src/core/mock";
import { scratchpadForRun } from "../src/core/scratchpad";
import { makeQuestion } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";
import type { StorageAdapter } from "../src/core/attemptLog";
import type { IHostBridge } from "../src/bridge/hostBridge";
import {
  DEFAULT_PRINT_LAYOUT_PREFS,
  defaultPrintLayoutPrefs,
  loadPrintLayoutPrefs,
  savePrintLayoutPrefs,
} from "../src/ui/practice/services/printPaperService";
import { buildMockPaperForBlueprint } from "../src/ui/mock/printMockPaper";
import { buildCompactQuestionSheetPro } from "../src/core/printPro";

// KS4：保存打印偏好 + 按场次隔离草稿纸。
// 旧行为（本文件负向用例覆盖）：更早场次的延迟保存会覆盖新场次并把上场草稿带回来；
// 打印设置随改随存，取消关闭也改原设置；工坊没有独立重置，重置型动作会连带改题/改分。

const q = (id: string): Question => ({
  ...makeQuestion({ type: "single", stem: `题${id}`, options: ["1", "2", "3", "4"], answer: "A" }),
  id,
  sourceKind: "mock" as const,
  kp: "判断推理",
});

const bank: Question[] = Array.from({ length: 8 }, (_, i) => q(`k${i + 1}`));

const bp: Blueprint = {
  id: "bp-ks4",
  name: "KS4 场次隔离",
  durationS: 1800,
  passLine: 60,
  shuffleOptions: false,
  sectionTimed: false,
  sections: [{ name: "判断推理", count: 8, scoreEach: 2, source: "mixed", types: [] }],
};

function runSnapshot(runId: string, startedAt: number, draft?: string): MockRunSnapshot {
  const r = assemble(bp, bank, () => 0);
  const session = new MockSession(bp, r.paper, { sectionOf: r.sectionOf, scoreOf: r.scoreOf }, startedAt);
  session.setAnswer("k1", "A", startedAt + 1000);
  const snap = JSON.parse(JSON.stringify(session.toSnapshot(runId, startedAt + 2000))) as MockRunSnapshot;
  if (draft) {
    snap.scratchpad = { runId, startedAt, store: { k1: draft }, sharedText: "", mode: "per_question" };
  }
  return snap;
}

function memoryStorage() {
  const map = new Map<string, unknown>();
  const adapter: StorageAdapter = {
    async load(key: string) {
      const value = map.get(key);
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    },
    async save(key: string, value: unknown) {
      map.set(key, JSON.parse(JSON.stringify(value)));
    },
  };
  return { map, adapter };
}

function makeService(adapter: StorageAdapter) {
  return new MockService({
    bridge: { createDocWithMd: async () => "doc-1", appendBlock: async () => ["b-1"] } as unknown as IHostBridge,
    storage: new StorageGateway(adapter),
    assertStorageWritable: () => {},
    ensureDoc: async () => "doc-1",
  });
}

function fakeLocalStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
  return { map, storage };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KS4 按场次隔离草稿纸", () => {
  it("同一场退出重进：草稿随快照保存并按 runId + 开考时刻恢复（正）", async () => {
    const { adapter } = memoryStorage();
    const service = makeService(adapter);
    const snap = runSnapshot("r-same", 1_000_000, "同场草稿：x²-5x+6=0");
    await service.saveMockRun(snap);

    const disk = (await service.loadMockRun())!;
    expect(disk.runId).toBe("r-same");
    const restored = scratchpadForRun(disk, { runId: disk.runId, startedAt: disk.startedAt });
    expect(restored?.store.k1).toBe("同场草稿：x²-5x+6=0");
    expect(restored?.mode).toBe("per_question");
  });

  it("新场次为空：更早场次的延迟保存被拒绝，不把上场草稿写回新场（负）", async () => {
    const { adapter } = memoryStorage();
    const service = makeService(adapter);
    const oldRun = runSnapshot("r-old", 1_000_000, "上场草稿：125×8=1000");
    const newRun = runSnapshot("r-new", 2_000_000);

    await service.saveMockRun(oldRun); // 上一场
    await service.saveMockRun(newRun); // 用户已开新场
    await expect(service.saveMockRun(oldRun)).rejects.toThrow(/更新场次/); // 旧标签页延迟回包

    const disk = (await service.loadMockRun())!;
    expect(disk.runId).toBe("r-new");
    expect(disk.startedAt).toBe(2_000_000);
    // 新场没有草稿；旧场草稿不能借道串回来。
    expect(disk.scratchpad).toBeUndefined();
    expect(scratchpadForRun(oldRun, { runId: "r-new", startedAt: 2_000_000 })).toBeNull();
  });

  it("旧快照没有内层归属字段时按顶层 runId/开考时刻兜底；不同场次一律为空（负）", () => {
    const legacy = runSnapshot("r-legacy", 3_000_000, "旧版草稿");
    delete (legacy.scratchpad as { runId?: string; startedAt?: number }).runId;
    delete (legacy.scratchpad as { runId?: string; startedAt?: number }).startedAt;

    expect(scratchpadForRun(legacy, { runId: "r-legacy", startedAt: 3_000_000 })?.store.k1).toBe("旧版草稿");
    expect(scratchpadForRun(legacy, { runId: "r-other", startedAt: 3_000_000 })).toBeNull();
    expect(scratchpadForRun(legacy, { runId: "r-legacy", startedAt: 3_000_001 })).toBeNull();
  });

  it("界面接线：开新场清旧快照与恢复卡，离场刷新恢复卡，草稿快照带场次归属", () => {
    const src = readFileSync(resolve(process.cwd(), "src/ui/mock/MockTab.svelte"), "utf8");
    const start = src.match(/async function startExam\(\)[\s\S]*?\n\s{4}\}/);
    expect(start).not.toBeNull();
    expect(start![0]).toContain("resumable = null;");
    expect(start![0]).toContain("await app.clearMockRun();");
    expect(start![0]).toContain("scratchpadRunId = runId;");

    expect(src).toMatch(/onExit: async \(\) => \{[\s\S]*?const latest = app \? await app\.loadMockRun\(\) : null;[\s\S]*?resumable = latest && !latest\.finishedAt \? latest : null;/);
    expect(src).toMatch(/snap\.scratchpad = \{\s*runId,\s*startedAt: session\.state\.startedAt,/);
    expect(src).toMatch(/const restoredScratchpad = scratchpadForRun\(snap, \{ runId: snap\.runId, startedAt: snap\.startedAt \}\);/);
    expect(src).toMatch(/scratchpadStore = \{\};\s*scratchpadShared = "";\s*scratchpadMode = "per_question";\s*scratchpadRunId = "";/);
  });
});

describe("KS4 保存/重置打印偏好", () => {
  it("保存后重开沿用：版式与开关完整回读（正）", () => {
    const { storage } = fakeLocalStorage();
    vi.stubGlobal("localStorage", storage);

    savePrintLayoutPrefs({
      columns: "double",
      fontSizeMode: "large",
      showSealLine: false,
      showStudentInfoBar: true,
      showScoreGrid: false,
      showPerQuestionScoreBox: false,
      showExamNotice: false,
      appendSolutionsAtEnd: true,
      shortAnswerSpaceCm: 9,
      autoGroupSections: false,
    });
    expect(loadPrintLayoutPrefs()).toMatchObject({
      columns: "double",
      fontSizeMode: "large",
      showSealLine: false,
      showStudentInfoBar: true,
      showScoreGrid: false,
      showPerQuestionScoreBox: false,
      showExamNotice: false,
      appendSolutionsAtEnd: true,
      shortAnswerSpaceCm: 9,
      autoGroupSections: false,
    });
    // 非法值回落到默认，不污染已保存的合法字段
    savePrintLayoutPrefs({ shortAnswerSpaceCm: 99, columns: "triple" as never });
    expect(loadPrintLayoutPrefs()).toMatchObject({ shortAnswerSpaceCm: 15, columns: "single" });
  });

  it("取消不改原设置：工坊不再随改随存，只有显式提交才落盘（负）", () => {
    const { storage } = fakeLocalStorage();
    vi.stubGlobal("localStorage", storage);
    savePrintLayoutPrefs({ columns: "single", fontSizeMode: "standard", shortAnswerSpaceCm: 5 });

    // 模拟用户只改了草稿后点取消：不调用 commit，存储必须保持原设置。
    const draft = { ...loadPrintLayoutPrefs(), columns: "double" as const, fontSizeMode: "large" as const, shortAnswerSpaceCm: 12 };
    expect(loadPrintLayoutPrefs()).toMatchObject({ columns: "single", fontSizeMode: "standard", shortAnswerSpaceCm: 5 });
    expect(draft.columns).toBe("double");

    const src = readFileSync(resolve(process.cwd(), "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    expect(src).not.toMatch(/\$effect\(\(\) => \{\s*if \(open\) \{\s*(save|commit)PrintLayoutPrefs\(/);
    expect(src).toContain('data-testid="print-prefs-save"');
    expect(src).toContain('data-testid="print-prefs-reset"');
    const saveHandler = src.match(/function handleSavePrintPrefs\(\)\s*\{[\s\S]*?\n\s{2}\}/);
    expect(saveHandler?.[0]).toContain("persistPrintPrefs()");
    expect(src).toMatch(/function handleDirectPrint\(\)\s*\{\s*if \(!previewHtml\) return;\s*persistPrintPrefs\(\);/);
  });

  it("重置只换版式，不改当前试题与评分（正 + 负）", () => {
    const built = buildMockPaperForBlueprint(bp, bank);
    expect(built.totalQuestions).toBe(8);
    expect(built.totalScore).toBe(16);

    const custom = { ...defaultPrintLayoutPrefs(), columns: "double" as const, fontSizeMode: "compact" as const, showScoreGrid: false, shortAnswerSpaceCm: 2 };
    const reset = defaultPrintLayoutPrefs();
    const options = (p: typeof custom) => ({
      paperSize: p.paperSize,
      columns: p.columns,
      fontSizeMode: p.fontSizeMode,
      showScoreGrid: p.showScoreGrid,
      showPerQuestionScoreBox: p.showPerQuestionScoreBox,
      showExamNotice: p.showExamNotice,
      appendSolutionsAtEnd: p.appendSolutionsAtEnd,
      shortAnswerSpaceCm: p.shortAnswerSpaceCm,
      showSealLine: p.showSealLine,
      autoGroupSections: p.autoGroupSections,
    });

    const before = buildCompactQuestionSheetPro(bp.name, built.paper, options(custom));
    const after = buildCompactQuestionSheetPro(bp.name, built.paper, options(reset));
    // 题目数量与总分不受重置影响
    expect((before.match(/class="q-no"/g) ?? []).length).toBe(8);
    expect((after.match(/class="q-no"/g) ?? []).length).toBe(8);
    expect(before).toContain("共 8 题");
    expect(after).toContain("共 8 题");
    expect(before).toContain("共 16 分");
    expect(after).toContain("共 16 分");
    // 但版式确实回到默认（单栏/标准字号），说明重置生效
    expect(after).not.toBe(before);
    expect(after).toContain("section.questions { column-count: 1; }");
    expect(before).toContain("section.questions { column-count: 2;");
    expect(DEFAULT_PRINT_LAYOUT_PREFS).toMatchObject({ columns: "single", showScoreGrid: true, shortAnswerSpaceCm: 5 });

    const src = readFileSync(resolve(process.cwd(), "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    const resetHandler = src.match(/function resetPrintPrefs\(\)\s*\{[\s\S]*?\n\s{2}\}/);
    expect(resetHandler).not.toBeNull();
    expect(resetHandler![0]).not.toMatch(/activeQuestions\s*=/);
    expect(resetHandler![0]).not.toMatch(/\bscore\s*=/);
    expect(resetHandler![0]).toContain("defaultPrintLayoutPrefs()");
  });

  it("桌面预览与手机入口都能完成保存/重置（接线）", () => {
    const mockSrc = readFileSync(resolve(process.cwd(), "src/ui/mock/MockTab.svelte"), "utf8");
    // 手机入口：更多工具 → 打印工具条 → 组卷排版工坊
    expect(mockSrc).toContain('class="lv-btn sm lv-btn--ghost lv-mock-mobile-tools-toggle"');
    expect(mockSrc).toContain('id="lv-mock-desktop-toolbar"');
    expect(mockSrc).toMatch(/onclick=\{openMockAssemble\}[\s\S]*?组卷排版工坊/);
    // 工坊底部操作栏同时给桌面和手机（390 宽自动换行），保存/重置不藏在仅桌面元素里
    const modalSrc = readFileSync(resolve(process.cwd(), "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    const footer = modalSrc.match(/底部核心行动栏[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
    expect(footer).not.toBeNull();
    expect(footer![0]).toContain('data-testid="print-prefs-save"');
    expect(footer![0]).toContain('data-testid="print-prefs-reset"');
    expect(modalSrc).toContain("paperFormat === 'interactive' ? 'auto' : 'none'");
    // 390×844：模态全屏 + 主体纵向排布，预览区仍可滚动
    expect(modalSrc).toMatch(/@media \(max-width: 840px\)[\s\S]*?\.lv-assemble-body \{\s*flex-direction: column !important;/);
  });
});
