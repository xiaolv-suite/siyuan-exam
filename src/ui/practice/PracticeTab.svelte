<script lang="ts">
    // 练习台：入口(S1) / 会话(S2) / 浏览(S3) / 导入(S9) 四视图
    // 状态设计（docs/11）：loading/empty(守卫)/error/normal 四态可达
    import { onMount, onDestroy, tick } from "svelte";
import {
  notifyPracticeFinishCard,
  showExamNotice,
} from "@/libs/notice";
import { lvActivity, lvLaunchpad } from "@/libs/lv-notice-kit";
import { loadChunk } from "@/libs/chunk-loader";
import ChunkHostMount from "../shared/ChunkHostMount.svelte";
import { watchSiYuanTheme } from "@/libs/lv-theme";
import { armExamHistory, disarmExamHistory } from "@/core/examHistoryGuard";
import { shouldAutoFocusOnOpen } from "@/libs/mobileFocusGuard";
const showMessage = (msg: string, timeout = 3000, type: "info" | "error" = "info") => {
  showExamNotice(msg, timeout, type);
};
import manifest from "../../../plugin.json";
import { getBridgeSafely } from "@/libs/ecosystem-bridge-kit";
import { renderMathInText } from "@/core/math";
import { renderMathDiagramsInText, renderMathAndDiagramsInText } from "@/core/mathDiagram";
import { auditForgettingRisks } from "@/core/forgettingRisk";
import { cbmScan, cbmSettleSummary } from "@/core/cbm";
import { rankWeakTags, sampleWeakSpotDrill } from "@/core/weakSpot";
import { sanitizeRichHtml } from "@/libs/sanitize";
import { confirmDialogSync } from "@/libs/dialog";
    import { ttsSpeak, ttsStop, ttsSupported } from "@/core/tts";
    import type { ExamApp } from "../../app";
    import type { Question } from "../../core/types";
    import type { ImportReport } from "../../importer/pipeline";
    import { groupAdjacent } from "../../core/session";
    import { specOf, splitBlanks, joinBlanks } from "../../core/structuredAnswer";
    import {
      parseRubricFromText,
      DEFAULT_RUBRIC_LEVELS, type RubricSpec, type CriterionRating,
      type RubricAssessmentSnapshot,
    } from "../../core/rubric";
    import {
      loadRubricArchiveAux,
      calculateCurrentRubricScore,
      autoAlignRubricEvaluation,
      exportRubricBreakdownCsvFile,
      executeRecordRubricAssessment,
      isRubricDrifted,
    } from "./services/rubricAssessmentService";
    import { recordAnswerTrailInput, assignLastEditReason, type AnswerTrail } from "./services/answerTrailService";
    import { randomSeedId } from "../../core/random";
    import { ELIMINATE_STREAK, localDate, streak, wrongReasonMix } from "../../core/replayer";
    import type { OrphanKind } from "../../core/bankHealth";
    import { planBatchEdit, invertPlan } from "../../core/batchEdit";
    import { queueSemantics, writeBackReceipt } from "../../core/queueIdentity";
    import { RatingGuard, type RatingOutcomeView } from "../../core/ratingOutcome";
    import { kpAudit } from "@/core/kpGovernance";
    import { resolveLink } from "@/core/externalLinks";
    import { redactUrlForDisplay } from "@/core/urlRedaction";
    import {
      elapsedClockMs,
      idleClock,
      isClockPaused,
      pauseClock,
      resumeClock,
      startClock,
      type PausableClock,
    } from "../../core/practiceTimer";
    import { onExamEvent, emitExamEvent } from "@/core/bus";
    import { diagnoseQuestionRootCauses, type AdaptiveDiagnosisReport } from "@/core/diagnosticEngine";
    import PracticeSessionView from "./PracticeSessionView.svelte";
    import PracticeTopBar from "./PracticeTopBar.svelte";
    import AdaptiveDiagnosisModal from "./AdaptiveDiagnosisModal.svelte";
    import ShortcutsHelpModal from "./ShortcutsHelpModal.svelte";
    import SessionSheetModal from "./SessionSheetModal.svelte";
    import SocraticGuidanceModal from "./SocraticGuidanceModal.svelte";
    import SiyuanStudioView from "./SiyuanStudioView.svelte";
    import BrowseBatchActionBar from "./BrowseBatchActionBar.svelte";
    import BrowseStudioView from "./BrowseStudioView.svelte";
    import EntryStudioView from "./EntryStudioView.svelte";
    import {
      printQuestionsByFormat,
      filterSelectedQuestions,
      type PrintPaperFormat,
    } from "./services/printPaperService";
    import {
      exportSyllabusGapsCsv,
      exportErrataTemplateCsv,
      printFilteredQuestionSheet,
      printFilteredAnswerSheet,
      printFilteredAnswerCard,
      previewSyllabusText,
      importSyllabusToApp,
      parseErrataFileInput,
      previewKpMergePlan,
      previewKpFillPlan,
      executeClusterMergeToTarget,
      computePaperRecallPreview,
      executeApplyPaperRecall,
      executeApplyErrata,
      executeApplyKpPlan,
      computeBankHealthMetricsBundle,
      executeRollbackBatchWithConfirm,
      executeApplyBatchChanges,
      loadBatchUndoAux,
      saveBatchUndoAux,
      computeSyllabusKpStats,
    } from "./services/bankGovernanceService";
    import {
      printWrongSheet as servicePrintWrongSheet,
      executeBankExportAction,
      exportHealthCsvFile,
      exportBankQuestionsCsvFile,
    } from "./services/bankExportService";
    import {
      queryCheckinStreak,
      extractCheckinSettingsFromPlugin,
    } from "./services/checkinBridgeService";
    import {
      exportImportErrorsCsv,
      exportBankPackageZip,
      makeFileEventProxy,
      filterUnconfirmedQuestions,
      executeTrialImport,
      importBankFromSyZipFile,
      resolveGlobalTabDropAction,
    } from "./services/bankPackageService";
    import {
      recordAiAuditTask,
      loadAiAuditTaskLogs,
      saveExplainConversationHistory,
      type AiTaskLogEntry,
    } from "./services/aiAuditLogService";
    import {
      executeAiExplain,
      executeAiHint,
      formatEnvStatusLine,
      appendAiFailureGuidance,
      getHintButtonLabel,
      saveExplainToQuestionDoc,
      convertSingleQuestionToCard,
      formatHintLayersDisplay,
      applyLeakedHintToState,
      executeAiFollowUpWorkflow,
      ExplainRequestCoordinator,
    } from "./services/aiWorkflowService";
    import {
      loadReciteModeSetting,
      saveReciteModeSetting,
      buildQuestionTtsText,
      canScheduleReciteSubmit,
    } from "./services/reciteModeWorkflowService";
    import {
      toggleSpeechRecognitionSession,
      type SpeechEvalResult,
    } from "./services/speechRecognitionService";
    import {
      exportItemAnalysisReportCsv,
      initDisputeFormValues,
      validateAndFlagDispute,
      validateAndResolveDispute,
      handleClearDispute,
    } from "./services/disputeGovernanceService";
    import {
      extractNumericSpecFields,
      createQuestionEditDraft,
      executeSaveQuestionEdit,
      executeChangeQuestionLifecycle,
    } from "./services/questionEditService";
    import {
      executeLoadQuestionRevisions,
      executeRestoreQuestionRevision,
    } from "./services/questionRevisionService";
    import ImageZoomLightbox from "../shared/ImageZoomLightbox.svelte";
    import {
      archiveWrongItem,
      unarchiveWrongItem,
      snoozeWrongItem,
      restoreWrongItemToActive,
      extractWrongQueueKpOptions,
      extractWrongQueueTagOptions,
      filterAndSortWrongQueue,
    } from "./services/wrongbookDispositionService";
    import {
      tracebackToSourceBlock,
      extractWrongQueueDocOptions,
    } from "./services/tracebackService";
    import {
      buildPracticePaletteCommands,
      resolveTaskNavigation,
    } from "./services/practicePaletteService";
    import {
      generateFlashCandidates,
      executeCommitFlashCardsWithConfirm,
    } from "./services/flashCandidateService";
    import {
      copyChallengeCode as serviceCopyChallengeCode,
      parseAndStartChallenge,
    } from "./services/challengeService";
    import {
      computeQuestionMaterialSnapshot,
      saveQuestionMaterialReference,
      removeQuestionMaterialReference,
      resolveQuestionMaterialOpenUrl,
      initQrefFormState,
      buildAllQuestionsMaterialSnapshot,
    } from "./services/questionMaterialLinkService";
    import { ensureAiEndpointConsent } from "@/ai/consent";
    import {
      pushWrongsToCards,
      pushSingleWrongToCard,
      pushSessionWrongsToActions,
      assembleAndLaunchWrongMock,
      countEliminatedWrongs,
      calculateClearPercentage,
      queryArchivedWrongList,
      queryEliminatedWrongList,
      manageStubbornWrongsToCards,
    } from "./services/wrongbookEcosystemService";
    import {
      pickSameKpDrillQuestions,
      executeDrillVariantWorkflow,
      executeMotherQuestionWorkflow,
    } from "./services/variantDrillService";
    import {
      updateCorrectOptionIndex,
      processAndSaveManualQuestion,
      normalizeDraftFormulas,
      executeSwitchManualTypeWithConfirm,
      saveManualDraftAux,
      loadManualDraftAux,
      clearManualDraftAux,
      createBlankManualFormState,
      createManualDraftSnapshot,
      assembleManualFormData,
      computePostSaveManualReset,
      appendQuestionMirrorToSourceNote,
    } from "./services/manualStudioService";
    import {
      parseOcrFormResult,
      processOcrImageUpload,
      uploadManualAssetImage,
      findImageInClipboard,
    } from "./services/manualOcrService";
    import {
      editQuestionReflection,
      loadSessionReflections,
      queryAttemptMeta,
      mergeAdoptedMisdiagnosis,
      updateReflectionMapState,
      executeMisdiagnosisWorkflow,
      queryQuestionReceipts,
    } from "./services/reflectionMisdiagnosisService";
    import {
      formatPlanReason,
      buildDailyPlanSchedule,
      updateDailyPlanTrace,
      resolveDailyStudyQueue,
      extractCriticalForgettingRescueQuestions,
      formatWeekDayLabel,
      queryTodayAnsweredIds,
      computeTodayPracticeQueue,
    } from "./services/dailyPlanService";
    import {
      executeReciteRating,
      extractForgotReciteQuestions,
      pushForgotReciteToCards,
      pushForgotReciteToActions,
      initReciteSession,
      advanceReciteState,
      getReciteTtsPayload,
      prepareRetryForgotState,
      saveReciteSnapshot,
      clearReciteSnapshot,
    } from "./services/reciteStudioService";
    import {
      exportWrongbookToDoc,
      syncBankQuestionsToDoc,
      copyTodayStudyReport,
      extractKpRoots,
    } from "./services/bankDocSyncService";
    import {
      pickDrillQuestions,
      pickSingleWrongQuestion,
      pickSameKpQuestions,
      toggleQuestionFavorite,
      executeMasterAllWrongWithConfirm,
      executeMasterSingleWrongWithConfirm,
      resolveExternalTargetQuestions,
      resolveFilteredWrongDrillQuestions,
    } from "./services/drillLauncherService";
    import {
      loadBankSectionTree,
      resolveSectionNodeLabel,
    } from "./services/sectionTreeService";
    import {
      recordSessionAttempt,
      flushAbandonedSessionExposures,
      executeUndoLastAttempt,
      extractSessionWrongQuestions,
      resolveQuestionRestorationState,
      toggleQuestionUserTag,
      executeSessionExit,
      computeSessionKpBreakdown,
      executeSessionResume,
      hydratePracticeBootResumables,
      executeSessionFinish,
      executeNegotiateSessionStart,
    } from "./services/sessionLifecycleService";
    import {
      recognizeImageBlobWithFallback,
    } from "./services/pdfOcrService";
    import {
      loadSmartViewsAux,
      isViewBankMismatched,
      cloneQuestionToManualDraft,
      getNeighborQuestionId,
      createEmptyBrowseFilters,
      executeSaveNamedViewWithPrompt,
      executeDeleteNamedViewWithConfirm,
    } from "./services/smartViewManagementService";
    import {
      searchSiyuanDocCandidates,
      extractFromSingleSiyuanDoc,
      extractFromBatchSiyuanDocs,
      parseClozeItems,
      assembleClozeImportReport,
      toggleClozeSupportMode,
      toggleSelectAllDocCandidates,
    } from "./services/docImportClozeService";
    import {
      executeSpotCheckRender,
      prepareRowFixInitialState,
    } from "./services/spotCheckService";
    import {
      resolveKeyboardAction,
      shouldBlockGlobalHotkeys,
      shouldYieldEnterSpaceToTarget,
      detectHorizontalSwipe,
      getNextStudyFontSize,
    } from "./services/practiceKeyboardService";
    import {
      fetchBlockBacklinks,
      openSiYuanTarget,
      applyBacklinkFetchResult,
    } from "./services/backlinkNavigationService";
    import {
      executeCommitImport,
      executeAnswerUpdates,
      buildRetryMissingReport,
    } from "./services/importExecutionService";
    import {
      executeBrowseQuestionFilter,
    } from "./services/browseFilterService";
    import {
      markAncestorSiblingsInert,
      isClickOutsideElement,
      handleDrawerNavKey,
      handleModalDrawerKeydown,
    } from "../shared/drawerAccessibility";
    import {
      getQuestionScratchpadContent,
      copyScratchpadText,
      applyScratchpadInput,
      applyClearScratchpad,
      type ScratchpadStore,
      type ScratchpadMode,
    } from "./services/scratchpadWorkflowService";
    import ManualStudioView from "./ManualStudioView.svelte";
    import OcclusionEditor from "./OcclusionEditor.svelte";
    import Icon from "../shared/Icon.svelte";
    import Palette from "../shared/Palette.svelte";

    let tabAssembleOpen = $state(false);
    let tabAssembleQuestions = $state<Question[]>([]);
    import { SvelteMap } from "svelte/reactivity";
    import Rail from "../shared/Rail.svelte";
    import { escapeHtml, renderInlineText } from "../../libs/sanitize";
    import { summarizeLoad } from "@/ai/flashCandidates";
    import { resolveAiKey } from "@/ai/secrets";
    import { SAMPLE_QUESTION_COUNT } from "@/core/sampleBank";
    import {
      normalizeSampleBankKind,
      executeCreateBank,
      executeCreateSampleBank,
      resolveRetainedSampleBank,
      formatSampleNoticeText,
      executeSetBankCategory,
      executeSyncBankToDoc,
      executeSaveWrongbookToDoc,
      executeRemoveBankWithConfirm,
      resolveInitialActiveBankId,
      type SampleBankKind,
    } from "./services/bankLifecycleService";
    import {
      fetchBanksMetricsBatch,
      type BankMetrics,
    } from "./services/bankStatsService";
    import { answerChoices, displayedAnswerChoices, isChoiceQuestion, removeChoiceOption, toggleChoice } from "@/core/answerChoices";
    import { isQuestionDisputed, type DisputeReason } from "@/core/dispute";
    import { isStubbornWrong, getStubbornRemediation } from "@/core/stubborn";
    import type { ParsedClozeItem } from "@/core/cloze";
    import { buildMaterialGroupContext, formatMaterialGroupHeader, type SiblingItem } from "@/core/materialContext";
    import { resolveFeedbackTimingMode, isGroupBatchBoundary, calculateGroupBatchSummary, type GroupBatchSummary, DEFAULT_GROUP_FEEDBACK_SIZE } from "@/core/feedbackTiming";
    import { analyzeQuestionUsage, type ItemAnalysisReport } from "@/core/itemAnalysis";
    import { getQuestionLifecycle, isAttemptVersionDrifted, LIFECYCLE_LABELS, type QuestionLifecycleStatus } from "@/core/revision";
    import { consumePendingPracticeView, isCurrentPracticeViewRequest } from "@/core/pluginTab";
    import { dailyTrend } from "@/core/weekly";
    import { playSuccessChime, playCelebrationChord } from "@/libs/sound";
    import type { ExamPluginLike } from "@/core/pluginTab";
    import type { PracticeSession } from "@/core/session";

    let { plugin, examApp }: { plugin: ExamPluginLike; examApp?: ExamApp | null } = $props();
    let appOverride = $state<ExamApp | null>(null);
    const app = $derived<ExamApp | null>(appOverride ?? examApp ?? (plugin?.examApp as ExamApp | undefined) ?? null);
    const i18n = $derived(plugin?.i18n ?? {});
    const t = (k: string, fb = "") => i18n[k] ?? fb;

    // localStorage is optional in private/embedded modes. Keep preferences
    // best-effort so a blocked browser store cannot break the practice tab.
    const readLocal = (key: string): string | null => {
      try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
    };
    const writeLocal = (key: string, value: string): boolean => {
      try { globalThis.localStorage?.setItem(key, value); return true; } catch { return false; }
    };
    const removeLocal = (key: string): void => {
      try { globalThis.localStorage?.removeItem(key); } catch { /* optional */ }
    };

    type View = "entry" | "session" | "banks" | "browse" | "import" | "siyuan" | "recite" | "manual" | "ai" | "materials" | "wrongbook" | "marketplace";
    let view: View = $state("entry");
    /** 设置保存后自增：让依赖设置的派生值（目标环/超时/反馈时机等）重新计算 */
    let settingsRev = $state(0);
    // 设置面板为唯一事实源：已保存过设置时以设置为准，localStorage 仅作旧版本/未初始化兜底。
    // 此前先读 localStorage 再回写设置，导致面板关闭音效后被重新打开。
    // eslint-disable-next-line svelte/no-unused-svelte-ignore -- 构建期 Svelte 编译器仍告警 state_referenced_locally，仅取宿主入口初值
    // svelte-ignore state_referenced_locally -- 宿主入口仅取初值，后续以设置保存回读为准
    let soundEnabled = $state(
      typeof plugin.settingUtils?.get?.("soundEnabled") === "boolean"
        ? Boolean(plugin.settingUtils.get("soundEnabled"))
        : readLocal("lv-exam/sound") !== "0",
    );
    $effect(() => {
      // 容错防白屏自愈：若视图处于 session 态但 session 数据已失效脱靶，自动安全回退至 entry
      if (view === "session" && !session && !loading) {
        view = "entry";
      }
    });
    $effect(() => {
      writeLocal("lv-exam/sound", soundEnabled ? "1" : "0");
      if (plugin.settingUtils?.set) {
        plugin.settingUtils.set("soundEnabled", soundEnabled);
      }
    });

    function handleTtsSpeak(text: string, opt?: any) {
      const defaultRate = Number(plugin.settingUtils?.get?.("ttsRate") ?? 1);
      const defaultLang = String(plugin.settingUtils?.get?.("ttsLang") ?? "zh-CN");
      let finalOpt: any = typeof opt === "number" ? { rate: opt } : { ...(opt || {}) };
      finalOpt.rate ??= ttsSlowRate ? 0.85 : defaultRate;
      finalOpt.lang ??= defaultLang;
      ttsSpeak(text, finalOpt);
    }
    let speedDrillEnabled = $state(readLocal("lv-exam/speed-drill") === "1");
    let hotkeysHelpOpen = $state(false);
    let paperGridModalOpen = $state(false);
    let shortLinedPaper = $state(readLocal("lv-exam/lined-paper") === "1");
    let studyFontSize = $state<"normal" | "large" | "xlarge">((readLocal("lv-exam/font-scale") as any) || "normal");
    function cycleStudyFontSize() {
      studyFontSize = getNextStudyFontSize(studyFontSize);
      writeLocal("lv-exam/font-scale", studyFontSize);
    }

    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let touchPreventSwipe = false;

    function onTouchStart(e: TouchEvent) {
      if (e.touches.length !== 1) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      touchPreventSwipe = Boolean(
        targetEl?.closest(
          '[data-prevent-swipe="true"], .katex-display, .math-display, .lv-math-block-wrap, [data-type="NodeTable"], .table, table, pre, .lv-math-diagram, .lv-math-plot',
        ),
      );
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
    }

    function onTouchEnd(e: TouchEvent) {
      if (touchPreventSwipe) {
        touchPreventSwipe = false;
        return;
      }
      if (view !== "session" || !session) return;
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
        startX: touchStartX,
        startY: touchStartY,
        startTime: touchStartTime,
      });
      if (!swipe) return;

      if (swipe === "next") {
        if (feedback || (session?.current && !isChoiceQuestion(session.current))) {
          nextQuestion();
        }
      } else {
        previousQuestion();
      }
    }

    const effectiveEliminateStreak = $derived.by(() => {
      void dataRev;
      // 与 app-runtime 保持一致：空值/0/非法值回落到默认 2，而不是 1
      return Math.max(1, Number(plugin.settingUtils?.get?.("eliminateStreak") ?? ELIMINATE_STREAK) || ELIMINATE_STREAK);
    });
    let loading = $state(true);
    let appliedPracticeViewRequestId = "";
    let tabRoot = $state<HTMLDivElement | null>(null);
    let errorMsg = $state("");
    let banks = $state<any[]>([]);
    let activeBankId = $state("");
    let bankQuestionCounts = $state<Record<string, number>>({});
    /** 上次使用题库的记忆键（localStorage；多库切换与重载恢复） */
    const BANK_PREF_KEY = "lv-exam/activeBank";
    let questions = $state<(Question & { blockId: string; rootId: string })[]>([]);
    let questionsError = $state("");
    let questionsLoaded = $state(false);
    let questionLoadSeq = 0;
    let viewportBottomPad = $state(0);
    let keyboardOpen = $state(false);
    const hasCardsPlugin = $derived(Boolean(getBridgeSafely("cards")));

    // —— ux §9 focus-on-route-change（WCAG 2.4.3）：视图切换后把键盘/读屏焦点移交新视图主标题，
    // 读屏才能口述"到达了哪里"，键盘用户不必从页面顶端重新 Tab。会话/背诵视图有专属焦点编排
    // （restoreQuestionControls/漏题守卫），不在此接管；无 .lv-screen-head 标题的视图安静跳过。
    let lastFocusView = "";
    $effect(() => {
      const v = view;
      if (v === lastFocusView) return;
      lastFocusView = v;
      if (v === "session" || v === "recite") return;
      void tick().then(() => {
        if (railOpen || (menuBtn && document.activeElement === menuBtn)) return;
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          active !== document.body &&
          tabRoot?.contains(active) &&
          !active.closest(".lv-rail, .lv-studio-nav, .lv-mobile-tasknav, .block__icons")
        ) {
          return;
        }
        const head = tabRoot?.querySelector<HTMLElement>(".lv-screen-head .lv-h1, .lv-screen-head h1");
        if (!head) return;
        head.setAttribute("tabindex", "-1");
        head.focus();
      });
    });

    const criticalForgettingKps = $derived.by(() => {
      if (!questions.length || !app) return [];
      const rep = auditForgettingRisks(questions, app.attempts.all());
      return rep.urgentRescueKps.filter((k) => k.riskTier === "critical");
    });

    async function rescueEbbinghausNow() {
      const qs = extractCriticalForgettingRescueQuestions(criticalForgettingKps, questionMap, 10);
      if (!qs.length) return;
      await safeStart(qs, "quick", () => {
        enterSessionView();
        restoreQuestionControls();
        showMessage(t("e2.practice.cramCriticalPrefix", "已开启艾宾浩斯临界考点急救特训（共 ") + qs.length + t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
      });
    }

    function rescueEbbinghausRecite() {
      const qs = extractCriticalForgettingRescueQuestions(criticalForgettingKps, questionMap, 10);
      if (!qs.length) return;
      reciteQueue = qs;
      reciteCursor = 0; reciteRevealed = false; reciteDone = false; reciteHint = 0; reciteRatings = [];
      reciteSessionId = `s-recite-rescue-${Date.now().toString(36)}`;
      reciteClock = startClock();
      persistReciteSnapshot();
      if (view !== "session" && view !== "recite") sessionSourceView = view;
      view = "recite";
      armPracticeExamHistory();
      void tick().then(() => scrollMainToTop());
      if (reciteAutoTts && reciteQueue[0]) {
        ttsSpeak(reciteQueue[0].stem, { lang: reciteQueue[0].studyMeta?.lang, rate: ttsSlowRate ? 0.85 : 1 });
      }
      showMessage(t("e2.practice.reciteCriticalPrefix", "已开启艾宾浩斯临界考点背诵流（共 ") + qs.length + t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
    }

    // 题库管理中心与集市状态
    let bankMetrics = $state<Record<string, BankMetrics>>({});
    let metricsRefreshing = $state(false);
    let marketplaceReturnView = $state<View>("banks");
    let sessionSheetOpen = $state(false);

    async function setBankCategory(id: string, category: import("@/core/bankCategory").BankCategory) {
      if (!app) return;
      try {
        const res = await executeSetBankCategory(app, id, category);
        banks = res.banks;
        showMessage(t("e2.practice.categoryUpdatedPrefix", "题库分类已更新为：") + res.label + " ✓", 2500, "info");
      } catch (e) {
        showMessage(t("e2.practice.categoryUpdateFailedPrefix", "更新分类失败：") + String(e instanceof Error ? e.message : e), 3500, "error");
      }
    }

    let lastSavedWrongbookDoc = $state<{ docId: string; title: string } | null>(null);
    let lastSyncedDocs = $state<{
      overviewDocId?: string;
      bankDocId?: string;
      wrongbookDocId?: string;
      actionJournalDocId?: string;
    } | null>(null);

    async function syncBankToDoc(bId: string) {
      if (!app) return;
      try {
        const res = await executeSyncBankToDoc(app, bId);
        lastSyncedDocs = { ...lastSyncedDocs, bankDocId: res.docId };
        showMessage(t("e2.practice.syncedDocPrefix", "已同步为思源笔记文档：《") + res.title + "》✓", 3500, "info");
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4000, "error");
      }
    }

    async function saveWrongbookAsDoc() {
      if (!app || !filteredWrongQueue.length) return;
      try {
        const res = await executeSaveWrongbookToDoc(app, {
          bankName,
          activeBankId,
          questions,
          wrongQids: filteredWrongQueue.map((w) => w.qid),
        });
        if (res) {
          lastSavedWrongbookDoc = { docId: res.docId, title: res.title };
          showMessage(t("e2.practice.wrongBookDocPrefix", "已在思源中生成错题集文档：《") + res.title + "》✓", 3500, "info");
        }
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4000, "error");
      }
    }

    const questionMap = $derived.by(() => {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- derived 内纯派生映射（重算即生成新引用）
      const map = new Map<string, Question & { blockId: string; rootId: string }>();
      for (const q of questions) {
        map.set(q.id, q);
      }
      return map;
    });

    const materialByGroup = $derived.by(() => {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- derived 内纯派生映射（重算即生成新引用）
      const map = new Map<string, Question & { blockId: string; rootId: string }>();
      for (const q of questions) {
        if (q.type === "material" && q.group) {
          map.set(q.group, q);
        }
      }
      return map;
    });

    // 背诵态（S4 lite）：盖答案 → 四级自评
    let reciteQueue = $state<Question[]>([]);
    let reciteCursor = $state(0);
    let reciteRevealed = $state(false);
    let reciteSessionId = $state("");
    let reciteDone = $state(false);
    let reciteHint = $state(0);
    let reciteSaving = $state(false);
    let reciteError = $state("");
    let reciteRatings = $state<number[]>([]);
    let reciteClock = $state<PausableClock>(idleClock());
    let reciteAutoTts = $state(readLocal("lv-exam/recite-auto-tts") === "1");
    let ttsSlowRate = $state(readLocal("lv-exam/tts-slow") === "1");
    const speechEvalEnabled = $derived.by(() => {
      void settingsRev;
      return plugin?.settingUtils?.get?.("speechEvalEnabled") === true || plugin?.settingUtils?.get?.("speechEvalEnabled") === "true";
    });
    let speechRecording = $state(false);
    let speechEvalResult = $state<SpeechEvalResult | null>(null);
    let speechRecognitionInstance: any = null;

    function startSpeechRecognition(targetText: string, lang = "zh-CN") {
      speechEvalResult = null;
      toggleSpeechRecognitionSession({
        targetText,
        lang,
        isRecording: speechRecording,
        currentInstance: speechRecognitionInstance,
        onStart: (rec) => {
          speechRecognitionInstance = rec;
          speechRecording = true;
        },
        onEnd: () => {
          speechRecording = false;
        },
        onResult: (res) => {
          speechEvalResult = res;
          if (res.score >= 80 && soundEnabled) playSuccessChime();
        },
        showMessage,
        t,
      });
    }
    /** 39-03：本次背诵评级的结果状态（未转卡/已写回/待确认/失败/离线未写回） */
    let reciteOutcome = $state<RatingOutcomeView | null>(null);
    /** 39-03：防双击与重复提交（同会话同题同评级只写一次；失败后放行重试） */
    const reciteGuard = new RatingGuard();

    // 会话态
    let session = $state<PracticeSession | null>(null);
    let feedback = $state<null | { verdict: string; myAnswer: string | null }>(null);
    let selected = $state<string>("");
    let answerClock = $state<PausableClock>(idleClock());
    /** 草稿的响应式镜像：session 类实例非响应式（$state 不代理类实例），提交键的禁用态
     *  需要跟随草稿变化——三个作答框（数值/多空/文本）oninput 时同步此镜像 */
    let draftLive = $state("");
    let resumeError = $state("");
    let exitBusy = $state(false);

    /** 跳原笔记查看期间暂停单题秒表，返回/交互后继续；全真模考倒计时不走这里。 */
    function pauseActivePracticeClock(now: number = Date.now()) {
      if (view === "session" && answerClock.startedAt > 0) {
        answerClock = pauseClock(answerClock, now);
      } else if (view === "recite" && reciteClock.startedAt > 0) {
        reciteClock = pauseClock(reciteClock, now);
      }
    }
    function resumePausedPracticeClocks(now: number = Date.now()) {
      if (isClockPaused(answerClock)) answerClock = resumeClock(answerClock, now);
      if (isClockPaused(reciteClock)) reciteClock = resumeClock(reciteClock, now);
    }

    /** 43-01 lite：题目修订时间线（app.appendRevision 在编辑成功后落快照；此处只读+恢复） */
    let revOpenFor = $state("");
    let revLoaded = $state<Record<string, import("../../core/revision").QuestionRevision[]>>({});
    let revLoadingFor = $state("");
    let revLoadError = $state<Record<string, string>>({});
    let revLoadSeq = 0;
    let revRestoreKey = $state("");
    let revRestoreError = $state<Record<string, string>>({});
    let revRestoreFailedKey = $state("");
    const revList = (qid: string) => revLoaded[qid] ?? [];
    async function toggleRevisions(qid: string) {
      if (revOpenFor === qid) {
        revOpenFor = "";
        if (revLoadingFor === qid) { revLoadSeq++; revLoadingFor = ""; }
        return;
      }
      revLoadError = { ...revLoadError, [qid]: "" };
      revRestoreError = { ...revRestoreError, [qid]: "" };
      revRestoreFailedKey = "";
      revOpenFor = qid;
      if (qid in revLoaded) return;
      await loadRevisions(qid);
    }
    async function loadRevisions(qid: string) {
      if (!app) return;
      const request = ++revLoadSeq;
      revLoadingFor = qid;
      revLoadError = { ...revLoadError, [qid]: "" };
      try {
        const revisions = await executeLoadQuestionRevisions(app, qid);
        if (request === revLoadSeq) revLoaded = { ...revLoaded, [qid]: revisions };
      } catch (e) {
        if (request === revLoadSeq) {
          revLoadError = { ...revLoadError, [qid]: String(e instanceof Error ? e.message : e) };
        }
      } finally {
        if (request === revLoadSeq) revLoadingFor = "";
      }
    }
    async function restoreRevision(q: Question & { blockId: string }, rev: import("../../core/revision").QuestionRevision) {
      if (!app) return;
      const key = `${q.id}#${rev.ts}`;
      if (revRestoreKey) return;
      revRestoreKey = key;
      revRestoreError = { ...revRestoreError, [q.id]: "" };
      revRestoreFailedKey = "";
      try {
        const res = await executeRestoreQuestionRevision({ app, q, rev, t, showMessage });
        if (res.cancelled) return;
        if (res.next) questions = questions.map((x) => (x.id === q.id ? { ...x, ...res.next } : x));
        if (res.reloaded) {
          revLoaded = { ...revLoaded, [q.id]: res.reloaded };
          revLoadError = { ...revLoadError, [q.id]: "" };
        }
      } catch (e) {
        revRestoreError = { ...revRestoreError, [q.id]: String(e instanceof Error ? e.message : e) };
        revRestoreFailedKey = key;
      } finally { revRestoreKey = ""; }
    }

    /** 63-03 改答轨迹：qid → {首答, 每次修改}。非响应式存储（仅提交时读取）；
     *  原因弹层可见性是 UI 态单独管理。上限截断/取消不记等语义在 answerTrail.ts */
    const trails = new SvelteMap<string, AnswerTrail>();
    let reasonPromptQid = $state("");
    function trailInput(qid: string, value: string) {
      const res = recordAnswerTrailInput(trails, qid, value);
      if (res.promptReason) reasonPromptQid = qid;
    }
    function setEditReason(qid: string, reason: "unsure" | "evidence" | "misclick") {
      assignLastEditReason(trails, qid, reason);
      reasonPromptQid = "";
    }
    let sessionDone = $state<null | {
      total: number;
      correct: number;
      wrong: number;
      initialTotal?: number;
      initialCorrect?: number;
      delayedTotal?: number;
      delayedRecovered?: number;
      totalTimeS?: number;
      avgTimeS?: number;
    }>(null);
    /** 39-02：本次结算的会话模式（finishSession 时冻结，供队列身份/写回回执标注） */
    let settleMode = $state("");
    /** 已存错因回显（app.loadWrongReason；答错时载入，选择后即时高亮） */
    let savedReason = $state<string | undefined>(undefined);
    $effect(() => {
      const q = session?.current;
      if (feedback?.verdict === "wrong" && q && app) {
        void app.loadWrongReason(q.id).then((r: string | undefined) => { savedReason = r; });
      } else {
        savedReason = undefined;
      }
    });

    // 守卫态
    let newBankName = $state("");
    let creating = $state(false);
    let creatingSample = $state(false);
    let bankCreateError = $state("");
    let sampleNotice = $state("");

    // 导入态（思源审校隔离 + 二级工坊惰性 Seed）
    let bankFileInput = $state<HTMLInputElement | null>(null);
    let committing = $state(false);
    let trialBusy = $state(false);
    const importBusy = $derived(committing || trialBusy);
    let seedSeqCounter = 0;
    let importSubTabInitial = $state<"standard" | "cloze" | "siyuan" | "tag" | "glean">("standard");
    let aiSeedPayload = $state<{
      seq: number;
      source?: string;
      origin?: string;
      sourceBlockId?: string;
      sourceMaterial?: import("@/core/materials").MaterialDoc | null;
      segmentMeta?: any;
      kp?: string;
      quote?: string;
    } | null>(null);
    let importSeedPayload = $state<{
      seq: number;
      subTab?: "standard" | "cloze" | "siyuan" | "tag" | "glean";
      file?: File;
      ocrSegment?: {
        text: string;
        sourceName: string;
        mediaItems?: Array<{ placeholder: string; blob: Blob; filename: string }>;
      };
    } | null>(null);
    function pushAiSeed(seed: Omit<NonNullable<typeof aiSeedPayload>, "seq">) {
      aiSeedPayload = { ...seed, seq: ++seedSeqCounter };
    }
    function pushImportSeed(seed: Omit<NonNullable<typeof importSeedPayload>, "seq">) {
      importSeedPayload = { ...seed, seq: ++seedSeqCounter };
    }

    /** 思源出题与外部导入两页审校状态彻底隔离（doc#36 v4） */
    let siyuanImportReport = $state<ImportReport | null>(null);
    let siyuanImportError = $state("");
    let siyuanImportPreviewBankId = $state("");
    let siyuanImportResult = $state<null | { written: number; confirmed: number; missing: number; verified: boolean; cancelled?: boolean; unprocessed?: number; pendingIndex?: number }>(null);
    let siyuanUpdateResult = $state<null | { ok: number; failed: number; missing: number; unprocessed?: number }>(null);
    let siyuanTrialConfirmed = $state<string[]>([]);
    let siyuanTrialNote = $state("");
    let siyuanRetryPool = $state<Question[]>([]);
    let siyuanRetryBatch = $state("");
    let siyuanRetryBankId = $state("");
    let siyuanSpotIds = $state<string[]>([]);
    let siyuanSpotHtml = $state<Record<string, string>>({});
    let siyuanFixRow = $state<number | null>(null);
    let siyuanFixCells = $state<string[]>([]);
    let siyuanFixText = $state("");
    let siyuanFixNote = $state("");

    /** 题图双指缩放灯箱 & PDF 框选截题状态 */
    let zoomImageSrc = $state("");
    let zoomImageAlt = $state("");
    let pdfCropOpen = $state(false);
    let pdfCropFile = $state<File | null>(null);
    function openPdfCropModal(file: File) {
      pdfCropFile = file;
      pdfCropOpen = true;
    }
    function handlePracticeImageClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!(target instanceof HTMLImageElement) || !target.src) return;
      if (target.closest("button, a, .lv-crop-card, .lv-occlusion-canvas, .lv-lightbox-mask")) return;
      if (target.closest(".lv-question, .lv-rich, .lv-peek, .lv-recite-card, .lv-q-stem, .lv-opt-text, .lv-analysis, .lv-manual-preview")) {
        zoomImageSrc = target.src;
        zoomImageAlt = target.alt || "题目配图预览";
      }
    }

    /** 答前置信自评（U12 最小）：随本次 attempt 落流水；提交后不可改写最初记录 */
    let confidenceSel = $state<"sure" | "fuzzy" | "guess" | "">("");

    function resetSessionViewState(options?: { preserveSessionDone?: boolean }) {
      feedback = null;
      selected = "";
      draftLive = "";
      confidenceSel = "";
      if (!options?.preserveSessionDone) {
        sessionDone = null;
      }
    }

    let draftSaveTimer: ReturnType<typeof setTimeout> | null = null;
    function scheduleDebouncedDraftSave() {
      if (draftSaveTimer) clearTimeout(draftSaveTimer);
      draftSaveTimer = setTimeout(() => {
        draftSaveTimer = null;
        if (app && session && session.phase === "running") {
          void app.saveSession().catch(() => undefined);
        }
      }, 500);
    }

    function armPracticeExamHistory() {
      armExamHistory({
        isActive: () => (view === "session" && !sessionDone && !!session) || (view === "recite" && !reciteDone && !!reciteQueue.length),
        onSaveDraft: async () => {
          if (draftSaveTimer) { clearTimeout(draftSaveTimer); draftSaveTimer = null; }
          if (app && session) {
            await app.saveSession();
            await app.flush();
          }
        },
        onExit: async () => {
          const isFinished = !!sessionDone || !session || session.phase !== "running";
          if (session) {
            flushAbandonedSessionExposures(app, session, session.exposureMap());
            await app.saveSession();
            await app.flush();
          }
          if (isFinished) {
            session = null;
          } else {
            sessionRev++;
          }
          resetSessionViewState();
          socraticModalOpen = false;
          view = "entry";
          dataRev++;
          rebuildPlan();
        },
        confirmTitle: "退出做题？",
        confirmPrompt: "做题进度已自动保存至草稿，你可以随时返回继续作答。",
      });
    }

    onDestroy(() => {
      clearAutoNext();
      disarmExamHistory();
      if (draftSaveTimer) {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
        if (app && session && session.phase === "running") {
          void app.saveSession().catch(() => undefined);
        }
      }
    });

    let sessionSourceView = $state<View>("entry");

    function scrollMainToTop() {
      tabRoot?.querySelector(".lv-main")?.scrollTo?.({ top: 0 });
    }

    function enterSessionView(options?: { preserveSessionDone?: boolean }) {
      if (view !== "session" && view !== "recite") {
        sessionSourceView = view;
      }
      // 从题目详情抽屉的「练这道题/单题试做」进入会话时必须收起抽屉：
      // 否则 peek 抽屉给左侧 rail 打的 inert/aria-hidden 屏障不会释放，退出会话后 rail 不可点击也不可读。
      expandedId = "";
      resetSessionViewState(options);
      view = "session";
      if (options?.preserveSessionDone && sessionDone) {
        disarmExamHistory();
      } else {
        armPracticeExamHistory();
      }
      void tick().then(() => scrollMainToTop());
    }

    // ---------- 55-05 主观题逐采分点自评 ----------
    /** 当前题的采分点自评选择（criterionId → 等级）；切题/提交后重置 */
    let rubricRatings = $state<Record<string, CriterionRating>>({});
    /** 当前题的采分点自评依据（可选备注，进 breakdown 不回写分数） */
    let rubricNotes = $state<Record<string, string>>({});
    /** 自评存档（qid → 冻结快照）。自评是对作答的自我判断，不是作答事件本身，
     *  因此不写进 attempt 流水（避免污染正确率/错题派生），改用 aux 键持久化。 */
    let rubricArchive = $state<Record<string, RubricAssessmentSnapshot>>({});
    /** 自评已记录回执（当前题最近一次写入成功） */
    let rubricSaved = $state(false);
    let rubricSaveBusy = $state(false);
    let rubricEvalResult = $state<import("../../core/rubricEvaluator").RubricEvaluationResult | null>(null);

    function autoAlignRubric() {
      const curQ = session?.current;
      if (!curQ) return;
      const ansText = isChoiceQuestion(curQ) ? selected : session?.getDraft(curQ.id) || selected;
      const res = autoAlignRubricEvaluation(curQ, ansText);
      rubricEvalResult = res;
      rubricRatings = { ...rubricRatings, ...res.recommendedRatings };
      rubricSaved = false;
      showMessage(t("rubric.autoAligned"), 2500, "info");
    }
    /** 当前题是否有 rubric 规格且在反馈态 */
    const currentRubric = $derived(session?.current?.rubric as RubricSpec | undefined);
    /** 当前题的自评计分（未评项不计入分母） */
    const rubricScore = $derived(calculateCurrentRubricScore(session?.current, rubricRatings, rubricNotes));
    /** 当前题已记录的自评快照（从存档读回，记录后不随 UI 草稿变化） */
    const recordedRubricSnapshot = $derived.by(() => {
      const q = session?.current;
      if (!q) return null;
      return rubricArchive[q.id] ?? null;
    });
    /** 作者改 rubric 后，历史自评分如实标注漂移而非静默重算 */
    const currentRubricDrifted = $derived(
      currentRubric && recordedRubricSnapshot ? isRubricDrifted(currentRubric as RubricSpec, recordedRubricSnapshot) : false,
    );

    // ---------- 55-05 自评存档读写（aux 键 rubric/assessments；不污染 attempt 流水与统计） ----------
    async function loadRubricArchive() {
      rubricArchive = await loadRubricArchiveAux(app);
    }
    /** 记录当前题的自评（冻结快照；未评完也可记录，快照如实标注 unratedCount） */
    async function recordRubricAssessment() {
      const q = session?.current;
      if (!q?.rubric || !rubricScore || rubricSaveBusy || !app) return;
      rubricSaveBusy = true;
      try {
        const res = await executeRecordRubricAssessment({
          app,
          rubricArchive,
          q,
          rubricScore,
          showMessage,
          t,
        });
        rubricArchive = res.nextArchive;
        rubricSaved = res.saved;
      } finally {
        rubricSaveBusy = false;
      }
    }
    function exportCurrentRubricCsv() {
      if (!rubricScore) return;
      exportRubricBreakdownCsvFile(rubricScore);
      showMessage(t("rubric.exportReady"), 2600, "info");
    }

    // 题库健康（TODO 2.2）：重复聚类 + 缺字段清单（纯函数，浏览视图按需展开）
    let healthOpen = $state(false);
    const healthBundle = $derived.by(() => computeBankHealthMetricsBundle(app, questions, healthOpen));
    const health = $derived(healthBundle.health);
    const answerDist = $derived(healthBundle.answerDist);
    const unreviewed = $derived(healthBundle.unreviewed);
    const coverage = $derived(healthBundle.coverage);
    const orphanDiag = $derived(healthBundle.orphanDiag);
    let filterOrphanKind = $state<OrphanKind | "">("");
    const drillOrphanKind = (kind: OrphanKind) => { filterOrphanKind = filterOrphanKind === kind ? "" : kind; };
    const clearOrphanFilter = () => { filterOrphanKind = ""; };
    const downloadHealthCsv = () => { if (health) exportHealthCsvFile(health, orphanDiag ?? undefined); };

    // ---------- 43-07 重复簇合并助手 ----------
    let activeClusterIndex = $state(-1);
    let mergeBusy = $state(false);
    const toggleCluster = (index: number) => { activeClusterIndex = activeClusterIndex === index ? -1 : index; };

    async function mergeClusterToTarget(targetQ: Question & { blockId: string }, clusterIds: string[]) {
      if (!app || mergeBusy) return;
      const { confirmDialogSync } = await import("../../libs/dialog");
      mergeBusy = true;
      try {
        const res = await executeClusterMergeToTarget(app, targetQ, clusterIds, questionMap, confirmDialogSync, t);
        if (res.success) {
          await refreshQuestionsAfterWrite(questions.length - res.othersCount);
          activeClusterIndex = -1;
          showMessage(t("health.mergeSuccess") + t("e2.practice.mergedAttemptsPrefix", "（迁移 ") + res.mergedAttemptsCount + t("e2.practice.mergedAttemptsSuffix", " 条作答记录）"), 3200, "info");
        }
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4200, "error");
      } finally {
        mergeBusy = false;
      }
    }

    // 每题用时显示 + 超时提示（TODO 13 组 lite）：会话作答期 1s tick；超时阈值取设置（0=关）
    let qTick = $state(0);
    $effect(() => {
      if (view !== "session" || feedback) return;
      const t = setInterval(() => { qTick++; }, 1000);
      return () => clearInterval(t);
    });
    const qElapsedS = $derived.by(() => { void qTick; return Math.floor(elapsedClockMs(answerClock) / 1000); });
    /** 会话推进版本号：PracticeSession 是类实例（$state 不代理类实例），其内部变更（next/submit）
     *  不触发模板更新——会话读数（当前题/进度）的响应式来源是本计数器。
     *  bump 点：提交后、切题后；session 变量赋值点（start/resume/discard）本身即响应式。 */
    let sessionRev = $state(0);
    /** 会话恢复/回退后从 PracticeSession 读出的草稿；不能只依赖输入框 oninput 镜像。 */
    const currentDraft = $derived.by(() => {
      void sessionRev;
      const q = session?.current;
      return q && !isChoiceQuestion(q) ? session.getDraft(q.id) : "";
    });
    const curQ = $derived.by(() => { void sessionRev; return session?.current ?? null; });
    const canSubmitAnswer = $derived(curQ && (isChoiceQuestion(curQ)
      ? !!answerChoices(curQ).length && !!selected.trim()
      : specOf(curQ)?.kind === "multiBlank"
        ? draftLive.split(";;").some((part) => !!part.trim())
        : !!draftLive.trim()));
    const curProgress = $derived.by(() => { void sessionRev; return session ? session.progress : { done: 0, total: 0 }; });
    /** 当前题的历史统计（作答次数/正确率），驱动会话侧栏"本题统计"chip */
    const curQStats = $derived.by(() => {
      void sessionRev;
      const q = curQ;
      if (!q) return null;
      return app.derived().byQuestion.get(q.id) ?? null;
    });
    /** 结算页知识点分布：按 kp 聚合本次会话的对错，帮助即时识别薄弱考点 */
    const kpBreakdown = $derived.by(() => {
      void sessionRev;
      if (!sessionDone || !session) return [];
      return computeSessionKpBreakdown(session.answered, questionMap);
    });
    /** benchmark-fusion（Kangaroo 标杆）：薄弱标签排行——本次会话正确率 < 60% 的考点根标签，最弱优先 */
    const weakRank = $derived(rankWeakTags(kpBreakdown));
    /** benchmark-fusion（Moodle CBM）：结算归集——本次会话内的蒙对/自信错信号（done 卡一句式提示） */
    const cbmSettle = $derived.by(() => {
      void sessionRev;
      if (!sessionDone || !session || !app) return null;
      try {
        const qids = new Set(session.answered.map((a) => a.qid));
        const events = app.attempts.all().filter((e) => qids.has(e.qid) && e.sessionId === session.id);
        return cbmSettleSummary(cbmScan(events), qids);
      } catch { return null; }
    });
    /** 54 第三刀：数值/多空作答框——curSpec 取当前题的结构化作答规则；多空草稿按 ";;" 切分为逐空输入 */
    const curSpec = $derived.by(() => {
      void sessionRev;
      return view === "session" && session?.current ? specOf(session.current) : null;
    });
    let blankParts = $state<string[]>([]);
    let blankPartsFor = $state("");
    $effect(() => {
      const q = curQ;
      const spec = curSpec;
      if (view !== "session" || !q || spec?.kind !== "multiBlank") return;
      const position = `${session.id}:${curProgress.done}`;
      if (blankPartsFor !== position) {
        blankParts = splitBlanks(feedback?.myAnswer ?? session.getDraft(q.id) ?? "", spec.blanks.length);
        blankPartsFor = position;
      }
    });
    function setBlank(i: number, v: string) {
      const q = session?.current;
      if (!q) return;
      blankParts[i] = v;
      draftLive = joinBlanks(blankParts);
      session.setDraft(q.id, draftLive);
      scheduleDebouncedDraftSave();
    }
    const qTimeoutS = $derived.by(() => { void settingsRev; return Math.max(0, Number(plugin.settingUtils?.get?.("perQuestionTimeoutS") ?? 0) || 0); });
    /** 44-01：反馈时机策略（逐题即时 / 小组延迟复盘 / 会话末尾集中复盘。作答事件完全一致） */
    const feedbackMode = $derived.by(() => {
      void settingsRev;
      return resolveFeedbackTimingMode(
        plugin.settingUtils?.get?.("feedbackTiming"),
        plugin.settingUtils?.get?.("feedbackEndReview"),
      );
    });
    let groupBatchModal = $state<GroupBatchSummary | null>(null);
    let diagnosisModal = $state<AdaptiveDiagnosisReport | null>(null);
    let groupBatchStart = $state(1); // 44-01 当前小组批次起始题号（1-based）

    // 导入批次回滚（TODO 12 组）：按 custom-exam-batch 定位块逐块删除；只动题块不动流水
    const batchList = $derived(healthOpen && questions.length ? app.listBatches(questions) : []);
    let rollbackBusy = $state("");

    async function undoBatch(batch: string) {
      if (rollbackBusy || !app) return;
      rollbackBusy = batch;
      try {
        const { confirmDialogSync } = await import("../../libs/dialog");
        const ok = await executeRollbackBatchWithConfirm({
          app, activeBankId, batch, questions, confirmDialogSync, showMessage, offline, t,
        });
        if (ok) await loadQuestions();
      } finally { rollbackBusy = ""; }
    }

    /** 题库 CSV 导出（TODO 8 组 lite）：官方模板表头，Excel 可直接编辑后重导入 */
    function exportBankCsv() {
      if (!questions.length) { showMessage(t("state.emptyBank"), 2800, "info"); return; }
      exportBankQuestionsCsvFile(questions, bankName);
    }

    // 批量编辑（43-06 lite）：多选 → dry-run 计划预览 → 应用 → 可撤销（逆向计划）
    let batchMode = $state(false);
    let selectedIds = $state<Record<string, boolean>>({});
    let batchField = $state<import("@/core/batchEdit").BatchField>("kp");
    let batchValue = $state("");
    let batchPreview = $state<import("@/core/batchEdit").BatchPlan | null>(null);
    let appliedChanges = $state<import("@/core/batchEdit").BatchChange[]>([]);
    let batchBusy = $state(false);
    let batchNote = $state("");
    const selectedCount = $derived(Object.keys(selectedIds).length);

    function selectAllCurrentPage() {
      const next: Record<string, boolean> = {};
      for (const q of shownQuestions) next[q.id] = true;
      selectedIds = next;
    }
    function clearSelection() {
      selectedIds = {};
    }
    let batchCardBusy = $state(false);
    async function batchConvertToCards() {
      if (!selectedCount || batchCardBusy || !activeBankId) return;
      const targetQuestions = filterSelectedQuestions(questions, selectedIds);
      if (!targetQuestions.length) return;
      batchCardBusy = true;
      try {
        const n = await app?.convertToCards(activeBankId, bankName, targetQuestions);
        showMessage(`${t("memory.toCardDone")} (${n})`, 3200, "info");
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4200, "error");
      } finally {
        batchCardBusy = false;
      }
    }

    async function printSelectedQuestions(format: PrintPaperFormat = "exam") {
      if (!selectedCount) return;
      const targetQuestions = filterSelectedQuestions(questions, selectedIds);
      await printQuestionsByFormat(format, `${bankName || "题库"} · 勾选题卷`, targetQuestions, showMessage, undefined, t);
    }

    async function printFilteredByFormat(format: PrintPaperFormat) {
      const targetQuestions = filteredQuestions.filter((q) => q.type !== "material");
      if (!targetQuestions.length) return;
      await printQuestionsByFormat(format, bankName || "题库", targetQuestions, showMessage, undefined, t);
    }

    function previewBatch() {
      batchNote = "";
      const picked = questions.filter((q) => selectedIds[q.id]);
      if (!picked.length) return;
      if (!batchValue) { batchNote = t("batch.needValue"); return; }
      batchPreview = planBatchEdit(picked, batchField, batchValue);
    }

    async function applyBatch(undo = false) {
      if (batchBusy || !app.kernelOnline) { batchNote = t("state.offlineHint"); return; }
      let changes = undo ? invertPlan(appliedChanges) : batchPreview?.changes ?? [];
      if (undo && !changes.length && batchUndo && batchUndo.bankId === activeBankId) {
        changes = invertPlan(batchUndo.changes);
      }
      if (!changes.length) return;
      batchBusy = true; batchNote = "";
      try {
        const res = await executeApplyBatchChanges({ app, changes, undo, activeBankId, t });
        batchNote = res.note;
        appliedChanges = res.appliedChanges;
        batchUndo = res.undo;
        await saveBatchUndo();
        await loadQuestions();
      } catch (e) {
        batchNote = String(e instanceof Error ? e.message : e);
      } finally { batchBusy = false; }
    }

    /** 最近一次批量编辑的持久化（43-06 剩余）：重载后仍可逆向撤销；换库不误撤 */
    let batchUndo = $state<null | { changes: import("@/core/batchEdit").BatchChange[]; bankId: string; at: number }>(null);
    const batchUndoHere = $derived(!!batchUndo && batchUndo.bankId === activeBankId);
    async function loadBatchUndo() {
      batchUndo = await loadBatchUndoAux(app);
    }
    async function saveBatchUndo() {
      await saveBatchUndoAux(app, batchUndo);
    }

    // ---------- 考点治理（51-02 lite）：kp 概览/同义名合并/空考点填充（复用批量编辑 dry-run+撤销） ----------
    let kpOpen = $state(false);
    let kpMergeFrom = $state("");
    let kpMergeTo = $state("");
    let kpMergePlan = $state<import("@/core/batchEdit").BatchPlan | null>(null);
    let kpFillKp = $state("");
    let kpFillPlan = $state<import("@/core/batchEdit").BatchPlan | null>(null);
    let kpBusy = $state(false);
    let kpNote = $state("");
    const kpData = $derived(kpOpen && questions.length ? kpAudit(questions) : null);

    // ---------- 考纲对照（51-01/03 lite）：粘贴大纲 → 树 → kp 前缀覆盖、零题缺口导出 ----------
    let sylText = $state("");
    let sylPublisher = $state("");
    let sylYear = $state("");
    let sylSource = $state("");
    let sylPreviewRoots = $state<import("@/core/syllabus").SyllabusNode[] | null>(null);
    let sylError = $state("");
    let sylNote = $state("");
    const sylDoc = $derived(app ? app.syllabusDoc() : null);
    // 51-03 后半：kp → { 题数, 已独立掌握, 缺来源 }（独立=存在无受助的答对记录；练一题≠掌握节点，只报覆盖）
    const sylKpStats = $derived.by(() => computeSyllabusKpStats(app, questions));

    function previewSyllabus() {
      const res = previewSyllabusText(app, sylText, t);
      sylPreviewRoots = res.roots;
      sylError = res.error;
    }

    async function importSyllabus() {
      if (!sylPreviewRoots?.length) return;
      const res = await importSyllabusToApp(
        app,
        sylPreviewRoots,
        { publisher: sylPublisher.trim() || undefined, year: sylYear.trim() || undefined, source: sylSource.trim() || undefined },
        t,
      );
      sylNote = res.note;
      sylError = res.error;
      if (!res.error) {
        sylPreviewRoots = null;
        sylText = "";
      }
    }

    function downloadSyllabusGaps() {
      if (sylDoc?.roots) exportSyllabusGapsCsv(sylDoc.roots, sylKpStats);
    }

    // ---------- 勘误回导（57 lite）：导出模板（qid+当前值）→ 线下修订 → 回导 dry-run → 批量应用（撤销基线共用） ----------
    let errataOpen = $state(false);
    let errataPlan = $state<import("@/core/errata").ErrataPlan | null>(null);
    let errataErrors = $state<{ row: number; reason: string }[]>([]);
    let errataBusy = $state(false);
    let errataNote = $state("");

    function exportErrataTemplate() {
      exportErrataTemplateCsv(questions, bankName);
    }

    async function onErrataFile(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      errataBusy = true; errataNote = "";
      try {
        const res = await parseErrataFileInput(file, questions as (Question & { blockId?: string })[]);
        errataErrors = res.errors;
        errataPlan = res.plan;
      } finally { errataBusy = false; }
    }

    async function applyErrata() {
      const plan = errataPlan;
      if (!plan?.changes.length || errataBusy) return;
      errataBusy = true;
      try {
        const res = await executeApplyErrata(app, plan, activeBankId, t);
        batchUndo = res.undo;
        await saveBatchUndo();
        errataNote = res.note;
        errataPlan = null;
        void loadQuestions();
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4200, "error");
      } finally { errataBusy = false; }
    }

    // ---------- 打印视图（68-01 lite）：题册/答案册分离，作用于当前筛选全集 ----------
    const printQuestionSheet = () => printFilteredQuestionSheet(bankName, filteredQuestions, showMessage, t);
    const printAnswerSheet = () => printFilteredAnswerSheet(bankName, filteredQuestions, showMessage, t);
    const printAnswerCard = () => printFilteredAnswerCard(bankName, filteredQuestions, showMessage, t);

    // ---------- 纸笔回录（68-02 lite）：题号=作答 → 判分预览 → append 流水（mode=paper，不覆盖任何线上数据） ----------
    let paperOpen = $state(false);
    let paperText = $state("");
    let paperBusy = $state(false);
    let paperNote = $state("");
    const paperPreview = $derived.by(() => (paperOpen ? computePaperRecallPreview(paperText, filteredQuestions) : null));
    async function applyPaperRecall() {
      const pv = paperPreview;
      if (!pv || paperBusy || !app) return;
      paperBusy = true;
      try {
        const res = executeApplyPaperRecall(app, pv.items, t);
        paperNote = res.note;
        if (res.count > 0) {
          await app.flush();
          dataRev++;
          paperText = "";
        }
      } finally { paperBusy = false; }
    }

    const previewKpMerge = () => { const res = previewKpMergePlan(questions, kpMergeFrom, kpMergeTo, t); kpNote = res.note; kpMergePlan = res.plan; };
    const previewKpFill = () => { const res = previewKpFillPlan(questions, kpFillKp, t); kpNote = res.note; kpFillPlan = res.plan; };
    /** 应用治理变更：与批量编辑共用 SaveGate 闸与撤销基线（撤销走同一 batchedit/last） */
    async function applyKpPlan(plan: import("@/core/batchEdit").BatchPlan) {
      if (kpBusy || !app.kernelOnline) { kpNote = t("state.offlineHint"); return; }
      if (!plan.changes.length) return;
      kpBusy = true; kpNote = "";
      try {
        const res = await executeApplyKpPlan(app, plan, activeBankId, t);
        kpNote = res.note;
        batchUndo = res.undo;
        await saveBatchUndo();
        kpMergePlan = null; kpFillPlan = null;
        await loadQuestions();
      } catch (e) {
        kpNote = String(e instanceof Error ? e.message : e);
      } finally { kpBusy = false; }
    }

    const bankName = $derived(banks.find((b) => b.id === activeBankId)?.name ?? "");
    const bankCategory = $derived(banks.find((b) => b.id === activeBankId)?.category ?? "general");
    const hasBank = $derived(banks.length > 0);
    const offline = $derived(!app?.kernelOnline);
    /** onMount 注册的窗口事件监听清理（Svelte onMount 返回值与内部 async 冲突时用变量中转） */
    let onMountCleanup: (() => void) | null = null;
    onMount(() => () => {
      onMountCleanup?.(); onMountCleanup = null;
      clearReciteSubmitTimer();
      clearMoreFocusTimer();
      clearAutoNext();
    });

    // ---------- 题目编辑（43-01 lite：块菜单「编辑」→ 浏览视图内联表单） ----------
    let editingId = $state("");
    let editBusy = $state(false);
    let editError = $state("");
    let editDraft = $state<import("./services/questionEditService").QuestionEditDraft | null>(null);
    let editSpecOpen = $state(false);
    let editSpecUnit = $state("");
    let editSpecAbsTol = $state("");
    let editSpecRelPct = $state("");
    let editSpecAltUnits = $state("");
    function loadSpecFields(spec: import("../../core/structuredAnswer").AnswerSpec | undefined) {
      const f = extractNumericSpecFields(spec);
      editSpecUnit = f.unit;
      editSpecAbsTol = f.absTol;
      editSpecRelPct = f.relPct;
      editSpecAltUnits = f.altUnits;
    }

    function openEditForm(q: Question) {
      editError = "";
      editingId = q.id;
      editDraft = createQuestionEditDraft(q);
      loadSpecFields(q.answerSpec);
      editSpecOpen = q.answerSpec?.kind === "numeric";
    }
    function closeEditForm() {
      editingId = ""; editDraft = null; editError = "";
    }
    async function saveEdit(q: Question & { blockId: string }) {
      if (!editDraft || editBusy) return;
      editBusy = true; editError = "";
      try {
        const res = await executeSaveQuestionEdit(app, q, editDraft, {
          absTol: editSpecAbsTol,
          relPct: editSpecRelPct,
          unit: editSpecUnit,
          altUnits: editSpecAltUnits,
        }, t);
        if (res.error) {
          editError = res.error;
          return;
        }
        questions = questions.map((x) => (x.id === q.id ? { ...x, ...res.next } : x));
        closeEditForm();
        showMessage(t("edit.saved"), 2800, "info");
      } catch (e) {
        editError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
      } finally { editBusy = false; }
    }

    // ---------- 题目生命周期流转（43-01：draft ↔ review ↔ published ↔ deprecated） ----------
    let peekLifecycleBusy = $state(false);
    let peekLifecycleError = $state<Record<string, string>>({});
    async function changePeekLifecycle(q: Question & { blockId: string }, nextStatus: QuestionLifecycleStatus) {
      if (!app || peekLifecycleBusy) return;
      peekLifecycleBusy = true;
      peekLifecycleError = { ...peekLifecycleError, [q.id]: "" };
      try {
        const next = await executeChangeQuestionLifecycle(app, q, nextStatus, showMessage, t);
        questions = questions.map((x) => (x.id === q.id ? { ...x, ...next } : x));
      } catch (e) {
        peekLifecycleError = {
          ...peekLifecycleError,
          [q.id]: offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e),
        };
      } finally {
        peekLifecycleBusy = false;
      }
    }

    // ---------- 题目争议标记与处置单（57-04：多解/缺条件/答案存疑/资料过期） ----------
    let disputeFormOpenFor = $state("");
    let disputeReason = $state<DisputeReason>("wrong_answer");
    let disputeNote = $state("");
    let disputeResolution = $state("");
    let disputeBusy = $state(false);
    let disputeError = $state("");

    // ---------- 题目使用深度分析（43-02：选项选择率、干扰项有效性与低样本提示） ----------
    let itemAnalysisOpenFor = $state("");
    let itemAnalysisReport = $state<ItemAnalysisReport | null>(null);

    function toggleItemAnalysis(q: Question) {
      if (itemAnalysisOpenFor === q.id) {
        itemAnalysisOpenFor = "";
        itemAnalysisReport = null;
        return;
      }
      itemAnalysisOpenFor = q.id;
      const events = app?.attempts.all() ?? [];
      itemAnalysisReport = analyzeQuestionUsage(q, events);
    }

    const downloadItemAnalysisCsv = exportItemAnalysisReportCsv;

    function toggleDisputeForm(q: Question) {
      disputeError = "";
      if (disputeFormOpenFor === q.id) {
        disputeFormOpenFor = "";
        disputeNote = "";
        disputeResolution = "";
      } else {
        disputeFormOpenFor = q.id;
        const init = initDisputeFormValues(q);
        disputeReason = init.reason;
        disputeNote = init.note;
        disputeResolution = init.resolution;
      }
    }

    async function runDisputeMutation(q: Question & { blockId: string }, mutateFn: () => Promise<{ updated?: Partial<Question>; error?: string }>) {
      if (disputeBusy || !app) return;
      disputeBusy = true; disputeError = "";
      try {
        const res = await mutateFn();
        if (res.error) { disputeError = res.error; return; }
        if (res.updated) {
          questions = questions.map((x) => (x.id === q.id ? { ...x, ...res.updated } : x));
          disputeFormOpenFor = "";
        }
      } catch (e) {
        disputeError = String(e instanceof Error ? e.message : e);
      } finally { disputeBusy = false; }
    }

    const submitFlagDispute = (q: Question & { blockId: string }) =>
      runDisputeMutation(q, () => validateAndFlagDispute({ app, q, reason: disputeReason, note: disputeNote, showMessage, t }));

    const submitResolveDispute = (q: Question & { blockId: string }) =>
      runDisputeMutation(q, () => validateAndResolveDispute({ app, q, resolution: disputeResolution, showMessage, t }));

    const submitClearDispute = (q: Question & { blockId: string }) =>
      runDisputeMutation(q, () => handleClearDispute({ app, q, showMessage, t }));

    // ---------- 章节树过滤（TODO 2.2：notebook→doc→heading） ----------
    let sectionOpen = $state(false);
    let sectionTree = $state<import("@/core/sectionTree").DocNode[]>([]);
    let sectionSel = $state<import("@/core/sectionTree").SectionRef | null>(null);
    let sectionBusy = $state(false);
    const sectionLabel = $derived(resolveSectionNodeLabel(sectionTree, sectionSel));

    async function toggleSectionTree() {
      sectionOpen = !sectionOpen;
      if (sectionOpen && !sectionTree.length && activeBankId && app) {
        sectionBusy = true;
        try {
          sectionTree = await loadBankSectionTree(app, activeBankId);
        } finally {
          sectionBusy = false;
        }
      }
    }

    onMount(() => {
      const pendingView = consumePendingPracticeView(plugin);
      const initialView = pendingView?.view ?? plugin?.pendingInitialView;
      const pendingQuiz = (plugin as any)?.pendingExternalQuiz;
      const pid = plugin?.pendingQuestionId;
      const pending = plugin?.pendingPractice;
      const pendingPracticeBankId = plugin?.pendingPracticeBankId;
      const pBrowse = plugin?.pendingBrowseQid;
      const pEdit = plugin?.pendingEditQid;
      const pendingBrowseOrEditBank = plugin?.pendingBrowseBank ?? plugin?.pendingEditBank;
      const explicitBankIdFromMount = pendingView?.bankId ?? pendingPracticeBankId;
      const hasExplicitNonEntryTarget = Boolean(
        pendingQuiz ||
          pid ||
          pending?.length ||
          pBrowse ||
          pEdit ||
          (initialView && initialView !== "entry"),
      );
      let deepLinkCommitted = hasExplicitNonEntryTarget;
      let manualInputApplied = Boolean(pendingQuiz || (pendingView?.sourceText && (initialView === "entry" || initialView === "manual")));

      let appInitStarted = false;
      const initAppData = () => {
        if (!app || appInitStarted) return;
        appInitStarted = true;
        if (plugin.settingUtils?.get?.("soundEnabled") !== undefined) {
          soundEnabled = Boolean(plugin.settingUtils.get("soundEnabled"));
        }
        errorMsg = "";
        void (async () => {
          try { explainHistory = (await app.loadAux<Record<string, import("@/ai/client").AiMessage[]>>("ai/explain-history")) ?? {}; } catch { /* 忽略 */ }
          await loadSmartViews();
          await loadBatchUndo();
          await loadAiTaskLog();
          void retryCheckinPending().catch((e: unknown) => showMessage(String(e instanceof Error ? e.message : e), 3600, "error")); // 48-03：上次未写入的打卡事件原引用补写
          void loadCheckinStreak(); // 48-04 lite：桥开启时读连续天数（只读投影）
          void loadRubricArchive(); // 55-05：读回已记录的主观题自评存档
          // 45-06：恢复未提交的录题草稿（若已被外部深链/划词填充，则不覆盖用户或深链输入）
          try {
            const d = await loadManualDraftAux(app);
            if (!manualInputApplied && !mStem.trim() && !mExpansion.trim() && !mSourceBlockId.trim() && (d?.stem?.trim() || d?.expansion?.trim())) {
              mType = (d.type as typeof mType) ?? "single";
              mStem = d.stem ?? ""; mOptions = d.options?.length ? d.options : ["", ""];
              mAnswer = d.answer ?? ""; mAnalysis = d.analysis ?? ""; mExpansion = d.expansion ?? "";
              mKp = d.kp ?? ""; mSecondaryKps = d.secondaryKps ?? ""; mPrerequisites = d.prerequisites ?? ""; mSource = d.source ?? ""; mGroup = d.group ?? "";
              mSpecOpen = d.specOpen ?? false; mSpecUnit = d.specUnit ?? ""; mSpecAbsTol = d.specAbsTol ?? ""; mSpecRelPct = d.specRelPct ?? ""; mSpecAltUnits = d.specAltUnits ?? "";
              mSpecOrderIndependent = d.orderIndependent ?? false;
              mRubricOpen = d.rubricOpen ?? false; mRubricText = d.rubricText ?? "";
              mStudyLang = d.studyLang ?? "zh-CN"; mStudyPhonetic = d.studyPhonetic ?? "";
              mStatus = d.status ?? "published"; mFamily = d.family;
              mSourceBlockId = d.sourceBlockId ?? "";
              draftRestored = true;
            }
          } catch { /* 草稿读取失败静默 */ }
        })();
        const boot = async () => {
          if (!app.tier2Ready && typeof app.ensureTier2Loaded === "function") {
            await app.ensureTier2Loaded().catch(() => undefined);
          }
          banks = app.listBanks();
          // 若异步加载期间已有深链入口切换了题库或直达详情/单题，严禁再被 boot 默认策略覆盖
          if (deepLinkCommitted && activeBankId) {
            void refreshBankCounts();
            return;
          }
          const resolvedBankId = resolveInitialActiveBankId({
            banks,
            rememberedBankId: readLocal(BANK_PREF_KEY),
            pendingViewBankId: pendingView?.bankId,
            pendingPracticeBankId: pendingPracticeBankId ?? plugin?.pendingPracticeBankId,
          });
          if (!deepLinkCommitted || !activeBankId) {
            activeBankId = resolvedBankId;
          }
          if (activeBankId && !deepLinkCommitted) {
            await refreshQuestionsAfterWrite(0);
            if (deepLinkCommitted) {
              void refreshBankCounts();
              return;
            }
            if (
              !explicitBankIdFromMount &&
              !plugin?.pendingPracticeBankId &&
              questions.filter((q) => q.type !== "material").length === 0 &&
              banks.length > 1
            ) {
              for (const b of banks) {
                if (deepLinkCommitted) break;
                if (b.id === activeBankId) continue;
                try {
                  const candidateQs = await app.listQuestions(b.id);
                  if (deepLinkCommitted) break;
                  if (candidateQs.some((q) => q.type !== "material")) {
                    activeBankId = b.id;
                    rememberBank(b.id);
                    await onBankSwitch();
                    break;
                  }
                } catch { /* ignore */ }
              }
            } else {
              rememberBank(activeBankId);
            }
            void refreshBankCounts();
            if (deepLinkCommitted) return;

            // 恢复未完成会话供主页卡片展示（默认绝不擅自直进做题/背诵页；仅显式点继续练习时才进入）
            try {
              const wantsExplicitResume = Boolean(plugin?.pendingResumeSession);
              const bootResume = await hydratePracticeBootResumables({
                app,
                activeBankId,
                questions,
                loadQuestions,
                externalStartBusy,
                hasExplicitInitialTarget: hasExplicitNonEntryTarget || deepLinkCommitted,
                pendingResumeSession: wantsExplicitResume,
              });
              if (plugin) plugin.pendingResumeSession = false;
              if (deepLinkCommitted) return;

              if (bootResume.session) {
                session = bootResume.session;
                syncSessionScratchpad(bootResume.session);
                sessionRev++;
              }
              if (bootResume.reciteSnapshot && !externalStartBusy) {
                reciteQueue = bootResume.reciteSnapshot.queue;
                reciteCursor = bootResume.reciteSnapshot.cursor;
                reciteRevealed = bootResume.reciteSnapshot.revealed;
                reciteDone = bootResume.reciteSnapshot.done;
                reciteHint = bootResume.reciteSnapshot.hint;
                reciteRatings = bootResume.reciteSnapshot.ratings;
                reciteSessionId = bootResume.reciteSnapshot.sessionId;
                reciteClock = startClock();
              }

              if (bootResume.resumeTargetView === "recite" && reciteQueue.length > 0 && !reciteDone) {
                resumeRecite();
              } else if (bootResume.resumeTargetView === "session" && session) {
                await resume();
              } else if (wantsExplicitResume && !hasExplicitNonEntryTarget) {
                showMessage(t("e2.practice.noUnfinishedPractice", "当前没有未完成的练习，可直接在主页开始新练习"), 2600, "info");
              }
              rebuildPlan();
            } catch {
              /* ignore */
            } finally {
              loading = false;
            }
          } else {
            loading = false;
          }
        };
        void boot();
      };

      if (app) {
        initAppData();
      } else {
        loading = true;
      }
      /** 错题本/块菜单 → 单题会话（qid 定位；首次挂载 questions 未加载，先按库拉取） */
      async function startSingleById(pid: string) {
        if (!pid) return false;
        deepLinkCommitted = true;
        const all = questions.length ? questions : await loadQuestions();
        const q = all.find((x) => x.id === pid);
        if (!q) { showMessage(t("query.empty"), 3200, "info"); return true; }
        if (!(await negotiateStart([q], "wrong"))) return true;
        enterSessionView();
        return true;
      }
      /** 块菜单「在练习台打开/编辑」→ 浏览视图按 qid 聚焦（题目在其它库时自动切库） */
      async function focusInBrowse(pid: string, edit: boolean, bankId?: string) {
        if (!pid) return;
        deepLinkCommitted = true;
        if (app && !banks.length) banks = app.listBanks();
        if (bankId && bankId !== activeBankId && banks.some((b) => b.id === bankId)) {
          activeBankId = bankId;
          rememberBank(bankId);
        }
        const all = await loadQuestions();
        sectionSel = null;
        setSearch(pid);
        view = "browse";
        loading = false;
        const q = all.find((x) => x.id === pid);
        if (!q) { showMessage(t("query.empty"), 3200, "info"); return; }
        expandedId = q.id;
        if (edit) openEditForm(q);
      }
      // 40-05：已开 Tab 时 pending* 字段无人消费 → 经 lv-exam:* 总线补齐移交（信封 v1，未知版本不投递）
      const onOpenQ = (env: import("@/core/bus").BusEvent<{ qid: string }>) => { deepLinkCommitted = true; void startSingleById(env.payload.qid); };
      const onBrowseQ = (env: import("@/core/bus").BusEvent<{ qid: string; bank?: string }>) => {
        deepLinkCommitted = true;
        void focusInBrowse(env.payload.qid, false, env.payload.bank);
      };
      const onEditQ = (env: import("@/core/bus").BusEvent<{ qid: string; bank?: string }>) => {
        deepLinkCommitted = true;
        void focusInBrowse(env.payload.qid, true, env.payload.bank);
      };
      const onOpenPracticeQuestions = (env: import("@/core/bus").BusEvent<{ qids: string[]; bank: string }>) => {
        deepLinkCommitted = true;
        const pending = plugin?.pendingPractice;
        const samePending = pending?.length === env.payload.qids.length && pending.every((q, i) => q.id === env.payload.qids[i]);
        if (samePending && plugin?.pendingPracticeBankId === env.payload.bank) {
          if (plugin) {
            plugin.pendingPractice = undefined;
            plugin.pendingPracticeBankId = undefined;
          }
        }
        void startExternalPractice(env.payload.qids, env.payload.bank);
      };
      // 稳定入口深链（window.siyuanExam.wrongbook → 错题本视图；新开与已开 Tab 同路径）
      function applyMaterialRequest(request: import("@/core/pluginTab").PracticeViewRequest | undefined) {
        if (!request?.sourceText) return;
        if (request.view === "ai") {
          const sourceLabel = request.sourceKind === "document" ? t("ai.sourceFromDocument") : t("ai.sourceFromBlock");
          const origin = request.sourceTitle
            ? `${sourceLabel.replace("{title}", request.sourceTitle)}${request.sourceTruncated ? ` · ${t("ai.sourceTruncated").replace("{n}", String(request.sourceText.length))}` : ""}`
            : "";
          pushAiSeed({
            source: request.sourceText,
            sourceBlockId: request.sourceBlockId ?? "",
            origin,
            kp: request.sourceTitle || undefined,
          });
        } else if (request.view === "entry" || request.view === "manual") {
          mStem = request.sourceText.trim();
          if (request.sourceBlockId) {
            mSourceBlockId = request.sourceBlockId;
            const safeTitle = (request.sourceTitle || "来源笔记段落").replace(/[\r\n]+/g, " ").replace(/'/g, "’");
            mSource = `(( ${request.sourceBlockId} '${safeTitle}' ))`;
          }
          if (request.sourceTitle && !mKp.trim()) {
            mKp = request.sourceTitle;
          }
          showMessage(t("slash.convertToQuestionDone"), 2800, "info");
        }
      }
      const onOpenView = (env: import("@/core/bus").BusEvent<{ view: string; requestId?: string }>) => {
        if (!tabRoot?.isConnected) return;
        deepLinkCommitted = true;
        const next = env.payload.view;
        if (!["wrongbook", "entry", "banks", "browse", "manual", "import", "siyuan", "ai", "materials", "recite", "marketplace"].includes(next)) return;
        let request: import("@/core/pluginTab").PracticeViewRequest | undefined;
        const requestId = env.payload.requestId;
        if (requestId) {
          if (!isCurrentPracticeViewRequest(plugin, requestId) || requestId === appliedPracticeViewRequestId) return;
          appliedPracticeViewRequestId = requestId;
          request = consumePendingPracticeView(plugin);
        }
        applyMaterialRequest(request);
        loading = false;
        dataRev++;
        switchView(next as View);
        const requestedBankId = request?.bankId;
        if (requestedBankId && banks.some((b) => b.id === requestedBankId) && requestedBankId !== activeBankId) {
          activeBankId = requestedBankId;
          rememberBank(activeBankId);
          questions = [];
          questionsLoaded = false;
          sectionSel = null;
        }
        if (typeof request?.search === "string") {
          clearBrowseFilters();
          setSearch(request.search);
        }
        if (["wrongbook", "entry", "browse"].includes(next)) void loadQuestions();
      };
      // 应用层派生缓存失效：会话结算 / 错题处置后刷新驾驶舱 widgets 与错题本列表（见 dataRev 注）
      const onDataChanged = () => { dataRev++; };
      const onAppReady = () => {
        appOverride = plugin?.examApp ?? null;
        if (appOverride) {
          initAppData();
        }
      };
      function applyQuizDraft(opts: { text?: string; sourceBlockId?: string; sourceTitle?: string; type?: string }) {
        if (!opts?.text) return;
        deepLinkCommitted = true;
        manualInputApplied = true;
        switchView("manual");
        mStem = opts.text.trim();
        if (opts.sourceBlockId) {
          const safeTitle = (opts.sourceTitle || "来源原文").replace(/[\r\n]+/g, " ").replace(/'/g, "’");
          mSource = `(( ${opts.sourceBlockId} '${safeTitle}' ))`;
        }
        if (opts.type === "cloze") {
          mType = "fill";
        } else if (opts.type === "single") {
          mType = "single";
        } else {
          mType = "short";
        }
        showMessage(t("e2.practice.selectionToStudioLoaded", "[小驴考试] 已由长文划词自动载入出题制卡工坊 ✓"), 3200, "info");
      }

      const offs = [
        onExamEvent("app-ready", onAppReady),
        onExamEvent("open-creator", (env) => {
          if (!tabRoot?.isConnected) return;
          applyQuizDraft(env.payload as any);
        }),
        onExamEvent("quiz-draft-queued", () => {
          if (!tabRoot?.isConnected) return;
          const pool = Array.isArray((plugin as any)?.pendingExternalQuizPool)
            ? (plugin as any).pendingExternalQuizPool
            : [];
          if (view === "manual" && !mStem.trim() && pool.length > 0) {
            const nextDraft = pool.shift();
            if (nextDraft) {
              void app?.saveAux?.("external/quiz-draft-pool", pool).catch(() => undefined);
              applyQuizDraft(nextDraft);
            }
          }
        }),
        onExamEvent("open-question", onOpenQ),
        onExamEvent("open-practice-questions", onOpenPracticeQuestions),
        onExamEvent("open-in-browse", onBrowseQ),
        onExamEvent("edit-question", onEditQ),
        onExamEvent("open-view", onOpenView),
        onExamEvent("resume-session", () => {
          if (!tabRoot?.isConnected) return;
          if (plugin) plugin.pendingResumeSession = false;
          if (reciteQueue.length > 0 && !reciteDone && (!session || session.phase !== "running")) {
            resumeRecite();
            return;
          }
          if (app) {
            void resume().then((resumed) => {
              if (!resumed) {
                showMessage(t("e2.practice.noUnfinishedPractice", "当前没有未完成的练习，可直接在主页开始新练习"), 2600, "info");
              }
            });
          }
        }),
        onExamEvent("session-ended", onDataChanged),
        onExamEvent("wrongbook-changed", onDataChanged),
        onExamEvent("date-crossed", () => { onDataChanged(); rebuildPlan(); }),
        // 设置保存（settingsSetup callback 会 emit bank-changed）：让目标环/超时/反馈时机/计划立即重算，
        // 兑现 README「修改确认后即时生效，无需重启插件」。
        onExamEvent("bank-changed", () => { settingsRev++; onDataChanged(); rebuildPlan(); }),
      ];
      if (tabRoot) {
        offs.push(watchSiYuanTheme(tabRoot));
      }

      // 思源编辑器原位改题热回流：当用户在思源文档中修改了题面/答案再切回插件页签时，自动刷新题库
      let lastHotRefreshAt = 0;
      const onHostFocusOrVisible = () => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        resumePausedPracticeClocks();
        if (!app || !activeBankId || loading || importBusy || mSaving || creating || syncDocsBusy) return;
        if (!["entry", "browse", "wrongbook"].includes(view)) return;
        const now = Date.now();
        if (now - lastHotRefreshAt < 2500) return;
        lastHotRefreshAt = now;
        void loadQuestions();
      };
      if (typeof window !== "undefined") {
        window.addEventListener("focus", onHostFocusOrVisible);
        document.addEventListener("visibilitychange", onHostFocusOrVisible);
        offs.push(() => {
          window.removeEventListener("focus", onHostFocusOrVisible);
          document.removeEventListener("visibilitychange", onHostFocusOrVisible);
        });
      }

      // 移动端虚拟键盘避让：监听 visualViewport 动态抬升底边距，防遮挡按钮
      if (typeof window !== "undefined") {
        const onViewportChange = () => {
          const vv = window.visualViewport;
          const diff = vv ? Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0)) : 0;
          keyboardOpen = diff > 80 || (window.innerWidth <= 759 && window.innerHeight <= 480);
          const inMobileDialog = Boolean(tabRoot?.closest(".lv-exam-mobile-dialog"));
          viewportBottomPad = !inMobileDialog && diff > 80 ? diff : 0;
        };
        onViewportChange();
        window.addEventListener("resize", onViewportChange);
        window.visualViewport?.addEventListener("resize", onViewportChange);
        window.visualViewport?.addEventListener("scroll", onViewportChange, { passive: true });
        offs.push(() => {
          window.removeEventListener("resize", onViewportChange);
          window.visualViewport?.removeEventListener("resize", onViewportChange);
          window.visualViewport?.removeEventListener("scroll", onViewportChange);
        });
      }

      onMountCleanup = () => offs.forEach((off) => off());
      if (pendingQuiz) {
        (plugin as any).pendingExternalQuiz = null;
        applyQuizDraft(pendingQuiz);
      } else if (["wrongbook", "entry", "banks", "browse", "manual", "import", "siyuan", "ai", "materials", "recite", "marketplace"].includes(initialView ?? "")) {
        if (plugin) plugin.pendingInitialView = undefined;
        if (pendingView) appliedPracticeViewRequestId = pendingView.id;
        applyMaterialRequest(pendingView);
        if (initialView !== "entry" || !app) {
          loading = false;
        }
        switchView(initialView as View);
        if (initialView === "manual" && !mStem.trim()) {
          const pool = Array.isArray((plugin as any)?.pendingExternalQuizPool)
            ? (plugin as any).pendingExternalQuizPool
            : [];
          if (pool.length > 0) {
            const nextDraft = pool.shift();
            if (nextDraft) {
              void app?.saveAux?.("external/quiz-draft-pool", pool).catch(() => undefined);
              applyQuizDraft(nextDraft);
            }
          }
        }
        if (typeof pendingView?.search === "string") {
          clearBrowseFilters();
          setSearch(pendingView.search);
        }
        return;
      }
      // 错题本信号优先：按 qid 直达单题
      if (pid) {
        if (plugin) plugin.pendingQuestionId = undefined;
        loading = false;
        void startSingleById(pid);
        return;
      }

      // 查询圈题待处理集（块菜单发起，优先于恢复）
      if (pending?.length) {
        if (plugin) {
          plugin.pendingPractice = undefined;
          plugin.pendingPracticeBankId = undefined;
        }
        void startExternalPractice(pending.map((q) => q.id), pendingPracticeBankId);
        return;
      }
      // 块菜单「在练习台打开 / 编辑」→ 浏览视图聚焦（优先于会话恢复）
      if (pBrowse || pEdit) {
        if (plugin) {
          plugin.pendingBrowseQid = undefined;
          plugin.pendingEditQid = undefined;
          plugin.pendingBrowseBank = undefined;
          plugin.pendingEditBank = undefined;
        }
        void focusInBrowse((pBrowse ?? pEdit)!, pEdit != null, pendingBrowseOrEditBank);
        return;
      }
    });

    async function loadQuestions(): Promise<Question[]> {
      if (!activeBankId) { questionsLoaded = true; return []; }
      const requestId = ++questionLoadSeq;
      const bankId = activeBankId;
      questionsError = "";
      try {
        const loaded = await app.listQuestions(bankId);
        // 快速连续切库时，只允许最后一次读取更新页面，防止旧库结果覆盖新库。
        if (requestId !== questionLoadSeq || bankId !== activeBankId) return [];
        questions = loaded;
        const practiceCount = loaded.filter((q) => q.type !== "material").length;
        bankQuestionCounts = { ...bankQuestionCounts, [bankId]: practiceCount };
        rebuildQrefView();
        return questions;
      } catch (e) {
        if (requestId !== questionLoadSeq || bankId !== activeBankId) return [];
        // 不保留上一题库的快照，否则读取失败时模式按钮仍会显示为可用并启动旧题。
        questions = [];
        questionsError = String(e instanceof Error ? e.message : e);
        return [];
      } finally {
        if (requestId === questionLoadSeq && bankId === activeBankId) questionsLoaded = true;
      }
    }

    async function retryEntryLoad() {
      loading = true;
      await loadQuestions();
      rebuildPlan();
      loading = false;
    }

    async function refreshBankCounts(force = false) {
      if (!app || !banks.length) {
        bankMetrics = {};
        return;
      }
      metricsRefreshing = true;
      try {
        const snapshot = await fetchBanksMetricsBatch(app, banks, {
          activeBankId,
          activeQuestions: questions,
          activeQuestionsLoaded: questionsLoaded,
          existingMetrics: bankMetrics,
          force,
          onProgress: (nextMetrics) => {
            bankMetrics = nextMetrics;
            const counts: Record<string, number> = { ...bankQuestionCounts };
            for (const [id, m] of Object.entries(nextMetrics)) {
              if (m.status === "ready" && m.total !== null) counts[id] = m.total;
            }
            bankQuestionCounts = counts;
          },
        });
        bankMetrics = snapshot;
        const counts: Record<string, number> = { ...bankQuestionCounts };
        for (const [id, m] of Object.entries(snapshot)) {
          if (m.status === "ready" && m.total !== null) counts[id] = m.total;
        }
        bankQuestionCounts = counts;
      } finally {
        metricsRefreshing = false;
      }
    }

    async function switchToNonEmptyBank() {
      if (!app) return;
      await refreshBankCounts();
      const target = banks.find((b) => b.id !== activeBankId && (bankQuestionCounts[b.id] ?? 0) > 0);
      if (target) {
        activeBankId = target.id;
        await onBankSwitch();
        showMessage(t("e2.practice.bankSwitchedPrefix", "已切换至题库「") + target.name + t("e2.practice.bankSwitchedMid", "」（共 ") + bankQuestionCounts[target.id] + t("e2.practice.bankSwitchedSuffix", " 题）✓"), 2800, "info");
        return;
      }
      switchView("banks");
    }

    async function refreshQuestionsAfterWrite(minCount: number) {
      const bankId = activeBankId;
      for (let attempt = 0; attempt < 6; attempt++) {
        if (bankId !== activeBankId) break;
        await loadQuestions();
        if (bankId !== activeBankId) break;
        if (questionsError || questions.length >= minCount) break;
        if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 700));
      }
      rebuildPlan();
    }

    // ---------- 题目↔资料关联（120-05 lite）：题目回 PDF 页/视频时间点；快照式视图保响应 ----------
    let qrefView = $state<Record<string, { title: string; label: string; stale: boolean } | null>>({});
    let qrefFormFor = $state("");
    let qrefMatId = $state("");
    let qrefPage = $state("");
    let qrefTime = $state("");
    let qrefError = $state("");
    let qrefBusyFor = $state("");
    let qrefActionError = $state<Record<string, string>>({});

    function qrefSnapshot(qid: string) {
      return computeQuestionMaterialSnapshot(app, qid);
    }
    function rebuildQrefView() {
      if (!app) return;
      qrefView = buildAllQuestionsMaterialSnapshot(app, questions);
    }
    function refreshQref(qid: string) {
      qrefView = { ...qrefView, [qid]: qrefSnapshot(qid) };
    }
    function startQrefForm(qid: string) {
      qrefFormFor = qid; qrefError = "";
      const f = initQrefFormState(app, qid);
      qrefMatId = f.materialId;
      qrefPage = f.page;
      qrefTime = f.time;
    }
    async function saveQref(qid: string) {
      if (!qrefMatId || qrefBusyFor) return;
      qrefError = "";
      qrefBusyFor = qid;
      try {
        await saveQuestionMaterialReference(app, qid, qrefMatId, qrefPage, qrefTime, showMessage, t);
        qrefFormFor = ""; refreshQref(qid);
      } catch (e) {
        qrefError = String(e instanceof Error ? e.message : e);
      } finally { qrefBusyFor = ""; }
    }
    async function removeQref(qid: string) {
      if (qrefBusyFor) return;
      qrefBusyFor = qid;
      qrefActionError = { ...qrefActionError, [qid]: "" };
      try {
        const previousMatId = await removeQuestionMaterialReference(app, qid, showMessage, t);
        if (previousMatId) {
          refreshQref(qid);
        }
      } catch (e) {
        qrefActionError = { ...qrefActionError, [qid]: String(e instanceof Error ? e.message : e) };
      } finally { qrefBusyFor = ""; }
    }
    function openQref(qid: string) {
      const { url, material } = resolveQuestionMaterialOpenUrl(app, qid, window.location.origin);
      if (!url) { showMessage(t("materials.cannotOpen"), 2400, "error"); return; }
      if (material) { void gatedOpen(url, material); return; } // 73-02：link 类经隐私闸
      window.open(url, "_blank", "noopener");
    }

    // ---------- 作答回执下钻（U14 lite：当时作答/判定/信心/受助/先回忆/用时；错题回执可接 AI 错因假设） ----------
    let receiptOpenFor = $state("");
    let receiptCache = $state<import("../../core/types").AttemptEvent[]>([]);
    let receiptBusy = $state("");
    let receiptMisdiagnosis = $state<Record<string, string>>({});
    let receiptStored = $state<{ text: string; at: number; adoptedAt?: number } | null>(null);
    let receiptAbortCtrl: AbortController | null = null;

    function cancelReceiptMisdiagnosis() {
      receiptAbortCtrl?.abort();
      receiptAbortCtrl = null;
      receiptBusy = "";
      showMessage(t("e2.practice.reasonAnalysisCancelled", "已取消错因分析"), 2200, "info");
    }

    function toggleReceipts(qid: string) {
      receiptOpenFor = receiptOpenFor === qid ? "" : qid;
      if (receiptOpenFor) {
        const res = queryQuestionReceipts(app, qid);
        receiptCache = res.receipts;
        receiptStored = res.storedMisdiagnosis;
      }
    }

    /** 按选定回执（而非当前会话）做错因假设：证据取自该次作答事件本身（U14 口径） */
    async function runReceiptMisdiagnosis(q: Question, e: import("../../core/types").AttemptEvent) {
      const key = `${e.qid}#${e.seq}`;
      if (receiptBusy || !app.kernelOnline) return;
      if (!(await requireAiConsent())) return;
      const ctrl = new AbortController();
      receiptAbortCtrl = ctrl;
      receiptBusy = key;
      try {
        const res = await executeMisdiagnosisWorkflow({
          app,
          q,
          myAnswer: e.myAnswer ?? null,
          timeMs: e.timeMs,
          sessionId: e.sessionId,
          meta: { confidence: e.confidence, helped: !!e.help },
          userThought: reflections[e.qid]?.text,
          aiConfig: aiSettings(),
          t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;

        if (res.text) {
          receiptMisdiagnosis = { ...receiptMisdiagnosis, [key]: res.text };
        } else if (res.error) {
          showMessage(res.error, 3600, "error");
        }
      } catch (err) {
        if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
        showMessage(String(err instanceof Error ? err.message : err), 3600, "error");
      } finally {
        if (receiptAbortCtrl === ctrl) receiptAbortCtrl = null;
        receiptBusy = "";
      }
    }

    // ---------- AI 闪卡候选（116-03 T10：最小卡/拆卡理由；先展示卡数/负荷/来源，确认后才建卡） ----------
    let flashBusy = $state("");
    let flashCommitBusy = $state("");
    let flashCandidates = $state<Record<string, import("@/ai/flashCandidates").FlashCandidateResult>>({});
    let flashError = $state<Record<string, string>>({});
    let flashAbortCtrl: AbortController | null = null;

    function cancelFlashCandidates() {
      flashAbortCtrl?.abort();
      flashAbortCtrl = null;
      flashBusy = "";
      showMessage(t("e2.practice.flashcardCandidatesCancelled", "已取消拆解闪卡候选"), 2200, "info");
    }

    async function makeFlashCandidates(q: Question) {
      if (flashBusy || flashCommitBusy || !app.kernelOnline) {
        if (!app.kernelOnline) showMessage(t("state.offlineHint"), 2400, "info");
        return;
      }
      if (!(await requireAiConsent())) return;
      const ctrl = new AbortController();
      flashAbortCtrl = ctrl;
      flashBusy = q.id;
      flashError = { ...flashError, [q.id]: "" };
      try {
        const res = await generateFlashCandidates({
          q,
          client: app.bridge as any,
          app,
          aiConfig: aiSettings(),
          t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (res.result) {
          flashCandidates = { ...flashCandidates, [q.id]: res.result };
          void app.recordAiUsage(res.channelId, res.tokens, 1).catch(() => undefined);
        } else {
          flashError = { ...flashError, [q.id]: res.error };
        }
      } catch (e) {
        if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        flashError = { ...flashError, [q.id]: String(e instanceof Error ? e.message : e) };
      } finally {
        if (flashAbortCtrl === ctrl) flashAbortCtrl = null;
        flashBusy = "";
      }
    }

    async function confirmFlashCards(q: Question) {
      const result = flashCandidates[q.id];
      if (!result || flashBusy || flashCommitBusy) return;
      const bank = app.listBanks().find((b) => b.id === activeBankId);
      if (!bank) { showMessage(t("guard.needBankFirst"), 2400, "error"); return; }
      const { confirmDialogSync } = await import("../../libs/dialog");
      flashCommitBusy = q.id;
      try {
        const res = await executeCommitFlashCardsWithConfirm(app, bank.id, bank.name, result.cards, confirmDialogSync, t);
        if (res.confirmed) {
          flashCandidates = { ...flashCandidates, [q.id]: { ...result, cards: [] } };
          if (res.toast) showMessage(res.toast, 3200, "info");
        }
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 4200, "error");
      } finally { flashCommitBusy = ""; }
    }

    async function createBank(nameOverride?: string, categoryOverride: import("@/core/bankCategory").BankCategory = "general") {
      const targetName = (nameOverride ?? newBankName).trim();
      if (!targetName || creating) return false;
      creating = true; errorMsg = ""; bankCreateError = ""; sampleNotice = "";
      try {
        const { bank, banks: nextBanks } = await executeCreateBank(app, targetName, categoryOverride);
        banks = nextBanks;
        activeBankId = bank.id;
        rememberBank(bank.id);
        if (nameOverride === undefined) newBankName = "";
        await refreshQuestionsAfterWrite(0);
        void refreshBankCounts(true);
        emitExamEvent("bank-changed", { bank: bank.id });
        showMessage(t("e2.practice.bankCreatedPrefix", "已新建题库「") + bank.name + "」✓", 2400, "info");
        return true;
      } catch (e) {
        const msg = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        bankCreateError = msg;
        showMessage(msg, 3500, "error");
        return false;
      } finally { creating = false; }
    }

    async function createSampleBank(kind: SampleBankKind | Event = "general") {
      const actualKind = normalizeSampleBankKind(kind);
      if (creating) return;
      creating = true; creatingSample = true;
      errorMsg = ""; bankCreateError = ""; sampleNotice = "";
      let currentTargetName = "";
      try {
        const res = await executeCreateSampleBank(app, actualKind);
        currentTargetName = res.targetName;
        banks = res.banks;
        activeBankId = res.bank.id;
        rememberBank(res.bank.id);
        questions = []; questionsLoaded = false; sectionSel = null; plan = null;
        view = "entry";
        await refreshQuestionsAfterWrite(res.targetCount);
        emitExamEvent("bank-changed", { bank: res.bank.id });
        sampleNotice = formatSampleNoticeText(questions.length, res.targetCount, Boolean(questionsError), t);
      } catch (e) {
        bankCreateError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        const { retainedBank, banks: nextBanks } = resolveRetainedSampleBank(app, currentTargetName);
        banks = nextBanks;
        if (retainedBank) {
          activeBankId = retainedBank.id;
          rememberBank(retainedBank.id);
          questions = []; questionsLoaded = false; sectionSel = null; plan = null;
          view = "entry";
          await loadQuestions();
          rebuildPlan();
        }
      } finally { creating = false; creatingSample = false; }
    }

    /** 记忆当前题库（多库切换/建库/移出后统一走这里） */
    function rememberBank(id: string) {
      if (id) writeLocal(BANK_PREF_KEY, id);
      else removeLocal(BANK_PREF_KEY);
    }

    /** 多库切换（真机走查补齐）：切库后题目/计划随 activeBankId 重载 */
    async function onBankSwitch() {
      if (siyuanImportPreviewBankId && siyuanImportPreviewBankId !== activeBankId && !importBusy) {
        siyuanImportReport = null; siyuanTrialConfirmed = []; siyuanTrialNote = "";
        siyuanImportPreviewBankId = "";
        siyuanImportError = t("import.bankChanged");
      }
      if (session && session.state.bankId && session.state.bankId !== activeBankId) {
        session = null;
        sessionRev++;
      }
      rememberBank(activeBankId);
      questions = [];
      questionsLoaded = false;
      sectionSel = null;
      questionsError = "";
      plan = null;
      await loadQuestions();
      dataRev++;
      rebuildPlan();
      emitExamEvent("bank-changed", { bank: activeBankId });
    }

    /** 移出题库管理（app.removeBank）：仅移出注册表，笔记本本体保留可手动删 */
    async function removeActiveBank(bankIdToRemove?: string) {
      const targetId = bankIdToRemove || activeBankId;
      if (!targetId || !app || importBusy || mSaving) return;
      const targetBank = banks.find((b) => b.id === targetId);
      const res = await executeRemoveBankWithConfirm({
        app,
        activeBankId: targetId,
        bankName: targetBank?.name ?? bankName,
        confirmDialogSync,
        showMessage,
        t,
      });
      if (res.removed && res.nextBanks) {
        banks = res.nextBanks;
        if (targetId in bankMetrics) {
          const restMetrics = { ...bankMetrics };
          delete restMetrics[targetId];
          bankMetrics = restMetrics;
        }
        if (activeBankId === targetId) {
          activeBankId = res.nextActiveBankId ?? "";
          rememberBank(activeBankId);
          if (activeBankId) {
            await onBankSwitch();
          } else {
            questions = [];
            questionsLoaded = true;
            plan = null;
            emitExamEvent("bank-changed", { bank: "" });
          }
        }
      }
    }

    /** 44-03 lite：材料组排序策略（设置项）——false=分块连排（默认）/ true=交错打散 */
    const materialInterleave = $derived.by(() => {
      void settingsRev;
      return plugin.settingUtils?.get?.("materialInterleave") === true || plugin.settingUtils?.get?.("materialInterleave") === "true";
    });

    let sessionSeed = $state(""); // 65-05 lite：本次会话种子（结算页展示，可复现标识）
    // 应用层派生缓存（app.derived()/wrongItems()）是普通对象，Svelte 无法追踪其变化；
    // 用总线事件（session-ended / wrongbook-changed）驱动修订号显式失效下方相关 $derived，
    // 否则组件挂载后数据变化不重算（真机走查实测：练完进错题本恒显空，重开页签才恢复）。
    let dataRev = $state(0);
    let railOpen = $state(false);
    let menuBtn = $state<HTMLButtonElement | null>(null);
    function closeRail() { railOpen = false; menuBtn?.focus(); }


    // ---------- 驾驶舱 widgets（规范 v6 §5.3）：目标环 / 连胜 / 待消灭错题 ----------
    const todayDone = $derived.by(() => {
      void dataRev;
      try {
        return app ? (app.derived().days.get(localDate(Date.now()))?.attempts ?? 0) : 0;
      } catch { return 0; }
    });
    const weekTrend = $derived.by(() => {
      void dataRev;
      try { return app ? dailyTrend(app.derived().days, new Date(), 7) : []; } catch { return []; }
    });
    const weekAttemptTotal = $derived(weekTrend.reduce((total, day) => total + day.attempts, 0));
    const weekAttemptMax = $derived(Math.max(1, ...weekTrend.map((day) => day.attempts)));
    const weekDayLabel = formatWeekDayLabel;
    const dailyGoalN = $derived.by(() => { void settingsRev; return Math.max(1, Number(plugin.settingUtils?.get?.("dailyGoal") ?? 10) || 10); });
    const goalPct = $derived(Math.min(100, Math.round((todayDone / dailyGoalN) * 100)));
    const streakDays = $derived.by(() => {
      void dataRev;
      try { return app ? streak(app.derived()) : 0; } catch { return 0; }
    });
    const wrongList = $derived.by(() => {
      void dataRev;
      if (!app) return [];
      // 错题本按当前题库口径：全局流水里的错题若不属于当前库，
      // 重练/冲刺按钮（按当前库取题）会静默落空——列表与操作必须同库
      const ids = new Set(questions.map((q) => q.id));
      return app.wrongItems().filter((w) => ids.has(w.qid));
    });
    const practiceQuestions = $derived(questions.filter((q) => q.type !== "material"));
    const cramCount = $derived(app ? app.cramDrill(practiceQuestions).length : 0);
    const todayQueueFor = (available: Question[], planned?: Question[]) => groupAdjacent(resolveDailyStudyQueue(available, planned));
    // 备考计划状态在驾驶舱 widgets 与入口卡片之间共享。
    let plan = $state<ReturnType<typeof import("@/core/planner").planToday> | null>(null);
    const todayAnsweredIds = $derived.by(() => {
      void dataRev;
      return queryTodayAnsweredIds(app);
    });
    const todayQueue = $derived(
      computeTodayPracticeQueue({
        plan,
        practiceQuestions,
        todayAnsweredIds,
        groupAdjacentFn: groupAdjacent,
      }),
    );
    const favoriteCount = $derived(practiceQuestions.filter((q) => q.fav).length);
    /** 错因计数：口径在 core/wrongReasonMix（reasons map 优先 → 遗留字段 → 未标注桶） */
    const reasonMap = $derived.by(() => {
      void dataRev;
      try { return app?.wrongReasonMap?.() ?? new Map(); } catch { return new Map(); }
    });
    const reasonCounts = $derived(wrongReasonMix(wrongList, reasonMap));
    const reasonOf = (qid: string) => reasonMap.get(qid) ?? wrongList.find((w) => w.qid === qid)?.reason;
    /** 消灭口径：eliminated/(eliminated+在册)；处置覆盖层不影响分母方向 */
    const eliminatedCount = $derived.by(() => {
      void dataRev;
      return countEliminatedWrongs(app, questions);
    });
    const clearPct = $derived(calculateClearPercentage(eliminatedCount, wrongList.length));
    /** 错题队列：错次降序 → 最近错误降序（紧迫度序）；benchmark-fusion 增补 CBM 双维分栏；增补三阶错题消除与出库看板 */
    type WbTab = "active" | "archived" | "eliminated" | "highrisk" | "fragile" | "ebbinghaus" | "ladder";
    type WbReasonFilter = "all" | "careless" | "unknown" | "trap";
    type WbSortMode = "default" | "wrongCount" | "kp";
    let wbTab = $state<WbTab>("active");
    let wbReasonFilter = $state<WbReasonFilter>("all");
    let wbFilterStubborn = $state(false);
    let wbLadderFilter = $state("all");
    let wbKpFilter = $state("");
    let wbTagFilter = $state("");
    let wbSortMode = $state<WbSortMode>((readLocal("lv-exam/wrong-sort") as any) || "default");
    const archivedWrongList = $derived.by(() => {
      void dataRev;
      return queryArchivedWrongList(app, questions);
    });
    const eliminatedWrongList = $derived.by(() => {
      void dataRev;
      return queryEliminatedWrongList(app, questions);
    });
    /** benchmark-fusion（Moodle CBM）：确定度双维信号——高危盲区（自评确定却答错）与脆弱伪掌握（自评模糊/猜测却蒙对）。
     *  与错题本同库口径：只保留当前题库内的题；流水最新态去重见 core/cbm.ts。 */
    const cbmScanResult = $derived.by(() => {
      void dataRev;
      if (!app) return { highrisk: [], fragile: [] };
      try { return cbmScan(app.attempts.all()); } catch { return { highrisk: [], fragile: [] }; }
    });
    const cbmHighrisk = $derived.by(() => {
      void dataRev;
      const ids = new Set(questions.map((q) => q.id));
      return cbmScanResult.highrisk.filter((s) => ids.has(s.qid));
    });
    const cbmFragile = $derived.by(() => {
      void dataRev;
      const ids = new Set(questions.map((q) => q.id));
      return cbmScanResult.fragile.filter((s) => ids.has(s.qid));
    });
    const cbmHighriskQids = $derived(new Set(cbmHighrisk.map((s) => s.qid)));
    const wrongQueue = $derived(
      [...wrongList].sort((a, b) => b.wrongCount - a.wrongCount || b.lastWrongAt - a.lastWrongAt),
    );
    const wbKpOptions = $derived(extractWrongQueueKpOptions(wrongQueue, questionMap));
    const wbTagOptions = $derived(extractWrongQueueTagOptions(wrongQueue, questionMap));
    let wbDocFilter = $state("");
    const wbDocOptions = $derived(extractWrongQueueDocOptions(wrongQueue, questionMap));
    const filteredWrongQueue = $derived(filterAndSortWrongQueue(wrongQueue, questionMap, reasonOf, {
      reasonFilter: wbReasonFilter,
      filterStubborn: wbFilterStubborn,
      kpFilter: wbKpFilter,
      tagFilter: wbTagFilter,
      docFilter: wbDocFilter,
      ladderFilter: wbLadderFilter,
      sortMode: wbSortMode,
      highriskQids: cbmHighriskQids,
    }));
    const tracebackBlock = (blockId: string, rootId?: string) => {
      void tracebackToSourceBlock({ plugin, blockId, rootId, isMobile: plugin.isMobile });
    };
    /** 错题本队列渲染上限（doc#21 v4：题库 30 / 错题 20 分页） */
    let wbQueueLimit = $state(20);
    const shownWrongQueue = $derived(filteredWrongQueue.slice(0, wbQueueLimit));
    const wbQueueHasMore = $derived(filteredWrongQueue.length > wbQueueLimit);

    const archiveWrong = async (qid: string) => { await archiveWrongItem(app, qid, showMessage, t); dataRev++; };
    const unarchiveWrong = async (qid: string) => { await unarchiveWrongItem(app, qid, showMessage, t); dataRev++; };
    const snoozeWrong = async (qid: string, days = 7) => { await snoozeWrongItem(app, qid, days, showMessage, t); dataRev++; };
    const restoreWrongToActive = async (qid: string) => { await restoreWrongItemToActive(app, qid, showMessage, t); dataRev++; };

    function switchView(next: View) {
      if (next === "session") {
        // leave blindFlashMode as configured by startCustomDrill
      } else {
        blindFlashMode = false;
        blindFlashRevealed = false;
      }
      if (view === "session" && next !== "session") {
        clearAutoNext();
        disarmExamHistory();
        if (app && session && session.phase === "running") {
          void app.saveSession().catch(() => undefined);
        }
        if (sessionDone || (session && session.phase !== "running")) {
          session = null;
          sessionDone = null;
        }
      } else if (view === "recite" && next !== "recite") {
        disarmExamHistory();
        if (reciteDone) {
          reciteQueue = [];
          reciteDone = false;
        }
      }
      errorMsg = "";
      view = next;
      // 考试-4：切换主视图后回到主滚动顶部，避免沿用上一视图的 scrollTop 使错题本统计条/页头半截被顶栏裁住。
      void tick().then(() => scrollMainToTop());
      if (next === "banks") {
        void refreshBankCounts();
      }
    }
    // 左侧主导航已收束为 6 大核心入口（今日 / 题库 / 错题本 / 出题工作台 / 模考 / 复盘），
    // 不再重复平铺「浏览」及 5 个出题子入口。
    const railItems: Array<{ icon: string; name: string; on: boolean; badge?: string; onclick: () => void }> = [];

    let paletteOpen = $state(false);
    const paletteCommands = $derived(buildPracticePaletteCommands({
      t,
      switchView,
      loadQuestions,
      loadMaterials: () => {},
      startDrill,
      startRecite,
      syncBankDocs,
      copyTodayReportMarkdown,
      openMock: () => { plugin.openMock?.(); },
      openReport: () => { plugin.openReport?.(); },
      openSettings: () => {
        plugin.openSetting?.();
      },
      resetSettings: async () => {
        const ok = await confirmDialogSync({
          title: "恢复默认设置",
          content: "确定要恢复小驴考试的全部默认参数配置吗？（AI 密钥将被妥善保留，不会清空）",
        });
        if (ok) {
          for (const [key, def] of (plugin as any).settingDefaults ?? []) {
            if (key === "aiKey") continue;
            plugin.settingUtils?.set?.(key, def);
          }
          try {
            await plugin.settingUtils?.save?.();
            showMessage(t("setting.resetDone", "已恢复默认设置（AI Key 兜底副本保留，未清除）"), 4000, "info");
          } catch (e) {
            showMessage(String(e instanceof Error ? e.message : e), 5000, "error");
          }
        }
      },
    }));

    async function onTaskNav(target: "today" | "wrong" | "bank" | "marketplace" | "create" | "mock" | "report") {
      if (target === "wrong") {
        dataRev++;
        switchView("wrongbook");
        void loadQuestions();
        return;
      }
      if (target === "marketplace") {
        marketplaceReturnView = "banks";
        switchView("marketplace");
        return;
      }
      if (target === "mock") {
        if (questions.length < 3) {
          const { confirmDialogSync } = await import("../../libs/dialog");
          const proceed = await confirmDialogSync({
            title: "全真模拟考场使用说明",
            content: `<p style="margin:0 0 8px;font-size:13.5px;line-height:1.6">全真模考提供标准限时交卷、模考答题卡与防漏答强校验。</p><p class="lv-hint" style="text-align:left;line-height:1.55">当前题库仅有 <b>${questions.length}</b> 题，至少需要 3-5 道试题才能组建完整模拟卷。<br/>点击「确定」仍打开考场；点击「取消」前往出题录题。</p>`,
          });
          if (!proceed) {
            switchView("manual");
            return;
          }
        }
        showMessage(t("e2.practice.openingMockExam", "正在打开全真模拟考场… ✓"), 2600, "info");
        plugin.openMock?.();
        return;
      }
      if (target === "report") {
        showMessage(t("e2.practice.openingReportCenter", "正在打开学情诊断与复盘报告中心… ✓"), 2600, "info");
        plugin.openReport?.();
        return;
      }
      const res = resolveTaskNavigation(target, () => { plugin.openMock?.(); }, () => { plugin.openReport?.(); });
      if (res.nextView) {
        switchView(res.nextView);
        if (res.nextView === "entry" || res.nextView === "browse") void loadQuestions();
      }
    }

    /** 47-02 lite：首用引导（有题库 + 零作答记录 + 未跳过时显示；产生首个作答后自动消失） */
    let onboardingDismissed = $state(readLocal("lv-exam-onboarded") === "1");
    const onboarding = $derived(
      hasBank && questionsLoaded && questions.some((q) => q.type !== "material") && !onboardingDismissed && view === "entry" && !!app && app.attempts.all().length === 0,
    );

    /** 会话启动失败可见化（47-06 lite）：单活动冲突/离线等不再静默吞掉。
     *  40-05 活动会话协商：冲突时提供「放弃当前并新开」（旧会话有 checkpoint，可恢复） */
    async function negotiateStart(qs: Question[], mode: string, bankId = activeBankId): Promise<boolean> {
      sessionSeed = sessionSeed || randomSeedId(); // 65-05：调用方可预置（快速刷题抽题与卷序同种子）
      const { confirmDialogSync } = await import("../../libs/dialog");
      const res = await executeNegotiateSessionStart({
        app,
        questions: qs,
        mode,
        bankId,
        interleave: materialInterleave,
        seed: sessionSeed,
        confirmDialogSync,
        t,
      });
      if (res.session) {
        session = res.session;
        syncSessionScratchpad(res.session);
        trails.clear();
        answerClock = startClock();
        return true;
      }
      if (res.error) {
        errorMsg = offline ? t("state.offlineHint") : res.error;
        showMessage(errorMsg, 4200, "error");
      }
      return false;
    }

    async function safeStart(qs: Question[], mode: string, follow: () => void): Promise<boolean> {
      if (!(await negotiateStart(qs, mode))) return false;
      blindFlashMode = false;
      blindFlashRevealed = false;
      follow();
      restoreQuestionControls();
      return true;
    }

    /** 其他板块移交的题目集：题目 ID 与题库 ID 必须成对校验，防止会话写入错误题库。 */
    let externalStartBusy = $state(false);
    async function startExternalPractice(qids: string[], targetBankId?: string) {
      if (externalStartBusy) return;
      const bankId = String(targetBankId ?? "");
      if (!bankId || !banks.some((b) => b.id === bankId)) {
        errorMsg = t("query.bankMissing");
        loading = false;
        showMessage(errorMsg, 4200, "error");
        return;
      }
      externalStartBusy = true;
      try {
        // 先在局部读取目标库；只有用户确认并成功启动后才切换 UI 当前库。
        // 这样冲突对话框取消时不会让现有会话与顶部题库选择器错位。
        const all = (bankId === activeBankId ? await loadQuestions() : await app.listQuestions(bankId)) as typeof questions;
        if (bankId === activeBankId && questionsError) throw new Error(questionsError);
        const { picked, missingNotice, emptyNotice } = resolveExternalTargetQuestions(all, qids, t);
        if (missingNotice) showMessage(missingNotice, 3600, "info");
        if (!picked.length) {
          if (emptyNotice) showMessage(emptyNotice, 3200, "info");
          loading = false;
          return;
        }
        // 其他板块可能先创建了会话再发事件（例如模考复盘/报告行动重练）。
        // 复用同一活动会话，让已挂载的练习台接管它，而不是再次弹出冲突对话框。
        const existing = app.currentSession();
        const pickedIds = new Set(picked.map((q) => q.id));
        const existingIds = existing?.phase === "running" ? new Set(existing.state.qids) : null;
        if (existing && existing.phase === "running" && existing.state.bankId === bankId && existingIds && existingIds.size === pickedIds.size && [...pickedIds].every((id) => existingIds.has(id))) {
          session = existing;
          syncSessionScratchpad(existing);
          answerClock = startClock();
        } else if (!(await negotiateStart(groupAdjacent(picked), "query", bankId))) return;
        activeBankId = bankId;
        rememberBank(bankId);
        questions = all;
        questionsLoaded = true;
        questionsError = "";
        sectionSel = null;
        sectionTree = [];
        rebuildQrefView();
        rebuildPlan();
        enterSessionView();
        restoreQuestionControls();
      } catch (e) {
        errorMsg = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        showMessage(errorMsg, 4200, "error");
      } finally {
        externalStartBusy = false;
        loading = false;
      }
    }

    async function startDrill(mode: string) {
      errorMsg = "";
      sessionSeed = randomSeedId();
      const qs = await loadQuestions();
      if (questionsError) {
        errorMsg = questionsError;
        showMessage(t("entry.loadError"), 2800, "error");
        return;
      }
      let dueFirst: Question[] = [];
      if (mode === "daily") {
        try {
          dueFirst = await app.dueQuestions(bankName, qs.filter((q) => q.type !== "material"));
        } catch {
          dueFirst = [];
        }
      }
      const res = pickDrillQuestions({
        app,
        questions: qs,
        mode,
        sessionSeed,
        dailyGoal: Number(plugin.settingUtils?.get?.("dailyGoal") ?? 10),
        quickAvoidDays: Number(plugin.settingUtils?.get?.("quickAvoidDays") ?? 3),
        desiredRetention: Number(plugin.settingUtils?.get?.("desiredRetention") ?? 0.9) || 0.9,
        dueFirst,
        // 考前急救真引擎需要目标考期才能计算 urgency/防疲劳上限；与 rebuildPlan（L3046）同口径。
        examDate: String(plugin.settingUtils?.get?.("examDate") ?? "").trim(),
      });
      if (res.info) { showMessage(t(res.info, res.info), 2800, "info"); return; }
      if (res.error) { errorMsg = t(res.error, res.error); return; }
      if (!res.picked.length) return;

      await safeStart(groupAdjacent(res.picked), mode, () => {
        enterSessionView();
        restoreQuestionControls();
      });
    }

    /** 错题本行级重练：单题会话（与 open-question 总线同路径，mode=wrong） */
    async function startWrongFor(qid: string) {
      errorMsg = "";
      const all = questions.length ? questions : await loadQuestions();
      const q = pickSingleWrongQuestion(all, qid);
      if (!q) { showMessage(t("query.empty"), 3200, "info"); return; }
      await safeStart(groupAdjacent([q]), "wrong", () => {
        enterSessionView();
      });
    }

    /** 举一反三（中公杀招，PRD §4）：按考点推荐同考点变式题练习 */
    async function startSameKpFor(qid: string) {
      errorMsg = "";
      const all = questions.length ? questions : await loadQuestions();
      const related = pickSameKpQuestions(all, qid);
      if (!related.length) { showMessage(t("state.noSameKp"), 2800, "info"); return; }
      await safeStart(groupAdjacent(related), "same-kp", () => {
        enterSessionView();
      });
    }

    async function startFilteredFocusDrill() {
      if (!shownQuestions.length) return;
      const qs = shownQuestions.filter((q) => q.type !== "material");
      if (!qs.length) {
        showMessage(t("e2.practice.noFilteredPractice", "当前筛选题目中无可用练习题"), 2500, "info");
        return;
      }
      await safeStart(groupAdjacent(qs), "quick", () => {
        enterSessionView();
        restoreQuestionControls();
        showMessage(t("e2.practice.filteredSpecialTrainingPrefix", "已开启当前筛选专项目标特训（共 ") + qs.length + t("e2.practice.questionCountSuffix", " 题）"), 3000, "info");
      });
    }

    async function startFilteredWrongDrill() {
      if (!filteredWrongQueue.length) { showMessage(t("wrongbook.noFiltered"), 2600, "info"); return; }
      const all = await loadQuestions();
      const qs = resolveFilteredWrongDrillQuestions(all, filteredWrongQueue);
      if (!qs.length) return;
      await safeStart(qs, "wrong", () => enterSessionView());
    }

    async function startCbmDrill(kind: "highrisk" | "fragile") {
      const targetList = kind === "highrisk" ? cbmHighrisk : cbmFragile;
      if (!targetList.length) return;
      const all = questions.length ? questions : await loadQuestions();
      const qs = resolveFilteredWrongDrillQuestions(all, targetList);
      if (!qs.length) return;
      await safeStart(qs, "wrong", () => enterSessionView());
    }

    let blindFlashMode = $state(false);
    let blindFlashRevealed = $state(false);

    async function startCustomDrill(qids: string[], opts?: { blindFlashMode?: boolean }) {
      if (!qids.length) return;
      const all = questions.length ? questions : await loadQuestions();
      const qs = all.filter((q) => qids.includes(q.id));
      if (!qs.length) return;
      const useBlind = Boolean(opts?.blindFlashMode);
      await safeStart(qs, "wrong", () => {
        blindFlashMode = useBlind;
        blindFlashRevealed = false;
        enterSessionView();
      });
    }

    let blindFlashBusy = false;
    function rateBlindFlash(remembered: boolean) {
      if (!session || !blindFlashMode || blindFlashBusy) return;
      const q = session.current;
      if (!q) return;
      blindFlashBusy = true;
      try {
        resumePausedPracticeClocks();
        const timeMs = elapsedClockMs(answerClock);
        const r = session.submit(remembered ? "盲练记住" : "盲练仍错", timeMs, {
          overrideVerdict: remembered ? "correct" : "wrong",
        });
        if (!r) {
          blindFlashRevealed = false;
          lastNextAt = 0;
          nextQuestion();
          return;
        }
        if (q.analysis) addExposure(q.id, "analysis", false);
        const qExposures = session.getExposures(q.id);
        recordSessionAttempt({
          app,
          session,
          q,
          submitResult: r,
          timeMs,
          confidenceSel,
          helpMode: session.helpModeOf(q.id),
          isRecalled: true,
          exposures: qExposures.length ? qExposures : undefined,
          trail: trails.get(q.id),
        });
        void app.saveSession().catch(() => undefined);
        scheduleDebouncedDraftSave();
        dataRev++;
        if (remembered && soundEnabled) playSuccessChime();
        blindFlashRevealed = false;
        // 直接清零节流时间戳推进下一题，杜绝连击 80ms 内停留在原地重复计分
        lastNextAt = 0;
        nextQuestion();
      } finally {
        blindFlashBusy = false;
      }
    }

    let wrongBusyId = $state("");
    /** 错题手动处置（已掌握）：确认后写入；失败时保留队列项并允许重试 */
    async function masterWrong(qid: string) {
      if (wrongBusyId || !app) return;
      wrongBusyId = qid;
      try {
        const question = questionMap.get(qid);
        const { confirmDialogSync } = await import("../../libs/dialog");
        const confirmed = await executeMasterSingleWrongWithConfirm({
          app,
          qid,
          stem: escapeHtml(question?.stem.slice(0, 100) ?? qid),
          confirmFn: confirmDialogSync,
          showMessage,
          t,
          offline,
        });
        if (confirmed) {
          dataRev++;
          if (soundEnabled) playCelebrationChord();
        }
      } finally { wrongBusyId = ""; }
    }

    let bulkMasterBusy = $state(false);
    /** 全部标为已掌握（批量处置）：逐题调用同 API，带确认 */
    async function masterAllWrong() {
      if (bulkMasterBusy || !wrongList.length) return;
      const { confirmDialogSync } = await import("../../libs/dialog");
      bulkMasterBusy = true;
      try {
        const res = await executeMasterAllWrongWithConfirm(app, wrongList, confirmDialogSync, showMessage, t);
        if (res.confirmed) dataRev++;
      } finally { bulkMasterBusy = false; }
    }

    // ---------- 收藏（exam-fav；E 键 + 星标 + 过滤） ----------
    let favBusy = $state(false);
    async function toggleFavQuestion(q: (Question & { blockId?: string; fav?: boolean }) | undefined) {
      if (!q || !app || favBusy) return;
      favBusy = true;
      try {
        const nextFav = await toggleQuestionFavorite(app, q, showMessage, offline, t);
        questions = questions.map((item) => (item.id === q.id ? { ...item, fav: nextFav } : item));
        dataRev++;
      } catch {
        /* 错误已由 toggleQuestionFavorite 经 showMessage 提示，此处吸收避免未捕获 Promise 拒绝 */
      } finally { favBusy = false; }
    }
    const toggleFavCurrent = () => toggleFavQuestion(session?.current as (Question & { blockId?: string; fav?: boolean }) | undefined);

    /** 共用题干：材料组母卡（同组材料的题干作为上下文渲染） */
    const materialContext = $derived.by(() => {
      const q = view === "session" ? session?.current : null;
      if (!q?.group) return "";
      const mat = materialByGroup.get(q.group);
      return mat?.stem ?? "";
    });

    /** 43-03 材料组上下文与兄弟题导航快照 */
    const groupContext = $derived.by(() => {
      if (view !== "session" || !session) return null;
      void sessionRev;
      return buildMaterialGroupContext({
        currentQ: session.current,
        bankQuestions: questions,
        sessionQids: session.state.qids,
        sessionAnswered: session.state.answered,
        currentSessionCursor: session.state.cursor,
      });
    });

    /** 43-03 点击兄弟题药丸一键跳转到卷面对应题目 */
    function jumpToSibling(sib: SiblingItem) {
      if (!session || sib.sessionCursor === undefined) return;
      if (session.jumpTo(sib.sessionCursor)) {
        clearReciteSubmitTimer();
        resetSessionViewState();
        answerClock = startClock();
        hideOptions = false;
        recallDraft = "";
        leakPending = null;
        restoreQuestionControls();
        sessionRev++;
      }
    }

    /** 长材料折叠（TODO 12 组）：>500 字默认折叠，切题重置；展开后完整可读 */
    let materialExpanded = $state(false);

    /** 共用题干：材料组母卡（背诵视图） */    const reciteMaterial = $derived.by(() => {
      const q = reciteQueue[reciteCursor];
      if (!q?.group) return "";
      const mat = materialByGroup.get(q.group);
      return mat?.stem ?? "";
    });

    /** 备考计划（v0.5）：读取设置考日 → planToday 聚合（冲刺 cram 优先/常规到期优先） */
    // 可练习题过滤在 loadQuestions 后各入口处执行（材料母块只作上下文）

    /** 今日卡片说明：按 planner 结构化口径本地化渲染（plan.reason 为 zh 审计口径，不直接上界面） */
    function planReasonText(p: NonNullable<typeof plan>): string {
      return formatPlanReason(p, t);
    }
    /** 53-01 lite：今日计划分钟预算（与 plan 同步重算） */
    let planTime = $state<import("@/core/timeBudget").TimeEstimate | null>(null);
    /** 53-02 lite：多考期清单（按剩余天数升序；入口页展示全部未来考期 chips） */
    let examProfileList = $state<import("@/core/planner").ExamProfile[]>([]);
    /** 44-05 lite：昨日计划轨迹（缺席连续计数；入口页 chip） */
    let planTrace = $state<import("@/core/planner").PlanTrace | null>(null);

    function rebuildPlan(dueFirst?: Question[]) {
      if (!app) { plan = null; return; }
      const res = buildDailyPlanSchedule({
        app,
        questions,
        examDate: String(plugin.settingUtils?.get?.("examDate") ?? "").trim(),
        sprintDays: Number(plugin.settingUtils?.get?.("sprintDays") ?? 14),
        dailyGoal: Number(plugin.settingUtils?.get?.("dailyGoal") ?? 10),
        examProfilesRaw: String(plugin.settingUtils?.get?.("examProfiles") ?? ""),
        dueFirst,
      });
      plan = res.plan;
      planTime = res.planTime;
      examProfileList = res.examProfileList;

      if (dueFirst === undefined && app.kernelOnline && bankName && practiceQuestions.length > 0) {
        void app
          .dueQuestions(bankName, practiceQuestions)
          .then((due) => {
            if (due?.length) rebuildPlan(due);
          })
          .catch(() => undefined);
      }

      void updateDailyPlanTrace(app, plan.queue.length)
        .then((trace) => { planTrace = trace; })
        .catch((e: unknown) => { showMessage(String(e instanceof Error ? e.message : e), 3600, "error"); });
    }

    /** 每日任务直接使用计划队列（零决策入口） */
    async function startToday() {
      errorMsg = "";
      const qs = (await loadQuestions()).filter((q) => q.type !== "material");
      if (!qs.length) { errorMsg = t("state.emptyBank"); showMessage(t("state.emptyBank"), 2800, "info"); return; }
      // FSRS 到期优先（docs/11 S8：dueFirst 供给；离线/无卡自然为空）
      let due: Question[];
      try { due = await app.dueQuestions(bankName, qs); } catch { due = []; }
      rebuildPlan(due);
      const queue = todayQueueFor(qs, plan?.queue ?? []);
      await safeStart(queue, plan?.mode === "sprint" ? "cram" : "daily", () => {
        enterSessionView();
      });
    }

    // ---------- 背诵（S4 lite） ----------
    /** 跳回源笔记精确位置（iDoRecall 范式 lite：doc zoomIn 到题目块，支持分屏） */
    function jumpToSource(e?: MouseEvent | KeyboardEvent) {
      const q = reciteQueue[reciteCursor] as Question & { blockId?: string; rootId?: string };
      if (q?.rootId) openInSiYuan(q.rootId, q.blockId, { event: e });
    }
    function persistReciteSnapshot(): Promise<void> {
      return saveReciteSnapshot(app, activeBankId, {
        queue: reciteQueue,
        cursor: reciteCursor,
        revealed: reciteRevealed,
        done: reciteDone,
        hint: reciteHint,
        ratings: reciteRatings,
        sessionId: reciteSessionId,
      }).catch(() => undefined);
    }

    async function startRecite() { void 0;
      const all = (questions.length ? questions : await loadQuestions()).filter((q) => q.type !== "material");
      if (questionsError) {
        errorMsg = questionsError;
        showMessage(t("entry.loadError"), 2800, "error");
        return;
      }
      const groupSize = Number(plugin.settingUtils?.get?.("reciteGroupSize") ?? 15) || 15;
      const s = initReciteSession(app, all, groupSize);
      if (!s) { errorMsg = t("state.emptyBank"); return; }
      reciteQueue = s.queue; reciteCursor = s.cursor; reciteRevealed = s.revealed;
      reciteDone = s.done; reciteHint = s.hint; reciteRatings = s.ratings; reciteSessionId = s.sessionId;
      reciteClock = startClock();
      await persistReciteSnapshot();
      if (view !== "session" && view !== "recite") sessionSourceView = view;
      view = "recite";
      armPracticeExamHistory();
      void tick().then(() => scrollMainToTop());
      if (reciteAutoTts) {
        const payload = getReciteTtsPayload(reciteQueue[0], "stem", ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

    function revealRecite() {
      reciteRevealed = true;
      persistReciteSnapshot();
      if (reciteAutoTts) {
        const payload = getReciteTtsPayload(reciteQueue[reciteCursor], "answer", ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

    async function rateSelf(rating: 1 | 2 | 3 | 4) {
      if (reciteSaving) return;
      const q = reciteQueue[reciteCursor];
      if (!q) return;
      reciteSaving = true;
      reciteError = "";
      try {
        resumePausedPracticeClocks();
        const elapsedMs = elapsedClockMs(reciteClock);
        const res = await executeReciteRating({
          app,
          bankName,
          q: q as Question & { blockId?: string },
          rating,
          sessionId: reciteSessionId,
          guard: reciteGuard,
          timeMs: elapsedMs,
        });
        if (!res) return;
        reciteOutcome = res.outcome;
        const adv = advanceReciteState(reciteCursor, reciteQueue.length, reciteRatings, rating, reciteQueue);
        reciteRatings = adv.ratings;
        reciteHint = adv.hint;
        reciteCursor = adv.nextCursor;
        reciteRevealed = adv.revealed;
        reciteDone = adv.done;
        speechEvalResult = null; speechRecording = false;
        reciteClock = startClock();
        if (adv.done) {
          disarmExamHistory();
          await clearReciteSnapshot(app).catch(() => undefined);
          await app.flush().catch(() => undefined);
          dataRev++;
          rebuildPlan();
          emitExamEvent("session-ended", {
            sessionId: reciteSessionId,
            mode: "recite",
            total: adv.ratings.length,
            correct: adv.ratings.filter((x) => x >= 3).length,
            wrong: adv.ratings.filter((x) => x < 3).length,
          });
          void runCheckinBridge({ id: reciteSessionId, total: adv.ratings.length, correct: adv.ratings.filter((x) => x >= 3).length }).catch((e: unknown) => showMessage(String(e instanceof Error ? e.message : e), 4200, "error"));
        } else {
          await persistReciteSnapshot();
          if (reciteAutoTts && adv.nextQuestion) {
            const payload = getReciteTtsPayload(adv.nextQuestion, "stem", ttsSlowRate);
            if (payload) ttsSpeak(payload.text, payload.options);
          }
        }
      } catch (e) {
        reciteError = String(e instanceof Error ? e.message : e);
        reciteOutcome = null;
      } finally {
        reciteSaving = false;
      }
    }

    async function exitRecite() {
      const keepProgress = !reciteDone && reciteRatings.length > 0;
      if (keepProgress) {
        const { confirmDialogSync } = await import("../../libs/dialog");
        const ok = await confirmDialogSync({
          title: t("recite.exit"),
          content: t("session.exitConfirm"),
        });
        if (!ok) return;
      }
      disarmExamHistory();
      // 文案承诺"保留进度（下次可继续）"：未完成且有自评时保留快照与内存队列，
      // 让首页续做卡可用；已完成（adv.done 时已清快照）或零进度才真正清空。
      if (keepProgress) {
        await persistReciteSnapshot().catch(() => undefined);
      } else {
        await clearReciteSnapshot(app).catch(() => undefined);
      }
      await app?.flush().catch(() => undefined);
      const fallbackTarget = sessionSourceView && sessionSourceView !== "session" && sessionSourceView !== "recite" ? sessionSourceView : "entry";
      view = fallbackTarget;
      sessionSourceView = "entry";
      if (!keepProgress) {
        reciteQueue = []; reciteRevealed = false; reciteDone = false; reciteHint = 0; reciteRatings = [];
        reciteClock = idleClock();
      }
      reciteGuard.clear(); reciteOutcome = null;
    }

    /** 错题册导出：Markdown 文档写入题库"导出"区（支持考点/错因/时间过滤） */
    let expKp = $state("");
    let expReason = $state("");
    let expDays = $state(0);
    const expKpRoots = $derived(extractKpRoots(questions));

    // ---------- 挑战码（友谊赛复制/导入：含答案，双方本地判分） ----------
    const copyChallengeCode = () => serviceCopyChallengeCode(questions, bankName, showMessage, t);

    async function importChallengeCode() {
      const { inputDialogSync, confirmDialogSync } = await import("../../libs/dialog");
      const code = await inputDialogSync({ title: t("challenge.importTitle"), placeholder: t("challenge.importPlaceholder") });
      if (!code?.trim()) return;
      try {
        if (app.currentSession()?.phase === "running") {
          const ok = await confirmDialogSync({
            title: t("session.conflictTitle"),
            content: t("session.conflictBody"),
          });
          if (!ok) return;
          await app.discardSession();
        }
        session = await parseAndStartChallenge(app, code, activeBankId, t);
        syncSessionScratchpad(session);
        enterSessionView();
        restoreQuestionControls();
      } catch (e) {
        errorMsg = String(e instanceof Error ? e.message : e);
        showMessage(t("e2.practice.challengeCodeImportFailedPrefix", "导入挑战码失败：") + errorMsg, 4000, "error");
      }
    }

    const exportWrong = () =>
      exportWrongbookToDoc(app, activeBankId, bankName, { kpRoot: expKp || undefined, reason: expReason || undefined, sinceDays: expDays || undefined }, showMessage, offline, t);

    let syncDocsBusy = $state(false);
    function retryForgotRecite() {
      const s = prepareRetryForgotState(reciteQueue, reciteRatings);
      if (!s) return;
      reciteQueue = s.queue;
      reciteCursor = s.cursor;
      reciteRevealed = s.revealed;
      reciteDone = s.done;
      reciteHint = s.hint;
      reciteRatings = s.ratings;
      reciteSessionId = s.sessionId;
      reciteClock = startClock();
      persistReciteSnapshot();
      if (reciteAutoTts) {
        const payload = getReciteTtsPayload(reciteQueue[0], "stem", ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

    async function reciteForgotToCard() {
      if (!activeBankId || !app) return;
      const forgot = extractForgotReciteQuestions(reciteQueue, reciteRatings);
      await pushForgotReciteToCards(app, activeBankId, bankName, forgot, showMessage, t);
    }

    async function reciteForgotToActions() {
      if (!app) return;
      const forgot = extractForgotReciteQuestions(reciteQueue, reciteRatings);
      await pushForgotReciteToActions(app, forgot, reciteSessionId, t, showMessage);
    }

    function copyTodayReportMarkdown() {
      return copyTodayStudyReport(
        {
          bankName,
          todayDone,
          dailyGoal: dailyGoalN,
          goalPct,
          streakDays,
          wrongCount: wrongList.length,
          eliminatedCount,
          clearPct,
          planAdvice: plan ? planReasonText(plan) : undefined,
        },
        showMessage,
        t,
      );
    }

    async function syncBankDocs() {
      if (!activeBankId || syncDocsBusy) return;
      syncDocsBusy = true;
      try {
        const res = await syncBankQuestionsToDoc(app, activeBankId, bankName, showMessage, t);
        if (res) lastSyncedDocs = res;
      } finally {
        syncDocsBusy = false;
      }
    }

    /** 官方 Excel 模板下载（按需加载 studio-import 分包） */
    async function downloadTemplate() {
      try {
        const mod = await loadChunk<{ downloadImportTemplate: () => Promise<void> }>("studio-import");
        await mod.downloadImportTemplate();
      } catch (err) {
        showMessage(t("e2.practice.templateEngineLoadFailedPrefix", "模板生成引擎加载失败：") + String(err instanceof Error ? err.message : err), 4000, "error");
      }
    }

    // ---------- 题库包分享（.sy.zip 原生格式） ----------
    const exportBank = () => exportBankPackageZip(app, activeBankId, showMessage, offline, t);

    /** 拖拽导入（TODO 18 组）：xlsx/csv → 跳转导入工坊分包；sy.zip → 题库包导入 */
    function onDrop(e: DragEvent) {
      if (!tabRoot?.getClientRects().length || !tabRoot.contains(e.target as Node) || importBusy || creating) return;
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const route = resolveGlobalTabDropAction(file.name, file, hasBank);
      if (route.action === "need_bank" || route.action === "unsupported") {
        errorMsg = t(route.errorKey);
      } else if (route.action === "excel") {
        pushImportSeed({ file: route.file, subTab: "standard" });
        view = "import";
      } else if (route.action === "zip") {
        errorMsg = "";
        if (hasBank && !/\.sy\.zip$/i.test(route.file.name)) {
          pushImportSeed({ file: route.file, subTab: "standard" });
          view = "import";
        } else {
          void importBank(inputLike(route.file) as unknown as Event);
        }
      }
    }

    /** 构造伪 input 对象（复用 onExcelFile/importBank 的取文件逻辑） */
    function inputLike(file: File): { target: HTMLInputElement } {
      return makeFileEventProxy(file) as unknown as { target: HTMLInputElement };
    }

    async function importBank(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const res = await importBankFromSyZipFile(app, file, t);
        banks = app.listBanks();
        showMessage(res.message, 4600, "info");
        void loadQuestions();
      } catch (err) {
        showMessage(String(err instanceof Error ? err.message : err), 4200, "error");
      } finally { input.value = ""; }
    }

    // ---------- AI 讲解（v0.4：错题逐选项解释；多轮追问；可存为笔记子块） ----------
    const explainCoordinator = new ExplainRequestCoordinator();
    let explainAbortCtrl: AbortController | null = null;
    let explainText = $state("");
    let explainError = $state("");
    /** 本次展示的文本是否为第 5 级离线规则草稿（非 AI 生成），UI 需显式标注 */
    let explainDraft = $state(false);
    let explainBusy = $state(false);
    let explainQid = $state("");
    let explainCollapsed = $state(false);
    let explainHistory = $state<Record<string, import("@/ai/client").AiMessage[]>>({});
    let socraticModalOpen = $state(false);
    let socraticMode = $state<"socratic" | "explain" | "hint" | "dual-loop" | "storm">("socratic");

    function abortExplainInFlight() {
      explainAbortCtrl?.abort();
      explainAbortCtrl = null;
    }

    function closeExplain() {
      abortExplainInFlight();
      explainCoordinator.invalidate();
      socraticModalOpen = false;
      explainText = "";
      explainError = "";
      explainDraft = false;
      explainQid = "";
      explainBusy = false;
      explainFollowUp = "";
      explainSavedQid = "";
      explainSaveError = "";
      explainSaveErrorQid = "";
      explainCollapsed = false;
      leakPending = null;
    }

    function cancelExplain() {
      closeExplain();
      showMessage(t("e2.practice.aiGenerationCancelled", "已取消 AI 生成"), 2200, "info");
    }

    async function handleSocraticFollowUp(msg: string) {
      explainFollowUp = msg;
      await sendFollowUp();
    }
    /** 多轮历史持久化（27 P3）：保存到插件存储，重载后可继续追问；仅保留最近 10 题 */
    async function persistExplainHistory() {
      await saveExplainConversationHistory(app, explainHistory);
    }

    /** AI 发送记录（U23/41-01 lite）：本地留存实际 payload（信封+消息），供"我发送了什么"审计 */
    async function logAiTask(entry: { templateId: string; qid: string; status: string; tokens: number; messages: import("@/ai/client").AiMessage[] }) {
      await recordAiAuditTask(app, entry);
    }

    let aiTaskLog = $state<AiTaskLogEntry[]>([]);
    async function loadAiTaskLog() {
      aiTaskLog = await loadAiAuditTaskLogs(app);
    }
    let explainFollowUp = $state("");
    let explainSaveBusy = $state(false);
    let explainSavedQid = $state("");
    let explainSaveError = $state("");
    let explainSaveErrorQid = $state("");

    function aiSettings() {
      return {
        endpoint: String(plugin.settingUtils?.get?.("aiEndpoint") ?? ""),
        apiKey: resolveAiKey(plugin),
        model: String(plugin.settingUtils?.get?.("aiModel") ?? "gpt-4o-mini"),
      };
    }

    async function requireAiConsent(): Promise<boolean> {
      const { confirmDialogSync } = await import("../../libs/dialog");
      const rawEndpoint = String(plugin.settingUtils?.get?.("aiEndpoint") ?? "");
      return ensureAiEndpointConsent(rawEndpoint, confirmDialogSync, readLocal, writeLocal, t, {
        hasPrivateKey: Boolean(resolveAiKey(plugin)),
        onBlocked: (msg) => {
          explainError = msg;
          showMessage(msg, 4600, "error");
        },
      });
    }

    async function explainCurrent(mode: "explain" | "hint" | "socratic" | "dual-loop" | "storm" = "explain") {
      const q = session?.current;
      if (!q) {
        showMessage(t("e2.practice.noActiveQuestion", "当前无进行中的题目"), 2000, "info");
        return;
      }
      if (explainBusy) {
        showMessage(t("e2.practice.aiThinking", "AI 正在思考中，请稍候…"), 2000, "info");
        return;
      }
      if (mode !== "socratic" && mode !== "hint" && !feedback) {
        showMessage(t("e2.practice.submitBeforeAnalysis", "请先作答提交后再查看完整解析依据，或使用提示/苏格拉底启发引导"), 3000, "info");
        return;
      }
      explainSavedQid = ""; explainSaveError = ""; explainSaveErrorQid = ""; leakPending = null;
      explainQid = q.id;
      explainError = "";
      explainDraft = false;
      if (!app.kernelOnline) {
        explainBusy = false;
        explainText = "";
        explainError = t("state.offlineHint");
        showMessage(t("state.offlineHint"), 2500, "info");
        return;
      }
      if (!(await requireAiConsent())) return;
      const token = explainCoordinator.startRequest(q.id);
      abortExplainInFlight();
      const ctrl = new AbortController();
      explainAbortCtrl = ctrl;
      explainBusy = true; explainText = ""; explainError = ""; explainDraft = false; explainQid = q.id;
      socraticMode = mode;
      socraticModalOpen = true;
      const submitted = !!feedback;
      const learnerAns = feedback?.myAnswer ?? session?.getDraft(q.id) ?? null;
      try {
        const res = await executeAiExplain({
          q,
          mode,
          learnerAnswer: learnerAns,
          submitted,
          sessionId: session?.id ?? "",
          client: app.bridge as any,
          aiConfig: aiSettings(),
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;
        void logAiTask({ templateId: res.env.templateId, qid: res.reqCtx.qid, status: res.env.status, tokens: res.env.tokens, messages: res.messages });
        if (res.env.status === "ok" && res.env.data.text) {
          explainError = "";
          explainText = res.env.data.text;
          explainDraft = res.env.offlineDraft === true;
          explainHistory[q.id] = [...res.messages, { role: "assistant", content: res.env.data.text }];
          void persistExplainHistory().catch((e: unknown) => { explainSaveError = String(e instanceof Error ? e.message : e); });
          void app.recordAiUsage(res.ch.id, res.env.tokens, 1).catch(() => undefined);
          helpShown.set(q.id, mode === "dual-loop" || mode === "storm" ? "explain" : mode);
          lvLaunchpad.haptic(10);
        } else {
          explainText = "";
          explainError = formatEnvStatusLine(res.env, t);
          explainDraft = false;
          showMessage(t("e2.practice.aiResponseNotReady", "AI 响应未就绪：请查看下方解决方案指引"), 3200, "info");
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;
        const errMsg = String(e instanceof Error ? e.message : e);
        explainText = "";
        explainError = appendAiFailureGuidance(errMsg);
        explainDraft = false;
        showMessage(t("e2.practice.aiTaskFailed", "AI 任务失败：请检查思源设置或专属模型配置"), 3600, "error");
      } finally {
        if (explainCoordinator.isCurrent(token, session?.current?.id, q.id)) {
          explainBusy = false;
        }
        if (explainAbortCtrl === ctrl) explainAbortCtrl = null;
      }
    }

    function hintButtonLabel(q: { id: string; options: string[] }): string {
      void sessionRev;
      return getHintButtonLabel(session?.getHintState(q.id).level ?? 0, q.options.length, t);
    }

    /** 114-01 一次一层提示：提交前后均可逐层申请；≤2 选项题型 L2 后转正式揭示；泄露守卫拦截疑似泄题层 */
    async function requestHint() {
      const q = session?.current;
      if (!q || !session || explainBusy) return;
      explainSavedQid = ""; explainSaveError = ""; explainSaveErrorQid = "";
      explainQid = q.id; leakPending = null; explainError = ""; explainDraft = false;
      if (!app.kernelOnline) { explainText = ""; explainError = t("state.offlineHint"); return; }
      if (!(await requireAiConsent())) return;
      const token = explainCoordinator.startRequest(q.id);
      abortExplainInFlight();
      const ctrl = new AbortController();
      explainAbortCtrl = ctrl;
      socraticMode = "hint";
      socraticModalOpen = true;
      explainBusy = true; explainText = ""; explainError = ""; explainDraft = false;
      const submitted = !!feedback;
      const hintState = session.getHintState(q.id);
      const shown = hintState.level;
      const shownTexts = hintState.texts;

      try {
        const res = await executeAiHint({
          q,
          learnerAnswer: feedback?.myAnswer ?? session.getDraft(q.id) ?? null,
          submitted,
          sessionId: session.id,
          shownLevel: shown,
          shownTexts,
          client: app.bridge as any,
          aiConfig: aiSettings(),
          signal: ctrl.signal,
        });

        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;

        if (res.kind === "reveal") {
          explainText = t("explain.hintReveal");
          return;
        }

        void logAiTask({ templateId: res.env.templateId, qid: res.reqCtx.qid, status: res.env.status, tokens: res.env.tokens, messages: res.messages });

        if (res.env.status === "ok" && res.env.data.text) {
          if (!submitted && res.leakReasons) {
            leakPending = { level: res.step.level, text: res.env.data.text, reasons: res.leakReasons };
            socraticModalOpen = false;
            return;
          }
          const updatedTexts = [...shownTexts, res.env.data.text];
          session.setHintState(q.id, res.step.level, updatedTexts);
          explainText = formatHintLayersDisplay(updatedTexts, t);
          explainDraft = res.env.offlineDraft === true;
          helpShown.set(q.id, "hint");
          void app.recordAiUsage(res.ch.id, res.env.tokens, 1).catch(() => undefined);
        } else {
          explainError = formatEnvStatusLine(res.env, t);
          explainDraft = false;
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;
        explainError = appendAiFailureGuidance(String(e instanceof Error ? e.message : e));
        explainDraft = false;
      } finally {
        if (explainCoordinator.isCurrent(token, session?.current?.id, q.id)) {
          explainBusy = false;
        }
        if (explainAbortCtrl === ctrl) explainAbortCtrl = null;
      }
    }

    /** 泄露守卫：用户明确选择查看 → 记为受助-揭示（help=reveal），层级照常推进 */
    function viewLeakedHint() {
      const q = session?.current;
      if (!q || !session || !leakPending) return;
      const hintLevels = new Map<string, 0 | 1 | 2 | 3>([[q.id, session.getHintState(q.id).level]]);
      const hintTexts = new Map<string, string[]>([[q.id, session.getHintState(q.id).texts]]);
      const res = applyLeakedHintToState(q.id, leakPending, hintLevels, hintTexts, t);
      session.setHintState(q.id, hintLevels.get(q.id) ?? leakPending.level, hintTexts.get(q.id) ?? []);
      explainText = res.explainText;
      helpShown.set(q.id, res.helpMode);
      leakPending = null;
    }

    async function sendFollowUp() {
      const q = session?.current;
      if (q) addExposure(q.id, "followup");
      const history = explainHistory[q?.id ?? ""];
      if (!q || !history?.length || explainBusy || !explainFollowUp.trim()) return;
      if (!app.kernelOnline) {
        explainError = t("state.offlineHint");
        showMessage(t("state.offlineHint"), 2500, "info");
        return;
      }
      if (!(await requireAiConsent())) return;
      explainSavedQid = ""; explainSaveError = ""; explainSaveErrorQid = ""; explainError = "";
      const token = explainCoordinator.startRequest(q.id);
      abortExplainInFlight();
      const ctrl = new AbortController();
      explainAbortCtrl = ctrl;
      explainBusy = true;
      socraticModalOpen = true;

      try {
        const prompt = explainFollowUp.trim();
        const res = await executeAiFollowUpWorkflow({
          q,
          learnerAnswer: feedback?.myAnswer ?? null,
          submitted: !!feedback,
          sessionId: session?.id ?? "",
          history,
          prompt,
          client: app.bridge as any,
          aiConfig: aiSettings(),
          currentExplainText: explainText,
          t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;
        if (res.env) {
          void logAiTask({ templateId: res.env.templateId, qid: q.id, status: res.env.status, tokens: res.env.tokens, messages: history });
        }
        if (res.reply && res.updatedMessages && res.newExplainText) {
          explainError = "";
          explainHistory[q.id] = res.updatedMessages;
          void persistExplainHistory().catch((e: unknown) => { explainSaveError = String(e instanceof Error ? e.message : e); });
          explainText = res.newExplainText;
          explainDraft = res.env?.offlineDraft === true;
          explainFollowUp = "";
          if (res.chId && res.tokens) void app.recordAiUsage(res.chId, res.tokens, 1).catch(() => undefined);
        } else if (res.env && res.env.status !== "ok") {
          explainError = formatEnvStatusLine(res.env, t);
          showMessage(t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
        } else if (res.error) {
          explainError = appendAiFailureGuidance(res.error);
          showMessage(t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return;
        explainError = appendAiFailureGuidance(String(e instanceof Error ? e.message : e));
        showMessage(t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
      } finally {
        if (explainCoordinator.isCurrent(token, session?.current?.id, q.id)) {
          explainBusy = false;
        }
        if (explainAbortCtrl === ctrl) explainAbortCtrl = null;
      }
    }

    // ---------- 纯听题 lite（TTS + 遮罩） ----------
    let pureListen = $state(false);
    /** 背题模式（华图杀招，PRD §3）：开着时每题自动展示答案与解析，跳过提交判分，适合考前突击。localStorage 持久化 */
    let reciteToggle = $state(loadReciteModeSetting(readLocal));
    let reciteSubmitTimer: ReturnType<typeof setTimeout> | null = null;
    function clearReciteSubmitTimer() {
      if (speedTimer) { clearTimeout(speedTimer); speedTimer = null; }
      if (reciteSubmitTimer) clearTimeout(reciteSubmitTimer);
      reciteSubmitTimer = null;
    }
    function scheduleReciteSubmit() {
      clearReciteSubmitTimer();
      const targetSession = session;
      const targetQuestionId = targetSession?.current?.id;
      const targetCursor = targetSession?.state?.cursor;
      if (!canScheduleReciteSubmit({
        view, session, targetSession, targetQuestionId, targetCursor,
        reciteToggle, hasFeedback: !!feedback, exitBusy,
      })) return;
      reciteSubmitTimer = setTimeout(() => {
        reciteSubmitTimer = null;
        if (!canScheduleReciteSubmit({
          view, session, targetSession, targetQuestionId, targetCursor,
          reciteToggle, hasFeedback: !!feedback, exitBusy,
        })) return;
        submitAnswer();
      }, 50);
    }
    $effect(() => {
      if (view !== "session") clearReciteSubmitTimer();
    });
    function toggleRecite() {
      reciteToggle = !reciteToggle;
      saveReciteModeSetting(writeLocal, reciteToggle);
      if (reciteToggle && !feedback) scheduleReciteSubmit();
      else clearReciteSubmitTimer();
    }
    function togglePureListen() {
      const q = session?.current;
      if (!q) return;
      pureListen = !pureListen;
      if (pureListen) ttsSpeak(buildQuestionTtsText(q));
      else ttsStop();
    }
    /** 纯听题完整态：切题时自动朗读新题 */
    $effect(() => {
      const q = view === "session" ? session?.current : null;
      if (q && pureListen) ttsSpeak(buildQuestionTtsText(q));
    });

    async function saveExplain() {
      const q = session?.current;
      const body = explainText;
      const qid = explainQid;
      if (!q || q.id !== qid || !body.trim() || explainError || explainSaveBusy || explainSavedQid === qid || explainDraft) return;
      explainSaveBusy = true;
      explainSaveError = ""; explainSaveErrorQid = qid;
      try {
        const res = await saveExplainToQuestionDoc(app, q, body, showMessage, t);
        if (res.success) {
          explainSavedQid = qid;
          explainSaveErrorQid = "";
        } else if (res.error) {
          explainSaveError = res.error;
        }
      } finally { explainSaveBusy = false; }
    }

    // ---------- 转卡 ----------
    let cardResult = $state("");
    async function toCard() {
      if (!session?.current) return;
      cardResult = "…";
      const res = await convertSingleQuestionToCard(app, activeBankId, bankName, session.current, t);
      cardResult = res.isError && offline ? t("state.offlineHint") : res.resultText;
    }

    // ---------- 举一反三 ----------
    async function sameKpSession() {
      const all = await loadQuestions();
      const res = pickSameKpDrillQuestions(app, all, session, 10);
      if (res.errorKey) { errorMsg = t(res.errorKey); return; }
      await safeStart(res.questions, "special", () => {
        enterSessionView();
      });
    }

    // ---------- 薄弱标签特训（benchmark-fusion，Kangaroo 标杆）----------
    let weakDrillBusy = $state(false);
    /** 「立即针对薄弱点再练 10 题」：会话内正确率 < 60% 的考点根标签 →
     *  历史错题优先 → 未做新题补充 → 已做对兜底（sampleWeakSpotDrill 三层抽样），10 题成卷。 */
    async function weakSpotDrill() {
      if (weakDrillBusy || !app) return;
      const roots = rankWeakTags(kpBreakdown).map((r) => r.root);
      if (!roots.length) { showMessage(t("weakspot.none", "本次没有正确率低于 60% 的薄弱标签"), 2600, "info"); return; }
      weakDrillBusy = true;
      try {
        const all = await loadQuestions();
        const derived = app.derived();
        const wrongQids = new Set(
          [...derived.wrongbook.values()].filter((w) => w.status === "active").map((w) => w.qid),
        );
        const attemptedQids = new Set(derived.byQuestion.keys());
        const picked = sampleWeakSpotDrill({ bank: all, weakRoots: roots, wrongQids, attemptedQids, count: 10 });
        if (!picked.length) {
          showMessage(t("weakspot.empty", "薄弱标签下暂无可练题目（当前题库无对应考点题）"), 3400, "error");
          return;
        }
        lvLaunchpad.haptic(10);
        await safeStart(picked, "special", () => {
          enterSessionView();
        });
      } finally {
        weakDrillBusy = false;
      }
    }

    function resumeRecite() {
      if (!reciteQueue.length || reciteDone) return;
      if (view !== "session" && view !== "recite") sessionSourceView = view;
      reciteClock = startClock();
      view = "recite";
      armPracticeExamHistory();
      void tick().then(() => scrollMainToTop());
      if (reciteAutoTts && reciteQueue[reciteCursor]) {
        const payload = getReciteTtsPayload(reciteQueue[reciteCursor], "stem", ttsSlowRate);
        if (payload) ttsSpeak(payload.text, payload.options);
      }
    }

    let reciteDiscardBusy = $state(false);
    async function discardRecite() {
      if (reciteDiscardBusy) return;
      reciteDiscardBusy = true;
      try {
        const ok = await confirmDialogSync({
          title: t("recite.discardTitle", "放弃本次背诵？"),
          content: t("recite.discardConfirm", "将清空本次未完成背诵的进度，且无法恢复；已产生的自评记录不受影响。"),
          confirmText: t("resume.discard", "放弃"),
          cancelText: t("resume.continue", "继续背诵"),
          dialogClass: "lv-exam-exit-dialog",
        });
        if (!ok) return;
        disarmExamHistory();
        await clearReciteSnapshot(app);
        await app?.flush();
        reciteQueue = [];
        reciteCursor = 0;
        reciteRevealed = false;
        reciteDone = false;
        reciteHint = 0;
        reciteRatings = [];
        reciteSessionId = "";
        reciteClock = idleClock();
        reciteGuard.clear();
        reciteOutcome = null;
      } catch (e) {
        resumeError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        showMessage(resumeError, 4200, "error");
      } finally {
        reciteDiscardBusy = false;
      }
    }

    async function discardSessionWithConfirm(): Promise<void> {
      if (exitBusy) return;
      exitBusy = true;
      try {
        const ok = await confirmDialogSync({
          title: t("session.discardTitle", "放弃本次练习？"),
          content: t("session.discardConfirm", "将清空本次未完成练习的草稿与进度，且无法恢复；已提交的作答记录不受影响。"),
          confirmText: t("resume.discard", "放弃"),
          cancelText: t("resume.continue", "继续做题"),
          dialogClass: "lv-exam-exit-dialog",
        });
        if (!ok) return;
        if (session && app) {
          flushAbandonedSessionExposures(app, session, session.exposureMap());
        }
        await app?.discardSession();
        session = null;
        resumeError = "";
      } catch (e) {
        resumeError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        showMessage(resumeError, 4200, "error");
      } finally {
        exitBusy = false;
      }
    }

    let resumeBusy = $state(false);
    async function resume(): Promise<boolean> {
      if (resumeBusy || !app) return false;
      resumeBusy = true;
      resumeError = "";
      try {
        const res = await executeSessionResume(app, loadQuestions, activeBankId);
        if (res.session) {
          session = res.session;
          syncSessionScratchpad(res.session);
          if (res.sessionDone) {
            sessionDone = res.sessionDone;
            settleMode = res.session.state.mode;
            enterSessionView({ preserveSessionDone: true });
            rebuildPlan();
          } else {
            enterSessionView();
            restoreQuestionControls();
            answerClock = startClock(); // 首题计时基线（否则 qElapsedS 从 0 基线算出纪元秒）
          }
          sessionRev++;
          if (res.missingCount) showMessage(t("resume.missing").replace("{n}", String(res.missingCount)), 4200, "info");
          return true;
        }
        return false;
      } catch (e) {
        resumeError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        showMessage(resumeError, 4200, "error");
        return false;
      } finally {
        resumeBusy = false;
      }
    }

    // ---------- 打卡桥（48-03 lite）：结算自动同步 + 待重试持久化 + 重载补写 ----------
    let checkinStatus = $state<import("@/core/checkinBridge").CheckinSyncStatus | null>(null);
    let checkinNote = $state("");
    const checkinSettings = () => extractCheckinSettingsFromPlugin(plugin);
    async function runCheckinBridge(completed?: { id: string; total: number; correct: number }) {
      const { syncSessionCheckin } = await import("./services/sessionCheckinService");
      const res = await syncSessionCheckin(app, checkinSettings(), completed, window);
      checkinStatus = res.status;
      checkinNote = res.note;
      if (res.status === "synced") await loadCheckinStreak();
    }
    async function retryCheckinPending() {
      await runCheckinBridge();
    }
    /** 48-04 lite：打卡→考试只读投影——桥开启时读取连续天数（只读、失败安静、不自算 streak） */
    let checkinStreak = $state<number | null>(null);
    async function loadCheckinStreak() {
      checkinStreak = await queryCheckinStreak(checkinSettings(), window);
    }

    /** 44-01：结算页错题回看展开态 */
    let reviewOpen = $state(false);
    /** 52-02 lite：先回忆模式（按题开关，切题重置）；recallDraft 与作答草稿分离、不入正式答案 */
    let hideOptions = $state(false);
    let recallDraft = $state("");
    /** 52-04 lite：自诊断复盘缓存（qid → {text, at}；结算页回看与编辑） */
    let reflections = $state<Record<string, { text: string; at: number }>>({});

    async function editReflection(qid: string) {
      const res = await editQuestionReflection(app, qid, t);
      if (res === null) return;
      reflections = updateReflectionMapState(reflections, qid, res);
      showMessage(t("reflection.saved"), 2400, "info");
    }

    $effect(() => {
      if (view !== "wrongbook" || !app) return;
      const wList = wrongList;
      if (!wList.length) return;
      void (async () => {
        const next: Record<string, { text: string; at: number }> = { ...reflections };
        let changed = false;
        for (const w of wList) {
          if (w.qid in next) continue;
          const r = await app.loadWrongReflection(w.qid).catch(() => null);
          if (r?.text) {
            next[w.qid] = r;
            changed = true;
          }
        }
        if (changed) reflections = next;
      })();
    });

    /** 打开回看时批量载入上次检查点（52-04：复习能回看） */
    async function loadReflections() {
      reflections = await loadSessionReflections(
        app,
        session?.answered ?? [],
        (qid) => !!helpShown.get(qid),
      );
    }

    // ---------- AI 错因假设（116-01 T08：事实→假设→验证行动；假设与用户复盘独立，采纳由用户操作） ----------
    let misdiagnosisBusy = $state("");
    let misdiagnosisText = $state<Record<string, string>>({});
    let misdiagnosisAbortCtrl: AbortController | null = null;

    function cancelMisdiagnosis() {
      misdiagnosisAbortCtrl?.abort();
      misdiagnosisAbortCtrl = null;
      misdiagnosisBusy = "";
      showMessage(t("e2.practice.reasonAnalysisCancelled", "已取消错因分析"), 2200, "info");
    }

    /** 本次会话该题最近一次作答的 confidence/help（流水口径；无记录=缺证据，模板如实标注） */
    function attemptMeta(qid: string): { confidence?: "sure" | "fuzzy" | "guess"; helped?: boolean } {
      return queryAttemptMeta(app, session?.id ?? "", qid);
    }

    async function runMisdiagnosis(a: { qid: string; grade: { myAnswer: string | null }; timeMs: number }) {
      const q = questionMap.get(a.qid);
      if (!q || misdiagnosisBusy || !session) return;
      if (!app.kernelOnline) { showMessage(t("state.offlineHint"), 2400, "info"); return; }
      if (!(await requireAiConsent())) return;
      const ctrl = new AbortController();
      misdiagnosisAbortCtrl = ctrl;
      misdiagnosisBusy = a.qid;
      try {
        const meta = attemptMeta(a.qid);
        const res = await executeMisdiagnosisWorkflow({
          app,
          q,
          myAnswer: a.grade.myAnswer ?? null,
          timeMs: a.timeMs,
          sessionId: session.id,
          meta,
          userThought: reflections[a.qid]?.text,
          aiConfig: aiSettings(),
          t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;

        if (res.text) {
          misdiagnosisText = { ...misdiagnosisText, [a.qid]: res.text };
        } else if (res.error) {
          showMessage(res.error, 3600, "error");
        }
      } catch (e) {
        if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        showMessage(String(e instanceof Error ? e.message : e), 3600, "error");
      } finally {
        if (misdiagnosisAbortCtrl === ctrl) misdiagnosisAbortCtrl = null;
        misdiagnosisBusy = "";
      }
    }

    /** 采纳：把假设并入用户复盘，显式标注「AI 参考（未确认）」——用户标签与 AI 假设独立 */
    async function adoptMisdiagnosis(qid: string) {
      const hypothesis = misdiagnosisText[qid];
      if (!hypothesis) return;
      const res = await mergeAdoptedMisdiagnosis(app, qid, hypothesis, t, showMessage);
      reflections = { ...reflections, [qid]: res };
    }
    /** 114-01 / 63-02：本会话受助与暴露事实统一收纳进 SessionState，重载后完整保留 */
    function addExposure(qid: string, node: string, persist = true) {
      if (!session || !qid || !node) return;
      session.addExposure(qid, node);
      sessionRev++;
      if (persist) void app?.saveSession().catch(() => undefined);
    }
    const helpShown = {
      set(qid: string, mode: "explain" | "hint" | "socratic" | "reveal") { addExposure(qid, mode); },
      get(qid: string) { void sessionRev; return session?.helpModeOf(qid); },
    };
    /** 114-01 泄露守卫拦截的待决提示（提交前）：用户明确揭示才展示（G6） */
    let leakPending = $state<{ level: 1 | 2 | 3; text: string; reasons: string } | null>(null);
    let speedTimer: ReturnType<typeof setTimeout> | null = null;
    let autoNextOnCorrect = $state(readLocal("lv-exam/auto-next") === "1");
    let autoNextPending = $state(false);
    let autoNextRemainingS = $state(3.5);
    let autoNextInterval: ReturnType<typeof setInterval> | null = null;
    let autoNextTimer: ReturnType<typeof setTimeout> | null = null;
    let shuffleOptions = $state(readLocal("lv-exam/shuffle-options") === "1");
    // 三个会话偏好此前只读不写，重开页签即复位；这里补持久化。
    $effect(() => {
      writeLocal("lv-exam/auto-next", autoNextOnCorrect ? "1" : "0");
      writeLocal("lv-exam/shuffle-options", shuffleOptions ? "1" : "0");
      writeLocal("lv-exam/speed-drill", speedDrillEnabled ? "1" : "0");
    });

    function clearAutoNext() {
      if (speedTimer) { clearTimeout(speedTimer); speedTimer = null; }
      if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
      if (autoNextInterval) { clearInterval(autoNextInterval); autoNextInterval = null; }
      autoNextPending = false;
      autoNextRemainingS = 3.5;
    }

    function pickPracticeChoice(value: string) {
      const q = session?.current;
      if (!q || feedback) return;
      selected = toggleChoice(q.type, selected, value);
      session.setDraft(q.id, selected);
      trailInput(q.id, selected);
      scheduleDebouncedDraftSave();

      // 答对自动翻题 (FLOW-01) 与极速刷题：单选或判断题选定后自动提交判分
      if ((speedDrillEnabled || autoNextOnCorrect) && (q.type === "single" || q.type === "judge") && selected) {
        submitAnswer();
      }
    }

    async function toggleUserTag(tag: string) {
      const q = session?.current;
      if (!q) return;
      try {
        const userTags = await toggleQuestionUserTag(app, q, tag);
        if (userTags) {
          q.userTags = userTags;
          sessionRev++;
        }
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 3000, "error");
      }
    }

    function restoreQuestionControls() {
      const q = session?.current;
      const restored = resolveQuestionRestorationState(session, q, !!q && isChoiceQuestion(q));
      feedback = restored.feedback;
      selected = restored.selected;
      draftLive = restored.draftLive;
      confidenceSel = ""; materialExpanded = false; answerClock = startClock();
      hideOptions = false; recallDraft = ""; leakPending = null;
      speechEvalResult = null; speechRecording = false;
      abortExplainInFlight();
      explainCoordinator.invalidate();
      explainText = ""; explainError = ""; explainQid = ""; explainBusy = false; explainFollowUp = ""; explainCollapsed = false; explainDraft = false;
      resetRubricDraft(); // 55-05：切题/恢复不沿用上一题的自评选择
    }
    /** 55-05：重置当前题的自评 UI 草稿（选择与备注），不动已记录存档 */
    function resetRubricDraft() {
      rubricRatings = {};
      rubricNotes = {};
      rubricSaved = false;
      rubricEvalResult = null;
    }
    let lastSubmitAt = 0;
    let lastNextAt = 0;
    function submitAnswer() {
      clearReciteSubmitTimer();
      clearAutoNext();
      if (!session || feedback) return;
      const q = session.current;
      if (!q) return;
      resumePausedPracticeClocks();

      // 📖 考前背题速记模式 (FLOW-02)：直接揭示参考答案与解析，不判错、不污染统计与错题本
      if (reciteToggle && !selected && !session.getDraft(q.id)) {
        feedback = { verdict: "recite", myAnswer: q.answer };
        lastSubmitAt = Date.now();
        if (q.analysis) addExposure(q.id, "analysis", false);
        sessionRev++;
        return;
      }

      const timeMs = elapsedClockMs(answerClock);
      // 选择题/判断用 selected；填空/简答用 draft
      const ans = isChoiceQuestion(q) ? selected : session.getDraft(q.id);
      if (hideOptions) session.markRecalled(q.id); // 未揭示就提交也算先回忆作答（52-02 可追溯）
      const r = session.submit(ans || null, timeMs);
      if (!r) {
        nextQuestion();
        return;
      }
      const g = r.grade;
      if (q.analysis) addExposure(q.id, "analysis", false); // 63-02：反馈态必然展示解析（布尔事实）
      const qExposures = session.getExposures(q.id);
      recordSessionAttempt({
        app,
        session,
        q,
        submitResult: r,
        timeMs,
        confidenceSel,
        helpMode: session.helpModeOf(q.id),
        isRecalled: session.isRecalled(q.id),
        exposures: qExposures.length ? qExposures : undefined,
        trail: trails.get(q.id),
      });
      void app.saveSession().catch(() => undefined);
      scheduleDebouncedDraftSave();
      if (feedbackMode === "end") {
        // 44-01：会话末复盘——作答事件完全一致，仅对错不在逐题显示，结算页统一回看
        showMessage(t("session.recordedSilent"), 1500, "info");
        nextQuestion();
        return;
      }
      if (feedbackMode === "group") {
        // 44-01：小组延迟复盘——每 5 题统一展示小组小结卡片，平时提交静默前进
        const doneCount = (session.state.answered ?? []).length;
        if (isGroupBatchBoundary(doneCount, DEFAULT_GROUP_FEEDBACK_SIZE)) {
          groupBatchModal = calculateGroupBatchSummary(session.state.answered ?? [], groupBatchStart, doneCount);
          groupBatchStart = doneCount + 1;
          sessionRev++;
          return;
        }
        showMessage(t("session.recordedGroup"), 1200, "info");
        nextQuestion();
        return;
      }
      feedback = { verdict: g.verdict, myAnswer: g.myAnswer };
      lastSubmitAt = Date.now();
      if (g.verdict === "correct") {
        if (soundEnabled) playSuccessChime();
        // ⚡ 答对自动翻题：给出倒计时供考生扫读考点与核心解析，期间可立即翻题或停留看解析
        if ((autoNextOnCorrect || speedDrillEnabled) && !session.isDelayedReviewAtCurrent() && !reciteToggle) {
          clearAutoNext();
          autoNextPending = true;
          autoNextRemainingS = speedDrillEnabled ? 1.5 : 3.5;
          const startMs = Date.now();
          const totalMs = autoNextRemainingS * 1000;
          autoNextInterval = setInterval(() => {
            const elapsed = Date.now() - startMs;
            const remaining = Math.max(0, (totalMs - elapsed) / 1000);
            autoNextRemainingS = Math.round(remaining * 10) / 10;
            if (remaining <= 0) {
              clearAutoNext();
              nextQuestion();
            }
          }, 100);
        }
      } else {
        clearAutoNext();
      }
      sessionRev++; // 类实例非响应式：提交后推进读数
    }

    function nextQuestion() {
      const now = Date.now();
      if (now - lastNextAt < 80) return;
      lastNextAt = now;
      clearReciteSubmitTimer();
      clearAutoNext();
      feedback = null; selected = ""; draftLive = ""; confidenceSel = ""; materialExpanded = false; answerClock = startClock();
      hideOptions = false; recallDraft = ""; leakPending = null; // 52-02：切题重置先回忆态（揭示/草稿不沿用上一题，U02 口径）；114-01 泄露待决随之作废
      abortExplainInFlight();
      explainCoordinator.invalidate();
      explainText = ""; explainQid = ""; explainBusy = false; explainFollowUp = ""; explainCollapsed = false; explainDraft = false;
      if (!session.next()) { void finishSession(); return; }
      restoreQuestionControls();
      sessionRev++; // 类实例非响应式：切题后刷新题面
      scrollMainToTop();
      void app.saveSession().catch(() => undefined);   // 游标推进随答随存
      scheduleDebouncedDraftSave();
      if (reciteToggle) scheduleReciteSubmit(); // 背题模式：切题后自动揭示答案
    }

    /** 键盘 K 回到上一题：PracticeSession 是类实例，游标变化后必须推进响应式镜像。 */
    function previousQuestion() {
      clearReciteSubmitTimer();
      clearAutoNext();
      abortExplainInFlight();
      explainCoordinator.invalidate();
      explainText = ""; explainQid = ""; explainBusy = false; explainFollowUp = ""; explainCollapsed = false; explainDraft = false;
      if (!session?.prev()) return;
      restoreQuestionControls();
      sessionRev++;
      scrollMainToTop();
      if (reciteToggle && !feedback) scheduleReciteSubmit(); // 背题模式：切题后自动揭示答案
    }

    let sessionFinishing = false;
    async function finishSession() {
      if (sessionFinishing) return;
      sessionFinishing = true;
      try {
        clearReciteSubmitTimer();
        closeExplain();
        const res = await executeSessionFinish(app, session, questions, window);
        sessionDone = res.summary;
        disarmExamHistory();
        settleMode = res.settleMode;
        rebuildPlan();

        // 同一会话只上报一次增量；队列持久化后才投递，重试复用原身份。
        if (session) void runCheckinBridge({ id: session.id, total: sessionDone.total, correct: sessionDone.correct })
          .catch((e: unknown) => showMessage(String(e instanceof Error ? e.message : e), 4200, "error"));

        // Epoch 7：交卷与结算成绩单重点提醒卡片（支持得分查看与【查看错题本】直达）
        if (sessionDone) {
          notifyPracticeFinishCard({
            bankName: bankName || "专项练习",
            total: sessionDone.total,
            correct: sessionDone.correct,
            wrong: sessionDone.wrong,
            onViewWrongbook: () => {
              view = "wrongbook";
            },
            onReviewWrongs: () => {
              void startFilteredWrongDrill();
            },
          });

          // 广播今日全生态活动主干流 (Epoch 7 Phase 3: lvActivity)
          lvActivity.record({
            source: "考试",
            category: "exam",
            title: `完成《${bankName || "专项练习"}》结算 (正确: ${sessionDone.correct}/${sessionDone.total})`,
            detail: `正确率 ${Math.round((sessionDone.correct / sessionDone.total) * 100)}% · 发现错题 ${sessionDone.wrong} 道`,
          });
        }
      } finally {
        sessionFinishing = false;
      }
    }

    const syncWrongbookToCards = () =>
      pushWrongsToCards(app, activeBankId, bankName, questions.filter((q) => filteredWrongQueue.some((w) => w.qid === q.id)), hasCardsPlugin, showMessage, t);

    const syncSingleWrongToCard = (qid: string) =>
      pushSingleWrongToCard(app, activeBankId, bankName, questions.find((q) => q.id === qid), hasCardsPlugin, showMessage, t);

    /** E-06：顽固错题托管闪卡（FSRS 间隔排期；未装闪卡提示降级） */
    const manageStubbornToCards = () =>
      manageStubbornWrongsToCards(app, activeBankId, bankName, wrongList, questionMap, hasCardsPlugin, showMessage, t);

    /** 44-09 撤销作答：在反馈态下撤回刚才误触的提交，恢复原草稿并安全回滚作答流水 */
    async function undoRecentSubmit() {
      if (!session || !app) return;
      const res = executeUndoLastAttempt(session, app);
      if (!res.undone) return;
      clearReciteSubmitTimer();
      feedback = null;
      const q = session.current;
      if (q) {
        if (isChoiceQuestion(q)) selected = res.restoredAnswer ?? "";
        else draftLive = res.restoredAnswer ?? "";
        restoreQuestionControls();
      }
      sessionRev++;
      await app.saveSession().catch(() => undefined);
      await app.flush().catch(() => undefined);
      showMessage(t("session.undoDone"), 2400, "info");
    }

    /** 结算页错题批量转卡（LeetFlash 零成本化）：一次点击入 FSRS 队列（按块幂等，重复转卡自动跳过） */
    async function wrongsToCard() {
      if (!session || !activeBankId) return;
      const wrongQs = extractSessionWrongQuestions(session, questionMap);
      await pushWrongsToCards(app, activeBankId, bankName, wrongQs, true, showMessage);
    }

    let cbmPushCardsBusy = $state(false);
    /** Wave 1B 考后 CBM 高危盲区/脆弱伪掌握 → 闪卡定向卡组（携 custom-exam-qid + 显式 callerProof，零拷贝同块联动） */
    async function pushCbmToCards() {
      if (!cbmSettle || !activeBankId || cbmPushCardsBusy) return;
      const targetIds = [...new Set([
        ...(cbmSettle.highrisk ?? []).map((x) => x.qid),
        ...(cbmSettle.fragile ?? []).map((x) => x.qid),
      ])];
      const targetQs = targetIds
        .map((id) => questionMap.get(id))
        .filter((q): q is NonNullable<typeof q> => Boolean(q));
      if (!targetQs.length) return;
      cbmPushCardsBusy = true;
      try {
        await pushWrongsToCards(app, activeBankId, `${bankName || "小驴考试"}·盲区定向`, targetQs, hasCardsPlugin, showMessage);
      } finally {
        cbmPushCardsBusy = false;
      }
    }

    // ---------- 下一行动（U15 lite）：结算页错题加入持久化行动（去重） ----------
    let actionBusy = $state(false);
    let actionNote = $state("");

    async function wrongsToActions() {
      if (!session || actionBusy) return;
      actionBusy = true; actionNote = "";
      try {
        const wrongQs = session.answered.filter((a) => a.grade.verdict === "wrong");
        const r = await pushSessionWrongsToActions(app, wrongQs, questionMap, session.id, t);
        actionNote = t("action.added").replace("{n}", String(r.added)).replace("{d}", String(r.skipped));
      } catch (e) {
        actionNote = String(e instanceof Error ? e.message : e);
      } finally { actionBusy = false; }
    }

    async function exitSession() {
      clearReciteSubmitTimer();
      if (exitBusy) return;
      if (!session) { view = "entry"; return; }
      exitBusy = true;
      try {
        const { confirmDialogSync } = await import("../../libs/dialog");
        const ok = await executeSessionExit(app, session, session.exposureMap(), !!sessionDone, confirmDialogSync, t);
        if (!ok) return;
        disarmExamHistory();
        const isFinished = !!sessionDone || session.phase !== "running";
        if (isFinished) {
          session = null;
        } else {
          sessionRev++;
        }
        resetSessionViewState();
        socraticModalOpen = false;
        groupBatchModal = null; groupBatchStart = 1;
        scratchpadOpen = false; scratchpadStore = {}; scratchpadShared = "";
        const fallbackTarget = sessionSourceView && sessionSourceView !== "session" && sessionSourceView !== "recite" ? sessionSourceView : "entry";
        view = fallbackTarget;
        sessionSourceView = "entry";
        dataRev++;
        rebuildPlan();
        if (fallbackTarget === "wrongbook" || fallbackTarget === "entry") {
          void loadQuestions().then(() => { dataRev++; rebuildPlan(); });
        }
      } catch (e) {
        showMessage(offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e), 4200, "error");
      } finally {
        exitBusy = false;
      }
    }

    // ---------- 手工录题（S10 表单） ----------
    let mType = $state<"single" | "multiple" | "judge" | "fill" | "short">("single");
    let mStem = $state("");
    let mOptions = $state<string[]>(["", ""]);
    let mAnswer = $state("");        // single/multiple: 字母；judge: 对/错；fill/short: 文本
    let mAnalysis = $state("");
    let mExpansion = $state("");
    let mKp = $state("");
    let mSecondaryKps = $state("");
    let mPrerequisites = $state("");
    let mSource = $state("");
    let mSourceBlockId = $state("");
    let mGroup = $state("");
    /** 图片遮挡填图可视化编辑器开关（遮挡题创作唯一入口；引擎/渲染/打印已在 core 就绪） */
    let occlusionOpen = $state(false);
    let occlusionBusy = $state(false);
    /** 54-02 作者设置：数值判分规格（填空题型显示；留空=自动识别/exact 口径） */
    let mSpecOpen = $state(false);
    let mSpecUnit = $state("");
    let mSpecAbsTol = $state("");
    let mSpecRelPct = $state("");
    let mSpecAltUnits = $state("");
    let mSpecOrderIndependent = $state(false);
    /** 55-05 作者设置：主观采分点（简答题显示；每行 `描述 | 权重 | 参考要点`） */
    let mRubricOpen = $state(false);
    let mRubricText = $state("");
    let mRubricRevision = $state(1);
    /** 43-01 题目作者生命周期状态 (draft/review/published) */
    let mStatus = $state<QuestionLifecycleStatus>("published");
    let mStudyLang = $state<string>("zh-CN");
    let mStudyPhonetic = $state("");
    let mFamily = $state<Question["family"]>(undefined);
    let mSaving = $state(false);
    let mSaved = $state("");
    let manualErrorMsg = $state("");
    let manualErrorField = $state("");

    function clearManualValidation() {
      manualErrorMsg = "";
      manualErrorField = "";
    }

    function setCorrectOption(i: number) {
      mAnswer = updateCorrectOptionIndex(mAnswer, i, mType === "multiple");
    }

    let manualSymbolTab = $state<"math" | "pinyin" | "phonetic">("math");
    function insertMathSnippet(snippet: string) {
      mStem = (mStem ? mStem + " " : "") + snippet;
      clearManualValidation();
    }

    let ocrModalOpen = $state(false);
    let ocrInputText = $state("");

    function openOcrModal() {
      ocrInputText = "";
      ocrModalOpen = true;
    }

    function applyOcrForm(form: import("./services/manualOcrService").OcrFormResult) {
      mType = form.type;
      mStem = form.stem;
      mOptions = form.options;
      mAnswer = form.answer;
      if (form.analysis) mAnalysis = form.analysis;
      if (form.kp) mKp = form.kp;
      ocrModalOpen = false;
      clearManualValidation();
    }

    function applyOcrFill() {
      const parsed = parseOcrFormResult(ocrInputText);
      if (!parsed) return;
      applyOcrForm(parsed);
      showMessage(t("manual.ocrDone"), 3000, "info");
    }

    let ocrUploadBusy = $state(false);
    let ocrAbortCtrl: AbortController | null = null;
    let manualImageBusy = $state(false);
    let lastPastedManualImage = $state<{ file: File | Blob; assetPath: string } | null>(null);

    function cancelOcrImageUpload() {
      ocrAbortCtrl?.abort();
    }

    async function handleOcrImageFile(file: File | Blob, existingAssetPath?: string) {
      if (ocrUploadBusy || !app) return;
      const ctrl = new AbortController();
      ocrAbortCtrl = ctrl;
      ocrUploadBusy = true;
      try {
        const ocrEndpoint = String(plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
        const res = await processOcrImageUpload(app, file, t, ctrl.signal, {
          assetPath: existingAssetPath,
          ocrEndpoint,
        });
        if (res.cancelled || ctrl.signal.aborted) {
          showMessage(t("e2.practice.imageOcrCancelled", "已取消图片 OCR 识别"), 2200, "info");
          return;
        }
        if (res.form) {
          applyOcrForm(res.form);
          lastPastedManualImage = null;
        }
        showMessage(res.message, res.isError ? 4000 : 3000, res.isError ? "error" : "info");
      } finally {
        if (ocrAbortCtrl === ctrl) ocrAbortCtrl = null;
        ocrUploadBusy = false;
      }
    }

    function onFileInputChange(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) {
        void handleOcrImageFile(file);
      }
      input.value = "";
    }

    function insertTextAtCursorOrAppend(
      currentVal: string,
      snippet: string,
      el: HTMLTextAreaElement | HTMLInputElement | null,
      inlineJoin = false,
    ): string {
      if (el && typeof el.selectionStart === "number" && typeof el.selectionEnd === "number") {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const prefix = currentVal.slice(0, start);
        const suffix = currentVal.slice(end);
        const needLeading = prefix && !/[\s\n]$/.test(prefix) ? (inlineJoin ? " " : "\n") : "";
        const needTrailing = suffix && !/^[\s\n]/.test(suffix) ? (inlineJoin ? " " : "\n") : "";
        return `${prefix}${needLeading}${snippet}${needTrailing}${suffix}`;
      }
      if (!currentVal.trim()) return snippet;
      return inlineJoin ? `${currentVal.trimEnd()} ${snippet}` : `${currentVal.trimEnd()}\n${snippet}`;
    }

    async function handleDirectPasteManualImage(
      file: File,
      targetField: string,
      targetEl: HTMLTextAreaElement | HTMLInputElement | null,
    ) {
      if (!app || manualImageBusy) return;
      manualImageBusy = true;
      try {
        const res = await uploadManualAssetImage(app, file);
        if (!res.success || !res.markdown || !res.assetPath) {
          showMessage(res.message, 3800, "error");
          return;
        }
        if (targetField === "analysis") {
          mAnalysis = insertTextAtCursorOrAppend(mAnalysis, res.markdown, targetEl);
        } else if (targetField === "answer") {
          mAnswer = insertTextAtCursorOrAppend(mAnswer, res.markdown, targetEl);
        } else if (targetField.startsWith("option-")) {
          const optIdx = parseInt(targetField.slice(7), 10);
          if (!Number.isNaN(optIdx) && optIdx >= 0 && optIdx < mOptions.length) {
            mOptions[optIdx] = insertTextAtCursorOrAppend(mOptions[optIdx] ?? "", res.markdown, targetEl, true);
            mOptions = [...mOptions];
          } else {
            mStem = insertTextAtCursorOrAppend(mStem, res.markdown, targetEl);
          }
        } else {
          mStem = insertTextAtCursorOrAppend(mStem, res.markdown, targetEl);
        }
        clearManualValidation();
        lastPastedManualImage = { file, assetPath: res.assetPath };
        showMessage(res.message + t("e2.practice.imageOcrHintSuffix", "（若需识字可点「识图转文字」）"), 3600, "info");
      } finally {
        manualImageBusy = false;
      }
    }

    function onManualPaste(e: ClipboardEvent) {
      const file = findImageInClipboard(e);
      if (!file) return;
      e.preventDefault();
      if (ocrModalOpen) {
        void handleOcrImageFile(file);
        return;
      }
      const targetEl = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
        ? e.target
        : null;
      const targetField = targetEl?.dataset?.manualField || "stem";
      void handleDirectPasteManualImage(file, targetField, targetEl);
    }

    let printWrongBusy = $state(false);
    let cheatSheetBusy = $state(false);

    async function launchWrongbookMockExam() {
      if (!filteredWrongQueue.length || !app) return;
      // 只取当前筛选出的错题：qid 集合随蓝图固定卷面，避免开考时整库重抽
      const qids = filteredWrongQueue.map((w) => w.qid);
      await assembleAndLaunchWrongMock(app, activeBankId, (bp) => { plugin.openMock?.(bp); }, showMessage, t, qids);
    }

    async function exportCheatSheet() {
      if (cheatSheetBusy || !app) return;
      cheatSheetBusy = true;
      try {
        await executeBankExportAction("cheat_sheet", app, activeBankId, bankName, showMessage, t);
      } finally {
        cheatSheetBusy = false;
      }
    }

    async function startQuickPractice(targetQuestions: Question[], toastMessage?: string) {
      await safeStart(targetQuestions, "quick", () => {
        enterSessionView();
        restoreQuestionControls();
        if (toastMessage) showMessage(toastMessage, 3000, "info");
      });
    }

    async function drillVariantFor(q: Question) {
      await executeDrillVariantWorkflow({
        app,
        q,
        showMessage,
        startPractice: (qs, toast) => startQuickPractice(qs, toast),
      });
    }

    async function traceMotherQuestion(target: Question) {
      await executeMotherQuestionWorkflow({
        app,
        target,
        showMessage,
        startPractice: (qs, toast) => startQuickPractice(qs, toast),
      });
    }

    function handleDiagnosePrereqs(q: Question) {
      if (!q || !app) return;
      const wrongIds = new Set(app.wrongItems().map((w) => w.qid));
      const attemptsList = (app.attempts?.all?.() ?? []).map((e) => ({
        questionId: e.qid,
        correct: e.verdict === "correct",
      }));
      diagnosisModal = diagnoseQuestionRootCauses(q, questions, attemptsList, wrongIds);
    }

    async function printWrongSheet(type: "question" | "answer" | "retest" | "interactive") {
      if (printWrongBusy || !activeBankId || !filteredWrongQueue.length) return;
      printWrongBusy = true;
      try {
        await servicePrintWrongSheet({
          type,
          activeBankId,
          bankName,
          wrongQids: filteredWrongQueue.map((w) => w.qid),
          allQuestions: questions,
          showMessage,
          t,
        });
      } finally {
        printWrongBusy = false;
      }
    }

    function normalizeManualFormulas() {
      const res = normalizeDraftFormulas(mStem, mOptions, mAnalysis);
      mStem = res.stem;
      mOptions = res.options;
      mAnalysis = res.analysis;
      showMessage(t("manual.formulaDone"), 2500, "info");
    }

    async function switchManualType(nextType: typeof mType) {
      const { confirmDialogSync } = await import("../../libs/dialog");
      const res = await executeSwitchManualTypeWithConfirm({
        currentType: mType,
        nextType,
        stem: mStem,
        options: mOptions,
        answer: mAnswer,
        analysis: mAnalysis,
        confirmDialogSync,
        t,
      });
      if (!res.confirmed || !res.cleanState) return;
      mType = nextType;
      const clean = res.cleanState;
      mAnswer = clean.answer;
      mOptions = clean.options;
      mSpecOpen = clean.specOpen;
      mSpecUnit = clean.specUnit;
      mSpecAbsTol = clean.specAbsTol;
      mSpecRelPct = clean.specRelPct;
      mSpecAltUnits = clean.specAltUnits;
      clearManualValidation();
    }

    // ---------- 录题草稿保护（45-06 lite）：输入防抖自动保存 → 重载/切视图恢复 → 提交成功清理 ----------
    let draftRestored = $state(false);
    let pinAttributes = $state(readLocal("lv-exam/pin-attributes") === "1");
    $effect(() => {
      writeLocal("lv-exam/pin-attributes", pinAttributes ? "1" : "0");
    });
    let draftTimer: ReturnType<typeof setTimeout> | null = null;
    $effect(() => {
      // 读取全部草稿字段建立依赖；防抖 800ms 落盘（切视图/崩溃后可恢复）
      const snap = createManualDraftSnapshot({
        type: mType, stem: mStem, options: mOptions, answer: mAnswer,
        analysis: mAnalysis, expansion: mExpansion, kp: mKp, secondaryKps: mSecondaryKps, prerequisites: mPrerequisites, source: mSource, group: mGroup,
        specOpen: mSpecOpen, specUnit: mSpecUnit, specAbsTol: mSpecAbsTol, specRelPct: mSpecRelPct, specAltUnits: mSpecAltUnits,
        orderIndependent: mSpecOrderIndependent,
        rubricOpen: mRubricOpen, rubricText: mRubricText,
        studyLang: mStudyLang, studyPhonetic: mStudyPhonetic, status: mStatus, family: mFamily,
        sourceBlockId: mSourceBlockId,
      });
      if (draftTimer) clearTimeout(draftTimer);
      if (!snap.stem.trim() && !snap.answer.trim() && !snap.analysis.trim() && !snap.expansion.trim()) return; // 空草稿不写
      draftTimer = setTimeout(() => {
        void saveManualDraftAux(app, snap);
      }, 800);
      return () => { if (draftTimer) clearTimeout(draftTimer); };
    });

    /** 55-05：录题时的采分点预览（解析失败为 null，界面如实提示而非假装成功） */
    const authorRubricPreview = $derived(
      mType === "short" && mRubricOpen && mRubricText.trim() ? parseRubricFromText(mRubricText, 0, mRubricRevision) : null,
    );

    function currentManualFormData(statusToSave?: QuestionLifecycleStatus) {
      const form = assembleManualFormData({
        type: mType, stem: mStem, options: mOptions, answer: mAnswer,
        analysis: mAnalysis, expansion: mExpansion, kp: mKp, secondaryKps: mSecondaryKps, prerequisites: mPrerequisites, source: mSource, group: mGroup, status: mStatus,
        specOpen: mSpecOpen, specUnit: mSpecUnit, specAbsTol: mSpecAbsTol, specRelPct: mSpecRelPct, specAltUnits: mSpecAltUnits,
        orderIndependent: mSpecOrderIndependent,
        rubricOpen: mRubricOpen, rubricText: mRubricText, studyLang: mStudyLang, studyPhonetic: mStudyPhonetic,
        family: mFamily,
      }, statusToSave);
      if (mSourceBlockId) {
        form.sourceBlockId = mSourceBlockId;
      }
      return form;
    }

    async function saveManual(targetStatus?: QuestionLifecycleStatus, opts?: { syncAppendToNote?: boolean }): Promise<boolean> {
      const statusToSave = targetStatus ?? mStatus;
      if (mSaving || !mStem.trim()) return false;
      const targetBankId = activeBankId;
      const formData = currentManualFormData(statusToSave);
      const signature = JSON.stringify(formData);
      mSaving = true; mSaved = ""; errorMsg = ""; clearManualValidation();
      try {
        const res = await processAndSaveManualQuestion(app, targetBankId, formData, mRubricRevision);

        if (!res.success) {
          manualErrorMsg = res.errorMsg || "保存失败，请检查题目内容";
          manualErrorField = res.errorField || "";
          showMessage(manualErrorMsg, 3600, "error");
          await tick();
          document.querySelector<HTMLElement>(`[data-manual-field="${manualErrorField}"]`)?.focus();
          return false;
        }

        let mirrorNoteFailed = false;
        if (opts?.syncAppendToNote && formData.sourceBlockId && res.question && statusToSave === "published") {
          try {
            await appendQuestionMirrorToSourceNote(app, formData.sourceBlockId, res.question);
          } catch (syncErr) {
            mirrorNoteFailed = true;
            console.warn("[LvExam] syncAppendToNote failed:", syncErr);
          }
        }

        mSaved = res.question!.id;
        showMessage(
          mirrorNoteFailed
            ? t("e2.practice.mirrorNoteFailed", "试题已成功入库，但同步追加原笔记失败")
            : opts?.syncAppendToNote && formData.sourceBlockId && statusToSave === "published"
              ? t("e2.practice.savedWithMirror", "试题已入库并同步追加折叠题块到原笔记 ✓")
              : statusToSave === "draft"
                ? t("e2.practice.savedAsDraft", "试题已成功保存为草稿 ✓")
                : t("e2.practice.savedSuccess", "试题已成功入库 ✓"),
          2800,
          "info",
        );
        if (signature === JSON.stringify(currentManualFormData(statusToSave))) {
          if (pinAttributes) {
            // 📌 属性锁定 (AUTH-01)：保留当前题型、考点、出处与标签，只清空题干、选项、答案与解析并聚焦首行
            const reset = computePostSaveManualReset(mType, true);
            mStem = reset.stem;
            mOptions = reset.options;
            mAnswer = reset.answer;
            mAnalysis = reset.analysis;
            mExpansion = reset.expansion;
            clearManualValidation();
            void clearManualDraftAux(app);
            await tick();
            if (shouldAutoFocusOnOpen()) document.getElementById("lv-manual-stem")?.focus();
          } else {
            clearManualFormWithoutConfirm();
          }
        }
        await refreshQuestionsAfterWrite(questions.length + 1);
        return true;
      } catch (e) {
        const errText = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        errorMsg = errText;
        manualErrorMsg = errText;
        showMessage(t("e2.practice.saveFailedDraftKeptPrefix", "保存失败，草稿已保留：") + errText, 4200, "error");
        return false;
      } finally { mSaving = false; }
    }

    async function overwriteNearDuplicateFromManual(existing: Question): Promise<boolean> {
      if (!app) return false;
      const withBlock = existing as Question & { blockId?: string };
      if (!withBlock.blockId) {
        showMessage(t("practice.nearDupeMissingBlock", "近似重复题缺少思源块身份，无法覆盖；请改用「共存」或「跳过」"), 3400, "error");
        return false;
      }
      const form = currentManualFormData("published");
      try {
        await app.updateQuestionContent(withBlock as any, {
          stem: form.stem,
          options: form.options,
          answer: form.answer,
          analysis: form.analysis ?? "",
          kp: form.kp ?? "",
          difficulty: existing.difficulty,
          status: "published",
        });
        mSaved = existing.id;
        showMessage(t("practice.nearDupeOverwritten", "已按「覆盖」策略更新近似重复的已有题 ✓"), 2800, "info");
        clearManualFormWithoutConfirm();
        await refreshQuestionsAfterWrite(questions.length);
        return true;
      } catch (e) {
        showMessage(t("practice.nearDupeOverwriteFailed", "覆盖近似重复题失败：{message}").replace("{message}", String(e instanceof Error ? e.message : e)), 3600, "error");
        return false;
      }
    }

    function clearManualFormWithoutConfirm() {
      const b = createBlankManualFormState();
      mStem = b.stem; mOptions = b.options; mAnswer = b.answer; mAnalysis = b.analysis;
      mExpansion = b.expansion;
      mKp = b.kp;
      mSecondaryKps = b.secondaryKps;
      mPrerequisites = b.prerequisites;
      mSource = b.source;
      mGroup = b.group;
      mSpecOpen = b.specOpen; mSpecUnit = b.specUnit; mSpecAbsTol = b.specAbsTol; mSpecRelPct = b.specRelPct; mSpecAltUnits = b.specAltUnits;
      mSpecOrderIndependent = false;
      mRubricOpen = b.rubricOpen; mRubricText = b.rubricText; mRubricRevision = b.rubricRevision;
      mStudyLang = b.studyLang; mStudyPhonetic = b.studyPhonetic;
      mStatus = b.status;
      mFamily = undefined;
      mSourceBlockId = "";
      draftRestored = false;
      clearManualValidation();
      void clearManualDraftAux(app);
    }

    /** 遮挡编辑器裂变题入库：逐题写当前题库，失败题逐条回传不中断（40-03 写入容错口径） */
    async function saveOcclusionQuestions(generated: import("@/core/types").Question[]) {
      if (occlusionBusy || !generated.length) return;
      occlusionBusy = true;
      const targetBankId = activeBankId;
      const failed: string[] = [];
      try {
        for (const q of generated) {
          try {
            await app.writeManualQuestion(targetBankId, q);
          } catch {
            failed.push(q.stem.split("\n")[0]?.slice(0, 24) || q.id);
          }
        }
        const okCount = generated.length - failed.length;
        if (okCount > 0) {
          showMessage(t("e2.practice.occlusionSavedPrefix", "遮挡填图题已入库 ") + okCount + t("e2.practice.occlusionSavedSuffix", " 道（同族联动）✓"), 3200, "info");
          await refreshQuestionsAfterWrite(questions.length + okCount);
        }
        if (failed.length) {
          showMessage(failed.length + t("e2.practice.bulkWriteFailedMid", " 道写入失败：") + failed.join(t("e2.practice.listSeparatorSemicolon", "；")), 5200, "error");
        }
      } finally {
        occlusionBusy = false;
      }
    }

    async function blankManualDraft() {
      const isDirty = Boolean(mStem.trim() || mAnswer.trim() || mAnalysis.trim());
      if (isDirty) {
        const ok = await confirmDialogSync({
          title: "清空并录入新题",
          content: "当前表单中有正在编辑的试题内容，清空后将无法找回。确定要换一道新题吗？",
        });
        if (!ok) return;
      }
      clearManualFormWithoutConfirm();
      showMessage(t("e2.practice.blankManualFormReady", "已准备好空白录题表单"), 2000, "info");
    }

    /** 120-06 最低查看：assets → 内核静态 URL（浏览器原生看 PDF/播媒体）；link → 经隐私闸打开 */
    /** 73-02 lite：外链隐私闸——link 类素材打开前显示完整目的地，默认不自动请求；
     *  资产类（本地内核静态文件）不受闸。取消时复制链接，可到外部浏览器打开。 */
    async function gatedOpen(url: string, _m?: import("../../core/materials").MaterialDoc): Promise<void> {
      const link = resolveLink(url, window.location.href);
      if (link.disposition === "blocked") return;
      if (link.disposition === "internal") {
        window.open(link.href, "_blank", "noopener,noreferrer");
        return;
      }
      const { confirmDialogSync } = await import("../../libs/dialog");
      const ok = await confirmDialogSync({
        title: t("gate.linkTitle"),
        content:
          "<div style='word-break:break-all;font-size:var(--lv-font-size-meta)'>" +
          escapeHtml(redactUrlForDisplay(link.href)) +
          "</div><p class='lv-hint' style='text-align:left'>" + t("gate.linkDesc") + "</p>",
      });
      if (ok) { window.open(link.href, "_blank", "noopener,noreferrer"); return; }
      try {
        await navigator.clipboard.writeText(link.href);
        showMessage(t("gate.linkCopied"), 2400, "info");
      } catch {
        showMessage(t("e2.practice.copyLinkFailed", "复制链接失败，请手动长按链接复制"), 2400, "error");
      }
    }

    /** 73-02：题面富文本链接只能经外链闸打开，避免 {@html} 中的 href 直达网络。 */
    function onRichTextClick(e: MouseEvent): void {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (!tabRoot?.contains(target)) return;
      const anchor = target.closest("a[href]");
      if (!anchor || !target.closest(".lv-rich")) {
        if (e.type === "click") handlePracticeImageClick(e);
        return;
      }
      const href = anchor.getAttribute("href");
      if (!href) return;
      const link = resolveLink(href, window.location.href);
      if (link.disposition === "internal") return;
      e.preventDefault();
      if (link.disposition === "external") void gatedOpen(link.href);
    }

    let favOnly = $state(false);
    // 浏览工具「更多」菜单：开启中任一维护面板时按钮出点标；Esc 关闭（ARIA menu 惯例）
    let moreOpen = $state(false);
    let moreRoot = $state<HTMLDivElement | null>(null);
    let morePop = $state<HTMLDivElement | null>(null);
    let moreFocusTimer: ReturnType<typeof setTimeout> | null = null;
    function clearMoreFocusTimer() {
      if (moreFocusTimer) clearTimeout(moreFocusTimer);
      moreFocusTimer = null;
    }
    function onWindowClick(e: MouseEvent) {
      if (moreOpen && isClickOutsideElement(moreRoot, e.target as Node)) moreOpen = false;
    }
    function toggleMore() {
      clearMoreFocusTimer();
      moreOpen = !moreOpen;
      if (moreOpen) {
        const expectedRoot = moreRoot;
        moreFocusTimer = setTimeout(() => {
          moreFocusTimer = null;
          if (moreOpen && expectedRoot?.isConnected && moreRoot === expectedRoot) morePop?.focus();
        }, 0); // 焦点入菜单，Esc/Tab 语义成立
      }
    }
    /** 题库浏览渲染上限（doc#21 v4：题库 30 / 错题 20 分页） */
    let browseLimit = $state(30);
    let searchText = $state("");
    /** 搜索防抖（体验/perf）：大题库逐键全量过滤掉帧；180ms 尾随，编程赋值走 setSearch 即时生效 */
    let searchDebounced = $state("");
    function setSearch(v: string) {
      searchText = v;
      searchDebounced = v;
    }
    $effect(() => {
      const v = searchText;
      const t = setTimeout(() => { searchDebounced = v; }, 180);
      return () => clearTimeout(t);
    });
    /** 65-01 lite：结构化筛选——题型/来源/仅错题（与搜索词叠加；命中数在工具栏实时可见） */
    let filterType = $state("");
    let filterSource = $state("");
    let filterWrong = $state(false);
    /** 43-01 题目作者生命周期筛选 (draft/review/published/deprecated) */
    let filterStatus = $state("");
    /** 57-04 争议题筛选（多解/缺条件/答案存疑/资料过期） */
    let filterDispute = $state(false);
    /** 三七批补全：仅受助（本题作答前被讲解/提示过）/ 近 N 天有作答（0=不限） */
    let filterHelp = $state(false);
    let filterDays = $state(0);
    let filterUserTag = $state("");
    const sourceOptions = $derived(
      [...new Set(questions.map((q) => (q.source ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    );
    const filteredQuestions = $derived.by(() => {
      void dataRev; // 错题/受助/近 N 天过滤依赖应用层流水缓存，随总线事件失效（同 wrongList 注）
      return executeBrowseQuestionFilter(questions, {
        favOnly,
        filterOrphanKind,
        orphanDiag,
        filterType,
        filterSource,
        filterWrong,
        filterStatus,
        filterDispute,
        filterHelp,
        filterDays,
        filterUserTag,
        searchDebounced,
        sectionSel,
        attempts: (filterWrong || filterHelp || filterDays > 0) ? app.attempts.all() : [],
        wrongbookMap: filterWrong ? app.derived().wrongbook : null,
      });
    });
    const shownQuestions = $derived(filteredQuestions.slice(0, browseLimit));
    const hasMore = $derived(filteredQuestions.length > browseLimit);

    // ---------- 命名智能视图（43-05 lite）：浏览过滤保存/复用/删除 ----------
    let smartViews = $state<import("@/core/smartViews").SmartView[]>([]);
    let selectedView = $state("");
    let smartViewBusy = $state(false);
    let smartViewError = $state("");
    let smartViewLoadBusy = $state(false);
    let smartViewLoadFailed = $state(false);
    async function loadSmartViews() {
      if (smartViewLoadBusy) return;
      smartViewLoadBusy = true;
      try {
        const res = await loadSmartViewsAux(app, t);
        smartViews = res.views;
        smartViewLoadFailed = res.failed;
        smartViewError = res.error;
      } finally { smartViewLoadBusy = false; }
    }
    /** 当前过滤态 → 视图快照（43-05：过滤条件+题库身份+schema 版本一起存） */
    async function saveCurrentView() {
      if (!activeBankId || smartViewBusy || smartViewLoadBusy || smartViewLoadFailed) return;
      smartViewBusy = true; smartViewError = "";
      try {
        const { inputDialogSync } = await import("../../libs/dialog");
        const res = await executeSaveNamedViewWithPrompt(
          app,
          smartViews,
          activeBankId,
          {
            search: searchText,
            favOnly,
            sectionSel,
            types: filterType === "all" ? undefined : [filterType as any],
            source: filterSource || undefined,
            sourceKind: (filterSource === "real" || filterSource === "mock") ? (filterSource as any) : undefined,
            onlyWrong: filterWrong,
            onlyDisputed: filterDispute,
            lifecycle: filterStatus ? (filterStatus as any) : undefined,
          },
          inputDialogSync,
          t,
        );
        if (res?.savedName) {
          smartViews = res.nextViews;
          selectedView = res.savedName;
          if (res.toast) showMessage(res.toast, 2400, "info");
        } else if (res?.error) {
          smartViewError = res.error;
        }
      } finally { smartViewBusy = false; }
    }
    /** 应用视图：跨库视图显式确认（不静默改变含义）；应用后过滤三件套整体切换 */
    async function applyNamedView(name: string) {
      selectedView = name;
      const v = smartViews.find((x) => x.name === name);
      if (!v) return;
      if (isViewBankMismatched(v, activeBankId)) {
        const { confirmDialogSync } = await import("../../libs/dialog");
        if (!(await confirmDialogSync({ title: t("view.pick"), content: t("view.bankMismatch").replace("{name}", escapeHtml(v.name)) }))) {
          selectedView = "";
          return;
        }
      }
      setSearch(v.search ?? "");
      favOnly = !!v.favOnly;
      sectionSel = v.section ? { ...v.section } : null;
      if (v.types && v.types[0]) filterType = v.types[0];
      filterSource = v.source ?? (v.sourceKind && sourceOptions.includes(v.sourceKind) ? v.sourceKind : "");
      if (v.onlyWrong !== undefined) filterWrong = v.onlyWrong;
      if (v.onlyDisputed !== undefined) filterDispute = v.onlyDisputed;
      if (v.lifecycle) filterStatus = v.lifecycle;
      filterHelp = false;
      filterDays = 0;
      filterUserTag = "";
    }
    /** 一键放宽：清空全部浏览筛选（搜索/题型/来源/仅错题/仅受助/时间/收藏/章节/命名视图） */
    function clearBrowseFilters() {
      const e = createEmptyBrowseFilters();
      setSearch(e.search);
      favOnly = e.favOnly;
      filterType = e.filterType;
      filterSource = e.filterSource;
      filterWrong = e.filterWrong;
      filterHelp = e.filterHelp;
      filterUserTag = e.filterUserTag;
      filterDays = e.filterDays;
      filterStatus = e.filterStatus;
      filterDispute = e.filterDispute;
      filterOrphanKind = e.filterOrphanKind as OrphanKind | "";
      sectionSel = e.sectionSel;
      selectedView = e.selectedView;
    }
    async function deleteNamedView() {
      if (!selectedView || smartViewBusy || smartViewLoadBusy || smartViewLoadFailed) return;
      smartViewBusy = true; smartViewError = "";
      try {
        const { confirmDialogSync } = await import("../../libs/dialog");
        const res = await executeDeleteNamedViewWithConfirm(app, smartViews, selectedView, confirmDialogSync, t);
        if (res.deleted) {
          smartViews = res.nextViews;
          selectedView = "";
          if (res.toast) showMessage(res.toast, 2200, "info");
        } else if (res.error) {
          smartViewError = res.error;
        }
      } finally { smartViewBusy = false; }
    }

    /** 错题本/块菜单/浏览详情 → 单题会话（qid 定位；首次挂载 questions 未加载，先按库拉取） */
    async function startSingleById(pid: string) {
      if (!pid) return false;
      const all = questions.length ? questions : await loadQuestions();
      const q = all.find((x) => x.id === pid);
      if (!q) { showMessage(t("query.empty"), 3200, "info"); return true; }
      if (!(await negotiateStart([q], "wrong"))) return true;
      enterSessionView();
      return true;
    }

    // ---------- 浏览详情：展开/文档跳转/反链 ----------
    let expandedId = $state("");
    let peekHideAnswer = $state(true);
    const activePeekQuestion = $derived(expandedId ? questionMap.get(expandedId) ?? null : null);
    const currentPeekIndex = $derived(
      activePeekQuestion ? shownQuestions.findIndex((q) => q.id === activePeekQuestion.id) : -1,
    );
    const hasPrevPeek = $derived(currentPeekIndex > 0);
    const hasNextPeek = $derived(currentPeekIndex >= 0 && currentPeekIndex < shownQuestions.length - 1);

    function prevPeekQuestion() {
      const prevId = getNeighborQuestionId(shownQuestions, currentPeekIndex, -1);
      if (prevId) expandedId = prevId;
    }

    function nextPeekQuestion() {
      const nextId = getNeighborQuestionId(shownQuestions, currentPeekIndex, 1);
      if (nextId) expandedId = nextId;
    }

    async function drillSingleQuestion(q: Question) {
      closePeekDrawer();
      await safeStart([q], "special", () => {
        enterSessionView();
      });
    }

    function cloneToManualStudio(q: Question) {
      const d = cloneQuestionToManualDraft(q);
      mType = d.type; mStem = d.stem; mOptions = d.options; mAnswer = d.answer;
      mAnalysis = d.analysis; mKp = d.kp; mSecondaryKps = d.secondaryKps; mPrerequisites = (q.prerequisites || []).join(", "); mSource = d.source; mStatus = d.status;
      mSpecOpen = d.specOpen; mSpecUnit = d.specUnit; mSpecAbsTol = d.specAbsTol; mSpecRelPct = d.specRelPct; mSpecAltUnits = d.specAltUnits;
      mSpecOrderIndependent = d.orderIndependent;
      mRubricOpen = d.rubricOpen; mRubricText = d.rubricText;
      mStudyLang = d.studyLang; mStudyPhonetic = d.studyPhonetic;
      mFamily = d.family;
      closePeekDrawer();
      view = "manual";
      showMessage(d.toast, 3500, "info");
    }
    let peekDrawerEl = $state<HTMLDivElement | null>(null);
    let peekReturnFocus: HTMLElement | null = null;
    let peekWasOpen = false;
    let backlinkCache = $state(new Map<string, { docId: string; title: string; content: string }[]>());
    let backlinkBusyFor = $state("");
    let backlinkError = $state<Record<string, string>>({});

    // Peek is a modal drawer: move focus into it, keep background controls out
    // of the accessibility tree, and return focus to the row that opened it.
    $effect(() => {
      const open = !!activePeekQuestion;
      const drawer = peekDrawerEl;
      if (!open || !drawer) {
        if (!open && peekWasOpen) {
          peekWasOpen = false;
          const target = peekReturnFocus;
          peekReturnFocus = null;
          void tick().then(() => {
            if (target?.isConnected && target.getClientRects().length) target.focus();
          });
        }
        return;
      }
      if (!peekWasOpen && document.activeElement instanceof HTMLElement) peekReturnFocus = document.activeElement;
      peekWasOpen = true;
      void tick().then(() => { if (activePeekQuestion && peekDrawerEl) peekDrawerEl.focus(); });
    });

    // Mark every sibling along the drawer's ancestor chain inert. This keeps
    // the fixed sheet modal even though it is rendered inside the page panel.
    $effect(() => {
      const drawer = peekDrawerEl;
      if (!activePeekQuestion || !drawer || !tabRoot) return;
      return markAncestorSiblingsInert(drawer, tabRoot);
    });

    function closePeekDrawer() {
      expandedId = "";
    }

    function onPeekDrawerKeydown(e: KeyboardEvent) {
      handleDrawerNavKey(e, {
        onClose: closePeekDrawer,
        onPrev: prevPeekQuestion,
        onNext: nextPeekQuestion,
        onToggleFav: activePeekQuestion ? () => void toggleFavQuestion(activePeekQuestion) : undefined,
      });
    }

    function toggleBrowseQuestion(qid: string) {
      if (batchMode) {
        const next = { ...selectedIds };
        if (next[qid]) delete next[qid];
        else next[qid] = true;
        selectedIds = next;
        return;
      }
      expandedId = expandedId === qid ? "" : qid;
    }

    async function loadBacklinks(blockId: string) {
      if (backlinkBusyFor) return;
      backlinkBusyFor = blockId;
      backlinkError = { ...backlinkError, [blockId]: "" };
      try {
        const res = await fetchBlockBacklinks(app, blockId, t);
        const next = applyBacklinkFetchResult(backlinkCache, backlinkError, blockId, res);
        backlinkCache = next.nextCache;
        backlinkError = next.nextError;
      } finally { backlinkBusyFor = ""; }
    }

    const openInSiYuan = (rootId: string, blockId?: string, opt?: any) => {
      const targetId = blockId || rootId;
      if (targetId && (view === "session" || view === "recite")) {
        pauseActivePracticeClock();
        try {
          openSiYuanTarget(plugin, rootId, blockId, showMessage, t, opt);
        } catch (e) {
          resumePausedPracticeClocks();
          throw e;
        }
        return;
      }
      openSiYuanTarget(plugin, rootId, blockId, showMessage, t, opt);
    };

    // ---------- 题面富文本（同步命中缓存/本地富文本直出防闪烁，异步 md2html 升级） ----------
    const renderStemFallback = (raw: string): string =>
      raw ? sanitizeRichHtml(renderMathAndDiagramsInText(raw)) : "";
    let stemHtml = $state("");
    let stemHtmlFor = $state("");
    let materialHtml = $state("");
    let materialHtmlFor = $state("");
    $effect(() => {
      void sessionRev; // 类实例非响应式：以推进版本号驱动题面重渲染
      const q = view === "session" ? session?.current : view === "recite" ? reciteQueue[reciteCursor] : null;
      if (!q) { stemHtml = ""; stemHtmlFor = ""; materialHtml = ""; materialHtmlFor = ""; return; }
      // 优先同步命中 renderCache 或本地富文本兜底，严禁切题瞬间置空 stemHtml="" 引发原始 Markdown 闪烁
      const cachedStem = app?.peekRenderedStem?.(q) ?? "";
      stemHtmlFor = q.id;
      stemHtml = cachedStem || renderStemFallback(q.stem);
      if (!cachedStem && app) {
        void app.renderStem(q).then((html) => {
          if (html && stemHtmlFor === q.id && html !== stemHtml) stemHtml = html;
        });
      }
      // 后台预热下一题题面缓存，连续作答切题即刻同步命中
      const nextQid = view === "session" ? session?.state?.qids?.[session.state.cursor + 1] : undefined;
      const nextQ = view === "session"
        ? (nextQid ? questionMap.get(nextQid) : undefined)
        : view === "recite"
          ? reciteQueue[reciteCursor + 1]
          : undefined;
      if (nextQ && app && !app.peekRenderedStem?.(nextQ)) {
        void app.renderStem(nextQ).catch(() => undefined);
      }
      // 共用材料同样走 md2html 缓存管线（同材料相邻切题不置空）
      const mat = q.group ? materialByGroup.get(q.group) : undefined;
      if (!mat) { materialHtml = ""; materialHtmlFor = ""; return; }
      const cachedMat = app?.peekRenderedStem?.(mat) ?? "";
      if (materialHtmlFor !== mat.id) {
        materialHtmlFor = mat.id;
        materialHtml = cachedMat || renderStemFallback(mat.stem);
      }
      if (!cachedMat && app) {
        void app.renderStem(mat).then((html) => {
          if (html && materialHtmlFor === mat.id && html !== materialHtml) materialHtml = html;
        });
      }
    });

    /** 键盘流（docs/11 映射表）：会话 A-F/⏎/J；背诵 空格翻开、1-4 自评；composition（中文输入法）期间不响应 */
    function onKeydown(e: KeyboardEvent) {
      // Ctrl/⌘+K 由 Palette 组件自身统一监听并按活动页签隔离，此处直接放行避免双次翻转抵消
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) return;
      if (activePeekQuestion && handleModalDrawerKeydown(e, peekDrawerEl, closePeekDrawer)) return;
      if (shouldBlockGlobalHotkeys({
        tabRoot,
        target: e.target,
        defaultPrevented: e.defaultPrevented,
        paletteOpen,
        railOpen,
        hasModalDialog: !!document.querySelector('[role="dialog"]'),
      })) return;
      if (shouldYieldEnterSpaceToTarget(e.target, e.key)) return;

      if (view === "session" && blindFlashMode && !sessionDone && session?.current) {
        if (e.key === " " && !blindFlashRevealed) {
          e.preventDefault();
          blindFlashRevealed = true;
          return;
        }
        if (blindFlashRevealed && (e.key === "1" || e.key === "2")) {
          e.preventDefault();
          rateBlindFlash(e.key === "1");
          return;
        }
      }

      const action = resolveKeyboardAction({
        event: e,
        view,
        session: {
          hasSession: !!session,
          isSessionDone: !!sessionDone,
          currentQuestion: session?.current,
          hasFeedback: !!feedback,
          feedbackVerdict: feedback?.verdict,
          canSubmit: canSubmitAnswer,
          doneCount: session?.progress.done ?? 0,
          hasExplain: !!((explainText || explainBusy) && curQ && explainQid === curQ.id),
        },
        recite: {
          isDone: reciteDone,
          hasQueue: reciteQueue.length > 0,
          hasCurrentQuestion: !!reciteQueue[reciteCursor],
          revealed: reciteRevealed,
          hintLevel: reciteHint,
          hasAnalysis: !!reciteQueue[reciteCursor]?.analysis,
        },
      });

      if (!action) return;
      e.preventDefault();

      switch (action.type) {
        case "help":
          hotkeysHelpOpen = !hotkeysHelpOpen;
          break;
        case "close_explain":
          closeExplain();
          break;
        case "toggle_explain_collapse":
          explainCollapsed = !explainCollapsed;
          break;
        case "exit_session":
          if (view === "recite") void exitRecite();
          else void exitSession();
          break;
        case "undo_submit":
          void undoRecentSubmit();
          break;
        case "next_question":
          // 防抖冷却：提交答案后的 220ms 内忽略按键直接跳题，避免双击/连击 Enter 意外穿透
          if (Date.now() - lastSubmitAt < 220) break;
          nextQuestion();
          break;
        case "prev_question":
          previousQuestion();
          break;
        case "toggle_scratchpad":
          scratchpadOpen = !scratchpadOpen;
          break;
        case "record_wrong_reason":
          if (session?.current) {
            const qid = session.current.id;
            const r = action.reason;
            app?.saveWrongReason(qid, r)
              .then(() => {
                savedReason = r;
                showMessage(t("e2.practice.reasonRecordedPrefix", "已记录错因：") + t("reason." + r), 2000, "info");
              })
              .catch((err) => {
                showMessage(t("e2.practice.reasonSaveFailedPrefix", "错因保存失败：") + String(err instanceof Error ? err.message : err), 3500, "error");
              });
          }
          break;
        case "pick_choice": {
          if (session?.current) {
            if (action.key === "对" || action.key === "错") {
              pickPracticeChoice(action.key);
              break;
            }
            const idx = action.key.charCodeAt(0) - 65;
            const choice = displayedAnswerChoices(session.current, shuffleOptions)[idx];
            if (choice) pickPracticeChoice(choice.value);
          }
          break;
        }
        case "set_confidence":
          confidenceSel = action.confidence;
          break;
        case "toggle_fav":
          void toggleFavCurrent();
          break;
        case "submit_answer":
          submitAnswer();
          break;
        case "tts_speak":
          if (view === "recite" && reciteQueue[reciteCursor]) {
            const rq = reciteQueue[reciteCursor];
            handleTtsSpeak(rq.stem, rq.studyMeta?.lang ? { lang: rq.studyMeta.lang } : undefined);
          } else if (view === "session" && session?.current) {
            const sq = session.current;
            handleTtsSpeak(sq.stem, sq.studyMeta?.lang ? { lang: sq.studyMeta.lang } : undefined);
          }
          break;
        case "reveal_recite":
          revealRecite();
          break;
        case "recite_hint":
          // 逐步揭示下一层：0→1→2，而不是从初始 0 直接跳到 2
          reciteHint = Math.min(2, reciteHint + 1);
          break;
        case "recite_rate":
          void rateSelf(action.rating);
          break;
      }
    }

    async function commitImport(selectedQuestions?: import("../../core/types").Question[], _scope: "import" | "siyuan" = "siyuan") {
      const report = siyuanImportReport;
      if (!report || importBusy) return;
      const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : report.ok;
      if (siyuanImportPreviewBankId !== activeBankId) {
        siyuanImportError = t("import.bankChanged");
        showMessage(siyuanImportError, 3600, "error");
        return;
      }
      const confirmedList = siyuanTrialConfirmed;
      const { evaluateQuestionQuality } = await import("@/core/questionQualityGate");
      const matByGroup = new SvelteMap<string, string>();
      for (const item of report.ok) {
        if (item.type === "material" && item.group && item.stem) matByGroup.set(item.group, item.stem);
      }
      const unblocked = sourceOk.filter((q) => {
        const hasPending = /!\[[^\]]*\]\((?:blob:|data:|assets\/|@@)/.test([q.stem ?? "", q.analysis ?? "", ...(q.options ?? [])].join("\n"));
        const gate = evaluateQuestionQuality(q, {
          allowDraftMissingAnswer: q.status === "draft",
          materialContextText: q.group ? matByGroup.get(q.group) : undefined,
          hasPendingMedia: hasPending,
        });
        return gate.canCommit;
      });
      if (unblocked.length < sourceOk.length && unblocked.length === 0 && !report.updates?.length) {
        const msg = "所选题目均存在 L1 质检阻断缺陷（空题干/重复选项/缺图等），请先修复后再入库";
        siyuanImportError = msg;
        showMessage(msg, 3600, "error");
        return;
      }
      const remaining = filterUnconfirmedQuestions(unblocked, confirmedList);
      if (!remaining.length && !report.updates?.length) {
        siyuanImportResult = { written: confirmedList.length, confirmed: confirmedList.length, missing: 0, verified: true };
        siyuanRetryPool = [];
        siyuanImportReport = null;
        siyuanTrialConfirmed = [];
        siyuanTrialNote = "";
        return;
      }
      if (await runCommit({ ...report, ok: remaining })) {
        siyuanTrialConfirmed = [];
        siyuanTrialNote = "";
      }
    }

    async function trialImport5(selectedQuestions?: import("../../core/types").Question[], _scope: "import" | "siyuan" = "siyuan") {
      const report = siyuanImportReport;
      const confirmedList = siyuanTrialConfirmed;
      const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : (report?.ok ?? []);
      const targetPool = report ? filterUnconfirmedQuestions(sourceOk, confirmedList) : [];
      if (!report || importBusy || !targetPool.length) return;
      if (siyuanImportPreviewBankId !== activeBankId) {
        const msg = t("import.bankChanged");
        siyuanImportError = msg;
        showMessage(msg, 3600, "error");
        return;
      }
      trialBusy = true;
      siyuanImportError = "";
      siyuanTrialNote = "";
      try {
        const trialSlice = targetPool.slice(0, 5);
        const res = await executeTrialImport(app, activeBankId, trialSlice, report.batch, t);
        siyuanTrialConfirmed = [...new Set([...siyuanTrialConfirmed, ...res.confirmedIds])];
        siyuanTrialNote = res.note;
        await refreshQuestionsAfterWrite(0);
      } catch (e) {
        siyuanImportError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
      } finally { trialBusy = false; }
    }

    // ---------- 52-08 演算草稿纸浮层（Scratchpad） ----------
    let scratchpadOpen = $state(false);
    let scratchpadStore = $state<ScratchpadStore>({});
    let scratchpadShared = $state("");
    let scratchpadMode = $state<ScratchpadMode>("per_question");

    function syncSessionScratchpad(s: PracticeSession | null) {
      const sp = s?.getScratchpad() ?? { store: {}, sharedText: "", mode: "per_question" as const };
      scratchpadStore = sp.store;
      scratchpadShared = sp.sharedText;
      scratchpadMode = sp.mode;
    }

    function persistSessionScratchpad() {
      if (!session) return;
      session.setScratchpad({ store: scratchpadStore, sharedText: scratchpadShared, mode: scratchpadMode });
      void app?.saveSession().catch(() => undefined);
    }

    const currentScratchpadText = $derived.by(() => {
      void sessionRev;
      return getQuestionScratchpadContent(scratchpadStore, session?.current?.id, scratchpadMode, scratchpadShared);
    });

    function onScratchpadInput(text: string) {
      const res = applyScratchpadInput(scratchpadStore, session?.current?.id, text, scratchpadMode, scratchpadShared);
      if (res) {
        scratchpadStore = res.store;
        scratchpadShared = res.sharedText;
        persistSessionScratchpad();
      }
    }

    function clearScratchpad() {
      const res = applyClearScratchpad(scratchpadStore, session?.current?.id, scratchpadMode, scratchpadShared);
      if (res) {
        scratchpadStore = res.store;
        scratchpadShared = res.sharedText;
        persistSessionScratchpad();
      }
    }

    const copyScratchpad = () => copyScratchpadText(currentScratchpadText, showMessage, t);

    // ---------- 52-09 正文划重点挖空出题（Cloze Generator） ----------
    let importDocProfile = $state<"all" | "paper" | "notes" | "cloze" | "table">("all");
    let clozeInputText = $state("");
    let clozeModes = $state<("highlight" | "curly" | "bracket")[]>(["highlight", "curly"]);
    let clozeParsedItems = $state<ParsedClozeItem[]>([]);
    let clozeImporting = $state(false);

    // 小驴拾遗剪藏出题状态
    let gleanClips = $state<Array<{ id: string; title: string; site?: string; url?: string; summary?: string }>>([]);
    let gleanLoading = $state(false);
    let selectedGleanIds = $state<Record<string, boolean>>({});
    const selectedGleanCount = $derived(Object.values(selectedGleanIds).filter(Boolean).length);

    async function loadGleanClips() {
      const { listGleanClipsSafely } = await import("./services/gleanEcosystemService");
      gleanLoading = true;
      try {
        const clips = await listGleanClipsSafely(window, 50);
        gleanClips = clips;
      } catch (err) {
        console.warn("[LvExam] loadGleanClips error:", err);
      } finally {
        gleanLoading = false;
      }
    }

    async function importSelectedGleanDocs() {
      const ids = Object.keys(selectedGleanIds).filter((id) => selectedGleanIds[id]);
      if (ids.length) {
        await runDocExtract(
          () => extractFromBatchSiyuanDocs(app, ids, { profile: importDocProfile }),
          "批量提取拾遗剪藏试题失败",
        );
      }
    }

    function toggleSelectAllGlean() {
      const anySelected = Object.values(selectedGleanIds).some(Boolean);
      if (anySelected) {
        selectedGleanIds = {};
      } else {
        const next: Record<string, boolean> = {};
        for (const c of gleanClips) next[c.id] = true;
        selectedGleanIds = next;
      }
    }

    // 思源标签与闪卡题库提取状态
    let selectedTag = $state("#考点");
    let customTagInput = $state("");
    let taggedBlocks = $state<Array<{ id: string; content: string; displayContent?: string; rootId: string; hpath: string }>>([]);
    let tagSearchBusy = $state(false);

    async function doSearchTags(tag: string) {
      if (!app) return;
      tagSearchBusy = true;
      try {
        const isRiff = tag.includes("闪卡");
        taggedBlocks = isRiff
          ? await app.searchRiffCardBlocks()
          : await app.searchBlocksByTag(tag);
        showMessage(taggedBlocks.length ? t("e2.practice.tagFoundPrefix", "成功检索到 ") + taggedBlocks.length + t("e2.practice.tagFoundSuffix", " 个相关考点块！") : t("e2.practice.tagNotFoundPrefix", "未检索到包含 ") + tag + t("e2.practice.tagNotFoundSuffix", " 的内容块"), 2500, "info");
      } catch (err) {
        showMessage(t("e2.practice.tagSearchFailedPrefix", "检索标签失败：") + String(err instanceof Error ? err.message : err), 3000, "error");
      } finally {
        tagSearchBusy = false;
      }
    }

    async function doImportTagQuestions(tag: string) {
      if (!app || tagSearchBusy) return;
      tagSearchBusy = true;
      try {
        const report = await app.importFromTaggedBlocks(tag);
        applyDocExtractionResult({
          report,
          message: `已从 ${tag} 成功提取 ${report.ok.length} 道试题！`,
        });
      } catch (err) {
        showMessage(t("e2.practice.tagExtractFailedPrefix", "从标签提取试题失败：") + String(err instanceof Error ? err.message : err), 3500, "error");
      } finally {
        tagSearchBusy = false;
      }
    }

    // 思源文档导入状态
    let docSearchQuery = $state("");
    let siyuanDocCandidates = $state<Array<{ id: string; title: string; hpath: string; box: string }>>([]);
    let siyuanDocBusy = $state(false);
    let selectedDocIds = $state<Record<string, boolean>>({});
    const selectedDocCount = $derived(Object.keys(selectedDocIds).length);

    async function doSearchDocs(q: string) {
      if (!app) return;
      const query = q.trim();
      selectedDocIds = {};
      if (!query) {
        siyuanDocCandidates = [];
        siyuanDocBusy = false;
        return;
      }
      siyuanDocBusy = true;
      try {
        siyuanDocCandidates = await searchSiyuanDocCandidates(app, query);
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 3000, "error");
      } finally {
        siyuanDocBusy = false;
      }
    }

    async function browseRecentDocs() {
      if (!app) return;
      selectedDocIds = {};
      siyuanDocBusy = true;
      try {
        siyuanDocCandidates = (await (app as any).syncExport?.searchSiyuanDocs?.("", 10))
          ?? (await app.searchSiyuanDocs("")).slice(0, 10);
      } catch (e) {
        showMessage(String(e instanceof Error ? e.message : e), 3000, "error");
      } finally {
        siyuanDocBusy = false;
      }
    }

    function applyDocExtractionResult(res: { report?: import("../../importer/pipeline").ImportReport; message: string; isError?: boolean }, toastTime = 4000) {
      if (res.report) {
        selectedDocIds = {};
        siyuanImportError = "";
        siyuanImportPreviewBankId = activeBankId;
        siyuanImportResult = null;
        siyuanUpdateResult = null;
        siyuanTrialConfirmed = [];
        siyuanTrialNote = "";
        siyuanRetryPool = [];
        siyuanImportReport = res.report;
        showMessage(res.message, 4200, "info");
      } else {
        showMessage(res.message, toastTime, res.isError ? "error" : "info");
      }
    }

    async function runDocExtract(extractFn: () => Promise<import("./services/docImportClozeService").DocExtractResult>, failPrefix: string, toastTime = 4000) {
      if (!app || siyuanDocBusy) return;
      siyuanDocBusy = true;
      try {
        const res = await extractFn();
        applyDocExtractionResult(res, toastTime);
      } catch (e) {
        showMessage(`${failPrefix}：${String(e instanceof Error ? e.message : e)}`, 4000, "error");
      } finally {
        siyuanDocBusy = false;
      }
    }

    async function importSelectedDocs() {
      const ids = Object.keys(selectedDocIds);
      if (ids.length) await runDocExtract(() => extractFromBatchSiyuanDocs(app, ids, { profile: importDocProfile }), "批量提取失败");
    }

    const toggleSelectAllDocs = () => { selectedDocIds = toggleSelectAllDocCandidates(siyuanDocCandidates, selectedDocIds); };

    const pickAndImportSiyuanDoc = (docId: string, title: string) =>
      runDocExtract(() => extractFromSingleSiyuanDoc(app, docId, title, { profile: importDocProfile }), "提取失败");

    const importAllSearchedDocs = () => {
      if (!siyuanDocCandidates.length) return;
      return runDocExtract(() => extractFromBatchSiyuanDocs(app, siyuanDocCandidates.map((d) => d.id), { profile: importDocProfile }), "批量提取失败", 3500);
    };

    async function aiExtractSiyuanDoc(docId: string, title: string) {
      if (!app || !docId || siyuanDocBusy) return;
      siyuanDocBusy = true;
      try {
        const docRes = await app.bridge.exportDocMarkdown(docId);
        const mdText = docRes.content || "";
        if (!mdText.trim()) {
          showMessage(t("e2.practice.noteEmptyForAiPrefix", "《") + title + t("e2.practice.noteEmptyForAiSuffix", "》文档内容为空，无法进行 AI 出题"), 3000, "info");
          return;
        }
        pushAiSeed({
          source: mdText,
          origin: `来源思源笔记文档：${title}`,
          sourceBlockId: docId,
        });
        switchView("ai");
        showMessage(t("e2.practice.noteLoadedToAiPrefix", "已将笔记《") + title + t("e2.practice.noteLoadedToAiSuffix", "》载入 AI 智能出题（原笔记未受任何修改）✓"), 3400, "info");
      } catch (err) {
        showMessage(t("e2.practice.readNoteFailedPrefix", "读取笔记失败：") + String(err instanceof Error ? err.message : err), 4000, "error");
      } finally {
        siyuanDocBusy = false;
      }
    }

    function toggleClozeMode(mode: "highlight" | "curly" | "bracket") {
      clozeModes = toggleClozeSupportMode(clozeModes, mode);
      if (clozeInputText.trim()) doParseCloze();
    }

    function doParseCloze() {
      if (!clozeInputText.trim()) return;
      const res = parseClozeItems(clozeInputText, clozeModes, t);
      clozeParsedItems = res.items;
      if (res.emptyNotice) showMessage(res.emptyNotice, 3000, "info");
    }

    async function importClozeQuestions() {
      if (!clozeParsedItems.length || !activeBankId || clozeImporting || committing) return;
      clozeImporting = true;
      try {
        const { report, count } = assembleClozeImportReport(clozeParsedItems);
        const ok = await runCommit(report);
        if (ok) {
          clozeInputText = "";
          clozeParsedItems = [];
          showMessage(t("cloze.importSuccess").replace("{n}", String(count)), 3500, "info");
        }
      } finally {
        clozeImporting = false;
      }
    }

    /** 46-03：入库进度与取消（取消在文档间生效；已写文档保留，可用批次撤销整批回退） */
    let commitProgress = $state<{ done: number; total: number } | null>(null);
    let commitCancelRequested = $state(false);

    async function runCommit(report: ImportReport): Promise<boolean> {
      if (importBusy) return false;
      const missingAnswerCount = report.ok.filter(
        (q) => (q.type === "single" || q.type === "multiple" || q.type === "judge") && !String(q.answer ?? "").trim(),
      ).length;
      if (missingAnswerCount > 0) {
        const msg = `有 ${missingAnswerCount} 道选择/判断题缺少参考答案，请先在预览区点击设答案按钮或移除后再入库。`;
        siyuanImportError = msg;
        showMessage(msg, 3600, "error");
        return false;
      }
      const targetBankId = activeBankId;
      const targetQuestions = [...questions];
      committing = true;
      siyuanImportError = "";
      siyuanUpdateResult = null;
      commitCancelRequested = false;
      commitProgress = { done: 0, total: report.ok.length };
      const confirmedLen = siyuanTrialConfirmed.length;
      try {
        const commitRes = await executeCommitImport(app, targetBankId, report, confirmedLen, {
          onProgress: (done, total) => { commitProgress = { done, total }; },
          isCancelled: () => commitCancelRequested,
        });
        siyuanImportResult = commitRes.importResult;
        siyuanRetryPool = commitRes.retryPool;
        siyuanRetryBatch = commitRes.retryBatch;
        siyuanRetryBankId = commitRes.retryBankId;
        if (commitRes.cancelled) {
          siyuanImportResult.cancelled = true;
          siyuanImportReport = { ...report, ok: siyuanRetryPool };
          await refreshQuestionsAfterWrite(0);
          return false;
        }
        if (report.updates?.length) {
          const updRes = await executeAnswerUpdates(app, targetBankId, report.updates, targetQuestions, t, {
            isCancelled: () => commitCancelRequested,
            onProgress: (done, total) => { commitProgress = { done, total }; },
          });
          siyuanUpdateResult = updRes.updateResult;
          showMessage(updRes.message, 5600, updRes.messageType);
          if (updRes.hasIssue) {
            if (updRes.updateResult.unprocessed) siyuanImportResult.cancelled = true;
            siyuanImportReport = { ...report, ok: siyuanRetryPool, updates: report.updates };
            await refreshQuestionsAfterWrite(0);
            return false;
          }
        }
        siyuanImportReport = null;
        await refreshQuestionsAfterWrite(0);
        return true;
      } catch (e) {
        siyuanImportError = offline ? t("state.offlineHint") : String(e instanceof Error ? e.message : e);
        return false;
      } finally {
        committing = false;
        commitProgress = null;
      }
    }

    /** 渲染式抽查（2.3/U07 前半）：随机抽 3 题按真实渲染管线出预览 */
    let spotBusy = $state(false);
    async function spotCheckRender() {
      const report = siyuanImportReport;
      if (!report?.ok.length || spotBusy) return;
      spotBusy = true;
      try {
        const res = await executeSpotCheckRender(app, report.ok, 3);
        siyuanSpotIds = res.spotIds;
        siyuanSpotHtml = res.spotHtml;
      } finally { spotBusy = false; }
    }

    function startRowFix(row: number) {
      if (importBusy) return;
      const init = prepareRowFixInitialState(row, undefined);
      siyuanFixRow = init.row;
      siyuanFixCells = init.cells;
      siyuanFixText = init.text;
      siyuanFixNote = init.note;
    }
    function cancelRowFix() {
      siyuanFixRow = null;
      siyuanFixCells = [];
      siyuanFixText = "";
      siyuanFixNote = "";
    }
    async function applyRowFix(errRow: number) {
      const report = siyuanImportReport;
      if (!report || siyuanFixRow == null || importBusy) return;
      try {
        const mod = await loadChunk<{
          executeApplyRowFix: typeof import("./services/importRepairService").executeApplyRowFix;
        }>("studio-import");
        const res = await mod.executeApplyRowFix({
          currentReport: report,
          errRow,
          fixCells: siyuanFixCells,
          fixText: siyuanFixText,
          sheetRowsCache: new Map(),
          activeSheet: "",
          lastMap: null,
          questions,
          dupeStrategy: "skip",
          t,
        });
        siyuanImportReport = res.nextReport;
        if (res.fixed) {
          cancelRowFix();
          showMessage(t("import.rowFixed"), 2600, "info");
        } else if (res.fixNote) {
          siyuanFixNote = res.fixNote;
        }
      } catch (err) {
        siyuanFixNote = `修复引擎加载失败：${String(err instanceof Error ? err.message : err)}`;
      }
    }

    async function retryMissing() {
      if (committing || !siyuanRetryPool.length) return;
      if (activeBankId !== siyuanRetryBankId) {
        siyuanImportError = t("import.retryWrongBank");
        return;
      }
      await runCommit(buildRetryMissingReport(siyuanRetryPool, siyuanRetryBatch, siyuanImportReport?.updates));
    }

    async function handleCropInsertImageToManual(blob: Blob, dataUrl: string, pageNum: number) {
      let markdown = `![PDF第${pageNum}页截题](${dataUrl})`;
      let assetPath = "";
      if (app?.kernelOnline) {
        const cropFile = new File([blob], `pdf-crop-p${pageNum}-${Date.now()}.png`, { type: "image/png" });
        const uploaded = await uploadManualAssetImage(app, cropFile);
        if (uploaded.success && uploaded.markdown && uploaded.assetPath) {
          markdown = uploaded.markdown;
          assetPath = uploaded.assetPath;
        }
      }
      mStem = mStem.trim() ? `${mStem.trim()}\n\n${markdown}` : markdown;
      if (assetPath) lastPastedManualImage = { file: blob, assetPath };
      pdfCropOpen = false;
      view = "manual";
      showMessage(t("e2.practice.pdfCropImageInsertedPrefix", "已将 PDF 第 ") + pageNum + t("e2.practice.pdfCropImageInsertedSuffix", " 页框选区域插入题干配图 ✓"), 3000, "info");
    }

    async function handleCropOcrToManual(blob: Blob, pageNum: number, attachCropImage = false) {
      const umiEndpoint = String(plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const res = await processOcrImageUpload(app, blob, t, undefined, { ocrEndpoint: umiEndpoint });
      if (res.success && res.form) {
        let stem = res.form.stem;
        const needsMedia = attachCropImage || /图|表|如下|所示|curve|diagram/i.test(stem);
        let attachedMsg = "";
        if (needsMedia && app?.kernelOnline) {
          const cropFile = new File([blob], `pdf-crop-p${pageNum}-${Date.now()}.png`, { type: "image/png" });
          const uploaded = await uploadManualAssetImage(app, cropFile).catch(() => null);
          if (uploaded?.success && uploaded.markdown) {
            stem = stem.trim() ? `${stem.trim()}\n\n${uploaded.markdown}` : uploaded.markdown;
            if (uploaded.assetPath) lastPastedManualImage = { file: blob, assetPath: uploaded.assetPath };
            attachedMsg = "（已自动附带框选配图）";
          }
        }
        mType = res.form.type;
        mStem = stem;
        mOptions = res.form.options;
        mAnswer = res.form.answer;
        mAnalysis = res.form.analysis;
        mKp = res.form.kp;
        pdfCropOpen = false;
        view = "manual";
        showMessage(t("e2.practice.pdfCropOcrFilledPrefix", "已识别 PDF 第 ") + pageNum + t("e2.practice.pdfCropOcrFilledMid", " 页框选题目并填入录题表单") + attachedMsg + " ✓", 3200, "info");
      } else {
        showMessage(res.message || t("e2.practice.cropNoText", "框选区域未能识别出文字"), 3600, "error");
      }
    }

    async function handleCropBatchOcrToImport(items: Array<{ blob: Blob; pageNum: number; attachImage: boolean }>) {
      if (!items.length) return;
      const umiEndpoint = String(plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const combinedParts: string[] = [];
      const mediaItems: Array<{ placeholder: string; blob: Blob; filename: string }> = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        const res = await recognizeImageBlobWithFallback(app, it.blob, {
          fileName: `pdf-crop-p${it.pageNum}-${i + 1}.png`,
          umiOcrEndpoint: umiEndpoint,
        });
        let text = res.text.trim();
        if (!text) continue;
        if (!/^\s*(?:第?\s*\d+\s*[.、)）])/.test(text)) {
          text = `${i + 1}. ${text}`;
        }
        const needsMedia = it.attachImage || /图|表|如下|所示|curve|diagram/i.test(text);
        if (needsMedia) {
          const placeholder = `__LV_CROP_MEDIA_${i}__`;
          mediaItems.push({ placeholder, blob: it.blob, filename: `pdf-crop-p${it.pageNum}-${i + 1}-${Date.now()}.png` });
          text = `${text}\n![PDF第${it.pageNum}页图${i + 1}](${placeholder})`;
        }
        combinedParts.push(text);
      }
      if (!combinedParts.length) {
        showMessage(t("e2.practice.batchCropNoText", "批量框选区域均未识别出有效文字，请框选更清晰区域"), 3800, "error");
        return;
      }
      pdfCropOpen = false;
      pushImportSeed({
        subTab: "standard",
        ocrSegment: {
          text: combinedParts.join("\n\n"),
          sourceName: `${pdfCropFile?.name || "PDF批量截题"} (${items.length}区)`,
          mediaItems,
        },
      });
      view = "import";
    }

    async function handleCropOcrToImport(blob: Blob, pageNum: number, attachCropImage = false) {
      const umiEndpoint = String(plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const res = await recognizeImageBlobWithFallback(app, blob, {
        fileName: `pdf-crop-p${pageNum}.png`,
        umiOcrEndpoint: umiEndpoint,
      });
      if (!res.text.trim()) {
        showMessage(res.warning || t("e2.practice.cropNoTextOrImage", "框选区域未识别出有效文字，请框选更清晰区域或插入为题干配图"), 3800, "error");
        return;
      }
      let finalText = res.text;
      const needsMedia = attachCropImage || /图|表|如下|所示|curve|diagram/i.test(finalText);
      const mediaItems: Array<{ placeholder: string; blob: Blob; filename: string }> = [];
      if (needsMedia) {
        const placeholder = "__LV_CROP_MEDIA_0__";
        mediaItems.push({ placeholder, blob, filename: `pdf-crop-p${pageNum}-${Date.now()}.png` });
        finalText = `${finalText.trim()}\n![PDF第${pageNum}页题图](${placeholder})`;
      }
      pdfCropOpen = false;
      pushImportSeed({
        subTab: "standard",
        ocrSegment: {
          text: finalText,
          sourceName: `${pdfCropFile?.name || "PDF截题"} (P.${pageNum})`,
          mediaItems,
        },
      });
      view = "import";
    }
</script>

<svelte:window onkeydown={onKeydown} onclick={(e) => { onRichTextClick(e); onWindowClick(e); }} onauxclick={onRichTextClick} ondragover={(e) => { if (tabRoot?.contains(e.target as Node)) e.preventDefault(); }} ondrop={onDrop} />

<div class="fn__flex-1 lv-exam-tab" class:lv-keyboard-open={keyboardOpen} bind:this={tabRoot} role="region" aria-label={t("tab.practice")} onpointerdown={() => resumePausedPracticeClocks()} onkeydown={() => resumePausedPracticeClocks()} onfocusin={() => resumePausedPracticeClocks()}>
  <!-- 移动端顶部关闭按钮由 PracticeTopBar 承载：class="lv-mobile-close-btn" -->
  <PracticeTopBar
    {view}
    {sessionDone}
    {railOpen}
    {bankName}
    {t}
    {app}
    {offline}
    {plan}
    {examProfileList}
    {planTrace}
    {planTime}
    {checkinStreak}
    {banks}
    bind:activeBankId
    {hasBank}
    {importBusy}
    {mSaving}
    aiMutationBusy={false}
    {session}
    {reciteDone}
    {reciteQueue}
    bind:menuBtn
    onopenRail={() => railOpen = true}
    onopenPalette={() => paletteOpen = true}
    onbankSwitch={onBankSwitch}
    onopenBankHub={() => { switchView("banks"); }}
    oncloseMobile={() => { lvLaunchpad.haptic(8); void plugin?.closeMobileDialog?.(); }}
  />
  <div class="lv-shell" class:lv-shell-focus={(view === "session" && !sessionDone) || (view === "recite" && !reciteDone)} class:lv-shell-tasknav-hidden={(view === "session" && !sessionDone) || (view === "recite" && !reciteDone)}>
    <Rail active="practice" taskactive={view === "wrongbook" ? "wrong" : (view === "banks" || view === "browse" || view === "marketplace" ? "bank" : view === "manual" || view === "siyuan" || view === "import" || view === "ai" || view === "materials" ? "create" : "today")} tasknavhidden={view === "session" && !sessionDone || view === "recite" && !reciteDone} ontasknavigate={onTaskNav} {plugin} items={railItems} wrongBadge={wrongList.length ? String(wrongList.length) : undefined} open={railOpen} onclose={closeRail}
      project={{ name: bankName || t("guard.title"), kicker: t("rail.projectKicker") }} onproject={() => switchView("entry")}
      onquickcreate={() => { switchView("manual"); }} />
    <div class="lv-main" style={viewportBottomPad > 0 ? `padding-bottom: calc(${viewportBottomPad + 16}px + env(safe-area-inset-bottom, 0px));` : undefined}>
  {#if errorMsg && errorMsg !== t("state.emptyBank") && view !== "session"}
    <div class="lv-pad" style="padding-bottom:0"><div class="lv-error" role="alert">{errorMsg}</div></div>
  {/if}
  {#if app?.lastKernelError && view !== "session"}
    <div class="lv-pad" style="padding-top:0;padding-bottom:0">
      <div class="lv-muted" role="status" style="overflow-wrap:anywhere">{app.kernelRecoveryHint()}</div>
    </div>
  {/if}
  {#if app?.storageReadonly && view !== "session"}
    <div class="lv-pad" style="padding-top:0;padding-bottom:0">
      <div class="lv-error" role="alert" style="overflow-wrap:anywhere">
        {t("e2.practice.storageReadonlyPrefix", "数据读取失败，已暂停写入以保护原有内容（")}{[...app.storageReadErrors.keys()].slice(0, 3).join(t("e2.practice.listSeparatorCn", "、"))}{t("e2.practice.storageReadonlySuffix", "）。请重载思源后重试。")}
      </div>
    </div>
  {/if}
  {#if app?.attempts?.shardReadStatus?.failedShards && view !== "session"}
    <div class="lv-pad" style="padding-top:0;padding-bottom:0">
      <details class="lv-attempt-shard-issues" data-testid="attempt-shard-issues" role="status" aria-live="polite">
        <summary>
          <Icon name="alert-triangle" size={13} />
          <span>{t("e2.practice.shardIssuesSummary").replace("{n}", String(app.attempts.shardReadStatus.failedShards))}</span>
        </summary>
        <p class="lv-muted" style="margin:6px 0 0">{t("e2.practice.shardIssuesHint")}</p>
        <ul>
          {#each app.attempts.shardReadStatus.readErrors as item (`${item.key}|${item.phase}|${item.message}`)}
            <li><code>{item.key}</code> <span class="lv-muted">[{item.phase}]</span> {item.message}</li>
          {/each}
        </ul>
      </details>
    </div>
  {/if}
  {#if loading || !app}
    <div class="lv-pad" role="status" aria-live="polite" aria-busy="true">
      <p class="lv-muted">{!app ? (t("state.initializing") || "正在初始化小驴考试，请稍候…") : t("entry.loadingQuestions", "正在读取题目，请稍候…")}</p>
      <div class="lv-skeleton" aria-hidden="true"></div>
    </div>
  {:else if errorMsg === t("state.emptyBank") && (view === "entry" || view === "browse")}
    <!-- 空题库走居中空态（原型 .empty），其余错误保留语义横幅 -->
    <div class="lv-pad">
      {#if errorMsg === t("state.emptyBank")}
        <div class="lv-empty">
          <div class="lv-empty-icon"><Icon name="file" size={30} /></div>
          <b>{t("state.emptyBank")}</b>
          <div class="lv-row" style="justify-content:center;margin-top:18px">
            <button class="lv-btn lv-btn--primary" onclick={() => { errorMsg = ""; view = "import"; }}><Icon name="import" size={15} /> {t("import.title")}</button>
            <button class="lv-btn" onclick={() => { errorMsg = ""; view = "manual"; }}><Icon name="pencil" size={15} /> {t("entry.manual")}</button>
            <button class="lv-btn lv-btn--ghost" onclick={() => { errorMsg = ""; view = "ai"; }}><Icon name="sparkles" size={15} /> {t("ai.title")}</button>
          </div>
        </div>
      {:else}
        <div class="lv-error">{errorMsg}</div>
      {/if}
    </div>
  {:else if view === "entry"}
    <EntryStudioView
      {hasBank}
      {creating}
      {offline}
      {creatingSample}
      {SAMPLE_QUESTION_COUNT}
      {bankCreateError}
      bind:newBankName
      {session}
      {resumeBusy}
      {exitBusy}
      {resumeError}
      {onboarding}
      {practiceQuestions}
      {questionsError}
      {questionsLoaded}
      {bankCategory}
      {bankName}
      bind:sampleNotice
      {loading}
      {syncDocsBusy}
      {banks}
      {plan}
      {criticalForgettingKps}
      {planTime}
      {todayQueue}
      {weekAttemptTotal}
      {weekTrend}
      {weekAttemptMax}
      {goalPct}
      {todayDone}
      {dailyGoalN}
      {streakDays}
      {wrongList}
      {cramCount}
      {favoriteCount}
      bind:expKp
      {expKpRoots}
      bind:expReason
      bind:expDays
      bind:bankFileInput
      {t}
      {planReasonText}
      {weekDayLabel}
      oncreateSampleBank={(kind) => void createSampleBank(kind)}
      oncreateBank={() => void createBank()}
      ondownloadTemplate={() => void downloadTemplate()}
      oncreateAndImport={async () => { if (await createBank()) view = "import"; }}
      onResume={() => void resume()}
      ondiscardSession={() => { void discardSessionWithConfirm(); }}
      {reciteQueue}
      {reciteCursor}
      {reciteDone}
      {reciteDiscardBusy}
      onResumeRecite={() => resumeRecite()}
      ondiscardRecite={() => { void discardRecite(); }}
      onstartDrill={(mode) => void startDrill(mode)}
      onopenReport={() => plugin.openReport?.()}
      onopenMock={() => plugin.openMock?.()}
      onskipOnboarding={() => { onboardingDismissed = true; writeLocal("lv-exam-onboarded", "1"); }}
      onretryEntryLoad={() => void retryEntryLoad()}
      onnavView={(v, subTab) => {
        if (subTab) importSubTabInitial = subTab as any;
        switchView(v);
        if (v === "browse") void loadQuestions();
      }}
      onopenBankHub={() => { switchView("banks"); }}
      onswitchToNonEmptyBank={() => void switchToNonEmptyBank()}
      {bankQuestionCounts}
      {activeBankId}
      onrescueEbbinghausNow={rescueEbbinghausNow}
      onrescueEbbinghausRecite={rescueEbbinghausRecite}
      onstartToday={() => void startToday()}
      oncopyTodayReport={copyTodayReportMarkdown}
      onstartRecite={() => startRecite()}
      oncopyChallengeCode={copyChallengeCode}
      onimportChallengeCode={importChallengeCode}
      onsyncBankDocs={() => void syncBankDocs()}
      onexportBank={() => void exportBank()}
      onimportBank={(e) => void importBank(e)}
      onexportWrong={exportWrong}
      onloadMaterials={() => {}}
      {lastSyncedDocs}
      onopenInSiYuan={(rid, bid, opt) => openInSiYuan(rid, bid, opt)}
    />
  {:else if view === "banks"}
    <ChunkHostMount t={t}
      chunkName="bank-manager"
      title="题库管理"
      loadingText="正在按需加载题库管理与统计面板…"
      onback={() => (view = "entry")}
      chunkProps={{
        banks,
        activeBankId,
        bankMetrics,
        metricsRefreshing,
        creating,
        offline,
        readLocal,
        writeLocal,
        t,
        onenterBank: async (id) => {
          if (id !== activeBankId) {
            activeBankId = id;
            await onBankSwitch();
          } else if (!questionsLoaded) {
            await loadQuestions();
          }
          switchView("browse");
        },
        oncreateBank: async (name, category, goImport) => {
          const ok = await createBank(name, category);
          if (ok && goImport) switchView("import");
          return ok;
        },
        oncreateSampleBank: (kind) => void createSampleBank(kind),
        onrenameBank: async (id, newName) => {
          if (!app) return;
          try {
            await app.renameBank(id, newName);
            banks = app.listBanks();
            showMessage("题库名称已更新 ✓", 2500, "info");
          } catch (e) {
            showMessage(String(e instanceof Error ? e.message : e), 3500, "error");
          }
        },
        onsetBankCategory: setBankCategory,
        onsyncBankToDoc: syncBankToDoc,
        onremoveBank: removeActiveBank,
        onimportToBank: async (id) => {
          if (id && id !== activeBankId) {
            activeBankId = id;
            await onBankSwitch();
          }
          switchView("import");
        },
        onopenMarketplace: () => {
          marketplaceReturnView = "banks";
          switchView("marketplace");
        },
        onrefreshMetrics: () => void refreshBankCounts(true),
      }}
    />
  {:else if view === "session" && session}
    <PracticeSessionView
      {session}
      {sessionDone}
      {curQ}
      {curProgress}
      {questions}
      {questionMap}
      {curSpec}
      {stemHtml}
      {materialHtml}
      {materialContext}
      {groupContext}
      bind:materialExpanded
      bind:selected
      {feedback}
      {currentDraft}
      {blankParts}
      bind:hideOptions
      bind:recallDraft
      {currentRubric}
      {currentRubricDrifted}
      {rubricScore}
      bind:rubricRatings
      bind:rubricSaved
      {rubricSaveBusy}
      {rubricEvalResult}
      {recordedRubricSnapshot}
      {DEFAULT_RUBRIC_LEVELS}
      bind:confidenceSel
      {qElapsedS}
      {qTimeoutS}
      bind:savedReason
      {canSubmitAnswer}
      {explainBusy}
      {explainText}
      {explainDraft}
      {explainError}
      {explainQid}
      {explainSavedQid}
      {explainSaveBusy}
      {explainSaveError}
      {explainSaveErrorQid}
      bind:explainFollowUp
      bind:explainCollapsed
      bind:leakPending
      bind:reasonPromptQid
      {curQStats}
      bind:scratchpadOpen
      bind:scratchpadMode
      {currentScratchpadText}
      bind:groupBatchModal
      {speechEvalEnabled}
      {speechEvalResult}
      {speechRecording}
      {reciteToggle}
      bind:speedDrillEnabled
      bind:autoNextOnCorrect
      {autoNextPending}
      {autoNextRemainingS}
      oncancelAutoNext={clearAutoNext}
      bind:shuffleOptions
      {pureListen}
      bind:soundEnabled
      bind:hotkeysHelpOpen
      bind:ttsSlowRate
      {studyFontSize}
      bind:shortLinedPaper
      bind:paperGridModalOpen
      {cardResult}
      {favBusy}
      {exitBusy}
      {streakDays}
      {kpBreakdown}
      {cbmSettle}
      {weakRank}
      {weakDrillBusy}
      {checkinStatus}
      {checkinNote}
      {settleMode}
      bind:reviewOpen
      {reflections}
      {misdiagnosisBusy}
      {misdiagnosisText}
      {helpShown}
      {trails}
      {actionBusy}
      {actionNote}
      {t}
      {queueSemantics}
      {writeBackReceipt}
      {ttsSupported}
      {renderInlineText}
      {isChoiceQuestion}
      {escapeHtml}
      {formatMaterialGroupHeader}
      {hintButtonLabel}
      onexitSession={exitSession}
      ontoggleReview={() => { reviewOpen = !reviewOpen; if (reviewOpen) void loadReflections(); }}
      onsameKpSession={sameKpSession}
      onweakSpotDrill={() => void weakSpotDrill()}
      onwrongsToCard={wrongsToCard}
      onpushCbmToCards={() => void pushCbmToCards()}
      {cbmPushCardsBusy}
      onwrongsToActions={wrongsToActions}
      onopenReport={() => plugin.openReport?.()}
      onstartNextDrill={() => void startDrill("quick")}
      oneditReflection={(qid) => void editReflection(qid)}
      onrunMisdiagnosis={(a) => void runMisdiagnosis(a)}
      oncancelMisdiagnosis={cancelMisdiagnosis}
      onadoptMisdiagnosis={(qid) => void adoptMisdiagnosis(qid)}
      onttsSpeak={handleTtsSpeak}
      ontoggleTtsSlow={() => { ttsSlowRate = !ttsSlowRate; writeLocal("lv-exam/tts-slow", ttsSlowRate ? "1" : "0"); }}
      oncycleStudyFontSize={cycleStudyFontSize}
      onstartSpeech={(target, lang) => startSpeechRecognition(target, lang)}
      ontoggleRecite={toggleRecite}
      ontogglePureListen={togglePureListen}
      ontoggleFavCurrent={() => void toggleFavCurrent()}
      ontoggleUserTag={(tag) => void toggleUserTag(tag)}
      ontoggleScratchpad={() => (scratchpadOpen = !scratchpadOpen)}
      onscratchpadModeChange={(m) => { scratchpadMode = m; persistSessionScratchpad(); }}
      onscratchpadInput={onScratchpadInput}
      onclearScratchpad={clearScratchpad}
      oncopyScratchpad={copyScratchpad}
      oncloseScratchpad={() => (scratchpadOpen = false)}
      ongroupBatchContinue={() => { groupBatchModal = null; nextQuestion(); }}
      ontoggleMaterialExpand={() => { materialExpanded = !materialExpanded; if (materialExpanded && !feedback && session?.current) addExposure(session.current.id, "material"); }}
      onjumpSibling={jumpToSibling}
      ondismissSpeechEval={() => (speechEvalResult = null)}
      ontoggleHideOptions={() => { hideOptions = !hideOptions; if (hideOptions) recallDraft = ""; }}
      onrecallDraftInput={(val) => { recallDraft = val; }}
      onrevealOptions={() => { if (curQ && session) { session.markRecalled(curQ.id); void app?.saveSession().catch(() => undefined); } hideOptions = false; }}
      onpickChoice={pickPracticeChoice}
      ondraftInput={(val) => { draftLive = val; if (curQ) { session.setDraft(curQ.id, draftLive); scheduleDebouncedDraftSave(); } }}
      ondraftChange={(val) => { if (curQ) trailInput(curQ.id, val); }}
      onsetBlank={(idx, val) => setBlank(idx, val)}
      onblankChange={() => { if (curQ) trailInput(curQ.id, joinBlanks(blankParts)); }}
      ontoggleLinedPaper={() => { shortLinedPaper = !shortLinedPaper; writeLocal("lv-exam/lined-paper", shortLinedPaper ? "1" : "0"); }}
      ontogglePaperGridModal={() => (paperGridModalOpen = !paperGridModalOpen)}
      onundoRecentSubmit={undoRecentSubmit}
      onautoAlignRubric={autoAlignRubric}
      onrubricRatingChange={(critId, lvl) => { rubricRatings = { ...rubricRatings, [critId]: lvl }; rubricSaved = false; }}
      onrecordRubricAssessment={() => void recordRubricAssessment()}
      onexportRubricCsv={exportCurrentRubricCsv}
      onsaveWrongReason={async (r) => {
        if (curQ && app) {
          try {
            await app.saveWrongReason(curQ.id, r as any);
            savedReason = r;
            showMessage(`已记录错因：${t("reason." + r)}`, 2000, "info");
          } catch (e) {
            showMessage(`错因保存失败：${String(e instanceof Error ? e.message : e)}`, 3500, "error");
          }
        }
      }}
      onconfidenceSelect={(c) => { confidenceSel = c; }}
      onsubmitAnswer={submitAnswer}
      onrequestHint={requestHint}
      onrevealStageHint={() => { if (curQ && !feedback) addExposure(curQ.id, "hint"); }}
      onnextQuestion={nextQuestion}
      ondrillVariant={() => { if (curQ) void drillVariantFor(curQ); }}
      ontraceMother={() => { if (curQ) void traceMotherQuestion(curQ); }}
      ondiagnosePrereqs={(q) => handleDiagnosePrereqs(q)}
      ontoCard={toCard}
      onopenInSiYuan={(rid, bid) => openInSiYuan(rid, bid)}
      onexplainCurrent={(m) => explainCurrent(m)}
      onviewLeakedHint={viewLeakedHint}
      ondismissLeakedHint={() => (leakPending = null)}
      onsaveExplain={saveExplain}
      onsendFollowUp={sendFollowUp}
      onsetEditReason={(qid, r) => setEditReason(qid, r)}
      ondismissReasonPrompt={() => (reasonPromptQid = "")}
      ontouchStart={onTouchStart}
      ontouchEnd={onTouchEnd}
      onopenSessionSheet={() => (sessionSheetOpen = !sessionSheetOpen)}
      onopenSocraticModal={() => (socraticModalOpen = true)}
      oncloseExplain={closeExplain}
      oncancelExplain={cancelExplain}
      explainMode={socraticMode}
      {blindFlashMode}
      {blindFlashRevealed}
      onrevealBlindFlash={() => { blindFlashRevealed = true; }}
      onrateBlindFlash={(remembered) => rateBlindFlash(remembered)}
    />
  {:else if view === "recite"}
    <ChunkHostMount t={t}
      chunkName="recite"
      title="背诵工坊"
      loadingText="正在按需加载背诵工坊…"
      onback={() => { void exitRecite(); }}
      chunkProps={{
        reciteQueue,
        reciteCursor,
        reciteRevealed,
        reciteDone,
        reciteRatings,
        reciteAutoTts,
        ttsSlowRate,
        studyFontSize,
        speechEvalEnabled,
        speechRecording,
        speechEvalResult,
        reciteMaterial,
        stemHtml,
        reciteHint,
        reciteSaving,
        reciteOutcome,
        reciteError,
        t,
        renderInlineText,
        ttsSupported,
        onexit: exitRecite,
        oncycleStudyFontSize: cycleStudyFontSize,
        onstartSpeech: (target, lang) => startSpeechRecognition(target, lang),
        onjumpSource: (e) => jumpToSource(e),
        onttsSpeak: handleTtsSpeak,
        onretryForgot: retryForgotRecite,
        onforgotToCard: reciteForgotToCard,
        onforgotToActions: reciteForgotToActions,
        onopenReport: () => plugin.openReport?.(),
        onstartNextRecite: () => startRecite(),
        onreveal: revealRecite,
        onrateSelf: (r) => void rateSelf(r),
        ondismissSpeechEval: () => { speechEvalResult = null; },
        ontoggleAutoTts: () => { reciteAutoTts = !reciteAutoTts; writeLocal("lv-exam/recite-auto-tts", reciteAutoTts ? "1" : "0"); },
        ontoggleTtsSlow: () => { ttsSlowRate = !ttsSlowRate; writeLocal("lv-exam/tts-slow", ttsSlowRate ? "1" : "0"); },
        ontoggleHint: () => { reciteHint = reciteHint === 0 ? (reciteQueue[reciteCursor]?.kp ? 1 : 2) : reciteHint === 1 && reciteQueue[reciteCursor]?.analysis ? 2 : 1; },
      }}
    />
  {:else if view === "wrongbook"}
    <ChunkHostMount t={t}
      chunkName="wrongbook"
      title="错题本"
      loadingText="正在按需加载错题本与跨日阶梯看板…"
      onback={() => { view = "entry"; }}
      chunkProps={{
        activeBankId,
        wrongList,
        eliminatedCount,
        clearPct,
        streakDays,
        reasonCounts,
        wbTab,
        onwbTabChange: (v: WbTab) => { wbTab = v; },
        wbReasonFilter,
        onwbReasonFilterChange: (v: WbReasonFilter) => { wbReasonFilter = v; },
        wbFilterStubborn,
        onwbFilterStubbornChange: (v: boolean) => { wbFilterStubborn = v; },
        wbLadderFilter,
        onwbLadderFilterChange: (v: string) => { wbLadderFilter = v; },
        wbKpOptions,
        wbKpFilter,
        onwbKpFilterChange: (v: string) => { wbKpFilter = v; },
        wbTagOptions,
        wbTagFilter,
        onwbTagFilterChange: (v: string) => { wbTagFilter = v; },
        wbDocOptions,
        wbDocFilter,
        onwbDocFilterChange: (v: string) => { wbDocFilter = v; },
        wbSortMode,
        onwbSortModeChange: (v: WbSortMode) => { wbSortMode = v; },
        ontracebackBlock: tracebackBlock,
        onvariantPromoted: () => { dataRev++; },
        filteredWrongQueue,
        shownWrongQueue,
        wbQueueHasMore,
        onloadMoreWbQueue: () => (wbQueueLimit += 20),
        archivedWrongList,
        eliminatedWrongList,
        cbmHighrisk,
        cbmFragile,
        cbmHighriskQids,
        wrongQueue,
        effectiveEliminateStreak,
        printWrongBusy,
        cheatSheetBusy,
        hasCardsPlugin,
        wrongBusyId,
        cramCount,
        bulkMasterBusy,
        questionMap,
        app,
        t,
        reasonOf,
        isStubbornWrong,
        getStubbornRemediation,
        onstartDrill: (m) => void startDrill(m),
        onbackToEntry: () => { view = "entry"; },
        onprintWrongSheet: (k) => void printWrongSheet(k),
        onexportCheatSheet: exportCheatSheet,
        onsaveWrongbookAsDoc: saveWrongbookAsDoc,
        onsyncWrongbookToCards: () => void syncWrongbookToCards(),
        onmanageStubbornToCards: () => void manageStubbornToCards(),
        onlaunchWrongbookMockExam: () => void launchWrongbookMockExam(),
        onstartFilteredWrongDrill: () => void startFilteredWrongDrill(),
        onstartWrongFor: (qid) => void startWrongFor(qid),
        onsyncSingleWrongToCard: (qid) => void syncSingleWrongToCard(qid),
        ontraceMotherQuestion: (q) => void traceMotherQuestion(q),
        ondrillVariantFor: (q) => void drillVariantFor(q),
        onsnoozeWrong: (qid, days) => void snoozeWrong(qid, days),
        onarchiveWrong: (qid) => void archiveWrong(qid),
        onstartSameKpFor: (qid) => void startSameKpFor(qid),
        onmasterWrong: (qid) => void masterWrong(qid),
        onrestoreWrongToActive: (qid) => void restoreWrongToActive(qid),
        onunarchiveWrong: (qid) => void unarchiveWrong(qid),
        onmasterAllWrong: () => void masterAllWrong(),
        onbrowseWrongFilter: () => { filterWrong = true; view = "browse"; void loadQuestions(); },
        onchangeWbSortMode: (val) => writeLocal("lv-exam/wrong-sort", val),
        onstartCbmDrill: (k) => void startCbmDrill(k),
        onstartCustomDrill: (qids) => void startCustomDrill(qids),
        onstartBlindFlashDrill: (qids) => void startCustomDrill(qids, { blindFlashMode: true }),
        onopenInSiYuan: (rid, bid, opt) => openInSiYuan(rid, bid, opt),
        ondiagnosePrereqs: (q) => handleDiagnosePrereqs(q),
        oneditReflection: (qid) => void editReflection(qid),
        reflections,
        lastSavedWrongbookDoc,
      }}
    />
  {:else if view === "manual"}
    <ManualStudioView
      existingQuestions={questions}
      bind:pinAttributes
      bind:mType
      bind:mStem
      bind:mOptions
      bind:mAnswer
      bind:mAnalysis
      bind:mExpansion
      bind:mKp
      bind:mSecondaryKps
      bind:mPrerequisites
      bind:mSource
      bind:mGroup
      bind:mSpecOpen
      bind:mSpecUnit
      bind:mSpecAbsTol
      bind:mSpecRelPct
      bind:mSpecAltUnits
      bind:mSpecOrderIndependent
      bind:mRubricOpen
      bind:mRubricText
      {authorRubricPreview}
      bind:mStatus
      bind:mStudyLang
      bind:mStudyPhonetic
      {mSaving}
      {mSaved}
      {manualErrorMsg}
      {manualErrorField}
      bind:manualSymbolTab
      {draftRestored}
      bind:ocrModalOpen
      bind:ocrInputText
      {ocrUploadBusy}
      {manualImageBusy}
      {lastPastedManualImage}
      onrunOcrOnLastImage={() => { if (lastPastedManualImage) void handleOcrImageFile(lastPastedManualImage.file, lastPastedManualImage.assetPath); }}
      ondismissLastImage={() => { lastPastedManualImage = null; }}
      {t}
      {sanitizeRichHtml}
      {renderMathInText}
      {renderMathDiagramsInText}
      {removeChoiceOption}
      onback={() => view = "entry"}
      onchangeView={(v) => { switchView(v); }}
      onmanualPaste={onManualPaste}
      onopenOcrModal={openOcrModal}
      onnormalizeFormulas={normalizeManualFormulas}
      oninsertMathSnippet={insertMathSnippet}
      onapplyOcrFill={applyOcrFill}
      onfileInputChange={onFileInputChange}
      oncancelOcr={cancelOcrImageUpload}
      onswitchManualType={(tt) => void switchManualType(tt)}
      onclearManualValidation={clearManualValidation}
      onsetCorrectOption={(i) => setCorrectOption(i)}
      onsaveManual={(st, opts) => saveManual(st, opts)}
      onoverwriteQuestion={overwriteNearDuplicateFromManual}
      onshowMessage={showMessage}
      onblankManualDraft={blankManualDraft}
      onshowChartMessage={() => showMessage("已在题干插入图表模板", 2500, "info")}
      bind:mSourceBlockId
      onopenInSiYuan={(rid, bid, opt) => openInSiYuan(rid, bid, opt)}
      onsearchSiyuanDocs={async (q) => app && q.trim() ? await searchSiyuanDocCandidates(app, q.trim()) : []}
      onOpenPdfCrop={openPdfCropModal}
    />
    <!-- 图片遮挡填图可视化编辑器：拖拽框选 → 填答案 → 裂变同族题（遮挡题唯一创作入口） -->
    <div class="lv-row" style="margin:8px 0 0">
      <button class="lv-btn sm lv-btn--ghost" aria-expanded={occlusionOpen} onclick={() => (occlusionOpen = !occlusionOpen)}
        title="在配图上框选区域生成图片遮挡填图题（Anki Image Occlusion 规范，支持 A4 打印脱敏）">
        <Icon name="layers" size={13} />
        <span>{occlusionOpen ? "收起遮挡图编辑器" : "遮挡图出题（框选配图区域）"}</span>
        <Icon name={occlusionOpen ? "arrow-down" : "chev-right"} size={11} />
      </button>
    </div>
    {#if occlusionOpen}
      <OcclusionEditor {t} kp={mKp} source={mSource} oncreate={(qs) => void saveOcclusionQuestions(qs)} />
    {/if}
  {:else if view === "ai"}
    <ChunkHostMount t={t}
      chunkName="studio-ai"
      title="AI 智能出题工坊"
      loadingText="正在按需加载 AI 智能出题工坊与候选审校台…"
      onback={() => (view = "entry")}
      chunkProps={{
        app,
        plugin,
        hasBank,
        activeBankId,
        banks,
        offline,
        questionsCount: questions.length,
        existingQuestions: questions,
        aiTaskLog,
        seedPayload: aiSeedPayload,
        readLocal,
        writeLocal,
        t,
        showMessage,
        onback: () => (view = "entry"),
        onchangeView: (v: "manual" | "siyuan" | "materials" | "import" | "ai") => switchView(v),
        onQuestionsApproved: async (minCount: number) => {
          await refreshQuestionsAfterWrite(minCount);
        },
      }}
    />
  {:else if view === "materials"}
    <ChunkHostMount t={t}
      chunkName="studio-materials"
      title="学习资料库"
      loadingText="正在按需加载学习资料管理与笔记联动模块…"
      onback={() => (view = "entry")}
      chunkProps={{
        app,
        offline,
        t,
        showMessage,
        onback: () => (view = "entry"),
        onchangeView: (v: "manual" | "siyuan" | "materials" | "import" | "ai") => switchView(v),
        onbridgedToManual: (payload: { source: string; stem?: string; toast: string }) => {
          mSource = payload.source;
          if (payload.stem) mStem = payload.stem;
          view = "manual";
          showMessage(payload.toast, 2800, "info");
        },
        onbridgedToAi: (payload: { content: string; origin: string; material: any; meta: any; toast: string }) => {
          pushAiSeed({
            source: payload.content,
            origin: payload.origin,
            sourceBlockId: "",
            sourceMaterial: payload.material,
            segmentMeta: payload.meta,
          });
          view = "ai";
          showMessage(payload.toast, 4200, "info");
        },
      }}
    />
  {:else if view === "browse"}
    <BrowseStudioView
      bind:searchText
      bind:filterType
      bind:filterStatus
      bind:filterSource
      bind:filterDays
      {sourceOptions}
      bind:filterWrong
      bind:filterDispute
      bind:filterHelp
      bind:favOnly
      bind:filterUserTag
      {smartViews}
      bind:selectedView
      {smartViewBusy}
      {smartViewLoadBusy}
      {smartViewLoadFailed}
      {smartViewError}
      {activeBankId}
      bankName={bankName || "题库试题"}
      {shownQuestions}
      {questions}
      {sectionOpen}
      bind:batchMode
      bind:selectedIds
      bind:moreOpen
      bind:kpOpen
      bind:healthOpen
      bind:errataOpen
      bind:paperOpen
      bind:sectionSel
      {sectionLabel}
      bind:moreRoot
      bind:morePop
      {app}
      {showMessage}
      {questionMap}
      {sectionBusy}
      {sectionTree}
      {kpData}
      bind:kpMergeFrom
      bind:kpMergeTo
      bind:kpMergePlan
      bind:kpFillKp
      bind:kpFillPlan
      {kpBusy}
      {kpNote}
      {sylDoc}
      {sylKpStats}
      bind:sylPublisher
      bind:sylYear
      bind:sylSource
      bind:sylText
      {sylPreviewRoots}
      {sylError}
      {sylNote}
      bind:paperText
      {paperPreview}
      {paperBusy}
      {paperNote}
      {errataBusy}
      {errataErrors}
      {errataPlan}
      {errataNote}
      {selectedCount}
      {batchCardBusy}
      bind:batchField
      bind:batchValue
      {batchBusy}
      {batchPreview}
      {batchUndoHere}
      {appliedChanges}
      {batchUndo}
      {batchNote}
      {health}
      {answerDist}
      {unreviewed}
      {coverage}
      bind:activeClusterIndex
      {mergeBusy}
      {orphanDiag}
      {filterOrphanKind}
      {batchList}
      {rollbackBusy}
      {questionsError}
      {filteredQuestions}
      {expandedId}
      {LIFECYCLE_LABELS}
      {isQuestionDisputed}
      activePeekQuestion={activePeekQuestion && activePeekQuestion.blockId ? activePeekQuestion as Question & { blockId: string } : null}
      bind:peekDrawerEl
      {backlinkCache}
      {currentPeekIndex}
      {hasPrevPeek}
      {hasNextPeek}
      {favBusy}
      {editingId}
      bind:editDraft
      bind:editSpecOpen
      bind:editSpecUnit
      bind:editSpecAbsTol
      bind:editSpecRelPct
      bind:editSpecAltUnits
      {editBusy}
      {offline}
      {editError}
      bind:peekHideAnswer
      {itemAnalysisOpenFor}
      {itemAnalysisReport}
      {revOpenFor}
      {revLoadingFor}
      {revRestoreKey}
      {revRestoreFailedKey}
      {revLoaded}
      {revLoadError}
      {revRestoreError}
      {revList}
      {disputeFormOpenFor}
      bind:disputeReason
      bind:disputeNote
      bind:disputeResolution
      {disputeBusy}
      {disputeError}
      {peekLifecycleBusy}
      {peekLifecycleError}
      {backlinkBusyFor}
      {backlinkError}
      {qrefView}
      {qrefActionError}
      {qrefBusyFor}
      bind:qrefFormFor
      bind:qrefMatId
      bind:qrefPage
      bind:qrefTime
      {qrefError}
      {receiptOpenFor}
      {receiptStored}
      {receiptCache}
      {receiptBusy}
      {receiptMisdiagnosis}
      {flashError}
      {flashBusy}
      bind:flashCandidates
      {t}
      {isStubbornWrong}
      {getStubbornRemediation}
      {isAttemptVersionDrifted}
      {removeChoiceOption}
      {summarizeLoad}
      {getQuestionLifecycle}
      {hasMore}
      onbrowseLimit200={() => (browseLimit = 30)}
      onapplyNamedView={(v) => void applyNamedView(v)}
      ondeleteNamedView={() => void deleteNamedView()}
      onsaveCurrentView={() => void saveCurrentView()}
      onloadSmartViews={() => void loadSmartViews()}
      onbackToEntry={() => { view = "entry"; }}
      onbackToBanks={() => { switchView("banks"); }}
      onstartFilteredFocusDrill={startFilteredFocusDrill}
      ontoggleSectionTree={() => void toggleSectionTree()}
      ontoggleBatchMode={() => { batchMode = !batchMode; if (!batchMode) selectedIds = {}; }}
      ontoggleMore={() => toggleMore()}
      onexportBankCsv={exportBankCsv}
      onprintQuestionSheet={printQuestionSheet}
      onprintAnswerSheet={printAnswerSheet}
      onprintAnswerCard={printAnswerCard}
      onprintFilteredByFormat={(f) => void printFilteredByFormat(f)}
      onexportItemQualityReport={() => void executeBankExportAction("quality_report", app, activeBankId, bankName, showMessage, t)}
      onexportGiftFormat={() => void executeBankExportAction("gift", app, activeBankId, bankName, showMessage, t)}
      onexportAnkiFormat={() => void executeBankExportAction("anki", app, activeBankId, bankName, showMessage, t)}
      onexportMdDocFormat={() => void executeBankExportAction("mddoc", app, activeBankId, bankName, showMessage, t)}
      onexportLvCardsPackage={async () => {
        const { exportLvCardsPackageFile } = await import("./services/bankExportService");
        await exportLvCardsPackageFile(bankName, activeBankId, questions, showMessage, t);
      }}
      onexportQCardsJson={async () => {
        const { exportQCardsJsonFile } = await import("./services/bankExportService");
        await exportQCardsJsonFile(bankName, questions, showMessage, t);
      }}
      onclearSectionSel={() => { sectionSel = null; }}
      onsearchKp={(kp) => setSearch(kp)}
      onpreviewKpMerge={previewKpMerge}
      onpreviewKpFill={previewKpFill}
      onapplyKpPlan={(plan) => void applyKpPlan(plan)}
      ondownloadSyllabusGaps={downloadSyllabusGaps}
      onexportSyllabusAudit={() => void executeBankExportAction("syllabus_audit", app, activeBankId, bankName, showMessage, t)}
      onpreviewSyllabus={previewSyllabus}
      onimportSyllabus={() => void importSyllabus()}
      onapplyTaxonomyPreset={async () => {
        if (!app) return;
        try {
          const res = await app.applyTaxonomyPreset();
          dataRev++;
          sylNote = `已成功载入国家新课标学科图谱大纲（${res.roots.length} 个领域，${res.relations.length} 条先修拓扑边）✓`;
          showMessage(sylNote, 3000, "info");
        } catch (e) {
          sylError = String(e instanceof Error ? e.message : e);
          showMessage(sylError, 3500, "error");
        }
      }}
      onapplyPaperRecall={() => void applyPaperRecall()}
      onexportErrataTemplate={exportErrataTemplate}
      onerrataFile={onErrataFile}
      onapplyErrata={() => void applyErrata()}
      onselectAllCurrentPage={selectAllCurrentPage}
      onclearSelection={clearSelection}
      onbatchConvertToCards={() => void batchConvertToCards()}
      onprintSelectedQuestions={(f) => void printSelectedQuestions(f)}
      onapplyBatch={(isUndo) => applyBatch(isUndo)}
      onpreviewBatch={previewBatch}
      ontoggleCluster={(idx) => toggleCluster(idx)}
      onmergeClusterToTarget={(q, ids) => mergeClusterToTarget(q, ids)}
      ondrillOrphanKind={(k) => drillOrphanKind(k)}
      ondownloadHealthCsv={downloadHealthCsv}
      onundoBatch={(batch) => undoBatch(batch)}
      onclearBrowseFilters={clearBrowseFilters}
      onclearOrphanFilter={clearOrphanFilter}
      ontoggleBrowseQuestion={(id) => toggleBrowseQuestion(id)}
      onclosePeekDrawer={closePeekDrawer}
      onpeekDrawerKeydown={onPeekDrawerKeydown}
      onprevPeek={prevPeekQuestion}
      onnextPeek={nextPeekQuestion}
      ontoggleFavQuestion={(q) => void toggleFavQuestion(q)}
      onopenInSiYuan={(rid, bid, opt) => {
        closePeekDrawer();
        openInSiYuan(rid, bid, opt);
      }}
      onttsSpeak={handleTtsSpeak}
      onsaveEdit={(q) => void saveEdit(q)}
      oncloseEditForm={closeEditForm}
      onsnoozeWrong={(qid, days) => void snoozeWrong(qid, days)}
      onarchiveWrong={(qid) => void archiveWrong(qid)}
      onunarchiveWrong={(qid) => void unarchiveWrong(qid)}
      ontoggleItemAnalysis={(q) => toggleItemAnalysis(q)}
      ondownloadItemAnalysisCsv={(rep) => downloadItemAnalysisCsv(rep)}
      ontoggleRevisions={(qid) => void toggleRevisions(qid)}
      onloadRevisions={(qid) => void loadRevisions(qid)}
      onrestoreRevision={(q, r) => void restoreRevision(q, r)}
      ondrillSingleQuestion={(q) => void drillSingleQuestion(q)}
      onopenEditForm={(q) => openEditForm(q)}
      oncloneToManualStudio={(q) => cloneToManualStudio(q)}
      ontoggleDisputeForm={(q) => toggleDisputeForm(q)}
      onchangePeekLifecycle={(q, st) => void changePeekLifecycle(q, st)}
      onloadBacklinks={(bid) => void loadBacklinks(bid)}
      onopenQref={(qid) => openQref(qid)}
      onstartQrefForm={(qid) => startQrefForm(qid)}
      onremoveQref={(qid) => void removeQref(qid)}
      onsaveQref={(qid) => void saveQref(qid)}
      ontoggleReceipts={(qid) => toggleReceipts(qid)}
      onrunReceiptMisdiagnosis={(q, e) => void runReceiptMisdiagnosis(q, e)}
      oncancelReceiptMisdiagnosis={cancelReceiptMisdiagnosis}
      onmakeFlashCandidates={(q) => void makeFlashCandidates(q)}
      oncancelFlashCandidates={cancelFlashCandidates}
      onconfirmFlashCards={(q) => void confirmFlashCards(q)}
      onstartSingleById={(qid) => void startSingleById(qid)}
      onsubmitResolveDispute={(q) => void submitResolveDispute(q)}
      onsubmitClearDispute={(q) => void submitClearDispute(q)}
      onsubmitFlagDispute={(q) => void submitFlagDispute(q)}
      onloadMore={() => (browseLimit += 30)}
    />
  {:else if view === "siyuan"}
    <SiyuanStudioView
      {hasBank}
      {banks}
      {siyuanDocBusy}
      {siyuanDocCandidates}
      bind:selectedDocIds
      {selectedDocCount}
      bind:docSearchQuery
      bind:importDocProfile
      {clozeModes}
      bind:clozeInputText
      {clozeImporting}
      {clozeParsedItems}
      bind:selectedTag
      bind:customTagInput
      {taggedBlocks}
      {tagSearchBusy}
      hasGleanPlugin={Boolean(getBridgeSafely("glean") || (typeof window !== "undefined" && (window as any).siyuanGlean))}
      gleanClipsList={gleanClips}
      gleanClipsLoading={gleanLoading}
      bind:selectedGleanIds
      {selectedGleanCount}
      {t}
      onback={() => view = hasBank ? "entry" : "entry"}
      onchangeView={(v) => { switchView(v); }}
      onDoSearchDocs={(q) => void doSearchDocs(q)}
      onBrowseRecentDocs={() => void browseRecentDocs()}
      onToggleSelectAllDocs={toggleSelectAllDocs}
      onImportSelectedDocs={importSelectedDocs}
      onImportAllSearchedDocs={importAllSearchedDocs}
      onPickAndImportSiyuanDoc={(id, title) => void pickAndImportSiyuanDoc(id, title)}
      onAiExtractDoc={(id, title) => void aiExtractSiyuanDoc(id, title)}
      onToggleClozeMode={(m) => toggleClozeMode(m)}
      onDoParseCloze={doParseCloze}
      onImportClozeQuestions={importClozeQuestions}
      onDoSearchTags={(tg) => void doSearchTags(tg)}
      onImportTagQuestions={(tg) => void doImportTagQuestions(tg)}
      onloadGleanClips={() => void loadGleanClips()}
      onextractSelectedGlean={() => void importSelectedGleanDocs()}
      ontoggleGleanId={(id) => { selectedGleanIds[id] = !selectedGleanIds[id]; selectedGleanIds = { ...selectedGleanIds }; }}
      ontoggleSelectAllGlean={toggleSelectAllGlean}
      onPickGleanClip={(c) => void pickAndImportSiyuanDoc(c.id, c.title)}
      onAiExtractGleanClip={(c) => void aiExtractSiyuanDoc(c.id, c.title)}
      {importBusy}
      importError={siyuanImportError}
      bind:importReport={siyuanImportReport}
      importPreviewBankId={siyuanImportPreviewBankId}
      {spotBusy}
      spotIds={siyuanSpotIds}
      spotHtml={siyuanSpotHtml}
      fixRow={siyuanFixRow}
      fixCells={siyuanFixCells}
      bind:fixText={siyuanFixText}
      fixNote={siyuanFixNote}
      {committing}
      trialConfirmed={siyuanTrialConfirmed}
      {trialBusy}
      {commitProgress}
      trialNote={siyuanTrialNote}
      importResult={siyuanImportResult}
      updateResult={siyuanUpdateResult}
      retryPool={siyuanRetryPool}
      {escapeHtml}
      onSpotCheckRender={() => void spotCheckRender()}
      onStartRowFix={(row) => startRowFix(row)}
      onApplyRowFix={(row) => void applyRowFix(row)}
      onCancelRowFix={() => cancelRowFix()}
      onDownloadErrorsCsv={() => exportImportErrorsCsv(siyuanImportReport)}
      onCommitImport={(qs) => void commitImport(qs, "siyuan")}
      onCancelCommit={() => { commitCancelRequested = true; }}
      onTrialImport5={(qs) => void trialImport5(qs, "siyuan")}
      onRetryMissing={() => void retryMissing()}
      onGoPractice={() => { view = "entry"; void loadQuestions(); }}
      onGoBrowse={() => { view = "browse"; void loadQuestions(); }}
    />
  {:else if view === "import"}
    <ChunkHostMount t={t}
      chunkName="studio-import"
      title="试题导入工坊"
      loadingText="正在按需加载 Excel / Word / PDF / OCR 批量导入工坊…"
      onback={() => (view = "entry")}
      chunkProps={{
        app,
        plugin,
        hasBank,
        activeBankId,
        bankName: bankName || "题库",
        banks,
        questions,
        offline,
        initialSubTab: importSubTabInitial,
        seedPayload: importSeedPayload,
        t,
        showMessage,
        onback: () => (view = "entry"),
        onchangeView: (v: "manual" | "siyuan" | "materials" | "import" | "ai") => switchView(v),
        onOpenPdfCrop: openPdfCropModal,
        onQuestionsChanged: async (opts?: { refreshBanks?: boolean }) => {
          if (opts?.refreshBanks && app) banks = app.listBanks();
          await refreshQuestionsAfterWrite(0);
        },
        onGoPractice: () => {
          view = "entry";
          void loadQuestions();
        },
        onGoBrowse: () => {
          view = "browse";
          void loadQuestions();
        },
        onAiExtractDoc: aiExtractSiyuanDoc,
      }}
    />
  {:else if view === "marketplace"}
    <ChunkHostMount t={t}
      chunkName="studio-market"
      title="题库集市"
      loadingText="正在按需加载精选公开题库集市与跨学科试题篮…"
      onback={() => switchView(marketplaceReturnView)}
      chunkProps={{
        app,
        banks,
        readLocal,
        writeLocal,
        showMessage,
        t,
        onback: () => switchView(marketplaceReturnView),
        onbankCreated: async (newId: string) => {
          activeBankId = newId;
          await onBankSwitch();
          if (app) banks = app.listBanks();
          view = "browse";
          void loadQuestions();
        },
        onstartCartDrillPrepared: async (targetBankId: string, qs: Question[], createdNewBank: boolean) => {
          if (createdNewBank && app) banks = app.listBanks();
          activeBankId = targetBankId;
          await onBankSwitch();
          const loaded = await loadQuestions();
          await safeStart(groupAdjacent(loaded.length ? loaded : qs), "quick", () => {
            enterSessionView();
            restoreQuestionControls();
            showMessage(`已就地开启跨学科试题篮精选特训（共 ${qs.length} 题）🚀`, 3200, "info");
          });
        },
        oncloneCartToBankPrepared: async (targetBankId: string, createdBankName: string, qs: Question[]) => {
          activeBankId = targetBankId;
          await onBankSwitch();
          if (app) banks = app.listBanks();
          view = "browse";
          void loadQuestions();
          showMessage(`已成功创建专属题库《${createdBankName}》（共 ${qs.length} 题）✓`, 3200, "info");
        },
      }}
    />
  {:else}
    <!-- 兜底防白屏自愈：若视图状态与数据失配，自动回退呈现安全导航 -->
    <div class="lv-pad">
      <div class="lv-empty">
        <div class="lv-empty-icon"><Icon name="book" size={32} /></div>
        <b>{t("e2.practice.viewRecoveredTitle", "视图状态已安全恢复")}</b>
        <p class="lv-muted" style="margin-top:6px;font-size:12.5px">{t("e2.practice.viewMismatchReset", "检测到练习状态失配，已为您自动重置至题库首页。")}</p>
        <div class="lv-row" style="justify-content:center;margin-top:14px">
          <button class="lv-btn lv-btn--primary" onclick={() => { view = "entry"; void loadQuestions(); }}>{t("e2.practice.backToBankHome", "返回题库主页")}</button>
        </div>
      </div>
    </div>
  {/if}
    </div>
    <Palette commands={paletteCommands} bind:open={paletteOpen} {t} />
    {#if view === "session" && session && !sessionDone}
      <div class="lv-session-floating-sheet" style="position:fixed;bottom:22px;right:22px;z-index:90">
        <button
          type="button"
          class="lv-achievement-pill"
          style="box-shadow:var(--lv-sh-pop);cursor:pointer;font-size:12px;padding:6px 14px;border-radius:var(--lv-radius-pill, 9999px)"
          onclick={() => (sessionSheetOpen = !sessionSheetOpen)}
          title="展开会话答题卡"
        >
          <Icon name="grid" size={13} />
          <span>{curProgress.done}/{curProgress.total} {t("e2.practice.questionUnit", "题")}</span>
        </button>
      </div>
    {/if}
    {#if view === "browse" && batchMode && selectedCount > 0}
      <BrowseBatchActionBar {t}
        {selectedCount}
        {batchCardBusy}
        kernelOnline={!!app?.kernelOnline}
        onclearSelection={clearSelection}
        onstartFocusDrill={startFilteredFocusDrill}
        onopenAssembleStudio={() => {
          const selected = questions.filter((q) => selectedIds[q.id]);
          if (selected.length) {
            tabAssembleQuestions = selected;
            tabAssembleOpen = true;
          } else {
            showMessage("请先勾选需要组卷排版的题目", 2000, "info");
          }
        }}
        onprintSelectedQuestions={(f) => void printSelectedQuestions(f)}
        onbatchConvertToCards={() => void batchConvertToCards()}
      />
    {/if}
    <SessionSheetModal
      open={sessionSheetOpen}
      {session}
      doneCount={curProgress.done}
      totalCount={curProgress.total}
      title={t("session.sheetTitle", "练习答题卡")}
      onclose={() => (sessionSheetOpen = false)}
      onjump={(i) => {
        session.jumpTo(i);
        sessionRev++;
        restoreQuestionControls();
        sessionSheetOpen = false;
      }}
    />
    <ShortcutsHelpModal t={t}
      open={hotkeysHelpOpen}
      version={manifest.version}
      title={t("hotkeys.title")}
      onclose={() => hotkeysHelpOpen = false}
    />
    <AdaptiveDiagnosisModal {t}
      {diagnosisModal}
      onclose={() => (diagnosisModal = null)}
      onstartQuickPractice={(qs, msg) => void startQuickPractice(qs, msg)}
    />
    {#if tabAssembleOpen}
      <ChunkHostMount t={t}
        chunkName="paper-assemble"
        title="专业组卷排版工坊"
        loadingText="正在按需加载 A4 组卷排版与打印工坊…"
        modalOverlay={true}
        onback={() => (tabAssembleOpen = false)}
        chunkProps={{
          open: tabAssembleOpen,
          bankName: bankName || "试题组卷",
          questions: tabAssembleQuestions,
          candidates: questions,
          onclose: () => (tabAssembleOpen = false),
          showMessage,
          t,
        }}
      />
    {/if}
    <SocraticGuidanceModal {t}
      bind:open={socraticModalOpen}
      q={session?.current ?? null}
      mode={socraticMode}
      busy={explainBusy}
      text={explainText}
      draft={explainDraft}
      error={explainError}
      history={session?.current ? (explainHistory[session.current.id] || []) : []}
      onclose={() => (socraticModalOpen = false)}
      oncancel={cancelExplain}
      onsendFollowUp={handleSocraticFollowUp}
      onsaveToNote={() => { void saveExplain(); }}
      saveBusy={explainSaveBusy}
      saved={Boolean(session?.current && explainSavedQid === session.current.id)}
    />
    <ImageZoomLightbox t={t}
      open={Boolean(zoomImageSrc)}
      src={zoomImageSrc}
      alt={zoomImageAlt}
      onclose={() => { zoomImageSrc = ""; zoomImageAlt = ""; }}
    />
    {#if pdfCropOpen}
      <ChunkHostMount t={t}
        chunkName="pdf-crop"
        title="PDF 框选截题工坊"
        loadingText="正在按需加载 PDF 可视化框选截题工具…"
        modalOverlay={true}
        onback={() => (pdfCropOpen = false)}
        chunkProps={{
          open: pdfCropOpen,
          file: pdfCropFile,
          fileName: pdfCropFile?.name || "paper.pdf",
          onclose: () => (pdfCropOpen = false),
          onInsertImageToManual: handleCropInsertImageToManual,
          onOcrCropToManual: (blob: Blob, pageNum: number, attach: boolean) => handleCropOcrToManual(blob, pageNum, attach),
          onOcrCropToImport: (blob: Blob, pageNum: number, attach: boolean) => handleCropOcrToImport(blob, pageNum, attach),
          onBatchOcrToImport: (items: Array<{ blob: Blob; pageNum: number; attachImage: boolean }>) => handleCropBatchOcrToImport(items),
          showMessage,
          t,
        }}
      />
    {/if}
  </div>
</div>

<style>
  .lv-pad { padding: var(--lv-space-4) 22px var(--lv-space-9); overflow: auto; }
  @media (max-width: 759px) {
    .lv-session-floating-sheet {
      bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important;
      right: 12px !important;
      max-width: calc(100vw - 24px);
    }
  }
  @container lv-exam (max-width: 759px) {
    .lv-session-floating-sheet {
      bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important;
      right: 12px !important;
      max-width: calc(100vw - 24px);
    }
  }
  @container lv-exam (max-width: 680px) {
    .lv-session-floating-sheet {
      display: none !important;
    }
  }

  .lv-attempt-shard-issues {
    margin: 0;
    padding: 4px 12px 10px;
    border: 1px solid var(--lv-border-subtle);
    border-left: 3px solid var(--lv-amber);
    border-radius: var(--lv-r-2);
    background: var(--lv-amber-soft);
    color: var(--lv-text);
    font-size: var(--lv-font-size-body-compact);
  }
  .lv-attempt-shard-issues > summary {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    cursor: pointer;
    font-weight: 600;
  }
  .lv-attempt-shard-issues ul {
    margin: 6px 0 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-wrap: anywhere;
  }
  .lv-attempt-shard-issues code { word-break: break-all; }
</style>
