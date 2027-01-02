<script lang="ts">  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
    // 练习台：入口(S1) / 会话(S2) / 浏览(S3) / 导入(S9) 四视图
    // 状态设计（docs/11）：loading/empty(守卫)/error/normal 四态可达
    import { onMount, onDestroy, tick } from "svelte";
import { showExamNotice } from "@/libs/notice";
import { lvLaunchpad } from "@/libs/lv-notice-kit";

import ChunkHostMount from "../shared/ChunkHostMount.svelte";
import { watchSiYuanTheme } from "@/libs/lv-theme";
import { disarmExamHistory } from "@/core/examHistoryGuard";

const showMessage = (msg: string, timeout = 3000, type: "info" | "error" = "info") => {
  showExamNotice(msg, timeout, type);
};
    /* T-W3-04: practice controllers (host bridge keeps existing reactive state in this component). */
    import { createPracticeBrowseController } from "./controllers/PracticeBrowseController.svelte";
    import { createPracticeAiController } from "./controllers/PracticeAiController.svelte";
    import { createPracticeSessionController } from "./controllers/PracticeSessionController.svelte";
    import { createPracticeStudioController } from "./controllers/PracticeStudioController.svelte";
    import { createPracticeShellController } from "./controllers/PracticeShellController.svelte";
    import type { View } from "./practiceTypes";
    const practiceHost: any = {};
    Object.defineProperties(practiceHost, {
  "BANK_PREF_KEY": { get: () => BANK_PREF_KEY },
  "actionBusy": { get: () => actionBusy, set: (v: any) => { actionBusy = v; } },
  "actionNote": { get: () => actionNote, set: (v: any) => { actionNote = v; } },
  "activeBankId": { get: () => activeBankId, set: (v: any) => { activeBankId = v; } },
  "activeClusterIndex": { get: () => activeClusterIndex, set: (v: any) => { activeClusterIndex = v; } },
  "activePeekQuestion": { get: () => activePeekQuestion },
  "aiSeedPayload": { get: () => aiSeedPayload, set: (v: any) => { aiSeedPayload = v; } },
  "aiTaskLog": { get: () => aiTaskLog, set: (v: any) => { aiTaskLog = v; } },
  "answerClock": { get: () => answerClock, set: (v: any) => { answerClock = v; } },
  "app": { get: () => app },
  "appliedChanges": { get: () => appliedChanges, set: (v: any) => { appliedChanges = v; } },
  "autoNextInterval": { get: () => autoNextInterval, set: (v: any) => { autoNextInterval = v; } },
  "autoNextOnCorrect": { get: () => autoNextOnCorrect, set: (v: any) => { autoNextOnCorrect = v; } },
  "autoNextPending": { get: () => autoNextPending, set: (v: any) => { autoNextPending = v; } },
  "autoNextRemainingS": { get: () => autoNextRemainingS, set: (v: any) => { autoNextRemainingS = v; } },
  "autoNextTimer": { get: () => autoNextTimer, set: (v: any) => { autoNextTimer = v; } },
  "backlinkBusyFor": { get: () => backlinkBusyFor, set: (v: any) => { backlinkBusyFor = v; } },
  "backlinkCache": { get: () => backlinkCache, set: (v: any) => { backlinkCache = v; } },
  "backlinkError": { get: () => backlinkError, set: (v: any) => { backlinkError = v; } },
  "bankCreateError": { get: () => bankCreateError, set: (v: any) => { bankCreateError = v; } },
  "bankMetrics": { get: () => bankMetrics, set: (v: any) => { bankMetrics = v; } },
  "bankName": { get: () => bankName },
  "bankQuestionCounts": { get: () => bankQuestionCounts, set: (v: any) => { bankQuestionCounts = v; } },
  "banks": { get: () => banks, set: (v: any) => { banks = v; } },
  "batchBusy": { get: () => batchBusy, set: (v: any) => { batchBusy = v; } },
  "batchCardBusy": { get: () => batchCardBusy, set: (v: any) => { batchCardBusy = v; } },
  "batchField": { get: () => batchField, set: (v: any) => { batchField = v; } },
  "batchMode": { get: () => batchMode, set: (v: any) => { batchMode = v; } },
  "batchNote": { get: () => batchNote, set: (v: any) => { batchNote = v; } },
  "batchPreview": { get: () => batchPreview, set: (v: any) => { batchPreview = v; } },
  "batchUndo": { get: () => batchUndo, set: (v: any) => { batchUndo = v; } },
  "batchValue": { get: () => batchValue, set: (v: any) => { batchValue = v; } },
  "blankParts": { get: () => blankParts, set: (v: any) => { blankParts = v; } },
  "blindFlashBusy": { get: () => blindFlashBusy, set: (v: any) => { blindFlashBusy = v; } },
  "blindFlashMode": { get: () => blindFlashMode, set: (v: any) => { blindFlashMode = v; } },
  "blindFlashRevealed": { get: () => blindFlashRevealed, set: (v: any) => { blindFlashRevealed = v; } },
  "bulkMasterBusy": { get: () => bulkMasterBusy, set: (v: any) => { bulkMasterBusy = v; } },
  "canSubmitAnswer": { get: () => canSubmitAnswer },
  "cardResult": { get: () => cardResult, set: (v: any) => { cardResult = v; } },
  "cbmFragile": { get: () => cbmFragile },
  "cbmHighrisk": { get: () => cbmHighrisk },
  "cbmPushCardsBusy": { get: () => cbmPushCardsBusy, set: (v: any) => { cbmPushCardsBusy = v; } },
  "cbmSettle": { get: () => cbmSettle },
  "cheatSheetBusy": { get: () => cheatSheetBusy, set: (v: any) => { cheatSheetBusy = v; } },
  "checkinNote": { get: () => checkinNote, set: (v: any) => { checkinNote = v; } },
  "checkinSettings": { get: () => checkinSettings },
  "checkinStatus": { get: () => checkinStatus, set: (v: any) => { checkinStatus = v; } },
  "checkinStreak": { get: () => checkinStreak, set: (v: any) => { checkinStreak = v; } },
  "clearPct": { get: () => clearPct },
  "clozeImporting": { get: () => clozeImporting, set: (v: any) => { clozeImporting = v; } },
  "clozeInputText": { get: () => clozeInputText, set: (v: any) => { clozeInputText = v; } },
  "clozeModes": { get: () => clozeModes, set: (v: any) => { clozeModes = v; } },
  "clozeParsedItems": { get: () => clozeParsedItems, set: (v: any) => { clozeParsedItems = v; } },
  "commitCancelRequested": { get: () => commitCancelRequested, set: (v: any) => { commitCancelRequested = v; } },
  "commitProgress": { get: () => commitProgress, set: (v: any) => { commitProgress = v; } },
  "committing": { get: () => committing, set: (v: any) => { committing = v; } },
  "confidenceSel": { get: () => confidenceSel, set: (v: any) => { confidenceSel = v; } },
  "creating": { get: () => creating, set: (v: any) => { creating = v; } },
  "creatingSample": { get: () => creatingSample, set: (v: any) => { creatingSample = v; } },
  "criticalForgettingKps": { get: () => criticalForgettingKps },
  "curQ": { get: () => curQ },
  "currentPeekIndex": { get: () => currentPeekIndex },
  "dailyGoalN": { get: () => dailyGoalN },
  "dataRev": { get: () => dataRev, set: (v: any) => { dataRev = v; } },
  "diagnosisModal": { get: () => diagnosisModal, set: (v: any) => { diagnosisModal = v; } },
  "disputeBusy": { get: () => disputeBusy, set: (v: any) => { disputeBusy = v; } },
  "disputeError": { get: () => disputeError, set: (v: any) => { disputeError = v; } },
  "disputeFormOpenFor": { get: () => disputeFormOpenFor, set: (v: any) => { disputeFormOpenFor = v; } },
  "disputeNote": { get: () => disputeNote, set: (v: any) => { disputeNote = v; } },
  "disputeReason": { get: () => disputeReason, set: (v: any) => { disputeReason = v; } },
  "disputeResolution": { get: () => disputeResolution, set: (v: any) => { disputeResolution = v; } },
  "draftLive": { get: () => draftLive, set: (v: any) => { draftLive = v; } },
  "draftRestored": { get: () => draftRestored, set: (v: any) => { draftRestored = v; } },
  "draftSaveTimer": { get: () => draftSaveTimer, set: (v: any) => { draftSaveTimer = v; } },
  "editBusy": { get: () => editBusy, set: (v: any) => { editBusy = v; } },
  "editDraft": { get: () => editDraft, set: (v: any) => { editDraft = v; } },
  "editError": { get: () => editError, set: (v: any) => { editError = v; } },
  "editSpecAbsTol": { get: () => editSpecAbsTol, set: (v: any) => { editSpecAbsTol = v; } },
  "editSpecAltUnits": { get: () => editSpecAltUnits, set: (v: any) => { editSpecAltUnits = v; } },
  "editSpecOpen": { get: () => editSpecOpen, set: (v: any) => { editSpecOpen = v; } },
  "editSpecRelPct": { get: () => editSpecRelPct, set: (v: any) => { editSpecRelPct = v; } },
  "editSpecUnit": { get: () => editSpecUnit, set: (v: any) => { editSpecUnit = v; } },
  "editingId": { get: () => editingId, set: (v: any) => { editingId = v; } },
  "eliminatedCount": { get: () => eliminatedCount },
  "errataBusy": { get: () => errataBusy, set: (v: any) => { errataBusy = v; } },
  "errataErrors": { get: () => errataErrors, set: (v: any) => { errataErrors = v; } },
  "errataNote": { get: () => errataNote, set: (v: any) => { errataNote = v; } },
  "errataPlan": { get: () => errataPlan, set: (v: any) => { errataPlan = v; } },
  "errorMsg": { get: () => errorMsg, set: (v: any) => { errorMsg = v; } },
  "examProfileList": { get: () => examProfileList, set: (v: any) => { examProfileList = v; } },
  "exitBusy": { get: () => exitBusy, set: (v: any) => { exitBusy = v; } },
  "expandedId": { get: () => expandedId, set: (v: any) => { expandedId = v; } },
  "explainAbortCtrl": { get: () => explainAbortCtrl, set: (v: any) => { explainAbortCtrl = v; } },
  "explainBusy": { get: () => explainBusy, set: (v: any) => { explainBusy = v; } },
  "explainCollapsed": { get: () => explainCollapsed, set: (v: any) => { explainCollapsed = v; } },
  "explainCoordinator": { get: () => explainCoordinator },
  "explainDraft": { get: () => explainDraft, set: (v: any) => { explainDraft = v; } },
  "explainError": { get: () => explainError, set: (v: any) => { explainError = v; } },
  "explainFollowUp": { get: () => explainFollowUp, set: (v: any) => { explainFollowUp = v; } },
  "explainHistory": { get: () => explainHistory, set: (v: any) => { explainHistory = v; } },
  "explainQid": { get: () => explainQid, set: (v: any) => { explainQid = v; } },
  "explainSaveBusy": { get: () => explainSaveBusy, set: (v: any) => { explainSaveBusy = v; } },
  "explainSaveError": { get: () => explainSaveError, set: (v: any) => { explainSaveError = v; } },
  "explainSaveErrorQid": { get: () => explainSaveErrorQid, set: (v: any) => { explainSaveErrorQid = v; } },
  "explainSavedQid": { get: () => explainSavedQid, set: (v: any) => { explainSavedQid = v; } },
  "explainText": { get: () => explainText, set: (v: any) => { explainText = v; } },
  "externalStartBusy": { get: () => externalStartBusy, set: (v: any) => { externalStartBusy = v; } },
  "favBusy": { get: () => favBusy, set: (v: any) => { favBusy = v; } },
  "favOnly": { get: () => favOnly, set: (v: any) => { favOnly = v; } },
  "feedback": { get: () => feedback, set: (v: any) => { feedback = v; } },
  "feedbackMode": { get: () => feedbackMode },
  "filterDays": { get: () => filterDays, set: (v: any) => { filterDays = v; } },
  "filterDifficulty": { get: () => filterDifficulty, set: (v: any) => { filterDifficulty = v; } },
  "filterDispute": { get: () => filterDispute, set: (v: any) => { filterDispute = v; } },
  "drillDifficulty": { get: () => drillDifficulty, set: (v: any) => { drillDifficulty = v; } },
  "filterHelp": { get: () => filterHelp, set: (v: any) => { filterHelp = v; } },
  "filterOrphanKind": { get: () => filterOrphanKind, set: (v: any) => { filterOrphanKind = v; } },
  "filterSource": { get: () => filterSource, set: (v: any) => { filterSource = v; } },
  "filterStatus": { get: () => filterStatus, set: (v: any) => { filterStatus = v; } },
  "filterType": { get: () => filterType, set: (v: any) => { filterType = v; } },
  "filterUserTag": { get: () => filterUserTag, set: (v: any) => { filterUserTag = v; } },
  "filterWrong": { get: () => filterWrong, set: (v: any) => { filterWrong = v; } },
  "filteredQuestions": { get: () => filteredQuestions },
  "filteredWrongQueue": { get: () => filteredWrongQueue },
  "flashAbortCtrl": { get: () => flashAbortCtrl, set: (v: any) => { flashAbortCtrl = v; } },
  "flashBusy": { get: () => flashBusy, set: (v: any) => { flashBusy = v; } },
  "flashCandidates": { get: () => flashCandidates, set: (v: any) => { flashCandidates = v; } },
  "flashCommitBusy": { get: () => flashCommitBusy, set: (v: any) => { flashCommitBusy = v; } },
  "flashError": { get: () => flashError, set: (v: any) => { flashError = v; } },
  "gleanClips": { get: () => gleanClips, set: (v: any) => { gleanClips = v; } },
  "gleanLoading": { get: () => gleanLoading, set: (v: any) => { gleanLoading = v; } },
  "goalPct": { get: () => goalPct },
  "groupBatchModal": { get: () => groupBatchModal, set: (v: any) => { groupBatchModal = v; } },
  "groupBatchStart": { get: () => groupBatchStart, set: (v: any) => { groupBatchStart = v; } },
  "hasBank": { get: () => hasBank },
  "hasCardsPlugin": { get: () => hasCardsPlugin },
  "helpShown": { get: () => helpShown },
  "hideOptions": { get: () => hideOptions, set: (v: any) => { hideOptions = v; } },
  "hotkeysHelpOpen": { get: () => hotkeysHelpOpen, set: (v: any) => { hotkeysHelpOpen = v; } },
  "importBusy": { get: () => importBusy },
  "importDocProfile": { get: () => importDocProfile, set: (v: any) => { importDocProfile = v; } },
  "importSeedPayload": { get: () => importSeedPayload, set: (v: any) => { importSeedPayload = v; } },
  "itemAnalysisOpenFor": { get: () => itemAnalysisOpenFor, set: (v: any) => { itemAnalysisOpenFor = v; } },
  "itemAnalysisReport": { get: () => itemAnalysisReport, set: (v: any) => { itemAnalysisReport = v; } },
  "kpBreakdown": { get: () => kpBreakdown },
  "kpBusy": { get: () => kpBusy, set: (v: any) => { kpBusy = v; } },
  "kpFillPlan": { get: () => kpFillPlan, set: (v: any) => { kpFillPlan = v; } },
  "kpMergePlan": { get: () => kpMergePlan, set: (v: any) => { kpMergePlan = v; } },
  "kpNote": { get: () => kpNote, set: (v: any) => { kpNote = v; } },
  "lastNextAt": { get: () => lastNextAt, set: (v: any) => { lastNextAt = v; } },
  "lastPastedManualImage": { get: () => lastPastedManualImage, set: (v: any) => { lastPastedManualImage = v; } },
  "lastSavedWrongbookDoc": { get: () => lastSavedWrongbookDoc, set: (v: any) => { lastSavedWrongbookDoc = v; } },
  "lastSubmitAt": { get: () => lastSubmitAt, set: (v: any) => { lastSubmitAt = v; } },
  "lastSyncedDocs": { get: () => lastSyncedDocs, set: (v: any) => { lastSyncedDocs = v; } },
  "leakPending": { get: () => leakPending, set: (v: any) => { leakPending = v; } },
  "loading": { get: () => loading, set: (v: any) => { loading = v; } },
  "mAnalysis": { get: () => mAnalysis, set: (v: any) => { mAnalysis = v; } },
  "mAnswer": { get: () => mAnswer, set: (v: any) => { mAnswer = v; } },
  "mExpansion": { get: () => mExpansion, set: (v: any) => { mExpansion = v; } },
  "mFamily": { get: () => mFamily, set: (v: any) => { mFamily = v; } },
  "mGroup": { get: () => mGroup, set: (v: any) => { mGroup = v; } },
  "mKp": { get: () => mKp, set: (v: any) => { mKp = v; } },
  "mOptions": { get: () => mOptions, set: (v: any) => { mOptions = v; } },
  "mPrerequisites": { get: () => mPrerequisites, set: (v: any) => { mPrerequisites = v; } },
  "mRubricOpen": { get: () => mRubricOpen, set: (v: any) => { mRubricOpen = v; } },
  "mRubricRevision": { get: () => mRubricRevision, set: (v: any) => { mRubricRevision = v; } },
  "mRubricText": { get: () => mRubricText, set: (v: any) => { mRubricText = v; } },
  "mSaved": { get: () => mSaved, set: (v: any) => { mSaved = v; } },
  "mSaving": { get: () => mSaving, set: (v: any) => { mSaving = v; } },
  "mSecondaryKps": { get: () => mSecondaryKps, set: (v: any) => { mSecondaryKps = v; } },
  "mSource": { get: () => mSource, set: (v: any) => { mSource = v; } },
  "mSourceBlockId": { get: () => mSourceBlockId, set: (v: any) => { mSourceBlockId = v; } },
  "mSpecAbsTol": { get: () => mSpecAbsTol, set: (v: any) => { mSpecAbsTol = v; } },
  "mSpecAltUnits": { get: () => mSpecAltUnits, set: (v: any) => { mSpecAltUnits = v; } },
  "mSpecOpen": { get: () => mSpecOpen, set: (v: any) => { mSpecOpen = v; } },
  "mSpecOrderIndependent": { get: () => mSpecOrderIndependent, set: (v: any) => { mSpecOrderIndependent = v; } },
  "mSpecRelPct": { get: () => mSpecRelPct, set: (v: any) => { mSpecRelPct = v; } },
  "mSpecUnit": { get: () => mSpecUnit, set: (v: any) => { mSpecUnit = v; } },
  "mStatus": { get: () => mStatus, set: (v: any) => { mStatus = v; } },
  "mStem": { get: () => mStem, set: (v: any) => { mStem = v; } },
  "mStudyLang": { get: () => mStudyLang, set: (v: any) => { mStudyLang = v; } },
  "mStudyPhonetic": { get: () => mStudyPhonetic, set: (v: any) => { mStudyPhonetic = v; } },
  "mType": { get: () => mType, set: (v: any) => { mType = v; } },
  "manualErrorField": { get: () => manualErrorField, set: (v: any) => { manualErrorField = v; } },
  "manualErrorMsg": { get: () => manualErrorMsg, set: (v: any) => { manualErrorMsg = v; } },
  "manualImageBusy": { get: () => manualImageBusy, set: (v: any) => { manualImageBusy = v; } },
  "marketplaceReturnView": { get: () => marketplaceReturnView, set: (v: any) => { marketplaceReturnView = v; } },
  "materialExpanded": { get: () => materialExpanded, set: (v: any) => { materialExpanded = v; } },
  "materialInterleave": { get: () => materialInterleave },
  "menuBtn": { get: () => menuBtn, set: (v: any) => { menuBtn = v; } },
  "mergeBusy": { get: () => mergeBusy, set: (v: any) => { mergeBusy = v; } },
  "metricsRefreshing": { get: () => metricsRefreshing, set: (v: any) => { metricsRefreshing = v; } },
  "misdiagnosisAbortCtrl": { get: () => misdiagnosisAbortCtrl, set: (v: any) => { misdiagnosisAbortCtrl = v; } },
  "misdiagnosisBusy": { get: () => misdiagnosisBusy, set: (v: any) => { misdiagnosisBusy = v; } },
  "misdiagnosisText": { get: () => misdiagnosisText, set: (v: any) => { misdiagnosisText = v; } },
  "moreFocusTimer": { get: () => moreFocusTimer, set: (v: any) => { moreFocusTimer = v; } },
  "moreOpen": { get: () => moreOpen, set: (v: any) => { moreOpen = v; } },
  "morePop": { get: () => morePop, set: (v: any) => { morePop = v; } },
  "moreRoot": { get: () => moreRoot, set: (v: any) => { moreRoot = v; } },
  "newBankName": { get: () => newBankName, set: (v: any) => { newBankName = v; } },
  "occlusionBusy": { get: () => occlusionBusy, set: (v: any) => { occlusionBusy = v; } },
  "ocrAbortCtrl": { get: () => ocrAbortCtrl, set: (v: any) => { ocrAbortCtrl = v; } },
  "ocrInputText": { get: () => ocrInputText, set: (v: any) => { ocrInputText = v; } },
  "ocrModalOpen": { get: () => ocrModalOpen, set: (v: any) => { ocrModalOpen = v; } },
  "ocrUploadBusy": { get: () => ocrUploadBusy, set: (v: any) => { ocrUploadBusy = v; } },
  "offline": { get: () => offline },
  "openInSiYuan": { get: () => openInSiYuan },
  "paletteOpen": { get: () => paletteOpen, set: (v: any) => { paletteOpen = v; } },
  "paperBusy": { get: () => paperBusy, set: (v: any) => { paperBusy = v; } },
  "paperNote": { get: () => paperNote, set: (v: any) => { paperNote = v; } },
  "paperPreview": { get: () => paperPreview },
  "paperText": { get: () => paperText, set: (v: any) => { paperText = v; } },
  "pdfCropFile": { get: () => pdfCropFile, set: (v: any) => { pdfCropFile = v; } },
  "pdfCropOpen": { get: () => pdfCropOpen, set: (v: any) => { pdfCropOpen = v; } },
  "peekDrawerEl": { get: () => peekDrawerEl, set: (v: any) => { peekDrawerEl = v; } },
  "peekLifecycleBusy": { get: () => peekLifecycleBusy, set: (v: any) => { peekLifecycleBusy = v; } },
  "peekLifecycleError": { get: () => peekLifecycleError, set: (v: any) => { peekLifecycleError = v; } },
  "pinAttributes": { get: () => pinAttributes, set: (v: any) => { pinAttributes = v; } },
  "plan": { get: () => plan, set: (v: any) => { plan = v; } },
  "planTime": { get: () => planTime, set: (v: any) => { planTime = v; } },
  "planTrace": { get: () => planTrace, set: (v: any) => { planTrace = v; } },
  "plugin": { get: () => plugin, set: (v: any) => { plugin = v; } },
  "practiceQuestions": { get: () => practiceQuestions },
  "printWrongBusy": { get: () => printWrongBusy, set: (v: any) => { printWrongBusy = v; } },
  "pureListen": { get: () => pureListen, set: (v: any) => { pureListen = v; } },
  "qrefActionError": { get: () => qrefActionError, set: (v: any) => { qrefActionError = v; } },
  "qrefBusyFor": { get: () => qrefBusyFor, set: (v: any) => { qrefBusyFor = v; } },
  "qrefError": { get: () => qrefError, set: (v: any) => { qrefError = v; } },
  "qrefFormFor": { get: () => qrefFormFor, set: (v: any) => { qrefFormFor = v; } },
  "qrefMatId": { get: () => qrefMatId, set: (v: any) => { qrefMatId = v; } },
  "qrefPage": { get: () => qrefPage, set: (v: any) => { qrefPage = v; } },
  "qrefTime": { get: () => qrefTime, set: (v: any) => { qrefTime = v; } },
  "qrefView": { get: () => qrefView, set: (v: any) => { qrefView = v; } },
  "questionLoadSeq": { get: () => questionLoadSeq, set: (v: any) => { questionLoadSeq = v; } },
  "questionMap": { get: () => questionMap },
  "questions": { get: () => questions, set: (v: any) => { questions = v; } },
  "questionsError": { get: () => questionsError, set: (v: any) => { questionsError = v; } },
  "questionsLoaded": { get: () => questionsLoaded, set: (v: any) => { questionsLoaded = v; } },
  "railOpen": { get: () => railOpen, set: (v: any) => { railOpen = v; } },
  "readLocal": { get: () => readLocal },
  "reasonPromptQid": { get: () => reasonPromptQid, set: (v: any) => { reasonPromptQid = v; } },
  "recallDraft": { get: () => recallDraft, set: (v: any) => { recallDraft = v; } },
  "receiptAbortCtrl": { get: () => receiptAbortCtrl, set: (v: any) => { receiptAbortCtrl = v; } },
  "receiptBusy": { get: () => receiptBusy, set: (v: any) => { receiptBusy = v; } },
  "receiptCache": { get: () => receiptCache, set: (v: any) => { receiptCache = v; } },
  "receiptMisdiagnosis": { get: () => receiptMisdiagnosis, set: (v: any) => { receiptMisdiagnosis = v; } },
  "receiptOpenFor": { get: () => receiptOpenFor, set: (v: any) => { receiptOpenFor = v; } },
  "receiptStored": { get: () => receiptStored, set: (v: any) => { receiptStored = v; } },
  "reciteAutoTts": { get: () => reciteAutoTts, set: (v: any) => { reciteAutoTts = v; } },
  "reciteClock": { get: () => reciteClock, set: (v: any) => { reciteClock = v; } },
  "reciteCursor": { get: () => reciteCursor, set: (v: any) => { reciteCursor = v; } },
  "reciteDiscardBusy": { get: () => reciteDiscardBusy, set: (v: any) => { reciteDiscardBusy = v; } },
  "reciteDone": { get: () => reciteDone, set: (v: any) => { reciteDone = v; } },
  "reciteError": { get: () => reciteError, set: (v: any) => { reciteError = v; } },
  "reciteGuard": { get: () => reciteGuard },
  "reciteHint": { get: () => reciteHint, set: (v: any) => { reciteHint = v; } },
  "reciteOutcome": { get: () => reciteOutcome, set: (v: any) => { reciteOutcome = v; } },
  "reciteQueue": { get: () => reciteQueue, set: (v: any) => { reciteQueue = v; } },
  "reciteRatings": { get: () => reciteRatings, set: (v: any) => { reciteRatings = v; } },
  "reciteRevealed": { get: () => reciteRevealed, set: (v: any) => { reciteRevealed = v; } },
  "reciteSaving": { get: () => reciteSaving, set: (v: any) => { reciteSaving = v; } },
  "reciteSessionId": { get: () => reciteSessionId, set: (v: any) => { reciteSessionId = v; } },
  "reciteSubmitTimer": { get: () => reciteSubmitTimer, set: (v: any) => { reciteSubmitTimer = v; } },
  "reciteToggle": { get: () => reciteToggle, set: (v: any) => { reciteToggle = v; } },
  "reflections": { get: () => reflections, set: (v: any) => { reflections = v; } },
  "removeLocal": { get: () => removeLocal },
  "resumeBusy": { get: () => resumeBusy, set: (v: any) => { resumeBusy = v; } },
  "resumeError": { get: () => resumeError, set: (v: any) => { resumeError = v; } },
  "revLoadError": { get: () => revLoadError, set: (v: any) => { revLoadError = v; } },
  "revLoadSeq": { get: () => revLoadSeq, set: (v: any) => { revLoadSeq = v; } },
  "revLoaded": { get: () => revLoaded, set: (v: any) => { revLoaded = v; } },
  "revLoadingFor": { get: () => revLoadingFor, set: (v: any) => { revLoadingFor = v; } },
  "revOpenFor": { get: () => revOpenFor, set: (v: any) => { revOpenFor = v; } },
  "revRestoreError": { get: () => revRestoreError, set: (v: any) => { revRestoreError = v; } },
  "revRestoreFailedKey": { get: () => revRestoreFailedKey, set: (v: any) => { revRestoreFailedKey = v; } },
  "revRestoreKey": { get: () => revRestoreKey, set: (v: any) => { revRestoreKey = v; } },
  "rollbackBusy": { get: () => rollbackBusy, set: (v: any) => { rollbackBusy = v; } },
  "rubricArchive": { get: () => rubricArchive, set: (v: any) => { rubricArchive = v; } },
  "rubricEvalResult": { get: () => rubricEvalResult, set: (v: any) => { rubricEvalResult = v; } },
  "rubricNotes": { get: () => rubricNotes, set: (v: any) => { rubricNotes = v; } },
  "rubricRatings": { get: () => rubricRatings, set: (v: any) => { rubricRatings = v; } },
  "rubricSaveBusy": { get: () => rubricSaveBusy, set: (v: any) => { rubricSaveBusy = v; } },
  "rubricSaved": { get: () => rubricSaved, set: (v: any) => { rubricSaved = v; } },
  "rubricScore": { get: () => rubricScore },
  "sampleNotice": { get: () => sampleNotice, set: (v: any) => { sampleNotice = v; } },
  "savedReason": { get: () => savedReason, set: (v: any) => { savedReason = v; } },
  "scratchpadMode": { get: () => scratchpadMode, set: (v: any) => { scratchpadMode = v; } },
  "scratchpadOpen": { get: () => scratchpadOpen, set: (v: any) => { scratchpadOpen = v; } },
  "scratchpadShared": { get: () => scratchpadShared, set: (v: any) => { scratchpadShared = v; } },
  "scratchpadStore": { get: () => scratchpadStore, set: (v: any) => { scratchpadStore = v; } },
  "searchDebounced": { get: () => searchDebounced, set: (v: any) => { searchDebounced = v; } },
  "searchText": { get: () => searchText, set: (v: any) => { searchText = v; } },
  "sectionBusy": { get: () => sectionBusy, set: (v: any) => { sectionBusy = v; } },
  "sectionOpen": { get: () => sectionOpen, set: (v: any) => { sectionOpen = v; } },
  "sectionSel": { get: () => sectionSel, set: (v: any) => { sectionSel = v; } },
  "sectionTree": { get: () => sectionTree, set: (v: any) => { sectionTree = v; } },
  "seedSeqCounter": { get: () => seedSeqCounter, set: (v: any) => { seedSeqCounter = v; } },
  "selected": { get: () => selected, set: (v: any) => { selected = v; } },
  "selectedCount": { get: () => selectedCount },
  "selectedDocIds": { get: () => selectedDocIds, set: (v: any) => { selectedDocIds = v; } },
  "selectedGleanIds": { get: () => selectedGleanIds, set: (v: any) => { selectedGleanIds = v; } },
  "selectedIds": { get: () => selectedIds, set: (v: any) => { selectedIds = v; } },
  "selectedView": { get: () => selectedView, set: (v: any) => { selectedView = v; } },
  "session": { get: () => session, set: (v: any) => { session = v; } },
  "sessionDone": { get: () => sessionDone, set: (v: any) => { sessionDone = v; } },
  "sessionFinishing": { get: () => sessionFinishing, set: (v: any) => { sessionFinishing = v; } },
  "sessionRev": { get: () => sessionRev, set: (v: any) => { sessionRev = v; } },
  "sessionSeed": { get: () => sessionSeed, set: (v: any) => { sessionSeed = v; } },
  "sessionSourceView": { get: () => sessionSourceView, set: (v: any) => { sessionSourceView = v; } },
  "settleMode": { get: () => settleMode, set: (v: any) => { settleMode = v; } },
  "showMessage": { get: () => showMessage },
  "shownQuestions": { get: () => shownQuestions },
  "shuffleOptions": { get: () => shuffleOptions, set: (v: any) => { shuffleOptions = v; } },
  "wrongShuffleOptions": { get: () => wrongShuffleOptions, set: (v: any) => { wrongShuffleOptions = v; } },
  "siyuanDocBusy": { get: () => siyuanDocBusy, set: (v: any) => { siyuanDocBusy = v; } },
  "siyuanDocCandidates": { get: () => siyuanDocCandidates, set: (v: any) => { siyuanDocCandidates = v; } },
  "siyuanFixCells": { get: () => siyuanFixCells, set: (v: any) => { siyuanFixCells = v; } },
  "siyuanFixNote": { get: () => siyuanFixNote, set: (v: any) => { siyuanFixNote = v; } },
  "siyuanFixRow": { get: () => siyuanFixRow, set: (v: any) => { siyuanFixRow = v; } },
  "siyuanFixText": { get: () => siyuanFixText, set: (v: any) => { siyuanFixText = v; } },
  "siyuanImportError": { get: () => siyuanImportError, set: (v: any) => { siyuanImportError = v; } },
  "siyuanImportPreviewBankId": { get: () => siyuanImportPreviewBankId, set: (v: any) => { siyuanImportPreviewBankId = v; } },
  "siyuanImportReport": { get: () => siyuanImportReport, set: (v: any) => { siyuanImportReport = v; } },
  "siyuanImportResult": { get: () => siyuanImportResult, set: (v: any) => { siyuanImportResult = v; } },
  "siyuanRetryBankId": { get: () => siyuanRetryBankId, set: (v: any) => { siyuanRetryBankId = v; } },
  "siyuanRetryBatch": { get: () => siyuanRetryBatch, set: (v: any) => { siyuanRetryBatch = v; } },
  "siyuanRetryPool": { get: () => siyuanRetryPool, set: (v: any) => { siyuanRetryPool = v; } },
  "siyuanSpotHtml": { get: () => siyuanSpotHtml, set: (v: any) => { siyuanSpotHtml = v; } },
  "siyuanSpotIds": { get: () => siyuanSpotIds, set: (v: any) => { siyuanSpotIds = v; } },
  "siyuanTrialConfirmed": { get: () => siyuanTrialConfirmed, set: (v: any) => { siyuanTrialConfirmed = v; } },
  "siyuanTrialNote": { get: () => siyuanTrialNote, set: (v: any) => { siyuanTrialNote = v; } },
  "siyuanUpdateResult": { get: () => siyuanUpdateResult, set: (v: any) => { siyuanUpdateResult = v; } },
  "smartViewBusy": { get: () => smartViewBusy, set: (v: any) => { smartViewBusy = v; } },
  "smartViewError": { get: () => smartViewError, set: (v: any) => { smartViewError = v; } },
  "smartViewLoadBusy": { get: () => smartViewLoadBusy, set: (v: any) => { smartViewLoadBusy = v; } },
  "smartViewLoadFailed": { get: () => smartViewLoadFailed, set: (v: any) => { smartViewLoadFailed = v; } },
  "smartViews": { get: () => smartViews, set: (v: any) => { smartViews = v; } },
  "socraticModalOpen": { get: () => socraticModalOpen, set: (v: any) => { socraticModalOpen = v; } },
  "socraticMode": { get: () => socraticMode, set: (v: any) => { socraticMode = v; } },
  "soundEnabled": { get: () => soundEnabled, set: (v: any) => { soundEnabled = v; } },
  "sourceOptions": { get: () => sourceOptions },
  "speechEvalResult": { get: () => speechEvalResult, set: (v: any) => { speechEvalResult = v; } },
  "speechRecognitionInstance": { get: () => speechRecognitionInstance, set: (v: any) => { speechRecognitionInstance = v; } },
  "speechRecording": { get: () => speechRecording, set: (v: any) => { speechRecording = v; } },
  "speedDrillEnabled": { get: () => speedDrillEnabled, set: (v: any) => { speedDrillEnabled = v; } },
  "speedTimer": { get: () => speedTimer, set: (v: any) => { speedTimer = v; } },
  "spotBusy": { get: () => spotBusy, set: (v: any) => { spotBusy = v; } },
  "streakDays": { get: () => streakDays },
  "studyFontSize": { get: () => studyFontSize, set: (v: any) => { studyFontSize = v; } },
  "sylDoc": { get: () => sylDoc },
  "sylError": { get: () => sylError, set: (v: any) => { sylError = v; } },
  "sylKpStats": { get: () => sylKpStats },
  "sylNote": { get: () => sylNote, set: (v: any) => { sylNote = v; } },
  "sylPreviewRoots": { get: () => sylPreviewRoots, set: (v: any) => { sylPreviewRoots = v; } },
  "sylPublisher": { get: () => sylPublisher, set: (v: any) => { sylPublisher = v; } },
  "sylSource": { get: () => sylSource, set: (v: any) => { sylSource = v; } },
  "sylText": { get: () => sylText, set: (v: any) => { sylText = v; } },
  "sylYear": { get: () => sylYear, set: (v: any) => { sylYear = v; } },
  "syncDocsBusy": { get: () => syncDocsBusy, set: (v: any) => { syncDocsBusy = v; } },
  "t": { get: () => t },
  "tabRoot": { get: () => tabRoot, set: (v: any) => { tabRoot = v; } },
  "tagSearchBusy": { get: () => tagSearchBusy, set: (v: any) => { tagSearchBusy = v; } },
  "taggedBlocks": { get: () => taggedBlocks, set: (v: any) => { taggedBlocks = v; } },
  "todayDone": { get: () => todayDone },
  "todayQueueFor": { get: () => todayQueueFor },
  "toggleFavCurrent": { get: () => toggleFavCurrent },
  "touchPreventSwipe": { get: () => touchPreventSwipe, set: (v: any) => { touchPreventSwipe = v; } },
  "touchStartTime": { get: () => touchStartTime, set: (v: any) => { touchStartTime = v; } },
  "touchStartX": { get: () => touchStartX, set: (v: any) => { touchStartX = v; } },
  "touchStartY": { get: () => touchStartY, set: (v: any) => { touchStartY = v; } },
  "trails": { get: () => trails },
  "trialBusy": { get: () => trialBusy, set: (v: any) => { trialBusy = v; } },
  "ttsSlowRate": { get: () => ttsSlowRate, set: (v: any) => { ttsSlowRate = v; } },
  "view": { get: () => view, set: (v: any) => { view = v; } },
  "weakDrillBusy": { get: () => weakDrillBusy, set: (v: any) => { weakDrillBusy = v; } },
  "writeLocal": { get: () => writeLocal },
  "wrongBusyId": { get: () => wrongBusyId, set: (v: any) => { wrongBusyId = v; } },
  "wrongList": { get: () => wrongList },
  "zoomImageAlt": { get: () => zoomImageAlt, set: (v: any) => { zoomImageAlt = v; } },
  "zoomImageSrc": { get: () => zoomImageSrc, set: (v: any) => { zoomImageSrc = v; } },
    });
    const browseController = createPracticeBrowseController(practiceHost);
    const aiController = createPracticeAiController(practiceHost);
    const sessionController = createPracticeSessionController(practiceHost);
    const studioController = createPracticeStudioController(practiceHost);
    const shellController = createPracticeShellController(practiceHost);
    const practiceControllers: any[] = [browseController, aiController, sessionController, studioController, shellController];
    for (const controller of practiceControllers) {
      for (const [name, fn] of Object.entries(controller)) practiceHost[name] = fn;
    }
    const { toggleSectionTree, loadQuestions, retryEntryLoad, refreshBankCounts, switchToNonEmptyBank, refreshQuestionsAfterWrite, startQrefForm, saveQref, removeQref, openQref,
      cancelReceiptMisdiagnosis, toggleReceipts, runReceiptMisdiagnosis, onRichTextClick, clearMoreFocusTimer, onWindowClick, toggleMore, setSearch, loadSmartViews, saveCurrentView,
      applyNamedView, clearBrowseFilters, deleteNamedView, startSingleById, prevPeekQuestion, nextPeekQuestion, drillSingleQuestion, cloneToManualStudio, closePeekDrawer, onPeekDrawerKeydown,
      toggleBrowseQuestion, loadBacklinks, onKeydown } = browseController;
    const { cancelFlashCandidates, makeFlashCandidates, confirmFlashCards, closeExplain, cancelExplain, handleSocraticFollowUp, loadAiTaskLog, explainCurrent, hintButtonLabel, requestHint,
      viewLeakedHint, sendFollowUp, clearReciteSubmitTimer, toggleRecite, togglePureListen, saveExplain, toCard, sameKpSession, weakSpotDrill, cancelMisdiagnosis,
      runMisdiagnosis, adoptMisdiagnosis } = aiController;
    const { createBank, createSampleBank, rememberBank, onBankSwitch, removeActiveBank, closeRail, switchView, onTaskNav, negotiateStart, safeStart,
      startExternalPractice, startDrill, startWrongFor, startSameKpFor, startFilteredFocusDrill, startFilteredWrongDrill, startCbmDrill, startCustomDrill, rateBlindFlash, masterWrong,
      masterAllWrong, toggleFavQuestion, jumpToSibling, planReasonText, rebuildPlan, startToday, jumpToSource, startRecite, revealRecite, rateSelf,
      exitRecite, importChallengeCode, retryForgotRecite, reciteForgotToCard, reciteForgotToActions, copyTodayReportMarkdown, syncBankDocs, downloadTemplate, onDrop, importBank,
      resumeRecite, discardRecite, discardSessionWithConfirm, resume, retryCheckinPending, loadCheckinStreak, editReflection, loadReflections, addExposure, clearAutoNext,
      pickPracticeChoice, toggleUserTag, restoreQuestionControls, submitAnswer, nextQuestion, undoRecentSubmit, wrongsToCard, pushCbmToCards, wrongsToActions, exitSession } = sessionController;
    const { clearManualValidation, setCorrectOption, insertMathSnippet, openOcrModal, applyOcrFill, cancelOcrImageUpload, handleOcrImageFile, onFileInputChange, onManualPaste, launchWrongbookMockExam,
      exportCheatSheet, startQuickPractice, drillVariantFor, traceMotherQuestion, handleDiagnosePrereqs, printWrongSheet, normalizeManualFormulas, switchManualType, saveManual, overwriteNearDuplicateFromManual,
      saveOcclusionQuestions, blankManualDraft, commitImport, trialImport5, syncSessionScratchpad, persistSessionScratchpad, onScratchpadInput, clearScratchpad, loadGleanClips, importSelectedGleanDocs,
      toggleSelectAllGlean, doSearchTags, doImportTagQuestions, doSearchDocs, browseRecentDocs, runDocExtract, importSelectedDocs, aiExtractSiyuanDoc, toggleClozeMode, doParseCloze,
      importClozeQuestions, spotCheckRender, startRowFix, cancelRowFix, applyRowFix, retryMissing, handleCropInsertImageToManual, handleCropOcrToManual, handleCropBatchOcrToImport, handleCropOcrToImport } = studioController;
    const { handleTtsSpeak, cycleStudyFontSize, onTouchStart, onTouchEnd, rescueEbbinghausNow, rescueEbbinghausRecite, setBankCategory, syncBankToDoc, saveWrongbookAsDoc, startSpeechRecognition,
      pauseActivePracticeClock, resumePausedPracticeClocks, toggleRevisions, loadRevisions, restoreRevision, trailInput, setEditReason, pushAiSeed, openPdfCropModal, scheduleDebouncedDraftSave,
      enterSessionView, autoAlignRubric, loadRubricArchive, recordRubricAssessment, exportCurrentRubricCsv, mergeClusterToTarget, setBlank, undoBatch, exportBankCsv, selectAllCurrentPage,
      clearSelection, batchConvertToCards, printSelectedQuestions, printFilteredByFormat, previewBatch, applyBatch, loadBatchUndo, previewSyllabus, importSyllabus, downloadSyllabusGaps,
      exportErrataTemplate, onErrataFile, applyErrata, applyPaperRecall, applyKpPlan, openEditForm, closeEditForm, saveEdit, changePeekLifecycle, toggleItemAnalysis,
      toggleDisputeForm, runDisputeMutation } = shellController;

