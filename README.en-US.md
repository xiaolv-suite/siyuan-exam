<div align="center">

<img src="icon.png" width="88" alt="Lv Exam Logo" />

# 🐴 Lv Exam · 小驴考试

**Local-First Question Bank & Exam Prep Workspace for SiYuan Note**

Personal Notes → Independent Active Recall → Honest Evidence → Wrongbook Remediation → Timed Mock Exams & A4 Double-Column Printing · FSRS Flashcard Sync

**Current Version: v2026.12.35** ｜ [📖 Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) ｜ [中文说明](README.md) ｜ [Changelog](CHANGELOG.md)

[![Release](https://img.shields.io/badge/release-v2026.12.35-blue.svg)](https://github.com/xiaolv-suite/siyuan-exam/releases)
[![CI](https://github.com/xiaolv-suite/siyuan-exam/actions/workflows/check.yml/badge.svg)](https://github.com/xiaolv-suite/siyuan-exam/actions/workflows/check.yml)
[![SiYuan](https://img.shields.io/badge/SiYuan-%3E%3D%203.8.4-brightgreen.svg)](https://b3log.org/siyuan)
[![Docs](https://img.shields.io/badge/Docs-docs.68298100.xyz-5e59cb)](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇)
[![License](https://img.shields.io/badge/license-MIT-green)](#-license)

[📖 Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) · [⬇️ Install](#-installation) · [🚀 Quick Start](#-3-step-quick-start) · [🖥️ Panels](#-workspace-panels--views) · [⚙️ Settings](#-settings-reference-22-parameters) · [⌨️ Shortcuts](#-keyboard-shortcuts-cheat-sheet) · [🔒 Privacy](#-privacy-ai-gate--cross-device-snapshot-vault)

<br/>

<img src="preview.png" alt="Lv Exam Preview" width="880" />

</div>

---

## 🚀 What's New in v2026.12.35 (Bazaar SemVer Fix & Release Compatibility Fix)

> Single-repo replacement release for Lv Exam following `v2026.12.34`. This release switches to the Bazaar-accepted three-segment semantic version `2026.12.35` and includes the release CI lint/test compatibility fixes; it does not change product behavior or user Markdown.

- **Version fix**: unify the release version to `2026.12.35`, meeting SiYuan community bazaar's three-segment SemVer requirement.
- **CI lint fixes**: remove an unused initial assignment in `src/kernel/client.ts` and fix two ESLint findings in test files (regex spacing and an unused variable), with no runtime behavior change.
- **Test stability**: the confirm-dialog focus-restore test now polls for the same target (≤500ms) while still hard-asserting focus returns, avoiding timing flake under load.
- **Verification**: version unified to `2026.12.35`; `pnpm run lint`, `pnpm run guard`, `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle` and `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.34 · Wrap-up: Discard Confirm, Touch/Focus & Contrast Hardening)

> Follows `v2026.12.33`. This is the 12.34 wrap-up release (Exam): discarding a practice session or a recite run now requires a second confirmation; confirmation dialogs and touch targets reach 44×44 with Esc focus restored; light-theme blue/amber text and bank profile text meet contrast targets; coarse-pointer 44px hit areas apply only to real interactive controls; reduced-motion covers the trace overlay; timeout race and bad-block isolation are hardened. User Markdown is untouched.

- **Discard confirmation**: discarding a practice session or recite run opens a second confirmation dialog (cancel keeps progress, confirm clears it); recite discard failures are no longer silent, and recite/continue/discard buttons get busy guards against double clicks.
- **Touch & focus**: dialog action buttons are ≥44×44 on narrow/coarse pointers; named touch utility classes and coarse-pointer 44px rules now hit only real interactive chips (not static labels); closing a confirmation dialog with Esc restores focus to the trigger while preserving progress.
- **Contrast & motion**: light-theme blue/amber text and bank profile text colors meet contrast targets; `prefers-reduced-motion` now covers the trace overlay while keeping opacity fade-ins.
- **Timeout & stability**: losing timeout rejections are silenced and a single bad block is isolated so other questions and flows are not blocked; version unified to `2026.12.34`; `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results are recorded in the release notes.

## 🚀 Previous Release (v2026.12.33 · Mobile Density Spec v1 Batch 2 · Bank Manager)

> Follows `v2026.12.32`. This release completes the second batch of the mobile spacing & density v1 spec (Exam · Bank Manager): under `@media (max-width:640px)` the header, toolbar and bank cards are compacted, category pills become a single-row horizontal scroller with a right-edge fade, sort and view switching share one row with 44px hit targets, and every clickable control keeps a ≥44×44 hit area with ≥12px text while desktop 1440×900 stays pixel-identical. User Markdown is unchanged.

- **Header**: tighter kicker/title/summary and single-line ellipsis subtitle; equal 3-column CTA plus a 44×44 refresh button on one row (header 149→110px).
- **Toolbar**: 44px search, single-row horizontally scrolling category pills (34px visual / 44px hit, gap 10, right fade), 44px sort select, 30px visual + 44px hit grid/list switch on the same row (toolbar 175→148px).
- **Bank cards**: padding 8/10, gap 6; 44px three-metric strip; 36px footer with 34px visual + 44px hit enter/more buttons, 28×28 pin with 44×44 pseudo-element, and a 44px sample summary (first card 211→154px; 1→2 fully visible cards at 390).
- **Verification**: 390×844 hit matrix 25/25 pass (9 probes/control); 1440×900 Before/After screenshots are SHA-256 identical; dark, 320×568 and 130% font have `overflowX=0`; version unified to `2026.12.33`; `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.32 · KIT P1 Shared Base Wrap-up: Lifecycle, AI Gate & Unified Safety/UX)

> Follows `v2026.12.31`. This release completes the shared-layer KIT P1 and supplement batch (KIT-01/06/13/07-08 stage 1/09/10/11/04/05): top-bar convergence and restore, AI router refusal without interruption and source-aware configuration, bridge loop/reentry guards and lazy caller-proof, a single secret-host write entry with default-deny gate, explicit streaming-reader release, explicit owner lifecycles for router/gate/ui-prefs/notice with cross-bundle restore, post-receipt snackbar hiding, and default-closed external dialogs with compression blocks that hide without clicking through. This repo moves KIT-10/11 wiring into bootstrap to keep the `index.ts` 400-line facade budget. User Markdown is unchanged.

- **KIT-01 top bar**: exact 8-plugin whitelist and close/last-owner restore; rework adds faithful restore, external baseline refresh and unclaimed protection.
- **KIT-06 / KIT-13**: AI router refusal without interruption and source-aware isConfigured; bridge loop/reentry guards, structured check-in outcomes, lazy caller-proof, hop/cycle handling for cross-package activity chains and explicit `allowConcurrent` for the guardian contact picker.
- **KIT-07/08 stage 1**: unified secret-host single write entry with default-deny gate; router/notice wired, AI destination precheck sourcing, notice shell default-deny, Web Locks timeout limited to lock acquisition and migration-failure notices, ai-hub 12px alignment.
- **KIT-09 / KIT-10 / KIT-11**: streaming reader try/finally release, fallback only on 404/405, dead User-Agent removed; explicit install lifecycles and restorable global aliases for router/gate/ui-prefs, notice listeners and import-time side effects tied to owner lifecycle with reload support; repo wiring moved into `bootstrap/ecosystemBridge.ts` (`installSharedKitRuntimes`).
- **KIT-04 / KIT-05**: native snackbar posts receipt before hiding with narrowed upgrade copy; external dialogs close by default, compression blocks hide without clicking through and can be restored.
- **Gate/size**: approved KIT P1 and rework bundle baselines recorded (`bundle-budget.json`: `ratchetBaselineBytes=329392`, `hardMaxBytes=336000`).
- **Checks**: version unified to `2026.12.32`; `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.31 · P1 Fixes: Lossless KIT-02 Sanitization, Batch Import Optimization & EX-01/03)

> Follows `v2026.12.30`. This release ships the code-review P1 fix batch: shared KIT-02 lossless sanitization, atomic batch-insert rollback (EX-01), readable non-JSON OpenAI responses (EX-03), and import-commit pruning of the N+1 `setExamAttrs` calls and `pending` O(n²) lookup (EX-02). User Markdown is unchanged.

- **KIT-02 lossless sanitization**: snapshot/DR sanitization no longer strips ordinary text or field names while preserving the lossless semantics (shared kit identical across 8 repos).
- **EX-01 atomic rollback**: `appendQuestions` removes abnormal blocks before fallback; a failed delete aborts the per-question re-insert and throws `AppendQuestionsError` (with partial state); mid-fallback failure preserves confirmed `(qid, blockId)` mappings via `onWritten` + `partial.written`; `removeBlock` throws on non-zero code.
- **EX-03 non-JSON response**: an OpenAI 200 response carrying HTML/proxy error pages now raises a readable summary (status + ≤200-char excerpt) instead of a bare `SyntaxError`.
- **EX-02 batch import optimization**: `pending` uses a Map (O(n²) gone); `ialOf` carries `exam-source-id`, metadata is written once with the question block IAL, and the per-question `setExamAttrs` N+1 drops to zero with equivalent mapping/attrs/readback/idempotency.
- **Checks**: version unified to `2026.12.31`; `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.30 · Second-Round UI Walkthrough Fixes & Shared lv-kit B Modern Cards / 44px Touch)

> Follows `v2026.12.29`. This release completes the second-round skill UI walkthrough fixes: the three reported exam issues (compact nav clipping, quick-practice card alignment, wrongbook right-side dead space), Exam-24/25 plus Exam-4 scroll safety, and the shared lv-kit B modern-card rework with 44px mobile/coarse-pointer targets; light brand text contrast is raised to 5.93:1, and the wrongbook empty-state return copy and heading focus ring are tightened. User Markdown is unchanged.

- **Three reported UI issues**: compact nav hides the project card, quick action is a 44×44 circle, and buttons no longer clip; quick-practice cards are equal-height and aligned; the wrongbook queue spans the full row with correct single-column order on narrow screens.
- **Exam-24 / Exam-25 / Exam-4**: mobile resume strips are compact single-line with duplicate continue entries removed and a 44px discard icon; report toolbar selects show full text (single row at 1440, two rows at 390); duplicate zoom readout removed; main scroll area gets a 56px safety offset and view switches reset to top.
- **Shared lv-kit B modern cards**: overlay buttons and controls reworked, with mobile/coarse-pointer attachments and document picker, 44px sheet history/recent chips and display names for muted notice categories.
- **Contrast / copy / focus**: light brand text uses the deep token (5.93:1) while fills keep the original brand; the wrongbook empty-state return button reads "Back to Practice"; heading route focus no longer paints a full-width box, while the 3px focus ring is preserved under high contrast.
- **Checks**: version unified to `2026.12.30`; `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.29 · Q-Wave UX Fixes: Stage 1 E-Series, Layer Tokens & AA Contrast)

> Follows `v2026.12.28`. This release focuses on Q-wave UX fixes: Stage 1 E-01/E-02/E-03 (ready replay, 12px font floor, PDF keyboard reachability and offline marketplace stub), Q-01 modal/menu/confirm layers converging on lv-z tokens (decorative exemptions registered), the light data accent deepened to AA (5.93:1), and a 44px coarse-pointer save-status button; user Markdown is unchanged and remaining Stage 1 items are deferred by the cut line.

- **Stage 1 E-series (E-01/E-02/E-03)**: ready replay, 12px font floor, PDF keyboard reachability, offline marketplace stub.
- **Q-01 layer tokens**: modal/menu/confirm layers converge on lv-z tokens with decorative exemptions.
- **AA contrast**: light data accent deepened to 5.93:1.
- **Touch**: save-status button gets a 44px coarse-pointer hit area.
- **Shared base**: lv-kit Wave1 K-03~K-06 sync.
- **Build/CI**: new read-only Linux zip preflight workflow.

## 🚀 Previous Release (v2026.12.28 · Shared Base K-01/K-02 Chunk Sync & Release Gate Whitelist Alignment)
> Follows `v2026.12.22`. No new features: syncs the shared lv-kit K-01 notice-kit zero-behavior slimming and the K-02 Compass `lv-kit-capture.js` lazy chunk (backup/restore moved into `lv-kit-vault.js`), and registers the new chunk in the `verify-package` release whitelist; user Markdown is unchanged and Stage 1 items are deferred by the cut line.

- **Shared base (K-01/K-02)**: zero-behavior slimming of `lv-notice-kit`; Compass splits out `lv-kit-capture.js` with backup/restore in `lv-kit-vault.js`; `publish.resources` updated.
- **Release gate**: `verify-package.mjs` whitelist adds `lv-kit-capture.js`.
- **Checks**: `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release (v2026.12.22 · Unified Flashcard Rating Path, Consistent Stats & .lvcards qid Conflict Rename)

> Follows `v2026.12.21`. This release aligns Exam and Flashcard rating/stats: when the cards bridge is present only `lv-cards:reviewed` is consumed with V2 fallback otherwise; stats construction and dedupe keys are shared; external `.lvcards` qid conflicts are renamed and recorded; report/practice/sidebar small text is raised to 12px; user Markdown is unchanged. LP5 (block-helper/low-frequency workbench split) stays blocked and is not part of this release.

### Highlights in v2026.12.22

- **A-E-01 single rating path**: with a cards bridge, `onV2RatingCompleted`/card shown yields and only `lv-cards:reviewed` is consumed; dedupe keys use stable `operationID/eventID/opId/idempotencyKey` (60s window), falling back to `qid|cardID|rating` 1.5s only without stable keys; only active wrongbook hits record/dispatch, with 120ms debounce on `dispatchPublicStats`; adds a `questionBlockMap` reverse map and 30s SQL-miss negative cache.
- **A-E-02 unified stats**: new `collectExamPublicStats` backs `getStats/statsRead`/quickActions consistently; `getOverview` adds `examDate/examTitle`.
- **A-E-03 qid conflict rename**: same-id same-content entries dedupe; same-id different-content, in-batch and cross-bank conflicts rename to `<id>-imp-<n>` keeping `sourceId`, with counts in receipts and the import review panel.
- **A-E-05 font sizes ≥12px**: practice, report, sidebar and shared small labels are raised to 12px.
- **Checks**: `pnpm check`, `pnpm test`, `pnpm build`, `pnpm check:bundle`, `pnpm release:check` results per release record.

## 🚀 Previous Release · v2026.12.21 (Shared Base Sync: Safe Confirm Keyboard, Notice/Search/Settings/Recovery/AI Honest Copy & Block Assistant Fixes)

> Follows `v2026.12.19`. This release includes the shared lv-kit base sync; it also includes Exam mobile home UI fixes (progress ring / widget title font size and contrast, collapsible retest suggestion indicator, 16px mobile bottom safe area); user Markdown is unchanged. Other per-repo business UX refinements are deferred to the next release; LP5 (block-helper/low-frequency workbench split) stays blocked and is not part of this release.

### Highlights in v2026.12.21

- **Safe confirm keyboard (P0)**: danger confirmations focus Cancel first; Enter on Cancel/Close/outside the dialog does not confirm and Esc cancels.
- **Honest "complete all today's tasks" copy/receipt**: the badge count (which may include make-up chances) is no longer presented as the number to complete; zero pending skips the continue confirmation; success offers a real "open check-in" action, failures give an error receipt and no batch undo is promised.
- **Notices/search/quick actions/settings/recovery**: dynamic notice source filters and clear-read (keeping unread), action button font/touch sizes; clickable search relay with query restore; renamed and routed quick actions keeping legacy aliases; 9 settings sections with deduped mobile entry; M-23 restore checksum fix, export failure list entry and restore result panel.
- **AI & block assistant**: honest AI copy on key storage/clear-key, public-pool masking scope and custom-channel masking limits; contacts multi-candidate/conflict status dispatch, de-gleaned read-only AI companion and Alt+B rebind yielding to native backlinks.
- **Governance gates**: release-gate truth fixes, real dist-chunk smoke in check-kit, down-only artifact baselines and artifact-meta version checks.

- **Exam mobile home UI fixes**: `Rail.svelte` mobile bottom bar uses `padding: 6px 8px max(16px, env(safe-area-inset-bottom, 0px))`, mobile dialog footer uses `padding-bottom: max(4px, calc(16px - env(safe-area-inset-bottom, 0px))) !important` (total ≥16px, no iOS double count); progress ring 10→12px, widget title 10.5→12px without letter-spacing; `EntryStudioView` hero dot uses `background: currentColor` and retest suggestion summary gains flex + `::after` ▾/▴ indicator; no `:has(` and no JS/i18n change.

## 🚀 What's New in v2026.12.19 (Mock-Exam Purge & Flashcard Bridge Fixes, Compass Sync)

> Follows `v2026.12.18`. No new features: this release fixes leftover mock-exam AttemptLog and shards when clearing data/memory (M-01), analysis leakage in wrong-question to flashcard zero-copy conversion (M-07), and `.lvcards` true/false, multi-line answer, Q&A and cloze parsing (M-08), and syncs the shared lv-kit Compass D4. LP5 (block-helper/low-frequency workbench split) stays blocked and is not part of this release.

- **Mock-exam purge and memory cleanup (M-01)**: clearing data and memory now also purges AttemptLog memory state, attempt shards, caches and backups with read-back verification; five previously missing keys are registered in the auxiliary transfer/snapshot/purge lists so old attempts no longer linger or leak into exports and snapshots.
- **No analysis leak in wrong-question to flashcard (M-07)**: when a question has analysis, `convertToCards` skips zero-copy (no `sourceBlockId`) and creates an independent atomic card; `qid`/`requestId`/`custom-exam-*` mappings and write-unknown semantics are preserved.
- **`.lvcards` bridge parsing (M-08)**: true/false detection accepts only strict tokens, so short answers like "correct steps" or `1/0` fill-ins are no longer misread; plain `**参考答案**` markers keep multi-line answers; `:::`, `::`, `Q: A:` and `问：答：` Q&A formats parse while ignoring code fences and inline code; native `==cloze==` reuses `parseSingleClozeSentence` to restore `____` stems, answers and multi-blank `answerSpec`.
- **Shared base (Compass D4)**: syncs the Compass quick-bar rename and confirm, notification count and clear confirmation, and search-scope/truncation notes.
- **Checks**: full vitest (318 files / 2,490 tests) plus ecosystem, `check`, `build`, `check:bundle` and `release:check` are green; main gzip 297,692 B against the 303,844 B ratchet.

## 🚀 What's New in v2026.12.18 (Mock Exam Flow Fixes & Ecosystem Sync)

- **KS1 score-snapshot recovery**: a submitted mock run without a saved score now writes exactly one score before clearing the snapshot; existing scores (including legacy records without `runId`) are confirmed and backfilled with `runId`; write failures keep the snapshot so a restart can finish recovery.
- **KS2 answering and timing**: delayed stale responses can no longer overwrite the last answer, resumed runs continue the `saveSeq` high-water mark, failed time extensions roll back for retry, backgrounding flushes cursor and answers immediately, and submission finalizes sequentially; failure notices show a readable reason instead of `[object Object]`.
- **KS3 paper assembly and Home study scores**: the 20-question / 100-point blueprint prints in section order with shuffled questions within each section; narrow layouts fold the toolbar into an expandable "More tools" menu; repeated Home imports of the same exam score keep one row keyed to the original `runId`.
- **KS4 print preferences and scratchpad isolation**: the paper workshop saves and restores print preferences, cancel leaves saved values untouched, and reset does not alter questions or scoring; the scratchpad is scoped by `runId + startedAt` so a delayed save from an old run cannot overwrite a new run.
- **Ecosystem base**: syncs `lv-kit` and the `lv-safe-mode` test stub, including the shared encrypted-notebook 3.8 `degraded38` notice capability and Doctor credential redaction, plus LP3 Android back, dialog and focus fixes.

## 🚀 What's New in v2026.12.17 (Ecosystem Compatibility & Stability)

- **EN-wire**: a Doctor probe on the question-bank write target and a pre-migration snapshot for legacy reflections; the cross-plugin read-only bridge stays protocol 1/1.1 compatible with no new write paths.
- **Mobile (OPT-11a)**: popovers and drawers gain `dvh` fallbacks and ≥44px primary touch targets; IME composition and local dates follow the device timezone.
- **i18n (OPT-11b)**: build aliases plus `plugin.json` language keys let SiYuan locales resolve directly, with Chinese/English keys aligned.
- **OPT-04 residue**: V2 pagination and proactive probing, IME, fetch timeouts, shortcuts, mock paper layout, contract v1.1, local dates and duplicate-write lock.
- **Gates**: build now runs before unit tests and the eslint debt is cleared; `check:bundle`, `verify:package` and `release:check` are green.

## 🚀 What's New in v2026.12.15 (Read-Only Mock-Score Bridge)

- **Read-only mock-score bridge**: `window.siyuanExam.getMockScores({ since?, limit? })` returns mock-score metadata (no stems, answers, knowledge points, or bank paths) while the protocol stays at 1; defaults to the last 365 days, limit 50, max 200.
- **Legacy record compatibility**: historical mock records without `runId` get a stable `legacy-<blueprint-id>-<started-at>` value for idempotent Home imports; invalid score records are filtered instead of failing the whole batch.
- **Capability negotiation**: `capabilities` now includes `getMockScores`; older Home versions can keep reading `statsRead`.

## 🚀 What's New in v2026.12.14 (2026-12-11 Unified Ecosystem Version)

- **3.9 V2 proactive probing**: cold-start probing detects the V2 migration state concurrently and goes straight to the native `/api/flashcard/*` once Active, instead of hitting the legacy `/api/riff/*` layer first; all V2 cards from the same source block now join the review-set membership.
- **V2 rating revision self-heal**: on a cache miss the client re-queries `stateRevisionID` by cardId and caps the cache at 2000 entries, so cold starts and long sessions no longer lose the revision.
- **AI endpoint fallback cache fix**: the legacy `/api/ai/chatGPT` cache is written only after a real successful fallback, so a transient failure no longer locks later calls onto the old endpoint.
- **Real emergency cram engine**: `mode === "cram"` now calls `emergencyCramDrill`, which ranks candidates by exam urgency, stubborn wrong answers and error causes, and computes a time budget; it falls back to the old `cramDrill` when no candidate is available.
- **Bare deep-link cleanup**: the four bare `siyuan://blocks/` jumps in the practice view and wrong-answer traceback now go through `openSiYuanTarget`, working on desktop and Docker.
- **Shared encrypted-notebook admission**: `src/core/encrypted-notebook.ts` delegates to the lv-kit implementation while keeping its old exports and messages.

### v2026.12.13 Release Content

- **Unified 2026.12.13**: all 8 plugins in the ecosystem share this version; this repository has no feature changes and fully carries over the 2026.12.12 work (3.9 Cards V2 contract, AI destination chain and encrypted-notebook admission).
- **3.9 Cards V2 contract**: package creation, card grouping, due cards and package scope all go through the 3.9 V2 API (entity changes, review-set preview, membership), with automatic fallback to the legacy path on 3.8.x hosts so both ends build the same result; cross-plugin sync export now includes V2 cards.
- **3.9 AI endpoint**: probes 3.9's `/api/ai/chat` first and only falls back to the legacy `/api/ai/chatGPT` when that endpoint is missing; business failures still fail instead of being mistaken for "another endpoint would work".
- **Encrypted-notebook admission**: creating packages, grouping cards, importing questions or writing questions into a locked notebook is skipped with a readable prompt instead of leaving half-written content.
- **The AI consent page shows the real destination chain**: first hop, subsequent fallbacks and whether data leaves the device; a changed AI config requires re-consent; with no AI available you get a labelled tier-5 offline draft, and tasks that must not accept a draft (card candidates, cause hypotheses) are refused explicitly.
- **Ecosystem base (lv-kit)**: AI routing moves to protocol v2 with one shared router instance per page; the overall wait is now a real hard budget instead of open-ended waiting; a new read-only destination preflight shows each plugin's real first hop and whether data leaves the device; tier 5 is fixed to the "offline rule draft" label; tier copy drops over-promises (tier 4 documents ~45s per call and a 100/day cap).

![Live Demo](assets/demo-siyuan-exam.webp)

> 📺 Full interactive guides & HD video walkthroughs: [Lv Exam Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) · [Exam Prep Playbook](https://docs.68298100.xyz/50-备考一套通)

<details>
<summary>View Historical Release Highlights (v2026.12.3 and earlier)</summary>

- **v2026.12.3 (2026-12-02)**: Ecosystem hotfix — cross-version `lv-kit` style isolation (`<style id="lv-chunk-style-...">`), monotonic version guard, and Compass CSS self-healing.
- **v2026.12.2 (2026-12-02)**: Wave 1B — `attempt-shards` monthly sharding, SSOT zero double-write, `doc#59` minimalist notifications, and 7 Compass fixes.
- **v2026.12.0 (2026-12-01)**: Safety hemostasis — P1 write-safety & domain hardening and `listOpenNotebooksStrict` fail-closed notebook probe.
- **v2026.11.1 (2026-11-30)**: Ecosystem v4.1 CalVer milestone — privacy gate, single-source `KNOWN_STORAGE_KEYS`, superblock safety, and wrongbook/grading precision fixes.
- **v0.15.13 (2026-11-30)**: Shared `lv-kit` disk persistence for toggles and `make-superblock-card` catalog entry.
- **v0.15.12 (2026-11-30)**: Secondary deterministic IIFE chunking (`practice.js` -588 KB), SQL payload & full-scan elimination, and slimmed `lv-kit` upgrade.
- **v0.15.11 (2026-11-30)**: SiYuan 3.9+ V2 interop, cross-plugin closure, `<=20KB` icon compliance, `lv-kit` Plan B Block Assistant, and Android/desktop-mirror fixes.
- **v0.15.10 (2026-11-29)**: Automated question quality gate, multimodal import template v2, Ebbinghaus wrongbook loop, and `lv-kit` v210 polish.
- **v0.15.9 (2026-11-28)**: Shared `lv-kit` v200 slimming, restored SiYuan `litheness` compass icon, Stage 2 authoring polish, `lvSnapshotVault`, and `lvAiGate`.
- **v0.15.8 (2026-11-27)**: Full-page bank manager, 13-to-6 navigation slimming, `390×844` mobile mock exam fix, and `lv-kit` zero-Protyle-DOM-residue alignment.
- **v0.15.7 (2026-11-26)**: Home-first landing with dual resume cards, unified `.lv-ai-thinking` AI/OCR wait UI with `AbortSignal`, shared ecosystem hubs & `#### 🐴 小驴记录` diary zone, zero `:has()` / zero heavy blur 60fps polish.

</details>

---

## 🐴 XiaoLv Plugin Ecosystem & Community

Join QQ Group **871707735** for tips, bug reports, and feature ideas:

| Plugin | Core Purpose | Repository |
| :--- | :--- | :--- |
| **Lv Check-in** | Local-first habit tracking, countdowns, and yearly heatmaps | [`siyuan-checkin`](https://github.com/xiaolv-suite/siyuan-checkin) |
| **Lv Home** | 1-to-1 `.sy` household archive, expiry alerts, and LifeLog sync | [`siyuan-home`](https://github.com/xiaolv-suite/siyuan-home) |
| **Lv Contacts** | One-person-one-doc PRM, offline China map, and pre-meeting briefs | [`siyuan-contacts`](https://github.com/xiaolv-suite/siyuan-contacts) |
| **Lv Glean** | Deep reading library, grounded library Q&A, and 4 academic citations | [`siyuan-glean`](https://github.com/xiaolv-suite/siyuan-glean) |
| **Lv Cards** | Native FSRS flashcards, SiYuan 3.9 V2 compatibility, and authoring studio | [`siyuan-lv-cards`](https://github.com/xiaolv-suite/siyuan-lv-cards) |
| **Lv Exam** | Timed mock exams, targeted wrongbook drills, and A4 dual-column printing | [`siyuan-exam`](https://github.com/xiaolv-suite/siyuan-exam) |
| **Lv Common** | Native block snippets, dynamic variable forms, and safe clipboard history | [`xiaolv-common`](https://github.com/xiaolv-suite/xiaolv-common) |
| **Lv Speed Switch** | Instant tab switcher, sequential snippet stack, snippet lab, and FAB | [`siyuan-speed-switch`](https://github.com/xiaolv-suite/siyuan-speed-switch) |

---

## 🎯 Why Lv Exam?

| Pain Point | Traditional Quiz Apps / Manual Notes | Lv Exam Solution |
| :--- | :--- | :--- |
| **Data Silos** | Questions locked in commercial apps with zero backlinks to personal notes | **Notes as Question Banks**: Every question is a native SiYuan block (`custom-exam-*`), searchable and linkable 100% locally |
| **Illusion of Competence** | Seeing choices creates false confidence before actual retrieval | **Recall-First & Fisher-Yates Shuffle**: Hide options per question on demand (off by default); deterministic option shuffling when enabled breaks position memorization (off by default) |
| **Wrongbook Backlog** | Hundreds of mistakes pile up with no structured elimination path | **Stubborn Mistakes & 3D Tagging**: Track ≥3 misses with no correct streak as stubborn (sprint mode prioritizes ≥2), assemble targeted wrongbook mock papers, trace root concepts, and push to FSRS flashcards |
| **Subjective Grading Drift** | Free-response grading lacks consistent point anchors | **Rubric Scoring & Stem Anti-Drift Fingerprint**: Point-by-point rubric grading plus stem fingerprinting against silent note edits |
| **Painful Paper Formatting** | Pasting separated stems and answers question by question | **Whole-Paper Smart Splitter & Answer Stitching**: Paste raw unformatted exam text to auto-split stems, options, and stitched explanations |

---

## 📦 Core Exam Loop & Workspace Panels

| Panel | View Key | Responsibilities & Key Capabilities |
| :--- | :--- | :--- |
| **Today** | `today` | **Practice Cockpit** (6-item primary rail): Daily study quota card, 7-day attempt trend, anti-forgetting rescue alerts, and 3-stage entry (Practice / Recite / Mock) |
| **Bank** | `bank` | **Bank Manager & Governance** (6-item primary rail): 15 combined filters, saved smart views, question peek drawer, topic synonym merge, health check, and **Marketplace** button |
| **Wrongbook** | `wrongbook` | **Remediation Center** (6-item primary rail): Filter by error reason (Careless / Unmastered / Trap), track stubborn mistakes, variant drills, FSRS card sync, and custom wrongbook mock papers |
| **Create Studio** | `create` | **Multi-Source Authoring** (6-item primary rail): Manual entry, batch import (XLSX/CSV/TSV/GIFT/Markdown/Smart Split), AI question generation with `.lv-ai-thinking` wait UX, and PDF/material annotation capture |
| **Mock** | `mock` | **Timed CBT Exam Room** (6-item primary rail): Countdown timer, CBT question navigator sheet, pre-submit unanswered confirmation, A/B shuffled variants, subjective rubric re-scoring, and **A4 double-column print sheets** |
| **Report** | `report` | **Evidence & Analytics** (6-item primary rail): Independent / assisted / recall-first breakdown plus a delayed-retest card, 30-day trend, 53-week heatmap, confidence calibration, and local backup |
| **Recite** | `recite` | **Active Recall Paper Mode** (launched from Cockpit): Clean paper typography, `Space` to reveal, 4-level FSRS grading (`Again/Hard/Good/Easy`), auto-saved session progress |
| **Market** | `market` | **Public Question & Flashcard Marketplace** (via **Bank → Marketplace** or `Ctrl+K`): 9 zero-copyright public-domain disciplines, cross-subject cart, non-destructive delta sync, and `.lvcards` (`lvcards.v1`) bi-directional sync with `siyuan-lv-cards` |

---

## 🚀 3-Step Quick Start

1. **Create or Import a Bank (10s)**: Press `Ctrl+Alt+P` (`⌥⌘P` on macOS) and click **"Create Sample Question Bank (12 questions)"**, or paste raw exam text into **Create → Smart Split**.
2. **Focused Active Recall (2m)**: Click **"Start Today's Practice"** on the cockpit; press `A`–`J` to pick options, `Enter` to submit, `1`/`2`/`3` to tag error reasons on misses, and `V` for TTS speech.
3. **Timed Mock Exam & Report (3m)**: Switch to **Mock**, choose a blueprint preset, start the timed exam, submit, and inspect your score breakdown, section (module) radar, and percentile estimate — topic mastery radar lives in **Report**.

---

## 📦 Installation

1. **Manual Package Import (Recommended)**:
   - Download the latest `package.zip` from [GitHub Releases](https://github.com/xiaolv-suite/siyuan-exam/releases);
   - Import via SiYuan **Settings → Bazaar → Downloaded → Import Package** (or extract to `<Workspace>/data/plugins/siyuan-exam/`);
   - Enable **Lv Exam / 小驴考试** in **Settings → Plugins** (`disabledInPublish: true` while pending Bazaar listing).
2. **Build from Source**:
   ```bash
   git clone https://github.com/xiaolv-suite/siyuan-exam.git
   cd siyuan-exam
   pnpm install
   pnpm make-link
   ```

---

## ⚙️ Settings Reference (24 Parameters)

Configure in SiYuan **Settings → Plugin Settings → Lv Exam** (reactive Svelte bindings take effect immediately):

| Section | Option | Key | Type | Default | Impact & Guidance |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Schedule** | Target Exam Date | `examDate` | Text | `""` | `YYYY-MM-DD` format; activates countdown & sprint mode on Home |
| **Schedule** | Sprint Threshold (days) | `sprintDays` | Number | `14` | Prioritizes ≥2-miss stubborn questions in daily quota within N days |
| **Schedule** | Daily Practice Goal | `dailyGoal` | Number | `10` | Recommended daily question target (due reviews + weak topics first) |
| **Schedule** | Exam Profiles | `examProfiles` | Multiline | `""` | Multi-subject `Name:YYYY-MM-DD` lines; anchors to nearest upcoming exam |
| **Practice** | Recite Group Size | `reciteGroupSize` | Number | `15` | Number of cards drawn per recite session (10–25 recommended) |
| **Practice** | Per-Question Timeout (s) | `perQuestionTimeoutS` | Number | `0` (Off) | Highlights timer badge in red when exceeding N seconds |
| **Practice** | Feedback Timing | `feedbackTiming` | Select | `immediate` | `immediate` / `group` (every 5) / `end` (review on submit) |
| **Practice** | Material Interleave | `materialInterleave` | Toggle | `false` | Disperses sub-questions sharing a passage across the session |
| **Practice** | Quick Practice Avoid (days) | `quickAvoidDays` | Number | `3` | Skips questions answered within the last N days (`0` disables) |
| **Practice** | Elimination Streak | `eliminateStreak` | Number | `2` | Consecutive independent correct answers to clear from wrongbook (1–5) |
| **Reminders** | Daily Review Reminder | `reviewReminderEnabled` | Toggle | `true` | Alerts when Ebbinghaus decay-threshold mistakes become due |
| **FSRS** | Desired Retention | `desiredRetention` | Slider | `0.90` | Target memory retention (`0.85`–`0.97`; higher increases review load) |
| **AI** | AI Endpoint | `aiEndpoint` | Text | `""` | OpenAI-compatible base URL (ignored when using SiYuan built-in AI) |
| **AI** | AI Model | `aiModel` | Text | `gpt-4o-mini` | Model ID for custom endpoint |
| **AI** | Custom AI Hint | `aiCustomHint` | Multiline | `""` | Extra domain prompt instructions (e.g., exam syllabus focus) |
| **AI** | AI API Key | `aiKey` | Password | `""` | Stored in SiYuan's encrypted secret vault (Settings → Secrets), never in plugin config or exports; stripped from Vault snapshots |
| **OCR** | Local OCR Endpoint | `ocrEndpoint` | Text | `""` | Optional local Umi-OCR endpoint (e.g., `http://127.0.0.1:1224`) for scanned PDFs/images when SiYuan built-in OCR is unavailable; leave empty to use built-in |
| **Audio** | TTS Language | `ttsLang` | Select | `zh-CN` | Speech language (`zh-CN` / `zh-HK` / `en-US` / `ja-JP`) |
| **Audio** | TTS Speed | `ttsRate` | Slider | `1.0` | Playback speed (`0.8x`–`1.5x`) |
| **Audio** | Achievement Sound | `soundEnabled` | Toggle | `true` | Chime feedback on correct answers and cleared mistakes |
| **Audio** | Always Show Speech Eval | `speechEvalEnabled` | Toggle | `false` | Shows pronunciation recording across all items (default language/pinyin only) |
| **Ecosystem** | Lv Check-in Item ID | `checkinItemId` | Text | `""` | Syncs daily practice completion to `siyuan-checkin` |
| **Ecosystem** | Lv Check-in Threshold | `checkinThreshold` | Number | `0` | Questions required to trigger check-in (`0` follows `dailyGoal`) |
| **Data & DR** | Cross-device Snapshot Center | `snapshotVaultActions` | Action | — | Backup / diff / merge-restore buttons: compresses bank config, wrongbook, attempts and mock stats into the shared snapshot vault (API keys/tokens stripped; an empty bank never overwrites a non-empty snapshot) |

---

## ⌨️ Keyboard Shortcuts Cheat Sheet

### 1. Global Navigation
- `⌥⌘P` / `Ctrl+Alt+P`: Open / switch to **Practice Cockpit (Today)**
- `⌥⌘M` / `Ctrl+Alt+M`: Open / switch to **Mock Exam Room**
- `⌥⇧⌘R` / `Ctrl+Alt+Shift+R`: Open / switch to **Evidence Report**
- `⌥⌘E` / `Ctrl+Alt+E`: Jump to **Wrongbook**
- `⌘K` / `Ctrl+K`: Open **Global Command Palette**
- `?` (`Shift + /`): Toggle **Shortcut Cheat Sheet**
- `Esc`: Exit current session / close active drawer or modal

### 2. Practice & Recite
- `A`–`J`: Select single / multiple choice options
- `1`/`T`, `2`/`F`: Quick-pick True / False on judge questions
- `Enter` / `Space`: Submit answer / advance to next question
- `J` / `K`: Next question after feedback (`J`) / previous question (`K`)
- `1`–`3` / `G`: Tag confidence before submit (`1` Sure / `2` Vague / `3` or `G` Guess) or error reason after miss (`1` Careless / `2` Unmastered / `3` Trap)
- `E`: Bookmark / unbookmark question
- `Shift+S`: Toggle scratchpad drawer
- `V`: Read stem aloud (TTS in both practice & recite)
- `U` / `Ctrl+Z`: Undo last accidental submit (after feedback)
- `Alt+X`: Collapse / expand AI explanation card
- `F`: Flag uncertain question in Mock Exam
- `Space` / `1`–`4` / `H` (Recite): Reveal answer, rate (`Again / Hard / Good / Easy`), and show next hint

---

## 🔒 Privacy, AI Gate & Cross-Device Snapshot Vault

- **Local-First & Zero Telemetry**: Questions live inside your native SiYuan notebooks (`custom-exam-*` attributes); study logs (`attempt-shards` monthly sharding), wrongbook overlays, mock results, and smart views live locally in `data/storage/petal/siyuan-exam/`.
- **Unified AI Privacy Gate (`lvAiGate`)**: All AI flows pass through `assertLvAiChannelAllowed` and display the exact destination label (`思源内置 AI` / custom domain / local Ollama) before sending. Enabling "SiYuan Built-in AI Only" (`aiSiyuanOnly`) or revoking shared-key access in Lv Compass hard-blocks external AI endpoints.
- **Cross-Device Snapshot Vault (`lvSnapshotVault`)**: Incrementally backs up bank metadata, wrongbook, practice & mock records, and templates to per-device isolated shards under `/data/storage/petal/xiaolv-suite/vault/devices/<deviceId>/` (`manifest.json` + `siyuan-exam.lvsnap.gz`) with automatic secret/API-key stripping, empty-store overwrite guards, and a cross-device diff & merge restore wizard.

---

## 🧑‍💻 Engineering & Verification

```bash
pnpm check            # typecheck + svelte-check + i18n parity + arch assertions + style audit
pnpm test             # vitest unit & integration suite
pnpm guard            # full quality gate (types + svelte + i18n + arch + styles + lint + test)
pnpm smoke:journey    # live SiYuan kernel end-to-end 5-question journey verification
pnpm build            # production bundle & package.zip generation
```

---

## 📄 License

Licensed under the [MIT License](LICENSE).
