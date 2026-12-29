/* T-W3-04: shell controller extracted from PracticeTab.svelte.
   State stays reactive in PracticeTab; this controller receives it through the host bridge. */
import { ttsSpeak } from "@/core/tts";
import { getNextStudyFontSize, detectHorizontalSwipe } from "../services/practiceKeyboardService";
import { isChoiceQuestion } from "@/core/answerChoices";
import { extractCriticalForgettingRescueQuestions } from "../services/dailyPlanService";
import { startClock, pauseClock, isClockPaused, resumeClock } from "../../../core/practiceTimer";
import { tick } from "svelte";
import { executeSetBankCategory, executeSyncBankToDoc, executeSaveWrongbookToDoc } from "../services/bankLifecycleService";
import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
import { toggleSpeechRecognitionSession } from "../services/speechRecognitionService";
import { playSuccessChime } from "@/libs/sound";
import { executeLoadQuestionRevisions, executeRestoreQuestionRevision } from "../services/questionRevisionService";
import type { Question } from "../../../core/types";
import { recordAnswerTrailInput, assignLastEditReason } from "../services/answerTrailService";
import { armExamHistory, disarmExamHistory } from "@/core/examHistoryGuard";
import { flushAbandonedSessionExposures } from "../services/sessionLifecycleService";
import { autoAlignRubricEvaluation, loadRubricArchiveAux, executeRecordRubricAssessment, exportRubricBreakdownCsvFile } from "../services/rubricAssessmentService";
import { executeClusterMergeToTarget, executeRollbackBatchWithConfirm, executeApplyBatchChanges, loadBatchUndoAux, saveBatchUndoAux, previewSyllabusText, importSyllabusToApp, exportSyllabusGapsCsv, exportErrataTemplateCsv, parseErrataFileInput, executeApplyErrata, executeApplyPaperRecall, executeApplyKpPlan } from "../services/bankGovernanceService";
import { joinBlanks } from "../../../core/structuredAnswer";
import { exportBankQuestionsCsvFile } from "../services/bankExportService";
import { filterSelectedQuestions, printQuestionsByFormat } from "../services/printPaperService";
import type { PrintPaperFormat } from "../services/printPaperService";
import { planBatchEdit, invertPlan } from "../../../core/batchEdit";
import { extractNumericSpecFields, createQuestionEditDraft, executeSaveQuestionEdit, executeChangeQuestionLifecycle } from "../services/questionEditService";
import type { QuestionLifecycleStatus } from "@/core/revision";
import { analyzeQuestionUsage } from "@/core/itemAnalysis";
import { initDisputeFormValues } from "../services/disputeGovernanceService";

