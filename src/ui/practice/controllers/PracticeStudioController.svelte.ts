/* T-W3-04: studio controller extracted from PracticeTab.svelte.
   State stays reactive in PracticeTab; this controller receives it through the host bridge. */
import { updateCorrectOptionIndex, normalizeDraftFormulas, executeSwitchManualTypeWithConfirm, assembleManualFormData, processAndSaveManualQuestion, appendQuestionMirrorToSourceNote, computePostSaveManualReset, clearManualDraftAux, createBlankManualFormState } from "../services/manualStudioService";
import { parseOcrFormResult, processOcrImageUpload, uploadManualAssetImage, findImageInClipboard } from "../services/manualOcrService";
import { assembleAndLaunchWrongMock } from "../services/wrongbookEcosystemService";
import { executeBankExportAction, printWrongSheet as servicePrintWrongSheet } from "../services/bankExportService";
import type { Question } from "../../../core/types";
import { executeDrillVariantWorkflow, executeMotherQuestionWorkflow } from "../services/variantDrillService";
import { diagnoseQuestionRootCauses } from "@/core/diagnosticEngine";
import type { QuestionLifecycleStatus } from "@/core/revision";
import { tick } from "svelte";
import { shouldAutoFocusOnOpen } from "@/libs/mobileFocusGuard";
import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
import { confirmDialogSync } from "@/libs/dialog";
import { SvelteMap } from "svelte/reactivity";
import { filterUnconfirmedQuestions, executeTrialImport } from "../services/bankPackageService";
import type { PracticeSession } from "@/core/session";
import { applyScratchpadInput, applyClearScratchpad } from "../services/scratchpadWorkflowService";
import { extractFromBatchSiyuanDocs, searchSiyuanDocCandidates, toggleClozeSupportMode, parseClozeItems, assembleClozeImportReport } from "../services/docImportClozeService";
import type { ImportReport } from "../../../importer/pipeline";
import { executeCommitImport, executeAnswerUpdates, buildRetryMissingReport } from "../services/importExecutionService";
import { executeSpotCheckRender, prepareRowFixInitialState } from "../services/spotCheckService";
import { loadChunk } from "@/libs/chunk-loader";
import { recognizeImageBlobWithFallback } from "../services/pdfOcrService";

