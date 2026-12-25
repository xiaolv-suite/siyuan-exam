// ============================================================
// 组卷工坊微调纯函数（2026.12.43 W1）：
// - 就地换一题：同题型，优先同知识点，再按难度最接近；排除已在卷题目
// - 行内改分值：合法正数（0.5–100，保留最多 2 位小数）
// - 重复/最近练过曝光警告
// - 保存试卷快照：复用 core/paperSnapshot.createPaperSnapshot
// ============================================================
import type { Question } from "./types";
import type { Blueprint, BlueprintSection } from "./mock";
import { computeStemSimilarity } from "./textDiff";
import { createPaperSnapshot, type PaperSnapshot } from "./paperSnapshot";
import { newPaperId } from "./ids";

export const PAPER_SCORE_MIN = 0.5;
export const PAPER_SCORE_MAX = 100;

function normalizedStem(stem: string): string {
  return String(stem ?? "").replace(/\s+/g, "").toLowerCase();
}

export function normalizePaperQuestionScore(raw: unknown, fallback = 1): number {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) return fallback;
  const clamped = Math.min(PAPER_SCORE_MAX, Math.max(PAPER_SCORE_MIN, n));
  return Math.round(clamped * 100) / 100;
}

export interface SwapCandidateOptions {
  /** 轮换游标：同分候选时按游标循环，避免永远只换到同一张 */
  cursor?: number;
}

export interface SwapCandidateResult {
  candidate: Question;
  /** 是否同知识点（未命中同知识点时回退同题型最接近难度） */
  sameKp: boolean;
  difficultyDelta: number;
}

/** 从候选题池中为 current 挑选一道可替换题（同题型 → 优先同知识点 → 难度最接近） */
export function pickSwapCandidate(
  current: Question,
  pool: readonly Question[] | null | undefined,
  activeIds: readonly string[] = [],
  options: SwapCandidateOptions = {},
): SwapCandidateResult | null {
  if (!current || !Array.isArray(pool)) return null;
  const active = new Set(activeIds.map((id) => String(id || "").trim()).filter(Boolean));
  active.add(String(current.id || ""));
  const sameType = pool.filter((q) => {
    if (!q || !q.id || active.has(String(q.id))) return false;
    if (q.type === "material" || current.type === "material") return false;
    return q.type === current.type;
  });
  if (sameType.length === 0) return null;

  const curKp = String(current.kp ?? "").trim();
  const sameKpPool = curKp
    ? sameType.filter((q) => String(q.kp ?? "").trim() === curKp)
    : [];
  const base = sameKpPool.length > 0 ? sameKpPool : sameType;
  const sameKp = sameKpPool.length > 0;
  const curDiff = typeof current.difficulty === "number" && Number.isFinite(current.difficulty) ? current.difficulty : 3;
  const ranked = [...base].sort((a, b) => {
    const da = typeof a.difficulty === "number" && Number.isFinite(a.difficulty) ? a.difficulty : 99;
    const db = typeof b.difficulty === "number" && Number.isFinite(b.difficulty) ? b.difficulty : 99;
    const delta = Math.abs(da - curDiff) - Math.abs(db - curDiff);
    if (delta !== 0) return delta;
    return String(a.id).localeCompare(String(b.id));
  });
  const minDelta = (() => {
    const d = typeof ranked[0]?.difficulty === "number" && Number.isFinite(ranked[0].difficulty) ? ranked[0].difficulty! : 99;
    return Math.abs(d - curDiff);
  })();
  const tied = ranked.filter((q) => {
    const d = typeof q.difficulty === "number" && Number.isFinite(q.difficulty) ? q.difficulty! : 99;
    return Math.abs(Math.abs(d - curDiff) - minDelta) < 1e-9;
  });
  const cursor = Math.max(0, Math.floor(Number(options.cursor ?? 0))) % tied.length;
  const candidate = tied[cursor]!;
  return { candidate, sameKp, difficultyDelta: minDelta };
}

export interface PaperWarning {
  index: number;
  kind: "duplicate" | "recent" | "both";
  message: string;
}

/** 检测卷内重复题（同哈希或题干高相似）与最近练过曝光（recentIds） */
export function detectPaperWarnings(
  questions: readonly Question[] | null | undefined,
  recentIds: readonly string[] = [],
): PaperWarning[] {
  const qs = Array.isArray(questions) ? questions : [];
  const recent = new Set(recentIds.map((id) => String(id || "").trim()).filter(Boolean));
  const warnings: PaperWarning[] = [];
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (!q) continue;
    const norm = normalizedStem(q.stem);
    let duplicate = false;
    for (let j = 0; j < qs.length; j++) {
      if (i === j) continue;
      const other = qs[j];
      if (!other) continue;
      if (q.hash && other.hash && q.hash === other.hash) {
        duplicate = true;
        break;
      }
      const otherNorm = normalizedStem(other.stem);
      if (norm && otherNorm && (norm === otherNorm || computeStemSimilarity(q.stem, other.stem) >= 0.9)) {
        duplicate = true;
        break;
      }
    }
    const isRecent = recent.has(String(q.id || ""));
    if (!duplicate && !isRecent) continue;
    const kind: PaperWarning["kind"] = duplicate && isRecent ? "both" : duplicate ? "duplicate" : "recent";
    const parts: string[] = [];
    if (duplicate) parts.push("重复题");
    if (isRecent) parts.push("最近练过");
    warnings.push({ index: i, kind, message: parts.join(" · ") });
  }
  return warnings;
}