export function createPracticeShellController(host: any) {
function handleTtsSpeak(text: string, opt?: any) {
      const defaultRate = Number(host.plugin.settingUtils?.get?.("ttsRate") ?? 1);
      const defaultLang = String(host.plugin.settingUtils?.get?.("ttsLang") ?? "zh-CN");
      const finalOpt: any = typeof opt === "number" ? { rate: opt } : { ...(opt || {}) };
      finalOpt.rate ??= host.ttsSlowRate ? 0.85 : defaultRate;
      finalOpt.lang ??= defaultLang;
      ttsSpeak(text, finalOpt);
    }

function cycleStudyFontSize() {
      host.studyFontSize = getNextStudyFontSize(host.studyFontSize);
      host.writeLocal("lv-exam/font-scale", host.studyFontSize);
    }

function onTouchStart(e: TouchEvent) {
      if (e.touches.length !== 1) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      host.touchPreventSwipe = Boolean(
        targetEl?.closest(
          '[data-prevent-swipe="true"], .katex-display, .math-display, .lv-math-block-wrap, [data-type="NodeTable"], .table, table, pre, .lv-math-diagram, .lv-math-plot',
        ),
      );
      host.touchStartX = e.touches[0].clientX;
      host.touchStartY = e.touches[0].clientY;
      host.touchStartTime = Date.now();
    }

function onTouchEnd(e: TouchEvent) {
      if (host.touchPreventSwipe) {
        host.touchPreventSwipe = false;
        return;
      }
      if (host.view !== "session" || !host.session) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      if (
        targetEl?.closest(
          '[data-prevent-swipe="true"], .katex-display, .math-display, .lv-math-block-wrap, [data-type="NodeTable"], .table, table, pre, .lv-math-diagram, .lv-math-plot',
        )
      ) {
        return;
      }

      const swipe = detectHorizontalSwipe(e, {
        startX: host.touchStartX,
        startY: host.touchStartY,
        startTime: host.touchStartTime,
      });
      if (!swipe) return;

      if (swipe === "next") {
        if (host.feedback || (host.session?.current && !isChoiceQuestion(host.session.current))) {
          host.nextQuestion();
        }
      } else {
        host.previousQuestion();
      }
    }

async function rescueEbbinghausNow() {
      const qs = extractCriticalForgettingRescueQuestions(host.criticalForgettingKps, host.questionMap, 10);
      if (!qs.length) return;
      await host.safeStart(qs, "quick", () => {
        host.enterSessionView();
        host.restoreQuestionControls();
        host.showMessage(host.t("e2.practice.cramCriticalPrefix", "已开启艾宾浩斯临界考点急救特训（共 ") + qs.length + host.t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
      });
    }

function rescueEbbinghausRecite() {
      const qs = extractCriticalForgettingRescueQuestions(host.criticalForgettingKps, host.questionMap, 10);
      if (!qs.length) return;
      host.reciteQueue = qs;
      host.reciteCursor = 0; host.reciteRevealed = false; host.reciteDone = false; host.reciteHint = 0; host.reciteRatings = [];
      host.reciteSessionId = `s-recite-rescue-${Date.now().toString(36)}`;
      host.reciteClock = startClock();
      host.persistReciteSnapshot();
      if (host.view !== "session" && host.view !== "recite") host.sessionSourceView = host.view;
      host.view = "recite";
      host.armPracticeExamHistory();
      void tick().then(() => host.scrollMainToTop());
      if (host.reciteAutoTts && host.reciteQueue[0]) {
        ttsSpeak(host.reciteQueue[0].stem, { lang: host.reciteQueue[0].studyMeta?.lang, rate: host.ttsSlowRate ? 0.85 : 1 });
      }
      host.showMessage(host.t("e2.practice.reciteCriticalPrefix", "已开启艾宾浩斯临界考点背诵流（共 ") + qs.length + host.t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
    }

async function setBankCategory(id: string, category: import("@/core/bankCategory").BankCategory) {
      if (!host.app) return;
      try {
        const res = await executeSetBankCategory(host.app, id, category);
        host.banks = res.banks;
        host.showMessage(host.t("e2.practice.categoryUpdatedPrefix", "题库分类已更新为：") + res.label + " ✓", 2500, "info");
      } catch (e) {
        host.showMessage(host.t("e2.practice.categoryUpdateFailedPrefix", "更新分类失败：") + sanitizeLvUserError(e), 3500, "error");
      }
    }

async function syncBankToDoc(bId: string) {
      if (!host.app) return;
      try {
        const res = await executeSyncBankToDoc(host.app, bId);
        host.lastSyncedDocs = { ...host.lastSyncedDocs, bankDocId: res.docId };
        host.showMessage(host.t("e2.practice.syncedDocPrefix", "已同步为思源笔记文档：《") + res.title + "》✓", 3500, "info");
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4000, "error");
      }
    }

async function saveWrongbookAsDoc() {
      if (!host.app || !host.filteredWrongQueue.length) return;
      try {
        const res = await executeSaveWrongbookToDoc(host.app, {
          bankName: host.bankName,
          activeBankId: host.activeBankId,
          questions: host.questions,
          wrongQids: host.filteredWrongQueue.map((w) => w.qid),
        });
        if (res) {
          host.lastSavedWrongbookDoc = { docId: res.docId, title: res.title };
          host.showMessage(host.t("e2.practice.wrongBookDocPrefix", "已在思源中生成错题集文档：《") + res.title + "》✓", 3500, "info");
        }
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4000, "error");
      }
    }

function startSpeechRecognition(targetText: string, lang = "zh-CN") {
      host.speechEvalResult = null;
      toggleSpeechRecognitionSession({
        targetText,
        lang,
        isRecording: host.speechRecording,
        currentInstance: host.speechRecognitionInstance,
        onStart: (rec) => {
          host.speechRecognitionInstance = rec;
          host.speechRecording = true;
        },
        onEnd: () => {
          host.speechRecording = false;
        },
        onResult: (res) => {
          host.speechEvalResult = res;
          if (res.score >= 80 && host.soundEnabled) playSuccessChime();
        },
        showMessage: host.showMessage,
        t: host.t,
      });
    }

function pauseActivePracticeClock(now: number = Date.now()) {
      if (host.view === "session" && host.answerClock.startedAt > 0) {
        host.answerClock = pauseClock(host.answerClock, now);
      } else if (host.view === "recite" && host.reciteClock.startedAt > 0) {
        host.reciteClock = pauseClock(host.reciteClock, now);
      }
    }

function resumePausedPracticeClocks(now: number = Date.now()) {
      if (isClockPaused(host.answerClock)) host.answerClock = resumeClock(host.answerClock, now);
      if (isClockPaused(host.reciteClock)) host.reciteClock = resumeClock(host.reciteClock, now);
    }

async function toggleRevisions(qid: string) {
      if (host.revOpenFor === qid) {
        host.revOpenFor = "";
        if (host.revLoadingFor === qid) { host.revLoadSeq++; host.revLoadingFor = ""; }
        return;
      }
      host.revLoadError = { ...host.revLoadError, [qid]: "" };
      host.revRestoreError = { ...host.revRestoreError, [qid]: "" };
      host.revRestoreFailedKey = "";
      host.revOpenFor = qid;
      if (qid in host.revLoaded) return;
      await host.loadRevisions(qid);
    }

async function loadRevisions(qid: string) {
      if (!host.app) return;
      const request = ++host.revLoadSeq;
      host.revLoadingFor = qid;
      host.revLoadError = { ...host.revLoadError, [qid]: "" };
      try {
        const revisions = await executeLoadQuestionRevisions(host.app, qid);
        if (request === host.revLoadSeq) host.revLoaded = { ...host.revLoaded, [qid]: revisions };
      } catch (e) {
        if (request === host.revLoadSeq) {
          host.revLoadError = { ...host.revLoadError, [qid]: sanitizeLvUserError(e) };
        }
      } finally {
        if (request === host.revLoadSeq) host.revLoadingFor = "";
      }
    }

async function restoreRevision(q: Question & { blockId: string }, rev: import("../../../core/revision").QuestionRevision) {
      if (!host.app) return;
      const key = `${q.id}#${rev.ts}`;
      if (host.revRestoreKey) return;
      host.revRestoreKey = key;
      host.revRestoreError = { ...host.revRestoreError, [q.id]: "" };
      host.revRestoreFailedKey = "";
      try {
        const res = await executeRestoreQuestionRevision({ app: host.app, q, rev, t: host.t, showMessage: host.showMessage });
        if (res.cancelled) return;
        if (res.next) host.questions = host.questions.map((x) => (x.id === q.id ? { ...x, ...res.next } : x));
        if (res.reloaded) {
          host.revLoaded = { ...host.revLoaded, [q.id]: res.reloaded };
          host.revLoadError = { ...host.revLoadError, [q.id]: "" };
        }
      } catch (e) {
        host.revRestoreError = { ...host.revRestoreError, [q.id]: sanitizeLvUserError(e) };
        host.revRestoreFailedKey = key;
      } finally { host.revRestoreKey = ""; }
    }

function trailInput(qid: string, value: string) {
      const res = recordAnswerTrailInput(host.trails, qid, value);
      if (res.promptReason) host.reasonPromptQid = qid;
    }

function setEditReason(qid: string, reason: "unsure" | "evidence" | "misclick") {
      assignLastEditReason(host.trails, qid, reason);
      host.reasonPromptQid = "";
    }

function pushAiSeed(seed: Omit<NonNullable<typeof host.aiSeedPayload>, "seq">) {
      host.aiSeedPayload = { ...seed, seq: ++host.seedSeqCounter };
    }

function pushImportSeed(seed: Omit<NonNullable<typeof host.importSeedPayload>, "seq">) {
      host.importSeedPayload = { ...seed, seq: ++host.seedSeqCounter };
    }

function openPdfCropModal(file: File) {
      host.pdfCropFile = file;
      host.pdfCropOpen = true;
    }

function handlePracticeImageClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!(target instanceof HTMLImageElement) || !target.src) return;
      if (target.closest("button, a, .lv-crop-card, .lv-occlusion-canvas, .lv-lightbox-mask")) return;
      if (target.closest(".lv-question, .lv-rich, .lv-peek, .lv-recite-card, .lv-q-stem, .lv-opt-text, .lv-analysis, .lv-manual-preview")) {
        host.zoomImageSrc = target.src;
        host.zoomImageAlt = target.alt || "题目配图预览";
      }
    }

