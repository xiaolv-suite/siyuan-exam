/* T-W3-04: session controller extracted from PracticeTab.svelte.
   State stays reactive in PracticeTab; this controller receives it through the host bridge. */
import { executeCreateBank, normalizeSampleBankKind, executeCreateSampleBank, formatSampleNoticeText, resolveRetainedSampleBank, executeRemoveBankWithConfirm } from "../services/bankLifecycleService";
import { emitExamEvent } from "@/core/bus";
import { sanitizeLvUserError, lvActivity } from "@/libs/lv-notice-kit";
import type { SampleBankKind } from "../services/bankLifecycleService";
import { confirmDialogSync } from "@/libs/dialog";
import { disarmExamHistory } from "@/core/examHistoryGuard";
import { tick } from "svelte";
import { resolveTaskNavigation } from "../services/practicePaletteService";
import { randomSeedId } from "../../../core/random";
import { executeNegotiateSessionStart, recordSessionAttempt, flushAbandonedSessionExposures, executeSessionResume, toggleQuestionUserTag, resolveQuestionRestorationState, executeSessionFinish, executeUndoLastAttempt, extractSessionWrongQuestions, executeSessionExit } from "../services/sessionLifecycleService";
import { startClock, elapsedClockMs, idleClock } from "../../../core/practiceTimer";
import type { Question } from "../../../core/types";
import { resolveExternalTargetQuestions, pickDrillQuestions, pickSingleWrongQuestion, pickSameKpQuestions, resolveFilteredWrongDrillQuestions, executeMasterSingleWrongWithConfirm, executeMasterAllWrongWithConfirm, toggleQuestionFavorite } from "../services/drillLauncherService";
import { groupAdjacent } from "../../../core/session";
import { playSuccessChime, playCelebrationChord } from "@/libs/sound";
import { escapeHtml } from "../../../libs/sanitize";
import type { SiblingItem } from "@/core/materialContext";
import { formatPlanReason, buildDailyPlanSchedule, updateDailyPlanTrace } from "../services/dailyPlanService";
import { saveReciteSnapshot, initReciteSession, getReciteTtsPayload, executeReciteRating, advanceReciteState, clearReciteSnapshot, prepareRetryForgotState, extractForgotReciteQuestions, pushForgotReciteToCards, pushForgotReciteToActions } from "../services/reciteStudioService";
import { ttsSpeak } from "@/core/tts";
import { parseAndStartChallenge } from "../services/challengeService";
import { copyTodayStudyReport, syncBankQuestionsToDoc } from "../services/bankDocSyncService";
import { loadChunk } from "@/libs/chunk-loader";
import { resolveGlobalTabDropAction, makeFileEventProxy, importBankFromSyZipFile } from "../services/bankPackageService";
import { queryCheckinStreak } from "../services/checkinBridgeService";
import { editQuestionReflection, updateReflectionMapState, loadSessionReflections } from "../services/reflectionMisdiagnosisService";
import { toggleChoice, isChoiceQuestion } from "@/core/answerChoices";
import { isGroupBatchBoundary, DEFAULT_GROUP_FEEDBACK_SIZE, calculateGroupBatchSummary } from "@/core/feedbackTiming";
import { notifyPracticeFinishCard } from "@/libs/notice";
import { pushWrongsToCards, pushSessionWrongsToActions } from "../services/wrongbookEcosystemService";
import type { View } from "../practiceTypes";

