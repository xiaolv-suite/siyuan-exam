import * as siyuanApi from "siyuan";
import { showMessage } from "../libs/notice";
import manifest from "../../plugin.json";
import { installLvNoticeRuntime, lvBackup, lvLaunchpad, lvNotify, lvOmnisearch, lvSnapshotVault } from "@/libs/lv-notice-kit";
import { installLvAiGateRuntime } from "../libs/lv-ai-gate";
import { installMobilePromptFocusGuard } from "../libs/mobileFocusGuard";
import { loadChunk } from "../libs/chunk-loader";
import { installLvUiPrefsRuntime } from "../libs/lv-ui-prefs";
import type { DisposerRegistry } from "../core/disposer";
const tr = (plugin: { i18n?: Record<string, string> }, key: string, fallback: string): string => (plugin.i18n ?? {})[key] ?? fallback;
import {
  createExamVaultAdapter,
  EXAM_VAULT_PLUGIN_ID,
  SAFE_PREFERENCE_KEYS,
  VAULT_TRIGGER_STORAGE_KEYS,
} from "../domain/snapshotVaultAdapter";
import { buildMockScoresResult, isSilentQuizDraftOptions, mountLvExamBridge } from "../core/examBridge";
import { registerExamDailySummary } from "../ecosystem/speedSwitch";
import { startReviewReminderScheduler } from "@/core/reviewReminder";
import { emitExamEvent } from "../core/bus";
import { getCardsSessionResultReadonly, subscribeCardsSessionEnded } from "../domain/cardsReadonlyBridge";
import { streak } from "../core/replayer";
import { collectExamPublicStats } from "../core/publicStats";
import { getBridgeSafely } from "../libs/ecosystem-bridge-kit";
import { dispatchPublicStats } from "./quickActions";
import type { PluginHost } from "./pluginContext";
import { clearExamBridgeCallerProof, initExamBridgeCallerProof } from "../core/bridge-caller-proof";
import { registerDoctorChecks, type LvDoctorCheckResult, type LvDoctorSnapshot } from "../libs/lv-en-wire";
import { isEncryptedNotebookBlocked } from "../core/encrypted-notebook";

const ENWIRE_CHECK_ID = "exam.hub-notebook";
const ENWIRE_CHECK_TITLE = "考试 · 题库写入目标";
const HUB_NOTEBOOK_RE = /^(🐴\s*)?小驴(生态|空间|笔记本)/;

/** Wave 1b · 只读 Doctor 探针：题库统一写入的小驴空间笔记本若被加密，写入会被共享卫兵拒绝。 */
function registerExamEnwire(): void {
  registerDoctorChecks([
    {
      id: ENWIRE_CHECK_ID,
      title: ENWIRE_CHECK_TITLE,
      run(snapshot: LvDoctorSnapshot): LvDoctorCheckResult {
        if (!snapshot?.notebooks) {
          return { id: ENWIRE_CHECK_ID, title: ENWIRE_CHECK_TITLE, status: "skipped", summary: "未采集笔记本清单", safeForExport: true };
        }
        const hubs = (snapshot.notebooks.list || []).filter((nb) => HUB_NOTEBOOK_RE.test(String(nb?.name || "").trim()));
        if (hubs.length === 0) {
          return { id: ENWIRE_CHECK_ID, title: ENWIRE_CHECK_TITLE, status: "ok", summary: "未使用统一小驴空间，题库按独立笔记本写入", safeForExport: true };
        }
        const blocked = hubs.find((nb) => isEncryptedNotebookBlocked({ ...nb, id: String(nb?.id || "") }));
        if (blocked) {
          return { id: ENWIRE_CHECK_ID, title: ENWIRE_CHECK_TITLE, status: "warn", summary: `题库写入目标「${String(blocked.name || blocked.id || "")}」是加密本，写入会被拒`, safeForExport: true };
        }
        return { id: ENWIRE_CHECK_ID, title: ENWIRE_CHECK_TITLE, status: "ok", summary: `统一小驴空间为普通本（${hubs.length} 个候选）`, safeForExport: true };
      },
    },
  ]);
}