export function createPracticeStudioController(host: any) {
function clearManualValidation() {
      host.manualErrorMsg = "";
      host.manualErrorField = "";
    }

function setCorrectOption(i: number) {
      host.mAnswer = updateCorrectOptionIndex(host.mAnswer, i, host.mType === "multiple");
    }

function insertMathSnippet(snippet: string) {
      host.mStem = (host.mStem ? host.mStem + " " : "") + snippet;
      host.clearManualValidation();
    }

function openOcrModal() {
      host.ocrInputText = "";
      host.ocrModalOpen = true;
    }

function applyOcrForm(form: import("../services/manualOcrService").OcrFormResult) {
      host.mType = form.type;
      host.mStem = form.stem;
      host.mOptions = form.options;
      host.mAnswer = form.answer;
      if (form.analysis) host.mAnalysis = form.analysis;
      if (form.kp) host.mKp = form.kp;
      host.ocrModalOpen = false;
      host.clearManualValidation();
    }

function applyOcrFill() {
      const parsed = parseOcrFormResult(host.ocrInputText);
      if (!parsed) return;
      host.applyOcrForm(parsed);
      host.showMessage(host.t("manual.ocrDone"), 3000, "info");
    }

function cancelOcrImageUpload() {
      host.ocrAbortCtrl?.abort();
    }

async function handleOcrImageFile(file: File | Blob, existingAssetPath?: string) {
      if (host.ocrUploadBusy || !host.app) return;
      const ctrl = new AbortController();
      host.ocrAbortCtrl = ctrl;
      host.ocrUploadBusy = true;
      try {
        const ocrEndpoint = String(host.plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
        const res = await processOcrImageUpload(host.app, file, host.t, ctrl.signal, {
          assetPath: existingAssetPath,
          ocrEndpoint,
        });
        if (res.cancelled || ctrl.signal.aborted) {
          host.showMessage(host.t("e2.practice.imageOcrCancelled", "已取消图片 OCR 识别"), 2200, "info");
          return;
        }
        if (res.form) {
          host.applyOcrForm(res.form);
          host.lastPastedManualImage = null;
        }
        host.showMessage(res.message, res.isError ? 4000 : 3000, res.isError ? "error" : "info");
      } finally {
        if (host.ocrAbortCtrl === ctrl) host.ocrAbortCtrl = null;
        host.ocrUploadBusy = false;
      }
    }

function onFileInputChange(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) {
        void host.handleOcrImageFile(file);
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
      if (!host.app || host.manualImageBusy) return;
      host.manualImageBusy = true;
      try {
        const res = await uploadManualAssetImage(host.app, file);
        if (!res.success || !res.markdown || !res.assetPath) {
          host.showMessage(res.message, 3800, "error");
          return;
        }
        if (targetField === "analysis") {
          host.mAnalysis = host.insertTextAtCursorOrAppend(host.mAnalysis, res.markdown, targetEl);
        } else if (targetField === "answer") {
          host.mAnswer = host.insertTextAtCursorOrAppend(host.mAnswer, res.markdown, targetEl);
        } else if (targetField.startsWith("option-")) {
          const optIdx = parseInt(targetField.slice(7), 10);
          if (!Number.isNaN(optIdx) && optIdx >= 0 && optIdx < host.mOptions.length) {
            host.mOptions[optIdx] = host.insertTextAtCursorOrAppend(host.mOptions[optIdx] ?? "", res.markdown, targetEl, true);
            host.mOptions = [...host.mOptions];
          } else {
            host.mStem = host.insertTextAtCursorOrAppend(host.mStem, res.markdown, targetEl);
          }
        } else {
          host.mStem = host.insertTextAtCursorOrAppend(host.mStem, res.markdown, targetEl);
        }
        host.clearManualValidation();
        host.lastPastedManualImage = { file, assetPath: res.assetPath };
        host.showMessage(res.message + host.t("e2.practice.imageOcrHintSuffix", "（若需识字可点「识图转文字」）"), 3600, "info");
      } finally {
        host.manualImageBusy = false;
      }
    }

function onManualPaste(e: ClipboardEvent) {
      const file = findImageInClipboard(e);
      if (!file) return;
      e.preventDefault();
      if (host.ocrModalOpen) {
        void host.handleOcrImageFile(file);
        return;
      }
      const targetEl = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement
        ? e.target
        : null;
      const targetField = targetEl?.dataset?.manualField || "stem";
      void host.handleDirectPasteManualImage(file, targetField, targetEl);
    }

async function launchWrongbookMockExam() {
      if (!host.filteredWrongQueue.length || !host.app) return;
      // 只取当前筛选出的错题：qid 集合随蓝图固定卷面，避免开考时整库重抽
      const qids = host.filteredWrongQueue.map((w) => w.qid);
      await assembleAndLaunchWrongMock(host.app, host.activeBankId, (bp) => { host.plugin.openMock?.(bp); }, host.showMessage, host.t, qids);
    }

async function exportCheatSheet() {
      if (host.cheatSheetBusy || !host.app) return;
      host.cheatSheetBusy = true;
      try {
        await executeBankExportAction("cheat_sheet", host.app, host.activeBankId, host.bankName, host.showMessage, host.t);
      } finally {
        host.cheatSheetBusy = false;
      }
    }

async function startQuickPractice(targetQuestions: Question[], toastMessage?: string) {
      await host.safeStart(targetQuestions, "quick", () => {
        host.enterSessionView();
        host.restoreQuestionControls();
        if (toastMessage) host.showMessage(toastMessage, 3000, "info");
      });
    }

async function drillVariantFor(q: Question) {
      await executeDrillVariantWorkflow({
        app: host.app,
        q,
        showMessage: host.showMessage,
        startPractice: (qs, toast) => host.startQuickPractice(qs, toast),
      });
    }

async function traceMotherQuestion(target: Question) {
      await executeMotherQuestionWorkflow({
        app: host.app,
        target,
        showMessage: host.showMessage,
        startPractice: (qs, toast) => host.startQuickPractice(qs, toast),
      });
    }

function handleDiagnosePrereqs(q: Question) {
      if (!q || !host.app) return;
      const wrongIds = new Set<string>(host.app.wrongItems().map((w: any) => w.qid));
      const attemptsList = (host.app.attempts?.all?.() ?? []).map((e) => ({
        questionId: e.qid,
        correct: e.verdict === "correct",
      }));
      host.diagnosisModal = diagnoseQuestionRootCauses(q, host.questions, attemptsList, wrongIds);
    }

async function printWrongSheet(type: "question" | "answer" | "retest" | "interactive") {
      if (host.printWrongBusy || !host.activeBankId || !host.filteredWrongQueue.length) return;
      host.printWrongBusy = true;
      try {
        await servicePrintWrongSheet({
          type,
          activeBankId: host.activeBankId,
          bankName: host.bankName,
          wrongQids: host.filteredWrongQueue.map((w) => w.qid),
          allQuestions: host.questions,
          showMessage: host.showMessage,
          t: host.t,
        });
      } finally {
        host.printWrongBusy = false;
      }
    }

function normalizeManualFormulas() {
      const res = normalizeDraftFormulas(host.mStem, host.mOptions, host.mAnalysis);
      host.mStem = res.stem;
      host.mOptions = res.options;
      host.mAnalysis = res.analysis;
      host.showMessage(host.t("manual.formulaDone"), 2500, "info");
    }

async function switchManualType(nextType: typeof host.mType) {
      const { confirmDialogSync } = await import("../../../libs/dialog");
      const res = await executeSwitchManualTypeWithConfirm({
        currentType: host.mType,
        nextType,
        stem: host.mStem,
        options: host.mOptions,
        answer: host.mAnswer,
        analysis: host.mAnalysis,
        confirmDialogSync,
        t: host.t,
      });
      if (!res.confirmed || !res.cleanState) return;
      host.mType = nextType;
      const clean = res.cleanState;
      host.mAnswer = clean.answer;
      host.mOptions = clean.options;
      host.mSpecOpen = clean.specOpen;
      host.mSpecUnit = clean.specUnit;
      host.mSpecAbsTol = clean.specAbsTol;
      host.mSpecRelPct = clean.specRelPct;
      host.mSpecAltUnits = clean.specAltUnits;
      host.clearManualValidation();
    }

function currentManualFormData(statusToSave?: QuestionLifecycleStatus) {
      const form = assembleManualFormData({
        type: host.mType, stem: host.mStem, options: host.mOptions, answer: host.mAnswer,
        analysis: host.mAnalysis, expansion: host.mExpansion, kp: host.mKp, secondaryKps: host.mSecondaryKps, prerequisites: host.mPrerequisites, source: host.mSource, group: host.mGroup, status: host.mStatus,
        specOpen: host.mSpecOpen, specUnit: host.mSpecUnit, specAbsTol: host.mSpecAbsTol, specRelPct: host.mSpecRelPct, specAltUnits: host.mSpecAltUnits,
        orderIndependent: host.mSpecOrderIndependent,
        rubricOpen: host.mRubricOpen, rubricText: host.mRubricText, studyLang: host.mStudyLang, studyPhonetic: host.mStudyPhonetic,
        family: host.mFamily,
      }, statusToSave);
      if (host.mSourceBlockId) {
        form.sourceBlockId = host.mSourceBlockId;
      }
      return form;
    }

async function saveManual(targetStatus?: QuestionLifecycleStatus, opts?: { syncAppendToNote?: boolean }): Promise<boolean> {
      const statusToSave = targetStatus ?? host.mStatus;
      if (host.mSaving || !host.mStem.trim()) return false;
      const targetBankId = host.activeBankId;
      const formData = host.currentManualFormData(statusToSave);
      const signature = JSON.stringify(formData);
      host.mSaving = true; host.mSaved = ""; host.errorMsg = ""; host.clearManualValidation();
      try {
        const res = await processAndSaveManualQuestion(host.app, targetBankId, formData, host.mRubricRevision);

        if (!res.success) {
          host.manualErrorMsg = res.errorMsg || "保存失败，请检查题目内容";
          host.manualErrorField = res.errorField || "";
          host.showMessage(host.manualErrorMsg, 3600, "error");
          await tick();
          document.querySelector<HTMLElement>(`[data-manual-field="${host.manualErrorField}"]`)?.focus();
          return false;
        }

        let mirrorNoteFailed = false;
        if (opts?.syncAppendToNote && formData.sourceBlockId && res.question && statusToSave === "published") {
          try {
            await appendQuestionMirrorToSourceNote(host.app, formData.sourceBlockId, res.question);
          } catch (syncErr) {
            mirrorNoteFailed = true;
            console.warn("[LvExam] syncAppendToNote failed:", syncErr);
          }
        }

        host.mSaved = res.question!.id;
        host.showMessage(
          mirrorNoteFailed
            ? host.t("e2.practice.mirrorNoteFailed", "试题已成功入库，但同步追加原笔记失败")
            : opts?.syncAppendToNote && formData.sourceBlockId && statusToSave === "published"
              ? host.t("e2.practice.savedWithMirror", "试题已入库并同步追加折叠题块到原笔记 ✓")
              : statusToSave === "draft"
                ? host.t("e2.practice.savedAsDraft", "试题已成功保存为草稿 ✓")
                : host.t("e2.practice.savedSuccess", "试题已成功入库 ✓"),
          2800,
          "info",
        );
        if (signature === JSON.stringify(host.currentManualFormData(statusToSave))) {
          if (host.pinAttributes) {
            // 📌 属性锁定 (AUTH-01)：保留当前题型、考点、出处与标签，只清空题干、选项、答案与解析并聚焦首行
            const reset = computePostSaveManualReset(host.mType, true);
            host.mStem = reset.stem;
            host.mOptions = reset.options;
            host.mAnswer = reset.answer;
            host.mAnalysis = reset.analysis;
            host.mExpansion = reset.expansion;
            host.clearManualValidation();
            void clearManualDraftAux(host.app);
            await tick();
            if (shouldAutoFocusOnOpen()) document.getElementById("lv-manual-stem")?.focus();
          } else {
            host.clearManualFormWithoutConfirm();
          }
        }
        await host.refreshQuestionsAfterWrite(host.questions.length + 1);
        return true;
      } catch (e) {
        const errText = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        host.errorMsg = errText;
        host.manualErrorMsg = errText;
        host.showMessage(host.t("e2.practice.saveFailedDraftKeptPrefix", "保存失败，草稿已保留：") + errText, 4200, "error");
        return false;
      } finally { host.mSaving = false; }
    }

async function overwriteNearDuplicateFromManual(existing: Question): Promise<boolean> {
      if (!host.app) return false;
      const withBlock = existing as Question & { blockId?: string };
      if (!withBlock.blockId) {
        host.showMessage(host.t("practice.nearDupeMissingBlock", "近似重复题缺少思源块身份，无法覆盖；请改用「共存」或「跳过」"), 3400, "error");
        return false;
      }
      const form = host.currentManualFormData("published");
      try {
        await host.app.updateQuestionContent(withBlock as any, {
          stem: form.stem,
          options: form.options,
          answer: form.answer,
          analysis: form.analysis ?? "",
          kp: form.kp ?? "",
          difficulty: existing.difficulty,
          status: "published",
        });
        host.mSaved = existing.id;
        host.showMessage(host.t("practice.nearDupeOverwritten", "已按「覆盖」策略更新近似重复的已有题 ✓"), 2800, "info");
        host.clearManualFormWithoutConfirm();
        await host.refreshQuestionsAfterWrite(host.questions.length);
        return true;
      } catch (e) {
        host.showMessage(host.t("practice.nearDupeOverwriteFailed", "覆盖近似重复题失败：{message}").replace("{message}", sanitizeLvUserError(e)), 3600, "error");
        return false;
      }
    }

function clearManualFormWithoutConfirm() {
      const b = createBlankManualFormState();
      host.mStem = b.stem; host.mOptions = b.options; host.mAnswer = b.answer; host.mAnalysis = b.analysis;
      host.mExpansion = b.expansion;
      host.mKp = b.kp;
      host.mSecondaryKps = b.secondaryKps;
      host.mPrerequisites = b.prerequisites;
      host.mSource = b.source;
      host.mGroup = b.group;
      host.mSpecOpen = b.specOpen; host.mSpecUnit = b.specUnit; host.mSpecAbsTol = b.specAbsTol; host.mSpecRelPct = b.specRelPct; host.mSpecAltUnits = b.specAltUnits;
      host.mSpecOrderIndependent = false;
      host.mRubricOpen = b.rubricOpen; host.mRubricText = b.rubricText; host.mRubricRevision = b.rubricRevision;
      host.mStudyLang = b.studyLang; host.mStudyPhonetic = b.studyPhonetic;
      host.mStatus = b.status;
      host.mFamily = undefined;
      host.mSourceBlockId = "";
      host.draftRestored = false;
      host.clearManualValidation();
      void clearManualDraftAux(host.app);
    }

async function saveOcclusionQuestions(generated: import("@/core/types").Question[]) {
      if (host.occlusionBusy || !generated.length) return;
      host.occlusionBusy = true;
      const targetBankId = host.activeBankId;
      const failed: string[] = [];
      try {
        for (const q of generated) {
          try {
            await host.app.writeManualQuestion(targetBankId, q);
          } catch {
            failed.push(q.stem.split("\n")[0]?.slice(0, 24) || q.id);
          }
        }
        const okCount = generated.length - failed.length;
        if (okCount > 0) {
          host.showMessage(host.t("e2.practice.occlusionSavedPrefix", "遮挡填图题已入库 ") + okCount + host.t("e2.practice.occlusionSavedSuffix", " 道（同族联动）✓"), 3200, "info");
          await host.refreshQuestionsAfterWrite(host.questions.length + okCount);
        }
        if (failed.length) {
          host.showMessage(failed.length + host.t("e2.practice.bulkWriteFailedMid", " 道写入失败：") + failed.join(host.t("e2.practice.listSeparatorSemicolon", "；")), 5200, "error");
        }
      } finally {
        host.occlusionBusy = false;
      }
    }

async function blankManualDraft() {
      const isDirty = Boolean(host.mStem.trim() || host.mAnswer.trim() || host.mAnalysis.trim());
      if (isDirty) {
        const ok = await confirmDialogSync({
          title: "清空并录入新题",
          content: "当前表单中有正在编辑的试题内容，清空后将无法找回。确定要换一道新题吗？",
        });
        if (!ok) return;
      }
      host.clearManualFormWithoutConfirm();
      host.showMessage(host.t("e2.practice.blankManualFormReady", "已准备好空白录题表单"), 2000, "info");
    }

async function commitImport(selectedQuestions?: import("../../../core/types").Question[], _scope: "import" | "siyuan" = "siyuan") {
      const report = host.siyuanImportReport;
      if (!report || host.importBusy) return;
      const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : report.ok;
      if (host.siyuanImportPreviewBankId !== host.activeBankId) {
        host.siyuanImportError = host.t("import.bankChanged");
        host.showMessage(host.siyuanImportError, 3600, "error");
        return;
      }
      const confirmedList = host.siyuanTrialConfirmed;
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
        host.siyuanImportError = msg;
        host.showMessage(msg, 3600, "error");
        return;
      }
      const remaining = filterUnconfirmedQuestions(unblocked, confirmedList);
      if (!remaining.length && !report.updates?.length) {
        host.siyuanImportResult = { written: confirmedList.length, confirmed: confirmedList.length, missing: 0, verified: true };
        host.siyuanRetryPool = [];
        host.siyuanImportReport = null;
        host.siyuanTrialConfirmed = [];
        host.siyuanTrialNote = "";
        return;
      }
      if (await host.runCommit({ ...report, ok: remaining })) {
        host.siyuanTrialConfirmed = [];
        host.siyuanTrialNote = "";
      }
    }

async function trialImport5(selectedQuestions?: import("../../../core/types").Question[], _scope: "import" | "siyuan" = "siyuan") {
      const report = host.siyuanImportReport;
      const confirmedList = host.siyuanTrialConfirmed;
      const sourceOk = Array.isArray(selectedQuestions) ? selectedQuestions : (report?.ok ?? []);
      const targetPool = report ? filterUnconfirmedQuestions(sourceOk, confirmedList) : [];
      if (!report || host.importBusy || !targetPool.length) return;
      if (host.siyuanImportPreviewBankId !== host.activeBankId) {
        const msg = host.t("import.bankChanged");
        host.siyuanImportError = msg;
        host.showMessage(msg, 3600, "error");
        return;
      }
      host.trialBusy = true;
      host.siyuanImportError = "";
      host.siyuanTrialNote = "";
      try {
        const trialSlice = targetPool.slice(0, 5);
        const res = await executeTrialImport(host.app, host.activeBankId, trialSlice, report.batch, host.t);
        host.siyuanTrialConfirmed = [...new Set([...host.siyuanTrialConfirmed, ...res.confirmedIds])];
        host.siyuanTrialNote = res.note;
        await host.refreshQuestionsAfterWrite(0);
      } catch (e) {
        host.siyuanImportError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
      } finally { host.trialBusy = false; }
    }

function syncSessionScratchpad(s: PracticeSession | null) {
      const sp = s?.getScratchpad() ?? { store: {}, sharedText: "", mode: "per_question" as const };
      host.scratchpadStore = sp.store;
      host.scratchpadShared = sp.sharedText;
      host.scratchpadMode = sp.mode;
    }

function persistSessionScratchpad() {
      if (!host.session) return;
      host.session.setScratchpad({ store: host.scratchpadStore, sharedText: host.scratchpadShared, mode: host.scratchpadMode });
      void host.app?.saveSession().catch(() => undefined);
    }

function onScratchpadInput(text: string) {
      const res = applyScratchpadInput(host.scratchpadStore, host.session?.current?.id, text, host.scratchpadMode, host.scratchpadShared);
      if (res) {
        host.scratchpadStore = res.store;
        host.scratchpadShared = res.sharedText;
        host.persistSessionScratchpad();
      }
    }

function clearScratchpad() {
      const res = applyClearScratchpad(host.scratchpadStore, host.session?.current?.id, host.scratchpadMode, host.scratchpadShared);
      if (res) {
        host.scratchpadStore = res.store;
        host.scratchpadShared = res.sharedText;
        host.persistSessionScratchpad();
      }
    }

async function loadGleanClips() {
      const { listGleanClipsSafely } = await import("../services/gleanEcosystemService");
      host.gleanLoading = true;
      try {
        const clips = await listGleanClipsSafely(window, 50);
        host.gleanClips = clips;
      } catch (err) {
        console.warn("[LvExam] loadGleanClips error:", err);
      } finally {
        host.gleanLoading = false;
      }
    }

async function importSelectedGleanDocs() {
      const ids = Object.keys(host.selectedGleanIds).filter((id) => host.selectedGleanIds[id]);
      if (ids.length) {
        await host.runDocExtract(
          () => extractFromBatchSiyuanDocs(host.app, ids, { profile: host.importDocProfile }),
          "批量提取拾遗剪藏试题失败",
        );
      }
    }

function toggleSelectAllGlean() {
      const anySelected = Object.values(host.selectedGleanIds).some(Boolean);
      if (anySelected) {
        host.selectedGleanIds = {};
      } else {
        const next: Record<string, boolean> = {};
        for (const c of host.gleanClips) next[c.id] = true;
        host.selectedGleanIds = next;
      }
    }

async function doSearchTags(tag: string) {
      if (!host.app) return;
      host.tagSearchBusy = true;
      try {
        const isRiff = tag.includes("闪卡");
        host.taggedBlocks = isRiff
          ? await host.app.searchRiffCardBlocks()
          : await host.app.searchBlocksByTag(tag);
        host.showMessage(host.taggedBlocks.length ? host.t("e2.practice.tagFoundPrefix", "成功检索到 ") + host.taggedBlocks.length + host.t("e2.practice.tagFoundSuffix", " 个相关考点块！") : host.t("e2.practice.tagNotFoundPrefix", "未检索到包含 ") + tag + host.t("e2.practice.tagNotFoundSuffix", " 的内容块"), 2500, "info");
      } catch (err) {
        host.showMessage(host.t("e2.practice.tagSearchFailedPrefix", "检索标签失败：") + sanitizeLvUserError(err), 3000, "error");
      } finally {
        host.tagSearchBusy = false;
      }
    }

async function doImportTagQuestions(tag: string) {
      if (!host.app || host.tagSearchBusy) return;
      host.tagSearchBusy = true;
      try {
        const report = await host.app.importFromTaggedBlocks(tag);
        host.applyDocExtractionResult({
          report,
          message: `已从 ${tag} 成功提取 ${report.ok.length} 道试题！`,
        });
      } catch (err) {
        host.showMessage(host.t("e2.practice.tagExtractFailedPrefix", "从标签提取试题失败：") + sanitizeLvUserError(err), 3500, "error");
      } finally {
        host.tagSearchBusy = false;
      }
    }

async function doSearchDocs(q: string) {
      if (!host.app) return;
      const query = q.trim();
      host.selectedDocIds = {};
      if (!query) {
        host.siyuanDocCandidates = [];
        host.siyuanDocBusy = false;
        return;
      }
      host.siyuanDocBusy = true;
      try {
        host.siyuanDocCandidates = await searchSiyuanDocCandidates(host.app, query);
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 3000, "error");
      } finally {
        host.siyuanDocBusy = false;
      }
    }

