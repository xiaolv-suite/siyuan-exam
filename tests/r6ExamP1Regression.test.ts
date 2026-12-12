// r6 定向回归（Gemini v2026.12.14 r5 终审 P1 #2 / #3）
// #2 3.9 V2 背诵自评回写：卡片映射反查失败/为空时不得静默跳过；
// #3 考前急救：UI 必须透传 examDate，daysLeft=-1 不得误判临考。
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import type { AppHost } from "../src/domain/appContext";
import { pickDrillQuestions } from "../src/ui/practice/services/drillLauncherService";
import { createEmergencyCramSessionSpec } from "../src/domain/examEmergencyCramService";
import { extractCramCandidates } from "../src/core/cramScheduler";
import type { CramSessionSpec } from "../src/core/cramScheduler";
import type { ExamApp } from "../src/app";
import type { Question, WrongItem } from "../src/core/types";
import { PENDING_RATING_KEY } from "../src/constants";
import { FlashcardStudySessionError } from "../src/core/flashcardSession";

const ROOT = path.resolve(import.meta.dirname, "..");
const NOW = new Date("2026-12-15T10:00:00+08:00").getTime();
const BLOCK = "20260101120000-aaaaaaa";

function question(id: string): Question {
  return {
    id,
    type: "single",
    stem: `题目 ${id}`,
    options: ["A", "B", "C", "D"],
    answer: "A",
    score: 1,
    origin: "manual",
    hash: `hash-${id}`,
  };
}

function makeBridgeApp(
  getCardIDsByBlockIDs: () => Promise<Map<string, string>>,
  review: () => Promise<void> = async () => undefined,
) {
  const aux = new Map<string, unknown>();
  const reviewRiffCard = vi.fn(review);
  const app = {
    kernelOnline: true,
    deps: { now: () => NOW },
    attempts: { all: () => [] },
    recordAttempt: vi.fn(),
    loadAux: async (key: string) => aux.get(key),
    saveAux: async (key: string, value: unknown) => {
      aux.set(key, value);
    },
    bridge: {
      getRiffDecks: async () => [{ id: "deck-1", name: "小驴考试/公考" }],
      createRiffDeck: async () => "deck-1",
      getCardIDsByBlockIDs,
      reviewRiffCard,
    },
  } as unknown as AppHost;
  return { svc: new CardBridgeService(app), aux, reviewRiffCard };
}

describe("r6 P1#2：3.9 V2 背诵自评回写不静默失效", () => {
  afterEach(() => vi.restoreAllMocks());

  it("正：能查到卡时正常写回 rating（recorded）", async () => {
    const { svc, reviewRiffCard } = makeBridgeApp(async () => new Map([[BLOCK, "c-1"]]));
    const outcome = await svc.reciteAnswer("公考", { ...question("q-1"), blockId: BLOCK }, 3, "s-ok");
    expect(outcome.outcome).toBe("recorded");
    expect(reviewRiffCard).toHaveBeenCalledWith("c-1", "deck-1", 3);
  });

  it("负：卡片映射反查失败时按可重试失败上报，绝不当作已写回/未转卡静默跳过", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { svc, aux, reviewRiffCard } = makeBridgeApp(async () => {
      throw new Error("queryCards unavailable");
    });

    const outcome = await svc.reciteAnswer("公考", { ...question("q-stuck"), blockId: BLOCK }, 3, "s-fail");

    // 关键：不能谎报成功，也不能落入「未转卡」终态把失败吞掉。
    expect(outcome.outcome).not.toBe("recorded");
    expect(outcome.outcome).not.toBe("not-a-card");
    expect(outcome.outcome).toBe("failed");
    expect(outcome.terminal).toBe(false);
    expect(outcome.canRetry).toBe(true);
    expect(reviewRiffCard).not.toHaveBeenCalled();
    // 待确认队列保留本次评级，便于恢复后重写。
    expect(aux.get(PENDING_RATING_KEY)).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  it("负：空 Map 不静默当成功——确无卡时如实标为「未转卡」，不调用评级写回", async () => {
    const { svc, reviewRiffCard } = makeBridgeApp(async () => new Map());
    const outcome = await svc.reciteAnswer("公考", { ...question("q-nocard"), blockId: BLOCK }, 4, "s-empty");
    expect(outcome.outcome).not.toBe("recorded");
    expect(outcome.outcome).toBe("not-a-card");
    expect(reviewRiffCard).not.toHaveBeenCalled();
  });

  it("负：V2 学习会话被内核拒绝时按可重试失败上报，提示中文（不出现英文裸错）", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { svc } = makeBridgeApp(async () => new Map([[BLOCK, "c-session"]]), async () => {
      throw new FlashcardStudySessionError(
        "3.9 内核未能建立本次闪卡复习会话；本次自评已记录但未写回复习计划，可稍后重试。",
      );
    });

    const outcome = await svc.reciteAnswer("公考", { ...question("q-session"), blockId: BLOCK }, 3, "s-session");

    expect(outcome.outcome).toBe("failed");
    expect(outcome.terminal).toBe(false);
    expect(outcome.canRetry).toBe(true);
    expect(outcome.note).toContain("复习会话");
    expect(outcome.note).not.toMatch(/requires a study session/i);
  });
});