export function createPracticeSessionController(host: any) {
async function createBank(nameOverride?: string, categoryOverride: import("@/core/bankCategory").BankCategory = "general") {
      const targetName = (nameOverride ?? host.newBankName).trim();
      if (!targetName || host.creating) return false;
      host.creating = true; host.errorMsg = ""; host.bankCreateError = ""; host.sampleNotice = "";
      try {
        const { bank, banks: nextBanks } = await executeCreateBank(host.app, targetName, categoryOverride);
        host.banks = nextBanks;
        host.activeBankId = bank.id;
        host.rememberBank(bank.id);
        if (nameOverride === undefined) host.newBankName = "";
        await host.refreshQuestionsAfterWrite(0);
        void host.refreshBankCounts(true);
        emitExamEvent("bank-changed", { bank: bank.id });
        host.showMessage(host.t("e2.practice.bankCreatedPrefix", "已新建题库「") + bank.name + "」✓", 2400, "info");
        return true;
      } catch (e) {
        const msg = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.bankCreateError = msg;
        host.showMessage(msg, 3500, "error");
        return false;
      } finally { host.creating = false; }
    }

async function createSampleBank(kind: SampleBankKind | Event = "general") {
      const actualKind = normalizeSampleBankKind(kind);
      if (host.creating) return;
      host.creating = true; host.creatingSample = true;
      host.errorMsg = ""; host.bankCreateError = ""; host.sampleNotice = "";
      let currentTargetName = "";
      try {
        const res = await executeCreateSampleBank(host.app, actualKind);
        currentTargetName = res.targetName;
        host.banks = res.banks;
        host.activeBankId = res.bank.id;
        host.rememberBank(res.bank.id);
        host.questions = []; host.questionsLoaded = false; host.sectionSel = null; host.plan = null;
        host.view = "entry";
        await host.refreshQuestionsAfterWrite(res.targetCount);
        emitExamEvent("bank-changed", { bank: res.bank.id });
        host.sampleNotice = formatSampleNoticeText(host.questions.length, res.targetCount, Boolean(host.questionsError), host.t);
      } catch (e) {
        host.bankCreateError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        const { retainedBank, banks: nextBanks } = resolveRetainedSampleBank(host.app, currentTargetName);
        host.banks = nextBanks;
        if (retainedBank) {
          host.activeBankId = retainedBank.id;
          host.rememberBank(retainedBank.id);
          host.questions = []; host.questionsLoaded = false; host.sectionSel = null; host.plan = null;
          host.view = "entry";
          await host.loadQuestions();
          host.rebuildPlan();
        }
      } finally { host.creating = false; host.creatingSample = false; }
    }

function rememberBank(id: string) {
      if (id) host.writeLocal(host.BANK_PREF_KEY, id);
      else host.removeLocal(host.BANK_PREF_KEY);
    }

async function onBankSwitch() {
      if (host.siyuanImportPreviewBankId && host.siyuanImportPreviewBankId !== host.activeBankId && !host.importBusy) {
        host.siyuanImportReport = null; host.siyuanTrialConfirmed = []; host.siyuanTrialNote = "";
        host.siyuanImportPreviewBankId = "";
        host.siyuanImportError = host.t("import.bankChanged");
      }
      if (host.session && host.session.state.bankId && host.session.state.bankId !== host.activeBankId) {
        host.session = null;
        host.sessionRev++;
      }
      host.rememberBank(host.activeBankId);
      host.questions = [];
      host.questionsLoaded = false;
      host.sectionSel = null;
      host.questionsError = "";
      host.plan = null;
      await host.loadQuestions();
      host.dataRev++;
      host.rebuildPlan();
      emitExamEvent("bank-changed", { bank: host.activeBankId });
    }

async function removeActiveBank(bankIdToRemove?: string) {
      const targetId = bankIdToRemove || host.activeBankId;
      if (!targetId || !host.app || host.importBusy || host.mSaving) return;
      const targetBank = host.banks.find((b) => b.id === targetId);
      const res = await executeRemoveBankWithConfirm({
        app: host.app,
        activeBankId: targetId,
        bankName: targetBank?.name ?? host.bankName,
        confirmDialogSync,
        showMessage: host.showMessage,
        t: host.t,
      });
      if (res.removed && res.nextBanks) {
        host.banks = res.nextBanks;
        if (targetId in host.bankMetrics) {
          const restMetrics = { ...host.bankMetrics };
          delete restMetrics[targetId];
          host.bankMetrics = restMetrics;
        }
        if (host.activeBankId === targetId) {
          host.activeBankId = res.nextActiveBankId ?? "";
          host.rememberBank(host.activeBankId);
          if (host.activeBankId) {
            await host.onBankSwitch();
          } else {
            host.questions = [];
            host.questionsLoaded = true;
            host.plan = null;
            emitExamEvent("bank-changed", { bank: "" });
          }
        }
      }
    }

function closeRail() { host.railOpen = false; host.menuBtn?.focus(); }

function switchView(next: View) {
      if (next === "session") {
        // leave blindFlashMode as configured by startCustomDrill
      } else {
        host.blindFlashMode = false;
        host.blindFlashRevealed = false;
      }
      if (host.view === "session" && next !== "session") {
        host.clearAutoNext();
        disarmExamHistory();
        if (host.app && host.session && host.session.phase === "running") {
          void host.app.saveSession().catch(() => undefined);
        }
        if (host.sessionDone || (host.session && host.session.phase !== "running")) {
          host.session = null;
          host.sessionDone = null;
        }
      } else if (host.view === "recite" && next !== "recite") {
        disarmExamHistory();
        if (host.reciteDone) {
          host.reciteQueue = [];
          host.reciteDone = false;
        }
      }
      host.errorMsg = "";
      host.view = next;
      // 考试-4：切换主视图后回到主滚动顶部，避免沿用上一视图的 scrollTop 使错题本统计条/页头半截被顶栏裁住。
      void tick().then(() => host.scrollMainToTop());
      if (next === "banks") {
        void host.refreshBankCounts();
      }
    }

async function onTaskNav(target: "today" | "wrong" | "bank" | "marketplace" | "create" | "mock" | "report") {
      if (target === "wrong") {
        host.dataRev++;
        host.switchView("wrongbook");
        void host.loadQuestions();
        return;
      }
      if (target === "marketplace") {
        host.marketplaceReturnView = "banks";
        host.switchView("marketplace");
        return;
      }
      if (target === "mock") {
        if (host.questions.length < 3) {
          const { confirmDialogSync } = await import("../../../libs/dialog");
          const proceed = await confirmDialogSync({
            title: "全真模拟考场使用说明",
            content: `<p style="margin:0 0 8px;font-size:13.5px;line-height:1.6">全真模考提供标准限时交卷、模考答题卡与防漏答强校验。</p><p class="lv-hint" style="text-align:left;line-height:1.55">当前题库仅有 <b>${host.questions.length}</b> 题，至少需要 3-5 道试题才能组建完整模拟卷。<br/>点击「确定」仍打开考场；点击「取消」前往出题录题。</p>`,
          });
          if (!proceed) {
            host.switchView("manual");
            return;
          }
        }
        host.showMessage(host.t("e2.practice.openingMockExam", "正在打开全真模拟考场… ✓"), 2600, "info");
        host.plugin.openMock?.();
        return;
      }
      if (target === "report") {
        host.showMessage(host.t("e2.practice.openingReportCenter", "正在打开学情诊断与复盘报告中心… ✓"), 2600, "info");
        host.plugin.openReport?.();
        return;
      }
      const res = resolveTaskNavigation(target, () => { host.plugin.openMock?.(); }, () => { host.plugin.openReport?.(); });
      if (res.nextView) {
        host.switchView(res.nextView);
        if (res.nextView === "entry" || res.nextView === "browse") void host.loadQuestions();
      }
    }

async function negotiateStart(qs: Question[], mode: string, bankId = host.activeBankId): Promise<boolean> {
      host.sessionSeed = host.sessionSeed || randomSeedId(); // 65-05：调用方可预置（快速刷题抽题与卷序同种子）
      const { confirmDialogSync } = await import("../../../libs/dialog");
      const res = await executeNegotiateSessionStart({
        app: host.app,
        questions: qs,
        mode,
        bankId,
        interleave: host.materialInterleave,
        seed: host.sessionSeed,
        confirmDialogSync,
        t: host.t,
      });
      if (res.session) {
        host.session = res.session;
        host.syncSessionScratchpad(res.session);
        host.trails.clear();
        host.answerClock = startClock();
        return true;
      }
      if (res.error) {
        host.errorMsg = host.offline ? host.t("state.offlineHint") : res.error;
        host.showMessage(host.errorMsg, 4200, "error");
      }
      return false;
    }

async function safeStart(qs: Question[], mode: string, follow: () => void): Promise<boolean> {
      if (!(await host.negotiateStart(qs, mode))) return false;
      host.blindFlashMode = false;
      host.blindFlashRevealed = false;
      follow();
      host.restoreQuestionControls();
      return true;
    }

async function startExternalPractice(qids: string[], targetBankId?: string) {
      if (host.externalStartBusy) return;
      const bankId = String(targetBankId ?? "");
      if (!bankId || !host.banks.some((b) => b.id === bankId)) {
        host.errorMsg = host.t("query.bankMissing");
        host.loading = false;
        host.showMessage(host.errorMsg, 4200, "error");
        return;
      }
      host.externalStartBusy = true;
      try {
        // 先在局部读取目标库；只有用户确认并成功启动后才切换 UI 当前库。
        // 这样冲突对话框取消时不会让现有会话与顶部题库选择器错位。
        const all = (bankId === host.activeBankId ? await host.loadQuestions() : await host.app.listQuestions(bankId)) as typeof host.questions;
        if (bankId === host.activeBankId && host.questionsError) throw new Error(host.questionsError);
        const { picked, missingNotice, emptyNotice } = resolveExternalTargetQuestions(all, qids, host.t);
        if (missingNotice) host.showMessage(missingNotice, 3600, "info");
        if (!picked.length) {
          if (emptyNotice) host.showMessage(emptyNotice, 3200, "info");
          host.loading = false;
          return;
        }
        // 其他板块可能先创建了会话再发事件（例如模考复盘/报告行动重练）。
        // 复用同一活动会话，让已挂载的练习台接管它，而不是再次弹出冲突对话框。
        const existing = host.app.currentSession();
        const pickedIds = new Set(picked.map((q) => q.id));
        const existingIds = existing?.phase === "running" ? new Set(existing.state.qids) : null;
        if (existing && existing.phase === "running" && existing.state.bankId === bankId && existingIds && existingIds.size === pickedIds.size && [...pickedIds].every((id) => existingIds.has(id))) {
          host.session = existing;
          host.syncSessionScratchpad(existing);
          host.answerClock = startClock();
        } else if (!(await host.negotiateStart(groupAdjacent(picked), "query", bankId))) return;
        host.activeBankId = bankId;
        host.rememberBank(bankId);
        host.questions = all;
        host.questionsLoaded = true;
        host.questionsError = "";
        host.sectionSel = null;
        host.sectionTree = [];
        host.rebuildQrefView();
        host.rebuildPlan();
        host.enterSessionView();
        host.restoreQuestionControls();
      } catch (e) {
        host.errorMsg = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.showMessage(host.errorMsg, 4200, "error");
      } finally {
        host.externalStartBusy = false;
        host.loading = false;
      }
    }

async function startDrill(mode: string, difficulty?: string) {
      host.errorMsg = "";
      host.sessionSeed = randomSeedId();
      const qs = await host.loadQuestions();
      if (host.questionsError) {
        host.errorMsg = host.questionsError;
        host.showMessage(host.t("entry.loadError"), 2800, "error");
        return;
      }
      let dueFirst: Question[] = [];
      if (mode === "daily") {
        try {
          dueFirst = await host.app.dueQuestions(host.bankName, qs.filter((q) => q.type !== "material"));
        } catch {
          dueFirst = [];
        }
      }
      const res = pickDrillQuestions({
        app: host.app,
        questions: qs,
        mode,
        sessionSeed: host.sessionSeed,
        dailyGoal: Number(host.plugin.settingUtils?.get?.("dailyGoal") ?? 10),
        quickAvoidDays: Number(host.plugin.settingUtils?.get?.("quickAvoidDays") ?? 3),
        desiredRetention: Number(host.plugin.settingUtils?.get?.("desiredRetention") ?? 0.9) || 0.9,
        dueFirst,
        // 考前急救真引擎需要目标考期才能计算 urgency/防疲劳上限；与 rebuildPlan（L3046）同口径。
        examDate: String(host.plugin.settingUtils?.get?.("examDate") ?? "").trim(),
        difficulty: difficulty ?? host.drillDifficulty ?? "",
      });
      if (res.info) { host.showMessage(host.t(res.info, res.info), 2800, "info"); return; }
      if (res.error) { host.errorMsg = host.t(res.error, res.error); return; }
      if (!res.picked.length) return;

      await host.safeStart(groupAdjacent(res.picked), mode, () => {
        if (mode === "wrong") host.shuffleOptions = host.wrongShuffleOptions ?? true;
        host.enterSessionView();
        host.restoreQuestionControls();
      });
    }

async function startWrongFor(qid: string) {
      host.errorMsg = "";
      const all = host.questions.length ? host.questions : await host.loadQuestions();
      const q = pickSingleWrongQuestion(all, qid);
      if (!q) { host.showMessage(host.t("query.empty"), 3200, "info"); return; }
      await host.safeStart(groupAdjacent([q]), "wrong", () => {
        host.shuffleOptions = host.wrongShuffleOptions ?? true;
        host.enterSessionView();
      });
    }

async function startSameKpFor(qid: string) {
      host.errorMsg = "";
      const all = host.questions.length ? host.questions : await host.loadQuestions();
      const related = pickSameKpQuestions(all, qid);
      if (!related.length) { host.showMessage(host.t("state.noSameKp"), 2800, "info"); return; }
      await host.safeStart(groupAdjacent(related), "same-kp", () => {
        host.enterSessionView();
      });
    }

async function startFilteredFocusDrill() {
      if (!host.shownQuestions.length) return;
      const qs = host.shownQuestions.filter((q) => q.type !== "material");
      if (!qs.length) {
        host.showMessage(host.t("e2.practice.noFilteredPractice", "当前筛选题目中无可用练习题"), 2500, "info");
        return;
      }
      await host.safeStart(groupAdjacent(qs), "quick", () => {
        host.enterSessionView();
        host.restoreQuestionControls();
        host.showMessage(host.t("e2.practice.filteredSpecialTrainingPrefix", "已开启当前筛选专项目标特训（共 ") + qs.length + host.t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
      });
    }

async function startFilteredWrongDrill() {
      if (!host.filteredWrongQueue.length) { host.showMessage(host.t("wrongbook.noFiltered"), 2600, "info"); return; }
      const all = await host.loadQuestions();
      const qs = resolveFilteredWrongDrillQuestions(all, host.filteredWrongQueue);
      if (!qs.length) return;
      await host.safeStart(qs, "wrong", () => {
        host.shuffleOptions = host.wrongShuffleOptions ?? true;
        host.enterSessionView();
      });
    }

async function startCbmDrill(kind: "highrisk" | "fragile") {
      const targetList = kind === "highrisk" ? host.cbmHighrisk : host.cbmFragile;
      if (!targetList.length) return;
      const all = host.questions.length ? host.questions : await host.loadQuestions();
      const qs = resolveFilteredWrongDrillQuestions(all, targetList);
      if (!qs.length) return;
      await host.safeStart(qs, "wrong", () => {
        host.shuffleOptions = host.wrongShuffleOptions ?? true;
        host.enterSessionView();
      });
    }

async function startCustomDrill(qids: string[], opts?: { blindFlashMode?: boolean }) {
      if (!qids.length) return;
      const all = host.questions.length ? host.questions : await host.loadQuestions();
      const qs = all.filter((q) => qids.includes(q.id));
      if (!qs.length) return;
      const useBlind = Boolean(opts?.blindFlashMode);
      await host.safeStart(qs, "wrong", () => {
        host.blindFlashMode = useBlind;
        host.blindFlashRevealed = false;
        host.shuffleOptions = host.wrongShuffleOptions ?? true;
        host.enterSessionView();
      });
    }

function rateBlindFlash(remembered: boolean) {
      if (!host.session || !host.blindFlashMode || host.blindFlashBusy) return;
      const q = host.session.current;
      if (!q) return;
      host.blindFlashBusy = true;
      try {
        host.resumePausedPracticeClocks();
        const timeMs = elapsedClockMs(host.answerClock);
        const r = host.session.submit(remembered ? "盲练记住" : "盲练仍错", timeMs, {
          overrideVerdict: remembered ? "correct" : "wrong",
        });
        if (!r) {
          host.blindFlashRevealed = false;
          host.lastNextAt = 0;
          host.nextQuestion();
          return;
        }
        if (q.analysis) host.addExposure(q.id, "analysis", false);
        const qExposures = host.session.getExposures(q.id);
        recordSessionAttempt({
          app: host.app,
          session: host.session,
          q,
          submitResult: r,
          timeMs,
          confidenceSel: host.confidenceSel,
          helpMode: host.session.helpModeOf(q.id),
          isRecalled: true,
          exposures: qExposures.length ? qExposures : undefined,
          trail: host.trails.get(q.id),
        });
        void host.app.saveSession().catch(() => undefined);
        host.scheduleDebouncedDraftSave();
        host.dataRev++;
        if (remembered && host.soundEnabled) playSuccessChime();
        host.blindFlashRevealed = false;
        // 直接清零节流时间戳推进下一题，杜绝连击 80ms 内停留在原地重复计分
        host.lastNextAt = 0;
        host.nextQuestion();
      } finally {
        host.blindFlashBusy = false;
      }
    }

async function masterWrong(qid: string) {
      if (host.wrongBusyId || !host.app) return;
      host.wrongBusyId = qid;
      try {
        const question = host.questionMap.get(qid);
        const { confirmDialogSync } = await import("../../../libs/dialog");
        const confirmed = await executeMasterSingleWrongWithConfirm({
          app: host.app,
          qid,
          stem: escapeHtml(question?.stem.slice(0, 100) ?? qid),
          confirmFn: confirmDialogSync,
          showMessage: host.showMessage,
          t: host.t,
          offline: host.offline,
        });
        if (confirmed) {
          host.dataRev++;
          if (host.soundEnabled) playCelebrationChord();
        }
      } finally { host.wrongBusyId = ""; }
    }

async function masterAllWrong() {
      if (host.bulkMasterBusy || !host.wrongList.length) return;
      const { confirmDialogSync } = await import("../../../libs/dialog");
      host.bulkMasterBusy = true;
      try {
        const res = await executeMasterAllWrongWithConfirm(host.app, host.wrongList, confirmDialogSync, host.showMessage, host.t);
        if (res.confirmed) host.dataRev++;
      } finally { host.bulkMasterBusy = false; }
    }

async function toggleFavQuestion(q: (Question & { blockId?: string; fav?: boolean }) | undefined) {
      if (!q || !host.app || host.favBusy) return;
      host.favBusy = true;
      try {
        const nextFav = await toggleQuestionFavorite(host.app, q, host.showMessage, host.offline, host.t);
        host.questions = host.questions.map((item) => (item.id === q.id ? { ...item, fav: nextFav } : item));
        host.dataRev++;
      } catch {
        /* 错误已由 toggleQuestionFavorite 经 showMessage 提示，此处吸收避免未捕获 Promise 拒绝 */
      } finally { host.favBusy = false; }
    }

function jumpToSibling(sib: SiblingItem) {
      if (!host.session || sib.sessionCursor === undefined) return;
      if (host.session.jumpTo(sib.sessionCursor)) {
        host.clearReciteSubmitTimer();
        host.resetSessionViewState();
        host.answerClock = startClock();
        host.hideOptions = false;
        host.recallDraft = "";
        host.leakPending = null;
        host.restoreQuestionControls();
        host.sessionRev++;
      }
    }

function planReasonText(p: NonNullable<typeof host.plan>): string {
      return formatPlanReason(p, host.t);
    }

function rebuildPlan(dueFirst?: Question[]) {
      if (!host.app) { host.plan = null; return; }
      const res = buildDailyPlanSchedule({
        app: host.app,
        questions: host.questions,
        examDate: String(host.plugin.settingUtils?.get?.("examDate") ?? "").trim(),
        sprintDays: Number(host.plugin.settingUtils?.get?.("sprintDays") ?? 14),
        dailyGoal: Number(host.plugin.settingUtils?.get?.("dailyGoal") ?? 10),
        examProfilesRaw: String(host.plugin.settingUtils?.get?.("examProfiles") ?? ""),
        dueFirst,
      });
      host.plan = res.plan;
      host.planTime = res.planTime;
      host.examProfileList = res.examProfileList;

      if (dueFirst === undefined && host.app.kernelOnline && host.bankName && host.practiceQuestions.length > 0) {
        void host.app
          .dueQuestions(host.bankName, host.practiceQuestions)
          .then((due) => {
            if (due?.length) host.rebuildPlan(due);
          })
          .catch(() => undefined);
      }

      void updateDailyPlanTrace(host.app, host.plan.queue.length)
        .then((trace) => { host.planTrace = trace; })
        .catch((e: unknown) => { host.showMessage(sanitizeLvUserError(e), 3600, "error"); });
    }

async function startToday() {
      host.errorMsg = "";
      const qs = (await host.loadQuestions()).filter((q) => q.type !== "material");
      if (!qs.length) { host.errorMsg = host.t("state.emptyBank"); host.showMessage(host.t("state.emptyBank"), 2800, "info"); return; }
      // FSRS 到期优先（docs/11 S8：dueFirst 供给；离线/无卡自然为空）
      let due: Question[];
      try { due = await host.app.dueQuestions(host.bankName, qs); } catch { due = []; }
      host.rebuildPlan(due);
      const queue = host.todayQueueFor(qs, host.plan?.queue ?? []);
      await host.safeStart(queue, host.plan?.mode === "sprint" ? "cram" : "daily", () => {
        host.enterSessionView();
      });
    }

function jumpToSource(e?: MouseEvent | KeyboardEvent) {
      const q = host.reciteQueue[host.reciteCursor] as Question & { blockId?: string; rootId?: string };
      if (q?.rootId) host.openInSiYuan(q.rootId, q.blockId, { event: e });
    }

function persistReciteSnapshot(): Promise<void> {
      return saveReciteSnapshot(host.app, host.activeBankId, {
        queue: host.reciteQueue,
        cursor: host.reciteCursor,
        revealed: host.reciteRevealed,
        done: host.reciteDone,
        hint: host.reciteHint,
        ratings: host.reciteRatings,
        sessionId: host.reciteSessionId,
      }).catch(() => undefined);
    }

async function startRecite() { void 0;
      const all = (host.questions.length ? host.questions : await host.loadQuestions()).filter((q) => q.type !== "material");
      if (host.questionsError) {
        host.errorMsg = host.questionsError;
        host.showMessage(host.t("entry.loadError"), 2800, "error");
        return;
      }
      const groupSize = Number(host.plugin.settingUtils?.get?.("reciteGroupSize") ?? 15) || 15;
      const s = initReciteSession(host.app, all, groupSize);
      if (!s) { host.errorMsg = host.t("state.emptyBank"); return; }
      host.reciteQueue = s.queue; host.reciteCursor = s.cursor; host.reciteRevealed = s.revealed;
      host.reciteDone = s.done; host.reciteHint = s.hint; host.reciteRatings = s.ratings; host.reciteSessionId = s.sessionId;
      host.reciteClock = startClock();
      await host.persistReciteSnapshot();
      if (host.view !== "session" && host.view !== "recite") host.sessionSourceView = host.view;
      host.view = "recite";
      host.armPracticeExamHistory();
      void tick().then(() => host.scrollMainToTop());
      if (host.reciteAutoTts) {
        const payload = getReciteTtsPayload(host.reciteQueue[0], "stem", host.ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

function revealRecite() {
      host.reciteRevealed = true;
      host.persistReciteSnapshot();
      if (host.reciteAutoTts) {
        const payload = getReciteTtsPayload(host.reciteQueue[host.reciteCursor], "answer", host.ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

async function rateSelf(rating: 1 | 2 | 3 | 4) {
      if (host.reciteSaving) return;
      const q = host.reciteQueue[host.reciteCursor];
      if (!q) return;
      host.reciteSaving = true;
      host.reciteError = "";
      try {
        host.resumePausedPracticeClocks();
        const elapsedMs = elapsedClockMs(host.reciteClock);
        const res = await executeReciteRating({
          app: host.app,
          bankName: host.bankName,
          q: q as Question & { blockId?: string },
          rating,
          sessionId: host.reciteSessionId,
          guard: host.reciteGuard,
          timeMs: elapsedMs,
        });
        if (!res) return;
        host.reciteOutcome = res.outcome;
        const adv = advanceReciteState(host.reciteCursor, host.reciteQueue.length, host.reciteRatings, rating, host.reciteQueue);
        host.reciteRatings = adv.ratings;
        host.reciteHint = adv.hint;
        host.reciteCursor = adv.nextCursor;
        host.reciteRevealed = adv.revealed;
        host.reciteDone = adv.done;
        host.speechEvalResult = null; host.speechRecording = false;
        host.reciteClock = startClock();
        if (adv.done) {
          disarmExamHistory();
          await clearReciteSnapshot(host.app).catch(() => undefined);
          await host.app.flush().catch(() => undefined);
          host.dataRev++;
          host.rebuildPlan();
          emitExamEvent("session-ended", {
            sessionId: host.reciteSessionId,
            mode: "recite",
            total: adv.ratings.length,
            correct: adv.ratings.filter((x) => x >= 3).length,
            wrong: adv.ratings.filter((x) => x < 3).length,
          });
          void host.runCheckinBridge({ id: host.reciteSessionId, total: adv.ratings.length, correct: adv.ratings.filter((x) => x >= 3).length }).catch((e: unknown) => host.showMessage(sanitizeLvUserError(e), 4200, "error"));
        } else {
          await host.persistReciteSnapshot();
          if (host.reciteAutoTts && adv.nextQuestion) {
            const payload = getReciteTtsPayload(adv.nextQuestion, "stem", host.ttsSlowRate);
            if (payload) ttsSpeak(payload.text, payload.options);
          }
        }
      } catch (e) {
        host.reciteError = sanitizeLvUserError(e);
        host.reciteOutcome = null;
      } finally {
        host.reciteSaving = false;
      }
    }

async function exitRecite() {
      const keepProgress = !host.reciteDone && host.reciteRatings.length > 0;
      if (keepProgress) {
        const { confirmDialogSync } = await import("../../../libs/dialog");
        const ok = await confirmDialogSync({
          title: host.t("recite.exit"),
          content: host.t("session.exitConfirm"),
        });
        if (!ok) return;
      }
      disarmExamHistory();
      // 文案承诺"保留进度（下次可继续）"：未完成且有自评时保留快照与内存队列，
      // 让首页续做卡可用；已完成（adv.done 时已清快照）或零进度才真正清空。
      if (keepProgress) {
        await host.persistReciteSnapshot().catch(() => undefined);
      } else {
        await clearReciteSnapshot(host.app).catch(() => undefined);
      }
      await host.app?.flush().catch(() => undefined);
      const fallbackTarget = host.sessionSourceView && host.sessionSourceView !== "session" && host.sessionSourceView !== "recite" ? host.sessionSourceView : "entry";
      host.view = fallbackTarget;
      host.sessionSourceView = "entry";
      if (!keepProgress) {
        host.reciteQueue = []; host.reciteRevealed = false; host.reciteDone = false; host.reciteHint = 0; host.reciteRatings = [];
        host.reciteClock = idleClock();
      }
      host.reciteGuard.clear(); host.reciteOutcome = null;
    }

async function importChallengeCode() {
      const { inputDialogSync, confirmDialogSync } = await import("../../../libs/dialog");
      const code = await inputDialogSync({ title: host.t("challenge.importTitle"), placeholder: host.t("challenge.importPlaceholder") });
      if (!code?.trim()) return;
      try {
        if (host.app.currentSession()?.phase === "running") {
          const ok = await confirmDialogSync({
            title: host.t("session.conflictTitle"),
            content: host.t("session.conflictBody"),
          });
          if (!ok) return;
          await host.app.discardSession();
        }
        host.session = await parseAndStartChallenge(host.app, code, host.activeBankId, host.t);
        host.syncSessionScratchpad(host.session);
        host.enterSessionView();
        host.restoreQuestionControls();
      } catch (e) {
        host.errorMsg = sanitizeLvUserError(e);
        host.showMessage(host.t("e2.practice.challengeCodeImportFailedPrefix", "导入挑战码失败：") + host.errorMsg, 4000, "error");
      }
    }

function retryForgotRecite() {
      const s = prepareRetryForgotState(host.reciteQueue, host.reciteRatings);
      if (!s) return;
      host.reciteQueue = s.queue;
      host.reciteCursor = s.cursor;
      host.reciteRevealed = s.revealed;
      host.reciteDone = s.done;
      host.reciteHint = s.hint;
      host.reciteRatings = s.ratings;
      host.reciteSessionId = s.sessionId;
      host.reciteClock = startClock();
      host.persistReciteSnapshot();
      if (host.reciteAutoTts) {
        const payload = getReciteTtsPayload(host.reciteQueue[0], "stem", host.ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

async function reciteForgotToCard() {
      if (!host.activeBankId || !host.app) return;
      const forgot = extractForgotReciteQuestions(host.reciteQueue, host.reciteRatings);
      await pushForgotReciteToCards(host.app, host.activeBankId, host.bankName, forgot, host.showMessage, host.t);
    }

async function reciteForgotToActions() {
      if (!host.app) return;
      const forgot = extractForgotReciteQuestions(host.reciteQueue, host.reciteRatings);
      await pushForgotReciteToActions(host.app, forgot, host.reciteSessionId, host.t, host.showMessage);
    }

function copyTodayReportMarkdown() {
      return copyTodayStudyReport(
        {
          bankName: host.bankName,
          todayDone: host.todayDone,
          dailyGoal: host.dailyGoalN,
          goalPct: host.goalPct,
          streakDays: host.streakDays,
          wrongCount: host.wrongList.length,
          eliminatedCount: host.eliminatedCount,
          clearPct: host.clearPct,
          planAdvice: host.plan ? host.planReasonText(host.plan) : undefined,
        },
        host.showMessage,
        host.t,
      );
    }

async function syncBankDocs() {
      if (!host.activeBankId || host.syncDocsBusy) return;
      host.syncDocsBusy = true;
      try {
        const res = await syncBankQuestionsToDoc(host.app, host.activeBankId, host.bankName, host.showMessage, host.t);
        if (res) host.lastSyncedDocs = res;
      } finally {
        host.syncDocsBusy = false;
      }
    }

async function downloadTemplate() {
      try {
        const mod = await loadChunk<{ downloadImportTemplate: () => Promise<void> }>("studio-import");
        await mod.downloadImportTemplate();
      } catch (err) {
        host.showMessage(host.t("e2.practice.templateEngineLoadFailedPrefix", "模板生成引擎加载失败：") + sanitizeLvUserError(err), 4000, "error");
      }
    }

function onDrop(e: DragEvent) {
      if (!host.tabRoot?.getClientRects().length || !host.tabRoot.contains(e.target as Node) || host.importBusy || host.creating) return;
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const route = resolveGlobalTabDropAction(file.name, file, host.hasBank);
      if (route.action === "need_bank" || route.action === "unsupported") {
        host.errorMsg = host.t(route.errorKey);
      } else if (route.action === "excel") {
        host.pushImportSeed({ file: route.file, subTab: "standard" });
        host.view = "import";
      } else if (route.action === "zip") {
        host.errorMsg = "";
        if (host.hasBank && !/\.sy\.zip$/i.test(route.file.name)) {
          host.pushImportSeed({ file: route.file, subTab: "standard" });
          host.view = "import";
        } else {
          void host.importBank(host.inputLike(route.file) as unknown as Event);
        }
      }
    }

function inputLike(file: File): { target: HTMLInputElement } {
      return makeFileEventProxy(file) as unknown as { target: HTMLInputElement };
    }

async function importBank(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const res = await importBankFromSyZipFile(host.app, file, host.t);
        host.banks = host.app.listBanks();
        host.showMessage(res.message, 4600, "info");
        void host.loadQuestions();
      } catch (err) {
        host.showMessage(sanitizeLvUserError(err), 4200, "error");
      } finally { input.value = ""; }
    }

function resumeRecite() {
      if (!host.reciteQueue.length || host.reciteDone) return;
      if (host.view !== "session" && host.view !== "recite") host.sessionSourceView = host.view;
      host.reciteClock = startClock();
      host.view = "recite";
      host.armPracticeExamHistory();
      void tick().then(() => host.scrollMainToTop());
      if (host.reciteAutoTts && host.reciteQueue[host.reciteCursor]) {
        const payload = getReciteTtsPayload(host.reciteQueue[host.reciteCursor], "stem", host.ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

async function discardRecite() {
      if (host.reciteDiscardBusy) return;
      host.reciteDiscardBusy = true;
      try {
        const ok = await confirmDialogSync({
          title: host.t("recite.discardTitle", "放弃本次背诵？"),
          content: host.t("recite.discardConfirm", "将清空本次未完成背诵的进度，且无法恢复；已产生的自评记录不受影响。"),
          confirmText: host.t("resume.discard", "放弃"),
          cancelText: host.t("resume.continue", "继续背诵"),
          dialogClass: "lv-exam-exit-dialog",
        });
        if (!ok) return;
        disarmExamHistory();
        await clearReciteSnapshot(host.app);
        await host.app?.flush();
        host.reciteQueue = [];
        host.reciteCursor = 0;
        host.reciteRevealed = false;
        host.reciteDone = false;
        host.reciteHint = 0;
        host.reciteRatings = [];
        host.reciteSessionId = "";
        host.reciteClock = idleClock();
        host.reciteGuard.clear();
        host.reciteOutcome = null;
      } catch (e) {
        host.resumeError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.showMessage(host.resumeError, 4200, "error");
      } finally {
        host.reciteDiscardBusy = false;
      }
    }

async function discardSessionWithConfirm(): Promise<void> {
      if (host.exitBusy) return;
      host.exitBusy = true;
      try {
        const ok = await confirmDialogSync({
          title: host.t("session.discardTitle", "放弃本次练习？"),
          content: host.t("session.discardConfirm", "将清空本次未完成练习的草稿与进度，且无法恢复；已提交的作答记录不受影响。"),
          confirmText: host.t("resume.discard", "放弃"),
          cancelText: host.t("resume.continue", "继续做题"),
          dialogClass: "lv-exam-exit-dialog",
        });
        if (!ok) return;
        if (host.session && host.app) {
          flushAbandonedSessionExposures(host.app, host.session, host.session.exposureMap());
        }
        await host.app?.discardSession();
        host.session = null;
        host.resumeError = "";
      } catch (e) {
        host.resumeError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.showMessage(host.resumeError, 4200, "error");
      } finally {
        host.exitBusy = false;
      }
    }

async function resume(): Promise<boolean> {
      if (host.resumeBusy || !host.app) return false;
      host.resumeBusy = true;
      host.resumeError = "";
      try {
        const res = await executeSessionResume(host.app, host.loadQuestions, host.activeBankId);
        if (res.session) {
          host.session = res.session;
          host.syncSessionScratchpad(res.session);
          if (res.sessionDone) {
            host.sessionDone = res.sessionDone;
            host.settleMode = res.session.state.mode;
            host.enterSessionView({ preserveSessionDone: true });
            host.rebuildPlan();
          } else {
            host.enterSessionView();
            host.restoreQuestionControls();
            host.answerClock = startClock(); // 首题计时基线（否则 qElapsedS 从 0 基线算出纪元秒）
          }
          host.sessionRev++;
          if (res.missingCount) host.showMessage(host.t("resume.missing").replace("{n}", String(res.missingCount)), 4200, "info");
          return true;
        }
        return false;
      } catch (e) {
        host.resumeError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.showMessage(host.resumeError, 4200, "error");
        return false;
      } finally {
        host.resumeBusy = false;
      }
    }

async function runCheckinBridge(completed?: { id: string; total: number; correct: number }) {
      const { syncSessionCheckin } = await import("../services/sessionCheckinService");
      const res = await syncSessionCheckin(host.app, host.checkinSettings(), completed, window);
      host.checkinStatus = res.status;
      host.checkinNote = res.note;
      if (res.status === "synced") await host.loadCheckinStreak();
    }

async function retryCheckinPending() {
      await host.runCheckinBridge();
    }

async function loadCheckinStreak() {
      host.checkinStreak = await queryCheckinStreak(host.checkinSettings(), window);
    }

async function editReflection(qid: string) {
      const res = await editQuestionReflection(host.app, qid, host.t);
      if (res === null) return;
      host.reflections = updateReflectionMapState(host.reflections, qid, res);
      host.showMessage(host.t("reflection.saved"), 2400, "info");
    }

async function loadReflections() {
      host.reflections = await loadSessionReflections(
        host.app,
        host.session?.answered ?? [],
        (qid) => !!host.helpShown.get(qid),
      );
    }

function addExposure(qid: string, node: string, persist = true) {
      if (!host.session || !qid || !node) return;
      host.session.addExposure(qid, node);
      host.sessionRev++;
      if (persist) void host.app?.saveSession().catch(() => undefined);
    }

function clearAutoNext() {
      if (host.speedTimer) { clearTimeout(host.speedTimer); host.speedTimer = null; }
      if (host.autoNextTimer) { clearTimeout(host.autoNextTimer); host.autoNextTimer = null; }
      if (host.autoNextInterval) { clearInterval(host.autoNextInterval); host.autoNextInterval = null; }
      host.autoNextPending = false;
      host.autoNextRemainingS = 3.5;
    }

function pickPracticeChoice(value: string) {
      const q = host.session?.current;
      if (!q || host.feedback) return;
      host.selected = toggleChoice(q.type, host.selected, value);
      host.session.setDraft(q.id, host.selected);
      host.trailInput(q.id, host.selected);
      host.scheduleDebouncedDraftSave();

      // 答对自动翻题 (FLOW-01) 与极速刷题：单选或判断题选定后自动提交判分
      if ((host.speedDrillEnabled || host.autoNextOnCorrect) && (q.type === "single" || q.type === "judge") && host.selected) {
        host.submitAnswer();
      }
    }

async function toggleUserTag(tag: string) {
      const q = host.session?.current;
      if (!q) return;
      try {
        const userTags = await toggleQuestionUserTag(host.app, q, tag);
        if (userTags) {
          q.userTags = userTags;
          host.sessionRev++;
        }
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 3000, "error");
      }
    }

function restoreQuestionControls() {
      const q = host.session?.current;
      const restored = resolveQuestionRestorationState(host.session, q, !!q && isChoiceQuestion(q));
      host.feedback = restored.feedback;
      host.selected = restored.selected;
      host.draftLive = restored.draftLive;
      host.confidenceSel = ""; host.materialExpanded = false; host.answerClock = startClock();
      host.hideOptions = false; host.recallDraft = ""; host.leakPending = null;
      host.speechEvalResult = null; host.speechRecording = false;
      host.abortExplainInFlight();
      host.explainCoordinator.invalidate();
      host.explainText = ""; host.explainError = ""; host.explainQid = ""; host.explainBusy = false; host.explainFollowUp = ""; host.explainCollapsed = false; host.explainDraft = false;
      host.resetRubricDraft(); // 55-05：切题/恢复不沿用上一题的自评选择
    }

function resetRubricDraft() {
      host.rubricRatings = {};
      host.rubricNotes = {};
      host.rubricSaved = false;
      host.rubricEvalResult = null;
    }

function submitAnswer() {
      host.clearReciteSubmitTimer();
      host.clearAutoNext();
      if (!host.session || host.feedback) return;
      const q = host.session.current;
      if (!q) return;
      host.resumePausedPracticeClocks();

      // 📖 考前背题速记模式 (FLOW-02)：直接揭示参考答案与解析，不判错、不污染统计与错题本
      if (host.reciteToggle && !host.selected && !host.session.getDraft(q.id)) {
        host.feedback = { verdict: "recite", myAnswer: q.answer };
        host.lastSubmitAt = Date.now();
        if (q.analysis) host.addExposure(q.id, "analysis", false);
        host.sessionRev++;
        return;
      }

      const timeMs = elapsedClockMs(host.answerClock);
      // 选择题/判断用 selected；填空/简答用 draft
      const ans = isChoiceQuestion(q) ? host.selected : host.session.getDraft(q.id);
      if (host.hideOptions) host.session.markRecalled(q.id); // 未揭示就提交也算先回忆作答（52-02 可追溯）
      const r = host.session.submit(ans || null, timeMs);
      if (!r) {
        host.nextQuestion();
        return;
      }
      const g = r.grade;
      if (q.analysis) host.addExposure(q.id, "analysis", false); // 63-02：反馈态必然展示解析（布尔事实）
      const qExposures = host.session.getExposures(q.id);
      recordSessionAttempt({
        app: host.app,
        session: host.session,
        q,
        submitResult: r,
        timeMs,
        confidenceSel: host.confidenceSel,
        helpMode: host.session.helpModeOf(q.id),
        isRecalled: host.session.isRecalled(q.id),
        exposures: qExposures.length ? qExposures : undefined,
        trail: host.trails.get(q.id),
      });
      void host.app.saveSession().catch(() => undefined);
      host.scheduleDebouncedDraftSave();
      if (host.feedbackMode === "end") {
        // 44-01：会话末复盘——作答事件完全一致，仅对错不在逐题显示，结算页统一回看
        host.showMessage(host.t("session.recordedSilent"), 1500, "info");
        host.nextQuestion();
        return;
      }
      if (host.feedbackMode === "group") {
        // 44-01：小组延迟复盘——每 5 题统一展示小组小结卡片，平时提交静默前进
        const doneCount = (host.session.state.answered ?? []).length;
        if (isGroupBatchBoundary(doneCount, DEFAULT_GROUP_FEEDBACK_SIZE)) {
          host.groupBatchModal = calculateGroupBatchSummary(host.session.state.answered ?? [], host.groupBatchStart, doneCount);
          host.groupBatchStart = doneCount + 1;
          host.sessionRev++;
          return;
        }
        host.showMessage(host.t("session.recordedGroup"), 1200, "info");
        host.nextQuestion();
        return;
      }
      host.feedback = { verdict: g.verdict, myAnswer: g.myAnswer };
      host.lastSubmitAt = Date.now();
      if (g.verdict === "correct") {
        if (host.soundEnabled) playSuccessChime();
        // ⚡ 答对自动翻题：给出倒计时供考生扫读考点与核心解析，期间可立即翻题或停留看解析
        if ((host.autoNextOnCorrect || host.speedDrillEnabled) && !host.session.isDelayedReviewAtCurrent() && !host.reciteToggle) {
          host.clearAutoNext();
          host.autoNextPending = true;
          host.autoNextRemainingS = host.speedDrillEnabled ? 1.5 : 3.5;
          const startMs = Date.now();
          const totalMs = host.autoNextRemainingS * 1000;
          host.autoNextInterval = setInterval(() => {
            const elapsed = Date.now() - startMs;
            const remaining = Math.max(0, (totalMs - elapsed) / 1000);
            host.autoNextRemainingS = Math.round(remaining * 10) / 10;
            if (remaining <= 0) {
              host.clearAutoNext();
              host.nextQuestion();
            }
          }, 100);
        }
      } else {
        host.clearAutoNext();
      }
      host.sessionRev++; // 类实例非响应式：提交后推进读数
    }

function nextQuestion() {
      const now = Date.now();
      if (now - host.lastNextAt < 80) return;
      host.lastNextAt = now;
      host.clearReciteSubmitTimer();
      host.clearAutoNext();
      host.feedback = null; host.selected = ""; host.draftLive = ""; host.confidenceSel = ""; host.materialExpanded = false; host.answerClock = startClock();
      host.hideOptions = false; host.recallDraft = ""; host.leakPending = null; // 52-02：切题重置先回忆态（揭示/草稿不沿用上一题，U02 口径）；114-01 泄露待决随之作废
      host.abortExplainInFlight();
      host.explainCoordinator.invalidate();
      host.explainText = ""; host.explainQid = ""; host.explainBusy = false; host.explainFollowUp = ""; host.explainCollapsed = false; host.explainDraft = false;
      if (!host.session.next()) { void host.finishSession(); return; }
      host.restoreQuestionControls();
      host.sessionRev++; // 类实例非响应式：切题后刷新题面
      host.scrollMainToTop();
      void host.app.saveSession().catch(() => undefined);   // 游标推进随答随存
      host.scheduleDebouncedDraftSave();
      if (host.reciteToggle) host.scheduleReciteSubmit(); // 背题模式：切题后自动揭示答案
    }

function previousQuestion() {
      host.clearReciteSubmitTimer();
      host.clearAutoNext();
      host.abortExplainInFlight();
      host.explainCoordinator.invalidate();
      host.explainText = ""; host.explainQid = ""; host.explainBusy = false; host.explainFollowUp = ""; host.explainCollapsed = false; host.explainDraft = false;
      if (!host.session?.prev()) return;
      host.restoreQuestionControls();
      host.sessionRev++;
      host.scrollMainToTop();
      if (host.reciteToggle && !host.feedback) host.scheduleReciteSubmit(); // 背题模式：切题后自动揭示答案
    }

async function finishSession() {
      if (host.sessionFinishing) return;
      host.sessionFinishing = true;
      try {
        host.clearReciteSubmitTimer();
        host.closeExplain();
        const res = await executeSessionFinish(host.app, host.session, host.questions, window);
        host.sessionDone = res.summary;
        disarmExamHistory();
        host.settleMode = res.settleMode;
        host.rebuildPlan();

        // 同一会话只上报一次增量；队列持久化后才投递，重试复用原身份。
        if (host.session) void host.runCheckinBridge({ id: host.session.id, total: host.sessionDone.total, correct: host.sessionDone.correct })
          .catch((e: unknown) => host.showMessage(sanitizeLvUserError(e), 4200, "error"));

        // Epoch 7：交卷与结算成绩单重点提醒卡片（支持得分查看与【查看错题本】直达）
        if (host.sessionDone) {
          notifyPracticeFinishCard({
            bankName: host.bankName || "专项练习",
            total: host.sessionDone.total,
            correct: host.sessionDone.correct,
            wrong: host.sessionDone.wrong,
            onViewWrongbook: () => {
              host.view = "wrongbook";
            },
            onReviewWrongs: () => {
              void host.startFilteredWrongDrill();
            },
          });

          // 广播今日全生态活动主干流 (Epoch 7 Phase 3: lvActivity)
          lvActivity.record({
            source: "考试",
            category: "exam",
            title: `完成《${host.bankName || "专项练习"}》结算 (正确: ${host.sessionDone.correct}/${host.sessionDone.total})`,
            detail: `正确率 ${Math.round((host.sessionDone.correct / host.sessionDone.total) * 100)}% · 发现错题 ${host.sessionDone.wrong} 道`,
          });
        }
      } finally {
        host.sessionFinishing = false;
      }
    }

async function undoRecentSubmit() {
      if (!host.session || !host.app) return;
      const res = executeUndoLastAttempt(host.session, host.app);
      if (!res.undone) return;
      host.clearReciteSubmitTimer();
      host.feedback = null;
      const q = host.session.current;
      if (q) {
        if (isChoiceQuestion(q)) host.selected = res.restoredAnswer ?? "";
        else host.draftLive = res.restoredAnswer ?? "";
        host.restoreQuestionControls();
      }
      host.sessionRev++;
      await host.app.saveSession().catch(() => undefined);
      await host.app.flush().catch(() => undefined);
      host.showMessage(host.t("session.undoDone"), 2400, "info");
    }

async function wrongsToCard() {
      if (!host.session || !host.activeBankId) return;
      const wrongQs = extractSessionWrongQuestions(host.session, host.questionMap);
      await pushWrongsToCards(host.app, host.activeBankId, host.bankName, wrongQs, true, host.showMessage);
    }

async function pushCbmToCards() {
      if (!host.cbmSettle || !host.activeBankId || host.cbmPushCardsBusy) return;
      const targetIds = [...new Set([
        ...(host.cbmSettle.highrisk ?? []).map((x) => x.qid),
        ...(host.cbmSettle.fragile ?? []).map((x) => x.qid),
      ])];
      const targetQs = targetIds
        .map((id) => host.questionMap.get(id))
        .filter((q): q is NonNullable<typeof q> => Boolean(q));
      if (!targetQs.length) return;
      host.cbmPushCardsBusy = true;
      try {
        await pushWrongsToCards(host.app, host.activeBankId, `${host.bankName || "小驴考试"}·盲区定向`, targetQs, host.hasCardsPlugin, host.showMessage);
      } finally {
        host.cbmPushCardsBusy = false;
      }
    }

async function wrongsToActions() {
      if (!host.session || host.actionBusy) return;
      host.actionBusy = true; host.actionNote = "";
      try {
        const wrongQs = host.session.answered.filter((a) => a.grade.verdict === "wrong");
        const r = await pushSessionWrongsToActions(host.app, wrongQs, host.questionMap, host.session.id, host.t);
        host.actionNote = host.t("action.added").replace("{n}", String(r.added)).replace("{d}", String(r.skipped));
      } catch (e) {
        host.actionNote = sanitizeLvUserError(e);
      } finally { host.actionBusy = false; }
    }

async function exitSession() {
      host.clearReciteSubmitTimer();
      if (host.exitBusy) return;
      if (!host.session) { host.view = "entry"; return; }
      host.exitBusy = true;
      try {
        const { confirmDialogSync } = await import("../../../libs/dialog");
        const ok = await executeSessionExit(host.app, host.session, host.session.exposureMap(), !!host.sessionDone, confirmDialogSync, host.t);
        if (!ok) return;
        disarmExamHistory();
        const isFinished = !!host.sessionDone || host.session.phase !== "running";
        if (isFinished) {
          host.session = null;
        } else {
          host.sessionRev++;
        }
        host.resetSessionViewState();
        host.socraticModalOpen = false;
        host.groupBatchModal = null; host.groupBatchStart = 1;
        host.scratchpadOpen = false; host.scratchpadStore = {}; host.scratchpadShared = "";
        const fallbackTarget = host.sessionSourceView && host.sessionSourceView !== "session" && host.sessionSourceView !== "recite" ? host.sessionSourceView : "entry";
        host.view = fallbackTarget;
        host.sessionSourceView = "entry";
        host.dataRev++;
        host.rebuildPlan();
        if (fallbackTarget === "wrongbook" || fallbackTarget === "entry") {
          void host.loadQuestions().then(() => { host.dataRev++; host.rebuildPlan(); });
        }
      } catch (e) {
        host.showMessage(host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e), 4200, "error");
      } finally {
        host.exitBusy = false;
      }
    }

  return { createBank, createSampleBank, rememberBank, onBankSwitch, removeActiveBank, closeRail, switchView, onTaskNav, negotiateStart, safeStart, startExternalPractice, startDrill, startWrongFor, startSameKpFor, startFilteredFocusDrill, startFilteredWrongDrill, startCbmDrill, startCustomDrill, rateBlindFlash, masterWrong, masterAllWrong, toggleFavQuestion, jumpToSibling, planReasonText, rebuildPlan, startToday, jumpToSource, persistReciteSnapshot, startRecite, revealRecite, rateSelf, exitRecite, importChallengeCode, retryForgotRecite, reciteForgotToCard, reciteForgotToActions, copyTodayReportMarkdown, syncBankDocs, downloadTemplate, onDrop, inputLike, importBank, resumeRecite, discardRecite, discardSessionWithConfirm, resume, runCheckinBridge, retryCheckinPending, loadCheckinStreak, editReflection, loadReflections, addExposure, clearAutoNext, pickPracticeChoice, toggleUserTag, restoreQuestionControls, resetRubricDraft, submitAnswer, nextQuestion, previousQuestion, finishSession, undoRecentSubmit, wrongsToCard, pushCbmToCards, wrongsToActions, exitSession };
}