async function browseRecentDocs() {
      if (!host.app) return;
      host.selectedDocIds = {};
      host.siyuanDocBusy = true;
      try {
        host.siyuanDocCandidates = (await (host.app as any).syncExport?.searchSiyuanDocs?.("", 10))
          ?? (await host.app.searchSiyuanDocs("")).slice(0, 10);
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 3000, "error");
      } finally {
        host.siyuanDocBusy = false;
      }
    }

function applyDocExtractionResult(res: { report?: import("../../../importer/pipeline").ImportReport; message: string; isError?: boolean }, toastTime = 4000) {
      if (res.report) {
        host.selectedDocIds = {};
        host.siyuanImportError = "";
        host.siyuanImportPreviewBankId = host.activeBankId;
        host.siyuanImportResult = null;
        host.siyuanUpdateResult = null;
        host.siyuanTrialConfirmed = [];
        host.siyuanTrialNote = "";
        host.siyuanRetryPool = [];
        host.siyuanImportReport = res.report;
        host.showMessage(res.message, 4200, "info");
      } else {
        host.showMessage(res.message, toastTime, res.isError ? "error" : "info");
      }
    }

async function runDocExtract(extractFn: () => Promise<import("../services/docImportClozeService").DocExtractResult>, failPrefix: string, toastTime = 4000) {
      if (!host.app || host.siyuanDocBusy) return;
      host.siyuanDocBusy = true;
      try {
        const res = await extractFn();
        host.applyDocExtractionResult(res, toastTime);
      } catch (e) {
        host.showMessage(`${failPrefix}：${sanitizeLvUserError(e)}`, 4000, "error");
      } finally {
        host.siyuanDocBusy = false;
      }
    }