function resetSessionViewState(options?: { preserveSessionDone?: boolean }) {
      host.feedback = null;
      host.selected = "";
      host.draftLive = "";
      host.confidenceSel = "";
      if (!options?.preserveSessionDone) {
        host.sessionDone = null;
      }
    }

function scheduleDebouncedDraftSave() {
      if (host.draftSaveTimer) clearTimeout(host.draftSaveTimer);
      host.draftSaveTimer = setTimeout(() => {
        host.draftSaveTimer = null;
        if (host.app && host.session && host.session.phase === "running") {
          void host.app.saveSession().catch(() => undefined);
        }
      }, 500);
    }

function armPracticeExamHistory() {
      armExamHistory({
        isActive: () => (host.view === "session" && !host.sessionDone && !!host.session) || (host.view === "recite" && !host.reciteDone && !!host.reciteQueue.length),
        onSaveDraft: async () => {
          if (host.draftSaveTimer) { clearTimeout(host.draftSaveTimer); host.draftSaveTimer = null; }
          if (host.app && host.session) {
            await host.app.saveSession();
            await host.app.flush();
          }
        },
        onExit: async () => {
          const isFinished = !!host.sessionDone || !host.session || host.session.phase !== "running";
          if (host.session) {
            flushAbandonedSessionExposures(host.app, host.session, host.session.exposureMap());
            await host.app.saveSession();
            await host.app.flush();
          }
          if (isFinished) {
            host.session = null;
          } else {
            host.sessionRev++;
          }
          host.resetSessionViewState();
          host.socraticModalOpen = false;
          host.view = "entry";
          host.dataRev++;
          host.rebuildPlan();
        },
        confirmTitle: "退出做题？",
        confirmPrompt: "做题进度已自动保存至草稿，你可以随时返回继续作答。",
      });
    }

