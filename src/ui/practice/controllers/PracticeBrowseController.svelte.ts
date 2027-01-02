/* T-W3-04: browse controller extracted from PracticeTab.svelte.
   State stays reactive in PracticeTab; this controller receives it through the host bridge. */
import { loadBankSectionTree } from "../services/sectionTreeService";
import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
import { safeCopyText } from "@/libs/core/lv-window-bus";
import type { Question } from "../../../core/types";
import { fetchBanksMetricsBatch, loadPinnedBankIds } from "../services/bankStatsService";
import { computeQuestionMaterialSnapshot, buildAllQuestionsMaterialSnapshot, initQrefFormState, saveQuestionMaterialReference, removeQuestionMaterialReference, resolveQuestionMaterialOpenUrl } from "../services/questionMaterialLinkService";
import { queryQuestionReceipts, executeMisdiagnosisWorkflow } from "../services/reflectionMisdiagnosisService";
import { resolveLink } from "@/core/externalLinks";
import { escapeHtml } from "../../../libs/sanitize";
import { redactUrlForDisplay } from "@/core/urlRedaction";
import { isClickOutsideElement, handleDrawerNavKey, handleModalDrawerKeydown } from "../../shared/drawerAccessibility";
import { loadSmartViewsAux, executeSaveNamedViewWithPrompt, isViewBankMismatched, createEmptyBrowseFilters, executeDeleteNamedViewWithConfirm, getNeighborQuestionId, cloneQuestionToManualDraft } from "../services/smartViewManagementService";
import type { OrphanKind } from "../../../core/bankHealth";
import { fetchBlockBacklinks, applyBacklinkFetchResult } from "../services/backlinkNavigationService";
import { shouldBlockGlobalHotkeys, shouldYieldEnterSpaceToTarget, resolveKeyboardAction } from "../services/practiceKeyboardService";
import { displayedAnswerChoices } from "@/core/answerChoices";

export function createPracticeBrowseController(host: any) {
async function toggleSectionTree() {
      host.sectionOpen = !host.sectionOpen;
      if (host.sectionOpen && !host.sectionTree.length && host.activeBankId && host.app) {
        host.sectionBusy = true;
        try {
          host.sectionTree = await loadBankSectionTree(host.app, host.activeBankId);
        } finally {
          host.sectionBusy = false;
        }
      }
    }

async function loadQuestions(): Promise<Question[]> {
      if (!host.activeBankId) { host.questionsLoaded = true; return []; }
      const requestId = ++host.questionLoadSeq;
      const bankId = host.activeBankId;
      host.questionsError = "";
      try {
        const loaded = await host.app.listQuestions(bankId);
        // 快速连续切库时，只允许最后一次读取更新页面，防止旧库结果覆盖新库。
        if (requestId !== host.questionLoadSeq || bankId !== host.activeBankId) return [];
        host.questions = loaded;
        const practiceCount = loaded.filter((q) => q.type !== "material").length;
        host.bankQuestionCounts = { ...host.bankQuestionCounts, [bankId]: practiceCount };
        host.rebuildQrefView();
        return host.questions;
      } catch (e) {
        if (requestId !== host.questionLoadSeq || bankId !== host.activeBankId) return [];
        // 不保留上一题库的快照，否则读取失败时模式按钮仍会显示为可用并启动旧题。
        host.questions = [];
        host.questionsError = sanitizeLvUserError(e);
        return [];
      } finally {
        if (requestId === host.questionLoadSeq && bankId === host.activeBankId) host.questionsLoaded = true;
      }
    }

async function retryEntryLoad() {
      host.loading = true;
      await host.loadQuestions();
      host.rebuildPlan();
      host.loading = false;
    }

async function refreshBankCounts(force = false) {
      if (!host.app || !host.banks.length) {
        host.bankMetrics = {};
        return;
      }
      host.metricsRefreshing = true;
      try {
        const pinnedPriority = loadPinnedBankIds(host.readLocal);
        const priorityBankIds = host.activeBankId
          ? [host.activeBankId, ...pinnedPriority]
          : pinnedPriority;
        const snapshot = await fetchBanksMetricsBatch(host.app, host.banks, {
          activeBankId: host.activeBankId,
          activeQuestions: host.questions,
          activeQuestionsLoaded: host.questionsLoaded,
          existingMetrics: host.bankMetrics,
          priorityBankIds,
          force,
          onProgress: (nextMetrics) => {
            host.bankMetrics = nextMetrics;
            const counts: Record<string, number> = { ...host.bankQuestionCounts };
            for (const [id, m] of Object.entries(nextMetrics)) {
              if (m.status === "ready" && m.total !== null) counts[id] = m.total;
            }
            host.bankQuestionCounts = counts;
          },
        });
        host.bankMetrics = snapshot;
        const counts: Record<string, number> = { ...host.bankQuestionCounts };
        for (const [id, m] of Object.entries(snapshot)) {
          if (m.status === "ready" && m.total !== null) counts[id] = m.total;
        }
        host.bankQuestionCounts = counts;
      } finally {
        host.metricsRefreshing = false;
      }
    }

async function switchToNonEmptyBank() {
      if (!host.app) return;
      await host.refreshBankCounts();
      const target = host.banks.find((b) => b.id !== host.activeBankId && (host.bankQuestionCounts[b.id] ?? 0) > 0);
      if (target) {
        host.activeBankId = target.id;
        await host.onBankSwitch();
        host.showMessage(host.t("e2.practice.bankSwitchedPrefix", "已切换至题库「") + target.name + host.t("e2.practice.bankSwitchedMid", "」（共 ") + host.bankQuestionCounts[target.id] + host.t("e2.practice.bankSwitchedSuffix", " 题）✓"), 2800, "info");
        return;
      }
      host.switchView("banks");
    }

async function refreshQuestionsAfterWrite(minCount: number) {
      const bankId = host.activeBankId;
      for (let attempt = 0; attempt < 6; attempt++) {
        if (bankId !== host.activeBankId) break;
        await host.loadQuestions();
        if (bankId !== host.activeBankId) break;
        if (host.questionsError || host.questions.length >= minCount) break;
        if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 700));
      }
      host.rebuildPlan();
    }

