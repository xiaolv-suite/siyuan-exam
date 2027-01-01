<div align="center">

<img src="icon.png" width="88" alt="Lv Exam Logo" />

# 🐴 Lv Exam · 小驴考试

**Local-First Question Bank & Exam Prep Workspace for SiYuan Note**

Personal Notes → Independent Active Recall → Honest Evidence → Wrongbook Remediation → Timed Mock Exams & A4 Double-Column Printing · FSRS Flashcard Sync

**Current Version: v2027.1.0** ｜ [🌐 Standalone Landing Page](docs/landing/index.en.html) ｜ [📖 Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) ｜ [中文说明](README.md) ｜ [Changelog](CHANGELOG.md)

[![Release](https://img.shields.io/badge/release-v2027.1.0-blue.svg)](https://github.com/xiaolv-suite/siyuan-exam/releases)
[![CI](https://github.com/xiaolv-suite/siyuan-exam/actions/workflows/check.yml/badge.svg)](https://github.com/xiaolv-suite/siyuan-exam/actions/workflows/check.yml)
[![SiYuan](https://img.shields.io/badge/SiYuan-%3E%3D%203.8.4-brightgreen.svg)](https://b3log.org/siyuan)
[![Docs](https://img.shields.io/badge/Docs-docs.68298100.xyz-5e59cb)](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇)
[![License](https://img.shields.io/badge/license-MIT-green)](#-license)

[📖 Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) · [⬇️ Install](#-installation) · [🚀 Quick Start](#-3-step-quick-start) · [🖥️ Panels](#-core-exam-loop--workspace-panels) · [⚙️ Settings](#-settings-reference-24-parameters) · [⌨️ Shortcuts](#-keyboard-shortcuts-cheat-sheet) · [🔒 Privacy](#-privacy-ai-gate--cross-device-snapshot-vault)

🔌 [Xiaolv Suite MCP Integration & Unified Spec Guide](https://github.com/xiaolv-suite/xiaolv-ecosystem-workspace/blob/master/docs/MCP-GUIDE.md)

<br/>

<img src="preview.png" alt="Lv Exam Preview" width="880" />

</div>

---

## 🚀 What's New in v2027.1.0 (SQL no-LIMIT zeroing, first four-primitives host read-only guard and 2027.1.0 kit projection sync)

> This 2027.1.0 unified release for Lv Exam zeroes out SQL queries without LIMIT (the encrypted-notebook block lookup now uses a 64-block chunked lookup with a 30s cache, and task-block / document-fallback queries use `sqlPaged`, matching O6 strict by default), syncs the 2027.1.0 shared kit projections (T-W3-13 primitive hardening, B8 boundary schema fail-closed on unknown/future versions, kit #102 host-readonly close-out), and adopts the host read-only guard on `HostBridge`: every document write bridge checks `isHostReadOnly()` and throws a structured `HostBridgeReadOnlyError` (code/reason `host-readonly`), while read bridges pass through. The `!important` ratchet baseline is synced (suite-wide 6,697/138). This release-prep change touches version numbers and release docs only; lv-kit managed files, pins, tag, budget thresholds, user data model and desktop layout remain unchanged; tracked `package.zip.sha256` stays at the v2026.12.75 official sidecar until Linux Release writeback.

- **SQL no-LIMIT zeroing (PR #166)**: the encrypted-notebook block-to-notebook lookup in `src/app.ts` now uses the shared `createBlockNotebookLookup` (64-block chunked query + 30s cache); task-block queries in `src/domain/appSyncExportService.ts` and the document fallback query in `src/domain/bankService.ts` now use `bridge.sqlPaged` to page through all rows, avoiding the kernel `/api/query/sql` 64-row default truncation and satisfying O6 strict; regression assertions added in `tests/bankService.test.ts` / `tests/encryptedNotebook.test.ts` / `tests/siyuanNativeDoc.test.ts`.
- **First four-primitives adoption: host read-only guard (PR #168)**: `src/bridge/hostBridge.ts` adds `HostBridgeReadOnlyError` (`code`/`reason`=`host-readonly`, `readOnly: true`) and a single `assertHostWritable()` guard covering `setExamAttrs` / `setExamFav` / `appendBlock` / `insertBlockAfter` / `setBlockAttrs` / `appendQuestions` / `updateBlock` / `removeBlock` / `deleteBlock` / `createNotebook` / `createDocWithMd` / `createDailyNote` / `importSyUpload`, rejecting writes before reaching the kernel, while read bridges (`getBlockAttrs` / `getBlockKramdown` / `listNotebooks` / `openNotebook` / `getNotebookConf`, etc.) pass through; `tests/four-primitives-host-readonly.test.ts` added.
- **2027.1.0 kit projections and redline baseline (PR #165/#167)**: syncs `.lv-kit.lock.json` with `lv-boundary-schema.ts` (`compatVersions`/`migrate` compatibility migration, fail-closed and quarantined for unknown/future versions), `lv-bounded-log.ts`, `lv-host-readonly.ts`, `lv-window-bus.ts` (storage listener removed on dispose), `ecosystem-bridge-kit.ts` and kit #102 `lv-host-readonly.ts` close-out; `scripts/important-baseline.json` syncs suite-wide !important 6,697 / position:fixed 138 (exam stays at 690/32).
- **Version & contract sync**: `package.json`, `plugin.json`, `PLUGIN_VERSION`, chunk-loader fallback → `2027.1.0`; `tests/wave4-exam-doctor.test.ts` version assertion updated; CHANGELOG, bilingual READMEs, `docs/CURRENT-STATUS.md`, and new `docs/releases/release-notes-2027.1.0.md` / `docs/v2027.1.0-change-log.md` synced.
- **Local build (2027-01-01, Windows, v2027.1.0 release prep)**: `dist/index.js` 817,335 B (gzip 272,061 B; ratchet 335,979 B / hard 336,000 B), `dist/index.css` 216,800 B, `dist/kernel.js` 39,123 B, `dist/plugin.json` 3,972 B (version 2027.1.0), `package.zip` 3,412,734 B / SHA-256 `b228d44e48778f30750f153bb0fde13b28eb6e87db2f6be6699692ec1d354a84` (local Windows snapshot; tracked `package.zip.sha256` stays at the v2026.12.75 official sidecar until Linux Release writeback); `pnpm build` and `pnpm run check:bundle` pass (272,061 ≤ 335,979).
- **Verification**: `pnpm lint`, `pnpm check`, full `pnpm test`, `pnpm build`, `pnpm run check:bundle`, `pnpm run verify:package`, `pnpm run release:check`, `pnpm run test:ecosystem:reliability` and GH CI results are recorded in `docs/CURRENT-STATUS.md`; release artifacts follow the actual `v2027.1.0` tag CI Release.
<details>
<summary>📜 Historical Release Notes Summary (click to expand / collapse)</summary>

- **v2026.12.75**: B2 SQL pagination to avoid 64-row truncation + B4 AI key writes via the shared `lv-secret-host` lock, shared kit projections synced (PR #162).
- **v2026.12.74**: WP2 Stage B shared kit sync (`lv-ui` light muted contrast deepened, `lv-notice-kit` small font sizes unified to 12px) and whitelist close-out (PR #159, root PR #90/#91).
- **v2026.12.73**: fix release package layout check (`verify-archive-layout: false`, compatible with `asset/pinyin-dict.json`) and re-release.
- **v2026.12.72**: fetch timeout/link safety, IME guard, shared lv-ial/lv-http, deterministic zip and WP2 A-class closeout (tag kept, no Release generated).
- **v2026.12.71**: P3 shared base sync and 12.71 Stage B base sync.
- **v2026.12.70**: Daily chunk, Path C round-3 dedupe and 12.70 Stage B base sync.

- **v2026.12.69**: Path C main-bundle slimming and 12.69 Stage B base sync.

- **v2026.12.68**: Chunk export isolation, Doctor result card contrast and Stage B base sync.

- **v2026.12.67**: Settings accessibility, real version injection and runtime injection dedupe.
- **v2026.12.66**: Wave 5 accessibility gate, microkernel canary and Stage B base sync.
- **v2026.12.65**: README MCP guide interlink and Stage B base sync.
- **v2026.12.64**: Mobile 44px audit tuning, Wave 4 chunk namespace and Stage B base sync.
- **v2026.12.62**: Wave 4 lv-doctor diagnostics, Stage B base and dependency convergence.
- **v2026.12.61**: Wave 3 PracticeTab split, modern pdfjs, redacted fixtures and deterministic packaging.
- **v2026.12.60**: Wave 2 readable errors (270 raw error concatenations across 63 files via sanitizeLvUserError), unified resolveActionBank block-menu bank resolution and highlight cards; Wave 2 Stage B shared lv-kit (36 lock entries, 6 new core primitives); CI/metadata lock for upload-artifact SHA, run-provenance + extra release assets and MCP/keywords.
- **v2026.12.57**: shared `libs` lazy chunk deduplicates common libraries such as `lv-ai-router`; `Form.Wrap` XSS sanitization and preview/i18n compressed-asset cleanup; release checksum unified on the `package.zip.sha256` sidecar; Wave 1b shared lv-kit/`check-redlines.mjs`/CI alignment.
- **v2026.12.56**: Precise math stem-leak exemptions (B-EXAM-01), F8/F9/F10 mixed-cloze and table-sentinel fixes, AXE-EXAM-01 contrast/accessible names, and the `analysis` lazy chunk (main gzip 334,837→275,514 B).
- **v2026.12.55**: Shard read failure observability, wrongbook row action consolidation and settings sections/reset defaults — `failedShards` / `readErrors` plus a non-blocking collapsible practice-page warning for attempt-shard read/reconcile failures (fail-closed retention of damaged shards and conflict copies); wrongbook primary actions keep "Retry + Mastered" with the rest under "More" (desktop popover / ≤680px mobile bottom sheet); the settings dialog adds 9 section headings, jump chips and a shared "Restore defaults" entry.
- **v2026.12.54 (2026-12-28)**: Settings search, pause timer when viewing source note, bare-CJK cleanup and status correction — read-only global settings search (25 settings / 9 groups, `/` and Ctrl/Cmd+K, keyboard navigation, 1.8s highlight); pause per-question timer while viewing the source note (full mock exams keep timing); E1–E4 bare Chinese zeroed (544→0); stale current-status pointers corrected.
- **v2026.12.52 (2026-12-28)**: Transactional data restore, bare-CJK cleanup -277 and dependency upgrades — A-E-04 `restoreData` pre-validation/rollback/zero writes for `versionTooNew`; bare Chinese zeroed in 7 more modules (manual studio, import review, materials, occlusion editor, bank manager, report, practice session; 821→544); `siyuan` 1.3.0 and dev/CI dependency updates.
- **v2026.12.51 (2026-12-28)**: Mobile polish, C2 bare-CJK cleanup and shared lv-kit hardening sync — practice views split into `bank-manager`/`recite`/`wrongbook` lazy chunks while keeping `practice.js ≤ 1,270,000 B`; mobile/coarse-pointer autofocus guards, session-header grid and bottom safe-area fixes; bare Chinese zeroed in mock/marketplace/import/paper-assembly files; shared lv-kit hardening projection synced.
- **v2026.12.49 (2026-12-27)**: Read-only kernel MCP `lv_exam` formalized (5 read-only actions, `lsNotebooks` encrypted/closed-notebook and `banks.json` scope guards, isolated 3.9.1 `/mcp` E2E 29/29); E-06 cross-day ladder and stubborn-question hosting; bare-CJK gate `1,254→1,162`.
- **v2026.12.48 (2026-12-27)**: Track 0 close-out release for Lv Exam — exam UI modernization pilot (two blues converged to `#2c5580`, unused `--lv-r54-*` fallbacks removed, Socratic/variant dialog fallbacks and redundant `!important` removed with unified semantic tokens and 0.18s motion); syncs lv-kit 2026.12.48 (`lv-notice-kit.ts` slimming, live `getDoc()`, `lv-kernel-mcp.ts` wrapper).
- **v2026.12.43 (2026-12-25)**: Wave 1 core-flow polish (Lv Exam): in-place paper question swap/inline score/duplicate & recent-exposure warnings/save paper snapshot; unified near-duplicate checks across Manual/Import/AI Studio (threshold 0.78; skip/overwrite/coexist) and A–J option limit alignment; syncs lv-kit 2026.12.43 shared base.
- **v2026.12.42 (2026-12-25)**: unified 8-repo maintenance patch: maintenance version sync, no functional changes; post-release CI compatibility/document gate fixes.
- **v2026.12.41 (2026-12-25)**: budget-slimming prep: six sample-bank seed sets move into the `chunks/samples.js` lazy chunk (main gzip 335,758→324,961), with samples chunk gate lists and production lazy-load failure/retry regression tests; question/bank behavior, user Markdown, data model and budget JSON unchanged.
- **v2026.12.40 (2026-12-24)**: UI detail polish release: structured exam-to-flashcard bridge, accessible report heatmap axes/legend/roving/data table, mobile two-line bank manager cards, shortcut help focus trap, row focus arrows and secondary i18n/mobile input typography.
- **v2026.12.39 (2026-12-24)**: Scratchpad clear guard and undo, AI batch-import confirm i18n, embedded widget real stats bridge, and shortcut/dialog contract close-out (EX-UX-03/04/06/12); version and release materials synced, user Markdown, data model and budget JSON unchanged.
- **v2026.12.38 (2026-12-24)**: Warning-question import downgrade & confirm, practice keyboard pass-through and responsive home folding — with zero confirmations and warnings present, import falls back to "import all" and highlights "batch confirm without warnings"; importing warnings requires a second confirmation and cancel writes nothing; the duplicate queue title is removed (EX-P0-1); buttons, links, options, menus and other native interactive elements in the practice area pass Enter/Space through while non-interactive question content still submits on Enter (EX-UX-02); home detail folding is driven by container width (EX-UX-05); user Markdown, data model and budget JSON unchanged.
- **v2026.12.37 (2026-12-23)**: Shared base AI security hardening, legacy zero-out and release workflow close-out — explicit/shared API keys must pass the authorized source allowlist, errors are redacted, AI wait overlays use unique per-instance ids, clean only their own stack layer and support initial focus and focus-trap restore; all 8 former legacy chunks are rebuilt from TypeScript (`legacyPatches: []`), `lv-kit-compass` aligns B-02 (hide only, no click-through) and fixes 51 stray C-08 parentheses, `lv-kit-capture` escapes title/data-doc-id and whitelists upload extensions; the Exam repo fixes the confirm-dialog delayed focus-restore timer teardown flake in `src/libs/dialog.ts`; all 8 `release.yml` files switch to the org `reusable-plugin-release` template with dry-run validation; product behavior, user Markdown, data model and budget JSON unchanged.
- **v2026.12.36 (2026-12-22)**: Shared base batch 0 security hotfix and release-gate close-out — vault cross-year combined backups/quarantine/fail-closed, reconcile empty-shell batching and SQL fail-closed, Block Assistant 3.9 encrypted-notebook fail-closed/read-only/attribute preservation/formatting rollback, AI official-ID whitelist/cache source isolation/fail-closed secret writes/Tier2 allowedHosts/URL private-network redirect path validation/public-pool expectedOrigin egress binding, native/third-party `#message` snackbars stay visible while the notice center archives silently, and release-gate files-schema budget rules; product behavior, user Markdown, data model and budget JSON unchanged.
- **v2026.12.35**: single-repo replacement release — switched to the Bazaar-accepted three-segment semantic version `2026.12.35` and fixed release CI lint and test timing compatibility; no product behavior or user Markdown changes.
- **v2026.12.34**: wrap-up release — discard confirmation for practice/recite, 44×44 confirm buttons and focus restore, AA text contrast and reduced-motion coverage for the trace overlay, timeout race and bad-block isolation.
- **v2026.12.33**: mobile spacing & density spec v1 batch 2 (Bank Manager) — compact header/toolbar/cards, single-row category pills and 44px hit targets, desktop 1440×900 pixel-identical.
- **v2026.12.32**: shared KIT P1 base close-out (top-bar convergence/restore, AI routing and source-aware gate, bridge guards, secret-host single entry, streaming reader release, explicit owner lifecycles, snackbar/external popup convergence); wiring moved into bootstrap to keep the index facade budget.
- **v2026.12.31**: P1 fixes — KIT-02 lossless sanitization, EX-01 atomic batch-insert rollback, EX-02 batch import optimization, EX-03 readable non-JSON OpenAI errors; Android back/dialog/focus fixes.
- **v2026.12.30**: second-round UI walkthrough fixes (compact nav clipping, quick-practice cards, wrongbook spacing, scroll safe areas); shared lv-kit B modern cards and 44px touch; light brand text contrast 5.93:1.
- **v2026.12.29**: Q-wave stage-1 E-series (ready replay, 12px type floor, PDF keyboard access, offline Bazaar stub), layer-token convergence, light data accent AA 5.93:1, coarse-pointer 44px; Wave1 K-03~K-06 and read-only Linux zip preflight.
- **v2026.12.28**: K-01 zero-behavior notice-kit slimming and K-02 Compass `lv-kit-capture.js` lazy chunk sync; `verify-package.mjs` whitelist entry.
- **v2026.12.22**: unified flashcard rating path (prefer `lv-cards:reviewed`, fall back to V2 without bridge); unified stats construction and dedupe keys; `.lvcards` qid conflict auto-rename with `sourceId`; 12px minimum for report/practice/sidebar microcopy.
- **v2026.12.21**: shared base sync (safe confirm focus, honest copy, notice/search/settings/recovery/AI and block-assistant fixes); mobile 16px safe area, 12px progress ring/widget title and collapsible indicator.
- **v2026.12.19**: mock-exam purge gaps (AttemptLog/shards and 5 keys), M-07 wrong-to-flashcard no-analysis leak, M-08 `.lvcards` judge/multi-line/Q&A/cloze parsing, Compass D4 sync.
- **v2026.12.18**: mock exam chain fixes — KS1 score snapshot recovery, KS2 stale responses/timing/cursor/submission serialization, KS3 blueprint printing and duplicate score import, KS4 print preferences and scratchpad isolation; `lv-safe-mode` degraded notice.
- **v2026.12.17**: EN-wire, mobile `dvh` fallback and 44px touch, build i18n aliases and `plugin.json` locale keys, OPT-04 residue (V2 pagination, IME, fetch timeout, shortcuts, mock paper layout).
- **v2026.12.15**: read-only `window.siyuanExam.getMockScores` bridge (no stems/answers/KPs/paths, default 365 days, limit 50/max 200); legacy stable `legacy-<blueprint>-<time>` ids; capabilities negotiation.
- **v2026.12.14**: 3.9 V2 proactive probing, V2 rating self-heal, AI endpoint only cached after real fallback success, `mode === "cram"` emergency drill, deep-link cleanup, shared encrypted-notebook admission.
- **v2026.12.13**: unified ecosystem version — 3.9 V2 card contract with 3.8 fallback, `/api/ai/chat` preference, encrypted-notebook admission, AI consent destination chain, shared AI router protocol v2.
- **v2026.12.3**: ecosystem hotfix — cross-version `lv-kit` style isolation and Compass self-healing.
- **v2026.12.2**: Wave 1B — `attempt-shards` monthly sharding, SSOT zero double-write and minimalist notice flow.
- **v2026.12.1**: Wave 1A — unforgeable bridge credentials, re-entrant cross-window mutex and safe empty-diary cleanup wizard.
- **v2026.12.0**: safety hemostasis — strict vault failure interception and block/selection/diary hardening.
- **v2026.11.1**: v4.1 unified calendar milestone — privacy gate, single-source disaster-recovery keys, superblock safety and grading/wrongbook precision fixes.
- **v0.15.13 ~ v0.15.9**: toggle disk persistence and Block Assistant superblock card; `practice.js` chunk split (−588 KB), SQL payload cleanup, 3.9+ V2 compatibility, cross-plugin closure, question quality gates, multimodal import template v2; shared kit v200 slimming and restored Compass icon, Stage 2 authoring, `lvSnapshotVault` and `lvAiGate`.
- **v0.15.8 ~ v0.15.1**: full-page bank manager, 13→6 navigation slimming, mobile mock exam white-screen fix; ecosystem reconstruction milestone (today cockpit, `.lv-ai-thinking` unified wait UX, four-level folded diary zone with `#### 🐴 小驴记录`, zero-Protyle-DOM Block Assistant, settings entry, AI tutor and mobile exit flow); menu and dismissible drag-to-parse handling, keyboard activation, responsive/visual polish (full notes in CHANGELOG).

> 📌 Full history: [CHANGELOG.md](./CHANGELOG.md).

</details>

![Live Demo](assets/demo-siyuan-exam.webp)

> 📺 Full interactive guides & HD video walkthroughs: [Lv Exam Official Docs](https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇) · [Exam Prep Playbook](https://docs.68298100.xyz/50-备考一套通)

---

## 🐴 XiaoLv Plugin Ecosystem & Community

This plugin is one of the eight official Xiaolv SiYuan ecosystem plugins. All plugins share Lv Compass (persistent top-bar hub), universal cross-plugin search and unified backup/restore:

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

💬 **Official QQ Group**: **871707735** (developers online for feedback, tips and feature ideas).

---

## 🎯 Why Lv Exam?

Traditional quiz apps and personal knowledge bases stay disconnected, so you practice in one app and take notes in another without truly mastering the material:

| Pain Point | Traditional Quiz App / Manual Notes | Lv Exam Solution |
| :--- | :--- | :--- |
| **Data Silos & Note Fragmentation** | Banks locked in commercial platforms with no backlinks to personal notes | **Notes as Question Banks**: Questions live in native SiYuan blocks with backlinks, search and references; 100% local data |
| **Illusion of Competence** | Seeing choices creates false confidence before actual retrieval | **Recall-First & Option Shuffle**: Hide options per question (off by default); Fisher-Yates deterministic shuffling breaks position memorization (off by default) |
| **Wrongbook Backlog** | Hundreds of mistakes pile up with no targeted elimination path | **Stubborn Mistakes & Error Targeting**: ≥3 misses without a correct streak mark a stubborn question (sprint mode prioritizes ≥2); assemble wrongbook mock papers, trace root questions and convert to FSRS flashcards |
| **Subjective Grading Drift** | Free-response grading lacks consistent point anchors | **Rubric Scoring & Anchors**: Per-point rubric scoring and self-assessment with historical drift detection |
| **Manual Paper Formatting** | Copy-pasting stems and answers from downloaded papers is slow | **Whole-Paper Smart Splitter & Reverse Answer Stitching**: Paste raw paper text to auto-split questions, options and explanations |

---

## 🌟 Core Capabilities

- **📚 Notes as Question Banks & Full Question Types**: Single-choice, multiple-choice, true/false, fill-in-the-blank and short-answer questions; native LaTeX math, code highlighting and science formulas with backlinks to source notes.
- **⚡ Immersive Practice & Active Recall**: 3.5s auto-advance after correct answers, pre-exam Recite Mode, highlighter sketchpad, deterministic option shuffle and full keyboard answering.
- **🏛️ Public Question & Flashcard Marketplace**: Open via **Bank → Marketplace** or the `Ctrl+K` command palette, featuring 9 public-domain subject libraries (math/formulas, 408 CS, academic English, Civil Code, etc.), cross-subject cart and incremental non-destructive delta updates.
- **🎯 Wrongbook Remediation & FSRS Flashcard Ecosystem**: 3D error tags (careless / unmastered / trap), stubborn-mistake tracking, and one-click conversion to FSRS-scheduled flashcards in Lv Cards.
- **📝 Timed Mock Exam Room & A4 Double-Column Printing**: Countdown timers, CBT answer sheet navigation, pre-submit unanswered confirmation (lists unanswered numbers, confirms as zero), A/B shuffled variants and one-click standard A4 double-column paper + answer sheet generation.
- **📱 Mobile & Full-Screen Touch**: 100vw/100dvh full-screen exam host; opening a source note on mobile gracefully collapses the exam workspace, with keyboard avoidance and top-bar gesture exit.

---

## 🖥️ Workspace Panels & Views

| Rail Item | View Name | Responsibilities & Guidance |
| :--- | :--- | :--- |
| **Today** (`today`) | **Practice Cockpit · Today** | One of the 6-item primary rail entries; combines today's plan card, 7-day attempt trend, anti-forgetting rescue board and three-stage entry (practice / recite / mock). |
| **Bank** (`bank`) | **Bank Manager & Governance** | One of the 6-item primary rail entries; 15 combined filters, saved smart views, question peek drawer, topic synonym merge, health check and **Bank → Marketplace** entry. |
| **Wrongbook** (`wrongbook`) | **Wrongbook Remediation Center** | One of the 6-item primary rail entries; error-reason filters (careless / unmastered / trap), stubborn-question tracing, variant drills, FSRS flashcard conversion and one-click custom wrongbook mock papers. |
| **Create Studio** (`create`) | **Multi-Source Authoring** | One of the 6-item primary rail entries; manual entry, batch import (Excel/CSV/TSV/GIFT/Markdown/whole-paper smart split), AI question generation with `.lv-ai-thinking` wait UX and study-material companion. |
| **Mock** (`mock`) | **Timed CBT Exam Room** | One of the 6-item primary rail entries; standardized timed mock exams, soft countdown warning, CBT answer sheet, pre-submit confirmation, A/B variants and A4 double-column paper layout. |
| **Report** (`report`) | **Evidence & Analytics Center** | One of the 6-item primary rail entries; independent / assisted / recall-first reports, delayed-retest card, 30-day trend, yearly heatmap, roadmap, data health check and export backup. |
| **Recite** (`recite`, sub-mode) | **Paper Recite Companion** | FangSong paper-style companion launched from Practice Cockpit; `Space` flips answers, four-level self-rating (Again/Hard/Good/Easy), auto-saved progress. |

---

## ⚡ 3-Step Quick Start

Three steps cover the complete loop from creating a bank to practice and review:

```
[Step 1: Create / Try a Bank]  ───▶  [Step 2: Today's Focused Practice]  ───▶  [Step 3: Mock Exam & Report]
Create built-in sample bank        Full-keyboard fast practice / error tags      Apply blueprint, submit & view radar
```

1. **Step 1: Create a bank (10s)**
   - Open Practice Cockpit (`⌥⌘P` / `Ctrl+Alt+P`) and click **"Create Sample Question Bank (12 questions)"** to generate single-choice, multiple-choice, true/false, fill-in and short-answer questions;
   - *(Or open Create Studio → Smart Split and paste whole-paper text for automatic parsing.)*
2. **Step 2: Focused practice (2m)**
   - Click **"Start Today's Practice"** on the cockpit card;
   - Press `A`–`D` to answer, `Enter` to submit and inspect explanations;
   - On a miss, press `1` (careless), `2` (unmastered) or `3` (trap) to tag the reason; press `V` for TTS read-aloud.
3. **Step 3: Mock exam & report (3m)**
   - Open **Mock**, choose a preset blueprint (e.g. aptitude / teacher certification / accounting), click **"Start Full Mock Exam"**;
   - Experience the countdown, answer-sheet jumps and submission; after submitting, inspect score, pass line, section radar and percentile estimate (topic mastery radar lives in Report).

---

## 📦 Installation

1. **Manual package import (recommended)**: download the latest `package.zip` from [GitHub Releases](https://github.com/xiaolv-suite/siyuan-exam/releases), then use SiYuan **Settings → Marketplace → Downloaded → Import Package**, or extract it to `<workspace>/data/plugins/siyuan-exam/` and enable it.
2. **Build from source and install locally**:
   - Requirements: Node.js `>= 24.0.0`, pnpm `12.x`;
   - In the repository root run `pnpm install && pnpm make-install`, or run `pnpm make-link` to create a development symlink.

---

## ⚙️ Settings Reference (24 Parameters)

Configure in SiYuan **Settings → Plugin Settings → Lv Exam**; all options are reactive Svelte bindings and take effect immediately without restarting:

The settings dialog includes a global search across all 25 settings / 9 groups, with `/` and Ctrl/Cmd+K shortcuts plus keyboard navigation, along with 9 section headings, group jump chips and a Restore defaults entry (preserving the AI key).

| Section | Option | Key | Type | Default | Impact & Guidance |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **[Schedule & Goals]** | Target Exam Date | `examDate` | Text | `""` (empty) | Format `YYYY-MM-DD`; activates countdown and sprint posture. |
| **[Schedule & Goals]** | Sprint Threshold (days) | `sprintDays` | Number | `14` | Within N days of the exam, questions missed ≥2 times fill the daily quota first. |
| **[Schedule & Goals]** | Daily Practice Goal | `dailyGoal` | Number | `10` | Recommended daily quota (due reviews + high-frequency weak topics first). |
| **[Schedule & Goals]** | Exam Profiles (optional) | `examProfiles` | Multiline | `""` (empty) | Multi-subject `Name:YYYY-MM-DD` lines; plan anchors to the nearest upcoming exam. |
| **[Practice Preferences]** | Recite Group Size | `reciteGroupSize` | Number | `15` | Questions drawn per recite session (10–25 recommended). |
| **[Practice Preferences]** | Per-Question Timeout (s) | `perQuestionTimeoutS` | Number | `0` (off) | Turns the timer badge red after N seconds on one question; 0 disables. |
| **[Practice Preferences]** | Feedback Timing | `feedbackTiming` | Select | `immediate` | `immediate` (per question) / `group` (summary every 5) / `end` (review at end). |
| **[Practice Preferences]** | Material Interleave | `materialInterleave` | Toggle | `false` | Distributes sub-questions sharing a passage across the session to avoid mutual hints. |
| **[Practice Preferences]** | Quick Practice Avoid Window (days) | `quickAvoidDays` | Number | `3` | Skips questions answered within N days (`0` disables filtering). |
| **[Practice Preferences]** | Wrongbook Elimination Streak | `eliminateStreak` | Number | `2` | Consecutive independent correct answers needed to clear a wrongbook question (1–5). |
| **[Reminders & Notices]** | Daily Wrongbook Due Reminder | `reviewReminderEnabled` | Toggle | `true` | Alerts when Ebbinghaus-decay-threshold mistakes become due (completely silent when off). |
| **[FSRS Scheduling]** | Desired Retention (FSRS) | `desiredRetention` | Slider | `0.90` | Core memory parameter; higher retention increases review load (recommended 0.85–0.97). |
| **[AI Agent]** | AI Endpoint | `aiEndpoint` | Text | `""` (empty) | OpenAI-compatible endpoint URL (e.g. `https://api.openai.com/v1`). |
| **[AI Agent]** | AI Model | `aiModel` | Text | `gpt-4o-mini` | Model name for custom endpoint (ignored for the SiYuan built-in channel). |
| **[AI Agent]** | Custom AI Prompt Hint | `aiCustomHint` | Multiline | `""` (empty) | Extra system instructions for authoring and explanations (e.g. exam syllabus focus). |
| **[AI Agent]** | AI API Key (local isolation) | `aiKey` | Password | `""` (empty) | Stored encrypted in SiYuan official Secrets (Settings → Secrets and variables), never plaintext in plugin config/UI; stripped from exports and DR snapshots. |
| **[OCR]** | Local OCR Service Endpoint | `ocrEndpoint` | Text | `""` (empty) | Optional local Umi-OCR endpoint (e.g. `http://127.0.0.1:1224`) for scanned PDFs/images; leave empty for built-in recognition. |
| **[Audio]** | Default TTS Language | `ttsLang` | Select | `zh-CN` | Language for companion reading, recite and speech evaluation (Mandarin/Cantonese/English/Japanese). |
| **[Audio]** | TTS Playback Rate | `ttsRate` | Slider | `1.0` | Speech rate (0.8x–1.5x). |
| **[Audio]** | Achievement Sound | `soundEnabled` | Toggle | `true` | Chime on correct answers, full clears and eliminated mistakes. |
| **[Audio]** | Always Show Speech Eval | `speechEvalEnabled` | Toggle | `false` | By default shows follow-along evaluation only on items with language/phonetic metadata; when on, shows mic evaluation on all questions. |
| **[Ecosystem]** | Lv Check-in · Item ID | `checkinItemId` | Text | `""` (empty) | After configuring a Lv Check-in item ID, daily practice completion writes a check-in to it. |
| **[Ecosystem]** | Lv Check-in · Threshold | `checkinThreshold` | Number | `0` (follow) | Answer count required to trigger check-in; 0 follows Daily Practice Goal. |
| **[Data & DR]** | Cross-Device Snapshot Center | `snapshotVaultActions` | Action | — | Backup / diff / merge-restore buttons: compresses bank config, wrongbook, practice and mock stats into the shared snapshot vault (API keys/tokens stripped; empty stores never overwrite non-empty snapshots). |

> **Reset defaults**: open the command palette (`⌥⌘P` then `⌘K`) and run `恢复插件默认设置` to write back registered defaults and persist them (`aiKey` is protected and not accidentally cleared).

---

## ⌨️ Keyboard Shortcuts Cheat Sheet

### 1. Global Navigation & Invocation
- `⌥⌘P` / `Ctrl+Alt+P`: open / switch to **Practice Cockpit (Today)**
- `⌥⌘M` / `Ctrl+Alt+M`: open / switch to **Full Mock Exam Room**
- `⌥⇧⌘R` / `Ctrl+Alt+Shift+R`: open / switch to **Report Center**
- `⌥⌘E` / `Ctrl+Alt+E`: jump to **Wrongbook**
- `⌘K` / `Ctrl+K`: open **Global Command Palette**
- `?` (`Shift + /`): toggle **Shortcut Cheat Sheet**
- `Esc`: exit current session / close active drawer or modal

### 2. Focused Practice & Answering
- `A`–`J`: quick-select single / multiple choice options (multi-select combinations supported)
- `1`/`T`, `2`/`F`: quick-pick True / False on judge questions
- `Enter` / `Space`: submit answer / advance to next question after feedback
- `J` / `K`: next question after feedback (`J`) / previous question (`K`)
- `1`–`3` / `G`: tag confidence before answering (1 sure, 2 vague, 3 or `G` guess); tag error reason after a miss (1 careless, 2 unmastered, 3 trap)
- `E`: bookmark / unbookmark current question
- `Shift+S`: open / close scratchpad
- `V`: read current stem aloud (TTS companion)
- `U` / `Ctrl+Z`: undo last accidental submission (available after feedback)
- `Alt+X`: expand / collapse AI explanation card
- `F`: flag current question in mock exam

### 3. Immersive Recite Mode
- `Space`: reveal answer and explanation (recall first, then reveal)
- `1`–`4`: four-level memory self-rating (1 again, 2 hard, 3 good, 4 easy; FSRS interval auto-calculated)
- `H`: reveal next mnemonic hint layer by layer

---

## 🔒 Data Security & Local-First Commitment

- **Local storage locations**:
  - Questions live in the SiYuan notebook you choose, with native block-level version control and stem anti-drift fingerprinting;
  - Practice records (`attempt-shards` monthly sharding), wrongbook indexes, smart views and preferences stay locally in the SiYuan workspace at `data/storage/petal/siyuan-exam/` (pure local JSON, zero external transmission);
  - Integrated with the ecosystem-wide cross-device snapshot vault (`lvSnapshotVault`): core business records (bank config, wrongbook, practice/mock stats, custom templates) are compressed per device into `/data/storage/petal/xiaolv-suite/vault/devices/<deviceId>/` (`manifest.json` + `siyuan-exam.lvsnap.gz`). **API keys/tokens are stripped automatically; empty stores never overwrite non-empty snapshots**, and new devices can diff and merge-restore.
- **Zero telemetry & unified AI privacy gate**: no third-party tracking. All AI authoring, explanation, variant generation and review requests pass through the ecosystem single-source privacy gate (`assertLvAiChannelAllowed`) and show the real destination label at the top of the consent layer (`思源内置 AI` / custom `<domain>` / local Ollama). Enabling "SiYuan built-in AI only" or denying shared-key access hard-blocks external endpoints, never silently leaks notes.
- **Take your questions with you**: one-click export to standard `.lvcards`, CSV and Markdown; data always belongs to the user.

---

## ❓ FAQ & Troubleshooting

### Q1: Where is my question data stored? Lost if I uninstall the plugin?
**Answer: No loss.** Questions are stored in your chosen native SiYuan notebook; each question is a real SiYuan block. Even if you uninstall or disable the plugin, the questions in the notebook remain intact.

### Q2: Clicking export in the paper workshop gives no response?
**Answer:** Export shows a clear progress pill while formatting and exporting; if it still appears unresponsive, confirm that SiYuan Note is version v3.8.4 or later.

### Q3: On mobile, does tracing a wrongbook question cover the page?
**Answer:** No. When you trace the source note from a wrongbook question on mobile, the system opens the note and gracefully collapses the full-screen exam dialog so the underlying document is immediately visible.

### Q4: How do I batch import from an external question bank?
**Answer:** Open **Create Studio → Batch Import**, paste whole-paper text and click **Smart Split** to automatically split stems, options and answers. Excel/CSV tables and GIFT format are also supported.

---

## 📄 License

[MIT License](LICENSE) · Copyright (c) 2026 xiaolv-suite
