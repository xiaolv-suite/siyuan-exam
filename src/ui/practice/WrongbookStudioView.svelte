<script lang="ts">
  import Icon from "../shared/Icon.svelte";
  import { SvelteMap } from "svelte/reactivity";
  import type { Question } from "../../core/types";
  import type { CbmSignal } from "../../core/cbm";
  import { handleTablistKeydown } from "./services/practiceKeyboardService";
  import PaperPresentationModal from "../shared/PaperPresentationModal.svelte";
  import ChunkHostMount from "../shared/ChunkHostMount.svelte";
  import { showExamNotice } from "../../libs/notice";
  import {
    getEliminationStage,
    getLadderGateState,
    summarizeCrossDayLadder,
  } from "../../core/eliminationLadder";
  import VariantDrillModal from "./VariantDrillModal.svelte";
  import {
    createDefaultWrongbookFilterState,
    hasActiveWrongbookFilters,
  } from "./services/wrongbookDispositionService";
  import { bucketWrongbookByEbbinghaus } from "../../core/wrongState";
  import { sanitizeKpDocSegment } from "../../core/blockTemplate";

  interface Props {
    wrongList: any[];
    eliminatedCount: number;
    clearPct: number;
    streakDays: number;
    reasonCounts: { unknown: number; careless: number; trap: number; unmarked: number };
    wbTab: "active" | "archived" | "eliminated" | "highrisk" | "fragile" | "ebbinghaus" | "ladder";
    activeBankId?: string;
    app?: any;
    wbReasonFilter: "all" | "careless" | "unknown" | "trap";
    wbFilterStubborn: boolean;
    wbLadderFilter?: string;
    wbKpOptions: string[];
    wbKpFilter: string;
    wbTagOptions?: string[];
    wbTagFilter?: string;
    wbDocOptions?: Array<{ docId: string; label: string; count: number }>;
    wbDocFilter?: string;
    wbSortMode: "default" | "wrongCount" | "kp";
    filteredWrongQueue: any[];
    /** 渲染切片（ux §3 virtualize-lists 口径）：只渲染前 200 行，「加载更多」逐步放量；计数与操作按钮仍按全量 */
    shownWrongQueue: any[];
    wbQueueHasMore: boolean;
    onloadMoreWbQueue: () => void;
    archivedWrongList: any[];
    eliminatedWrongList: any[];
    /** benchmark-fusion CBM 双维信号：高危盲区（自评确定却答错，最新态）与脆弱伪掌握（模糊/猜测却蒙对） */
    cbmHighrisk: CbmSignal[];
    cbmFragile: CbmSignal[];
    cbmHighriskQids: ReadonlySet<string>;
    wrongQueue: any[];
    effectiveEliminateStreak: number;
    printWrongBusy: boolean;
    cheatSheetBusy: boolean;
    hasCardsPlugin: boolean;
    wrongBusyId: string;
    cramCount: number;
    bulkMasterBusy: boolean;
    questionMap: Map<string, Question>;
    t: (k: string, fb?: string) => string;
    reasonOf: (qid: string) => string;
    isStubbornWrong: (w: any) => boolean;
    getStubbornRemediation: (w: any) => { reasonText: string };
    onstartDrill: (mode: "quick" | "wrong" | "cram") => void;
    onbackToEntry: () => void;
    onprintWrongSheet: (kind: "retest" | "question" | "answer" | "interactive") => void;
    onexportCheatSheet: () => void;
    onsaveWrongbookAsDoc: () => void;
    onsyncWrongbookToCards: () => void;
    onlaunchWrongbookMockExam: () => void;
    onstartFilteredWrongDrill: () => void;
    onstartWrongFor: (qid: string) => void;
    onsyncSingleWrongToCard: (qid: string) => void;
    ontraceMotherQuestion: (q: Question) => void;
    ondrillVariantFor: (q: Question) => void;
    onsnoozeWrong: (qid: string, days: number) => void;
    onarchiveWrong: (qid: string) => void;
    onstartSameKpFor: (qid: string) => void;
    onmasterWrong: (qid: string) => void;
    onrestoreWrongToActive: (qid: string) => void;
    onunarchiveWrong: (qid: string) => void;
    onmasterAllWrong: () => void;
    onbrowseWrongFilter: () => void;
    onchangeWbSortMode: (val: string) => void;
    onstartCbmDrill?: (kind: "highrisk" | "fragile") => void;
    onstartCustomDrill?: (qids: string[]) => void;
    onstartBlindFlashDrill?: (qids: string[]) => void;
    onopenInSiYuan?: (rootId: string, blockId?: string, opt?: any) => void;
    ontracebackBlock?: (blockId: string, rootId?: string) => void;
    ondiagnosePrereqs?: (q: Question) => void;
    oneditReflection?: (qid: string) => void;
    onvariantPromoted?: (res: { seedQid: string; nextStage: string; streak: number; isMastered: boolean; crossDayGated?: boolean }) => void;
    onmanageStubbornToCards?: () => void;
    reflections?: Record<string, { text: string; at: number }>;
    lastSavedWrongbookDoc?: { docId: string; title: string } | null;
  }

  let {
    wrongList,
    eliminatedCount,
    clearPct,
    streakDays,
    reasonCounts,
    wbTab = $bindable(),
    wbReasonFilter = $bindable(),
    wbFilterStubborn = $bindable(),
    wbLadderFilter = $bindable("all"),
    wbKpOptions,
    wbKpFilter = $bindable(),
    wbTagOptions = [],
    wbTagFilter = $bindable(""),
    wbDocOptions = [],
    wbDocFilter = $bindable(""),
    wbSortMode = $bindable(),
    filteredWrongQueue,
    shownWrongQueue,
    wbQueueHasMore,
    onloadMoreWbQueue,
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
    t,
    reasonOf,
    isStubbornWrong,
    getStubbornRemediation,
    onstartDrill,
    onbackToEntry,
    onprintWrongSheet,
    onexportCheatSheet,
    onsaveWrongbookAsDoc,
    onsyncWrongbookToCards,
    onlaunchWrongbookMockExam,
    onstartFilteredWrongDrill,
    onstartWrongFor,
    onsyncSingleWrongToCard,
    ontraceMotherQuestion,
    ondrillVariantFor,
    onsnoozeWrong,
    onarchiveWrong,
    onstartSameKpFor,
    onmasterWrong,
    onrestoreWrongToActive,
    onunarchiveWrong,
    onmasterAllWrong,
    onbrowseWrongFilter,
    onchangeWbSortMode,
    onstartCbmDrill,
    onstartCustomDrill,
    onstartBlindFlashDrill,
    onopenInSiYuan,
    ontracebackBlock,
    ondiagnosePrereqs,
    oneditReflection,
    onvariantPromoted,
    onmanageStubbornToCards,
    reflections = {},
    lastSavedWrongbookDoc = null,
    activeBankId = "",
    app = undefined,
  }: Props = $props();

  const qOf = (qid: string) => questionMap.get(qid);
  const totalWrongs = $derived(Math.max(1, wrongList.length));
  const hasAnyWrongbookItems = $derived(
    wrongList.length > 0 ||
    archivedWrongList.length > 0 ||
    eliminatedWrongList.length > 0 ||
    cbmHighrisk.length > 0 ||
    cbmFragile.length > 0,
  );
  const hasActiveWbFilters = $derived(
    hasActiveWrongbookFilters({
      reasonFilter: wbReasonFilter,
      filterStubborn: wbFilterStubborn,
      kpFilter: wbKpFilter,
      tagFilter: wbTagFilter,
      docFilter: wbDocFilter,
      ladderFilter: wbLadderFilter,
    }),
  );

  function clearAllWbFilters() {
    const defaults = createDefaultWrongbookFilterState();
    wbReasonFilter = defaults.reasonFilter;
    wbFilterStubborn = defaults.filterStubborn;
    wbLadderFilter = defaults.ladderFilter;
    wbKpFilter = defaults.kpFilter;
    wbTagFilter = defaults.tagFilter;
    wbDocFilter = defaults.docFilter;
  }

  // 错题消除阶梯统计
  const ladderSummary = $derived.by(() => {
    void wrongQueue;
    return summarizeCrossDayLadder(
      wrongList,
      app?.wrongOverlay,
      effectiveEliminateStreak,
      Date.now(),
    );
  });

  // 变式题机弹窗状态
  let variantModalOpen = $state(false);
  let variantModalSeed = $state<Question | null>(null);
  let variantModalWrongItem = $state<any>(null);

  function openVariantModal(q: Question, w?: any) {
    variantModalSeed = q;
    variantModalWrongItem = w ?? wrongList.find((x) => x.qid === q.id) ?? null;
    variantModalOpen = true;
    void ondrillVariantFor;
  }

  async function handleSaveVariantToBank(variantQ: Question) {
    if (!app) return;
    const banks: Array<{ id: string }> = app.listBanks?.() ?? [];
    const bankIdSet = new Set(banks.map((b) => b.id));
    const targetBankId = (activeBankId && bankIdSet.has(activeBankId) ? activeBankId : "") || banks[0]?.id || "";
    const docIdFromSeed = variantQ.rootId && !bankIdSet.has(variantQ.rootId) ? variantQ.rootId : "";

    if (targetBankId && typeof app.writeManualQuestion === "function") {
      await app.writeManualQuestion(targetBankId, variantQ);
      showExamNotice(t("wrongbook.variantSaved"), 2500, "info");
      return;
    }

    let targetDocId = docIdFromSeed;
    if (!targetDocId && targetBankId && typeof app.ensureDoc === "function") {
      targetDocId = await app.ensureDoc(targetBankId, `/${sanitizeKpDocSegment(variantQ.kp, "变式特训")}`);
    }
    if (!targetDocId || bankIdSet.has(targetDocId)) {
      throw new Error("未定位到有效题库文档（禁止将笔记本 ID 直接作为块父级）");
    }
    if (app.bridge?.appendQuestions) {
      await app.bridge.appendQuestions(targetDocId, [variantQ]);
      showExamNotice(t("wrongbook.variantSaved"), 2500, "info");
    }
  }

  let ebbinghausOnlyDue = $state(false);
  const lastAttemptAtByQid = $derived.by(() => {
    void wrongQueue;
    const map = new SvelteMap<string, number>();
    const allAttempts = app?.attempts?.all?.() ?? [];
    for (const ev of allAttempts) {
      if (!ev || ev.verdict === "not_attempted") continue;
      const prev = map.get(ev.qid) ?? 0;
      if ((ev.ts ?? 0) > prev) map.set(ev.qid, ev.ts);
    }
    return map;
  });
  const ebbinghausBuckets = $derived.by(() => {
    void wbTab;
    const nowTs = Date.now();
    return bucketWrongbookByEbbinghaus(wrongQueue, lastAttemptAtByQid, nowTs);
  });
  const dueNowCount = $derived(ebbinghausBuckets[0]?.items.length ?? 0);

  let wrongPrintFormat = $state<"retest" | "question" | "answer" | "interactive" | "cheat">("retest");
  let presentationOpen = $state(false);
  let wbAssembleOpen = $state(false);
  let wbAssembleQuestions = $state<Question[]>([]);

  function openWrongbookAssemble() {
    const qs = filteredWrongQueue.map((w) => questionMap.get(w.qid)).filter((q): q is Question => !!q);
    if (!qs.length) return;
    wbAssembleQuestions = qs;
    wbAssembleOpen = true;
  }

  function handlePrintWrongFormat() {
    if (wrongPrintFormat === "cheat") {
      onexportCheatSheet();
    } else {
      onprintWrongSheet(wrongPrintFormat);
    }
  }
