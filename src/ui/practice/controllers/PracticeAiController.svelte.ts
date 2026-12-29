/* T-W3-04: ai controller extracted from PracticeTab.svelte.
   State stays reactive in PracticeTab; this controller receives it through the host bridge. */
import { generateFlashCandidates, executeCommitFlashCardsWithConfirm } from "../services/flashCandidateService";
import { sanitizeLvUserError, lvLaunchpad } from "@/libs/lv-notice-kit";
import type { Question } from "../../../core/types";
import { saveExplainConversationHistory, recordAiAuditTask, loadAiAuditTaskLogs } from "../services/aiAuditLogService";
import { resolveAiKey } from "@/ai/secrets";
import { ensureAiEndpointConsent } from "@/ai/consent";
import { executeAiExplain, formatEnvStatusLine, appendAiFailureGuidance, getHintButtonLabel, executeAiHint, formatHintLayersDisplay, applyLeakedHintToState, executeAiFollowUpWorkflow, saveExplainToQuestionDoc, convertSingleQuestionToCard } from "../services/aiWorkflowService";
import { canScheduleReciteSubmit, saveReciteModeSetting, buildQuestionTtsText } from "../services/reciteModeWorkflowService";
import { ttsSpeak, ttsStop } from "@/core/tts";
import { pickSameKpDrillQuestions } from "../services/variantDrillService";
import { rankWeakTags, sampleWeakSpotDrill } from "@/core/weakSpot";
import { queryAttemptMeta, executeMisdiagnosisWorkflow, mergeAdoptedMisdiagnosis } from "../services/reflectionMisdiagnosisService";

