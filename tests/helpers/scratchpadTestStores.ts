import { writable } from "svelte/store";

// Test-only reactive stores for ScratchpadDrawer regression tests (切题/切模式/同题撤销).
export const scratchpadTestStores = {
  qid: writable("q1"),
  text: writable(""),
  mode: writable<"per_question" | "shared">("per_question"),
};