function scrollMainToTop() {
      host.tabRoot?.querySelector(".lv-main")?.scrollTo?.({ top: 0 });
    }

function enterSessionView(options?: { preserveSessionDone?: boolean }) {
      if (host.view !== "session" && host.view !== "recite") {
        host.sessionSourceView = host.view;
      }
      // 从题目详情抽屉的「练这道题/单题试做」进入会话时必须收起抽屉：
      // 否则 peek 抽屉给左侧 rail 打的 inert/aria-hidden 屏障不会释放，退出会话后 rail 不可点击也不可读。
      host.expandedId = "";
      host.resetSessionViewState(options);
      host.view = "session";
      if (options?.preserveSessionDone && host.sessionDone) {
        disarmExamHistory();
      } else {
        host.armPracticeExamHistory();
      }
      void tick().then(() => host.scrollMainToTop());
    }

function autoAlignRubric() {
      const curQ = host.session?.current;
      if (!curQ) return;
      const ansText = isChoiceQuestion(curQ) ? host.selected : host.session?.getDraft(curQ.id) || host.selected;
      const res = autoAlignRubricEvaluation(curQ, ansText);
      host.rubricEvalResult = res;
      host.rubricRatings = { ...host.rubricRatings, ...res.recommendedRatings };
      host.rubricSaved = false;
      host.showMessage(host.t("rubric.autoAligned"), 2500, "info");
    }

async function loadRubricArchive() {
      host.rubricArchive = await loadRubricArchiveAux(host.app);
    }

async function recordRubricAssessment() {
      const q = host.session?.current;
      if (!q?.rubric || !host.rubricScore || host.rubricSaveBusy || !host.app) return;
      host.rubricSaveBusy = true;
      try {
        const res = await executeRecordRubricAssessment({
          app: host.app,
          rubricArchive: host.rubricArchive,
          q,
          rubricScore: host.rubricScore,
          showMessage: host.showMessage,
          t: host.t,
        });
        host.rubricArchive = res.nextArchive;
        host.rubricSaved = res.saved;
      } finally {
        host.rubricSaveBusy = false;
      }
    }

function exportCurrentRubricCsv() {
      if (!host.rubricScore) return;
      exportRubricBreakdownCsvFile(host.rubricScore);
      host.showMessage(host.t("rubric.exportReady"), 2600, "info");
    }