async function importSelectedDocs() {
      const ids = Object.keys(host.selectedDocIds);
      if (ids.length) await host.runDocExtract(() => extractFromBatchSiyuanDocs(host.app, ids, { profile: host.importDocProfile }), "批量提取失败");
    }

async function aiExtractSiyuanDoc(docId: string, title: string) {
      if (!host.app || !docId || host.siyuanDocBusy) return;
      host.siyuanDocBusy = true;
      try {
        const docRes = await host.app.bridge.exportDocMarkdown(docId);
        const mdText = docRes.content || "";
        if (!mdText.trim()) {
          host.showMessage(host.t("e2.practice.noteEmptyForAiPrefix", "《") + title + host.t("e2.practice.noteEmptyForAiSuffix", "》文档内容为空，无法进行 AI 出题"), 3000, "info");
          return;
        }
        host.pushAiSeed({
          source: mdText,
          origin: `来源思源笔记文档：${title}`,
          sourceBlockId: docId,
        });
        host.switchView("ai");
        host.showMessage(host.t("e2.practice.noteLoadedToAiPrefix", "已将笔记《") + title + host.t("e2.practice.noteLoadedToAiSuffix", "》载入 AI 智能出题（原笔记未受任何修改）✓"), 3400, "info");
      } catch (err) {
        host.showMessage(host.t("e2.practice.readNoteFailedPrefix", "读取笔记失败：") + sanitizeLvUserError(err), 4000, "error");
      } finally {
        host.siyuanDocBusy = false;
      }
    }

