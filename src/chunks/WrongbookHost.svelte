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

  const BOUND_SYNC: Array<[keyof WrongbookHostProps, keyof WrongbookHostProps]> = [
    ["wbTab", "onwbTabChange"],
    ["wbReasonFilter", "onwbReasonFilterChange"],
    ["wbFilterStubborn", "onwbFilterStubbornChange"],
    ["wbLadderFilter", "onwbLadderFilterChange"],
    ["wbKpFilter", "onwbKpFilterChange"],
    ["wbTagFilter", "onwbTagFilterChange"],
    ["wbDocFilter", "onwbDocFilterChange"],
    ["wbSortMode", "onwbSortModeChange"],
  ];
  const lastBound: Record<string, unknown> = {};

  $effect(() => {
    for (const [key, cbKey] of BOUND_SYNC) {
      const value = currentProps[key];
      if (!(key in lastBound)) {
        lastBound[key] = value;
        continue;
      }
      if (lastBound[key] !== value) {
        lastBound[key] = value;
        const cb = currentProps[cbKey] as ((v: unknown) => void) | undefined;
        cb?.(value);
      }
    }
  });
</script>

<WrongbookStudioView
  {...currentProps}
  bind:wbTab={currentProps.wbTab}
  bind:wbReasonFilter={currentProps.wbReasonFilter}
  bind:wbFilterStubborn={currentProps.wbFilterStubborn}
  bind:wbLadderFilter={currentProps.wbLadderFilter}
  bind:wbKpFilter={currentProps.wbKpFilter}
  bind:wbTagFilter={currentProps.wbTagFilter}
  bind:wbDocFilter={currentProps.wbDocFilter}
  bind:wbSortMode={currentProps.wbSortMode}
/>