async function mergeClusterToTarget(targetQ: Question & { blockId: string }, clusterIds: string[]) {
      if (!host.app || host.mergeBusy) return;
      const { confirmDialogSync } = await import("../../../libs/dialog");
      host.mergeBusy = true;
      try {
        const res = await executeClusterMergeToTarget(host.app, targetQ, clusterIds, host.questionMap, confirmDialogSync, host.t);
        if (res.success) {
          await host.refreshQuestionsAfterWrite(host.questions.length - res.othersCount);
          host.activeClusterIndex = -1;
          host.showMessage(host.t("health.mergeSuccess") + host.t("e2.practice.mergedAttemptsPrefix", "（迁移 ") + res.mergedAttemptsCount + host.t("e2.practice.mergedAttemptsSuffix", " 条作答记录）"), 3200, "info");
        }
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        host.mergeBusy = false;
      }
    }

function setBlank(i: number, v: string) {
      const q = host.session?.current;
      if (!q) return;
      host.blankParts[i] = v;
      host.draftLive = joinBlanks(host.blankParts);
      host.session.setDraft(q.id, host.draftLive);
      host.scheduleDebouncedDraftSave();
    }

async function undoBatch(batch: string) {
      if (host.rollbackBusy || !host.app) return;
      host.rollbackBusy = batch;
      try {
        const { confirmDialogSync } = await import("../../../libs/dialog");
        const ok = await executeRollbackBatchWithConfirm({
          app: host.app, activeBankId: host.activeBankId, batch, questions: host.questions, confirmDialogSync, showMessage: host.showMessage, offline: host.offline, t: host.t,
        });
        if (ok) await host.loadQuestions();
      } finally { host.rollbackBusy = ""; }
    }

function exportBankCsv() {
      if (!host.questions.length) { host.showMessage(host.t("state.emptyBank"), 2800, "info"); return; }
      exportBankQuestionsCsvFile(host.questions, host.bankName);
    }

function selectAllCurrentPage() {
      const next: Record<string, boolean> = {};
      for (const q of host.shownQuestions) next[q.id] = true;
      host.selectedIds = next;
    }

function clearSelection() {
      host.selectedIds = {};
    }

async function batchConvertToCards() {
      if (!host.selectedCount || host.batchCardBusy || !host.activeBankId) return;
      const targetQuestions = filterSelectedQuestions(host.questions, host.selectedIds);
      if (!targetQuestions.length) return;
      host.batchCardBusy = true;
      try {
        const n = await host.app?.convertToCards(host.activeBankId, host.bankName, targetQuestions);
        host.showMessage(`${host.t("memory.toCardDone")} (${n})`, 3200, "info");
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        host.batchCardBusy = false;
      }
    }

async function printSelectedQuestions(format: PrintPaperFormat = "exam") {
      if (!host.selectedCount) return;
      const targetQuestions = filterSelectedQuestions(host.questions, host.selectedIds);
      await printQuestionsByFormat(format, `${host.bankName || "题库"} · 勾选题卷`, targetQuestions, host.showMessage, undefined, host.t);
    }

async function printFilteredByFormat(format: PrintPaperFormat) {
      const targetQuestions = host.filteredQuestions.filter((q) => q.type !== "material");
      if (!targetQuestions.length) return;
      await printQuestionsByFormat(format, host.bankName || "题库", targetQuestions, host.showMessage, undefined, host.t);
    }

function previewBatch() {
      host.batchNote = "";
      const picked = host.questions.filter((q) => host.selectedIds[q.id]);
      if (!picked.length) return;
      if (!host.batchValue) { host.batchNote = host.t("batch.needValue"); return; }
      host.batchPreview = planBatchEdit(picked, host.batchField, host.batchValue);
    }

async function applyBatch(undo = false) {
      if (host.batchBusy || !host.app.kernelOnline) { host.batchNote = host.t("state.offlineHint"); return; }
      let changes = undo ? invertPlan(host.appliedChanges) : host.batchPreview?.changes ?? [];
      if (undo && !changes.length && host.batchUndo && host.batchUndo.bankId === host.activeBankId) {
        changes = invertPlan(host.batchUndo.changes);
      }
      if (!changes.length) return;
      host.batchBusy = true; host.batchNote = "";
      try {
        const res = await executeApplyBatchChanges({ app: host.app, changes, undo, activeBankId: host.activeBankId, t: host.t });
        host.batchNote = res.note;
        host.appliedChanges = res.appliedChanges;
        host.batchUndo = res.undo;
        await host.saveBatchUndo();
        await host.loadQuestions();
      } catch (e) {
        host.batchNote = sanitizeLvUserError(e);
      } finally { host.batchBusy = false; }
    }