function toggleClozeMode(mode: "highlight" | "curly" | "bracket") {
      host.clozeModes = toggleClozeSupportMode(host.clozeModes, mode);
      if (host.clozeInputText.trim()) host.doParseCloze();
    }

function doParseCloze() {
      if (!host.clozeInputText.trim()) return;
      const res = parseClozeItems(host.clozeInputText, host.clozeModes, host.t);
      host.clozeParsedItems = res.items;
      if (res.emptyNotice) host.showMessage(res.emptyNotice, 3000, "info");
    }

async function importClozeQuestions() {
      if (!host.clozeParsedItems.length || !host.activeBankId || host.clozeImporting || host.committing) return;
      host.clozeImporting = true;
      try {
        const { report, count } = assembleClozeImportReport(host.clozeParsedItems);
        const ok = await host.runCommit(report);
        if (ok) {
          host.clozeInputText = "";
          host.clozeParsedItems = [];
          host.showMessage(host.t("cloze.importSuccess").replace("{n}", String(count)), 3500, "info");
        }
      } finally {
        host.clozeImporting = false;
      }
    }

async function runCommit(report: ImportReport): Promise<boolean> {
      if (host.importBusy) return false;
      const missingAnswerCount = report.ok.filter(
        (q) => (q.type === "single" || q.type === "multiple" || q.type === "judge") && !String(q.answer ?? "").trim(),
      ).length;
      if (missingAnswerCount > 0) {
        const msg = `有 ${missingAnswerCount} 道选择/判断题缺少参考答案，请先在预览区点击设答案按钮或移除后再入库。`;
        host.siyuanImportError = msg;
        host.showMessage(msg, 3600, "error");
        return false;
      }
      const targetBankId = host.activeBankId;
      const targetQuestions = [...host.questions];
      host.committing = true;
      host.siyuanImportError = "";
      host.siyuanUpdateResult = null;
      host.commitCancelRequested = false;
      host.commitProgress = { done: 0, total: report.ok.length };
      const confirmedLen = host.siyuanTrialConfirmed.length;
      try {
        const commitRes = await executeCommitImport(host.app, targetBankId, report, confirmedLen, {
          onProgress: (done, total) => { host.commitProgress = { done, total }; },
          isCancelled: () => host.commitCancelRequested,
        });
        host.siyuanImportResult = commitRes.importResult;
        host.siyuanRetryPool = commitRes.retryPool;
        host.siyuanRetryBatch = commitRes.retryBatch;
        host.siyuanRetryBankId = commitRes.retryBankId;
        if (commitRes.cancelled) {
          host.siyuanImportResult.cancelled = true;
          host.siyuanImportReport = { ...report, ok: host.siyuanRetryPool };
          await host.refreshQuestionsAfterWrite(0);
          return false;
        }
        if (report.updates?.length) {
          const updRes = await executeAnswerUpdates(host.app, targetBankId, report.updates, targetQuestions, host.t, {
            isCancelled: () => host.commitCancelRequested,
            onProgress: (done, total) => { host.commitProgress = { done, total }; },
          });
          host.siyuanUpdateResult = updRes.updateResult;
          host.showMessage(updRes.message, 5600, updRes.messageType);
          if (updRes.hasIssue) {
            if (updRes.updateResult.unprocessed) host.siyuanImportResult.cancelled = true;
            host.siyuanImportReport = { ...report, ok: host.siyuanRetryPool, updates: report.updates };
            await host.refreshQuestionsAfterWrite(0);
            return false;
          }
        }
        host.siyuanImportReport = null;
        await host.refreshQuestionsAfterWrite(0);
        return true;
      } catch (e) {
        host.siyuanImportError = host.offline ? host.t("state.offlineHint") : sanitizeLvUserError(e);
        return false;
      } finally {
        host.committing = false;
        host.commitProgress = null;
      }
    }