</script>

<div class="lv-pad">
  <div class="lv-screen-head">
    <span class="lv-eyebrow">WRONG BOOK</span>
    <h1 class="lv-h1">{t("wrongbook.title")}</h1>
    <p>{t("wrongbook.desc").replace("{n}", String(effectiveEliminateStreak))}</p>
  </div>
  {#if !hasAnyWrongbookItems}
    <div class="lv-empty">
      <div class="lv-empty-icon"><Icon name="check" size={26} /></div>
      <b>{t("wrongbook.emptyTitle")}</b>
      <p class="lv-muted">{t("wrongbook.emptyDesc")}</p>
      <div class="lv-row" style="justify-content:center;margin-top:18px">
        <button class="lv-btn lv-btn--primary" onclick={() => void onstartDrill("quick")}><Icon name="zap" size={15} /> {t("mode.quick")}</button>
        <button class="lv-btn" onclick={onbackToEntry}><Icon name="home" size={15} /> {t("wrongbook.backToPractice")}</button>
      </div>
    </div>
  {:else}
    <div class="lv-metrics-bar">
      <div class="lv-metric-item">
        <div class="lv-metric-lbl"><Icon name="xcircle" size={13} /><span>{t("wrongbook.metric.active")}</span></div>
        <div class="lv-metric-val">{wrongList.length}</div>
        <span class="lv-muted" style="font-size:var(--lv-font-size-xs)">{t("wrongbook.metric.active.note")}</span>
      </div>
      <div class="lv-metric-item">
        <div class="lv-metric-lbl"><Icon name="check" size={13} /><span>{t("wrongbook.metric.eliminated")}</span></div>
        <div class="lv-metric-val">{eliminatedCount}</div>
        <span class="lv-muted" style="font-size:var(--lv-font-size-xs)">{t("wrongbook.metric.eliminated.note")}</span>
      </div>
      <div class="lv-metric-item">
        <div class="lv-metric-lbl"><Icon name="target" size={13} /><span>{t("wrongbook.metric.progress")}</span></div>
        <div class="lv-metric-val">{clearPct}%</div>
        <span class="lv-muted" style="font-size:var(--lv-font-size-xs)">{t("wrongbook.metric.progress.note")}</span>
      </div>
      <div class="lv-metric-item">
        <div class="lv-metric-lbl"><Icon name="flame" size={13} /><span>{t("widget.streak")}</span></div>
        <div class="lv-metric-val">{streakDays} <span style="font-size:16px;font-weight:600">{t("entry.days")}</span></div>
        <span class="lv-muted" style="font-size:var(--lv-font-size-xs)">{t("widget.streak.note")}</span>
      </div>
    </div>
    <div class="lv-shell-grid">
      <div class="stack lv-wb-progress">
        <div class="lv-card lv-wb-progress-card">
          <b class="lv-block-title lv-wb-progress-title">{t("wrongbook.progress")}</b>
          <div class="lv-row lv-wb-progress-head" style="justify-content:space-between;margin:4px 0 8px">
            <strong class="num lv-wb-progress-pct" style="font-size:22px;color:var(--lv-data-accent)">{clearPct}%</strong>
            <span class="lv-chip lv-chip--amb num">{t("wrongbook.eliminated.note").replace("{e}", String(eliminatedCount)).replace("{a}", String(wrongList.length))}</span>
          </div>
          <div class="lv-progress"><i style="width:{clearPct}%;background:var(--lv-data-accent)"></i></div>
          <!-- 三级错题消除阶梯分布与综合攻坚进度 -->
          <div style="margin-top:14px;padding-top:10px;border-top:1px dashed var(--lv-border-subtle)">
            <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 6px">
              <span style="font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px">
                <Icon name="layers" size={12} /> {t("wrongbook.ladderTitle")}
              </span>
              <span class="lv-muted" style="font-size:12px">{t("wrongbook.weightedProgress")} {ladderSummary.weightedProgress}%</span>
            </div>
            <div style="display:flex;height:8px;border-radius:var(--lv-radius-pill);overflow:hidden;background:var(--lv-border-subtle);margin:6px 0 8px;gap:2px">
              {#if ladderSummary.toConquerCount > 0}
                <div style="flex:{ladderSummary.toConquerCount};background:var(--lv-red);border-radius:var(--lv-radius-pill)" title={`🔴 待攻克: ${ladderSummary.toConquerCount} 题`}></div>
              {/if}
              {#if ladderSummary.strengtheningCount > 0}
                <div style="flex:{ladderSummary.strengtheningCount};background:var(--lv-amber);border-radius:var(--lv-radius-pill)" title={`🟡 强化中: ${ladderSummary.strengtheningCount} 题`}></div>
              {/if}
              {#if eliminatedCount > 0}
                <div style="flex:{eliminatedCount};background:var(--lv-green);border-radius:var(--lv-radius-pill)" title={`🟢 已掌握出库: ${eliminatedCount} 题`}></div>
              {/if}
            </div>
            <div class="lv-row" style="justify-content:space-between;font-size:12px;margin:0">
              <span style="color:var(--lv-red);font-weight:600">{t("wrongbook.stage.toConquerBadge")} {ladderSummary.toConquerCount}</span>
              <span style="color:var(--lv-amber-deep);font-weight:600">{t("wrongbook.stage.strengtheningBadge")} {ladderSummary.strengtheningCount}</span>
              <span style="color:var(--lv-green);font-weight:600">{t("wrongbook.stage.masteredBadge")} {eliminatedCount}</span>
            </div>
          </div>
          <div class="divider" style="margin:16px 0 12px"></div>
          <b class="lv-block-title">{t("wrongbook.reasons")}</b>
          <!-- 多段全圆角比例条（一目了然看清错因结构） -->
          <div style="display:flex;height:8px;border-radius:var(--lv-radius-pill);overflow:hidden;background:var(--lv-border-subtle);margin:8px 0 12px;gap:2px">
            {#if reasonCounts.unknown > 0}
              <div style="flex:{reasonCounts.unknown};background:var(--lv-red);border-radius:var(--lv-radius-pill)" title={`${t("reason.unknown")}: ${reasonCounts.unknown} (${Math.round(reasonCounts.unknown/totalWrongs*100)}%)`}></div>
            {/if}
            {#if reasonCounts.careless > 0}
              <div style="flex:{reasonCounts.careless};background:var(--lv-amber);border-radius:var(--lv-radius-pill)" title={`${t("reason.careless")}: ${reasonCounts.careless} (${Math.round(reasonCounts.careless/totalWrongs*100)}%)`}></div>
            {/if}
            {#if reasonCounts.trap > 0}
              <div style="flex:{reasonCounts.trap};background:var(--lv-accent);border-radius:var(--lv-radius-pill)" title={`${t("reason.trap")}: ${reasonCounts.trap} (${Math.round(reasonCounts.trap/totalWrongs*100)}%)`}></div>
            {/if}
            {#if reasonCounts.unmarked > 0}
              <div style="flex:{reasonCounts.unmarked};background:var(--lv-text-3);border-radius:var(--lv-radius-pill)" title={`${t("reason.unmarked")}: ${reasonCounts.unmarked} (${Math.round(reasonCounts.unmarked/totalWrongs*100)}%)`}></div>
            {/if}
          </div>
          <div class="lv-chart-row">
            <span class="lv-row" style="align-items:center;gap:6px">
              <span class="lv-dot" style="background:var(--lv-red)"></span>
              <span>{t("reason.unknown")}</span>
            </span>
            <div class="lv-progress"><i style="width:{Math.round((reasonCounts.unknown / Math.max(1, wrongList.length)) * 100)}%;background:var(--lv-red)"></i></div>
            <strong class="num">{reasonCounts.unknown}</strong>
          </div>
          <div class="lv-chart-row">
            <span class="lv-row" style="align-items:center;gap:6px">
              <span class="lv-dot" style="background:var(--lv-amber)"></span>
              <span>{t("reason.careless")}</span>
            </span>
            <div class="lv-progress"><i style="width:{Math.round((reasonCounts.careless / Math.max(1, wrongList.length)) * 100)}%;background:var(--lv-amber)"></i></div>
            <strong class="num">{reasonCounts.careless}</strong>
          </div>
          <div class="lv-chart-row">
            <span class="lv-row" style="align-items:center;gap:6px">
              <span class="lv-dot" style="background:var(--lv-accent)"></span>
              <span>{t("reason.trap")}</span>
            </span>
            <div class="lv-progress"><i style="width:{Math.round((reasonCounts.trap / Math.max(1, wrongList.length)) * 100)}%;background:var(--lv-accent)"></i></div>
            <strong class="num">{reasonCounts.trap}</strong>
          </div>
          <div class="lv-chart-row">
            <span class="lv-row" style="align-items:center;gap:6px">
              <span class="lv-dot" style="background:var(--lv-text-3)"></span>
              <span>{t("reason.unmarked")}</span>
            </span>
            <div class="lv-progress"><i style="width:{Math.round((reasonCounts.unmarked / Math.max(1, wrongList.length)) * 100)}%;background:var(--lv-text-3)"></i></div>
            <strong class="num">{reasonCounts.unmarked}</strong>
          </div>
          <p class="lv-muted" style="font-size:var(--lv-font-size-caption);margin:6px 0 0">{t("wrongbook.reasons.note")}</p>
        </div>
      </div>
      <div class="stack lv-wb-queue">
        <div class="lv-card">
          <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 10px;flex-wrap:wrap;gap:8px">
            <div class="lv-session-dock" role="tablist" tabindex="-1" aria-label={t("wrongbook.queue")} onkeydown={handleTablistKeydown}>
              <button type="button" role="tab" tabindex={wbTab === "active" ? 0 : -1} class="lv-chip" class:acc={wbTab === "active"} aria-selected={wbTab === "active"} onclick={() => wbTab = "active"}>
                {t("wrongbook.tabActive")} ({wrongList.length})
              </button>
              <button type="button" role="tab" tabindex={wbTab === "archived" ? 0 : -1} class="lv-chip" class:acc={wbTab === "archived"} aria-selected={wbTab === "archived"} onclick={() => wbTab = "archived"}>
                {t("wrongbook.tabArchived")} ({archivedWrongList.length})
              </button>
              <button type="button" role="tab" tabindex={wbTab === "eliminated" ? 0 : -1} class="lv-chip" class:acc={wbTab === "eliminated"} aria-selected={wbTab === "eliminated"} onclick={() => wbTab = "eliminated"}>
                {t("wrongbook.tabEliminated")} ({eliminatedWrongList.length})
              </button>
              <!-- benchmark-fusion（Moodle CBM 标杆）：确定度双维分栏——高危盲区与脆弱伪掌握 -->
              <button type="button" role="tab" tabindex={wbTab === "highrisk" ? 0 : -1} class="lv-chip" class:acc={wbTab === "highrisk"} class:lv-chip--red={wbTab !== "highrisk" && cbmHighrisk.length > 0} aria-selected={wbTab === "highrisk"} title={t("cbm.highrisk.tip")} onclick={() => wbTab = "highrisk"}>
                {t("cbm.highrisk")} ({cbmHighrisk.length})
              </button>
              <button type="button" role="tab" tabindex={wbTab === "fragile" ? 0 : -1} class="lv-chip" class:acc={wbTab === "fragile"} class:lv-chip--amb={wbTab !== "fragile" && cbmFragile.length > 0} aria-selected={wbTab === "fragile"} title={t("cbm.fragile.tip")} onclick={() => wbTab = "fragile"}>
                {t("cbm.fragile")} ({cbmFragile.length})
              </button>
              <button type="button" role="tab" tabindex={wbTab === "ebbinghaus" ? 0 : -1} class="lv-chip" class:acc={wbTab === "ebbinghaus"} aria-selected={wbTab === "ebbinghaus"} title="按艾宾浩斯 1/3/7/15 天记忆周期自动归集错题，分列看板攻坚" onclick={() => wbTab = "ebbinghaus"}>
                <Icon name="clock" size={12} /> {t("wrongbook.ebbinghausTab")}
              </button>
              <button type="button" role="tab" tabindex={wbTab === "ladder" ? 0 : -1} class="lv-chip" class:acc={wbTab === "ladder"} aria-selected={wbTab === "ladder"} title="三阶错题消除与出库看板：待攻克 -> 强化中 -> 已掌握" onclick={() => wbTab = "ladder"}>
                <Icon name="layers" size={12} /> {t("wrongbook.ladderTitle")} ({ladderSummary.toConquerCount + ladderSummary.strengtheningCount})
              </button>
            </div>
            <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
              <div class="lv-row" style="margin:0;gap:3px;align-items:center">
                <select class="lv-select sm" style="font-size:12px;padding:2px 8px;max-width:130px" bind:value={wrongPrintFormat} aria-label="选择错题导出排版格式" disabled={printWrongBusy || cheatSheetBusy || !filteredWrongQueue.length}>
                  <option value="retest">{t("wrongbook.format.retest")}</option>
                  <option value="question">{t("wrongbook.format.question")}</option>
                  <option value="answer">{t("wrongbook.format.answer")}</option>
                  <option value="interactive">{t("wrongbook.format.interactive")}</option>
                  <option value="cheat">{t("wrongbook.format.cheat")}</option>
                </select>
                <button class="lv-btn sm lv-btn--ghost" onclick={handlePrintWrongFormat} disabled={printWrongBusy || cheatSheetBusy || !filteredWrongQueue.length} aria-busy={printWrongBusy || cheatSheetBusy} title="按选定版式导出打印或生成纯净纸面卷">
                  <Icon name="file" size={13} /> {t("wrongbook.quickExport")}
                </button>
                <button class="lv-btn sm lv-btn--ghost" onclick={openWrongbookAssemble} disabled={!filteredWrongQueue.length} title="进入专业组卷排版工坊，自定义 A4 双栏错题清零卷、总分表与答题留白并直接打印">
                  <Icon name="printer" size={13} /> {t("wrongbook.assembleLayout")}
                </button>
                <button class="lv-btn sm lv-btn--ghost" onclick={() => (presentationOpen = true)} disabled={!filteredWrongQueue.length} title="进入大屏放映模式逐题讲评与复盘错题">
                  <Icon name="monitor" size={13} /> {t("wrongbook.presentation")}
                </button>
              </div>
              <button class="lv-btn sm lv-btn--ghost" onclick={onsaveWrongbookAsDoc} disabled={!filteredWrongQueue.length} title="将当前筛选的错题组建排版为思源笔记文档，折叠答案，卸载插件永久保留"><Icon name="file" size={13} /> {t("wrongbook.saveAsSiyuanDoc")}</button>
              <button
                class="lv-btn sm {wbFilterStubborn ? 'lv-btn--primary' : 'lv-btn--ghost'}"
                style={!hasCardsPlugin ? "opacity: 0.45;" : ""}
                onclick={onsyncWrongbookToCards}
                disabled={!filteredWrongQueue.length}
                title={hasCardsPlugin ? (wbFilterStubborn ? "将当前筛选的顽疾错题同步推送到小驴闪卡（siyuan-lv-cards）卡包中进行重点强化复习" : "将当前筛选的错题同步推送到小驴闪卡（siyuan-lv-cards）卡包中进行智能间隔复习") : "未检测到小驴闪卡插件（siyuan-lv-cards），安装后可一键将错题同步至闪卡包复习；当前内置错题重练 100% 独立可用"}
              >
                <Icon name="layers" size={13} /> {wbFilterStubborn ? "顽疾推闪卡" : t("wrongbook.pushCards")}
              </button>
              {#if onmanageStubbornToCards}
                <button type="button" class="lv-btn sm lv-btn--ghost" onclick={onmanageStubbornToCards} disabled={!wrongList.length} title={t("wrongbook.manageStubbornTip")}>
                  <Icon name="compass" size={13} /> {t("wrongbook.manageStubborn")}
                </button>
              {/if}
              <button class="lv-btn sm lv-btn--primary" onclick={onlaunchWrongbookMockExam} disabled={!filteredWrongQueue.length} title="将当前筛选的错题组建为全真限时模拟考卷，拉起答题卡进行考场高压攻坚"><Icon name="clock" size={13} /> {t("wrongbook.launchExam")}</button>
            </div>
          </div>
          {#if lastSavedWrongbookDoc?.docId && onopenInSiYuan}
            <div class="lv-row" style="margin:0 0 10px;padding:6px 12px;background:var(--lv-surface-2);border-radius:var(--lv-r-2, 10px);border:1px solid var(--lv-border-subtle);justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px" role="status">
              <span style="font-size:var(--lv-font-size-sm);display:inline-flex;align-items:center;gap:6px">
                <Icon name="check" size={13} /> {t("wrongbook.syncedDoc")}<b>《{lastSavedWrongbookDoc.title}》</b>
              </span>
              <button type="button" class="lv-btn sm lv-btn--ghost" onclick={() => onopenInSiYuan(lastSavedWrongbookDoc.docId)}>
                <Icon name="link" size={12} /> {t("wrongbook.openInSiyuan")}
              </button>
            </div>
          {/if}
          {#if wbTab === "active"}
            <div class="lv-row" role="group" aria-label="错因过滤" style="gap:var(--lv-space-compact);margin:8px 0 12px;flex-wrap:wrap;align-items:center">
              <button class="lv-chip" class:acc={wbReasonFilter === "all"} aria-pressed={wbReasonFilter === "all"} onclick={() => wbReasonFilter = "all"}>
                {t("wrongbook.filterAll")} ({wrongQueue.length})
              </button>
              <button class="lv-chip" class:acc={wbReasonFilter === "careless"} aria-pressed={wbReasonFilter === "careless"} onclick={() => wbReasonFilter = "careless"}>
                {t("wrongbook.filterCareless")} ({reasonCounts.careless})
              </button>
              <button class="lv-chip" class:acc={wbReasonFilter === "unknown"} class:lv-chip--red={reasonCounts.unknown > 0} aria-pressed={wbReasonFilter === "unknown"} onclick={() => wbReasonFilter = "unknown"}>
                {t("wrongbook.filterUnknown")} ({reasonCounts.unknown})
              </button>
              <button class="lv-chip" class:acc={wbReasonFilter === "trap"} aria-pressed={wbReasonFilter === "trap"} onclick={() => wbReasonFilter = "trap"}>
                {t("wrongbook.filterTrap")} ({reasonCounts.trap})
              </button>
              <button class="lv-chip" class:acc={wbFilterStubborn} class:lv-chip--amb={wbFilterStubborn} aria-pressed={wbFilterStubborn} onclick={() => wbFilterStubborn = !wbFilterStubborn} title={t("wrongbook.filterStubbornTip")}>
                <Icon name="flame" size={12} /> {t("wrongbook.filterStubborn")}
              </button>
              <select class="lv-select sm" style="max-width:160px" bind:value={wbLadderFilter} aria-label={t("wrongbook.ladderFilter")}>
                <option value="all">{t("wrongbook.ladderFilterAll")}</option>
                <option value="due_out">{t("wrongbook.ladderFilterDueOut")} ({ladderSummary.dueTodayCount})</option>
                <option value="waiting_day">{t("wrongbook.ladderFilterWaiting")} ({ladderSummary.waitingTomorrowCount})</option>
              </select>
              {#if wbKpOptions.length > 0}
                <select class="lv-select sm" style="max-width:140px" bind:value={wbKpFilter} aria-label="筛选考点章节">
                  <option value="">{t("wrongbook.allKpChapters")}</option>
                  {#each wbKpOptions as kp (kp)}
                    <option value={kp}>{kp}</option>
                  {/each}
                </select>
              {/if}
              {#if wbTagOptions && wbTagOptions.length > 0}
                <select class="lv-select sm" style="max-width:140px" bind:value={wbTagFilter} aria-label="筛选专属/模考标签">
                  <option value="">{t("wrongbook.allTags")}</option>
                  {#each wbTagOptions as tag (tag)}
                    <option value={tag}>{tag}</option>
                  {/each}
                </select>
              {/if}
              {#if wbDocOptions && wbDocOptions.length > 0}
                <select class="lv-select sm" style="max-width:160px" bind:value={wbDocFilter} aria-label="筛选来源文档">
                  <option value="">{t("wrongbook.allSourceDocs")} ({wbDocOptions.length})</option>
                  {#each wbDocOptions as doc (doc.docId)}
                    <option value={doc.docId}>{doc.label} ({doc.count})</option>
                  {/each}
                </select>
              {/if}
              {#if hasActiveWbFilters}
                <button
                  type="button"
                  class="lv-btn sm lv-btn--ghost"
                  onclick={clearAllWbFilters}
                  title="清空错因、顽固、考点、标签与来源文档全部筛选条件"
                  aria-label="清空筛选"
                >
                  <Icon name="rotate" size={12} /> {t("wrongbook.clearFilters", "清空筛选")}
                </button>
              {/if}
              <div class="lv-row" style="margin:0 0 0 auto;gap:6px;align-items:center">
                <span class="lv-muted" style="font-size:12px">{t("wrongbook.sortLabel")}</span>
                <select
                  class="lv-select sm"
                  style="max-width:130px"
                  bind:value={wbSortMode}
                  onchange={(e) => onchangeWbSortMode((e.target as HTMLSelectElement).value)}
                  title="切换错题排序方式"
                  aria-label="切换错题排序方式"
                >
                  <option value="default">{t("wrongbook.sort.default")}</option>
                  <option value="wrongCount">{t("wrongbook.sort.wrongCount")}</option>
                  <option value="kp">{t("wrongbook.sort.kp")}</option>
                </select>
                {#if filteredWrongQueue.length > 0}
                  <button class="lv-btn sm lv-btn--primary" onclick={onstartFilteredWrongDrill} title={t("wrongbook.drillFiltered")}>
                    <Icon name="play" size={13} /> {t("wrongbook.drillFiltered")} ({filteredWrongQueue.length})
                  </button>
                {/if}
              </div>
            </div>
            {#each shownWrongQueue as w, wi (w.qid)}
              {@const q = qOf(w.qid)}
              {@const stubborn = isStubbornWrong(w)}
              {@const stage = getEliminationStage(w, effectiveEliminateStreak)}
              {@const gate = getLadderGateState(w, Date.now(), effectiveEliminateStreak)}
              <div class="lv-wrong-row">
                <div class="lv-wrong-header">
                  <span class="task-number num">{wi + 1}</span>
                  <div class="lv-wrong-main">
                    <div class="lv-wrong-stem" title={q?.stem ?? w.qid}>
                      {q?.stem ? q.stem.slice(0, 120) : `[错题 ${w.qid.slice(-8)}] 原题目已不在当前题库中`}
                    </div>
                    <div class="lv-wrong-meta">
                      <span>{t("wrongbook.wrongN").replace("{n}", String(w.wrongCount))}</span>
                      {#if stubborn}
                        <span class="lv-chip lv-chip--amb sm" title={getStubbornRemediation(w).reasonText}>
                          <Icon name="flame" size={11} /> {t("wrongbook.stubbornBadge")}
                        </span>
                      {/if}
                      {#if cbmHighriskQids.has(w.qid)}
                        <span class="lv-chip lv-chip--red sm" title={t("cbm.highrisk.tip")}>
                          <Icon name="xcircle" size={11} /> {t("cbm.highrisk")}
                        </span>
                      {/if}
                      {#if stage === "to_conquer"}
                        <span class="lv-chip lv-chip--red sm" title={`🔴 待攻克：近期做错，连对 0/${effectiveEliminateStreak}`}>
                          <Icon name="target" size={11} /> {t("wrongbook.stage.toConquer")}
                        </span>
                      {:else if stage === "strengthening"}
                        <span class="lv-chip lv-chip--amb sm" title={`🟡 强化中：连对 ${w.streakCorrect}/${effectiveEliminateStreak}，再对 ${Math.max(1, effectiveEliminateStreak - w.streakCorrect)} 次彻底出库`}>
                          <Icon name="zap" size={11} /> {t("wrongbook.stage.strengthening")} ({w.streakCorrect}/{effectiveEliminateStreak})
                        </span>
                      {:else}
                        <span class="lv-chip lv-chip--grn sm" title="🟢 已掌握：达成连续答对出库标准">
                          <Icon name="check" size={11} /> {t("wrongbook.stage.mastered")}
                        </span>
                      {/if}
                      {#if gate.blockedBySameDay}
                        <span class="lv-chip lv-chip--amb sm" title={t("wrongbook.crossDayWaitingTip")}>
                          <Icon name="clock" size={11} /> {t("wrongbook.crossDayWaiting")}
                        </span>
                      {:else if gate.stage === "strengthening" && gate.eligibleToday}
                        <span class="lv-chip lv-chip--grn sm" title={t("wrongbook.crossDayDueTip")}>
                          <Icon name="zap" size={11} /> {t("wrongbook.crossDayDue")}
                        </span>
                      {/if}
                      {#if reasonOf(w.qid)}<span class="lv-chip num">{t("reason." + reasonOf(w.qid))}</span>{/if}
                      <span>{t("wrongbook.lastWrong")} {new Date(w.lastWrongAt).toLocaleDateString()}</span>
                      {#if q?.kp}
                        <button
                          type="button"
                          class="lv-chip num"
                          style="cursor:pointer"
                          title="点击筛选该章节考点错题"
                          onclick={() => { wbKpFilter = q.kp.split("/")[0]; }}
                        >
                          {q.kp}
                        </button>
                      {/if}
                      {#if q?.blockId}
                        <button
                          type="button"
                          class="lv-chip lv-traceback-btn"
                          style="cursor:pointer;color:var(--lv-accent);font-weight:600"
                          title="一键定位并穿透跳转至该题摘录的思源笔记原块上下文"
                          onclick={() => ontracebackBlock?.(q.blockId, q.rootId)}
                        >
                          {t("wrongbook.tracebackBlock")}
                        </button>
                      {/if}
                    </div>
                    {#if reflections[w.qid]?.text}
                      <div class="lv-muted" style="font-size:var(--lv-font-size-caption);margin-top:4px">
                        <Icon name="pencil" size={11} /> {t("wrongbook.reflectionLabel")}{reflections[w.qid].text}
                      </div>
                    {/if}
                  </div>
                </div>

                <div class="lv-wrong-toolbar">
                  <div class="lv-row" style="margin:0;gap:6px;align-items:center">
                    <button class="lv-btn sm lv-btn--primary" onclick={() => onstartWrongFor(w.qid)}>
                      <Icon name="play" size={13} /> {t("wrongbook.retry")}
                    </button>
                    {#if q?.blockId && onopenInSiYuan}
                      <button type="button" class="lv-btn sm lv-btn--ghost" title="在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开）" onclick={(e) => onopenInSiYuan(q.rootId || "", q.blockId, { event: e })}>
                        <Icon name="pin" size={12} /> {t("wrongbook.openOrigin")}
                      </button>
                    {/if}
                    {#if oneditReflection}
                      <button class="lv-btn sm lv-btn--ghost" title="记录或修改本题复盘反思（同步写回思源题块）" onclick={() => oneditReflection(w.qid)}>
                        <Icon name="pencil" size={12} /> {reflections[w.qid]?.text ? t("reflection.edit") : t("reflection.add")}
                      </button>
                    {/if}
                  </div>
                  <div class="lv-row" style="margin:0;gap:4px;align-items:center">
                    {#if w.wrongCount >= 2}
                      <button class="lv-btn sm lv-btn--ghost" style="color:var(--lv-brand-deep);font-weight:600" title="顽疾错题：推送到小驴闪卡卡包进行智能间隔复习" onclick={() => onsyncSingleWrongToCard(w.qid)}>
                        <Icon name="layers" size={12} /> {t("wrongbook.pushCardShort")}
                      </button>
                    {/if}
                    <button class="lv-btn sm lv-btn--ghost" title={t("wrongbook.traceMother")} onclick={() => { const q = qOf(w.qid); if (q) ontraceMotherQuestion(q); }}>
                      <Icon name="compass" size={12} /> {t("wrongbook.motherQuestion")}
                    </button>
                    <button
                      class="lv-btn sm lv-btn--ghost"
                      style="color:var(--lv-brand-deep);font-weight:600"
                      title="✨ AI 考点变式衍生题机：4维换元变式测验与阶梯攻坚"
                      onclick={() => { const q = qOf(w.qid); if (q) openVariantModal(q, w); }}
                    >
                      <Icon name="zap" size={12} /> {t("wrongbook.variantMachine")}
                    </button>
                    {#if ondiagnosePrereqs}
                      <button class="lv-btn sm lv-btn--ghost" title="自适应根因溯源：分析前置依赖链，定位导致本题失分的先修短板与推荐攻克路径" onclick={() => { const q = qOf(w.qid); if (q) ondiagnosePrereqs(q); }}>
                        <Icon name="compass" size={12} /> {t("wrongbook.rootCause")}
                      </button>
                    {/if}
                    <button class="lv-btn sm lv-btn--ghost" title={t("wrongbook.snooze7")} onclick={() => onsnoozeWrong(w.qid, 7)}>
                      <Icon name="clock" size={12} /> {t("wrongbook.snooze7")}
                    </button>
                    <button class="lv-btn sm lv-btn--ghost" title={t("wrongbook.archiveTip")} onclick={() => onarchiveWrong(w.qid)}>
                      <Icon name="folder" size={12} /> {t("wrongbook.archive")}
                    </button>
                    <button class="lv-btn sm lv-btn--ghost" style="color:var(--lv-green);font-weight:600" title={t("wrongbook.masteredTip")} disabled={wrongBusyId === w.qid || !!wrongBusyId} aria-busy={wrongBusyId === w.qid} onclick={() => onmasterWrong(w.qid)}>
                      <Icon name="check" size={12} /> {wrongBusyId === w.qid ? "…" : t("wrongbook.mastered")}
                    </button>
                  </div>
                </div>
              </div>
            {:else}
              <div class="lv-empty" style="margin:8px 0;padding:28px 16px" role="status">
                <div class="lv-empty-icon">
                  <Icon name={wrongList.length === 0 ? "check" : "search"} size={22} />
                </div>
                <b>{wrongList.length === 0 ? "当前在册错题已全部清零" : "当前筛选条件下暂无错题"}</b>
                <p class="lv-muted" style="margin-bottom:0">
                  {wrongList.length === 0
                    ? "可切换上方分栏查看脆弱伪掌握、高危盲区、已消灭或已归档题目。"
                    : t("wrongbook.noFiltered")}
                </p>
                {#if hasActiveWbFilters}
                  <div class="lv-row" style="justify-content:center;margin-top:14px">
                    <button type="button" class="lv-btn lv-btn--primary sm" onclick={clearAllWbFilters} aria-label="清空筛选">
                      <Icon name="rotate" size={13} /> {t("wrongbook.clearFilters", "清空筛选")}
                    </button>
                  </div>
                {/if}
              </div>
            {/each}
            {#if wbQueueHasMore}
              <!-- ux §3 virtualize-lists：长队列分批渲染，与浏览页 200/+=200 同口径；上方计数/操作按钮仍按全量口径 -->
              <div class="lv-row" style="justify-content:center;margin:12px 0 4px">
                <button class="lv-btn sm lv-btn--ghost" onclick={onloadMoreWbQueue}>
                  <Icon name="expand" size={13} /> {t("wrongbook.loadMore")}（{t("wrongbook.remaining")} <span class="num">{filteredWrongQueue.length - shownWrongQueue.length}</span> {t("browse.count")}）
                </button>
              </div>
            {/if}
          {:else if wbTab === "highrisk"}
            <!-- benchmark-fusion：高危盲区（Moodle CBM Misconception）——自信答错即概念误区，置顶呈现 -->
            <div class="lv-row" style="justify-content:space-between;align-items:center;margin:8px 0 4px;flex-wrap:wrap;gap:8px">
              <p class="lv-muted" style="font-size:var(--lv-font-size-caption);margin:0">
                {t("cbm.highrisk.desc")}
              </p>
              {#if cbmHighrisk.length > 0 && onstartCbmDrill}
                <button class="lv-btn sm lv-btn--primary" onclick={() => onstartCbmDrill("highrisk")}>
                  <Icon name="play" size={13} /> {t("wrongbook.cbm.highriskDrill")} ({cbmHighrisk.length})
                </button>
              {/if}
            </div>
            <div class="stack-sm" style="margin-top:6px">
              {#each cbmHighrisk as s, wi (s.qid)}
                {@const q = qOf(s.qid)}
                <div class="lv-wrong-row" style="border-left:3px solid var(--lv-red)">
                  <div class="lv-wrong-header">
                    <span class="task-number num" style="background:color-mix(in srgb, var(--lv-red) 14%, transparent);color:var(--lv-red-deep, var(--lv-red))">{wi + 1}</span>
                    <div class="lv-wrong-main">
                      <div class="lv-wrong-stem" title={q?.stem ?? s.qid}>{q?.stem.slice(0, 80) ?? s.qid}</div>
                      <div class="lv-wrong-meta">
                        <span class="lv-chip sm lv-chip--red" style="display:inline-flex;align-items:center;gap:4px"><Icon name="xcircle" size={11} /> {t("cbm.highrisk")}</span>
                        <span class="lv-chip num">{t("confidence.sure")} ✕</span>
                        {#if s.myAnswer}<span class="lv-muted num">{t("session.myAnswer")}: {s.myAnswer}</span>{/if}
                        <span>{new Date(s.ts).toLocaleDateString()}</span>
                        {#if q?.kp}<span class="lv-chip num">{q.kp}</span>{/if}
                        {#if q?.blockId}
                          <button
                            type="button"
                            class="lv-chip lv-traceback-btn"
                            style="cursor:pointer;color:var(--lv-accent);font-weight:600"
                            title="一键定位并穿透跳转至该题摘录的思源笔记原块上下文"
                            onclick={() => ontracebackBlock?.(q.blockId, q.rootId)}
                          >
                            {t("wrongbook.tracebackBlock")}
                          </button>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <div class="lv-wrong-toolbar">
                    <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
                      <button class="lv-btn sm" onclick={() => onstartWrongFor(s.qid)}><Icon name="play" size={13} /> {t("wrongbook.retry")}</button>
                      {#if q?.blockId && onopenInSiYuan}
                        <button type="button" class="lv-btn sm lv-btn--ghost" title="在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开）" onclick={(e) => onopenInSiYuan(q.rootId || "", q.blockId, { event: e })}><Icon name="pin" size={12} /> {t("wrongbook.openOrigin")}</button>
                      {/if}
                      <button class="lv-btn sm lv-btn--ghost" title={t("wrongbook.sameKpTip")} onclick={() => onstartSameKpFor(s.qid)}><Icon name="link" size={13} /> {t("wrongbook.sameKp")}</button>
                      {#if ondiagnosePrereqs}
                        <button class="lv-btn sm lv-btn--ghost" title="自适应根因溯源：分析前置依赖链，定位导致本题失分的先修短板与推荐攻克路径" onclick={() => { const q = qOf(s.qid); if (q) ondiagnosePrereqs(q); }}>
                          <Icon name="compass" size={12} /> {t("wrongbook.rootCause")}
                        </button>
                      {/if}
                    </div>
                  </div>
                </div>
              {:else}
                <div class="lv-muted" style="padding:16px 0;text-align:center">{t("cbm.highrisk.empty")}</div>
              {/each}
            </div>
          {:else if wbTab === "fragile"}
            <!-- benchmark-fusion：脆弱伪掌握（Moodle CBM Lucky Guess）——蒙对题归集，防考试漏网 -->
            <div class="lv-row" style="justify-content:space-between;align-items:center;margin:8px 0 4px;flex-wrap:wrap;gap:8px">
              <p class="lv-muted" style="font-size:var(--lv-font-size-caption);margin:0">
                {t("cbm.fragile.desc")}
              </p>
              {#if cbmFragile.length > 0 && onstartCbmDrill}
                <button class="lv-btn sm lv-btn--primary" onclick={() => onstartCbmDrill("fragile")}>
                  <Icon name="play" size={13} /> {t("wrongbook.cbm.fragileDrill")} ({cbmFragile.length})
                </button>
              {/if}
            </div>
            <div class="stack-sm" style="margin-top:6px">
              {#each cbmFragile as s, wi (s.qid)}
                {@const q = qOf(s.qid)}
                <div class="lv-wrong-row" style="border-left:3px solid var(--lv-amber)">
                  <div class="lv-wrong-header">
                    <span class="task-number num" style="background:color-mix(in srgb, var(--lv-amber) 16%, transparent);color:var(--lv-amber-deep)">{wi + 1}</span>
                    <div class="lv-wrong-main">
                      <div class="lv-wrong-stem" title={q?.stem ?? s.qid}>{q?.stem.slice(0, 80) ?? s.qid}</div>
                      <div class="lv-wrong-meta">
                        <span class="lv-chip sm lv-chip--amb" style="display:inline-flex;align-items:center;gap:4px"><Icon name="help" size={11} /> {t("cbm.fragile")}</span>
                        <span class="lv-chip num">{t("confidence." + s.confidence)} ✓</span>
                        <span>{new Date(s.ts).toLocaleDateString()}</span>
                        {#if q?.kp}<span class="lv-chip num">{q.kp}</span>{/if}
                        {#if q?.blockId}
                          <button
                            type="button"
                            class="lv-chip lv-traceback-btn"
                            style="cursor:pointer;color:var(--lv-accent);font-weight:600"
                            title="一键定位并穿透跳转至该题摘录的思源笔记原块上下文"
                            onclick={() => ontracebackBlock?.(q.blockId, q.rootId)}
                          >
                            {t("wrongbook.tracebackBlock")}
                          </button>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <div class="lv-wrong-toolbar">
                    <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
                      <button class="lv-btn sm" onclick={() => onstartWrongFor(s.qid)}><Icon name="play" size={13} /> {t("wrongbook.retry")}</button>
                      {#if q?.blockId && onopenInSiYuan}
                        <button type="button" class="lv-btn sm lv-btn--ghost" title="在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开）" onclick={(e) => onopenInSiYuan(q.rootId || "", q.blockId, { event: e })}><Icon name="pin" size={12} /> {t("wrongbook.openOrigin")}</button>
                      {/if}
                      <button class="lv-btn sm lv-btn--ghost" title={t("wrongbook.sameKpTip")} onclick={() => onstartSameKpFor(s.qid)}><Icon name="link" size={13} /> {t("wrongbook.sameKp")}</button>
                      {#if ondiagnosePrereqs}
                        <button class="lv-btn sm lv-btn--ghost" title="自适应根因溯源：分析前置依赖链，定位导致本题失分的先修短板与推荐攻克路径" onclick={() => { const q = qOf(s.qid); if (q) ondiagnosePrereqs(q); }}>
                          <Icon name="compass" size={12} /> {t("wrongbook.rootCause")}
                        </button>
                      {/if}
                    </div>
                  </div>
                </div>
              {:else}
                <div class="lv-muted" style="padding:16px 0;text-align:center">{t("cbm.fragile.empty")}</div>
              {/each}
            </div>
          {:else if wbTab === "eliminated"}
            <div class="stack-sm" style="margin-top:8px">
              {#each eliminatedWrongList as w, wi (w.qid)}
                {@const q = qOf(w.qid)}
                <div class="lv-wrong-row" style="border-left:3px solid var(--lv-green)">
                  <div class="lv-wrong-header">
                    <span class="task-number num" style="background:var(--lv-green-soft);color:var(--lv-green)">{wi + 1}</span>
                    <div class="lv-wrong-main">
                      <div class="lv-wrong-stem" title={q?.stem ?? w.qid}>{q?.stem.slice(0, 80) ?? w.qid}</div>
                      <div class="lv-wrong-meta">
                        <span class="lv-chip sm lv-chip--grn" style="display:inline-flex;align-items:center;gap:4px"><Icon name="check" size={11} /> {t("wrongbook.tabEliminated")}</span>
                        <span>{t("wrongbook.wrongN").replace("{n}", String(w.wrongCount))}</span>
                        <span>{t("wrongbook.eliminatedAt")} {new Date(w.lastWrongAt).toLocaleDateString()}</span>
                        {#if q?.kp}<span class="lv-chip num">{q.kp}</span>{/if}
                        {#if q?.blockId}
                          <button
                            type="button"
                            class="lv-chip lv-traceback-btn"
                            style="cursor:pointer;color:var(--lv-accent);font-weight:600"
                            title="一键定位并穿透跳转至该题摘录的思源笔记原块上下文"
                            onclick={() => ontracebackBlock?.(q.blockId, q.rootId)}
                          >
                            {t("wrongbook.tracebackBlock")}
                          </button>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <div class="lv-wrong-toolbar">
                    <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
                      {#if q?.blockId && onopenInSiYuan}
                        <button type="button" class="lv-btn sm lv-btn--ghost" title="在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开）" onclick={(e) => onopenInSiYuan(q.rootId || "", q.blockId, { event: e })}><Icon name="pin" size={12} /> {t("wrongbook.openOrigin")}</button>
                      {/if}
                      <button class="lv-btn sm lv-btn--ghost" onclick={() => onstartWrongFor(w.qid)}>
                        <Icon name="play" size={13} /> {t("wrongbook.retry")}
                      </button>
                      <button class="lv-btn sm lv-btn--ghost" onclick={() => onrestoreWrongToActive(w.qid)}>
                        <Icon name="rotate" size={12} /> {t("wrongbook.restoreToActive")}
                      </button>
                    </div>
                  </div>
                </div>
              {:else}
                <div class="lv-muted" style="padding:16px 0;text-align:center">{t("wrongbook.eliminatedEmpty")}</div>
              {/each}
            </div>
          {:else if wbTab === "ebbinghaus"}
            <div class="lv-row" style="justify-content:space-between;align-items:center;margin:10px 0 4px;flex-wrap:wrap;gap:8px">
              <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
                <span class="lv-chip sm num" class:lv-chip--red={dueNowCount > 0}>{t("wrongbook.ebbinghaus.dueTodayTag")} {dueNowCount} {t("wrongbook.questionUnit")}</span>
                <button type="button" class="lv-chip sm" class:acc={ebbinghausOnlyDue} onclick={() => (ebbinghausOnlyDue = !ebbinghausOnlyDue)}>
                  {ebbinghausOnlyDue ? t("wrongbook.ebbinghaus.onlyDue") : t("wrongbook.ebbinghaus.allBuckets")}
                </button>
              </div>
              {#if dueNowCount > 0}
                <button class="lv-btn sm" style="border-color:var(--lv-red);color:var(--lv-red);font-weight:600" onclick={() => onstartBlindFlashDrill ? onstartBlindFlashDrill(ebbinghausBuckets[0].items.map((it) => it.item.qid)) : onstartCustomDrill?.(ebbinghausBuckets[0].items.map((it) => it.item.qid))} title="全键盘极速翻面消错：空格翻看答案，1记住晋级 / 2仍错重置">
                  {t("wrongbook.ebbinghaus.dueBlindDrill")} ({dueNowCount})
                </button>
              {/if}
            </div>
            <div class="lv-kanban-grid" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:12px;margin-top:8px">
              {#each (ebbinghausOnlyDue ? ebbinghausBuckets.slice(0, 1) : ebbinghausBuckets) as b (b.id)}
                <div class="lv-card" style="padding:12px;background:var(--lv-surface-2);border-radius:var(--lv-r-2, 10px);border:1px solid var(--lv-border-subtle);display:flex;flex-direction:column;gap:8px">
                  <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0">
                    <div>
                      <b style="font-size:13px;display:flex;align-items:center;gap:4px">
                        <span class="lv-dot" style="background:var(--lv-{b.tone})"></span>
                        <span>{b.title}</span>
                      </b>
                      <div class="lv-muted" style="font-size:12px;margin-top:2px">{b.subtitle}</div>
                    </div>
                    <span class="lv-chip sm num" class:lv-chip--red={b.tone === "red" && b.items.length > 0} class:lv-chip--amb={b.tone === "amber" && b.items.length > 0}>{b.items.length}</span>
                  </div>
                  <button class="lv-btn sm lv-btn--primary" style="width:100%;margin-top:2px" disabled={!b.items.length} onclick={() => onstartCustomDrill?.(b.items.map((it) => it.item.qid))}>
                    <Icon name="play" size={12} /> {t("wrongbook.ebbinghaus.bucketDrill")} ({b.items.length})
                  </button>
                  {#if b.items.length > 0}
                    <button class="lv-btn sm" style="width:100%;font-size:12px;border-color:var(--lv-red);color:var(--lv-red)" onclick={() => onstartBlindFlashDrill ? onstartBlindFlashDrill(b.items.map((it) => it.item.qid)) : onstartCustomDrill?.(b.items.map((it) => it.item.qid))} title="全键盘极速翻面消错：空格翻看答案，1消灭/2重试">
                      {t("wrongbook.ebbinghaus.blindDrill")} ({b.items.length})
                    </button>
                  {/if}
                  <div style="max-height:360px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin-top:4px">
                    {#each b.items as sched (sched.item.qid)}
                      {@const it = sched.item}
                      {@const q = qOf(it.qid)}
                      <div class="lv-card" style="padding:8px 10px;background:var(--lv-surface);border:1px solid var(--lv-border-subtle);border-radius:var(--lv-r-1, 6px);font-size:12px">
                        <div style="font-weight:600;line-height:1.4" title={q?.stem ?? it.qid}>{q?.stem.slice(0, 50) ?? it.qid}</div>
                        <div class="lv-row" style="justify-content:space-between;align-items:center;margin:6px 0 0">
                          <span class="lv-muted" style="font-size:12px">
                            {it.wrongCount}{t("wrongbook.wrongCountUnit")} · {t("wrongbook.streakLabel")} {it.streakCorrect}/{effectiveEliminateStreak} · {sched.isDue ? (sched.overdueDays > 0 ? t("wrongbook.sched.overdueDays").replace("{d}", String(sched.overdueDays)) : t("wrongbook.sched.dueToday")) : t("wrongbook.sched.daysUntilDue").replace("{d}", String(sched.daysUntilDue))}
                          </span>
                          <button class="lv-btn sm" style="padding:1px 6px;font-size:12px" onclick={() => onstartWrongFor(it.qid)} title="重练本题"><Icon name="play" size={10} /></button>
                        </div>
                      </div>
                    {:else}
                      <div class="lv-empty" style="padding:24px 0;font-size:12px">{t("wrongbook.ebbinghaus.empty")}</div>
                    {/each}
                  </div>
                </div>
              {/each}
            </div>
          {:else if wbTab === "archived"}
            <div class="stack-sm" style="margin-top:8px">
              {#each archivedWrongList as w, wi (w.qid)}
                {@const q = qOf(w.qid)}
                <div class="lv-wrong-row" style="opacity:0.85">
                  <div class="lv-wrong-header">
                    <span class="task-number num">{wi + 1}</span>
                    <div class="lv-wrong-main">
                      <div class="lv-wrong-stem" title={q?.stem ?? w.qid}>{q?.stem.slice(0, 80) ?? w.qid}</div>
                      <div class="lv-wrong-meta">
                        <span class="lv-chip sm">{t("wrongbook.tabArchived")}</span>
                        <span>{t("wrongbook.wrongN").replace("{n}", String(w.wrongCount))}</span>
                        {#if q?.kp}<span class="lv-chip num">{q.kp}</span>{/if}
                        {#if q?.blockId}
                          <button
                            type="button"
                            class="lv-chip lv-traceback-btn"
                            style="cursor:pointer;color:var(--lv-accent);font-weight:600"
                            title="一键定位并穿透跳转至该题摘录的思源笔记原块上下文"
                            onclick={() => ontracebackBlock?.(q.blockId, q.rootId)}
                          >
                            {t("wrongbook.tracebackBlock")}
                          </button>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <div class="lv-wrong-toolbar">
                    <div class="lv-row" style="margin:0;gap:6px;align-items:center;flex-wrap:wrap">
                      {#if q?.blockId && onopenInSiYuan}
                        <button type="button" class="lv-btn sm lv-btn--ghost" title="在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开）" onclick={(e) => onopenInSiYuan(q.rootId || "", q.blockId, { event: e })}><Icon name="pin" size={12} /> {t("wrongbook.openOrigin")}</button>
                      {/if}
                      <button class="lv-btn sm lv-btn--primary" onclick={() => onunarchiveWrong(w.qid)}>
                        <Icon name="rotate" size={12} /> {t("wrongbook.unarchive")}
                      </button>
                    </div>
                  </div>
                </div>
              {:else}
                <div class="lv-muted" style="padding:16px 0;text-align:center">{t("browse.empty")}</div>
              {/each}
            </div>
          {:else if wbTab === "ladder"}
            <!-- E-06 跨日阶梯门禁状态：今日可晋级 / 须明日跨日复测 / 顽固题托管 -->
            <div class="lv-row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:10px 0 2px">
              <div class="lv-row" style="margin:0;gap:6px;flex-wrap:wrap;align-items:center">
                <span class="lv-chip sm num" class:lv-chip--grn={ladderSummary.dueTodayCount > 0} title={t("wrongbook.crossDayDueTip")}>
                  ✨ {t("wrongbook.ladderDueToday")} {ladderSummary.dueTodayCount}
                </span>
                <span class="lv-chip sm num" class:lv-chip--amb={ladderSummary.waitingTomorrowCount > 0} title={t("wrongbook.crossDayWaitingTip")}>
                  ⏳ {t("wrongbook.ladderWaitingTomorrow")} {ladderSummary.waitingTomorrowCount}
                </span>
                <span class="lv-chip sm num" title={t("wrongbook.ladderGateNoteTip")}>
                  🚪 {t("wrongbook.ladderGate")}
                </span>
              </div>
              {#if onmanageStubbornToCards}
                <button type="button" class="lv-btn sm lv-btn--ghost" onclick={onmanageStubbornToCards} disabled={!wrongList.length} title={t("wrongbook.manageStubbornTip")}>
                  <Icon name="layers" size={12} /> {t("wrongbook.manageStubborn")}
                </button>
              {/if}
            </div>
            <!-- 错题消除阶梯三栏弹性看板（Level 1 待攻克 -> Level 2 强化中 -> Level 3 已掌握） -->
            <div class="lv-ladder-kanban" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(260px, 1fr));gap:12px;margin-top:12px">
              <!-- 第一阶：待攻克 -->
              <div class="lv-card" style="padding:12px;background:var(--lv-surface-2);border-radius:var(--lv-r-2, 10px);border:1px solid var(--lv-border-subtle);display:flex;flex-direction:column;gap:8px">
                <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0">
                  <div>
                    <b style="font-size:13px;display:flex;align-items:center;gap:6px">
                      <span class="lv-dot" style="background:var(--lv-red)"></span>
                      <span>{t("wrongbook.ladder.stage1Title")}</span>
                    </b>
                    <div class="lv-muted" style="font-size:12px;margin-top:2px">{t("wrongbook.ladder.stage1Desc")}</div>
                  </div>
                  <span class="lv-chip sm num lv-chip--red">{ladderSummary.toConquerCount}</span>
                </div>
                {#if ladderSummary.toConquerCount > 0}
                  <button class="lv-btn sm lv-btn--primary" style="width:100%;margin-top:2px" onclick={() => onstartCustomDrill?.(ladderSummary.byStage.to_conquer.map(it => it.qid))}>
                    <Icon name="play" size={12} /> {t("wrongbook.ladder.drillStage1")} ({ladderSummary.toConquerCount})
                  </button>
                {/if}
                <div style="max-height:480px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-top:4px">
                  {#each ladderSummary.byStage.to_conquer as w (w.qid)}
                    {@const q = qOf(w.qid)}
                    <div class="lv-card" style="padding:10px 12px;background:var(--lv-surface);border:1px solid var(--lv-border-subtle);border-radius:var(--lv-r-1, 8px);font-size:12px">
                      <div style="font-weight:600;line-height:1.45" title={q?.stem ?? w.qid}>{q?.stem.slice(0, 65) ?? w.qid}</div>
                      <div class="lv-row" style="justify-content:space-between;align-items:center;margin:6px 0">
                        <span class="lv-muted" style="font-size:12px">{w.wrongCount} {t("wrongbook.wrongCountUnit")} · {q?.kp || t("wrongbook.coreKp")}</span>
                      </div>
                      <div class="lv-row" style="justify-content:flex-end;gap:6px;margin:0">
                        <button class="lv-btn sm lv-btn--ghost" style="color:var(--lv-brand-deep);font-weight:600;font-size:12px;padding:2px 8px" onclick={() => { if (q) openVariantModal(q, w); }}>
                          <Icon name="zap" size={11} /> {t("wrongbook.ladder.variantAttack")}
                        </button>
                        <button class="lv-btn sm lv-btn--ghost" style="font-size:12px;padding:2px 8px" onclick={() => onstartWrongFor(w.qid)}>
                          <Icon name="play" size={11} /> {t("wrongbook.ladder.originRetry")}
                        </button>
                      </div>
                    </div>
                  {:else}
                    <div class="lv-empty" style="padding:32px 0;font-size:12px">{t("wrongbook.ladder.stage1Empty")}</div>
                  {/each}
                </div>
              </div>

              <!-- 第二阶：强化中 -->
              <div class="lv-card" style="padding:12px;background:var(--lv-surface-2);border-radius:var(--lv-r-2, 10px);border:1px solid var(--lv-border-subtle);display:flex;flex-direction:column;gap:8px">
                <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0">
                  <div>
                    <b style="font-size:13px;display:flex;align-items:center;gap:6px">
                      <span class="lv-dot" style="background:var(--lv-amber)"></span>
                      <span>{t("wrongbook.ladder.stage2Title")}</span>
                    </b>
                    <div class="lv-muted" style="font-size:12px;margin-top:2px">{t("wrongbook.ladder.stage2Desc")}</div>
                  </div>
                  <span class="lv-chip sm num lv-chip--amb">{ladderSummary.strengtheningCount}</span>
                </div>
                {#if ladderSummary.strengtheningCount > 0}
                  <button class="lv-btn sm lv-btn--primary" style="width:100%;margin-top:2px" onclick={() => onstartCustomDrill?.(ladderSummary.byStage.strengthening.map(it => it.qid))}>
                    <Icon name="play" size={12} /> {t("wrongbook.ladder.drillStage2")} ({ladderSummary.strengtheningCount})
                  </button>
                {/if}
                <div style="max-height:480px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-top:4px">
                  {#each ladderSummary.byStage.strengthening as w (w.qid)}
                    {@const q = qOf(w.qid)}
                    <div class="lv-card" style="padding:10px 12px;background:var(--lv-surface);border:1px solid var(--lv-border-subtle);border-radius:var(--lv-r-1, 8px);font-size:12px">
                      <div style="font-weight:600;line-height:1.45" title={q?.stem ?? w.qid}>{q?.stem.slice(0, 65) ?? w.qid}</div>
                      <div class="lv-row" style="justify-content:space-between;align-items:center;margin:6px 0">
                        <span class="lv-muted" style="font-size:12px">{t("wrongbook.ladder.streakProgress")} {w.streakCorrect}/{effectiveEliminateStreak} · {q?.kp || t("wrongbook.coreKp")}</span>
                      </div>
                      <div class="lv-row" style="justify-content:flex-end;gap:6px;margin:0">
                        <button class="lv-btn sm lv-btn--ghost" style="color:var(--lv-data-accent);font-weight:600;font-size:12px;padding:2px 8px" onclick={() => { if (q) openVariantModal(q, w); }}>
                          <Icon name="zap" size={11} /> {t("wrongbook.ladder.variantSprint")}
                        </button>
                        <button class="lv-btn sm lv-btn--ghost" style="font-size:12px;padding:2px 8px" onclick={() => onstartWrongFor(w.qid)}>
                          <Icon name="play" size={11} /> {t("wrongbook.ladder.consolidate")}
                        </button>
                      </div>
                    </div>
                  {:else}
                    <div class="lv-empty" style="padding:32px 0;font-size:12px">{t("wrongbook.ladder.stage2Empty")}</div>
                  {/each}
                </div>
              </div>

              <!-- 第三阶：已掌握 -->
              <div class="lv-card" style="padding:12px;background:var(--lv-surface-2);border-radius:var(--lv-r-2, 10px);border:1px solid var(--lv-border-subtle);display:flex;flex-direction:column;gap:8px">
                <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0">
                  <div>
                    <b style="font-size:13px;display:flex;align-items:center;gap:6px">
                      <span class="lv-dot" style="background:var(--lv-green)"></span>
                      <span>{t("wrongbook.ladder.stage3Title")}</span>
                    </b>
                    <div class="lv-muted" style="font-size:12px;margin-top:2px">{t("wrongbook.ladder.stage3Desc")}</div>
                  </div>
                  <span class="lv-chip sm num" style="background:color-mix(in srgb, var(--lv-green) 12%, transparent);color:var(--lv-green)">{eliminatedCount}</span>
                </div>
                <div style="max-height:516px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-top:4px">
                  {#each eliminatedWrongList as w (w.qid)}
                    {@const q = qOf(w.qid)}
                    <div class="lv-card" style="padding:10px 12px;background:var(--lv-surface);border:1px solid var(--lv-border-subtle);border-radius:var(--lv-r-1, 8px);font-size:12px;opacity:0.9">
                      <div style="font-weight:600;line-height:1.45" title={q?.stem ?? w.qid}>{q?.stem.slice(0, 65) ?? w.qid}</div>
                      <div class="lv-row" style="justify-content:space-between;align-items:center;margin:6px 0">
                        <span class="lv-muted" style="font-size:12px">{t("wrongbook.ladder.masteredLine").replace("{n}", String(w.wrongCount))} · {q?.kp || t("wrongbook.coreKp")}</span>
                      </div>
                      <div class="lv-row" style="justify-content:flex-end;gap:6px;margin:0">
                        <button class="lv-btn sm lv-btn--ghost" style="font-size:12px;padding:2px 8px" onclick={() => { if (q) openVariantModal(q, w); }}>
                          <Icon name="zap" size={11} /> {t("wrongbook.ladder.variantRetest")}
                        </button>
                        <button class="lv-btn sm lv-btn--ghost" style="font-size:12px;padding:2px 8px" onclick={() => onrestoreWrongToActive(w.qid)}>
                          <Icon name="rotate" size={11} /> {t("wrongbook.ladder.restoreActive")}
                        </button>
                      </div>
                    </div>
                  {:else}
                    <div class="lv-empty" style="padding:32px 0;font-size:12px">{t("wrongbook.ladder.stage3Empty")}</div>
                  {/each}
                </div>
              </div>
            </div>
          {/if}
        </div>
      </div>
      <div class="stack lv-wb-side">
        <div class="lv-card">
          <b class="lv-block-title">{t("wrongbook.strategy")}</b>
          <div class="stack-sm" style="margin-top:10px">
            <button class="lv-btn lv-btn--primary" style="width:100%" onclick={() => void onstartDrill("wrong")}><Icon name="rotate" size={15} /> {t("wrongbook.strategy.weighted")}</button>
            <button class="lv-btn" style="width:100%" onclick={onbrowseWrongFilter}><Icon name="table" size={15} /> {t("wrongbook.strategy.browse")}</button>
            <button class="lv-btn lv-touch-minh-36" style="width:100%;white-space:normal;height:auto;line-height:1.35;text-align:center" disabled={!cramCount} title={!cramCount ? t("state.noCram") : ""} onclick={() => void onstartDrill("cram")}><Icon name="flame" size={15} /> {t("mode.cram")}{!cramCount ? `（暂无 ≥2 次错题）` : ""}</button>
          </div>
          <div class="divider" style="margin:12px 0 10px"></div>
          <button class="lv-btn lv-btn--ghost" style="width:100%;color:var(--lv-text-3)" disabled={!wrongList.length || bulkMasterBusy} onclick={onmasterAllWrong}>
            <Icon name="check" size={14} /> {bulkMasterBusy ? "…" : t("wrongbook.masterAll")}
          </button>
          <p class="lv-muted" style="font-size:var(--lv-font-size-caption);margin:10px 0 0">{t("wrongbook.strategy.note")}</p>
        </div>
        <div class="lv-card">
          <b class="lv-block-title">{t("wrongbook.rules")}</b>
          <div class="stack-sm" style="margin-top:10px;font-size:var(--lv-font-size-meta);color:var(--lv-text-3)">
            <span>{t("wrongbook.rule.eliminate")}</span>
            <span>{t("wrongbook.rule.reason")}</span>
            <span>{t("wrongbook.rule.dedup")}</span>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <PaperPresentationModal
    open={presentationOpen}
    title="错题攻坚大屏放映"
    questions={filteredWrongQueue.map((w) => questionMap.get(w.qid)).filter((q): q is Question => Boolean(q))}
    {t}
    onclose={() => (presentationOpen = false)}
  />

  {#if wbAssembleOpen}
    <ChunkHostMount
      chunkName="paper-assemble"
      title="专业组卷排版工坊"
      loadingText="正在按需加载 A4 组卷排版与打印工坊…"
      modalOverlay={true}
      onback={() => (wbAssembleOpen = false)}
      chunkProps={{
        open: wbAssembleOpen,
        bankName: "错题攻坚清零重测卷",
        questions: wbAssembleQuestions,
        onclose: () => (wbAssembleOpen = false),
        showMessage: (msg: string, timeout?: number, type?: "info" | "error") => showExamNotice(msg, timeout, type),
        t,
      }}
    />
  {/if}

  <VariantDrillModal
    bind:open={variantModalOpen}
    seed={variantModalSeed}
    wrongItem={variantModalWrongItem}
    eliminateThreshold={effectiveEliminateStreak}
    {app}
    {t}
    onclose={() => (variantModalOpen = false)}
    onpromoted={(res) => {
      onvariantPromoted?.(res);
      showExamNotice(
        res.crossDayGated
          ? t("wrongbook.crossDayGatedNotice")
          : res.isMastered
            ? t("wrongbook.variantMasteredNotice")
            : res.streak > 0
              ? t("wrongbook.variantStrengthenedNotice")
                  .replace("{streak}", String(res.streak))
                  .replace("{threshold}", String(effectiveEliminateStreak))
              : t("wrongbook.variantResetNotice"),
        3000,
        res.crossDayGated ? "warn" : res.isMastered ? "info" : "warn"
      );
    }}
    onsaveVariantToBank={handleSaveVariantToBank}
  />
</div>

<style>
  /* 错题本两栏重排（已报 UI 修复）：首行「进度卡 + 重练策略/规则」并排，长错题列表整行拉伸占满两列，
     右侧不再在两张短卡结束后留下大片空白（批注「此处可以拉伸过来」）。 */
  .lv-wb-progress { grid-column: 1; grid-row: 1; }
  .lv-wb-side { grid-column: 2; grid-row: 1; }
  .lv-wb-queue { grid-column: 1 / -1; grid-row: 2; }
  @container lv-exam (max-width: 960px) {
    .lv-wb-progress,
    .lv-wb-queue,
    .lv-wb-side { grid-column: 1; grid-row: auto; }
    .lv-wb-progress { order: 1; }
    .lv-wb-queue { order: 2; }
    .lv-wb-side { order: 3; }
  }
  /* M-Exam：窄屏下方看板首行已展示「消灭进度 %」，进度卡内不再重复标题与大号百分比，仅保留进度条/阶梯/错因 */
  @container lv-exam (max-width: 680px) {
    .lv-wb-progress-card > .lv-wb-progress-title,
    .lv-wb-progress-card > .lv-wb-progress-head .lv-wb-progress-pct {
      display: none;
    }
    .lv-wb-progress-card > .lv-wb-progress-head {
      justify-content: flex-end !important;
      margin: 0 0 8px !important;
    }
  }
</style>