async function loadBatchUndo() {
      host.batchUndo = await loadBatchUndoAux(host.app);
    }

async function saveBatchUndo() {
      await saveBatchUndoAux(host.app, host.batchUndo);
    }

function previewSyllabus() {
      const res = previewSyllabusText(host.app, host.sylText, host.t);
      host.sylPreviewRoots = res.roots;
      host.sylError = res.error;
    }

async function importSyllabus() {
      if (!host.sylPreviewRoots?.length) return;
      const res = await importSyllabusToApp(
        host.app,
        host.sylPreviewRoots,
        { publisher: host.sylPublisher.trim() || undefined, year: host.sylYear.trim() || undefined, source: host.sylSource.trim() || undefined },
        host.t,
      );
      host.sylNote = res.note;
      host.sylError = res.error;
      if (!res.error) {
        host.sylPreviewRoots = null;
        host.sylText = "";
      }
    }

function downloadSyllabusGaps() {
      if (host.sylDoc?.roots) exportSyllabusGapsCsv(host.sylDoc.roots, host.sylKpStats);
    }

function exportErrataTemplate() {
      exportErrataTemplateCsv(host.questions, host.bankName);
    }

async function onErrataFile(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      host.errataBusy = true; host.errataNote = "";
      try {
        const res = await parseErrataFileInput(file, host.questions as (Question & { blockId?: string })[]);
        host.errataErrors = res.errors;
        host.errataPlan = res.plan;
      } finally { host.errataBusy = false; }
    }

async function applyErrata() {
      const plan = host.errataPlan;
      if (!plan?.changes.length || host.errataBusy) return;
      host.errataBusy = true;
      try {
        const res = await executeApplyErrata(host.app, plan, host.activeBankId, host.t);
        host.batchUndo = res.undo;
        await host.saveBatchUndo();
        host.errataNote = res.note;
        host.errataPlan = null;
        void host.loadQuestions();
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { host.errataBusy = false; }
    }

async function applyPaperRecall() {
      const pv = host.paperPreview;
      if (!pv || host.paperBusy || !host.app) return;
      host.paperBusy = true;
      try {
        const res = executeApplyPaperRecall(host.app, pv.items, host.t);
        host.paperNote = res.note;
        if (res.count > 0) {
          await host.app.flush();
          host.dataRev++;
          host.paperText = "";
        }
      } finally { host.paperBusy = false; }
    }

async function applyKpPlan(plan: import("@/core/batchEdit").BatchPlan) {
      if (host.kpBusy || !host.app.kernelOnline) { host.kpNote = host.t("state.offlineHint"); return; }
      if (!plan.changes.length) return;
      host.kpBusy = true; host.kpNote = "";
      try {
        const res = await executeApplyKpPlan(host.app, plan, host.activeBankId, host.t);
        host.kpNote = res.note;
        host.batchUndo = res.undo;
        await host.saveBatchUndo();
        host.kpMergePlan = null; host.kpFillPlan = null;
        await host.loadQuestions();
      } catch (e) {
        host.kpNote = sanitizeLvUserError(e);
      } finally { host.kpBusy = false; }
    }

function loadSpecFields(spec: import("../../../core/structuredAnswer").AnswerSpec | undefined) {
      const f = extractNumericSpecFields(spec);
      host.editSpecUnit = f.unit;
      host.editSpecAbsTol = f.absTol;
      host.editSpecRelPct = f.relPct;
      host.editSpecAltUnits = f.altUnits;
    }

function openEditForm(q: Question) {
      host.editError = "";
      host.editingId = q.id;
      host.editDraft = createQuestionEditDraft(q);
      host.loadSpecFields(q.answerSpec);
      host.editSpecOpen = q.answerSpec?.kind === "numeric";
    }

function closeEditForm() {
      host.editingId = ""; host.editDraft = null; host.editError = "";
    }

async function saveEdit(q: Question & { blockId: string }) {
      if (!host.editDraft || host.editBusy) return;
      host.editBusy = true; host.editError = "";
      try {
        const res = await executeSaveQuestionEdit(host.app, q, host.editDraft, {
          absTol: host.editSpecAbsTol,
          relPct: host.editSpecRelPct,
          unit: host.editSpecUnit,
          altUnits: host.editSpecAltUnits,
        }, host.t);
        if (res.error) {
          host.editError = res.error;
          return;
        }
        host.questions = host.questions.map((x) => (x.id === q.id ? { ...x, ...res.next } : x));
        host.closeEditForm();
        host.showMessage(host.t("edit.saved"), 2800, "info");
      } catch (e) {
        host.editError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
      } finally { host.editBusy = false; }
    }

async function changePeekLifecycle(q: Question & { blockId: string }, nextStatus: QuestionLifecycleStatus) {
      if (!host.app || host.peekLifecycleBusy) return;
      host.peekLifecycleBusy = true;
      host.peekLifecycleError = { ...host.peekLifecycleError, [q.id]: "" };
      try {
        const next = await executeChangeQuestionLifecycle(host.app, q, nextStatus, host.showMessage, host.t);
        host.questions = host.questions.map((x) => (x.id === q.id ? { ...x, ...next } : x));
      } catch (e) {
        host.peekLifecycleError = {
          ...host.peekLifecycleError,
          [q.id]: host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e),
        };
      } finally {
        host.peekLifecycleBusy = false;
      }
    }

