<script lang="ts">
  import WrongbookStudioView from "@/ui/practice/WrongbookStudioView.svelte";
  import type { Question } from "@/core/types";
  import type { CbmSignal } from "@/core/cbm";

  type WbTab = "active" | "archived" | "eliminated" | "highrisk" | "fragile" | "ebbinghaus" | "ladder";
  type WbReasonFilter = "all" | "careless" | "unknown" | "trap";
  type WbSortMode = "default" | "wrongCount" | "kp";

  export interface WrongbookHostProps {
    wrongList: any[];
    eliminatedCount: number;
    clearPct: number;
    streakDays: number;
    reasonCounts: { unknown: number; careless: number; trap: number; unmarked: number };
    wbTab: WbTab;
    activeBankId?: string;
    app?: any;
    wbReasonFilter: WbReasonFilter;
    wbFilterStubborn: boolean;
    wbLadderFilter?: string;
    wbKpOptions: string[];
    wbKpFilter: string;
    wbTagOptions?: string[];
    wbTagFilter?: string;
    wbDocOptions?: Array<{ docId: string; label: string; count: number }>;
    wbDocFilter?: string;
    wbSortMode: WbSortMode;
    filteredWrongQueue: any[];
    shownWrongQueue: any[];
    wbQueueHasMore: boolean;
    onloadMoreWbQueue: () => void;
    archivedWrongList: any[];
    eliminatedWrongList: any[];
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
    onwbTabChange?: (v: WbTab) => void;
    onwbReasonFilterChange?: (v: WbReasonFilter) => void;
    onwbFilterStubbornChange?: (v: boolean) => void;
    onwbLadderFilterChange?: (v: string) => void;
    onwbKpFilterChange?: (v: string) => void;
    onwbTagFilterChange?: (v: string) => void;
    onwbDocFilterChange?: (v: string) => void;
    onwbSortModeChange?: (v: WbSortMode) => void;
  }

  let { initialProps }: { initialProps: WrongbookHostProps } = $props();
  // svelte-ignore state_referenced_locally
  let currentProps = $state<WrongbookHostProps>({ ...initialProps });

  export function updateProps(nextProps: WrongbookHostProps): void {
    currentProps = { ...nextProps };
  }

  // 传给视图前剥离宿主专用的 8 个变更回调，避免 spread 进子组件
  const viewProps = $derived.by(() => {
    const {
      onwbTabChange: _onwbTabChange,
      onwbReasonFilterChange: _onwbReasonFilterChange,
      onwbFilterStubbornChange: _onwbFilterStubbornChange,
      onwbLadderFilterChange: _onwbLadderFilterChange,
      onwbKpFilterChange: _onwbKpFilterChange,
      onwbTagFilterChange: _onwbTagFilterChange,
      onwbDocFilterChange: _onwbDocFilterChange,
      onwbSortModeChange: _onwbSortModeChange,
      ...rest
    } = currentProps;
    return rest;
  });
</script>

<WrongbookStudioView
  {...viewProps}
  bind:wbTab={() => currentProps.wbTab, (v: WbTab) => { currentProps.wbTab = v; currentProps.onwbTabChange?.(v); }}
  bind:wbReasonFilter={() => currentProps.wbReasonFilter, (v: WbReasonFilter) => { currentProps.wbReasonFilter = v; currentProps.onwbReasonFilterChange?.(v); }}
  bind:wbFilterStubborn={() => currentProps.wbFilterStubborn, (v: boolean) => { currentProps.wbFilterStubborn = v; currentProps.onwbFilterStubbornChange?.(v); }}
  bind:wbLadderFilter={() => currentProps.wbLadderFilter, (v: string) => { currentProps.wbLadderFilter = v; currentProps.onwbLadderFilterChange?.(v); }}
  bind:wbKpFilter={() => currentProps.wbKpFilter, (v: string) => { currentProps.wbKpFilter = v; currentProps.onwbKpFilterChange?.(v); }}
  bind:wbTagFilter={() => currentProps.wbTagFilter, (v: string) => { currentProps.wbTagFilter = v; currentProps.onwbTagFilterChange?.(v); }}
  bind:wbDocFilter={() => currentProps.wbDocFilter, (v: string) => { currentProps.wbDocFilter = v; currentProps.onwbDocFilterChange?.(v); }}
  bind:wbSortMode={() => currentProps.wbSortMode, (v: WbSortMode) => { currentProps.wbSortMode = v; currentProps.onwbSortModeChange?.(v); }}
/>