import manifest from "../../../plugin.json";
import { getBridgeSafely } from "@/libs/ecosystem-bridge-kit";
import { renderMathInText } from "@/core/math";
import { renderMathDiagramsInText, renderMathAndDiagramsInText } from "@/core/mathDiagram";
import { auditForgettingRisks } from "@/core/forgettingRisk";
import { cbmScan, cbmSettleSummary } from "@/core/cbm";
import { rankWeakTags } from "@/core/weakSpot";
import { sanitizeRichHtml } from "@/libs/sanitize";

import { resetExamSettings } from "@/libs/setting-reset";
    import { ttsSpeak, ttsSupported } from "@/core/tts";
    import type { ExamApp } from "../../app";
    import type { Question } from "../../core/types";
    import type { ImportReport } from "../../importer/pipeline";
    import { groupAdjacent } from "../../core/session";
    import { specOf, splitBlanks, joinBlanks } from "../../core/structuredAnswer";
    import { parseRubricFromText, DEFAULT_RUBRIC_LEVELS, type RubricSpec, type CriterionRating, type RubricAssessmentSnapshot } from "../../core/rubric";
    import { calculateCurrentRubricScore, isRubricDrifted } from "./services/rubricAssessmentService";
    import { type AnswerTrail } from "./services/answerTrailService";

    import { ELIMINATE_STREAK, localDate, streak, wrongReasonMix } from "../../core/replayer";
    import type { OrphanKind } from "../../core/bankHealth";

    import { queueSemantics, writeBackReceipt } from "../../core/queueIdentity";
    import { RatingGuard, type RatingOutcomeView } from "../../core/ratingOutcome";
    import { kpAudit } from "@/core/kpGovernance";


    import { elapsedClockMs, idleClock, startClock, type PausableClock } from "../../core/practiceTimer";
    import { onExamEvent } from "@/core/bus";
    import { type AdaptiveDiagnosisReport } from "@/core/diagnosticEngine";
    import PracticeSessionView from "./PracticeSessionView.svelte";
    import PracticeTopBar from "./PracticeTopBar.svelte";
    import SandboxExperience from "./SandboxExperience.svelte";
    import { clearExamSandbox, createCleanExamSandboxState, enterExamSandbox, type ExamSandboxState } from "../../core/sandboxMode";
    import AdaptiveDiagnosisModal from "./AdaptiveDiagnosisModal.svelte";
    import ShortcutsHelpModal from "./ShortcutsHelpModal.svelte";
    import SessionSheetModal from "./SessionSheetModal.svelte";
    import SocraticGuidanceModal from "./SocraticGuidanceModal.svelte";
    import SiyuanStudioView from "./SiyuanStudioView.svelte";
    import BrowseBatchActionBar from "./BrowseBatchActionBar.svelte";
    import BrowseStudioView from "./BrowseStudioView.svelte";
    import EntryStudioView from "./EntryStudioView.svelte";

    import { printFilteredQuestionSheet, printFilteredAnswerSheet, printFilteredAnswerCard, previewKpMergePlan, previewKpFillPlan, computePaperRecallPreview, computeBankHealthMetricsBundle, computeSyllabusKpStats } from "./services/bankGovernanceService";
    import { executeBankExportAction, exportHealthCsvFile } from "./services/bankExportService";
    import { extractCheckinSettingsFromPlugin } from "./services/checkinBridgeService";
    import { exportImportErrorsCsv, exportBankPackageZip } from "./services/bankPackageService";
    import { type AiTaskLogEntry } from "./services/aiAuditLogService";
    import { ExplainRequestCoordinator } from "./services/aiWorkflowService";
    import { loadReciteModeSetting, buildQuestionTtsText } from "./services/reciteModeWorkflowService";
    import { type SpeechEvalResult } from "./services/speechRecognitionService";
    import { exportItemAnalysisReportCsv, validateAndFlagDispute, validateAndResolveDispute, handleClearDispute } from "./services/disputeGovernanceService";


    import ImageZoomLightbox from "../shared/ImageZoomLightbox.svelte";
    import { archiveWrongItem, unarchiveWrongItem, snoozeWrongItem, restoreWrongItemToActive, extractWrongQueueKpOptions, extractWrongQueueTagOptions, filterAndSortWrongQueue } from "./services/wrongbookDispositionService";
    import { tracebackToSourceBlock, extractWrongQueueDocOptions } from "./services/tracebackService";
    import { buildPracticePaletteCommands } from "./services/practicePaletteService";

    import { copyChallengeCode as serviceCopyChallengeCode } from "./services/challengeService";


    import { pushWrongsToCards, pushSingleWrongToCard, countEliminatedWrongs, calculateClearPercentage, queryArchivedWrongList, queryEliminatedWrongList, manageStubbornWrongsToCards } from "./services/wrongbookEcosystemService";

    import { saveManualDraftAux, loadManualDraftAux, createManualDraftSnapshot } from "./services/manualStudioService";


    import { resolveDailyStudyQueue, formatWeekDayLabel, queryTodayAnsweredIds, computeTodayPracticeQueue } from "./services/dailyPlanService";

    import { exportWrongbookToDoc, extractKpRoots } from "./services/bankDocSyncService";

    import { resolveSectionNodeLabel } from "./services/sectionTreeService";
    import { computeSessionKpBreakdown, hydratePracticeBootResumables } from "./services/sessionLifecycleService";


    import { searchSiyuanDocCandidates, extractFromSingleSiyuanDoc, extractFromBatchSiyuanDocs, toggleSelectAllDocCandidates } from "./services/docImportClozeService";


    import { openSiYuanTarget } from "./services/backlinkNavigationService";

    import { executeBrowseQuestionFilter } from "./services/browseFilterService";
    import { markAncestorSiblingsInert } from "../shared/drawerAccessibility";
    import { getQuestionScratchpadContent, copyScratchpadText, type ScratchpadStore, type ScratchpadMode } from "./services/scratchpadWorkflowService";
    import ManualStudioView from "./ManualStudioView.svelte";
    import OcclusionEditor from "./OcclusionEditor.svelte";
    import Icon from "../shared/Icon.svelte";
    import Palette from "../shared/Palette.svelte";

    let tabAssembleOpen = $state(false);
    let tabAssembleQuestions = $state<Question[]>([]);
    // T-P1-09 30 秒可逆体验沙盒：纯内存状态，不读写真实题库/作答流水/storage。
    let sandboxState = $state<ExamSandboxState>(createCleanExamSandboxState());
    let sandboxOpen = $state(false);
    function enterSandboxExperience(): void {
      sandboxState = enterExamSandbox(sandboxState);
      sandboxOpen = true;
    }
    function resumeSandboxExperience(): void {
      if (!sandboxState.active) sandboxState = enterExamSandbox(sandboxState);
      sandboxOpen = true;
    }
    function clearSandboxExperience(): void {
      sandboxState = clearExamSandbox();
      sandboxOpen = false;
      showMessage(t("sandbox.cleared", "沙盒已一键清空，零残留"), 2200);
    }
    import { SvelteMap } from "svelte/reactivity";
    import Rail from "../shared/Rail.svelte";
    import { escapeHtml, renderInlineText } from "../../libs/sanitize";
    import { summarizeLoad } from "@/ai/flashCandidates";

    import { SAMPLE_QUESTION_COUNT } from "@/core/sampleBank";
    import { computePageSlice } from "@/core/listWindow";
    import { resolveInitialActiveBankId } from "./services/bankLifecycleService";
    import { type BankMetrics } from "./services/bankStatsService";
    import { answerChoices, isChoiceQuestion, removeChoiceOption } from "@/core/answerChoices";
    import { isQuestionDisputed, type DisputeReason } from "@/core/dispute";
    import { isStubbornWrong, getStubbornRemediation } from "@/core/stubborn";
    import type { ParsedClozeItem } from "@/core/cloze";
    import { buildMaterialGroupContext, formatMaterialGroupHeader } from "@/core/materialContext";
    import { resolveFeedbackTimingMode, type GroupBatchSummary } from "@/core/feedbackTiming";
    import { type ItemAnalysisReport } from "@/core/itemAnalysis";
    import { getQuestionLifecycle, isAttemptVersionDrifted, LIFECYCLE_LABELS, type QuestionLifecycleStatus } from "@/core/revision";
    import { consumePendingPracticeView, isCurrentPracticeViewRequest } from "@/core/pluginTab";
    import { dailyTrend } from "@/core/weekly";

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


    let speedDrillEnabled = $state(readLocal("lv-exam/speed-drill") === "1");
    let hotkeysHelpOpen = $state(false);
    let paperGridModalOpen = $state(false);
    let shortLinedPaper = $state(readLocal("lv-exam/lined-paper") === "1");
    let studyFontSize = $state<"normal" | "large" | "xlarge">((readLocal("lv-exam/font-scale") as any) || "normal");


    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let touchPreventSwipe = false;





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





    // 题库管理中心与集市状态
    let bankMetrics = $state<Record<string, BankMetrics>>({});
    let metricsRefreshing = $state(false);
    let marketplaceReturnView = $state<View>("banks");
    let sessionSheetOpen = $state(false);



    let lastSavedWrongbookDoc = $state<{ docId: string; title: string } | null>(null);
    let lastSyncedDocs = $state<{
      overviewDocId?: string;
      bankDocId?: string;
      wrongbookDocId?: string;
      actionJournalDocId?: string;
    } | null>(null);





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




    /** 63-03 改答轨迹：qid → {首答, 每次修改}。非响应式存储（仅提交时读取）；
     *  原因弹层可见性是 UI 态单独管理。上限截断/取消不记等语义在 answerTrail.ts */
    const trails = new SvelteMap<string, AnswerTrail>();
    let reasonPromptQid = $state("");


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



    /** 答前置信自评（U12 最小）：随本次 attempt 落流水；提交后不可改写最初记录 */
    let confidenceSel = $state<"sure" | "fuzzy" | "guess" | "">("");



    let draftSaveTimer: ReturnType<typeof setTimeout> | null = null;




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

    /** 记录当前题的自评（冻结快照；未评完也可记录，快照如实标注 unratedCount） */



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



    /** 题库 CSV 导出（TODO 8 组 lite）：官方模板表头，Excel 可直接编辑后重导入 */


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



    let batchCardBusy = $state(false);










    /** 最近一次批量编辑的持久化（43-06 剩余）：重载后仍可逆向撤销；换库不误撤 */
    let batchUndo = $state<null | { changes: import("@/core/batchEdit").BatchChange[]; bankId: string; at: number }>(null);
    const batchUndoHere = $derived(!!batchUndo && batchUndo.bankId === activeBankId);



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







    // ---------- 勘误回导（57 lite）：导出模板（qid+当前值）→ 线下修订 → 回导 dry-run → 批量应用（撤销基线共用） ----------
    let errataOpen = $state(false);
    let errataPlan = $state<import("@/core/errata").ErrataPlan | null>(null);
    let errataErrors = $state<{ row: number; reason: string }[]>([]);
    let errataBusy = $state(false);
    let errataNote = $state("");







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


    const previewKpMerge = () => { const res = previewKpMergePlan(questions, kpMergeFrom, kpMergeTo, t); kpNote = res.note; kpMergePlan = res.plan; };
    const previewKpFill = () => { const res = previewKpFillPlan(questions, kpFillKp, t); kpNote = res.note; kpFillPlan = res.plan; };
    /** 应用治理变更：与批量编辑共用 SaveGate 闸与撤销基线（撤销走同一 batchedit/last） */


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






    // ---------- 题目生命周期流转（43-01：draft ↔ review ↔ published ↔ deprecated） ----------
    let peekLifecycleBusy = $state(false);
    let peekLifecycleError = $state<Record<string, string>>({});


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



    const downloadItemAnalysisCsv = exportItemAnalysisReportCsv;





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
          void retryCheckinPending().catch((e: unknown) => showMessage(sanitizeLvUserError(e), 3600, "error")); // 48-03：上次未写入的打卡事件原引用补写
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











    // ---------- 题目↔资料关联（120-05 lite）：题目回 PDF 页/视频时间点；快照式视图保响应 ----------
    let qrefView = $state<Record<string, { title: string; label: string; stale: boolean } | null>>({});
    let qrefFormFor = $state("");
    let qrefMatId = $state("");
    let qrefPage = $state("");
    let qrefTime = $state("");
    let qrefError = $state("");
    let qrefBusyFor = $state("");
    let qrefActionError = $state<Record<string, string>>({});









    // ---------- 作答回执下钻（U14 lite：当时作答/判定/信心/受助/先回忆/用时；错题回执可接 AI 错因假设） ----------
    let receiptOpenFor = $state("");
    let receiptCache = $state<import("../../core/types").AttemptEvent[]>([]);
    let receiptBusy = $state("");
    let receiptMisdiagnosis = $state<Record<string, string>>({});
    let receiptStored = $state<{ text: string; at: number; adoptedAt?: number } | null>(null);
    let receiptAbortCtrl: AbortController | null = null;





    /** 按选定回执（而非当前会话）做错因假设：证据取自该次作答事件本身（U14 口径） */


    // ---------- AI 闪卡候选（116-03 T10：最小卡/拆卡理由；先展示卡数/负荷/来源，确认后才建卡） ----------
    let flashBusy = $state("");
    let flashCommitBusy = $state("");
    let flashCandidates = $state<Record<string, import("@/ai/flashCandidates").FlashCandidateResult>>({});
    let flashError = $state<Record<string, string>>({});
    let flashAbortCtrl: AbortController | null = null;











    /** 记忆当前题库（多库切换/建库/移出后统一走这里） */


    /** 多库切换（真机走查补齐）：切库后题目/计划随 activeBankId 重载 */


    /** 移出题库管理（app.removeBank）：仅移出注册表，笔记本本体保留可手动删 */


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
        await resetExamSettings({
          i18n: (plugin as any).i18n,
          defaults: (plugin as any).settingDefaults,
          utils: (plugin.settingUtils as any) ?? null,
        });
      },
    }));



    /** 47-02 lite：首用引导（有题库 + 零作答记录 + 未跳过时显示；产生首个作答后自动消失） */
    let onboardingDismissed = $state(readLocal("lv-exam-onboarded") === "1");
    const onboarding = $derived(
      hasBank && questionsLoaded && questions.some((q) => q.type !== "material") && !onboardingDismissed && view === "entry" && !!app && app.attempts.all().length === 0,
    );

    /** 会话启动失败可见化（47-06 lite）：单活动冲突/离线等不再静默吞掉。
     *  40-05 活动会话协商：冲突时提供「放弃当前并新开」（旧会话有 checkpoint，可恢复） */




    /** 其他板块移交的题目集：题目 ID 与题库 ID 必须成对校验，防止会话写入错误题库。 */
    let externalStartBusy = $state(false);




    /** 错题本行级重练：单题会话（与 open-question 总线同路径，mode=wrong） */


    /** 举一反三（中公杀招，PRD §4）：按考点推荐同考点变式题练习 */








    let blindFlashMode = $state(false);
    let blindFlashRevealed = $state(false);



    let blindFlashBusy = false;


    let wrongBusyId = $state("");
    /** 错题手动处置（已掌握）：确认后写入；失败时保留队列项并允许重试 */


    let bulkMasterBusy = $state(false);
    /** 全部标为已掌握（批量处置）：逐题调用同 API，带确认 */


    // ---------- 收藏（exam-fav；E 键 + 星标 + 过滤） ----------
    let favBusy = $state(false);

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

    /** 53-01 lite：今日计划分钟预算（与 plan 同步重算） */
    let planTime = $state<import("@/core/timeBudget").TimeEstimate | null>(null);
    /** 53-02 lite：多考期清单（按剩余天数升序；入口页展示全部未来考期 chips） */
    let examProfileList = $state<import("@/core/planner").ExamProfile[]>([]);
    /** 44-05 lite：昨日计划轨迹（缺席连续计数；入口页 chip） */
    let planTrace = $state<import("@/core/planner").PlanTrace | null>(null);



    /** 每日任务直接使用计划队列（零决策入口） */


    // ---------- 背诵（S4 lite） ----------
    /** 跳回源笔记精确位置（iDoRecall 范式 lite：doc zoomIn 到题目块，支持分屏） */











    /** 错题册导出：Markdown 文档写入题库"导出"区（支持考点/错因/时间过滤） */
    let expKp = $state("");
    let expReason = $state("");
    let expDays = $state(0);
    const expKpRoots = $derived(extractKpRoots(questions));

    // ---------- 挑战码（友谊赛复制/导入：含答案，双方本地判分） ----------
    const copyChallengeCode = () => serviceCopyChallengeCode(questions, bankName, showMessage, t);



    const exportWrong = () =>
      exportWrongbookToDoc(app, activeBankId, bankName, { kpRoot: expKp || undefined, reason: expReason || undefined, sinceDays: expDays || undefined }, showMessage, offline, t);

    let syncDocsBusy = $state(false);










    /** 官方 Excel 模板下载（按需加载 studio-import 分包） */


    // ---------- 题库包分享（.sy.zip 原生格式） ----------
    const exportBank = () => exportBankPackageZip(app, activeBankId, showMessage, offline, t);

    /** 拖拽导入（TODO 18 组）：xlsx/csv → 跳转导入工坊分包；sy.zip → 题库包导入 */


    /** 构造伪 input 对象（复用 onExcelFile/importBank 的取文件逻辑） */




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








    /** 多轮历史持久化（27 P3）：保存到插件存储，重载后可继续追问；仅保留最近 10 题 */


    /** AI 发送记录（U23/41-01 lite）：本地留存实际 payload（信封+消息），供"我发送了什么"审计 */


    let aiTaskLog = $state<AiTaskLogEntry[]>([]);

    let explainFollowUp = $state("");
    let explainSaveBusy = $state(false);
    let explainSavedQid = $state("");
    let explainSaveError = $state("");
    let explainSaveErrorQid = $state("");









    /** 114-01 一次一层提示：提交前后均可逐层申请；≤2 选项题型 L2 后转正式揭示；泄露守卫拦截疑似泄题层 */


    /** 泄露守卫：用户明确选择查看 → 记为受助-揭示（help=reveal），层级照常推进 */




    // ---------- 纯听题 lite（TTS + 遮罩） ----------
    let pureListen = $state(false);
    /** 背题模式（华图杀招，PRD §3）：开着时每题自动展示答案与解析，跳过提交判分，适合考前突击。localStorage 持久化 */
    let reciteToggle = $state(loadReciteModeSetting(readLocal));
    let reciteSubmitTimer: ReturnType<typeof setTimeout> | null = null;


    $effect(() => {
      if (view !== "session") clearReciteSubmitTimer();
    });


    /** 纯听题完整态：切题时自动朗读新题 */
    $effect(() => {
      const q = view === "session" ? session?.current : null;
      if (q && pureListen) ttsSpeak(buildQuestionTtsText(q));
    });



    // ---------- 转卡 ----------
    let cardResult = $state("");


    // ---------- 举一反三 ----------


    // ---------- 薄弱标签特训（benchmark-fusion，Kangaroo 标杆）----------
    let weakDrillBusy = $state(false);
    /** 「立即针对薄弱点再练 10 题」：会话内正确率 < 60% 的考点根标签 →
     *  历史错题优先 → 未做新题补充 → 已做对兜底（sampleWeakSpotDrill 三层抽样），10 题成卷。 */




    let reciteDiscardBusy = $state(false);




    let resumeBusy = $state(false);


    // ---------- 打卡桥（48-03 lite）：结算自动同步 + 待重试持久化 + 重载补写 ----------
    let checkinStatus = $state<import("@/core/checkinBridge").CheckinSyncStatus | null>(null);
    let checkinNote = $state("");
    const checkinSettings = () => extractCheckinSettingsFromPlugin(plugin);


    /** 48-04 lite：打卡→考试只读投影——桥开启时读取连续天数（只读、失败安静、不自算 streak） */
    let checkinStreak = $state<number | null>(null);


    /** 44-01：结算页错题回看展开态 */
    let reviewOpen = $state(false);
    /** 52-02 lite：先回忆模式（按题开关，切题重置）；recallDraft 与作答草稿分离、不入正式答案 */
    let hideOptions = $state(false);
    let recallDraft = $state("");
    /** 52-04 lite：自诊断复盘缓存（qid → {text, at}；结算页回看与编辑） */
    let reflections = $state<Record<string, { text: string; at: number }>>({});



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


    // ---------- AI 错因假设（116-01 T08：事实→假设→验证行动；假设与用户复盘独立，采纳由用户操作） ----------
    let misdiagnosisBusy = $state("");
    let misdiagnosisText = $state<Record<string, string>>({});
    let misdiagnosisAbortCtrl: AbortController | null = null;



    /** 本次会话该题最近一次作答的 confidence/help（流水口径；无记录=缺证据，模板如实标注） */




    /** 采纳：把假设并入用户复盘，显式标注「AI 参考（未确认）」——用户标签与 AI 假设独立 */

    /** 114-01 / 63-02：本会话受助与暴露事实统一收纳进 SessionState，重载后完整保留 */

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
    let wrongShuffleOptions = $state(readLocal("lv-exam/wrong-shuffle-options") !== "0");
    let drillDifficulty = $state("");
    // 三个会话偏好此前只读不写，重开页签即复位；这里补持久化。
    $effect(() => {
      writeLocal("lv-exam/auto-next", autoNextOnCorrect ? "1" : "0");
      writeLocal("lv-exam/shuffle-options", shuffleOptions ? "1" : "0");
      writeLocal("lv-exam/wrong-shuffle-options", wrongShuffleOptions ? "1" : "0");
      writeLocal("lv-exam/speed-drill", speedDrillEnabled ? "1" : "0");
    });








    /** 55-05：重置当前题的自评 UI 草稿（选择与备注），不动已记录存档 */

    let lastSubmitAt = 0;
    let lastNextAt = 0;




    /** 键盘 K 回到上一题：PracticeSession 是类实例，游标变化后必须推进响应式镜像。 */


    let sessionFinishing = false;


    const syncWrongbookToCards = () =>
      pushWrongsToCards(app, activeBankId, bankName, questions.filter((q) => filteredWrongQueue.some((w) => w.qid === q.id)), hasCardsPlugin, showMessage, t);

    const syncSingleWrongToCard = (qid: string) =>
      pushSingleWrongToCard(app, activeBankId, bankName, questions.find((q) => q.id === qid), hasCardsPlugin, showMessage, t);

    /** E-06：顽固错题托管闪卡（FSRS 间隔排期；未装闪卡提示降级） */
    const manageStubbornToCards = () =>
      manageStubbornWrongsToCards(app, activeBankId, bankName, wrongList, questionMap, hasCardsPlugin, showMessage, t);

    /** 44-09 撤销作答：在反馈态下撤回刚才误触的提交，恢复原草稿并安全回滚作答流水 */


    /** 结算页错题批量转卡（LeetFlash 零成本化）：一次点击入 FSRS 队列（按块幂等，重复转卡自动跳过） */


    let cbmPushCardsBusy = $state(false);
    /** Wave 1B 考后 CBM 高危盲区/脆弱伪掌握 → 闪卡定向卡组（携 custom-exam-qid + 显式 callerProof，零拷贝同块联动） */


    // ---------- 下一行动（U15 lite）：结算页错题加入持久化行动（去重） ----------
    let actionBusy = $state(false);
    let actionNote = $state("");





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





    let manualSymbolTab = $state<"math" | "pinyin" | "phonetic">("math");


    let ocrModalOpen = $state(false);
    let ocrInputText = $state("");







    let ocrUploadBusy = $state(false);
    let ocrAbortCtrl: AbortController | null = null;
    let manualImageBusy = $state(false);
    let lastPastedManualImage = $state<{ file: File | Blob; assetPath: string } | null>(null);













    let printWrongBusy = $state(false);
    let cheatSheetBusy = $state(false);



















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









    /** 遮挡编辑器裂变题入库：逐题写当前题库，失败题逐条回传不中断（40-03 写入容错口径） */




    /** 120-06 最低查看：assets → 内核静态 URL（浏览器原生看 PDF/播媒体）；link → 经隐私闸打开 */
    /** 73-02 lite：外链隐私闸——link 类素材打开前显示完整目的地，默认不自动请求；
     *  资产类（本地内核静态文件）不受闸。取消时复制链接，可到外部浏览器打开。 */


    /** 73-02：题面富文本链接只能经外链闸打开，避免 {@html} 中的 href 直达网络。 */


    let favOnly = $state(false);
    // 浏览工具「更多」菜单：开启中任一维护面板时按钮出点标；Esc 关闭（ARIA menu 惯例）
    let moreOpen = $state(false);
    let moreRoot = $state<HTMLDivElement | null>(null);
    let morePop = $state<HTMLDivElement | null>(null);
    let moreFocusTimer: ReturnType<typeof setTimeout> | null = null;



    /** 题库浏览真分页 + 虚拟列表（T-W4-05：默认每页 30 题，支持 30/50/100 切页与千题虚拟滚动） */
    let browsePage = $state(1);
    let browsePageSize = $state(30);
    let browseVirtualMode = $state(false);
    let searchText = $state("");
    /** 搜索防抖（体验/perf）：大题库逐键全量过滤掉帧；180ms 尾随，编程赋值走 setSearch 即时生效 */
    let searchDebounced = $state("");

    $effect(() => {
      const v = searchText;
      const t = setTimeout(() => { searchDebounced = v; }, 180);
      return () => clearTimeout(t);
    });
    /** 65-01 lite：结构化筛选——题型/来源/仅错题（与搜索词叠加；命中数在工具栏实时可见） */
    let filterType = $state("");
    let filterDifficulty = $state("");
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
        filterDifficulty,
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
    const browseSlice = $derived(computePageSlice(filteredQuestions, browsePage, browsePageSize));
    const shownQuestions = $derived(browseVirtualMode ? filteredQuestions : browseSlice.items);
    const hasMore = $derived(!browseVirtualMode && browseSlice.hasNext);

    $effect(() => {
      void activeBankId;
      void searchDebounced;
      void filterType;
      void filterDifficulty;
      void filterStatus;
      void filterSource;
      void filterDays;
      void filterWrong;
      void filterDispute;
      void filterHelp;
      void favOnly;
      void filterUserTag;
      void filterOrphanKind;
      void sectionSel;
      void browsePageSize;
      browsePage = 1;
    });

    $effect(() => {
      if (browsePage > browseSlice.totalPages) {
        browsePage = browseSlice.totalPages;
      }
      if (browseVirtualMode && filteredQuestions.length <= browsePageSize) {
        browseVirtualMode = false;
      }
    });

    // ---------- 命名智能视图（43-05 lite）：浏览过滤保存/复用/删除 ----------
    let smartViews = $state<import("@/core/smartViews").SmartView[]>([]);
    let selectedView = $state("");
    let smartViewBusy = $state(false);
    let smartViewError = $state("");
    let smartViewLoadBusy = $state(false);
    let smartViewLoadFailed = $state(false);

    /** 当前过滤态 → 视图快照（43-05：过滤条件+题库身份+schema 版本一起存） */

    /** 应用视图：跨库视图显式确认（不静默改变含义）；应用后过滤三件套整体切换 */

    /** 一键放宽：清空全部浏览筛选（搜索/题型/来源/仅错题/仅受助/时间/收藏/章节/命名视图） */



    /** 错题本/块菜单/浏览详情 → 单题会话（qid 定位；首次挂载 questions 未加载，先按库拉取） */


    // ---------- 浏览详情：展开/文档跳转/反链 ----------
    let expandedId = $state("");
    let peekHideAnswer = $state(true);
    const activePeekQuestion = $derived(expandedId ? questionMap.get(expandedId) ?? null : null);
    const currentPeekIndex = $derived(
      activePeekQuestion ? shownQuestions.findIndex((q) => q.id === activePeekQuestion.id) : -1,
    );
    const hasPrevPeek = $derived(currentPeekIndex > 0);
    const hasNextPeek = $derived(currentPeekIndex >= 0 && currentPeekIndex < shownQuestions.length - 1);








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






    // ---------- 52-08 演算草稿纸浮层（Scratchpad） ----------
    let scratchpadOpen = $state(false);
    let scratchpadStore = $state<ScratchpadStore>({});
    let scratchpadShared = $state("");
    let scratchpadMode = $state<ScratchpadMode>("per_question");





    const currentScratchpadText = $derived.by(() => {
      void sessionRev;
      return getQuestionScratchpadContent(scratchpadStore, session?.current?.id, scratchpadMode, scratchpadShared);
    });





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







    // 思源标签与闪卡题库提取状态
    let selectedTag = $state("#考点");
    let customTagInput = $state("");
    let taggedBlocks = $state<Array<{ id: string; content: string; displayContent?: string; rootId: string; hpath: string }>>([]);
    let tagSearchBusy = $state(false);





    // 思源文档导入状态
    let docSearchQuery = $state("");
    let siyuanDocCandidates = $state<Array<{ id: string; title: string; hpath: string; box: string }>>([]);
    let siyuanDocBusy = $state(false);
    let selectedDocIds = $state<Record<string, boolean>>({});
    const selectedDocCount = $derived(Object.keys(selectedDocIds).length);











    const toggleSelectAllDocs = () => { selectedDocIds = toggleSelectAllDocCandidates(siyuanDocCandidates, selectedDocIds); };

    const pickAndImportSiyuanDoc = (docId: string, title: string) =>
      runDocExtract(() => extractFromSingleSiyuanDoc(app, docId, title, { profile: importDocProfile }), "提取失败");

    const importAllSearchedDocs = () => {
      if (!siyuanDocCandidates.length) return;
      return runDocExtract(() => extractFromBatchSiyuanDocs(app, siyuanDocCandidates.map((d) => d.id), { profile: importDocProfile }), "批量提取失败", 3500);
    };









    /** 46-03：入库进度与取消（取消在文档间生效；已写文档保留，可用批次撤销整批回退） */
    let commitProgress = $state<{ done: number; total: number } | null>(null);
    let commitCancelRequested = $state(false);



    /** 渲染式抽查（2.3/U07 前半）：随机抽 3 题按真实渲染管线出预览 */
    let spotBusy = $state(false);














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
    sandboxActive={sandboxState.active}
    onsandboxEnter={enterSandboxExperience}
    onsandboxOpen={resumeSandboxExperience}
    onsandboxClear={clearSandboxExperience}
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
      onstartDrill={(mode) => void startDrill(mode, mode === "quick" ? drillDifficulty : undefined)}
      bind:drillDifficulty
      bind:shuffleOptions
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
            showMessage(sanitizeLvUserError(e), 3500, "error");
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
      onshuffleToggle={(next) => { if (session?.state.mode === "wrong") wrongShuffleOptions = next; }}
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
            showMessage(`错因保存失败：${sanitizeLvUserError(e)}`, 3500, "error");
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
        wrongShuffleOptions,
        onwrongShuffleOptionsChange: (v: boolean) => { wrongShuffleOptions = v; },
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
      bind:filterDifficulty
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
      browsePage={browseSlice.page}
      {browsePageSize}
      browseTotalPages={browseSlice.totalPages}
      browseStartIndex={browseSlice.startIndex}
      browseEndIndex={browseSlice.endIndex}
      {browseVirtualMode}
      onbrowsePageChange={(p) => { browsePage = Math.max(1, Math.min(browseSlice.totalPages, Math.floor(p) || 1)); }}
      onbrowsePageSizeChange={(sz) => { browsePageSize = sz; browsePage = 1; }}
      onbrowseVirtualModeChange={(v) => { browseVirtualMode = v; }}
      onbrowseLimit200={() => (browsePage = 1)}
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
          sylError = sanitizeLvUserError(e);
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
      onloadMore={() => (browsePage = Math.min(browseSlice.totalPages, browsePage + 1))}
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
      conflictContext={view === "session" && session?.current ? {
        questionType: session.current.type,
        choiceCount: session.current.options?.length ?? 0,
        hasFeedback: !!feedback,
        feedbackVerdict: feedback?.verdict,
      } : undefined}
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
  <SandboxExperience
    open={sandboxOpen}
    model={sandboxState}
    {t}
    onstate={(next) => { sandboxState = next; }}
    onclear={clearSandboxExperience}
    onclose={() => { sandboxOpen = false; }}
  />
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
