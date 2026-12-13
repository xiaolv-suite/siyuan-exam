import * as siyuanApi from "siyuan";
import { showMessage } from "../libs/notice";
import manifest from "../../plugin.json";
import { lvBackup, lvLaunchpad, lvNotify, lvOmnisearch, lvSnapshotVault } from "@/libs/lv-notice-kit";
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
import { streak } from "../core/replayer";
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

export function setupEarlyEcosystem(plugin: PluginHost): void {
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
      return plugin.lastPublicStats ?? null;
    },
    statsRead: async (): Promise<unknown> => {
      if (!plugin.examApp) return null;
      const m = await import("@/core/publicStats");
      const d = plugin.examApp.derived();
      const totalQuestions = Math.max(plugin.examApp.questionBlockMap?.size ?? 0, d.byQuestion.size);
      return m.buildPublicStats(d, plugin.examApp.attempts.all(), streak(d), Date.now(), { totalQuestions });
    },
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

  const recentCardReviewMap = new Map<string, number>();
  const RECENT_CARD_REVIEW_TTL_MS = 1500;
  const isDuplicateCardReview = (blockID: string, cardID: string, rating: number, opId?: string): boolean => {
    const now = Date.now();
    for (const [k, ts] of recentCardReviewMap) {
      if (now - ts > 60_000) recentCardReviewMap.delete(k);
    }
    if (opId) {
      const opKey = `op:${opId}`;
      const prevOpTs = recentCardReviewMap.get(opKey);
      if (prevOpTs !== undefined && now - prevOpTs < 60_000) return true;
      recentCardReviewMap.set(opKey, now);
    }
    const blkKey = `blk:${blockID}|${rating}`;
    const prevBlkTs = recentCardReviewMap.get(blkKey);
    if (prevBlkTs !== undefined && now - prevBlkTs < RECENT_CARD_REVIEW_TTL_MS) return true;
    recentCardReviewMap.set(blkKey, now);
    if (cardID) {
      const cardKey = `card:${cardID}|${rating}`;
      const prevCardTs = recentCardReviewMap.get(cardKey);
      if (prevCardTs !== undefined && now - prevCardTs < RECENT_CARD_REVIEW_TTL_MS) return true;
      recentCardReviewMap.set(cardKey, now);
    }
    return false;
  };

  plugin.cardsReviewedHandler = async (evt: Event) => {
    void plugin.ensureTier2Loaded().catch((err) => console.warn("[LvExam] cardsReviewedHandler ensureTier2Loaded catch:", err));
    dispatchPublicStats(plugin);
    try {
      const custom = evt as CustomEvent<{
        cardID?: string;
        deckID?: string;
        blockID?: string;
        rating?: number;
        opId?: string;
      }>;
      const detail = custom?.detail;
      if (!detail || !detail.blockID || typeof detail.rating !== "number" || !plugin.examApp) return;

      const blockID = String(detail.blockID).trim();
      const cardID = String(detail.cardID ?? "").trim();
      const opId = typeof detail.opId === "string" ? detail.opId.trim() : undefined;
      if (isDuplicateCardReview(blockID, cardID, detail.rating, opId)) return;
      const qid = await plugin.examApp.cardBridge.resolveQidForCardBlock(blockID);
      if (!qid) return;

      const wrongBefore = plugin.examApp.wrongItems().find((w) => w.qid === qid);
      if (!wrongBefore || wrongBefore.status !== "active") return;

      const isGoodOrEasy = detail.rating >= 3;
      const verdict = isGoodOrEasy ? "correct" : detail.rating === 2 ? "not_attempted" : "wrong";
      plugin.examApp.recordAttempt({
        qid,
        kind: "card",
        mode: "flashcard",
        verdict,
        myAnswer: null,
        selfRating: detail.rating,
        sessionId: `lv-cards-${detail.deckID || "sync"}`,
        queue: "wrong",
      });
      const wrongAfter = plugin.examApp.wrongItems().find((w) => w.qid === qid);
      const eliminated = !wrongAfter || wrongAfter.status === "eliminated";
      emitExamEvent("wrongbook-changed", { qid, status: eliminated ? "eliminated" : "active" });

      if (isGoodOrEasy) {
        if (eliminated) {
          showMessage(
            `[小驴考试] 错题已在小驴闪卡连续复习达标（Good/Easy），已自动从错题本出库！`,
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
            `[小驴考试] 错题已在小驴闪卡复练推进 1 阶（当前连对 ${wrongAfter.streakCorrect} 次，再答对 ${remaining} 次即可出库）！`,
            3800,
            "info",
          );
        }
      }
    } catch (err) {
      console.warn("[LvExam] cardsReviewedHandler error:", err);
    }
  };
  plugin.disposer.addEvent(window, "lv-cards:reviewed", plugin.cardsReviewedHandler);

  // SiYuan 3.9+ Flashcard V2 原生复习完成事件同步回流错题本
  const v2SourceByCard = new Map<string, string>();
  const onV2CardShown = (evt: CustomEvent<any>) => {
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
    void plugin.cardsReviewedHandler?.(
      new CustomEvent("lv-cards:reviewed", {
        detail: {
          cardID,
          blockID,
          deckID: String(d.reviewSetID ?? d.deckID ?? ""),
          rating,
          ...(typeof d.opId === "string" ? { opId: d.opId } : {}),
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