function qrefSnapshot(qid: string) {
      return computeQuestionMaterialSnapshot(host.app, qid);
    }

function rebuildQrefView() {
      if (!host.app) return;
      host.qrefView = buildAllQuestionsMaterialSnapshot(host.app, host.questions);
    }

function refreshQref(qid: string) {
      host.qrefView = { ...host.qrefView, [qid]: host.qrefSnapshot(qid) };
    }

function startQrefForm(qid: string) {
      host.qrefFormFor = qid; host.qrefError = "";
      const f = initQrefFormState(host.app, qid);
      host.qrefMatId = f.materialId;
      host.qrefPage = f.page;
      host.qrefTime = f.time;
    }

async function saveQref(qid: string) {
      if (!host.qrefMatId || host.qrefBusyFor) return;
      host.qrefError = "";
      host.qrefBusyFor = qid;
      try {
        await saveQuestionMaterialReference(host.app, qid, host.qrefMatId, host.qrefPage, host.qrefTime, host.showMessage, host.t);
        host.qrefFormFor = ""; host.refreshQref(qid);
      } catch (e) {
        host.qrefError = sanitizeLvUserError(e);
      } finally { host.qrefBusyFor = ""; }
    }

async function removeQref(qid: string) {
      if (host.qrefBusyFor) return;
      host.qrefBusyFor = qid;
      host.qrefActionError = { ...host.qrefActionError, [qid]: "" };
      try {
        const previousMatId = await removeQuestionMaterialReference(host.app, qid, host.showMessage, host.t);
        if (previousMatId) {
          host.refreshQref(qid);
        }
      } catch (e) {
        host.qrefActionError = { ...host.qrefActionError, [qid]: sanitizeLvUserError(e) };
      } finally { host.qrefBusyFor = ""; }
    }

function openQref(qid: string) {
      const { url, material } = resolveQuestionMaterialOpenUrl(host.app, qid, window.location.origin);
      if (!url) { host.showMessage(host.t("materials.cannotOpen"), 2400, "error"); return; }
      if (material) { void host.gatedOpen(url, material); return; } // 73-02：link 类经隐私闸
      window.open(url, "_blank", "noopener,noreferrer");
    }

function cancelReceiptMisdiagnosis() {
      host.receiptAbortCtrl?.abort();
      host.receiptAbortCtrl = null;
      host.receiptBusy = "";
      host.showMessage(host.t("e2.practice.reasonAnalysisCancelled", "已取消错因分析"), 2200, "info");
    }

function toggleReceipts(qid: string) {
      host.receiptOpenFor = host.receiptOpenFor === qid ? "" : qid;
      if (host.receiptOpenFor) {
        const res = queryQuestionReceipts(host.app, qid);
        host.receiptCache = res.receipts;
        host.receiptStored = res.storedMisdiagnosis;
      }
    }