describe("r6 P1#3：考前急救 examDate 透传与 daysLeft=-1 防误判", () => {
  const stuck: WrongItem = {
    qid: "q-stuck",
    firstWrongAt: 1,
    lastWrongAt: 2,
    wrongCount: 2,
    streakCorrect: 0,
    reason: "unknown",
    myAnswer: "B",
  };

  function makeCramApp(seen: CramSessionSpec[]) {
    return {
      emergencyCramDrill: (qs: Question[], opts: { examDate?: string; maxQuestions?: number }) => {
        const spec = createEmergencyCramSessionSpec(
          qs,
          { ...opts, nowMs: NOW },
          {
            wrongItems: () => [stuck],
            wrongReasons: () => new Map([["q-stuck", "unknown"]]),
            archivedQids: () => new Set<string>(),
          },
        );
        seen.push(spec);
        return spec;
      },
      cramDrill: vi.fn(() => []),
      attempts: { all: () => [] },
    } as unknown as ExamApp;
  }

  it("传入 examDate 后 urgency=emergency / daysLeft=5；未传时保持 none / -1", () => {
    const seen: CramSessionSpec[] = [];
    const app = makeCramApp(seen);

    const near = pickDrillQuestions({
      app,
      questions: [question("q-stuck")],
      mode: "cram",
      sessionSeed: "seed-cram",
      examDate: "2026-12-20",
    });
    expect(seen[0].urgency.level).toBe("emergency");
    expect(seen[0].urgency.daysLeft).toBe(5);
    expect(seen[0].urgency.compressionFactor).toBe(0.35);
    expect(near.picked.map((q) => q.id)).toEqual(["q-stuck"]);

    const none = pickDrillQuestions({
      app,
      questions: [question("q-stuck")],
      mode: "cram",
      sessionSeed: "seed-cram",
    });
    expect(seen[1].urgency.level).toBe("none");
    expect(seen[1].urgency.daysLeft).toBe(-1);
    expect(none.picked.map((q) => q.id)).toEqual(["q-stuck"]);
  });

  it("daysLeft=-1 时不再误加 +15 临考加权（与常规长线同分）", () => {
    const q = question("q-stuck");
    const scoreFor = (daysLeft: number) =>
      extractCramCandidates({ allQuestions: [q], wrongItems: [stuck], daysLeft })[0].score;

    expect(scoreFor(-1)).toBe(scoreFor(30));
    expect(scoreFor(0)).toBe(scoreFor(30) + 15);
    expect(scoreFor(5)).toBe(scoreFor(30) + 15);
    expect(scoreFor(8)).toBe(scoreFor(30));
  });

  it("PracticeTab.startDrill 调用 pickDrillQuestions 时显式传入设置里的 examDate（防复发）", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const start = src.indexOf("async function startDrill(");
    const end = src.indexOf("async function startWrongFor", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const slice = src.slice(start, end);
    expect(slice).toContain("pickDrillQuestions({");
    expect(slice).toMatch(/examDate:\s*String\(plugin\.settingUtils\?\.get\?\.\("examDate"\)/);
  });
});