async function spotCheckRender() {
      const report = host.siyuanImportReport;
      if (!report?.ok.length || host.spotBusy) return;
      host.spotBusy = true;
      try {
        const res = await executeSpotCheckRender(host.app, report.ok, 3);
        host.siyuanSpotIds = res.spotIds;
        host.siyuanSpotHtml = res.spotHtml;
      } finally { host.spotBusy = false; }
    }

function startRowFix(row: number) {
      if (host.importBusy) return;
      const init = prepareRowFixInitialState(row, undefined);
      host.siyuanFixRow = init.row;
      host.siyuanFixCells = init.cells;
      host.siyuanFixText = init.text;
      host.siyuanFixNote = init.note;
    }

function cancelRowFix() {
      host.siyuanFixRow = null;
      host.siyuanFixCells = [];
      host.siyuanFixText = "";
      host.siyuanFixNote = "";
    }

async function applyRowFix(errRow: number) {
      const report = host.siyuanImportReport;
      if (!report || host.siyuanFixRow == null || host.importBusy) return;
      try {
        const mod = await loadChunk<{
          executeApplyRowFix: typeof import("../services/importRepairService").executeApplyRowFix;
        }>("studio-import");
        const res = await mod.executeApplyRowFix({
          currentReport: report,
          errRow,
          fixCells: host.siyuanFixCells,
          fixText: host.siyuanFixText,
          sheetRowsCache: new Map(),
          activeSheet: "",
          lastMap: null,
          questions: host.questions,
          dupeStrategy: "skip",
          t: host.t,
        });
        host.siyuanImportReport = res.nextReport;
        if (res.fixed) {
          host.cancelRowFix();
          host.showMessage(host.t("import.rowFixed"), 2600, "info");
        } else if (res.fixNote) {
          host.siyuanFixNote = res.fixNote;
        }
      } catch (err) {
        host.siyuanFixNote = `修复引擎加载失败：${sanitizeLvUserError(err)}`;
      }
    }