export function cleanupExamLocalStorage(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const removeKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("lv-exam") || k.startsWith("lv_exam"))) removeKeys.push(k);
    }
    for (const k of removeKeys) localStorage.removeItem(k);
  } catch { /* ignore */ }
}

/**
 * KIT-10/11：共享 kit 运行时显式 owner 安装（保持 gate→router→ui-prefs→notice 顺序，随 disposer LIFO 释放）。
 * W5-B2 路径 C：lv-ai-router 不再静态进入主包，改由共享 chunks/libs.js 懒加载后从 __lvLibs.lvAiRouter 取安装器；
 * 主包仅保留轻量 gate/ui-prefs/notice；测试环境或分包不可用时优雅降级不阻断 onload。
 */
export async function installSharedKitRuntimes(owner: string, disposer: Pick<DisposerRegistry, "add">): Promise<void> {
  disposer.add(installLvAiGateRuntime(owner));
  const globalScope = globalThis as unknown as { __lvLibs?: { lvAiRouter?: { installLvAiRouterRuntime?: (owner: string) => () => void } } };
  const windowScope = typeof window !== "undefined"
    ? (window as unknown as { __lvLibs?: { lvAiRouter?: { installLvAiRouterRuntime?: (owner: string) => () => void } } })
    : undefined;
  const readRouter = () => windowScope?.__lvLibs?.lvAiRouter ?? globalScope.__lvLibs?.lvAiRouter;
  let router = readRouter();
  if (!router?.installLvAiRouterRuntime && process.env.NODE_ENV !== "test") {
    try {
      await loadChunk("libs");
      router = readRouter();
    } catch {
      // 轻壳降级：分包加载失败时不阻断插件加载，其余 kit 运行时照常安装。
    }
  }
  if (typeof router?.installLvAiRouterRuntime === "function") {
    disposer.add(router.installLvAiRouterRuntime(owner));
  }
  disposer.add(installLvUiPrefsRuntime(owner));
  disposer.add(installLvNoticeRuntime(owner));
}