export interface SaveAssembleSnapshotInput {
  title: string;
  paperNo?: string;
  questions: readonly Question[];
  blueprint?: Blueprint;
  createdAt?: number;
}

/** 复用 core/paperSnapshot.createPaperSnapshot 生成不可变试卷快照（全卷单段，分值取每题当前 score） */
export function buildAssemblePaperSnapshot(input: SaveAssembleSnapshotInput): PaperSnapshot {
  const qs = [...(input.questions ?? [])];
  const paperId = newPaperId();
  const title = String(input.title || "模拟自测卷");
  const sectionName = "全卷";
  const sectionOf = new Map<string, string>();
  const scoreOf = new Map<string, number>();
  for (const q of qs) {
    sectionOf.set(q.id, sectionName);
    scoreOf.set(q.id, normalizePaperQuestionScore(q.score, 1));
  }
  const types = [...new Set(qs.map((q) => q.type))];
  const avgScore = qs.length > 0 ? Math.round((qs.reduce((s, q) => s + normalizePaperQuestionScore(q.score, 1), 0) / qs.length) * 100) / 100 : 1;
  const section: BlueprintSection = {
    name: sectionName,
    count: qs.length,
    scoreEach: avgScore,
    source: "mixed",
    types,
  };
  const blueprint: Blueprint = input.blueprint ?? {
    id: `assemble-${input.paperNo || paperId}`,
    name: title,
    durationS: 7200,
    passLine: 60,
    shuffleOptions: false,
    sectionTimed: false,
    sections: [section],
  };
  return createPaperSnapshot({
    paperId,
    title,
    blueprint,
    paper: qs,
    sectionOf,
    scoreOf,
    createdAt: input.createdAt,
  });
}

export const PAPER_SNAPSHOT_STORAGE_KEY = "lv-exam-paper-snapshots-v1";
export const PAPER_EXPOSURE_STORAGE_KEY = "lv-exam-recent-question-exposure-v1";

export interface StoredPaperSnapshotSummary {
  paperId: string;
  title: string;
  createdAt: number;
  questionCount: number;
  totalScore: number;
  contentFingerprint: string;
  qids: string[];
}

export function persistPaperSnapshot(
  snapshot: PaperSnapshot,
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined = typeof localStorage !== "undefined" ? localStorage : null,
  maxItems = 20,
): StoredPaperSnapshotSummary[] {
  if (!storage) return [];
  let list: StoredPaperSnapshotSummary[] = [];
  try {
    const raw = storage.getItem(PAPER_SNAPSHOT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }
  const summary: StoredPaperSnapshotSummary = {
    paperId: snapshot.paperId,
    title: snapshot.title,
    createdAt: snapshot.createdAt,
    questionCount: snapshot.questionCount,
    totalScore: snapshot.totalScore,
    contentFingerprint: snapshot.contentFingerprint,
    qids: snapshot.items.map((it) => it.qid),
  };
  const next = [summary, ...list.filter((it) => it && it.paperId !== summary.paperId)].slice(0, maxItems);
  try {
    storage.setItem(PAPER_SNAPSHOT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage quota: keep in-memory list */
  }
  return next;
}

export function recordQuestionExposure(
  qids: readonly string[],
  now = Date.now(),
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined = typeof localStorage !== "undefined" ? localStorage : null,
): Record<string, number> {
  const map: Record<string, number> = {};
  if (!storage) return map;
  try {
    const raw = storage.getItem(PAPER_EXPOSURE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "number" && Number.isFinite(v)) map[k] = v;
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  for (const id of qids) {
    const key = String(id || "").trim();
    if (key) map[key] = now;
  }
  try {
    storage.setItem(PAPER_EXPOSURE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
  return map;
}

export function readRecentExposureIds(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof localStorage !== "undefined" ? localStorage : null,
  maxAgeMs = 14 * 86_400_000,
  now = Date.now(),
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PAPER_EXPOSURE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return [];
    return Object.entries(parsed)
      .filter(([, ts]) => typeof ts === "number" && now - ts <= maxAgeMs)
      .map(([id]) => id);
  } catch {
    return [];
  }
}
