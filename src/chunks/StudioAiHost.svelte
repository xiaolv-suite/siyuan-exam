<script lang="ts">
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import { onMount } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import AiStudioView from "@/ui/practice/AiStudioView.svelte";
  import type { ExamApp, BankInfo } from "@/app";
  import type { Question } from "@/core/types";
  import type { MaterialDoc } from "@/core/materials";
  import type { GleanClip } from "@/core/gleanBridge";
  import { probeGlean } from "@/core/gleanBridge";
  import { resolveAiKey } from "@/ai/secrets";
  import { ensureAiEndpointConsent } from "@/ai/consent";
  import { AI_CHUNK_MAX_CHARS, sliceText, PROMPT_PRESETS, type GenOptions, type GenIssue } from "@/ai/gen";
  import { classifyReviewQueue } from "@/core/reviewQueue";
  import { findNearDuplicate, type DedupStrategy } from "@/core/questionDedup";
  import { resolveLvAiDestinationLabel } from "@/libs/lv-notice-kit";
  import { beginLvAiWindowSuppression } from "@/libs/ai-window-suppression";
  import { appendAiFailureGuidance } from "@/ui/practice/services/aiWorkflowService";
  import {
    fetchGleanClips,
    batchMarkGleanClipsDone,
  } from "@/ui/practice/services/gleanEcosystemService";
  import {
    bridgeMaterialToAiAsync as serviceBridgeMaterialToAi,
    type MaterialExtractMeta,
  } from "@/ui/practice/services/materialManagementService";
  import {
    persistReviewQueue,
    restoreReviewQueue,
    recordGenerationUsage,
    executeAiQuestionGeneration,
    executeAiIssueRepair,
    approveSingleQuestion,
    approveBatchQuestions,
    extractAiSourceFromEditor,
    validateAndApplyCandidateEdit,
    verifyQueueBankMatch,
    buildGenOptionsSnapshot,
    createAiCandidateEditDraft,
    executeRegenSingleCandidate,
  } from "@/ui/practice/services/aiStudioService";
  import type { AiTaskLogEntry } from "@/ui/practice/services/aiAuditLogService";

  export interface AiSeedPayload {
    seq: number;
    source?: string;
    origin?: string;
    sourceBlockId?: string;
    sourceMaterial?: MaterialDoc | null;
    segmentMeta?: MaterialExtractMeta | null;
    kp?: string;
    quote?: string;
  }

  export interface StudioAiHostProps {
    app: ExamApp | null;
    plugin: any;
    hasBank: boolean;
    activeBankId: string;
    banks: BankInfo[];
    offline: boolean;
    questionsCount: number;
    /** 当前题库已有题目，用于统一近似重复检查（缺省时不做近似重复命中） */
    existingQuestions?: Question[];
    aiTaskLog: AiTaskLogEntry[];
    seedPayload?: AiSeedPayload | null;
    readLocal: (k: string) => string | null;
    writeLocal: (k: string, v: string) => void;
    t: (k: string, fb?: string) => string;
    showMessage: (msg: string, time?: number, type?: "info" | "error") => void;
    onback: () => void;
    onchangeView: (view: "manual" | "siyuan" | "materials" | "import" | "ai") => void;
    onQuestionsApproved: (minCount: number) => Promise<void>;
  }

  let { initialProps }: { initialProps: StudioAiHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<StudioAiHostProps>({ ...initialProps });
  let appliedSeedSeq = 0;

  let aiSource = $state("");
  let aiSourceOrigin = $state("");
  let aiSourceBlockId = $state("");
  let aiSourceMaterial = $state<MaterialDoc | null>(null);
  let aiSegmentMeta = $state<MaterialExtractMeta | null>(null);
  let aiSegmentBusy = $state(false);
  let aiRemainingChunks = $state<string[]>([]);

  let gleanAvailable = $state(false);
  let gleanBusy = $state(false);
  let gleanError = $state("");
  let gleanErrorAction = $state<"load" | "mark">("load");
  let gleanPendingDone = $state<GleanClip[]>([]);
  let gleanDoneBusy = $state(false);
  let gleanDoneNote = $state("");

  let aiTypes = $state<Question["type"][]>(["single", "multiple", "judge", "fill", "short"]);
  let aiCount = $state(5);
  let aiDifficulty = $state<"easy" | "medium" | "hard" | "mixed">("mixed");
  let aiPreset = $state<keyof typeof PROMPT_PRESETS>("default");
  let aiQuality = $state<"standard" | "economy">("standard");
  let aiKp = $state("");
  let aiQuote = $state("");
  let aiCustomHint = $state("");
  let aiCost = $state("");
  let aiError = $state("");
  let aiBusy = $state(false);
  let aiPreparing = $state(false);
  let aiBatchBusy = $state(false);
  let aiCancel = $state<{ aborted: boolean; controller?: AbortController }>({ aborted: false });
  let aiStreamText = $state("");
  let aiStreamPhase = $state<"idle" | "generate" | "review" | "repair">("idle");
  let aiStreamPreview = $state<Question[]>([]);

  let aiQueue = $state<Question[]>([]);
  let aiRejected = $state<{ index: number; reason: string }[]>([]);
  let aiDuplicates = $state(0);
  let aiDupStrategy = $state<DedupStrategy>("coexist");
  const aiExistingQuestions = $derived((currentProps.existingQuestions ?? []) as Question[]);
  const aiNearDupeCount = $derived(
    aiQueue.reduce((n, q) => n + (findNearDuplicate(q, aiExistingQuestions) ? 1 : 0), 0),
  );
  let aiSaved = $state(0);
  let aiQueueBankId = $state("");
  let aiQueueMaterial = $state("");
  let aiQueueOptions = $state<GenOptions | null>(null);
  let aiUsageTotal = $state<{ totalTokens: number; totalCalls: number } | null>(null);
  let editingAiId = $state("");
  let aiEditDraft = $state<{ stem: string; options: string[]; answer: string; analysis: string } | null>(null);
  let aiEditError = $state("");
  let aiRegenBusy = $state("");
  const approving = new SvelteSet<string>();

  const aiMutationBusy = $derived(aiBusy || aiPreparing || !!aiRegenBusy || approving.size > 0 || aiBatchBusy);
  const aiCustomEndpointSet = $derived(
    !!String(currentProps.plugin?.settingUtils?.get?.("aiEndpoint") ?? "").trim() &&
      !!resolveAiKey(currentProps.plugin),
  );
  const aiDestinationLabel = $derived(
    resolveLvAiDestinationLabel({
      channel: aiCustomEndpointSet ? "user_custom" : "siyuan",
      endpoint: String(currentProps.plugin?.settingUtils?.get?.("aiEndpoint") ?? ""),
    }).label,
  );

  function applySeedIfNew(seed?: AiSeedPayload | null): void {
    if (!seed || seed.seq <= appliedSeedSeq) return;
    appliedSeedSeq = seed.seq;
    if (typeof seed.source === "string") aiSource = seed.source;
    if (typeof seed.origin === "string") aiSourceOrigin = seed.origin;
    if (typeof seed.sourceBlockId === "string") aiSourceBlockId = seed.sourceBlockId;
    if (seed.sourceMaterial !== undefined) aiSourceMaterial = seed.sourceMaterial;
    if (seed.segmentMeta !== undefined) {
      aiSegmentMeta = seed.segmentMeta;
      aiRemainingChunks = [];
    }
    if (typeof seed.kp === "string" && seed.kp) aiKp = seed.kp;
    if (typeof seed.quote === "string" && seed.quote) aiQuote = seed.quote;
  }

  export function updateProps(nextProps: StudioAiHostProps): void {
    currentProps = { ...nextProps };
    applySeedIfNew(nextProps.seedPayload);
  }

  function aiSettings() {
    return {
      endpoint: String(currentProps.plugin?.settingUtils?.get?.("aiEndpoint") ?? ""),
      apiKey: resolveAiKey(currentProps.plugin),
      model: String(currentProps.plugin?.settingUtils?.get?.("aiModel") ?? "gpt-4o-mini"),
    };
  }

  async function requireAiConsent(): Promise<boolean> {
    const { confirmDialogSync } = await import("@/libs/dialog");
    const rawEndpoint = String(currentProps.plugin?.settingUtils?.get?.("aiEndpoint") ?? "");
    return ensureAiEndpointConsent(rawEndpoint, confirmDialogSync, currentProps.readLocal, currentProps.writeLocal, currentProps.t, {
      hasPrivateKey: Boolean(resolveAiKey(currentProps.plugin)),
      onBlocked: (msg) => {
        aiError = msg;
        currentProps.showMessage(msg, 4600, "error");
      },
    });
  }

  function snapshotAiOptions(): GenOptions {
    return buildGenOptionsSnapshot({
      types: aiTypes,
      count: aiCount,
      difficulty: aiDifficulty,
      kp: aiKp,
      sourceTitle: currentProps.t("ai.pastedMaterial"),
      preset: aiPreset,
      quality: aiQuality,
      pluginCustomHint: String(currentProps.plugin?.settingUtils?.get?.("aiCustomHint") ?? ""),
      userCustomHint: aiCustomHint,
      locator: aiQuote.trim() ? { quote: aiQuote.trim() } : undefined,
    });
  }

  async function persistAiQueue() {
    if (!currentProps.app) return;
    try {
      await persistReviewQueue(currentProps.app, {
        queue: aiQueue,
        rejected: aiRejected,
        duplicates: aiDuplicates,
        bankId: aiQueueBankId,
        material: aiQueueMaterial,
        options: aiQueueOptions,
      });
    } catch {
      aiError = currentProps.t("ai.queueSaveFailed");
    }
  }

  async function restoreAiQueue() {
    if (!currentProps.app) return;
    const v = await restoreReviewQueue(currentProps.app);
    if (v) {
      aiQueue = v.queue ?? [];
      aiRejected = v.rejected ?? [];
      aiDuplicates = v.duplicates ?? 0;
      aiQueueBankId = v.bankId ?? "";
      aiQueueMaterial = v.material ?? "";
      aiQueueOptions = v.options ?? null;
    }
  }

  onMount(() => {
    gleanAvailable = !!probeGlean(window);
    applySeedIfNew(currentProps.seedPayload);
    let alive = true;
    let endSuppression: (() => void) | undefined;
    // 先启用 lv-kit 原生进度遮罩抑制，再加载队列/用量等插件存储，
    // 避免打开 AI 窗口时的普通内核请求先弹出全屏 "Requesting..."。
    void beginLvAiWindowSuppression().then((end) => {
      if (!alive) {
        end();
        return;
      }
      endSuppression = end;
      void restoreAiQueue();
      if (currentProps.app) {
        void currentProps.app
          .aiUsage()
          .then((u: { totalTokens: number; totalCalls: number }) => (aiUsageTotal = u))
          .catch(() => {
            aiUsageTotal = null;
          });
      }
    });
    return () => {
      alive = false;
      endSuppression?.();
      endSuppression = undefined;
    };
  });

  async function importGleanClips() {
    if (gleanBusy) return;
    gleanBusy = true;
    gleanError = "";
    try {
      const res = await fetchGleanClips(window, 10, currentProps.showMessage, currentProps.t);
      if (res.error) {
        gleanError = res.error;
        return;
      }
      if (res.sourceBlock) {
        aiSource = aiSource.trim() ? `${aiSource.trim()}\n\n${res.sourceBlock}` : res.sourceBlock;
        aiSourceOrigin = "";
        gleanPendingDone = res.clips;
      }
    } catch (e) {
      gleanErrorAction = "load";
      gleanError = currentProps.t("ai.gleanLoadFailed").replace("{message}", sanitizeLvUserError(e));
    } finally {
      gleanBusy = false;
    }
  }

  async function markGleanDone() {
    if (gleanDoneBusy || !gleanPendingDone.length) return;
    gleanDoneBusy = true;
    gleanError = "";
    try {
      const res = await batchMarkGleanClipsDone(window, gleanPendingDone, currentProps.showMessage, currentProps.t);
      if (res.error) {
        gleanErrorAction = "mark";
        gleanError = res.error;
        return;
      }
      gleanDoneNote = res.note;
      if (res.okCount === gleanPendingDone.length) gleanPendingDone = [];
    } catch (e) {
      gleanErrorAction = "mark";
      gleanError = currentProps.t("ai.gleanMarkFailed").replace("{message}", sanitizeLvUserError(e));
    } finally {
      gleanDoneBusy = false;
    }
  }

  async function runAiGenerate(options?: { segmentedFirstOnly?: boolean; appendChunkText?: string }) {
    if (aiMutationBusy || !currentProps.activeBankId || !currentProps.app) return;
    const baseText = options?.appendChunkText ?? aiSource;
    if (!baseText.trim()) return;
    const requestBankId = currentProps.activeBankId;
    let requestMaterial = baseText;
    if (options?.segmentedFirstOnly) {
      const parts = sliceText(baseText, AI_CHUNK_MAX_CHARS);
      requestMaterial = parts[0] ?? baseText;
      aiRemainingChunks = parts.slice(1);
    } else if (!options?.appendChunkText) {
      aiRemainingChunks = [];
    }
    const isAppending = Boolean(options?.appendChunkText);
    const requestOptions = snapshotAiOptions();
    const requestGleanClips = [...gleanPendingDone];
    aiPreparing = true;
    try {
      const { confirmDialogSync } = await import("@/libs/dialog");
      if (
        !isAppending &&
        aiQueue.length &&
        !(await confirmDialogSync({
          title: currentProps.t("ai.regenerate"),
          content: currentProps.t("ai.regenerateConfirm").replace("{n}", String(aiQueue.length)),
        }))
      ) {
        return;
      }
      const rawEndpoint = String(currentProps.plugin?.settingUtils?.get?.("aiEndpoint") ?? "");
      const consented = await ensureAiEndpointConsent(
        rawEndpoint,
        confirmDialogSync,
        currentProps.readLocal,
        currentProps.writeLocal,
        currentProps.t,
        {
          hasPrivateKey: Boolean(resolveAiKey(currentProps.plugin)),
          onBlocked: (msg) => {
            aiError = msg;
            currentProps.showMessage(msg, 4600, "error");
          },
        },
      );
      if (!consented) return;
      const controller = new AbortController();
      aiCancel = { aborted: false, controller };
      aiBusy = true;
      aiError = "";
      aiStreamText = "";
      aiStreamPhase = "generate";
      aiStreamPreview = [];
      if (!isAppending) {
        aiQueue = [];
        aiRejected = [];
        aiDuplicates = 0;
        aiSaved = 0;
      }
      aiQueueBankId = requestBankId;
      aiQueueMaterial = requestMaterial;
      aiQueueOptions = requestOptions;
      void persistAiQueue();
      try {
        const r = await executeAiQuestionGeneration({
          client: currentProps.app.bridge as any,
          aiConfig: aiSettings(),
          material: requestMaterial,
          genOptions: {
            ...requestOptions,
            onChunk: (_chunk, meta) => {
              if (aiCancel.aborted) return;
              aiStreamPhase = meta.phase;
              aiStreamText = meta.text.length > 1600 ? meta.text.slice(-1600) : meta.text;
            },
            onPreviewQuestion: (q) => {
              if (aiCancel.aborted) return;
              if (!aiStreamPreview.some((it) => it.hash === q.hash)) {
                aiStreamPreview = [...aiStreamPreview, q];
              }
            },
          },
          signal: aiCancel,
        });
        if (aiCancel.aborted) {
          currentProps.showMessage(currentProps.t("ai.cancelled"), 4200, "info");
          return;
        }
        aiCost = `≈${r.approxTokens} tok · ${r.calls} ${currentProps.t("ai.usageCalls")}`;
        const mappedPending = aiSourceBlockId
          ? r.pending.map((q) => ({ ...q, sourceBlockId: q.sourceBlockId || aiSourceBlockId }))
          : r.pending;
        aiQueue = isAppending ? [...aiQueue, ...mappedPending] : mappedPending;
        aiRejected = isAppending ? [...aiRejected, ...r.rejected] : r.rejected;
        aiDuplicates = isAppending ? aiDuplicates + r.duplicates : r.duplicates;
        gleanPendingDone = requestGleanClips;
        try {
          aiUsageTotal = await recordGenerationUsage(currentProps.app, r.channelId, r.approxTokens, r.calls);
        } catch {
          currentProps.showMessage(currentProps.t("ai.usageSaveFailed"), 4200, "error");
        }
        void persistAiQueue();
        if (r.pending.length && gleanPendingDone.length) {
          const g = probeGlean(window);
          gleanDoneNote = g ? "" : currentProps.t("ai.gleanUnavailable");
        }
        if (!r.pending.length && !r.rejected.length && !isAppending) aiError = currentProps.t("ai.empty");
      } catch (e) {
        if (aiCancel.aborted || (e instanceof Error && e.name === "AbortError")) {
          currentProps.showMessage(currentProps.t("ai.cancelled"), 3000, "info");
        } else {
          aiError = appendAiFailureGuidance(sanitizeLvUserError(e));
        }
      } finally {
        aiCancel.aborted = false;
        aiBusy = false;
        aiStreamPhase = "idle";
        aiStreamText = "";
        aiStreamPreview = [];
      }
    } finally {
      aiPreparing = false;
    }
  }

  async function continueNextAiSegment() {
    if (aiMutationBusy || !aiRemainingChunks.length) return;
    const [nextChunk, ...rest] = aiRemainingChunks;
    aiRemainingChunks = rest;
    await runAiGenerate({ appendChunkText: nextChunk });
  }

  async function loadNextMaterialPdfSegment() {
    if (!currentProps.app || !aiSourceMaterial || !aiSegmentMeta?.nextStartPage || aiSegmentBusy) return;
    aiSegmentBusy = true;
    try {
      const bridged = await serviceBridgeMaterialToAi(currentProps.app, aiSourceMaterial, "", {
        startPage: aiSegmentMeta.nextStartPage,
      });
      aiSource = bridged.content;
      aiSegmentMeta = bridged.meta;
      aiRemainingChunks = [];
      currentProps.showMessage(bridged.toast, 4000, "info");
    } finally {
      aiSegmentBusy = false;
    }
  }

  function cancelAiGenerate() {
    aiCancel.aborted = true;
    aiCancel.controller?.abort();
    aiStreamPhase = "idle";
    aiStreamText = "";
    aiStreamPreview = [];
    currentProps.showMessage(currentProps.t("ai.cancelRequested"), 3000, "info");
  }

  async function aiSourceFromCurrentDoc() {
    if (!currentProps.app) return;
    try {
      const res = await extractAiSourceFromEditor(currentProps.plugin, currentProps.app.bridge as any, currentProps.t);
      if (!res) {
        currentProps.showMessage(currentProps.t("ai.noCurrentDoc"), 3600, "error");
        return;
      }
      aiSource = res.content;
      aiSourceOrigin = res.sourceOrigin;
      aiSourceBlockId = "";
      if (!aiKp.trim() && res.suggestedKp) aiKp = res.suggestedKp;
      currentProps.showMessage(res.toast, 2600, "info");
    } catch (e) {
      currentProps.showMessage(sanitizeLvUserError(e), 4200, "error");
    }
  }

  function queueBankMismatch(): boolean {
    const check = verifyQueueBankMatch(aiQueueBankId, currentProps.activeBankId, currentProps.t);
    if (!check.matched && check.errorMessage) {
      currentProps.showMessage(check.errorMessage, 4600, "error");
      return true;
    }
    return false;
  }

  async function retryRejected() {
    if (aiMutationBusy || !aiRejected.length || queueBankMismatch() || !currentProps.app) return;
    const source = aiQueueMaterial.trim();
    if (!source) {
      aiError = currentProps.t("ai.regenNoSource");
      return;
    }
    if (!(await requireAiConsent())) return;
    const rejected = [...aiRejected];
    const requestOptions = { ...(aiQueueOptions ?? snapshotAiOptions()), count: rejected.length };
    const controller = new AbortController();
    aiCancel = { aborted: false, controller };
    aiBusy = true;
    aiError = "";
    aiStreamText = "";
    aiStreamPhase = "repair";
    aiStreamPreview = [];
    try {
      const r = await executeAiIssueRepair({
        client: currentProps.app.bridge as any,
        aiConfig: aiSettings(),
        rejected: rejected as GenIssue[],
        source,
        genOptions: {
          ...requestOptions,
          onChunk: (_chunk, meta) => {
            if (aiCancel.aborted) return;
            aiStreamPhase = meta.phase;
            aiStreamText = meta.text.length > 1600 ? meta.text.slice(-1600) : meta.text;
          },
        },
        signal: aiCancel,
      });
      if (aiCancel.aborted) {
        currentProps.showMessage(currentProps.t("ai.cancelled"), 4200, "info");
        return;
      }
      aiCost = `≈${r.approxTokens} tok · ${r.calls} ${currentProps.t("ai.usageCalls")}`;
      aiQueue = [...aiQueue, ...r.pending];
      aiRejected = r.rejected;
      aiDuplicates += r.duplicates;
      try {
        aiUsageTotal = await recordGenerationUsage(currentProps.app, r.channelId, r.approxTokens, r.calls);
      } catch {
        currentProps.showMessage(currentProps.t("ai.usageSaveFailed"), 4200, "error");
      }
      void persistAiQueue();
      if (r.pending.length) currentProps.showMessage(currentProps.t("ai.repaired").replace("{n}", String(r.pending.length)), 2600, "info");
    } catch (e) {
      if (aiCancel.aborted || (e instanceof Error && e.name === "AbortError")) {
        currentProps.showMessage(currentProps.t("ai.cancelled"), 3000, "info");
      } else {
        aiError = appendAiFailureGuidance(sanitizeLvUserError(e));
      }
    } finally {
      aiCancel.aborted = false;
      aiBusy = false;
      aiStreamPhase = "idle";
      aiStreamText = "";
      aiStreamPreview = [];
    }
  }

  async function overwriteAiNearDuplicate(existing: Question, candidate: Question): Promise<void> {
    if (!currentProps.app) throw new Error(currentProps.t("state.appNotReady"));
    const withBlock = existing as Question & { blockId?: string };
    if (!withBlock.blockId) throw new Error(currentProps.t("ai.nearDupeMissingBlock", "已有题缺少思源块身份，无法覆盖；请改用「共存」或「跳过」"));
    await currentProps.app.updateQuestionContent(withBlock as any, {
      stem: candidate.stem,
      options: candidate.options,
      answer: candidate.answer,
      analysis: candidate.analysis ?? "",
      kp: candidate.kp ?? "",
      difficulty: candidate.difficulty,
      status: "published",
    });
  }

  async function approveAi(q: Question, silent = false) {
    if (aiBusy || aiPreparing || aiRegenBusy || approving.has(q.id) || queueBankMismatch() || !currentProps.activeBankId || !currentProps.app) return;
    const targetBankId = aiQueueBankId || currentProps.activeBankId;
    const nearMatch = findNearDuplicate(q, aiExistingQuestions);
    if (nearMatch && aiDupStrategy === "skip") {
      aiQueue = aiQueue.filter((x) => x.id !== q.id);
      void persistAiQueue();
      if (!silent) currentProps.showMessage(currentProps.t("ai.nearDupeSkipSingle", "已按「跳过」策略略过近似重复题"), 2800, "info");
      return;
    }
    if (nearMatch && aiDupStrategy === "overwrite") {
      approving.add(q.id);
      try {
        await overwriteAiNearDuplicate(nearMatch.existing, q);
        aiQueue = aiQueue.filter((x) => x.id !== q.id);
        aiSaved++;
        await currentProps.onQuestionsApproved(currentProps.questionsCount);
        void persistAiQueue();
        if (!silent) currentProps.showMessage(currentProps.t("ai.nearDupeOverwriteSingle", "已按「覆盖」策略更新近似重复的已有题"), 2800, "info");
      } catch (e) {
        if (!silent) currentProps.showMessage(currentProps.t("ai.nearDupeOverwriteFail", "覆盖失败：{message}").replace("{message}", sanitizeLvUserError(e)), 4000, "error");
      } finally {
        approving.delete(q.id);
      }
      return;
    }
    approving.add(q.id);
    aiQueue = aiQueue.filter((x) => x.id !== q.id);
    try {
      await approveSingleQuestion(currentProps.app, targetBankId, q);
      aiSaved++;
      await currentProps.onQuestionsApproved(currentProps.questionsCount + 1);
      void persistAiQueue();
    } catch (e) {
      aiQueue = [...aiQueue, q];
      if (!silent) currentProps.showMessage(currentProps.offline ? currentProps.t("state.offlineHint") : sanitizeLvUserError(e), 4200, "error");
    } finally {
      approving.delete(q.id);
    }
  }

  function dropAi(q: Question) {
    if (aiMutationBusy) return;
    aiQueue = aiQueue.filter((x) => x.id !== q.id);
    void persistAiQueue();
  }

  async function approveAllAi(subset?: Question[]) {
    if (aiMutationBusy || queueBankMismatch() || !currentProps.activeBankId || !currentProps.app) return;
    let targets = (Array.isArray(subset) && subset.length > 0 ? subset : aiQueue).slice();
    if (!targets.length) return;
    // 统一近似重复策略（与 Manual/Import 同口径）
    const nearTargets = targets
      .map((q) => ({ q, match: findNearDuplicate(q, aiExistingQuestions) }))
      .filter((it) => it.match);
    if (nearTargets.length > 0 && aiDupStrategy === "skip") {
      const skipIds = new Set(nearTargets.map((it) => it.q.id));
      aiQueue = aiQueue.filter((q) => !skipIds.has(q.id));
      targets = targets.filter((q) => !skipIds.has(q.id));
      void persistAiQueue();
      currentProps.showMessage(currentProps.t("ai.nearDupeSkipBatch", "已按「跳过」策略略过 {n} 道近似重复题").replace("{n}", String(nearTargets.length)), 3200, "info");
      if (!targets.length) return;
    } else if (nearTargets.length > 0 && aiDupStrategy === "overwrite") {
      const overwriteIds = new SvelteSet<string>();
      let overwritten = 0;
      for (const it of nearTargets) {
        try {
          await overwriteAiNearDuplicate(it.match!.existing, it.q);
          overwriteIds.add(it.q.id);
          overwritten++;
        } catch (e) {
          currentProps.showMessage(currentProps.t("ai.nearDupeOverwriteBatchFail", "覆盖近似重复题失败：{message}").replace("{message}", sanitizeLvUserError(e)), 4000, "error");
        }
      }
      if (overwriteIds.size > 0) {
        aiQueue = aiQueue.filter((q) => !overwriteIds.has(q.id));
        targets = targets.filter((q) => !overwriteIds.has(q.id));
        aiSaved += overwritten;
        void persistAiQueue();
        currentProps.showMessage(currentProps.t("ai.nearDupeOverwriteBatch", "已按「覆盖」策略更新 {n} 道近似重复的已有题").replace("{n}", String(overwritten)), 3200, "info");
      }
      if (!targets.length) return;
    }
    const warningCount = classifyReviewQueue(targets).counts.warning;
    if (warningCount > 0) {
      const { confirmDialogSync } = await import("@/libs/dialog");
      const ok = await confirmDialogSync({
        title: currentProps.t("ai.batchWarnTitle"),
        content: currentProps.t("ai.batchWarnContent")
          .replace("{t}", String(targets.length))
          .replace("{w}", String(warningCount)),
        confirmText: currentProps.t("ai.batchWarnConfirm"),
        cancelText: currentProps.t("common.cancel"),
      });
      if (!ok || aiMutationBusy || queueBankMismatch() || !currentProps.activeBankId || !currentProps.app) return;
    }
    aiBatchBusy = true;
    try {
      const targetBankId = aiQueueBankId || currentProps.activeBankId;
      const total = targets.length;
      const res = await approveBatchQuestions(currentProps.app, targetBankId, targets);
      aiSaved += res.approved.length;
      const approvedIds = new Set(res.approved.map((q) => q.id));
      aiQueue = aiQueue.filter((q) => !approvedIds.has(q.id));
      if (res.approved.length) await currentProps.onQuestionsApproved(currentProps.questionsCount + res.approved.length);
      void persistAiQueue();
      const failed = res.failed.length;
      if (total > 0) {
        currentProps.showMessage(
          failed
            ? currentProps.t("ai.batchPartial").replace("{f}", String(failed)).replace("{t}", String(total))
            : currentProps.t("ai.batchAllOk").replace("{n}", String(total)),
          4600,
          failed ? "error" : "info",
        );
      }
    } finally {
      aiBatchBusy = false;
    }
  }

  function startEditAi(q: Question) {
    if (aiMutationBusy) return;
    editingAiId = q.id;
    aiEditError = "";
    aiEditDraft = createAiCandidateEditDraft(q);
  }

  function cancelEditAi() {
    editingAiId = "";
    aiEditDraft = null;
    aiEditError = "";
  }

  function saveEditAi(q: Question) {
    if (!aiEditDraft) return;
    const res = validateAndApplyCandidateEdit(q, aiEditDraft);
    if (!res.valid || !res.question) {
      aiEditError = res.error || "";
      return;
    }
    aiQueue = aiQueue.map((x) => (x.id === q.id ? res.question! : x));
    cancelEditAi();
    void persistAiQueue();
  }

  async function regenOneAi(q: Question) {
    if (aiMutationBusy || queueBankMismatch() || !currentProps.app) return;
    if (!aiQueueMaterial.trim()) {
      currentProps.showMessage(currentProps.t("ai.regenNoSource"), 3600, "info");
      return;
    }
    if (!(await requireAiConsent())) return;
    const controller = new AbortController();
    aiCancel = { aborted: false, controller };
    aiRegenBusy = q.id;
    aiError = "";
    try {
      const r = await executeRegenSingleCandidate({
        client: currentProps.app.bridge as any,
        aiConfig: aiSettings(),
        material: aiQueueMaterial,
        genOptions: aiQueueOptions ?? snapshotAiOptions(),
        targetQuestion: q,
        signal: aiCancel,
      });
      aiCost = `≈${r.approxTokens} tok · ${r.calls} ${currentProps.t("ai.usageCalls")}`;
      aiUsageTotal = await recordGenerationUsage(currentProps.app, r.channelId, r.approxTokens, r.calls);
      if (aiCancel.aborted) {
        currentProps.showMessage(currentProps.t("ai.cancelled"), 3000, "info");
      } else if (r.newQuestion) {
        aiQueue = aiQueue.map((x) => (x.id === q.id ? r.newQuestion! : x));
        void persistAiQueue();
        currentProps.showMessage(currentProps.t("ai.regenDone"), 2800, "info");
      } else {
        aiError = r.rejectReason ?? currentProps.t("ai.empty");
      }
    } catch (e) {
      if (aiCancel.aborted || (e instanceof Error && e.name === "AbortError")) {
        currentProps.showMessage(currentProps.t("ai.cancelled"), 3000, "info");
      } else {
        aiError = appendAiFailureGuidance(sanitizeLvUserError(e));
      }
    } finally {
      aiCancel.aborted = false;
      aiRegenBusy = "";
    }
  }
</script>

<AiStudioView
  hasBank={currentProps.hasBank}
  activeBankId={currentProps.activeBankId}
  banks={currentProps.banks}
  {aiCustomEndpointSet}
  aiKeyConfigured={Boolean(resolveAiKey(currentProps.plugin))}
  onopenSettings={() => currentProps.plugin?.openSetting?.()}
  {aiError}
  bind:aiSource
  bind:aiSourceOrigin
  {gleanAvailable}
  {gleanBusy}
  {gleanError}
  {gleanErrorAction}
  {gleanPendingDone}
  {gleanDoneBusy}
  {gleanDoneNote}
  bind:aiTypes
  bind:aiCount
  bind:aiDifficulty
  bind:aiPreset
  bind:aiQuality
  bind:aiKp
  bind:aiQuote
  bind:aiCustomHint
  {aiBusy}
  {aiRegenBusy}
  {aiMutationBusy}
  {aiStreamText}
  {aiStreamPhase}
  {aiStreamPreview}
  {aiUsageTotal}
  bind:aiQueue
  {aiRejected}
  {aiDuplicates}
  bind:aiDupStrategy
  {aiNearDupeCount}
  {aiCost}
  {aiQueueBankId}
  {aiSaved}
  {editingAiId}
  {aiEditDraft}
  {aiEditError}
  aiTaskLog={currentProps.aiTaskLog}
  {aiSegmentMeta}
  {aiSegmentBusy}
  aiRemainingChunksCount={aiRemainingChunks.length}
  {aiDestinationLabel}
  t={currentProps.t}
  onback={currentProps.onback}
  onchangeView={currentProps.onchangeView}
  onfromDoc={aiSourceFromCurrentDoc}
  onimportGlean={() => void importGleanClips()}
  onmarkGleanDone={() => void markGleanDone()}
  ongenerate={() => void runAiGenerate()}
  onsegmentedGenerate={() => void runAiGenerate({ segmentedFirstOnly: true })}
  oncontinueNextChunk={() => void continueNextAiSegment()}
  onnextPdfSegment={() => void loadNextMaterialPdfSegment()}
  oncancel={cancelAiGenerate}
  onretryRejected={retryRejected}
  onapproveAll={(subset) => void approveAllAi(subset)}
  onclearQueue={async () => {
    if (aiQueue.length === 0) return;
    const { confirmDialogSync } = await import("@/libs/dialog");
    const ok = await confirmDialogSync({
      title: "清空 AI 候选池",
      content: `确定要清空当前 ${aiQueue.length} 道 AI 生成的候选题目吗？未采纳的题目将被丢弃。`,
    });
    if (ok) {
      aiQueue = [];
      void persistAiQueue();
    }
  }}
  onstartEdit={(q) => startEditAi(q)}
  onsaveEdit={(q) => saveEditAi(q)}
  oncancelEdit={cancelEditAi}
  onapproveOne={(q) => approveAi(q)}
  onregenOne={(q) => regenOneAi(q)}
  ondropOne={(q) => dropAi(q)}
/>