function toggleItemAnalysis(q: Question) {
      if (host.itemAnalysisOpenFor === q.id) {
        host.itemAnalysisOpenFor = "";
        host.itemAnalysisReport = null;
        return;
      }
      host.itemAnalysisOpenFor = q.id;
      const events = host.app?.attempts.all() ?? [];
      host.itemAnalysisReport = analyzeQuestionUsage(q, events);
    }

function toggleDisputeForm(q: Question) {
      host.disputeError = "";
      if (host.disputeFormOpenFor === q.id) {
        host.disputeFormOpenFor = "";
        host.disputeNote = "";
        host.disputeResolution = "";
      } else {
        host.disputeFormOpenFor = q.id;
        const init = initDisputeFormValues(q);
        host.disputeReason = init.reason;
        host.disputeNote = init.note;
        host.disputeResolution = init.resolution;
      }
    }

async function runDisputeMutation(q: Question & { blockId: string }, mutateFn: () => Promise<{ updated?: Partial<Question>; error?: string }>) {
      if (host.disputeBusy || !host.app) return;
      host.disputeBusy = true; host.disputeError = "";
      try {
        const res = await mutateFn();
        if (res.error) { host.disputeError = res.error; return; }
        if (res.updated) {
          host.questions = host.questions.map((x) => (x.id === q.id ? { ...x, ...res.updated } : x));
          host.disputeFormOpenFor = "";
        }
      } catch (e) {
        host.disputeError = sanitizeLvUserError(e);
      } finally { host.disputeBusy = false; }
    }

  return { handleTtsSpeak, cycleStudyFontSize, onTouchStart, onTouchEnd, rescueEbbinghausNow, rescueEbbinghausRecite, setBankCategory, syncBankToDoc, saveWrongbookAsDoc, startSpeechRecognition, pauseActivePracticeClock, resumePausedPracticeClocks, toggleRevisions, loadRevisions, restoreRevision, trailInput, setEditReason, pushAiSeed, pushImportSeed, openPdfCropModal, handlePracticeImageClick, resetSessionViewState, scheduleDebouncedDraftSave, armPracticeExamHistory, scrollMainToTop, enterSessionView, autoAlignRubric, loadRubricArchive, recordRubricAssessment, exportCurrentRubricCsv, mergeClusterToTarget, setBlank, undoBatch, exportBankCsv, selectAllCurrentPage, clearSelection, batchConvertToCards, printSelectedQuestions, printFilteredByFormat, previewBatch, applyBatch, loadBatchUndo, saveBatchUndo, previewSyllabus, importSyllabus, downloadSyllabusGaps, exportErrataTemplate, onErrataFile, applyErrata, applyPaperRecall, applyKpPlan, loadSpecFields, openEditForm, closeEditForm, saveEdit, changePeekLifecycle, toggleItemAnalysis, toggleDisputeForm, runDisputeMutation };
}