async function runReceiptMisdiagnosis(q: Question, e: import("../../../core/types").AttemptEvent) {
      const key = `${e.qid}#${e.seq}`;
      if (host.receiptBusy || !host.app.kernelOnline) return;
      if (!(await host.requireAiConsent())) return;
      const ctrl = new AbortController();
      host.receiptAbortCtrl = ctrl;
      host.receiptBusy = key;
      try {
        const res = await executeMisdiagnosisWorkflow({
          app: host.app,
          q,
          myAnswer: e.myAnswer ?? null,
          timeMs: e.timeMs,
          sessionId: e.sessionId,
          meta: { confidence: e.confidence, helped: !!e.help },
          userThought: host.reflections[e.qid]?.text,
          aiConfig: host.aiSettings(),
          t: host.t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;

        if (res.text) {
          host.receiptMisdiagnosis = { ...host.receiptMisdiagnosis, [key]: res.text };
        } else if (res.error) {
          host.showMessage(res.error, 3600, "error");
        }
      } catch (err) {
        if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
        host.showMessage(sanitizeLvUserError(err), 3600, "error");
      } finally {
        if (host.receiptAbortCtrl === ctrl) host.receiptAbortCtrl = null;
        host.receiptBusy = "";
      }
    }

async function gatedOpen(url: string, _m?: import("../../../core/materials").MaterialDoc): Promise<void> {
      const link = resolveLink(url, window.location.href);
      if (link.disposition === "blocked") return;
      if (link.disposition === "internal") {
        window.open(link.href, "_blank", "noopener,noreferrer");
        return;
      }
      const { confirmDialogSync } = await import("../../../libs/dialog");
      const ok = await confirmDialogSync({
        title: host.t("gate.linkTitle"),
        content:
          "<div style='word-break:break-all;font-size:var(--lv-font-size-meta)'>" +
          escapeHtml(redactUrlForDisplay(link.href)) +
          "</div><p class='lv-hint' style='text-align:left'>" + host.t("gate.linkDesc") + "</p>",
      });
      if (ok) { window.open(link.href, "_blank", "noopener,noreferrer"); return; }
      if (await safeCopyText(link.href, host.tabRoot?.ownerDocument)) {
        host.showMessage(host.t("gate.linkCopied"), 2400, "info");
      } else {
        host.showMessage(host.t("e2.practice.copyLinkFailed", "复制链接失败，请手动长按链接复制"), 2400, "error");
      }
    }

function onRichTextClick(e: MouseEvent): void {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (!host.tabRoot?.contains(target)) return;
      const anchor = target.closest("a[href]");
      if (!anchor || !target.closest(".lv-rich")) {
        if (e.type === "click") host.handlePracticeImageClick(e);
        return;
      }
      const href = anchor.getAttribute("href");
      if (!href) return;
      const link = resolveLink(href, window.location.href);
      if (link.disposition === "internal") return;
      e.preventDefault();
      if (link.disposition === "external") void host.gatedOpen(link.href);
    }

function clearMoreFocusTimer() {
      if (host.moreFocusTimer) clearTimeout(host.moreFocusTimer);
      host.moreFocusTimer = null;
    }

function onWindowClick(e: MouseEvent) {
      if (host.moreOpen && isClickOutsideElement(host.moreRoot, e.target as Node)) host.moreOpen = false;
    }

function toggleMore() {
      host.clearMoreFocusTimer();
      host.moreOpen = !host.moreOpen;
      if (host.moreOpen) {
        const expectedRoot = host.moreRoot;
        host.moreFocusTimer = setTimeout(() => {
          host.moreFocusTimer = null;
          if (host.moreOpen && expectedRoot?.isConnected && host.moreRoot === expectedRoot) host.morePop?.focus();
        }, 0); // 焦点入菜单，Esc/Tab 语义成立
      }
    }

function setSearch(v: string) {
      host.searchText = v;
      host.searchDebounced = v;
    }

async function loadSmartViews() {
      if (host.smartViewLoadBusy) return;
      host.smartViewLoadBusy = true;
      try {
        const res = await loadSmartViewsAux(host.app, host.t);
        host.smartViews = res.views;
        host.smartViewLoadFailed = res.failed;
        host.smartViewError = res.error;
      } finally { host.smartViewLoadBusy = false; }
    }

async function saveCurrentView() {
      if (!host.activeBankId || host.smartViewBusy || host.smartViewLoadBusy || host.smartViewLoadFailed) return;
      host.smartViewBusy = true; host.smartViewError = "";
      try {
        const { inputDialogSync } = await import("../../../libs/dialog");
        const res = await executeSaveNamedViewWithPrompt(
          host.app,
          host.smartViews,
          host.activeBankId,
          {
            search: host.searchText,
            favOnly: host.favOnly,
            sectionSel: host.sectionSel,
            types: host.filterType === "all" ? undefined : [host.filterType as any],
            source: host.filterSource || undefined,
            sourceKind: (host.filterSource === "real" || host.filterSource === "mock") ? (host.filterSource as any) : undefined,
            onlyWrong: host.filterWrong,
            onlyDisputed: host.filterDispute,
            lifecycle: host.filterStatus ? (host.filterStatus as any) : undefined,
          },
          inputDialogSync,
          host.t,
        );
        if (res?.savedName) {
          host.smartViews = res.nextViews;
          host.selectedView = res.savedName;
          if (res.toast) host.showMessage(res.toast, 2400, "info");
        } else if (res?.error) {
          host.smartViewError = res.error;
        }
      } finally { host.smartViewBusy = false; }
    }

async function applyNamedView(name: string) {
      host.selectedView = name;
      const v = host.smartViews.find((x) => x.name === name);
      if (!v) return;
      if (isViewBankMismatched(v, host.activeBankId)) {
        const { confirmDialogSync } = await import("../../../libs/dialog");
        if (!(await confirmDialogSync({ title: host.t("view.pick"), content: host.t("view.bankMismatch").replace("{name}", escapeHtml(v.name)) }))) {
          host.selectedView = "";
          return;
        }
      }
      host.setSearch(v.search ?? "");
      host.favOnly = !!v.favOnly;
      host.sectionSel = v.section ? { ...v.section } : null;
      if (v.types && v.types[0]) host.filterType = v.types[0];
      host.filterSource = v.source ?? (v.sourceKind && host.sourceOptions.includes(v.sourceKind) ? v.sourceKind : "");
      if (v.onlyWrong !== undefined) host.filterWrong = v.onlyWrong;
      if (v.onlyDisputed !== undefined) host.filterDispute = v.onlyDisputed;
      if (v.lifecycle) host.filterStatus = v.lifecycle;
      host.filterHelp = false;
      host.filterDays = 0;
      host.filterUserTag = "";
    }

function clearBrowseFilters() {
      const e = createEmptyBrowseFilters();
      host.setSearch(e.search);
      host.favOnly = e.favOnly;
      host.filterType = e.filterType;
      host.filterDifficulty = e.filterDifficulty;
      host.filterSource = e.filterSource;
      host.filterWrong = e.filterWrong;
      host.filterHelp = e.filterHelp;
      host.filterUserTag = e.filterUserTag;
      host.filterDays = e.filterDays;
      host.filterStatus = e.filterStatus;
      host.filterDispute = e.filterDispute;
      host.filterOrphanKind = e.filterOrphanKind as OrphanKind | "";
      host.sectionSel = e.sectionSel;
      host.selectedView = e.selectedView;
    }

async function deleteNamedView() {
      if (!host.selectedView || host.smartViewBusy || host.smartViewLoadBusy || host.smartViewLoadFailed) return;
      host.smartViewBusy = true; host.smartViewError = "";
      try {
        const { confirmDialogSync } = await import("../../../libs/dialog");
        const res = await executeDeleteNamedViewWithConfirm(host.app, host.smartViews, host.selectedView, confirmDialogSync, host.t);
        if (res.deleted) {
          host.smartViews = res.nextViews;
          host.selectedView = "";
          if (res.toast) host.showMessage(res.toast, 2200, "info");
        } else if (res.error) {
          host.smartViewError = res.error;
        }
      } finally { host.smartViewBusy = false; }
    }

async function startSingleById(pid: string) {
      if (!pid) return false;
      const all = host.questions.length ? host.questions : await host.loadQuestions();
      const q = all.find((x) => x.id === pid);
      if (!q) { host.showMessage(host.t("query.empty"), 3200, "info"); return true; }
      if (!(await host.negotiateStart([q], "wrong"))) return true;
      host.enterSessionView();
      return true;
    }

function prevPeekQuestion() {
      const prevId = getNeighborQuestionId(host.shownQuestions, host.currentPeekIndex, -1);
      if (prevId) host.expandedId = prevId;
    }

function nextPeekQuestion() {
      const nextId = getNeighborQuestionId(host.shownQuestions, host.currentPeekIndex, 1);
      if (nextId) host.expandedId = nextId;
    }

async function drillSingleQuestion(q: Question) {
      host.closePeekDrawer();
      await host.safeStart([q], "special", () => {
        host.enterSessionView();
      });
    }

function cloneToManualStudio(q: Question) {
      const d = cloneQuestionToManualDraft(q);
      host.mType = d.type; host.mStem = d.stem; host.mOptions = d.options; host.mAnswer = d.answer;
      host.mAnalysis = d.analysis; host.mKp = d.kp; host.mSecondaryKps = d.secondaryKps; host.mPrerequisites = (q.prerequisites || []).join(", "); host.mSource = d.source; host.mStatus = d.status;
      host.mSpecOpen = d.specOpen; host.mSpecUnit = d.specUnit; host.mSpecAbsTol = d.specAbsTol; host.mSpecRelPct = d.specRelPct; host.mSpecAltUnits = d.specAltUnits;
      host.mSpecOrderIndependent = d.orderIndependent;
      host.mRubricOpen = d.rubricOpen; host.mRubricText = d.rubricText;
      host.mStudyLang = d.studyLang; host.mStudyPhonetic = d.studyPhonetic;
      host.mFamily = d.family;
      host.closePeekDrawer();
      host.view = "manual";
      host.showMessage(d.toast, 3500, "info");
    }

function closePeekDrawer() {
      host.expandedId = "";
    }

function onPeekDrawerKeydown(e: KeyboardEvent) {
      handleDrawerNavKey(e, {
        onClose: host.closePeekDrawer,
        onPrev: host.prevPeekQuestion,
        onNext: host.nextPeekQuestion,
        onToggleFav: host.activePeekQuestion ? () => void host.toggleFavQuestion(host.activePeekQuestion) : undefined,
      });
    }

function toggleBrowseQuestion(qid: string) {
      if (host.batchMode) {
        const next = { ...host.selectedIds };
        if (next[qid]) delete next[qid];
        else next[qid] = true;
        host.selectedIds = next;
        return;
      }
      host.expandedId = host.expandedId === qid ? "" : qid;
    }

async function loadBacklinks(blockId: string) {
      if (host.backlinkBusyFor) return;
      host.backlinkBusyFor = blockId;
      host.backlinkError = { ...host.backlinkError, [blockId]: "" };
      try {
        const res = await fetchBlockBacklinks(host.app, blockId, host.t);
        const next = applyBacklinkFetchResult(host.backlinkCache, host.backlinkError, blockId, res);
        host.backlinkCache = next.nextCache;
        host.backlinkError = next.nextError;
      } finally { host.backlinkBusyFor = ""; }
    }

function onKeydown(e: KeyboardEvent) {
      // Ctrl/⌘+K 由 Palette 组件自身统一监听并按活动页签隔离，此处直接放行避免双次翻转抵消
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) return;
      if (host.activePeekQuestion && handleModalDrawerKeydown(e, host.peekDrawerEl, host.closePeekDrawer)) return;
      if (shouldBlockGlobalHotkeys({
        tabRoot: host.tabRoot,
        target: e.target,
        defaultPrevented: e.defaultPrevented,
        isComposing: e.isComposing || e.keyCode === 229,
        paletteOpen: host.paletteOpen,
        railOpen: host.railOpen,
        hasModalDialog: !!document.querySelector('[role="dialog"]'),
      })) return;
      if (shouldYieldEnterSpaceToTarget(e.target, e.key)) return;

      if (host.view === "session" && host.blindFlashMode && !host.sessionDone && host.session?.current) {
        if (e.key === " " && !host.blindFlashRevealed) {
          e.preventDefault();
          host.blindFlashRevealed = true;
          return;
        }
        if (host.blindFlashRevealed && (e.key === "1" || e.key === "2")) {
          e.preventDefault();
          host.rateBlindFlash(e.key === "1");
          return;
        }
      }

      const action = resolveKeyboardAction({
        event: e,
        view: host.view,
        session: {
          hasSession: !!host.session,
          isSessionDone: !!host.sessionDone,
          currentQuestion: host.session?.current,
          hasFeedback: !!host.feedback,
          feedbackVerdict: host.feedback?.verdict,
          canSubmit: host.canSubmitAnswer,
          doneCount: host.session?.progress.done ?? 0,
          hasExplain: !!((host.explainText || host.explainBusy) && host.curQ && host.explainQid === host.curQ.id),
        },
        recite: {
          isDone: host.reciteDone,
          hasQueue: host.reciteQueue.length > 0,
          hasCurrentQuestion: !!host.reciteQueue[host.reciteCursor],
          revealed: host.reciteRevealed,
          hintLevel: host.reciteHint,
          hasAnalysis: !!host.reciteQueue[host.reciteCursor]?.analysis,
        },
      });

      if (!action) return;
      e.preventDefault();

      switch (action.type) {
        case "help":
          host.hotkeysHelpOpen = !host.hotkeysHelpOpen;
          break;
        case "close_explain":
          host.closeExplain();
          break;
        case "toggle_explain_collapse":
          host.explainCollapsed = !host.explainCollapsed;
          break;
        case "exit_session":
          if (host.view === "recite") void host.exitRecite();
          else void host.exitSession();
          break;
        case "undo_submit":
          void host.undoRecentSubmit();
          break;
        case "next_question":
          // 防抖冷却：提交答案后的 220ms 内忽略按键直接跳题，避免双击/连击 Enter 意外穿透
          if (Date.now() - host.lastSubmitAt < 220) break;
          host.nextQuestion();
          break;
        case "prev_question":
          host.previousQuestion();
          break;
        case "toggle_scratchpad":
          host.scratchpadOpen = !host.scratchpadOpen;
          break;
        case "record_wrong_reason":
          if (host.session?.current) {
            const qid = host.session.current.id;
            const r = action.reason;
            host.app?.saveWrongReason(qid, r)
              .then(() => {
                host.savedReason = r;
                host.showMessage(host.t("e2.practice.reasonRecordedPrefix", "已记录错因：") + host.t("reason." + r), 2000, "info");
              })
              .catch((err) => {
                host.showMessage(host.t("e2.practice.reasonSaveFailedPrefix", "错因保存失败：") + sanitizeLvUserError(err), 3500, "error");
              });
          }
          break;
        case "pick_choice": {
          if (host.session?.current) {
            if (action.key === "对" || action.key === "错") {
              host.pickPracticeChoice(action.key);
              break;
            }
            const idx = action.key.charCodeAt(0) - 65;
            const choice = displayedAnswerChoices(host.session.current, host.shuffleOptions)[idx];
            if (choice) host.pickPracticeChoice(choice.value);
          }
          break;
        }
        case "set_confidence":
          host.confidenceSel = action.confidence;
          break;
        case "toggle_fav":
          void host.toggleFavCurrent();
          break;
        case "submit_answer":
          host.submitAnswer();
          break;
        case "tts_speak":
          if (host.view === "recite" && host.reciteQueue[host.reciteCursor]) {
            const rq = host.reciteQueue[host.reciteCursor];
            host.handleTtsSpeak(rq.stem, rq.studyMeta?.lang ? { lang: rq.studyMeta.lang } : undefined);
          } else if (host.view === "session" && host.session?.current) {
            const sq = host.session.current;
            host.handleTtsSpeak(sq.stem, sq.studyMeta?.lang ? { lang: sq.studyMeta.lang } : undefined);
          }
          break;
        case "reveal_recite":
          host.revealRecite();
          break;
        case "recite_hint":
          // 逐步揭示下一层：0→1→2，而不是从初始 0 直接跳到 2
          host.reciteHint = Math.min(2, host.reciteHint + 1);
          break;
        case "recite_rate":
          void host.rateSelf(action.rating);
          break;
      }
    }

  return { toggleSectionTree, loadQuestions, retryEntryLoad, refreshBankCounts, switchToNonEmptyBank, refreshQuestionsAfterWrite, qrefSnapshot, rebuildQrefView, refreshQref, startQrefForm, saveQref, removeQref, openQref, cancelReceiptMisdiagnosis, toggleReceipts, runReceiptMisdiagnosis, gatedOpen, onRichTextClick, clearMoreFocusTimer, onWindowClick, toggleMore, setSearch, loadSmartViews, saveCurrentView, applyNamedView, clearBrowseFilters, deleteNamedView, startSingleById, prevPeekQuestion, nextPeekQuestion, drillSingleQuestion, cloneToManualStudio, closePeekDrawer, onPeekDrawerKeydown, toggleBrowseQuestion, loadBacklinks, onKeydown };
}
