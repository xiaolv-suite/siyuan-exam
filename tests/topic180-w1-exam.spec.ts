import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Question } from "../src/core/types";
import {
    MAX_CHOICE_OPTIONS,
    findNearDuplicate,
    findNearDuplicates,
    isChoiceOptionCountAllowed,
    resolveDedupAction,
} from "../src/core/questionDedup";
import {
    buildAssemblePaperSnapshot,
    detectPaperWarnings,
    normalizePaperQuestionScore,
    persistPaperSnapshot,
    pickSwapCandidate,
    recordQuestionExposure,
    readRecentExposureIds,
    PAPER_SNAPSHOT_STORAGE_KEY,
} from "../src/core/paperAssembleKit";
import { lintQuestion } from "../src/core/questionLinter";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const mkQ = (id: string, over: Partial<Question> = {}): Question => ({
    id,
    type: "single",
    stem: `这是一道关于控制系统稳定性的典型选择题 ${id}`,
    options: ["选项甲", "选项乙", "选项丙", "选项丁"],
    answer: "A",
    analysis: "解析",
    kp: "自动控制/稳定性",
    difficulty: 3,
    score: 1,
    origin: "manual",
    hash: `hash-${id}`,
    ...over,
});

describe("topic#180 W1 · 考试统一近似重复检查（Manual/Import/AI 同口径）", () => {
    it("findNearDuplicate 命中高相似题干（≥0.78）并返回原题，不相关题不命中", () => {
        const existing = [
            mkQ("q-1", { stem: "在闭环控制系统中，增大开环增益通常会带来什么影响？" }),
            mkQ("q-2", { stem: "会计要素中，资产的定义是什么？" }),
        ];
        const hit = findNearDuplicate({ stem: "在闭环控制系统中，增大开环增益通常会带来什么影响？" }, existing);
        expect(hit).not.toBeNull();
        expect(hit!.existing.id).toBe("q-1");
        expect(hit!.similarity).toBeGreaterThanOrEqual(0.78);

        expect(findNearDuplicate({ stem: "判断下列反应属于氧化反应还是还原反应？" }, existing)).toBeNull();
        expect(findNearDuplicate({ stem: "短" }, existing)).toBeNull();
    });

    it("findNearDuplicates 批量命中 + resolveDedupAction 映射 skip/coexist/overwrite", () => {
        const existing = [mkQ("q-1", { stem: "在闭环控制系统中，增大开环增益通常会带来什么影响？" })];
        const candidates = [
            mkQ("c-1", { stem: "在闭环控制系统中，增大开环增益通常会带来什么影响？" }),
            mkQ("c-2", { stem: "会计要素中，资产的定义是什么？" }),
        ];
        const hits = findNearDuplicates(candidates, existing);
        expect(hits).toHaveLength(1);
        expect(hits[0]).toMatchObject({ questionId: "c-1", existingId: "q-1" });

        expect(resolveDedupAction("skip", true)).toBe("skip");
        expect(resolveDedupAction("overwrite", true)).toBe("overwrite");
        expect(resolveDedupAction("coexist", true)).toBe("coexist");
        expect(resolveDedupAction("skip", false)).toBe("coexist");
    });

    it("选项上限对齐 A–J（最多 10 项）：5–10 项不再被质检判为异常，>10 项仍报 TOO_MANY_OPTIONS", () => {
        expect(MAX_CHOICE_OPTIONS).toBe(10);
        expect(isChoiceOptionCountAllowed(4)).toBe(true);
        expect(isChoiceOptionCountAllowed(6)).toBe(true);
        expect(isChoiceOptionCountAllowed(10)).toBe(true);
        expect(isChoiceOptionCountAllowed(11)).toBe(false);

        const five = mkQ("q-five", { options: ["A", "B", "C", "D", "E"], answer: "E" });
        expect(lintQuestion(five).issues.some((i) => i.code === "TOO_MANY_OPTIONS")).toBe(false);

        const ten = mkQ("q-ten", { options: Array.from({ length: 10 }, (_, i) => `选项${i + 1}`), answer: "J" });
        expect(lintQuestion(ten).issues.some((i) => i.code === "TOO_MANY_OPTIONS")).toBe(false);

        const eleven = mkQ("q-eleven", { options: Array.from({ length: 11 }, (_, i) => `选项${i + 1}`), answer: "A" });
        expect(lintQuestion(eleven).issues.some((i) => i.code === "TOO_MANY_OPTIONS")).toBe(true);
    });

    it("Manual/Import/AiStudio 统一复用 questionDedup，ImportReviewPanel 阈值改用 MAX_CHOICE_OPTIONS", () => {
        const manual = read("src/ui/practice/ManualStudioView.svelte");
        expect(manual).toContain("findNearDuplicate");
        expect(manual).toContain("manual-dedupe-coexist");
        expect(manual).toContain("manual-dedupe-skip");
        expect(manual).toContain("manual-dedupe-overwrite");
        expect(manual).not.toContain("computeStemSimilarity");

        const importHost = read("src/chunks/StudioImportHost.svelte");
        expect(importHost).toContain("findNearDuplicates");
        expect(importHost).toContain("applyNearDuplicatePolicy");
        expect(importHost).toContain("nearDuplicates");

        const aiHost = read("src/chunks/StudioAiHost.svelte");
        expect(aiHost).toContain("findNearDuplicate");
        expect(aiHost).toContain("aiDupStrategy");
        const aiView = read("src/ui/practice/AiStudioView.svelte");
        expect(aiView).toContain("ai-dedupe-strategy");
        expect(aiView).toContain("ai-near-dupe-chip");

        const panel = read("src/ui/practice/ImportReviewPanel.svelte");
        expect(panel).toContain("MAX_CHOICE_OPTIONS");
        expect(panel).not.toContain("(q.options?.length ?? 0) > 4");
        expect(panel).toContain("import-near-dupe-chip");
    });
});