export function createPracticeAiController(host: any) {
function cancelFlashCandidates() {
      host.flashAbortCtrl?.abort();
      host.flashAbortCtrl = null;
      host.flashBusy = "";
      host.showMessage(host.t("e2.practice.flashcardCandidatesCancelled", "已取消拆解闪卡候选"), 2200, "info");
    }

async function makeFlashCandidates(q: Question) {
      if (host.flashBusy || host.flashCommitBusy || !host.app.kernelOnline) {
        if (!host.app.kernelOnline) host.showMessage(host.t("state.offlineHint"), 2400, "info");
        return;
      }
      if (!(await host.requireAiConsent())) return;
      const ctrl = new AbortController();
      host.flashAbortCtrl = ctrl;
      host.flashBusy = q.id;
      host.flashError = { ...host.flashError, [q.id]: "" };
      try {
        const res = await generateFlashCandidates({
          q,
          client: host.app.bridge as any,
          app: host.app,
          aiConfig: host.aiSettings(),
          t: host.t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (res.result) {
          host.flashCandidates = { ...host.flashCandidates, [q.id]: res.result };
          void host.app.recordAiUsage(res.channelId, res.tokens, 1).catch(() => undefined);
        } else {
          host.flashError = { ...host.flashError, [q.id]: res.error };
        }
      } catch (e) {
        if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        host.flashError = { ...host.flashError, [q.id]: sanitizeLvUserError(e) };
      } finally {
        if (host.flashAbortCtrl === ctrl) host.flashAbortCtrl = null;
        host.flashBusy = "";
      }
    }

async function confirmFlashCards(q: Question) {
      const result = host.flashCandidates[q.id];
      if (!result || host.flashBusy || host.flashCommitBusy) return;
      const bank = host.app.listBanks().find((b) => b.id === host.activeBankId);
      if (!bank) { host.showMessage(host.t("guard.needBankFirst"), 2400, "error"); return; }
      const { confirmDialogSync } = await import("../../../libs/dialog");
      host.flashCommitBusy = q.id;
      try {
        const res = await executeCommitFlashCardsWithConfirm(host.app, bank.id, bank.name, result.cards, confirmDialogSync, host.t);
        if (res.confirmed) {
          host.flashCandidates = { ...host.flashCandidates, [q.id]: { ...result, cards: [] } };
          if (res.toast) host.showMessage(res.toast, 3200, "info");
        }
      } catch (e) {
        host.showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { host.flashCommitBusy = ""; }
    }

function abortExplainInFlight() {
      host.explainAbortCtrl?.abort();
      host.explainAbortCtrl = null;
    }

function closeExplain() {
      host.abortExplainInFlight();
      host.explainCoordinator.invalidate();
      host.socraticModalOpen = false;
      host.explainText = "";
      host.explainError = "";
      host.explainDraft = false;
      host.explainQid = "";
      host.explainBusy = false;
      host.explainFollowUp = "";
      host.explainSavedQid = "";
      host.explainSaveError = "";
      host.explainSaveErrorQid = "";
      host.explainCollapsed = false;
      host.leakPending = null;
    }

function cancelExplain() {
      host.closeExplain();
      host.showMessage(host.t("e2.practice.aiGenerationCancelled", "已取消 AI 生成"), 2200, "info");
    }

async function handleSocraticFollowUp(msg: string) {
      host.explainFollowUp = msg;
      await host.sendFollowUp();
    }

async function persistExplainHistory() {
      await saveExplainConversationHistory(host.app, host.explainHistory);
    }

async function logAiTask(entry: { templateId: string; qid: string; status: string; tokens: number; messages: import("@/ai/client").AiMessage[] }) {
      await recordAiAuditTask(host.app, entry);
    }

async function loadAiTaskLog() {
      host.aiTaskLog = await loadAiAuditTaskLogs(host.app);
    }

function aiSettings() {
      return {
        endpoint: String(host.plugin.settingUtils?.get?.("aiEndpoint") ?? ""),
        apiKey: resolveAiKey(host.plugin),
        model: String(host.plugin.settingUtils?.get?.("aiModel") ?? "gpt-4o-mini"),
      };
    }

async function requireAiConsent(): Promise<boolean> {
      const { confirmDialogSync } = await import("../../../libs/dialog");
      const rawEndpoint = String(host.plugin.settingUtils?.get?.("aiEndpoint") ?? "");
      return ensureAiEndpointConsent(rawEndpoint, confirmDialogSync, host.readLocal, host.writeLocal, host.t, {
        hasPrivateKey: Boolean(resolveAiKey(host.plugin)),
        onBlocked: (msg) => {
          host.explainError = msg;
          host.showMessage(msg, 4600, "error");
        },
      });
    }

async function explainCurrent(mode: "explain" | "hint" | "socratic" | "dual-loop" | "storm" = "explain") {
      const q = host.session?.current;
      if (!q) {
        host.showMessage(host.t("e2.practice.noActiveQuestion", "当前无进行中的题目"), 2000, "info");
        return;
      }
      if (host.explainBusy) {
        host.showMessage(host.t("e2.practice.aiThinking", "AI 正在思考中，请稍候…"), 2000, "info");
        return;
      }
      if (mode !== "socratic" && mode !== "hint" && !host.feedback) {
        host.showMessage(host.t("e2.practice.submitBeforeAnalysis", "请先作答提交后再查看完整解析依据，或使用提示/苏格拉底启发引导"), 3000, "info");
        return;
      }
      host.explainSavedQid = ""; host.explainSaveError = ""; host.explainSaveErrorQid = ""; host.leakPending = null;
      host.explainQid = q.id;
      host.explainError = "";
      host.explainDraft = false;
      if (!host.app.kernelOnline) {
        host.explainBusy = false;
        host.explainText = "";
        host.explainError = host.t("state.offlineHint");
        host.showMessage(host.t("state.offlineHint"), 2500, "info");
        return;
      }
      if (!(await host.requireAiConsent())) return;
      const token = host.explainCoordinator.startRequest(q.id);
      host.abortExplainInFlight();
      const ctrl = new AbortController();
      host.explainAbortCtrl = ctrl;
      host.explainBusy = true; host.explainText = ""; host.explainError = ""; host.explainDraft = false; host.explainQid = q.id;
      host.socraticMode = mode;
      host.socraticModalOpen = true;
      const submitted = !!host.feedback;
      const learnerAns = host.feedback?.myAnswer ?? host.session?.getDraft(q.id) ?? null;
      try {
        const res = await executeAiExplain({
          q,
          mode,
          learnerAnswer: learnerAns,
          submitted,
          sessionId: host.session?.id ?? "",
          client: host.app.bridge as any,
          aiConfig: host.aiSettings(),
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;
        void host.logAiTask({ templateId: res.env.templateId, qid: res.reqCtx.qid, status: res.env.status, tokens: res.env.tokens, messages: res.messages });
        if (res.env.status === "ok" && res.env.data.text) {
          host.explainError = "";
          host.explainText = res.env.data.text;
          host.explainDraft = res.env.offlineDraft === true;
          host.explainHistory[q.id] = [...res.messages, { role: "assistant", content: res.env.data.text }];
          void host.persistExplainHistory().catch((e: unknown) => { host.explainSaveError = sanitizeLvUserError(e); });
          void host.app.recordAiUsage(res.ch.id, res.env.tokens, 1).catch(() => undefined);
          host.helpShown.set(q.id, mode === "dual-loop" || mode === "storm" ? "explain" : mode);
          lvLaunchpad.haptic(10);
        } else {
          host.explainText = "";
          host.explainError = formatEnvStatusLine(res.env, host.t);
          host.explainDraft = false;
          host.showMessage(host.t("e2.practice.aiResponseNotReady", "AI 响应未就绪：请查看下方解决方案指引"), 3200, "info");
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;
        const errMsg = sanitizeLvUserError(e);
        host.explainText = "";
        host.explainError = appendAiFailureGuidance(errMsg);
        host.explainDraft = false;
        host.showMessage(host.t("e2.practice.aiTaskFailed", "AI 任务失败：请检查思源设置或专属模型配置"), 3600, "error");
      } finally {
        if (host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) {
          host.explainBusy = false;
        }
        if (host.explainAbortCtrl === ctrl) host.explainAbortCtrl = null;
      }
    }

function hintButtonLabel(q: { id: string; options: string[] }): string {
      void host.sessionRev;
      return getHintButtonLabel(host.session?.getHintState(q.id).level ?? 0, q.options.length, host.t);
    }

async function requestHint() {
      const q = host.session?.current;
      if (!q || !host.session || host.explainBusy) return;
      host.explainSavedQid = ""; host.explainSaveError = ""; host.explainSaveErrorQid = "";
      host.explainQid = q.id; host.leakPending = null; host.explainError = ""; host.explainDraft = false;
      if (!host.app.kernelOnline) { host.explainText = ""; host.explainError = host.t("state.offlineHint"); return; }
      if (!(await host.requireAiConsent())) return;
      const token = host.explainCoordinator.startRequest(q.id);
      host.abortExplainInFlight();
      const ctrl = new AbortController();
      host.explainAbortCtrl = ctrl;
      host.socraticMode = "hint";
      host.socraticModalOpen = true;
      host.explainBusy = true; host.explainText = ""; host.explainError = ""; host.explainDraft = false;
      const submitted = !!host.feedback;
      const hintState = host.session.getHintState(q.id);
      const shown = hintState.level;
      const shownTexts = hintState.texts;

      try {
        const res = await executeAiHint({
          q,
          learnerAnswer: host.feedback?.myAnswer ?? host.session.getDraft(q.id) ?? null,
          submitted,
          sessionId: host.session.id,
          shownLevel: shown,
          shownTexts,
          client: host.app.bridge as any,
          aiConfig: host.aiSettings(),
          signal: ctrl.signal,
        });

        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;

        if (res.kind === "reveal") {
          host.explainText = host.t("explain.hintReveal");
          return;
        }

        void host.logAiTask({ templateId: res.env.templateId, qid: res.reqCtx.qid, status: res.env.status, tokens: res.env.tokens, messages: res.messages });

        if (res.env.status === "ok" && res.env.data.text) {
          if (!submitted && res.leakReasons) {
            host.leakPending = { level: res.step.level, text: res.env.data.text, reasons: res.leakReasons };
            host.socraticModalOpen = false;
            return;
          }
          const updatedTexts = [...shownTexts, res.env.data.text];
          host.session.setHintState(q.id, res.step.level, updatedTexts);
          host.explainText = formatHintLayersDisplay(updatedTexts, host.t);
          host.explainDraft = res.env.offlineDraft === true;
          host.helpShown.set(q.id, "hint");
          void host.app.recordAiUsage(res.ch.id, res.env.tokens, 1).catch(() => undefined);
        } else {
          host.explainError = formatEnvStatusLine(res.env, host.t);
          host.explainDraft = false;
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;
        host.explainError = appendAiFailureGuidance(sanitizeLvUserError(e));
        host.explainDraft = false;
      } finally {
        if (host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) {
          host.explainBusy = false;
        }
        if (host.explainAbortCtrl === ctrl) host.explainAbortCtrl = null;
      }
    }

function viewLeakedHint() {
      const q = host.session?.current;
      if (!q || !host.session || !host.leakPending) return;
      const hintLevels = new Map<string, 0 | 1 | 2 | 3>([[q.id, host.session.getHintState(q.id).level]]);
      const hintTexts = new Map<string, string[]>([[q.id, host.session.getHintState(q.id).texts]]);
      const res = applyLeakedHintToState(q.id, host.leakPending, hintLevels, hintTexts, host.t);
      host.session.setHintState(q.id, hintLevels.get(q.id) ?? host.leakPending.level, hintTexts.get(q.id) ?? []);
      host.explainText = res.explainText;
      host.helpShown.set(q.id, res.helpMode);
      host.leakPending = null;
    }

async function sendFollowUp() {
      const q = host.session?.current;
      if (q) host.addExposure(q.id, "followup");
      const history = host.explainHistory[q?.id ?? ""];
      if (!q || !history?.length || host.explainBusy || !host.explainFollowUp.trim()) return;
      if (!host.app.kernelOnline) {
        host.explainError = host.t("state.offlineHint");
        host.showMessage(host.t("state.offlineHint"), 2500, "info");
        return;
      }
      if (!(await host.requireAiConsent())) return;
      host.explainSavedQid = ""; host.explainSaveError = ""; host.explainSaveErrorQid = ""; host.explainError = "";
      const token = host.explainCoordinator.startRequest(q.id);
      host.abortExplainInFlight();
      const ctrl = new AbortController();
      host.explainAbortCtrl = ctrl;
      host.explainBusy = true;
      host.socraticModalOpen = true;

      try {
        const prompt = host.explainFollowUp.trim();
        const res = await executeAiFollowUpWorkflow({
          q,
          learnerAnswer: host.feedback?.myAnswer ?? null,
          submitted: !!host.feedback,
          sessionId: host.session?.id ?? "",
          history,
          prompt,
          client: host.app.bridge as any,
          aiConfig: host.aiSettings(),
          currentExplainText: host.explainText,
          t: host.t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;
        if (res.env) {
          void host.logAiTask({ templateId: res.env.templateId, qid: q.id, status: res.env.status, tokens: res.env.tokens, messages: history });
        }
        if (res.reply && res.updatedMessages && res.newExplainText) {
          host.explainError = "";
          host.explainHistory[q.id] = res.updatedMessages;
          void host.persistExplainHistory().catch((e: unknown) => { host.explainSaveError = sanitizeLvUserError(e); });
          host.explainText = res.newExplainText;
          host.explainDraft = res.env?.offlineDraft === true;
          host.explainFollowUp = "";
          if (res.chId && res.tokens) void host.app.recordAiUsage(res.chId, res.tokens, 1).catch(() => undefined);
        } else if (res.env && res.env.status !== "ok") {
          host.explainError = formatEnvStatusLine(res.env, host.t);
          host.showMessage(host.t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
        } else if (res.error) {
          host.explainError = appendAiFailureGuidance(res.error);
          host.showMessage(host.t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) return;
        host.explainError = appendAiFailureGuidance(sanitizeLvUserError(e));
        host.showMessage(host.t("e2.practice.aiFollowUpFailed", "AI 追问失败，请查看下方错误说明"), 3200, "error");
      } finally {
        if (host.explainCoordinator.isCurrent(token, host.session?.current?.id, q.id)) {
          host.explainBusy = false;
        }
        if (host.explainAbortCtrl === ctrl) host.explainAbortCtrl = null;
      }
    }

function clearReciteSubmitTimer() {
      if (host.speedTimer) { clearTimeout(host.speedTimer); host.speedTimer = null; }
      if (host.reciteSubmitTimer) clearTimeout(host.reciteSubmitTimer);
      host.reciteSubmitTimer = null;
    }

function scheduleReciteSubmit() {
      host.clearReciteSubmitTimer();
      const targetSession = host.session;
      const targetQuestionId = targetSession?.current?.id;
      const targetCursor = targetSession?.state?.cursor;
      if (!canScheduleReciteSubmit({
        view: host.view, session: host.session, targetSession, targetQuestionId, targetCursor,
        reciteToggle: host.reciteToggle, hasFeedback: !!host.feedback, exitBusy: host.exitBusy,
      })) return;
      host.reciteSubmitTimer = setTimeout(() => {
        host.reciteSubmitTimer = null;
        if (!canScheduleReciteSubmit({
          view: host.view, session: host.session, targetSession, targetQuestionId, targetCursor,
          reciteToggle: host.reciteToggle, hasFeedback: !!host.feedback, exitBusy: host.exitBusy,
        })) return;
        host.submitAnswer();
      }, 50);
    }

function toggleRecite() {
      host.reciteToggle = !host.reciteToggle;
      saveReciteModeSetting(host.writeLocal, host.reciteToggle);
      if (host.reciteToggle && !host.feedback) host.scheduleReciteSubmit();
      else host.clearReciteSubmitTimer();
    }

function togglePureListen() {
      const q = host.session?.current;
      if (!q) return;
      host.pureListen = !host.pureListen;
      if (host.pureListen) ttsSpeak(buildQuestionTtsText(q));
      else ttsStop();
    }

async function saveExplain() {
      const q = host.session?.current;
      const body = host.explainText;
      const qid = host.explainQid;
      if (!q || q.id !== qid || !body.trim() || host.explainError || host.explainSaveBusy || host.explainSavedQid === qid || host.explainDraft) return;
      host.explainSaveBusy = true;
      host.explainSaveError = ""; host.explainSaveErrorQid = qid;
      try {
        const res = await saveExplainToQuestionDoc(host.app, q, body, host.showMessage, host.t);
        if (res.success) {
          host.explainSavedQid = qid;
          host.explainSaveErrorQid = "";
        } else if (res.error) {
          host.explainSaveError = res.error;
        }
      } finally { host.explainSaveBusy = false; }
    }

async function toCard() {
      if (!host.session?.current) return;
      host.cardResult = "…";
      const res = await convertSingleQuestionToCard(host.app, host.activeBankId, host.bankName, host.session.current, host.t);
      host.cardResult = res.isError && host.offline ? host.t("state.offlineHint") : res.resultText;
    }

async function sameKpSession() {
      const all = await host.loadQuestions();
      const res = pickSameKpDrillQuestions(host.app, all, host.session, 10);
      if (res.errorKey) { host.errorMsg = host.t(res.errorKey); return; }
      await host.safeStart(res.questions, "special", () => {
        host.enterSessionView();
      });
    }

async function weakSpotDrill() {
      if (host.weakDrillBusy || !host.app) return;
      const roots = rankWeakTags(host.kpBreakdown).map((r) => r.root);
      if (!roots.length) { host.showMessage(host.t("weakspot.none", "本次没有正确率低于 60% 的薄弱标签"), 2600, "info"); return; }
      host.weakDrillBusy = true;
      try {
        const all = await host.loadQuestions();
        const derived = host.app.derived();
        const wrongQids = new Set<string>(
          [...derived.wrongbook.values()].filter((w) => w.status === "active").map((w) => w.qid),
        );
        const attemptedQids = new Set<string>(derived.byQuestion.keys());
        const picked = sampleWeakSpotDrill({ bank: all, weakRoots: roots, wrongQids, attemptedQids, count: 10 });
        if (!picked.length) {
          host.showMessage(host.t("weakspot.empty", "薄弱标签下暂无可练题目（当前题库无对应考点题）"), 3400, "error");
          return;
        }
        lvLaunchpad.haptic(10);
        await host.safeStart(picked, "special", () => {
          host.enterSessionView();
        });
      } finally {
        host.weakDrillBusy = false;
      }
    }

function cancelMisdiagnosis() {
      host.misdiagnosisAbortCtrl?.abort();
      host.misdiagnosisAbortCtrl = null;
      host.misdiagnosisBusy = "";
      host.showMessage(host.t("e2.practice.reasonAnalysisCancelled", "已取消错因分析"), 2200, "info");
    }

function attemptMeta(qid: string): { confidence?: "sure" | "fuzzy" | "guess"; helped?: boolean } {
      return queryAttemptMeta(host.app, host.session?.id ?? "", qid);
    }

async function runMisdiagnosis(a: { qid: string; grade: { myAnswer: string | null }; timeMs: number }) {
      const q = host.questionMap.get(a.qid);
      if (!q || host.misdiagnosisBusy || !host.session) return;
      if (!host.app.kernelOnline) { host.showMessage(host.t("state.offlineHint"), 2400, "info"); return; }
      if (!(await host.requireAiConsent())) return;
      const ctrl = new AbortController();
      host.misdiagnosisAbortCtrl = ctrl;
      host.misdiagnosisBusy = a.qid;
      try {
        const meta = host.attemptMeta(a.qid);
        const res = await executeMisdiagnosisWorkflow({
          app: host.app,
          q,
          myAnswer: a.grade.myAnswer ?? null,
          timeMs: a.timeMs,
          sessionId: host.session.id,
          meta,
          userThought: host.reflections[a.qid]?.text,
          aiConfig: host.aiSettings(),
          t: host.t,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;

        if (res.text) {
          host.misdiagnosisText = { ...host.misdiagnosisText, [a.qid]: res.text };
        } else if (res.error) {
          host.showMessage(res.error, 3600, "error");
        }
      } catch (e) {
        if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        host.showMessage(sanitizeLvUserError(e), 3600, "error");
      } finally {
        if (host.misdiagnosisAbortCtrl === ctrl) host.misdiagnosisAbortCtrl = null;
        host.misdiagnosisBusy = "";
      }
    }

async function adoptMisdiagnosis(qid: string) {
      const hypothesis = host.misdiagnosisText[qid];
      if (!hypothesis) return;
      const res = await mergeAdoptedMisdiagnosis(host.app, qid, hypothesis, host.t, host.showMessage);
      host.reflections = { ...host.reflections, [qid]: res };
    }

  return { cancelFlashCandidates, makeFlashCandidates, confirmFlashCards, abortExplainInFlight, closeExplain, cancelExplain, handleSocraticFollowUp, persistExplainHistory, logAiTask, loadAiTaskLog, aiSettings, requireAiConsent, explainCurrent, hintButtonLabel, requestHint, viewLeakedHint, sendFollowUp, clearReciteSubmitTimer, scheduleReciteSubmit, toggleRecite, togglePureListen, saveExplain, toCard, sameKpSession, weakSpotDrill, cancelMisdiagnosis, attemptMeta, runMisdiagnosis, adoptMisdiagnosis };
}