async function retryMissing() {
      if (host.committing || !host.siyuanRetryPool.length) return;
      if (host.activeBankId !== host.siyuanRetryBankId) {
        host.siyuanImportError = host.t("import.retryWrongBank");
        return;
      }
      await host.runCommit(buildRetryMissingReport(host.siyuanRetryPool, host.siyuanRetryBatch, host.siyuanImportReport?.updates));
    }

async function handleCropInsertImageToManual(blob: Blob, dataUrl: string, pageNum: number) {
      let markdown = `![PDF第${pageNum}页截题](${dataUrl})`;
      let assetPath = "";
      if (host.app?.kernelOnline) {
        const cropFile = new File([blob], `pdf-crop-p${pageNum}-${Date.now()}.png`, { type: "image/png" });
        const uploaded = await uploadManualAssetImage(host.app, cropFile);
        if (uploaded.success && uploaded.markdown && uploaded.assetPath) {
          markdown = uploaded.markdown;
          assetPath = uploaded.assetPath;
        }
      }
      host.mStem = host.mStem.trim() ? `${host.mStem.trim()}\n\n${markdown}` : markdown;
      if (assetPath) host.lastPastedManualImage = { file: blob, assetPath };
      host.pdfCropOpen = false;
      host.view = "manual";
      host.showMessage(host.t("e2.practice.pdfCropImageInsertedPrefix", "已将 PDF 第 ") + pageNum + host.t("e2.practice.pdfCropImageInsertedSuffix", " 页框选区域插入题干配图 ✓"), 3000, "info");
    }