describe("topic#180 W1 · 考试组卷工坊微调纯函数", () => {
    it("pickSwapCandidate：同题型 → 优先同知识点 → 难度最接近，且排除已在卷题目", () => {
        const current = mkQ("cur", { kp: "数学/函数", difficulty: 4 });
        const pool = [
            current,
            mkQ("active", { kp: "数学/函数", difficulty: 4 }),
            mkQ("other-type", { type: "multiple", kp: "数学/函数", difficulty: 4 }),
            mkQ("same-kp-d3", { kp: "数学/函数", difficulty: 3 }),
            mkQ("same-kp-d4", { kp: "数学/函数", difficulty: 4 }),
            mkQ("other-kp-d4", { kp: "物理/力学", difficulty: 4 }),
        ];
        const res = pickSwapCandidate(current, pool, ["cur", "active"], { cursor: 0 });
        expect(res).not.toBeNull();
        expect(res!.candidate.type).toBe("single");
        expect(res!.sameKp).toBe(true);
        expect(res!.difficultyDelta).toBe(0);
        expect(["same-kp-d3", "same-kp-d4"]).toContain(res!.candidate.id);
        expect(res!.candidate.id).not.toBe("active");

        // 无同知识点时回退同题型，并按难度最接近选择
        const onlyType = [mkQ("far", { kp: "物理/力学", difficulty: 1 }), mkQ("near", { kp: "化学/平衡", difficulty: 5 })];
        const fallback = pickSwapCandidate(current, onlyType, [], { cursor: 0 });
        expect(fallback?.candidate.id).toBe("near");
        expect(fallback?.sameKp).toBe(false);
        expect(fallback?.difficultyDelta).toBe(1);
    });

    it("normalizePaperQuestionScore：合法区间 0.5–100 保留两位小数，非法回退原值", () => {
        expect(normalizePaperQuestionScore("2.5", 1)).toBe(2.5);
        expect(normalizePaperQuestionScore("0", 3)).toBe(3);
        expect(normalizePaperQuestionScore("-5", 3)).toBe(3);
        expect(normalizePaperQuestionScore("abc", 3)).toBe(3);
        expect(normalizePaperQuestionScore("999", 1)).toBe(100);
        expect(normalizePaperQuestionScore("0.1", 1)).toBe(0.5);
        expect(normalizePaperQuestionScore("1.236", 1)).toBe(1.24);
    });

    it("detectPaperWarnings：卷内重复题（同哈希/同题干）与最近练过曝光均可告警", () => {
        const q1 = mkQ("q-1", { stem: "相同的题干内容用于重复检测", hash: "h-dup" });
        const q2 = mkQ("q-2", { stem: "相同的题干内容用于重复检测", hash: "h-dup" });
        const q3 = mkQ("q-3", { stem: "另一道完全不同的题目内容", hash: "h-other" });
        const warnings = detectPaperWarnings([q1, q2, q3], ["q-3"]);
        expect(warnings.find((w) => w.index === 0)?.kind).toBe("duplicate");
        expect(warnings.find((w) => w.index === 1)?.kind).toBe("duplicate");
        expect(warnings.find((w) => w.index === 2)?.kind).toBe("recent");
        expect(warnings.find((w) => w.index === 2)?.message).toContain("最近练过");
    });

    it("buildAssemblePaperSnapshot 复用 paperSnapshot 引擎，persist/recordExposure 写本地存储并读回", () => {
        const qs = [
            mkQ("q-1", { score: 2 }),
            mkQ("q-2", { type: "multiple", options: ["A", "B", "C", "D", "E"], answer: "AB", score: 3.5, kp: "数学/函数" }),
        ];
        const snap = buildAssemblePaperSnapshot({ title: "测试卷", paperNo: "EXAM-1", questions: qs, createdAt: 1_800_000_000_000 });
        expect(snap.title).toBe("测试卷");
        expect(snap.questionCount).toBe(2);
        expect(snap.totalScore).toBe(5.5);
        expect(snap.contentFingerprint).toBeTruthy();
        expect(snap.items.map((it) => [it.qid, it.score])).toEqual([["q-1", 2], ["q-2", 3.5]]);

        const mem = new Map<string, string>();
        const storage = {
            getItem: (k: string) => mem.get(k) ?? null,
            setItem: (k: string, v: string) => { mem.set(k, v); },
        };
        const saved = persistPaperSnapshot(snap, storage as any);
        expect(saved[0]?.paperId).toBe(snap.paperId);
        expect(saved[0]?.contentFingerprint).toBe(snap.contentFingerprint);
        expect(mem.get(PAPER_SNAPSHOT_STORAGE_KEY)).toContain(snap.paperId);

        recordQuestionExposure(["q-1", "q-2"], 1_800_000_000_000, storage as any);
        expect(readRecentExposureIds(storage as any, 86_400_000, 1_800_000_000_000 + 1000).sort()).toEqual(["q-1", "q-2"]);
        expect(readRecentExposureIds(storage as any, 86_400_000, 1_800_000_000_000 + 2 * 86_400_000)).toEqual([]);
    });

    it("组卷工坊界面：换一题/行内分值/重复+曝光警告/保存试卷快照均已接线并传递题池", () => {
        const modal = read("src/ui/practice/PaperAssembleModal.svelte");
        expect(modal).toContain("pickSwapCandidate");
        expect(modal).toContain("paper-swap-");
        expect(modal).toContain("paper-score-");
        expect(modal).toContain("paper-warning-");
        expect(modal).toContain("paper-save-snapshot-btn");
        expect(modal).toContain("buildAssemblePaperSnapshot");
        expect(modal).toContain("persistPaperSnapshot");
        expect(modal).toContain("detectPaperWarnings");
        const practice = read("src/ui/practice/PracticeTab.svelte");
        expect(practice).toContain("candidates: questions");
        const mock = read("src/ui/mock/MockTab.svelte");
        expect(mock).toContain("candidates: questions");
    });
});