/** 读取考期与目标名称（多考期取最近未来考期；无配置时标题回落为插件名） */
export function resolveExamOverviewMeta(plugin: PluginHost): { examDate?: string; examTitle?: string } {
  const read = (key: string): string => {
    try {
      return String(plugin.settingUtils?.get?.(key) ?? "").trim();
    } catch {
      return "";
    }
  };
  let examDate = read("examDate");
  let examTitle = read("examTitle");
  const profilesRaw = read("examProfiles");
  if (profilesRaw) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let bestDays = Number.POSITIVE_INFINITY;
    for (const line of profilesRaw.split(/\r?\n/)) {
      const m = line.match(/^\s*(.+?)\s*[:：]\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/);
      if (!m) continue;
      const month = Number(m[3]);
      const day = Number(m[4]);
      const target = new Date(Number(m[2]), month - 1, day);
      if (Number.isNaN(target.getTime()) || target.getMonth() !== month - 1 || target.getDate() !== day) continue;
      const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
      if (days >= 0 && days < bestDays) {
        bestDays = days;
        examDate = `${m[2]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        examTitle = m[1].trim();
      }
    }
  }
  return {
    ...(examDate ? { examDate } : {}),
    examTitle: examTitle || "小驴考试",
  };
}

export function setupEarlyEcosystem(plugin: PluginHost): void {
  // M-Exam：lvxPromptDialog（kit 托管，不可单仓改）移动端不自动聚焦输入框
  plugin.disposer.add(installMobilePromptFocusGuard());
  registerExamEnwire();
  initExamBridgeCallerProof(plugin);
  plugin.disposer.add(() => clearExamBridgeCallerProof(plugin));
  // 注册宿主思源 API，供罗盘工作台跨插件无依赖打开文档与发内核请求
  const safeGet = <T>(getter: () => T): T | undefined => {
    try { return getter(); } catch { return undefined; }
  };
  lvLaunchpad.registerHostApi({
    openTab: safeGet(() => (typeof siyuanApi.openTab === "function" ? siyuanApi.openTab : undefined)),
    openMobileFileById: safeGet(() => (typeof siyuanApi.openMobileFileById === "function" ? siyuanApi.openMobileFileById : undefined)),
    fetchSyncPost: safeGet(() => (typeof siyuanApi.fetchSyncPost === "function" ? siyuanApi.fetchSyncPost : undefined)),
    app: plugin.app,
  });

  // 挂载罗盘全端统一入口（Protocol v1.7.5 Unified Entry 顶栏+悬浮球收敛）
  plugin.disposer.add(lvLaunchpad.ensureUnifiedEntry(plugin));
  plugin.disposer.add(() => {
    plugin.launchpadCleaner?.();
    plugin.launchpadCleaner = undefined;
  });

  // Epoch 7 Phase 4：注册全生态一键联合灾备切面 (lvBackup)
  plugin.disposer.add(
    lvBackup.register(
      "siyuan-exam",
      async () => plugin.dumpData(),
      async (data) => plugin.restoreData(data),
    ),
  );

  // Wave 1：接入全生态 8 仓共用跨机容灾快照底座 (lvSnapshotVault)
  const vaultAdapter = createExamVaultAdapter({
    dumpData: () => plugin.dumpData(),
    restoreData: (data) => plugin.restoreData(data),
    readSafePreferences: () => {
      const out: Record<string, unknown> = {};
      for (const k of SAFE_PREFERENCE_KEYS) {
        const v = plugin.settingUtils?.get?.(k);
        if (v !== undefined) out[k] = v;
      }
      return out;
    },
    mergeSafePreferences: async (prefs) => {
      if (!plugin.settingUtils) return;
      let changed = false;
      for (const [k, v] of Object.entries(prefs)) {
        const cur = plugin.settingUtils.get?.(k);
        const def = plugin.settingDefaults?.get?.(k);
        if ((cur === undefined || cur === "" || cur === def) && v !== undefined && v !== "") {
          plugin.settingUtils.set?.(k, v);
          changed = true;
        }
      }
      if (changed) {
        await plugin.settingUtils.save?.();
      }
    },
    invalidateApp: () => plugin.examApp?.invalidate(),
    dispatchPublicStats: () => plugin.dispatchPublicStats(),
  });
  const unregisterVault = lvSnapshotVault.register(vaultAdapter);
  plugin.disposer.add(() => {
    unregisterVault();
    lvSnapshotVault.unregister(EXAM_VAULT_PLUGIN_ID);
  });

  // Epoch 7 Phase 7：注册全生态穿透搜索提供者 (lvOmnisearch)
  plugin.disposer.add(
    lvOmnisearch.registerProvider(
      "siyuan-exam",
      (kw) => plugin.searchOmni(kw),
    ),
  );
}

export function setupLayoutReadyEcosystem(plugin: PluginHost): void {
  if (plugin.examApp) {
    plugin.speedSwitchHandle = registerExamDailySummary({
      app: plugin.examApp,
      t: (k, fb) => plugin.i18n[k] ?? fb ?? k,
      open: () => plugin.openExamHome(),
      dailyGoal: () => Math.max(1, Number(plugin.settingUtils?.get?.("dailyGoal") ?? 10) || 10),
      findPlugin: (name) => (plugin.app as unknown as { plugins?: Array<{ name: string }> })?.plugins?.find?.((p) => p.name === name),
    });
    if (plugin.speedSwitchHandle) plugin.disposer.add(plugin.speedSwitchHandle);

    plugin.reviewReminderCtrl = startReviewReminderScheduler(
      plugin.examApp,
      () => {
        plugin.openWrongbook();
      },
      (todayKey) => {
        emitExamEvent("date-crossed", { today: todayKey });
      },
      () => plugin.settingUtils?.get?.("reviewReminderEnabled") !== false,
    );
    if (plugin.reviewReminderCtrl) plugin.disposer.add(plugin.reviewReminderCtrl);

    const handleMuteForever = (e: any) => {
      const cat = e?.detail?.category;
      if (cat === "exam-daily-review" || cat === "exam" || cat === "siyuan-exam") {
        try {
          plugin.settingUtils?.set?.("reviewReminderEnabled", false);
          void plugin.settingUtils?.save?.();
          localStorage.setItem("lv_exam_review_reminder_disabled", "true");
        } catch { /* ignore */ }
      }
    };
    plugin.disposer.addEvent(window, "lv-notice-mute-forever", handleMuteForever);

    const stopVaultWatch = plugin.examApp.storageGateway.onDidSave((key) => {
      if (plugin.isUnloaded || plugin.examApp?.isUnloading) return;
      if (VAULT_TRIGGER_STORAGE_KEYS.has(key)) {
        lvSnapshotVault.scheduleAutoBackup(EXAM_VAULT_PLUGIN_ID);
      }
    });
    plugin.disposer.add(stopVaultWatch);

    // T-P0-02b：启用写前乐观锁与 sync-end / sync-fail 磁盘指纹热刷新，杜绝跨端静默回滚
    const gw = plugin.examApp.storageGateway;
    if (typeof gw?.enableOptimisticLock === "function") {
      gw.enableOptimisticLock(true);
    }
    let lastConflictToastAt = 0;
    if (typeof gw?.onSyncConflict === "function") {
      const stopConflictWatch = gw.onSyncConflict((info) => {
        if (plugin.isUnloaded || plugin.examApp?.isUnloading) return;
        void plugin.examApp?.lifecycle.handleSyncEnd();
        const now = Date.now();
        if (now - lastConflictToastAt > 5000) {
          lastConflictToastAt = now;
          lvNotify.capsule({
            source: "小驴考试",
            message: `检测到另一设备已更新「${info.key}」，已自动热刷新避免覆盖`,
            duration: 3800,
          });
        }
      });
      plugin.disposer.add(stopConflictWatch);
    }

    const onSyncSettled = () => {
      if (plugin.isUnloaded || plugin.examApp?.isUnloading) return;
      void plugin.examApp?.lifecycle.handleSyncEnd();
    };
    const bus = (plugin as { eventBus?: { on?: (ev: string, cb: () => void) => void; off?: (ev: string, cb: () => void) => void } }).eventBus;
    for (const ev of ["sync-end", "sync-fail"] as const) {
      if (typeof bus?.on === "function") {
        bus.on(ev, onSyncSettled);
        plugin.disposer.add(() => bus.off?.(ev, onSyncSettled));
      }
      if (typeof window !== "undefined") {
        plugin.disposer.addEvent(window, ev, onSyncSettled);
      }
    }
  }

  plugin.disposeLvExamBridge = mountLvExamBridge({
    version: manifest.version,
    openPractice: () => plugin.openPractice(),
    openWrongbook: () => plugin.openWrongbook(),
    openMock: () => plugin.openMock(),
    openReport: () => plugin.openReport(),
    extractToQuiz: (opts) => {
      if (isSilentQuizDraftOptions(opts)) {
        const pool: Array<Record<string, unknown>> = Array.isArray((plugin as any).pendingExternalQuizPool)
          ? (plugin as any).pendingExternalQuizPool
          : [];
        const cleanText = opts.text.trim();
        const dup = pool.some(
          (item) => item.text === cleanText && (item.sourceBlockId ?? "") === (opts.sourceBlockId ?? ""),
        );
        if (!dup) {
          const nextPool = [
            {
              text: cleanText,
              sourceBlockId: opts.sourceBlockId,
              sourceTitle: opts.sourceTitle,
              type: opts.type || "qa",
              bankId: opts.bankId,
              queuedAt: Date.now(),
            },
            ...pool,
          ].slice(0, 50);
          (plugin as any).pendingExternalQuizPool = nextPool;
          void plugin.examApp?.saveAux?.("external/quiz-draft-pool", nextPool).catch(() => undefined);
        }
        return true;
      }
      (plugin as any).pendingExternalQuiz = opts;
      plugin.openPractice();
      return true;
    },
    queryQuestions: async (opts) => {
      if (!plugin.examApp || !plugin.examApp.kernelOnline) {
        return {
          profile: opts.profile || "candidate",
          total: 0,
          limit: opts.limit || 20,
          offset: opts.offset || 0,
          truncated: false,
          items: [],
        };
      }
      const { formatQuestionByProfile } = await import("@/core/examBridge");
      const offset = Math.max(0, opts.offset || 0);
      const limit = Math.max(1, Math.min(100, opts.limit || 20));
      const profile = opts.profile || "candidate";
      if (typeof plugin.examApp.queryQuestionsTargeted === "function") {
        const res = await plugin.examApp.queryQuestionsTargeted({
          bankId: opts.bankId,
          ids: opts.ids,
          type: opts.type,
          kp: opts.kp,
          limit,
          offset,
        });
        return {
          profile,
          total: res.total,
          limit,
          offset,
          truncated: offset + limit < res.total,
          items: res.items.map((q) => formatQuestionByProfile(q, profile)),
        };
      }
      const bankIds = opts.bankId ? [opts.bankId] : plugin.examApp.listBanks().map((b) => b.id);
      const questionsArr = await Promise.all(
        bankIds.map(async (bid) => {
          try {
            return await plugin.examApp!.listQuestions(bid);
          } catch {
            return [];
          }
        }),
      );
      let allQuestions = questionsArr.flat();
      if (opts.ids && opts.ids.length > 0) {
        const idSet = new Set(opts.ids);
        allQuestions = allQuestions.filter((q) => idSet.has(q.id));
      }
      if (opts.type) {
        allQuestions = allQuestions.filter((q) => q.type === opts.type);
      }
      if (opts.kp) {
        const targetKp = opts.kp.trim();
        allQuestions = allQuestions.filter(
          (q) =>
            q.kp === targetKp ||
            q.kp?.startsWith(targetKp + "/") ||
            (q.secondaryKps && q.secondaryKps.some((sk) => sk === targetKp || sk.startsWith(targetKp + "/"))),
        );
      }
      const total = allQuestions.length;
      const paged = allQuestions.slice(offset, offset + limit);
      const items = paged.map((q) => formatQuestionByProfile(q, profile));
      return {
        profile,
        total,
        limit,
        offset,
        truncated: offset + limit < total,
        items,
      };
    },
    getStats: () => {
      if (!plugin.examApp) return null;
      try {
        const snapshot = collectExamPublicStats(plugin.examApp, streak) as unknown as Record<string, unknown>;
        plugin.lastPublicStats = snapshot;
        return snapshot;
      } catch {
        return plugin.lastPublicStats ?? null;
      }
    },
    statsRead: async (): Promise<unknown> => {
      if (!plugin.examApp) return null;
      return collectExamPublicStats(plugin.examApp, streak);
    },
    getExamOverviewMeta: () => resolveExamOverviewMeta(plugin),
    getMockScores: async (options: { since?: number; limit?: number } = {}) => {
      const generatedAt = Date.now();
      if (!plugin.examApp) {
        return { protocol: 1 as const, generatedAt, items: [] };
      }
      const list = await plugin.examApp.listMockResults();
      return buildMockScoresResult(list, options, generatedAt);
    },
    onBridgeDisposed: () => {
      plugin.disposeLvExamBridge = undefined;
    },
  });
  if (plugin.disposeLvExamBridge) {
    plugin.disposer.add(plugin.disposeLvExamBridge);
  }

  const RECENT_CARD_REVIEW_TTL_MS = 1500;
  const SEEN_REVIEW_KEY_TTL_MS = 60_000;
  const CARD_REVIEW_RETRY_MS = 80;
  const MAX_PENDING_CARD_REVIEWS = 64;
  const seenReviewKeys = new Map<string, number>();
  const recentQidHits = new Map<string, number>();
  type CardReviewDetail = {
    cardID?: string;
    deckID?: string;
    blockID?: string;
    rating?: number;
    opId?: string;
    operationID?: string;
    eventID?: string;
    idempotencyKey?: string;
    qid?: string;
  };
  type PendingCardReview = {
    detail: CardReviewDetail & { rating: number };
    stableKey: string;
    legacyKey: string;
    blockID: string;
    qidFromEvent: string;
    attempts: number;
  };
  const pendingCardReviews: PendingCardReview[] = [];
  let cardReviewRetryTimer: ReturnType<typeof setTimeout> | undefined;
  let cardReviewFlushing = false;
  const pruneTimedMap = (map: Map<string, number>, now: number, ttl: number): void => {
    for (const [k, ts] of map) {
      if (now - ts > ttl) map.delete(k);
    }
  };
  const hasCardsBridge = (): boolean => {
    const bridge = getBridgeSafely<Record<string, unknown>>("cards");
    if (!bridge) return false;
    return (
      typeof bridge.protocol === "number" ||
      typeof bridge.whenReady === "function" ||
      typeof bridge.hasCapability === "function"
    );
  };
  const stableReviewKey = (detail: Record<string, unknown>): string => {
    for (const v of [detail.operationID, detail.eventID, detail.opId, detail.idempotencyKey]) {
      if (typeof v === "string" && v.trim()) return `id:${v.trim()}`;
    }
    return "";
  };
  const releaseCardReviewReservation = (item: PendingCardReview): void => {
    if (item.stableKey) seenReviewKeys.delete(item.stableKey);
    if (item.legacyKey) recentQidHits.delete(item.legacyKey);
  };
  const scheduleCardReviewFlush = (delay: number): void => {
    if (cardReviewRetryTimer !== undefined) return;
    cardReviewRetryTimer = setTimeout(() => {
      cardReviewRetryTimer = undefined;
      void flushPendingCardReviews();
    }, delay);
  };
  const enqueueCardReview = (item: PendingCardReview): void => {
    if (pendingCardReviews.length >= MAX_PENDING_CARD_REVIEWS) {
      const dropped = pendingCardReviews.shift();
      if (dropped) releaseCardReviewReservation(dropped);
    }
    pendingCardReviews.push(item);
    scheduleCardReviewFlush(CARD_REVIEW_RETRY_MS);
  };

  const processCardReview = async (item: PendingCardReview): Promise<"done" | "dropped" | "not-ready"> => {
    try {
      if (typeof plugin.ensureTier2Loaded === "function") {
        await plugin.ensureTier2Loaded();
      }
    } catch (err) {
      console.warn("[LvExam] cardsReviewedHandler ensureTier2Loaded catch:", err);
      return "not-ready";
    }
    let recordedAttempt = false;
    try {
      const app = plugin.examApp;
      if (!app) return "not-ready";
      let qid = item.qidFromEvent;
      if (!qid) {
        qid = (await app.cardBridge.resolveQidForCardBlock(item.blockID)) ?? "";
      }
      if (!qid) {
        releaseCardReviewReservation(item);
        return "dropped";
      }
      if (item.blockID) {
        try {
          app.cardBridge.registerCardBlockMapping?.(qid, item.blockID);
        } catch {
          /* 缓存登记失败不影响记账 */
        }
      }
      const wrongBefore = app.wrongItems().find((w) => w.qid === qid);
      if (!wrongBefore || wrongBefore.status !== "active") {
        releaseCardReviewReservation(item);
        return "dropped";
      }

      const hitNow = Date.now();
      if (item.stableKey) seenReviewKeys.set(item.stableKey, hitNow);
      if (item.legacyKey) recentQidHits.set(item.legacyKey, hitNow);

      const detail = item.detail;
      const isGoodOrEasy = detail.rating >= 3;
      const verdict = isGoodOrEasy ? "correct" : detail.rating === 2 ? "not_attempted" : "wrong";
      app.recordAttempt({
        qid,
        kind: "card",
        mode: "flashcard",
        verdict,
        myAnswer: null,
        selfRating: detail.rating,
        sessionId: `lv-cards-${detail.deckID || "sync"}`,
        queue: "wrong",
      });
      recordedAttempt = true;
      const wrongAfter = app.wrongItems().find((w) => w.qid === qid);
      const eliminated = !wrongAfter || wrongAfter.status === "eliminated";
      emitExamEvent("wrongbook-changed", { qid, status: eliminated ? "eliminated" : "active" });
      dispatchPublicStats(plugin);

      if (isGoodOrEasy) {
        if (eliminated) {
          showMessage(
            tr(plugin, "e4.ecosystem.wrongRegularDone", "[小驴考试] 错题已在小驴闪卡连续复习达标（Good/Easy），已自动从错题本出库！"),
            4200,
            "info",
          );
        } else {
          const eliminateThreshold = Math.max(
            1,
            Number((plugin as unknown as { settingUtils?: { get?: (k: string) => unknown } }).settingUtils?.get?.("eliminateStreak") ?? 2) || 2,
          );
          const remaining = Math.max(1, eliminateThreshold - (wrongAfter?.streakCorrect ?? 0));
          showMessage(
            tr(plugin, "e4.ecosystem.wrongProgressPrefix", "[小驴考试] 错题已在小驴闪卡复练推进 1 阶（当前连对 ") + wrongAfter.streakCorrect + tr(plugin, "e4.ecosystem.wrongProgressMid", " 次，再答对 ") + remaining + tr(plugin, "e4.ecosystem.wrongProgressSuffix", " 次即可出库）！"),
            3800,
            "info",
          );
        }
      }
      return "done";
    } catch (err) {
      console.warn("[LvExam] cardsReviewedHandler error:", err);
      if (!recordedAttempt) releaseCardReviewReservation(item);
      return recordedAttempt ? "done" : "dropped";
    }
  };

  async function flushPendingCardReviews(): Promise<void> {
    if (cardReviewFlushing || pendingCardReviews.length === 0) return;
    cardReviewFlushing = true;
    try {
      while (pendingCardReviews.length > 0) {
        const item = pendingCardReviews[0]!;
        const outcome = await processCardReview(item);
        if (outcome !== "not-ready") {
          pendingCardReviews.shift();
          continue;
        }
        item.attempts += 1;
        if (item.attempts >= 6) {
          pendingCardReviews.shift();
          releaseCardReviewReservation(item);
          continue;
        }
        if (item.legacyKey) recentQidHits.set(item.legacyKey, Date.now());
        scheduleCardReviewFlush(CARD_REVIEW_RETRY_MS * item.attempts);
        break;
      }
    } finally {
      cardReviewFlushing = false;
    }
  }

  plugin.cardsReviewedHandler = async (evt: Event) => {
    try {
      const custom = evt as CustomEvent<CardReviewDetail>;
      const detail = custom?.detail;
      if (!detail || typeof detail.rating !== "number" || !Number.isFinite(detail.rating)) return;
      const blockID = String(detail.blockID ?? "").trim();
      const qidFromEvent = typeof detail.qid === "string" ? detail.qid.trim() : "";
      if (!blockID && !qidFromEvent) return;

      const cardID = String(detail.cardID ?? "").trim();
      const now = Date.now();
      pruneTimedMap(seenReviewKeys, now, SEEN_REVIEW_KEY_TTL_MS);
      pruneTimedMap(recentQidHits, now, RECENT_CARD_REVIEW_TTL_MS);
      const stableKey = stableReviewKey(detail as unknown as Record<string, unknown>);
      let legacyKey = "";
      if (stableKey) {
        if (seenReviewKeys.has(stableKey)) return;
        // 去重键在任何 await 之前同步占位，避免并发双派发重复记账/重复回落
        seenReviewKeys.set(stableKey, now);
      } else {
        legacyKey = `${qidFromEvent || `blk:${blockID}`}|${cardID}|${detail.rating}`;
        const prevHit = recentQidHits.get(legacyKey);
        if (prevHit !== undefined && now - prevHit < RECENT_CARD_REVIEW_TTL_MS) return;
        recentQidHits.set(legacyKey, now);
      }

      const item: PendingCardReview = {
        detail: detail as CardReviewDetail & { rating: number },
        stableKey,
        legacyKey,
        blockID,
        qidFromEvent,
        attempts: 0,
      };
      const outcome = await processCardReview(item);
      if (outcome === "not-ready") {
        enqueueCardReview(item);
      }
    } catch (err) {
      console.warn("[LvExam] cardsReviewedHandler error:", err);
    }
  };
  plugin.disposer.add(() => {
    if (cardReviewRetryTimer !== undefined) {
      clearTimeout(cardReviewRetryTimer);
      cardReviewRetryTimer = undefined;
    }
    pendingCardReviews.length = 0;
  });
  plugin.disposer.addEvent(window, "lv-cards:reviewed", plugin.cardsReviewedHandler);

  // T-P2-01 / T-NC-02：消费闪卡统一 session-ended（getSessionResult 只读补齐计数）
  plugin.disposer.add(subscribeCardsSessionEnded((detail) => {
    const id = String(detail?.sessionID ?? "").trim();
    void (id ? getCardsSessionResultReadonly(id) : Promise.resolve(null)).then((summary) => {
      (plugin as any).lastCardsSession = summary ? { ...detail, ...summary } : detail;
      dispatchPublicStats(plugin);
    });
  }));

  // SiYuan 3.9+ Flashcard V2 原生复习完成事件：仅在无小驴闪卡桥时兜底回退；
  // 有闪卡桥时闪卡侧 appendRevlog 已统一派发 lv-cards:reviewed，避免双路重复记账。
  const v2SourceByCard = new Map<string, string>();
  const onV2CardShown = (evt: CustomEvent<any>) => {
    if (hasCardsBridge()) return;
    const d = evt?.detail;
    const cardID = String(d?.cardID ?? d?.card?.id ?? "").trim();
    const sourceID = String(d?.sourceID ?? d?.card?.sourceID ?? "").trim();
    if (cardID && sourceID) {
      v2SourceByCard.set(cardID, sourceID);
      if (v2SourceByCard.size > 1000) {
        const first = v2SourceByCard.keys().next().value;
        if (first) v2SourceByCard.delete(first);
      }
    }
  };
  const onV2RatingCompleted = (evt: CustomEvent<any>) => {
    if (hasCardsBridge()) return;
    const d = evt?.detail;
    if (!d || d.reviewMode === "reinforcement") return;
    const cardID = String(d.cardID ?? d.card?.id ?? "").trim();
    const blockID = String(d.sourceID ?? d.blockID ?? d.card?.sourceID ?? v2SourceByCard.get(cardID) ?? cardID).trim();
    const rawRating = d.rating;
    const ratingMap: Record<string, number> = { again: 1, hard: 2, good: 3, easy: 4 };
    const rating = typeof rawRating === "number"
      ? rawRating
      : ratingMap[String(rawRating ?? "").toLowerCase()];
    if (!blockID || !rating) return;
    const operationID = typeof d.operationID === "string" ? d.operationID.trim() : "";
    const eventID = typeof d.eventID === "string" ? d.eventID.trim() : "";
    void plugin.cardsReviewedHandler?.(
      new CustomEvent("lv-cards:reviewed", {
        detail: {
          cardID,
          blockID,
          deckID: String(d.reviewSetID ?? d.deckID ?? ""),
          rating,
          ...(typeof d.opId === "string" ? { opId: d.opId } : {}),
          ...(operationID ? { operationID } : {}),
          ...(eventID ? { eventID } : {}),
        },
      }),
    );
  };
  if (typeof plugin.eventBus?.on === "function") {
    const eb = plugin.eventBus as unknown as {
      on: (type: string, fn: (evt: CustomEvent<any>) => void) => void;
      off: (type: string, fn: (evt: CustomEvent<any>) => void) => void;
    };
    eb.on("flashcard-review-card-shown", onV2CardShown);
    plugin.disposer.add(() => eb.off("flashcard-review-card-shown", onV2CardShown));
    eb.on("flashcard-review-rating-completed", onV2RatingCompleted);
    plugin.disposer.add(() => eb.off("flashcard-review-rating-completed", onV2RatingCompleted));
  }

  const K = "lv-exam-last-version";
  try {
    const last = localStorage.getItem(K);
    const ver = manifest.version;
    if (last && last !== ver) {
      showMessage(`${plugin.i18n["update.title"]} v${ver} · ${plugin.i18n["update.seeChangelog"]}`, 6000, "info");
    }
    localStorage.setItem(K, ver);
  } catch {
    /* ignore */
  }

  plugin.noticeHubCleaner = lvNotify.registerPlugin("siyuan-exam");
  if (plugin.noticeHubCleaner) {
    plugin.disposer.add(plugin.noticeHubCleaner);
  }
  dispatchPublicStats(plugin);
}