async function handleCropOcrToManual(blob: Blob, pageNum: number, attachCropImage = false) {
      const umiEndpoint = String(host.plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const res = await processOcrImageUpload(host.app, blob, host.t, undefined, { ocrEndpoint: umiEndpoint });
      if (res.success && res.form) {
        let stem = res.form.stem;
        const needsMedia = attachCropImage || /图|表|如下|所示|curve|diagram/i.test(stem);
        let attachedMsg = "";
        if (needsMedia && host.app?.kernelOnline) {
          const cropFile = new File([blob], `pdf-crop-p${pageNum}-${Date.now()}.png`, { type: "image/png" });
          const uploaded = await uploadManualAssetImage(host.app, cropFile).catch(() => null);
          if (uploaded?.success && uploaded.markdown) {
            stem = stem.trim() ? `${stem.trim()}\n\n${uploaded.markdown}` : uploaded.markdown;
            if (uploaded.assetPath) host.lastPastedManualImage = { file: blob, assetPath: uploaded.assetPath };
            attachedMsg = "（已自动附带框选配图）";
          }
        }
        host.mType = res.form.type;
        host.mStem = stem;
        host.mOptions = res.form.options;
        host.mAnswer = res.form.answer;
        host.mAnalysis = res.form.analysis;
        host.mKp = res.form.kp;
        host.pdfCropOpen = false;
        host.view = "manual";
        host.showMessage(host.t("e2.practice.pdfCropOcrFilledPrefix", "已识别 PDF 第 ") + pageNum + host.t("e2.practice.pdfCropOcrFilledMid", " 页框选题目并填入录题表单") + attachedMsg + " ✓", 3200, "info");
      } else {
        host.showMessage(res.message || host.t("e2.practice.cropNoText", "框选区域未能识别出文字"), 3600, "error");
      }
    }

async function handleCropBatchOcrToImport(items: Array<{ blob: Blob; pageNum: number; attachImage: boolean }>) {
      if (!items.length) return;
      const umiEndpoint = String(host.plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const combinedParts: string[] = [];
      const mediaItems: Array<{ placeholder: string; blob: Blob; filename: string }> = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        const res = await recognizeImageBlobWithFallback(host.app, it.blob, {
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
        host.showMessage(host.t("e2.practice.batchCropNoText", "批量框选区域均未识别出有效文字，请框选更清晰区域"), 3800, "error");
        return;
      }
      host.pdfCropOpen = false;
      host.pushImportSeed({
        subTab: "standard",
        ocrSegment: {
          text: combinedParts.join("\n\n"),
          sourceName: `${host.pdfCropFile?.name || "PDF批量截题"} (${items.length}区)`,
          mediaItems,
        },
      });
      host.view = "import";
    }

async function handleCropOcrToImport(blob: Blob, pageNum: number, attachCropImage = false) {
      const umiEndpoint = String(host.plugin.settingUtils?.get?.("ocrEndpoint") ?? "");
      const res = await recognizeImageBlobWithFallback(host.app, blob, {
        fileName: `pdf-crop-p${pageNum}.png`,
        umiOcrEndpoint: umiEndpoint,
      });
      if (!res.text.trim()) {
        host.showMessage(res.warning || host.t("e2.practice.cropNoTextOrImage", "框选区域未识别出有效文字，请框选更清晰区域或插入为题干配图"), 3800, "error");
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
      host.pdfCropOpen = false;
      host.pushImportSeed({
        subTab: "standard",
        ocrSegment: {
          text: finalText,
          sourceName: `${host.pdfCropFile?.name || "PDF截题"} (P.${pageNum})`,
          mediaItems,
        },
      });
      host.view = "import";
    }

  return { clearManualValidation, setCorrectOption, insertMathSnippet, openOcrModal, applyOcrForm, applyOcrFill, cancelOcrImageUpload, handleOcrImageFile, onFileInputChange, insertTextAtCursorOrAppend, handleDirectPasteManualImage, onManualPaste, launchWrongbookMockExam, exportCheatSheet, startQuickPractice, drillVariantFor, traceMotherQuestion, handleDiagnosePrereqs, printWrongSheet, normalizeManualFormulas, switchManualType, currentManualFormData, saveManual, overwriteNearDuplicateFromManual, clearManualFormWithoutConfirm, saveOcclusionQuestions, blankManualDraft, commitImport, trialImport5, syncSessionScratchpad, persistSessionScratchpad, onScratchpadInput, clearScratchpad, loadGleanClips, importSelectedGleanDocs, toggleSelectAllGlean, doSearchTags, doImportTagQuestions, doSearchDocs, browseRecentDocs, applyDocExtractionResult, runDocExtract, importSelectedDocs, aiExtractSiyuanDoc, toggleClozeMode, doParseCloze, importClozeQuestions, runCommit, spotCheckRender, startRowFix, cancelRowFix, applyRowFix, retryMissing, handleCropInsertImageToManual, handleCropOcrToManual, handleCropBatchOcrToImport, handleCropOcrToImport };
}
