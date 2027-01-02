<script lang="ts">
  import { isImeComposing } from "@/libs/core/lv-ime";
  import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
  import { safeCopyText } from "@/libs/core/lv-window-bus";
    // 报告中心（S8 lite）：KPI / 热力图 / 考点掌握度 / 薄弱 Top10 / 时段分布
    // 数据全部来自流水重算（可离线）；聚合逻辑见 src/core/report.ts
    import { onMount } from "svelte";
    import { SvelteMap } from "svelte/reactivity";
    import { showMessage } from "@/libs/notice";
    import { resolveAiKey } from "@/ai/secrets";
    import { lvSnapshotVault } from "@/libs/lv-notice-kit";
    import { ensureAiEndpointConsent } from "../practice/services/aiStudioService";
    import { appendAiFailureGuidance, formatEnvStatusLine } from "../practice/services/aiWorkflowService";
    import { confirmDialogSync } from "@/libs/dialog";
    import { weeklyAggregates, weekCompare, dailyTrend, weeklyTrend, monthlyTrend } from "@/core/weekly";
    import { quadrantReport, quadrantSignals, type QuadrantReport } from "@/core/quadrant";
    import type { ExamApp } from "../../app";
    import Rail from "../shared/Rail.svelte";
    import { changedAnswerList } from "../../core/answerTrail";
    import { recentExposureList } from "../../core/exposure";
    import Icon from "../shared/Icon.svelte";
    import Palette from "../shared/Palette.svelte";
    import type { PaletteCommand } from "../shared/paletteTypes";
    import { heatmap, masteryByKp, weakTop, hourly, calibration, confidentWrongList, uncertainCorrectList, delayedRecall, exposureStats, type CalibrationReport } from "@/core/report";
    import { extractRadarDimensions, buildRadarChartModel, exportRadarDimensionsCsv } from "@/core/radar";
    import { trendToCsv, heatmapToCsv, hourlyToCsv } from "@/core/exportMd";
    import { handleTablistKeydown } from "../practice/services/practiceKeyboardService";
    import { openSiYuanTarget } from "../practice/services/backlinkNavigationService";
    import type { ActionItem } from "@/core/actions";
    import SaveStatus from "../shared/SaveStatus.svelte";
    import AiThinkingCard from "../shared/AiThinkingCard.svelte";
    import { lvLaunchpad, showDocTreeNativeMenu } from "@/libs/lv-notice-kit";
    import { watchSiYuanTheme } from "@/libs/lv-theme";
    import { emitExamEvent, onExamEvent } from "@/core/bus";
    import { openPracticeView, type ExamPluginLike } from "@/core/pluginTab";
    import type { AttemptEvent, Question } from "@/core/types";
    import { reportWindowStart, reportDateKey } from "@/core/reportWindow";
    import { localDateKeyOf } from "@/core/checkinBridge";

    let { plugin, examApp }: { plugin: ExamPluginLike; examApp?: ExamApp | null } = $props();
    let tabRoot: HTMLDivElement | undefined;
    let appOverride = $state<ExamApp | null>(null);
    const app = $derived<ExamApp | null>(appOverride ?? examApp ?? (plugin?.examApp as ExamApp | undefined) ?? null);
    const i18n = $derived(plugin?.i18n ?? {});
    const t = (k: string, fb = "", vars?: Record<string, string | number>): string => {
    let v = i18n[k] ?? fb;
    if (vars) for (const [name, value] of Object.entries(vars)) v = v.split(`{${name}}`).join(String(value));
    return v;
};
    const readLocal = (key: string): string | null => {
      try {
        return globalThis.localStorage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    };
    const writeLocal = (key: string, value: string | null) => {
      try {
        if (value == null) globalThis.localStorage?.removeItem(key);
        else globalThis.localStorage?.setItem(key, value);
      } catch { /* optional browser preference */ }
    };

    async function requireReportAiConsent(): Promise<boolean> {
      const rawEndpoint = String(plugin?.settingUtils?.get?.("aiEndpoint") ?? "");
      return ensureAiEndpointConsent(rawEndpoint, confirmDialogSync, readLocal, writeLocal, t, {
        hasPrivateKey: Boolean(resolveAiKey(plugin)),
        onBlocked: (msg) => showMessage(msg, 4600, "error"),
      });
    }

    let railOpen = $state(false);
    let reportMoreOpen = $state(false);
    let reportMoreRoot: HTMLDivElement | null = null;
    let reportDesktopMoreOpen = $state(false);
    let reportDesktopMoreRoot: HTMLDivElement | null = null;
    let menuBtn: HTMLButtonElement | null = null;
    function closeRail() { railOpen = false; menuBtn?.focus(); }

    function onTaskNav(target: "today" | "wrong" | "bank" | "marketplace" | "create" | "mock" | "report") {
      if (target === "report") return;
      if (target === "mock") return plugin.openMock?.();
      if (target === "wrong") return openPracticeView(plugin, "wrongbook");
      if (target === "marketplace") return openPracticeView(plugin, "marketplace");
      const next = target === "today" ? "entry" : target === "bank" ? "banks" : "manual";
      openPracticeView(plugin, next);
    }

    let loading = $state(true);

    let paletteOpen = $state(false);
    const paletteCommands: PaletteCommand[] = [
      { group: t("palette.actions"), icon: "rotate", label: t("report.refresh"), keywords: "refresh recompute", run: () => void refreshReport(true) },
      { group: t("palette.actions"), icon: "table", label: t("report.writeDaily"), keywords: "daily write diary", run: () => void writeDaily() },
      { group: t("palette.actions"), icon: "export", label: t("data.export"), keywords: "export data", run: () => void exportAllData() },
      { group: t("palette.tabs"), icon: "home", label: t("tab.practice"), keywords: "practice", run: () => plugin.openPractice?.() },
      { group: t("palette.tabs"), icon: "clock", label: t("tab.mock"), keywords: "mock exam", run: () => plugin.openMock?.() },
    ];    let questions = $state<any[]>([]);
    const questionMap = $derived.by(() => {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- derived 内纯派生映射（重算即生成新引用）
      const map = new Map<string, any>();
      for (const q of questions) {
        if (q && q.id) map.set(q.id, q);
      }
      return map;
    });
    let kpi = $state({ attempts: 0, accuracy: 0, eliminated: 0, streak: 0 });
    let heat = $state<{ date: string; count: number }[]>([]);
    let mastery = $state<ReturnType<typeof masteryByKp>>([]);
    let masteryTab = $state<"radar" | "list" | "roadmap">("radar");
    let clearancePlan = $state<import("@/core/knowledgeGraphPath").ClearancePlan | null>(null);
    let clearanceLoading = $state(false);
    let clearanceError = $state("");

    async function loadClearancePlan() {
      if (!app || clearanceLoading) return;
      clearanceLoading = true;
      clearanceError = "";
      try {
        clearancePlan = await app.planClearanceStudy(bankId || undefined);
      } catch (e) {
        clearanceError = sanitizeLvUserError(e);
      } finally {
        clearanceLoading = false;
      }
    }
    const radarDimensions = $derived(extractRadarDimensions(mastery, 8));
    const radarChart = $derived(buildRadarChartModel(radarDimensions, { size: 320, radius: 100 }));

    function exportRadarCsv() {
      if (!radarDimensions.length) return;
      const csv = exportRadarDimensionsCsv(radarDimensions);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `radar-dimensions-${localDateKeyOf(Date.now())}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showMessage(t("report.exportRadarCsv") + " ✓", 3000, "info");
    }
    let readinessExportBusy = $state(false);
    async function exportReadinessReport() {
      if (readinessExportBusy || !app) return;
      readinessExportBusy = true;
      try {
        const md = await app.exportReadinessReportMarkdown(bankId || undefined);
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `备考完备度体检报告-${localDateKeyOf(Date.now())}.md`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showMessage(t("u1252.ReportTab.n01", "备考完备度体检报告已导出 ✓"), 3000, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        readinessExportBusy = false;
      }
    }
    let graphGuideBusy = $state(false);
    async function exportClearanceGuide() {
      if (graphGuideBusy || !app) return;
      graphGuideBusy = true;
      try {
        const md = await app.exportClearanceStudyGuideMarkdown(bankId || undefined);
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `考点通关路径与图谱导学案-${localDateKeyOf(Date.now())}.md`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showMessage(t("u1252.ReportTab.n02", "考点通关导学案已导出 ✓"), 3000, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        graphGuideBusy = false;
      }
    }
    let badgeWallBusy = $state(false);
    async function exportBadgeWall() {
      if (badgeWallBusy || !app) return;
      badgeWallBusy = true;
      try {
        const md = await app.exportMilestoneBadgeWallMarkdown(bankId || undefined);
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `备考个人荣誉勋章墙-${localDateKeyOf(Date.now())}.md`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showMessage(t("u1252.ReportTab.n03", "荣誉勋章墙已导出 ✓"), 3000, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        badgeWallBusy = false;
      }
    }
    import { auditForgettingRisks, exportForgettingRiskMarkdown } from "@/core/forgettingRisk";
    import { buildFullReportHtml } from "@/core/fullReportHtml";

    let fullHtmlExportBusy = $state(false);
    async function exportFullHtmlReport() {
      if (fullHtmlExportBusy || !app) return;
      fullHtmlExportBusy = true;
      try {
        const banks = app.listBanks();
        const curBank = banks.find((b) => b.id === bankId) ?? banks[0];
        const curBankName = curBank?.name || "小驴考试";

        const html = buildFullReportHtml({
          bankName: curBankName,
          rangeDays,
          kpi: {
            attempts: kpi.attempts,
            accuracy: kpi.accuracy,
            streakDays: kpi.streak,
          },
          forgettingSummary: forgettingReport ? {
            criticalCount: forgettingReport.criticalCount,
            urgentKps: forgettingReport.urgentRescueKps.map((u) => ({
              kp: u.kp,
              retentionPct: u.estimatedRetentionPct,
              riskTier: u.riskTier,
            })),
          } : undefined,
          radarDimensions: radarDimensions.map((r) => ({
            label: r.label,
            score: r.score,
            fullScore: 100,
            grade: r.score >= 80 ? t("report.gradeExcellent", "优秀") : r.score >= 60 ? t("report.gradeGood", "良好") : t("report.gradeNeedsWork", "待提升"),
          })),
          weakKps: weak.slice(0, 8).map((w) => ({
            kp: w.root,
            accuracy: w.accuracy,
            total: w.total,
          })),
        });

        const win = window.open("", "_blank");
        if (win) {
          win.document.write(html);
          win.document.close();
          win.focus();
          showMessage(t("u1252.ReportTab.n04", "全景学情诊断报告已在新窗口打开 ✓"), 3000, "info");
        } else {
          const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${curBankName}-全景学情诊断报告-${localDateKeyOf(Date.now())}.html`;
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          showMessage(t("u1252.ReportTab.n05", "全景学情诊断报告已生成 ✓"), 3000, "info");
        }
      } catch (e) {
        showMessage(t("report.fullReportFailed", "生成学情报告失败：{reason}", {reason: sanitizeLvUserError(e)}), 4000, "error");
      } finally {
        fullHtmlExportBusy = false;
      }
    }

    const forgettingReport = $derived.by(() => {
      if (!questions.length) return null;
      return auditForgettingRisks(questions, reportEvents);
    });

    async function exportForgettingReport() {
      if (!forgettingReport) return;
      const md = exportForgettingRiskMarkdown(forgettingReport);
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `艾宾浩斯遗忘风险预警报告-${localDateKeyOf(Date.now())}.md`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showMessage(t("u1252.ReportTab.n06", "遗忘风险预警报告已导出 ✓"), 3000, "info");
    }

    function rescueForgettingKps() {
      if (!forgettingReport?.urgentRescueKps.length) return;
      const allQids = forgettingReport.urgentRescueKps.flatMap((k) => k.candidateQids);
      const rescueQs = questions.filter((q) => allQids.includes(q.id));
      if (!rescueQs.length) return;
      plugin.pendingPractice = rescueQs;
      plugin.pendingPracticeBankId = bankId || undefined;
      emitExamEvent("open-practice-questions", { qids: rescueQs.map((q) => q.id), bank: bankId });
      plugin.openPractice?.();
      showMessage(t("u1252.ReportTab.n07", "已筛选出 {0} 道临界遗忘考点题目，正在前往练习台抢救…").replace("{0}", String(rescueQs.length)), 3500, "info");
    }

    let weak = $state<ReturnType<typeof weakTop>>([]);
    let hours = $state<number[]>(new Array(24).fill(0));
    let mockHistory = $state<any[]>([]);
    let calib = $state<CalibrationReport | null>(null);
    let quad = $state<QuadrantReport | null>(null);
    let quadSignals = $state<string[]>([]);
    const typeByQid = new SvelteMap<string, string>();
    let reportEvents = $state<AttemptEvent[]>([]);
    const exposureNodes = $derived(exposureStats(reportEvents).nodes);
    let openActionList = $state<ActionItem[]>([]);
    let actionBusyId = $state("");
    let diagnosticsBusy = $state(false);
    let trend30 = $state<{ date: string; attempts: number; correct?: number }[]>([]);
    let errorMsg = $state("");
    let weekCmp = $state<ReturnType<typeof weekCompare> | null>(null);
    let reportBusy = $state(false);
    let reportRefreshing = $state(false);
    let reportRefreshQueued = false;
    const BANK_PREF_KEY = "lv-exam/activeBank";

    let lastDailyDocId = $state("");
    let lastOverviewDocId = $state("");
    let lastJournalDocId = $state("");
    let syncReportDocsBusy = $state(false);
    const openInSiYuan = (rootId: string, blockId?: string, opt?: any) => openSiYuanTarget(plugin, rootId, blockId, showMessage, t, opt);

    async function openNativeDocMenu(e: MouseEvent, docId?: string) {
      if (!docId) return;
      e.preventDefault();
      e.stopPropagation();
      let nbId = "";
      try {
        const rows = await app?.bridge?.sql(`SELECT box FROM blocks WHERE id = '${docId.replace(/'/g, "''")}' LIMIT 1`);
        if (rows && rows[0]?.box) nbId = String(rows[0].box);
      } catch { /* ignore */ }
      if (nbId) {
        await showDocTreeNativeMenu({ notebookId: nbId, docId, position: { x: e.clientX, y: e.clientY } });
      }
    }

    /** 每日战报写入思源日记（联动小驴复盘预留通道） */
    async function writeDaily() {
      if (!app || reportBusy) return;
      reportBusy = true;
      try {
        const banks = app.listBanks();
        if (!banks.length) throw new Error(t("guard.needBankFirst"));
        const bank = banks.find((b) => b.id === bankId) ?? banks[0];
        const docId = await app.writeDailyReport(bank.id, bank.name);
        if (docId) lastDailyDocId = docId;
        showMessage(t("report.dailyDone"), 3600, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4800, "error");
      } finally { reportBusy = false; }
    }

    /** 将《00 题库总览与考纲导航》与《03 备考行动与复盘日志》同步写入思源笔记文档 */
    async function syncReportDocsToSiYuan() {
      if (!app || syncReportDocsBusy) return;
      syncReportDocsBusy = true;
      try {
        const banks = app.listBanks();
        if (!banks.length) throw new Error(t("guard.needBankFirst"));
        const bank = banks.find((b) => b.id === bankId) ?? banks[0];
        const [ov, jr] = await Promise.all([
          app.syncBankOverviewDoc(bank.id),
          app.syncActionJournalDoc(bank.id),
        ]);
        if (ov?.docId) lastOverviewDocId = ov.docId;
        if (jr?.docId) lastJournalDocId = jr.docId;
        showMessage(t("u1252.ReportTab.n08", "已将《00 题库总览》与《03 备考行动与复盘日志》同步至思源文档 ✓"), 3600, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4800, "error");
      } finally {
        syncReportDocsBusy = false;
      }
    }

    /** 从思源《03 备考行动与复盘日志》拉取任务块勾选状态回插件 */
    async function pullDocActions() {
      if (!app || syncReportDocsBusy) return;
      syncReportDocsBusy = true;
      try {
        const res = await app.syncActionsFromDoc(bankId);
        openActionList = await app.listOpenActions();
        if (res.syncedCount > 0) {
          showMessage(t("u1252.ReportTab.n09", "已从思源文档成功同步 {0} 项已完成行动 ✓").replace("{0}", String(res.syncedCount)), 3200, "info");
        } else {
          showMessage(t("u1252.ReportTab.n10", "思源文档任务状态已是最新，无新增完成项"), 2800, "info");
        }
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        syncReportDocsBusy = false;
      }
    }

    /** 周报通知 lite：周一首次打开且有上周数据时轻提示（localStorage 防重） */
    let weeklyNudged = false;
    $effect(() => {
      if (loading || weeklyNudged || !app) return;
      const now = new Date();
      if (now.getDay() !== 1) return;
      const K = "lv-exam-weekly-nudge";
      const wk = `${now.getFullYear()}-W${Math.ceil(now.getDate() / 7)}`;
      try { if (localStorage.getItem(K) === wk) return; } catch { /* 隐私模式不阻断报告 */ }
      const d = app.derived();
      // effect 内一次性临时量（非组件状态），不转 SvelteDate
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      const lastMonday = new Date(now);
      lastMonday.setDate(now.getDate() - 7);
      const k2 = `${lastMonday.getFullYear()}-${String(lastMonday.getMonth() + 1).padStart(2, "0")}-${String(lastMonday.getDate()).padStart(2, "0")}`;
      if ([...d.days.keys()].some((k) => k.startsWith(k2.slice(0, 7)))) {
        try { localStorage.setItem(K, wk); } catch { /* 本页仍以 weeklyNudged 防重 */ }
        weeklyNudged = true;
        showMessage(t("report.weeklyNudge"), 5200, "info");
      }
    });

    /** 39-06 lite：统计日期范围（0=全部）。口径：作答量/正确率/时段/校准按范围过滤；
     *  消灭错题与连续天数为状态类指标保持全局；掌握度按题库范围（reloadBankScope） */
    let rangeDays = $state(0);
    // R54：报告按「概览 / 考点与错题 / 记录与证据」分段，降低长页滚动成本。
    let reportSection = $state<"overview" | "knowledge" | "evidence">("overview");
    /** 69-03：聚合结果 memo——追加式流水 → (rangeDays, 条数, 末位 eid) 命中即免重算。
     *  报告页每次挂载/切日期范围都调 computeReport；重开面板不再付全量聚合成本。 */
    const reportMemo = new SvelteMap<string, { kpi: typeof kpi; hours: number[]; calib: CalibrationReport | null; quad: QuadrantReport | null; quadSignals: string[]; trend30: { date: string; attempts: number }[] }>();
    function computeReport() {
      if (!app) return;
      const d = app.derived();
      const all = app.attempts.all();
      const cutoff = reportWindowStart(rangeDays);
      const events = all.filter((e) => !cutoff || e.ts >= cutoff);
      reportEvents = events;
      const last = all[all.length - 1];
      const memoKey = `${cutoff}|${all.length}|${last ? last.eid : "-"}|${typeByQid.size}`;
      const cached = reportMemo.get(memoKey);
      if (cached) {
        kpi = cached.kpi; hours = cached.hours; calib = cached.calib;
        quad = cached.quad; quadSignals = cached.quadSignals; trend30 = cached.trend30;
        return;
      }
      let attempts = 0, correct = 0;
      for (const e of events) {
        if (e.verdict === "not_attempted") continue;
        attempts++;
        if (e.verdict === "correct") correct++;
      }
      kpi = { ...kpi, attempts, accuracy: attempts ? Math.round((correct / attempts) * 100) : 0 };
      hours = hourly(events);
      calib = calibration(events);
      // 63-01：信心×结果四象限聚合（独立练习口径；typeByQid 来自各题库读回）
      quad = quadrantReport(
        events.filter((e) => e.kind === "practice"),
        (qid) => typeByQid.get(qid) ?? "",
        rangeDays,
      );
      quadSignals = quadrantSignals(quad);
      const cutoffDate = cutoff ? reportDateKey(cutoff) : "";
      trend30 = cutoff ? dailyTrend(d.days).filter((p) => p.date >= cutoffDate) : dailyTrend(d.days);
      reportMemo.set(memoKey, { kpi, hours, calib, quad, quadSignals, trend30 });
      if (reportMemo.size > 8) reportMemo.delete(reportMemo.keys().next().value as string); // FIFO 上限
    }

    // ---------- AI 报告解读（117-01 T11：只解释确定性统计，事实全部来自 report.ts 既有聚合） ----------
    let explainBusy = $state(false);
    let explainText = $state("");
    let explainError = $state("");
    let reportContextVersion = 0;
    let explainAbortCtrl: AbortController | null = null;
    let nextActionAbortCtrl: AbortController | null = null;

    function cancelReportExplain() {
      explainAbortCtrl?.abort();
      explainAbortCtrl = null;
      explainBusy = false;
    }

    function cancelNextAction() {
      nextActionAbortCtrl?.abort();
      nextActionAbortCtrl = null;
      nextActionBusy = false;
    }

    function resetAiResults() {
      reportContextVersion++;
      explainAbortCtrl?.abort();
      explainAbortCtrl = null;
      nextActionAbortCtrl?.abort();
      nextActionAbortCtrl = null;
      explainBusy = false;
      nextActionBusy = false;
      explainText = ""; explainError = "";
      nextActionText = ""; nextActionError = "";
    }

    function onRangeChange() {
      resetAiResults();
      computeReport();
    }

    function windowLabel(): string {
      return rangeDays === 1 ? t("report.rangeToday") : rangeDays === 7 ? t("report.range7") : rangeDays === 30 ? t("report.range30") : t("report.rangeAll");
    }

    async function runReportExplain() {
      if (!app || explainBusy || loading || reportRefreshing || scopeLoading) return;
      if (!app.kernelOnline) { explainError = t("state.offlineHint"); return; }
      if (!(await requireReportAiConsent())) return;
      explainBusy = true; explainError = ""; explainText = "";
      const requestedVersion = reportContextVersion;
      const ctrl = new AbortController();
      explainAbortCtrl = ctrl;
      try {
        const { createAiChannel } = await import("@/ui/practice/services/aiWorkflowService");
        const { buildReportExplainMessages } = await import("@/ai/reportExplain");
        const { AiTaskRunner } = await import("@/ai/task");
        const endpoint = String(plugin?.settingUtils?.get?.("aiEndpoint") ?? "");
        const key = resolveAiKey(plugin);
        const model = String(plugin?.settingUtils?.get?.("aiModel") ?? "gpt-4o-mini");
        const ch = await createAiChannel(app.bridge as any, { endpoint, apiKey: key, model }, "考试");
        const cutoff = reportWindowStart(rangeDays);
        const events = reportEvents;
        let attempts = 0, correct = 0;
        for (const e of events) {
          if (e.verdict === "not_attempted") continue;
          attempts++;
          if (e.verdict === "correct") correct++;
        }
        const cutoffDate = cutoff ? reportDateKey(cutoff) : "";
        const facts: import("@/ai/reportExplain").ReportFactsInput = {
          windowLabel: windowLabel(),
          attempts,
          correct,
          accuracy: attempts ? Math.round((correct / attempts) * 100) : null,
          trend: cutoff ? dailyTrend(app.derived().days).filter((p) => p.date >= cutoffDate) : dailyTrend(app.derived().days),
          calibration: calibration(events),
          exposure: exposureStats(events),
          delayed: delayedRecall(events),
          weakKp: weak.slice(0, 3).map((w) => ({ kp: w.root, accuracy: w.accuracy, attempts: w.total })),
        };
        const messages = buildReportExplainMessages(facts);
        const reqCtx: import("@/ai/task").AiTaskContext = {
          templateId: "report.explain",
          templateVersion: 1,
          qid: "", // 聚合统计任务：无单题身份
          questionRevision: "",
          learnerAnswer: null,
          submitted: true, // 报告=事后解读（揭示闸门天然满足）
          mode: "report",
          sessionId: "",
        };
        const env = await new AiTaskRunner(ch).run(reqCtx, messages, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (env.status === "ok" && env.data.text) void app.recordAiUsage(ch.id, env.tokens, 1).catch(() => undefined);
        if (requestedVersion !== reportContextVersion) {
          showMessage(t("report.aiScopeChanged", "统计范围已变化，本次 AI 结果未应用，请基于当前范围重新生成。"), 3400, "info");
          return;
        }
        if (env.status === "ok" && env.data.text && !env.offlineDraft) {
          explainText = env.data.text;
        } else {
          explainError = env.offlineDraft ? t("ai.offlineDraftUnavailable") : formatEnvStatusLine(env, t);
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (requestedVersion === reportContextVersion) explainError = appendAiFailureGuidance(sanitizeLvUserError(e));
      } finally {
        if (explainAbortCtrl === ctrl) explainAbortCtrl = null;
        explainBusy = false;
      }
    }

    // ---------- AI 下一行动（117-02：容量+开放行动+弱项+错题在册 → 2-3 条任务建议） ----------
    let nextActionBusy = $state(false);
    let nextActionText = $state("");
    let nextActionError = $state("");

    async function runNextAction() {
      if (!app || nextActionBusy || loading || reportRefreshing || scopeLoading) return;
      if (!app.kernelOnline) { nextActionError = t("state.offlineHint"); return; }
      if (!(await requireReportAiConsent())) return;
      nextActionBusy = true; nextActionError = ""; nextActionText = "";
      const requestedVersion = reportContextVersion;
      const ctrl = new AbortController();
      nextActionAbortCtrl = ctrl;
      try {
        const { createAiChannel } = await import("@/ui/practice/services/aiWorkflowService");
        const { buildNextActionMessages } = await import("@/ai/nextAction");
        const { AiTaskRunner } = await import("@/ai/task");
        const { estimatePlanMinutes, avgMsByType } = await import("@/core/timeBudget");
        const endpoint = String(plugin?.settingUtils?.get?.("aiEndpoint") ?? "");
        const key = resolveAiKey(plugin);
        const model = String(plugin?.settingUtils?.get?.("aiModel") ?? "gpt-4o-mini");
        const ch = await createAiChannel(app.bridge as any, { endpoint, apiKey: key, model }, "考试");
        // 容量口径：错题重练队列前 10 题（53-01 估算；入口页今日计划不在此上下文，如实标注口径）
        const wrongItems = app.wrongItems();
        let redoQueue: Question[] = [];
        const scopeBank = bankId || app.listBanks()[0]?.id || "";
        if (wrongItems.length && scopeBank) {
          const qs = await app.listQuestions(scopeBank);
          const byId = new Map(qs.map((q: Question) => [q.id, q]));
          redoQueue = wrongItems.map((w) => byId.get(w.qid)).filter((q): q is Question => Boolean(q)).slice(0, 10);
        }
        const typeOf = new Map(redoQueue.map((q) => [q.id, q.type] as const));
        const est = redoQueue.length
          ? estimatePlanMinutes(redoQueue, avgMsByType(app.attempts.all(), (qid) => typeOf.get(qid)))
          : null;
        const openActions = await app.listOpenActions();
        const events = reportEvents;
        let attempts = 0, correct = 0;
        for (const e of events) {
          if (e.verdict === "not_attempted") continue;
          attempts++;
          if (e.verdict === "correct") correct++;
        }
        const now = Date.now();
        const facts: import("@/ai/nextAction").NextActionFactsInput = {
          windowLabel: windowLabel(),
          capacity: est ? { minutes: est.minutes, low: est.low, high: est.high, sourced: est.sourced } : null,
          capacityScope: "错题重练队列前 10 题（非入口页今日计划）",
          openActions: openActions.slice(0, 8).map((a) => ({
            detail: a.detail,
            kind: a.kind,
            ageDays: Math.max(0, Math.floor((now - a.createdAt) / 86_400_000)),
          })),
          weakKp: weak.slice(0, 3).map((w) => ({ kp: w.root, accuracy: w.accuracy, attempts: w.total })),
          wrongInBook: wrongItems.length,
          recentAttempts: attempts,
          recentAccuracy: attempts ? Math.round((correct / attempts) * 100) : null,
        };
        const messages = buildNextActionMessages(facts);
        if (ctrl.signal.aborted || requestedVersion !== reportContextVersion) return;
        const reqCtx: import("@/ai/task").AiTaskContext = {
          templateId: "plan.nextaction",
          templateVersion: 1,
          qid: "",
          questionRevision: "",
          learnerAnswer: null,
          submitted: true,
          mode: "report",
          sessionId: "",
        };
        const env = await new AiTaskRunner(ch).run(reqCtx, messages, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (env.status === "ok" && env.data.text) void app.recordAiUsage(ch.id, env.tokens, 1).catch(() => undefined);
        if (requestedVersion !== reportContextVersion) {
          showMessage(t("report.aiScopeChanged", "统计范围已变化，本次 AI 结果未应用，请基于当前范围重新生成。"), 3400, "info");
          return;
        }
        if (env.status === "ok" && env.data.text && !env.offlineDraft) {
          nextActionText = env.data.text;
        } else {
          nextActionError = env.offlineDraft ? t("ai.offlineDraftUnavailable") : formatEnvStatusLine(env, t);
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (requestedVersion === reportContextVersion) nextActionError = appendAiFailureGuidance(sanitizeLvUserError(e));
      } finally {
        if (nextActionAbortCtrl === ctrl) nextActionAbortCtrl = null;
        nextActionBusy = false;
      }
    }

    // ---------- 题库范围（39-06/U21 lite）：掌握度/薄弱/下钻按所选题库聚合；KPI/热力图为全局口径 ----------
    let bankOptions = $state<{ id: string; name: string }[]>([]);
    let bankId = $state("");
    /** 侧栏项目卡与当前报告题库范围保持一致。 */
    const railBankName = $derived(bankOptions.find((b) => b.id === bankId)?.name || t("guard.title"));
    let scopeLoading = $state(false);
    let scopeError = $state("");

    /** 重新读取报告依赖的数据，保证从练习/模考返回后报告不会停留在旧快照。 */
    async function refreshReport(showFeedback = false) {
      if (!app) return;
      if (reportRefreshing) {
        if (!showFeedback) reportRefreshQueued = true;
        return;
      }
      reportRefreshing = true;
      resetAiResults();
      errorMsg = "";
      try {
        if (!app.tier2Ready && typeof app.ensureTier2Loaded === "function") {
          await app.ensureTier2Loaded().catch(() => undefined);
        }
        const d = app.derived();
        const { streak } = await import("@/core/replayer");
        bankOptions = app.listBanks();
        if (!bankOptions.some((b) => b.id === bankId)) {
          let rememberedBank = "";
          try { rememberedBank = localStorage.getItem(BANK_PREF_KEY) ?? ""; } catch { /* 隐私模式 */ }
          bankId = bankOptions.some((b) => b.id === rememberedBank) ? rememberedBank : bankOptions[0]?.id ?? "";
        }
        weekCmp = weekCompare(weeklyAggregates(d.days, new Date(), 2));
        kpi = { attempts: 0, accuracy: 0, eliminated: [...d.wrongbook.values()].filter((w) => w.status === "eliminated").length, streak: streak(d) };
        reportMemo.clear();
        computeReport();
        heat = heatmap(d.days);
        // 并行加载行动项、模考记录、各题库题型映射与当前题库范围，消减串行等待
        const actionsTask = (async () => {
          if (app.kernelOnline && bankId) {
            try { await app.syncActionsFromDoc(bankId); } catch { /* 静默容错 */ }
          }
          return await app.listOpenActions().catch(() => [] as typeof openActionList);
        })();

        const fetchBankQuestionsBounded = async (items: typeof bankOptions, concurrency = 4) => {
          const out: Array<{ bankId: string; questions: Question[] }> = new Array(items.length);
          let cursor = 0;
          const workerCount = Math.max(1, Math.min(concurrency, items.length));
          const runWorker = async () => {
            while (cursor < items.length) {
              const i = cursor++;
              const b = items[i];
              const qs = await app.listQuestions(b.id).catch(() => [] as Question[]);
              out[i] = { bankId: b.id, questions: qs };
            }
          };
          await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
          return out;
        };

        const [actions, mocks, bankQuestionLists] = await Promise.all([
          actionsTask,
          app.listMockResults().catch(() => [] as typeof mockHistory),
          fetchBankQuestionsBounded(bankOptions, 4),
        ]);

        openActionList = actions;
        mockHistory = mocks;
        typeByQid.clear();
        for (const item of bankQuestionLists) {
          for (const q of item.questions) typeByQid.set(q.id, q.type);
        }
        // 直接复用并发预取的当前题库题目，避免二次串行发起 RPC 查询
        const currentBankItem = bankQuestionLists.find((b) => b.bankId === bankId);
        if (currentBankItem) {
          questions = currentBankItem.questions;
          mastery = masteryByKp(questions, d.byQuestion, app.attempts.all());
          weak = weakTop(mastery);
          scopeLoading = false;
        } else {
          await reloadBankScope(d);
        }
        computeReport();
        if (masteryTab === "roadmap") {
          void loadClearancePlan();
        }
        if (showFeedback) showMessage(t("report.refreshDone"), 2600, "info");
      } catch (e) {
        errorMsg = sanitizeLvUserError(e);
      } finally {
        reportRefreshing = false;
        if (reportRefreshQueued) {
          reportRefreshQueued = false;
          void refreshReport(false);
        }
      }
    }

    onMount(() => {
      const refreshAfterChange = () => void refreshReport(false);
      const initReport = () => {
        if (!app) return;
        errorMsg = "";
        void refreshReport(false).finally(() => { loading = false; });
      };
      if (app) initReport();
      else loading = true;

      const offs = [
        ...(tabRoot ? [watchSiYuanTheme(tabRoot)] : []),
        onExamEvent("app-ready", () => {
          appOverride = plugin?.examApp ?? null;
          if (appOverride) initReport();
        }),
        onExamEvent("session-ended", refreshAfterChange),
        onExamEvent("wrongbook-changed", refreshAfterChange),
        onExamEvent<{ bank: string }>("bank-changed", (event) => {
          resetAiResults();
          bankId = event.payload.bank;
          refreshAfterChange();
        }),
      ];
      return () => offs.forEach((off) => off());
    });

    async function reloadBankScope(d = app?.derived()) {
      const requestedVersion = ++scopeReadVersion;
      const targetBankId = bankId;
      if (!app || !d || !bankId) {
        questions = []; mastery = []; weak = []; scopeError = ""; scopeLoading = false;
        return;
      }
      scopeLoading = true;
      scopeError = "";
      try {
        const loaded = await app.listQuestions(targetBankId);
        if (requestedVersion !== scopeReadVersion || targetBankId !== bankId) return;
        questions = loaded;
        mastery = masteryByKp(questions, d.byQuestion, app.attempts.all());
        weak = weakTop(mastery);
      } catch (e) {
        if (requestedVersion !== scopeReadVersion || targetBankId !== bankId) return;
        questions = [];
        mastery = [];
        weak = [];
        scopeError = sanitizeLvUserError(e);
      } finally { if (requestedVersion === scopeReadVersion) scopeLoading = false; }
    }
    let scopeReadVersion = 0;

    async function onBankChange() {
      resetAiResults();
      writeLocal(BANK_PREF_KEY, bankId || null);
      await reloadBankScope();
      if (masteryTab === "roadmap") {
        void loadClearancePlan();
      }
    }

    /** 薄弱考点下钻：打开对应题库并带入考点搜索，先核对题目再决定如何练习。 */
    function drillWeak(root: string) {
      if (!app) return;
      const picked = questions.filter((q) => q.type !== "material" && q.kp?.split("/")[0] === root);
      if (!picked.length) { showMessage(t("state.emptyBank"), 3000, "error"); return; }
      writeLocal(BANK_PREF_KEY, bankId);
      openPracticeView(plugin, "browse", { bankId, search: root });
    }

    /** 薄弱考点一键攻坚：直接以该薄弱考点题目开启专项练习会话 */
    function startWeakDrill(root: string) {
      if (!app || !bankId) return;
      const picked = questions.filter((q) => q.type !== "material" && q.kp?.split("/")[0] === root);
      if (!picked.length) { showMessage(t("state.emptyBank"), 3000, "error"); return; }
      if (plugin) {
        plugin.pendingPractice = picked;
        plugin.pendingPracticeBankId = bankId;
      }
      emitExamEvent("open-practice-questions", { qids: picked.map((q) => q.id), bank: bankId });
      plugin.openPractice?.();
    }

    let weakHandbookBusy = $state(false);
    async function exportWeakKnowledgeHandbook() {
      if (!app || weakHandbookBusy || !weak.length) return;
      weakHandbookBusy = true;
      try {
        const top5 = weak.slice(0, 5);
        const topKps = top5.map((w) => w.root);
        const weakQuestions = questions.filter(
          (q) => q.kp && topKps.some((kp) => q.kp === kp || q.kp?.startsWith(kp + "/")),
        );
        if (!weakQuestions.length) {
          showMessage(t("u1252.ReportTab.n11", "当前薄弱考点下暂无题库试题"), 3000, "info");
          return;
        }
        const title = `薄弱专题手册 · ${topKps.slice(0, 3).join("、")}${topKps.length > 3 ? "等" : ""}（${weakQuestions.length}题）`;
        const res = await app.saveQuestionsToSiyuanDoc(title, weakQuestions, {
          bankId,
          isMock: false,
        });
        showMessage(t("u1252.ReportTab.n12", "已成功生成思源《{0}》专题手册文档！✓").replace("{0}", res.title), 3500, "info");
      } catch (e) {
        showMessage(t("u1252.ReportTab.n13", "生成手册失败：{0}").replace("{0}", sanitizeLvUserError(e)), 4000, "error");
      } finally {
        weakHandbookBusy = false;
      }
    }

    /** 下一行动（U15 lite）：完成=用户确认（最小证据）；取消保留记录可回看 */
    async function finishAction(id: string) {
      if (!app || actionBusyId) return;
      actionBusyId = id;
      try {
        await app.completeAction(id);
        openActionList = openActionList.filter((item) => item.id !== id);
        showMessage(t("action.completed", "行动已完成"), 2600, "info");
        try { openActionList = await app.listOpenActions(); }
        catch (e) { showMessage(t("action.refreshFailed", "行动已更新，但列表刷新失败。请重新打开报告查看。") + ` ${sanitizeLvUserError(e)}`, 4800, "error"); }
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { actionBusyId = ""; }
    }
    async function dropAction(id: string) {
      if (!app || actionBusyId) return;
      actionBusyId = id;
      try {
        const { confirmDialogSync } = await import("../../libs/dialog");
        if (!(await confirmDialogSync({
          title: t("action.dismissTitle", "取消这项行动？"),
          content: t("action.dismissConfirm", "这会将行动标记为已取消并从待办列表移除；记录仍可在历史中查看。"),
        }))) return;
        await app.cancelAction(id);
        openActionList = openActionList.filter((item) => item.id !== id);
        showMessage(t("action.dismissed", "行动已取消，记录仍保留"), 2600, "info");
        try { openActionList = await app.listOpenActions(); }
        catch (e) { showMessage(t("action.refreshFailed", "行动已更新，但列表刷新失败。请重新打开报告查看。") + ` ${sanitizeLvUserError(e)}`, 4800, "error"); }
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { actionBusyId = ""; }
    }

    /** 行动重练只启动题目；完成作答后由用户确认完成，不把打开题目当作已完成。 */
    async function redoAction(a: ActionItem) {
      if (!app || !a.qid || actionBusyId) return;
      actionBusyId = a.id;
      try {
      let q = questionMap.get(a.qid);
      let targetBankId = bankId;
      // 行动记录跨题库保存；当前选中的题库没有该题时，自动定位到包含它的题库。
      if (!q) {
        for (const bank of app.listBanks()) {
          try {
            const candidate = (await app.listQuestions(bank.id)).find((x) => x.id === a.qid);
            if (candidate) { q = candidate; targetBankId = bank.id; break; }
          } catch { /* 继续查找其他题库 */ }
        }
      }
      if (!q) { showMessage(t("action.redoMissing"), 3400, "info"); return; }
        await app.startSession([q], "wrong", targetBankId || undefined);
        // 练习台已挂载时通过总线同步其本地会话引用；未挂载时 pending 字段由首次挂载消费。
        if (plugin) {
          plugin.pendingPractice = [q];
          plugin.pendingPracticeBankId = targetBankId;
        }
        emitExamEvent("open-practice-questions", { qids: [q.id], bank: targetBankId });
        plugin.openPractice?.();
        showMessage(t("action.redoStarted", "已进入重练。完成作答后回到报告确认完成；仅打开题目不会结清行动。"), 3600, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally {
        actionBusyId = "";
      }
    }

    /** 诊断信息导出（7A/46-06 lite）：脱敏 JSON → 剪贴板；不含题干/key/路径/个人内容 */
    async function exportDiagnostics() {
      if (!app || diagnosticsBusy) return;
      diagnosticsBusy = true;
      try {
        const d = app.derived();
        const usage = await app.aiUsage();
        const storageRows = await app.storageUsage();
        const audit = app.auditData(new Set()); // 无已知 qid 集 → 孤儿项跳过（诊断口径保守）
        const bundle = {
          app: "siyuan-exam",
          exportedAt: new Date().toISOString(),
          kernelOnline: app.kernelOnline,
          probe: app.probeMessage,
          banks: app.listBanks().length,
          attempts: app.attempts.all().length,
          wrongbookActive: app.wrongItems().length,
          clockAnomalies: d.clockAnomalies,
          skippedEvents: d.skipped,
          mockResults: (await app.listMockResults()).length,
          openActions: (await app.listOpenActions()).length,
          aiUsage: usage,
          saveStates: app.saves.all().map((r) => ({ key: r.key, state: r.state })),
          // 46-06/69-06 扩展（四三批）：存储占用与数据体检摘要（脱敏，仅计数）
          storageKB: Math.round(storageRows.reduce((s, r) => s + r.bytes, 0) / 1024),
          dataAudit: {
            events: audit.events,
            duplicateEids: audit.duplicateEids,
            badEvents: audit.badEvents,
            futureEvents: audit.futureEvents,
          },
        };
        if (await safeCopyText(JSON.stringify(bundle, null, 2), tabRoot?.ownerDocument)) {
          showMessage(t("diag.copied"), 3800, "info");
        } else {
          showMessage(t("mock.summaryCopyFailed", "复制失败，请重试"), 3800, "error");
        }
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { diagnosticsBusy = false; }
    }

    // ---------- 存储占用 / 数据体检 / 数据出库（69-01/69-06/58-01 lite，三十批） ----------
    let storageRows = $state<{ key: string; bytes: number; present: boolean; error?: string }[]>([]);
    let storageOpen = $state(false);
    let storageBusy = $state(false);
    let storageError = $state("");
    const storageTotalKb = $derived(Math.round(storageRows.reduce((s, r) => s + r.bytes, 0) / 1024));
    async function loadStorage() {
      if (!app || storageBusy) return;
      storageBusy = true;
      storageError = "";
      try {
        storageRows = await app.storageUsage();
      } catch (e) {
        storageError = sanitizeLvUserError(e);
        showMessage(storageError, 4200, "error");
      } finally { storageBusy = false; }
    }
    async function toggleStorage() {
      if (storageBusy) return;
      storageOpen = !storageOpen;
      if (!storageOpen || !app) return;
      await loadStorage();
    }

    let auditResult = $state<import("@/core/dataAudit").DataAuditReport | null>(null);
    let auditBusy = $state(false);
    let auditError = $state("");
    let auditSkippedBanks = $state(0);
    async function runDataAudit() {
      if (!app || auditBusy) return;
      auditBusy = true;
      auditResult = null;
      auditError = "";
      auditSkippedBanks = 0;
      try {
        // 孤儿检测口径：当前所有已加载题库的题目 id（跨库扫描；空题库=跳过孤儿项）
        // eslint-disable-next-line svelte/prefer-svelte-reactivity -- 函数内累加器（非组件状态）
        const known = new Set<string>();
        for (const b of app.listBanks()) {
          try {
            for (const q of await app.listQuestions(b.id)) known.add(q.id);
          } catch { auditSkippedBanks++; }
        }
        auditResult = app.auditData(known);
      } catch (e) {
        auditError = sanitizeLvUserError(e);
        showMessage(auditError, 4200, "error");
      } finally { auditBusy = false; }
    }

    let exportBusy = $state(false);
    async function exportAllData() {
      if (!app || exportBusy) return;
      exportBusy = true;
      try {
        const json = await app.exportAllData();
        const blob = new Blob([json], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `小驴考试-数据出库 ${localDateKeyOf(Date.now())}.json`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showMessage(t("data.exportDone"), 3200, "info");
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { exportBusy = false; }
    }

    let vaultBackupBusy = $state(false);
    async function runVaultBackupNow() {
      if (vaultBackupBusy) return;
      vaultBackupBusy = true;
      try {
        const res = (await lvSnapshotVault.runBackupNow("siyuan-exam", { force: true })) as
          | { ok?: boolean; skipped?: boolean; reason?: string; error?: string; recordCount?: number }
          | undefined;
        if (res?.ok) {
          showMessage(t("u1252.ReportTab.n14", "已备份小驴考试快照到跨机容灾中心（{0} 条记录）✓").replace("{0}", String(res.recordCount ?? 0)), 3200, "info");
        } else {
          showMessage(res?.error || res?.reason || t("u1252.ReportTab.n15", "当前暂无可备份的数据记录或已跳过"), 3400, res?.error ? "error" : "info");
        }
      } catch (e) {
        showMessage(t("u1252.ReportTab.n16", "跨机容灾备份失败：{0}").replace("{0}", sanitizeLvUserError(e)), 4200, "error");
      } finally {
        vaultBackupBusy = false;
      }
    }

    function openVaultRestoreWizard() {
      void lvSnapshotVault.openRestoreWizardDialog().catch((e) => {
        showMessage(t("u1252.ReportTab.n17", "打开跨机恢复向导失败：{0}").replace("{0}", sanitizeLvUserError(e)), 4200, "error");
      });
    }

    /** 清除插件数据（58-03 lite）：双确认 → 逐键置空 → 逐对象回执。
     *  范围：题库注册表/流水/错题处置/错因/行动/模考记录/AI 队列/映射/视图/草稿等插件存储；
     *  不动：思源笔记本与题目块本体、AI Key（宿主密钥库）、已外发数据（无法撤回）。 */
    let purgeReceipts = $state<{ key: string; ok: boolean }[]>([]);
    let purgeBusy = $state(false);
    async function purgeAllData() {
      if (!app || purgeBusy) return;
      purgeBusy = true;
      try {
        const { confirmDialogSync } = await import("../../libs/dialog");
        if (!(await confirmDialogSync({ title: t("data.purgeTitle"), content: t("data.purgeScope") }))) return;
        // 第二次确认：不可撤销（建议先「数据出库」备份）。忙碌锁同时覆盖确认阶段。
        if (!(await confirmDialogSync({ title: t("data.purgeTitle"), content: t("data.purgeFinal") }))) return;
        purgeReceipts = await app.purgeAllData();
        const failed = purgeReceipts.filter((r) => !r.ok).length;
        showMessage(failed ? t("data.purgePartial").replace("{f}", String(failed)) : t("data.purgeDone"), 5600, failed ? "error" : "info");
        await refreshReport(false);
      } catch (e) {
        showMessage(sanitizeLvUserError(e), 4200, "error");
      } finally { purgeBusy = false; }
    }

    const heatColor = (n: number) => (n === 0 ? "" : n < 5 ? "l1" : n < 15 ? "l2" : n < 30 ? "l3" : "l4");
    let heatGridEl: HTMLDivElement | null = $state(null);
    let heatRovingIndex = $state(-1);
    const heatStartPad = $derived.by(() => {
      if (!heat.length) return 0;
      const d = new Date(`${heat[0].date}T00:00:00`);
      return Number.isNaN(d.getTime()) ? 0 : (d.getDay() + 6) % 7;
    });
    const heatWeeks = $derived(Math.max(1, Math.ceil((heat.length + heatStartPad) / 7)));
    const heatActiveDays = $derived(heat.filter((c) => c.count > 0).length);
    const heatTotalCount = $derived(heat.reduce((sum, c) => sum + c.count, 0));
    const heatWeekdayLabels = $derived(t("report.heatWeekdays", "一,,三,,五,,日").split(",").map((s) => s.trim()));
    const heatMonthMarkers = $derived.by(() => {
      const out: { col: number; label: string }[] = [];
      if (!heat.length) return out;
      const labels = t("report.heatMonths", "1月,2月,3月,4月,5月,6月,7月,8月,9月,10月,11月,12月").split(",");
      let lastMonth = "";
      let lastCol = -4;
      for (let i = 0; i < heat.length; i++) {
        const ym = heat[i].date.slice(0, 7);
        const col = Math.floor((i + heatStartPad) / 7);
        if (ym !== lastMonth) {
          lastMonth = ym;
          const dom = Number(heat[i].date.slice(8, 10));
          if (col === 0 && dom > 15 && heat.length > 35) continue;
          const m = Number(heat[i].date.slice(5, 7));
          if (m >= 1 && m <= 12 && col - lastCol >= 3) {
            out.push({ col, label: (labels[m - 1] || `${m}月`).trim() });
            lastCol = col;
          }
        }
      }
      return out;
    });
    const heatFocusText = $derived.by(() => {
      if (heatRovingIndex < 0 || heatRovingIndex >= heat.length) return "";
      const c = heat[heatRovingIndex];
      return t("report.heatCellAria", "{date}：作答 {count} 题", { date: c.date, count: c.count });
    });
    $effect(() => {
      if (heat.length === 0) heatRovingIndex = -1;
      else if (heatRovingIndex < 0 || heatRovingIndex >= heat.length) heatRovingIndex = heat.length - 1;
    });
    function onHeatKeydown(e: KeyboardEvent) {
      if (!heat.length) return;
      const cur = heatRovingIndex >= 0 ? heatRovingIndex : heat.length - 1;
      let next: number;
      if (e.key === "ArrowRight") next = cur + 7;
      else if (e.key === "ArrowLeft") next = cur - 7;
      else if (e.key === "ArrowDown") next = cur + 1;
      else if (e.key === "ArrowUp") next = cur - 1;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = heat.length - 1;
      else return;
      e.preventDefault();
      e.stopPropagation();
      next = Math.max(0, Math.min(heat.length - 1, next));
      heatRovingIndex = next;
      heatGridEl?.querySelector<HTMLButtonElement>(`[data-heat-idx="${next}"]`)?.focus();
    }
    const maxHour = $derived(Math.max(1, ...hours));
    const hoursSvg = $derived(hours.map((n, i) => `${(i / 23) * 300},${40 - Math.round((n / maxHour) * 36)}`).join(" "));
    let trendGrain = $state<"day" | "week" | "month">("day");
    const displayedTrend = $derived.by(() => {
      if (!app) return trend30;
      const derivedDays = app.derived().days;
      if (trendGrain === "week") return weeklyTrend(derivedDays);
      if (trendGrain === "month") return monthlyTrend(derivedDays);
      return trend30;
    });

    const maxTrend = $derived(Math.max(1, ...displayedTrend.map((p) => p.attempts)));
    const trendSpan = $derived(Math.max(1, displayedTrend.length - 1));
    /** 55-04 lite：正确率折线点——有作答日连成段（0 题日以 null 断开），比例尺 0-100% 对满高（viewBox 600×90） */
    const trendAccLines = $derived.by(() => {
      const lines: string[] = [];
      let points: string[] = [];
      for (const [i, p] of displayedTrend.entries()) {
        if (p.attempts > 0) points.push(`${(i / trendSpan) * 600},${86 - Math.round(((p.correct ?? 0) / p.attempts) * 78)}`);
        else if (points.length) { lines.push(points.join(" ")); points = []; }
      }
      if (points.length) lines.push(points.join(" "));
      return lines;
    });

    /** v6 图表质感：题量面积多边形（渐变填充）与最后一个有作答日的末点坐标 */
    const trendArea = $derived.by(() => {
      const pts = displayedTrend
        .map((p, i) => `${(i / trendSpan) * 600},${86 - Math.round((p.attempts / maxTrend) * 78)}`)
        .filter(Boolean);
      if (!pts.length) return "";
      const lastX = pts[pts.length - 1].split(",")[0];
      return `0,88 ${pts.join(" ")} ${lastX},88`;
    });
    const trendLastDot = $derived.by(() => {
      for (let i = displayedTrend.length - 1; i >= 0; i--) {
        if (displayedTrend[i].attempts > 0) return { x: (i / trendSpan) * 600, y: 86 - Math.round((displayedTrend[i].attempts / maxTrend) * 78) };
      }
      return null;
    });

    // 44-02 lite：确定-错 下钻（展开时从流水实时取，随报告数据同源）
    let cwOpen = $state(false);
    let caOpen = $state(false);
    const caList = $derived(changedAnswerList(reportEvents));
    let expOpen = $state(false);
    const expList = $derived(expOpen ? recentExposureList(reportEvents, 7 * 86_400_000, Date.now()) : []);
    const cwList = $derived(cwOpen ? confidentWrongList(reportEvents) : []);
    // 44-02 lite 对偶：不确定-对 下钻
    let ucOpen = $state(false);
    const ucList = $derived(ucOpen ? uncertainCorrectList(reportEvents) : []);
    // 39-08 lite：延迟独立回忆（错后隔日首次作答；随日期范围联动）
    const recall = $derived(delayedRecall(reportEvents));
    // 52-02/114-01 呈现端：独立/受助/先回忆三口径（随日期范围联动）
    const exposure = $derived(exposureStats(reportEvents));

    // 45-08：图表数据表展开态（单选一个卡）+ CSV 下载（与 SVG 同一数据快照）
    let tableOpen = $state<"trend" | "heat" | "hourly" | "mockhist" | "">("");
    function downloadChartCsv(csv: string, name: string) {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `小驴考试-报告-${name}-${localDateKeyOf(Date.now())}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
</script>

<svelte:window
  onclick={(e) => {
    if (reportMoreOpen && reportMoreRoot && !reportMoreRoot.contains(e.target as Node)) reportMoreOpen = false;
    if (reportDesktopMoreOpen && reportDesktopMoreRoot && !reportDesktopMoreRoot.contains(e.target as Node)) reportDesktopMoreOpen = false;
  }}
  onkeydown={(e) => {
    if (e.defaultPrevented || isImeComposing(e)) return;
    if (reportMoreOpen && e.key === "Escape") { e.stopPropagation(); reportMoreOpen = false; }
    if (reportDesktopMoreOpen && e.key === "Escape") { e.stopPropagation(); reportDesktopMoreOpen = false; }
  }}
/>

<div class="fn__flex-1 lv-exam-tab" bind:this={tabRoot}>
  <div class="block__icons lv-report-topbar">
    <button class="lv-menu-btn" aria-label={t("menu.open")} aria-expanded={railOpen} bind:this={menuBtn} onclick={() => railOpen = true}><Icon name="menu" size={16} /></button>
    <div class="lv-crumbs">
      <span class="lv-crumb">{railBankName}</span>
      <span class="lv-crumb-sep" aria-hidden="true">/</span>
      <span class="lv-crumb-current">{t("tab.report")}</span>
    </div>
    {#if app}<SaveStatus gate={app.saves} {t} />{/if}
    <div class="lv-row lv-report-picker-group" style="margin:0;gap:6px;align-items:center">
      <!-- 39-06 lite：统计日期范围（消灭错题/连续天数为状态类指标保持全局） -->
      <select class="lv-select lv-range-select" bind:value={rangeDays} onchange={onRangeChange} disabled={loading || reportRefreshing} title={t("report.rangeTip")} aria-label={t("report.rangeTip")}>
        <option value={0}>{t("report.rangeAll")}</option>
        <option value={1}>{t("report.rangeToday")}</option>
        <option value={7}>{t("report.range7")}</option>
        <option value={30}>{t("report.range30")}</option>
      </select>
      {#if bankOptions.length > 1}
        <select class="lv-select" style="max-width:200px" bind:value={bankId} disabled={scopeLoading || reportRefreshing} onchange={onBankChange} aria-label="选择题库范围">
          {#each bankOptions as b, _i (_i)}<option value={b.id}>{b.name}</option>{/each}
        </select>
        <span class="lv-muted lv-scope-hint" style="font-size:var(--lv-font-size-caption)">{t("report.scopeHint")}</span>
      {/if}
      <!-- 69-04 lite：陈旧态显式控制——流水可能在报告打开期间新增，强制刷新清 memo 重算 -->
      <button class="lv-btn sm lv-btn--ghost" disabled={!app || reportRefreshing} aria-busy={reportRefreshing} aria-label={reportRefreshing ? `${t("report.refresh")}…：${t("report.refreshTip")}` : `${t("report.refresh")}：${t("report.refreshTip")}`} onclick={() => void refreshReport(true)} title={t("report.refreshTip")}>
        <Icon name="rotate" size={14} /> <span class="lv-topbar-btn-label">{reportRefreshing ? `${t("report.refresh")}…` : t("report.refresh")}</span>
      </button>
    </div>
    <span class="fn__flex-1 lv-topbar-spacer"></span>
    <button class="lv-btn lv-btn--ghost sm lv-palette-btn" onclick={() => paletteOpen = true} title="Ctrl / ⌘ K">
      <Icon name="search" size={13} /> <span class="lv-palette-label">{t("palette.open")}</span> <span class="lv-kbd">⌘K</span>
    </button>
    <div class="lv-row lv-report-desktop-actions" style="margin:0;gap:6px;align-items:center;flex-wrap:nowrap">
      <!-- 117-01 T11 / 117-02：AI 解读与 AI 下一行动（按当前统计范围；只解释/建议，不重算不虚构） -->
      <button class="lv-btn sm" onclick={() => void runReportExplain()} disabled={!app || loading || reportRefreshing || scopeLoading || explainBusy} aria-busy={explainBusy}>
        <Icon name="sparkles" size={13} /> {explainBusy ? "…" : t("reportExplain.ask")}
      </button>
      <button class="lv-btn sm" onclick={() => void runNextAction()} disabled={!app || loading || reportRefreshing || scopeLoading || nextActionBusy} aria-busy={nextActionBusy}>
        <Icon name="target" size={13} /> {nextActionBusy ? "…" : t("nextAction.ask")}
      </button>
      <button class="lv-btn sm lv-btn--primary" onclick={exportFullHtmlReport} disabled={fullHtmlExportBusy} aria-busy={fullHtmlExportBusy} title={t("report.fullReportTip", "一键导出全景学情诊断 HTML 报告（可免网直接打印成 A4 PDF）")}>
        <Icon name="file" size={13} /> {fullHtmlExportBusy ? "导出中…" : t("report.fullHtmlReport")}
      </button>
      <div class="lv-more" bind:this={reportDesktopMoreRoot}>
        <button type="button" class="lv-btn sm lv-btn--ghost" aria-haspopup="menu" aria-expanded={reportDesktopMoreOpen} onclick={() => (reportDesktopMoreOpen = !reportDesktopMoreOpen)} title="更多专项报告导出">
          <Icon name="export" size={13} /> <span>{t("u1252.ReportTab.01", "更多导出 ▾")}</span>
        </button>
        {#if reportDesktopMoreOpen}
          <div class="lv-more-pop" role="menu" tabindex="-1" style="right:0;left:auto">
            <button role="menuitem" disabled={badgeWallBusy} onclick={() => { reportDesktopMoreOpen = false; exportBadgeWall(); }}>
              <Icon name="star" size={14} /> {t("u1252.ReportTab.02", "勋章墙")}
            </button>
            <button role="menuitem" disabled={readinessExportBusy} onclick={() => { reportDesktopMoreOpen = false; exportReadinessReport(); }}>
              <Icon name="activity" size={14} /> {readinessExportBusy ? "…" : t("report.readinessReport")}
            </button>
          </div>
        {/if}
      </div>
    </div>
    <div class="lv-more lv-report-mobile-more" bind:this={reportMoreRoot}>
      <button type="button" class="lv-btn sm lv-btn--ghost lv-report-more-trigger" aria-haspopup="menu" aria-expanded={reportMoreOpen} aria-label="更多导出与AI诊断" title="更多导出与AI诊断" onclick={() => (reportMoreOpen = !reportMoreOpen)}>
        <Icon name="sparkles" size={14} />
      </button>
      {#if reportMoreOpen}
        <div class="lv-more-pop" role="menu" tabindex="-1" style="right:0;left:auto">
          <button role="menuitem" disabled={!app || loading || reportRefreshing || scopeLoading || explainBusy} onclick={() => { reportMoreOpen = false; void runReportExplain(); }}><Icon name="sparkles" size={14} /> {t("reportExplain.ask")}</button>
          <button role="menuitem" disabled={!app || loading || reportRefreshing || scopeLoading || nextActionBusy} onclick={() => { reportMoreOpen = false; void runNextAction(); }}><Icon name="target" size={14} /> {t("nextAction.ask")}</button>
          <div class="lv-more-sep" role="separator"></div>
          <button role="menuitem" disabled={fullHtmlExportBusy} onclick={() => { reportMoreOpen = false; exportFullHtmlReport(); }}><Icon name="file" size={14} /> {t("report.fullHtmlReport")}</button>
          <button role="menuitem" disabled={readinessExportBusy} onclick={() => { reportMoreOpen = false; exportReadinessReport(); }}><Icon name="activity" size={14} /> {t("report.readinessReport")}</button>
          <button role="menuitem" disabled={badgeWallBusy} onclick={() => { reportMoreOpen = false; exportBadgeWall(); }}><Icon name="star" size={14} /> {t("u1252.ReportTab.03", "勋章墙")}</button>
        </div>
      {/if}
    </div>
    <span class="lv-chip lv-report-data-chip">{t("report.dataFromLog")}</span>
    <button type="button" class="lv-mobile-close-btn" aria-label="关闭" title="关闭" onclick={() => { lvLaunchpad.haptic(8); void plugin?.closeMobileDialog?.(); }}>
      <Icon name="close" size={18} />
    </button>
  </div>
<div class="fn__flex-1 lv-shell">
  <Rail active="report" taskactive="report" ontasknavigate={onTaskNav} {plugin} open={railOpen} onclose={closeRail}
    project={{ name: railBankName || t("guard.title"), kicker: t("rail.projectKicker") }} onproject={() => plugin.openPractice?.()} />
  <div class="lv-main">
  <div class="fn__flex-1 lv-pad">
  <div class="lv-screen-head"><span class="lv-eyebrow">{t("head.report.eyebrow")}</span><h1 class="lv-h1">{t("head.report.title")}</h1><p>{t("head.report.desc")}</p></div>

  {#if explainBusy}
    <div class="lv-card" style="margin:0 0 10px;padding:8px 12px">
      <AiThinkingCard
        scenario="general"
        compact={true}
        defaultIcon="✨"
        title="✨ 正在生成学情统计 AI 解读…"
        subtitle={`统计范围：${windowLabel()} · 仅基于真实作答统计分析`}
        cancelLabel="⏹ 取消解读"
        oncancel={cancelReportExplain}
      />
    </div>
  {/if}
  {#if nextActionBusy}
    <div class="lv-card" style="margin:0 0 10px;padding:8px 12px">
      <AiThinkingCard
        scenario="general"
        compact={true}
        defaultIcon="🎯"
        title="🎯 正在规划下一行动建议…"
        subtitle={`统计范围：${windowLabel()} · 结合薄弱考点与时间预算推导`}
        cancelLabel="⏹ 取消规划"
        oncancel={cancelNextAction}
      />
    </div>
  {/if}
  {#if explainError}
    <div class="lv-error" role="alert" style="margin:0 0 8px">{explainError}</div>
    <p class="lv-muted">{t("report.aiSetupHint", "AI 需要先配置：可使用思源设置中的可用模型，或在本插件设置中填写兼容端点、模型与密钥。统计和手动练习无需 AI。")}</p>
  {:else if explainText}
    <div class="lv-card" style="margin:0 0 10px;padding:10px 14px">
      <div class="lv-row" style="margin:0 0 4px">
        <b class="lv-card-title" style="font-size:var(--lv-font-size-body-compact)"><Icon name="flask" size={14} /> {t("reportExplain.title")}</b>
        <span class="lv-chip">{windowLabel()}</span>
        <span class="fn__flex-1"></span>
        <button class="lv-btn sm lv-btn--ghost" onclick={() => { explainText = ""; }}>{t("edit.cancel")}</button>
      </div>
      <div style="font-size:var(--lv-font-size-body-compact);white-space:pre-wrap;overflow-wrap:anywhere">{explainText}</div>
      <div class="lv-muted" style="font-size:var(--lv-font-size-compact);margin-top:4px">{t("reportExplain.disclaimer")}</div>
    </div>
  {/if}
  {#if nextActionError}
    <div class="lv-error" role="alert" style="margin:0 0 8px">{nextActionError}</div>
    <p class="lv-muted">{t("report.aiSetupHint", "AI 需要先配置：可使用思源设置中的可用模型，或在本插件设置中填写兼容端点、模型与密钥。统计和手动练习无需 AI。")}</p>
  {:else if nextActionText}
    <div class="lv-card" style="margin:0 0 10px;padding:10px 14px">
      <div class="lv-row" style="margin:0 0 4px">
        <b style="font-size:var(--lv-font-size-body-compact)"><Icon name="target" size={14} /> {t("nextAction.title")}</b>
        <span class="fn__flex-1"></span>
        <button class="lv-btn sm lv-btn--ghost" onclick={() => { nextActionText = ""; }}>{t("edit.cancel")}</button>
      </div>
      <div style="font-size:var(--lv-font-size-body-compact);white-space:pre-wrap;overflow-wrap:anywhere">{nextActionText}</div>
      <div class="lv-muted" style="font-size:var(--lv-font-size-compact);margin-top:4px">{t("nextAction.disclaimer")}</div>
    </div>
  {/if}

  {#if loading || !app}
    <div class="lv-pad" role="status" aria-live="polite" aria-busy="true">
      <p class="lv-muted">{!app ? (t("state.initializing") || "正在初始化小驴考试，请稍候…") : t("report.loadingStats", "正在计算学习数据…")}</p>
      <div class="lv-skeleton" aria-hidden="true"></div>
    </div>
  {:else if errorMsg}
    <div class="lv-error" role="alert">
      {errorMsg}
      <button class="lv-btn sm lv-btn--ghost" style="margin-left:8px" disabled={reportRefreshing} onclick={() => void refreshReport(true)}>
        <Icon name="rotate" size={13} /> {reportRefreshing ? "…" : t("report.retryLoad")}
      </button>
    </div>
    {#if !bankOptions.length}
      <div class="lv-card" style="margin-top:12px;padding:18px 20px" role="status">
        <b>{t("report.noBankTitle")}</b>
        <p class="lv-muted">{t("report.noBankDesc")}</p>
        <button class="lv-btn lv-btn--primary" onclick={() => plugin.openPractice?.()}>{t("report.goPractice")}</button>
      </div>
    {/if}
  {:else if !bankOptions.length}
    <div class="lv-card" style="padding:18px 20px" role="status">
      <b>{t("report.noBankTitle")}</b>
      <p class="lv-muted">{t("report.noBankDesc")}</p>
      <button class="lv-btn lv-btn--primary" onclick={() => plugin.openPractice?.()}>{t("report.goPractice")}</button>
    </div>
  {:else}
    <p class="lv-muted" style="margin:0 0 8px;font-size:var(--lv-font-size-caption)">{t("report.scopeDetails", "作答统计：{range}，全部题库。考点掌握与薄弱项：{bank}，历史累计。热力图、连胜与消灭错题为全局历史状态。").replace("{range}", windowLabel()).replace("{bank}", railBankName)}</p>
    {#if scopeError}
      <div class="lv-error" style="margin:0 0 10px" role="alert">
        <span>{t("report.scopeLoadError")}: {scopeError}</span>
        <button class="lv-btn sm lv-btn--ghost" style="margin-left:8px" disabled={scopeLoading} onclick={() => void reloadBankScope()}>
          <Icon name="rotate" size={13} /> {scopeLoading ? "…" : t("report.scopeRetry")}
        </button>
      </div>
    {:else if scopeLoading}
      <div class="lv-muted" style="margin:0 0 10px" role="status">{t("report.scopeLoading")}</div>
    {/if}
    <div class="lv-report-tabs" role="group" aria-label={t("report.sectionsLabel", "报告分区")}>
      <button class="lv-report-tab" class:active={reportSection === "overview"} aria-pressed={reportSection === "overview"} onclick={() => reportSection = "overview"}>
        <span class="lv-tab-inner"><Icon name="chart" size={13} /> {t("report.sectionOverview", "概览")}</span>
      </button>
      <button class="lv-report-tab" class:active={reportSection === "knowledge"} aria-pressed={reportSection === "knowledge"} onclick={() => reportSection = "knowledge"}>
        <span class="lv-tab-inner"><Icon name="target" size={13} /> {t("report.sectionKnowledge", "考点与错题")}</span>
      </button>
      <button class="lv-report-tab" class:active={reportSection === "evidence"} aria-pressed={reportSection === "evidence"} onclick={() => reportSection = "evidence"}>
        <span class="lv-tab-inner"><Icon name="file-text" size={13} /> {t("report.sectionEvidence", "记录与证据")}</span>
      </button>
    </div>
    {#if reportSection === "evidence" && reportEvents.length === 0}
      <div class="lv-empty" style="padding:20px 18px;margin-bottom:12px" role="status">
        <div class="lv-empty-icon"><Icon name="file-text" size={22} /></div>
        <b>{t("report.noEvidenceTitle", "还没有学习记录")}</b>
        <p class="lv-muted">{t("report.noEvidenceDesc", "完成一次练习或模考后，作答过程与证据会显示在这里。")}</p>
        <button class="lv-btn lv-btn--primary sm" style="margin-top:10px" onclick={() => plugin.openPractice?.()}>{t("report.goPractice")}</button>
      </div>
    {/if}
    {#if kpi.attempts === 0 && reportSection === "overview"}
      <div class="lv-empty" style="padding:24px 18px;margin-bottom:12px" role="status">
        <div class="lv-empty-icon"><Icon name="chart" size={24} /></div>
        <b>{rangeDays ? t("report.noRangeAttemptsTitle") : t("report.noAttemptsTitle")}</b>
        <p class="lv-muted">{rangeDays ? t("report.noRangeAttemptsDesc") : t("report.noAttemptsDesc")}</p>
        <button class="lv-btn lv-btn--primary sm" style="margin-top:12px" onclick={() => plugin.openPractice?.()}>{t("report.goPractice")}</button>
      </div>
    {/if}
    <div class="lv-metrics-bar" class:lv-report-section--hidden={reportSection !== "overview"}>
      <div class="lv-metric-item"><div class="lv-metric-lbl"><Icon name="zap" size={13} /><span>{t("report.attempts")}</span></div><div class="lv-metric-val">{kpi.attempts}</div></div>
      <div class="lv-metric-item"><div class="lv-metric-lbl"><Icon name="target" size={13} /><span>{t("report.accuracy")}</span></div><div class="lv-metric-val">{kpi.attempts ? `${kpi.accuracy}%` : "—"}</div></div>
      <div class="lv-metric-item"><div class="lv-metric-lbl"><Icon name="xcircle" size={13} /><span>{t("report.eliminated")}</span></div><div class="lv-metric-val">{kpi.eliminated}</div></div>
      <div class="lv-metric-item"><div class="lv-metric-lbl"><Icon name="flame" size={13} /><span>{t("report.streak")}</span></div><div class="lv-metric-val">{kpi.streak} <span style="font-size:16px;font-weight:600">{t("entry.days")}</span></div></div>
    </div>
    {#if reportSection === "overview" && forgettingReport && forgettingReport.criticalCount > 0}
      <div class="lv-card" style="margin:10px 0;padding:12px 16px;background:var(--lv-surface-2);border-left:3.5px solid var(--lv-amber)">
        <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 6px;flex-wrap:wrap">
          <b style="font-size:var(--lv-font-size-body-compact)"><Icon name="alert-triangle" size={13} /> {t("u1252.ReportTab.04", "{0}（{1} 个临界考点）").replace("{0}", String(t("report.forgettingAlert"))).replace("{1}", String(forgettingReport.criticalCount))}</b>
          <div class="lv-row" style="margin:0;gap:4px">
            <button class="lv-btn sm lv-btn--primary" onclick={rescueForgettingKps}><Icon name="play" size={12} /> {t("report.rescueNow")}</button>
            <button class="lv-btn sm lv-btn--ghost" onclick={exportForgettingReport}><Icon name="export" size={12} /> {t("report.exportForgetting")}</button>
          </div>
        </div>
        <p class="lv-muted" style="font-size:var(--lv-font-size-caption);margin:0 0 8px">{forgettingReport.summary}</p>
        <div class="lv-row" style="gap:var(--lv-space-2);flex-wrap:wrap">
          {#each forgettingReport.urgentRescueKps as it (it.kp)}
            <span class="lv-chip num lv-chip--amb" title={`${it.daysSinceLast}天未复习，预估记忆保留 ${it.estimatedRetentionPct}%`}>
              {t("u1252.ReportTab.05", "{0}: {1}% 留存").replace("{0}", String(it.kp)).replace("{1}", String(it.estimatedRetentionPct))}
            </span>
          {/each}
        </div>
      </div>
    {/if}
    {#if reportSection === "overview" && (weak.length || weekCmp)}
      <div class="lv-report-overview-grid" class:has-both={weak.length > 0 && Boolean(weekCmp)}>
      {#if weak.length}
        <div class="lv-card lv-report-next">
          <div><span class="lv-eyebrow">{t("report.nextStep", "建议下一步")}</span><b>{weak[0].root}</b><p class="lv-muted">{t("report.nextStepHint", "从当前薄弱考点开始重练，练习结果会继续记入本地报告。")}</p></div>
          <div class="lv-row" style="margin:0;gap:var(--lv-space-compact);flex-wrap:wrap">
            <button class="lv-btn lv-btn--primary sm" onclick={() => startWeakDrill(weak[0].root)}>
              <Icon name="play" size={13} /> {t("report.drillWeakAction")}
            </button>
            <button class="lv-btn sm lv-btn--ghost" onclick={() => drillWeak(weak[0].root)}>
              <Icon name="search" size={13} /> {t("report.drillKp")}
            </button>
          </div>
        </div>
      {/if}
      {#if weekCmp}
      <!-- 周对比（原型 chart-row 数据语言：双条对比 + 带数值 delta，替代孤箭头 chip） -->
      {@const delta = weekCmp.thisWeek.attempts - weekCmp.lastWeek.attempts}
      {@const maxW = Math.max(weekCmp.thisWeek.attempts, weekCmp.lastWeek.attempts, 1)}
      <div class="lv-card lv-section lv-report-week">
        <div class="lv-row" style="margin:0 0 6px;justify-content:space-between">
          <b>{t("report.weekCompare")}</b>
          {#if delta !== 0}
            <span class="lv-chip num {delta > 0 ? 'lv-chip--grn' : 'lv-chip--red'}" style="display:inline-flex;align-items:center;gap:3px">
              <Icon name={delta > 0 ? "arrow-up" : "arrow-down"} size={10} />
              <span>{delta > 0 ? "+" : ""}{delta} {t("browse.count")}</span>
            </span>
          {:else}
            <span class="lv-chip num">±0</span>
          {/if}
        </div>
        <p class="lv-muted lv-report-week-scope">{t("report.weekCompareScope")}</p>
        <div class="lv-chart-row"><span>{t("report.thisWeek")}</span><div class="lv-progress"><i style="width:{Math.round((weekCmp.thisWeek.attempts / maxW) * 100)}%"></i></div><b class="num">{weekCmp.thisWeek.attempts}</b></div>
        <div class="lv-chart-row"><span>{t("report.lastWeek")}</span><div class="lv-progress"><i style="width:{Math.round((weekCmp.lastWeek.attempts / maxW) * 100)}%"></i></div><b class="num">{weekCmp.lastWeek.attempts}</b></div>
      </div>
      {/if}
      </div>
    {/if}

    {#if quad}
      <!-- 63-01：信心×结果四象限（独立练习口径；置信度缺失不补猜测） -->
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "knowledge"} style="margin-bottom:12px">
        <b>{t("quad.title")}</b>
        {#if quad.denominator === 0}
          <div class="lv-muted">{t("quad.empty")}</div>
        {:else}
          <div class="lv-quad-grid">
            <div class="lv-quad lv-quad--grn"><span class="v num">{quad.cells.sureRight}</span><span class="l">{t("quad.sureRight")}</span></div>
            <div class="lv-quad lv-quad--red" role="button" tabindex="0" title="点击下钻查看确信却答错的盲区题目" onclick={() => cwOpen = !cwOpen} onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cwOpen = !cwOpen; } }} style="cursor:pointer">
              <span class="v num">{quad.cells.sureWrong}</span>
              <span class="l" style="display:inline-flex;align-items:center;gap:3px">
                <span>{t("quad.sureWrong")}</span>
                <Icon name={cwOpen ? "arrow-down" : "chev-right"} size={10} />
              </span>
            </div>
            <div class="lv-quad lv-quad--amb" role="button" tabindex="0" title="点击下钻查看瞎猜却答对的题目" onclick={() => ucOpen = !ucOpen} onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ucOpen = !ucOpen; } }} style="cursor:pointer">
              <span class="v num">{quad.cells.guessedRight}</span>
              <span class="l" style="display:inline-flex;align-items:center;gap:3px">
                <span>{t("quad.guessedRight")}</span>
                <Icon name={ucOpen ? "arrow-down" : "chev-right"} size={10} />
              </span>
            </div>
            <div class="lv-quad"><span class="v num">{quad.cells.fuzzyRight}</span><span class="l">{t("quad.fuzzyRight")}</span></div>
          </div>
          {#if quad.cells.noConfidence}
            <div class="lv-row lv-muted" style="font-size:var(--lv-font-size-caption);margin:8px 0 0">{t("quad.noConf").replace("{n}", String(quad.cells.noConfidence))}</div>
          {/if}
          {#if quad.lowSample}
            <div class="lv-row" style="margin:8px 0 0"><span class="lv-chip lv-chip--amb">{t("quad.lowSample")}</span></div>
          {/if}
          {#if quadSignals.length}
            <div class="lv-row" style="margin:10px 0 0;align-items:flex-start">
              {#each quadSignals as sig (sig)}
                <span class="lv-chip lv-chip--amb" style="white-space:normal;text-align:left">{t("quad.sig." + sig)}</span>
              {/each}
            </div>
          {/if}
          {#if quad.byType.length > 1}
            <div class="lv-dtable" style="margin-top:12px">
              <table>
                <thead><tr><th>{t("quad.byType")}</th><th>{t("quad.sureRight")}</th><th>{t("quad.sureWrong")}</th><th>{t("quad.guessedRight")}</th><th>{t("quad.fuzzyRight")}</th></tr></thead>
                <tbody>
                  {#each quad.byType as row (row.type)}
                    <tr><td>{t("qtype." + row.type, row.type)}</td><td class="num">{row.cells.sureRight}</td><td class="num">{row.cells.sureWrong}</td><td class="num">{row.cells.guessedRight}</td><td class="num">{row.cells.fuzzyRight}</td></tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        {/if}
      </div>
    {/if}

    <!-- 63-02/65-06：近期曝光查询（近 7 天 lite；布尔事实，不含题面内容） -->
    <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"} style="margin-bottom:12px">
      <b>{t("exposure.title")}</b>
      {#if Object.keys(exposureNodes).length}
        <div class="lv-row" style="margin:4px 0 0">
          {#each Object.entries(exposureNodes) as [node, n] (node)}
            <span class="lv-chip num" title={t("exposure.node." + node, node)}>{t("exposure.node." + node, node)} ×<span class="num">{n}</span></span>
          {/each}
        </div>
      {/if}
      <button class="lv-btn sm lv-btn--ghost" style="margin:4px 0;display:inline-flex;align-items:center;gap:4px" aria-expanded={expOpen} onclick={() => expOpen = !expOpen}>
        <Icon name={expOpen ? "arrow-down" : "chev-right"} size={11} />
        <span>{expOpen ? t("exposure.hide") : t("exposure.drill")}</span>
      </button>
      {#if expOpen}
        {#if expList.length}
          <div class="lv-row" style="margin:6px 0 0;flex-direction:column;align-items:stretch;gap:var(--lv-space-1)">
            {#each expList as x (x.qid + x.lastTs)}
              {@const stem = questionMap.get(x.qid)?.stem}
              <div class="lv-error-row" style="white-space:normal" title={stem ?? x.qid}>
                <span class="lv-inline-icon"><Icon name="eye" size={13} /></span> {stem ? stem.slice(0, 60) : x.qid}
                <span class="lv-muted num"> · {new Date(x.lastTs).toLocaleString()}</span>
                <span class="lv-chip num">×{x.count}</span>
                {#each x.kinds as k (k)}<span class="lv-chip">{t("qk." + k, k)}</span>{/each}
                {#each x.nodes as n (n)}<span class="lv-chip lv-chip--amb">{t("exposure.node." + n, n)}</span>{/each}
              </div>
            {/each}
          </div>
        {:else}
          <div class="lv-muted" role="status">{t("exposure.empty")}</div>
        {/if}
      {/if}
    </div>

    {#if caList.length || caOpen}
      <!-- 63-03：改答题清单（首答 → 终答 分离；报告口径：终答==首答不列） -->
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"} style="margin-bottom:12px">
        <b>{t("report.changedTitle")}</b>
        <button class="lv-btn sm lv-btn--ghost" style="margin-top:4px;display:inline-flex;align-items:center;gap:4px" aria-expanded={caOpen} onclick={() => caOpen = !caOpen}>
          <Icon name={caOpen ? "arrow-down" : "chev-right"} size={11} />
          <span>{t("report.changedDrill")}（<span class="num">{caList.length}</span>）</span>
        </button>
        {#if caOpen}
          <div class="lv-row" style="margin:6px 0 0;flex-direction:column;align-items:stretch;gap:var(--lv-space-1)">
            {#each caList as c, _ci (_ci)}
              {@const stem = questionMap.get(c.qid)?.stem}
              <div class="lv-error-row" style="white-space:normal" title={stem ?? c.qid}>
                <b class="num" style="display:inline-flex;align-items:center"><Icon name="rotate" size={12} /></b> {stem ? stem.slice(0, 60) : c.qid}
                <span class="lv-muted" style="display:inline-flex;align-items:center;gap:3px"> · {t("report.changedFirst")}: {c.first} <Icon name="chev-right" size={10} /> {c.final}</span>
                <span class="lv-chip lv-chip--data num" style="margin-left:4px">{c.editCount}</span>
                {#if c.reasons.length}<span class="lv-muted"> · {c.reasons.map((r) => t("trail.reason." + r)).join("、")}</span>{/if}
              </div>
            {:else}
              <span class="lv-muted num">{t("report.changedEmpty")}</span>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if displayedTrend.some((p) => p.attempts > 0)}
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "overview"} style="margin-bottom:12px">
        <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 8px;flex-wrap:wrap;gap:8px">
          <b>{rangeDays ? t("report.trendWindow", "{range}作答趋势").replace("{range}", windowLabel()) : (trendGrain === "week" ? "最近 12 周作答趋势" : trendGrain === "month" ? "最近 6 个月作答趋势" : t("report.trend30"))}</b>
          <div class="lv-session-dock" role="tablist" style="margin:0">
            <button type="button" role="tab" class="lv-chip sm" class:acc={trendGrain === "day"} aria-selected={trendGrain === "day"} onclick={() => trendGrain = "day"}>{t("u1252.ReportTab.06", "日趋势")}</button>
            <button type="button" role="tab" class="lv-chip sm" class:acc={trendGrain === "week"} aria-selected={trendGrain === "week"} onclick={() => trendGrain = "week"}>{t("u1252.ReportTab.07", "周趋势")}</button>
            <button type="button" role="tab" class="lv-chip sm" class:acc={trendGrain === "month"} aria-selected={trendGrain === "month"} onclick={() => trendGrain = "month"}>{t("u1252.ReportTab.08", "月趋势")}</button>
          </div>
        </div>
        <!-- 全宽柔和趋势图（粗圆头线条 + 柔和面积渐变 + 极淡参考轴） -->
        <svg viewBox="0 0 600 90" style="width:100%;display:block;overflow:visible" role="img" aria-label={t("report.trend30")}>
          <defs>
            <linearGradient id="lv-trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--lv-data-accent)" stop-opacity="0.25" />
              <stop offset="60%" stop-color="var(--lv-data-accent)" stop-opacity="0.08" />
              <stop offset="100%" stop-color="var(--lv-data-accent)" stop-opacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" y1="88.5" x2="600" y2="88.5" stroke="var(--lv-border-subtle)" stroke-width="0.8" />
          {#if trendArea}<polygon points={trendArea} fill="url(#lv-trend-fill)" />{/if}
          <polyline points={displayedTrend.map((p, i) => `${(i / trendSpan) * 600},${86 - Math.round((p.attempts / maxTrend) * 78)}`).join(" ")} fill="none" stroke="var(--lv-data-accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          {#if trendLastDot}<circle cx={trendLastDot.x} cy={trendLastDot.y} r="3.5" fill="var(--lv-data-accent)" stroke="var(--lv-surface)" stroke-width="2" />{/if}
          <!-- 55-04 lite：正确率曲线（有作答日连成段，0 题日断点；比例尺 0-100% 对满高） -->
          {#each trendAccLines as points (points)}<polyline {points} fill="none" stroke="var(--lv-green)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 3" opacity="0.9" />{/each}
          <!-- Anki hover-columns 灵感：逐日透明命中区 + SVG 原生 title（零 JS，悬浮看当日题量/正确率） -->
          {#each displayedTrend as p, i (p.date)}
            {#if p.attempts > 0}
              <circle cx={(i / trendSpan) * 600} cy={86 - Math.round((p.attempts / maxTrend) * 78)} r="9" fill="transparent" style="cursor:default">
                <title>{p.date} · {p.attempts} {t("browse.count")} · {t("report.accuracy")} {Math.round(((p.correct ?? 0) / p.attempts) * 100)}%</title>
              </circle>
            {/if}
          {/each}
        </svg>
        <div class="lv-row" style="margin:4px 0 0">
          <span class="lv-chip num">{t("report.trendMax")} {maxTrend}</span>
          <span class="lv-chip num">{t("report.trendSum")} {displayedTrend.reduce((n, p) => n + p.attempts, 0)}</span>
          <!-- 双系列图例（legend-visible）：线样与图内描边一致（实线主色=题量，虚线绿=正确率），色弱用户依文本而非颜色区分 -->
          <span class="lv-chip">
            <i aria-hidden="true" style="display:inline-block;width:14px;border-top:3px solid var(--lv-data-accent);border-radius:2px"></i>
            {t("report.attempts")}
          </span>
          <span class="lv-chip lv-chip--grn">
            <i aria-hidden="true" style="display:inline-block;width:14px;border-top:2px dashed var(--lv-green)"></i>
            {t("report.accuracyTrend")}
          </span>
          <!-- 45-08：SVG 图表的文本等价物 + CSV（同一数据快照，读屏/打印/导出数字一致） -->
          <button class="lv-btn sm lv-btn--ghost" aria-expanded={tableOpen === "trend"} onclick={() => tableOpen = tableOpen === "trend" ? "" : "trend"}><Icon name="table" size={13} /> {t("data.table")}</button>
          <button class="lv-btn sm lv-btn--ghost" onclick={() => downloadChartCsv(trendToCsv(displayedTrend), `trend-${trendGrain}`)}><Icon name="export" size={13} /> CSV</button>
        </div>
        {#if tableOpen === "trend"}
          <table class="lv-dtable">
            <thead><tr><th>{t("report.trendPeriod", "时序周期")}</th><th>{t("report.attempts")}</th><th>{t("report.accuracy")}</th></tr></thead>
            <tbody>
              {#each displayedTrend.filter((p) => p.attempts > 0) as p, _i (_i)}
                <tr><td class="num">{p.date}</td><td class="num">{p.attempts}</td><td class="num">{Math.round(((p.correct ?? 0) / p.attempts) * 100)}%</td></tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    {/if}

    <div class="lv-card lv-section" data-testid="report-heatmap" class:lv-report-section--hidden={reportSection !== "overview"}>
      <div class="lv-heat-head">
        <b>{t("report.heat")}</b>
        <span class="lv-heat-summary lv-muted">{t("report.heatSummary", "活跃 {active} 天 · 共作答 {total} 题", { active: heatActiveDays, total: heatTotalCount })}</span>
      </div>
      <div class="lv-heat-scroll">
        {#if heatWeeks >= 6}
          <div class="lv-heat-months" aria-hidden="true" style={`--lv-heat-cols:${heatWeeks};`}>
            <span class="lv-heat-month-corner"></span>
            {#each heatMonthMarkers as m (m.col)}
              <span style={`grid-column:${m.col + 2};`}>{m.label}</span>
            {/each}
          </div>
        {/if}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class="lv-heat-grid"
          bind:this={heatGridEl}
          role="group"
          aria-label={t("report.heatAria", "每日作答热力图，方向键浏览日期明细")}
          style={`--lv-heat-cols:${heatWeeks};`}
          onkeydown={onHeatKeydown}
        >
          {#each heatWeekdayLabels as wd, i (i)}
            <span class="lv-heat-weekday" aria-hidden="true">{wd}</span>
          {/each}
          {#each Array.from({ length: heatStartPad }, (_, i) => i) as padIdx (padIdx)}
            <span class="lv-heat-pad" aria-hidden="true"></span>
          {/each}
          {#each heat as c, idx (c.date)}
            <button
              type="button"
              class={`lv-heat-cell ${heatColor(c.count)}`}
              class:is-today={idx === heat.length - 1}
              data-heat-idx={idx}
              tabindex={idx === heatRovingIndex ? 0 : -1}
              aria-label={t("report.heatCellAria", "{date}：作答 {count} 题", { date: c.date, count: c.count })}
              title="{c.date} · {c.count}"
              onfocus={() => (heatRovingIndex = idx)}
            ></button>
          {/each}
        </div>
      </div>
      <div class="lv-heat-detail" role="status" aria-live="polite" data-testid="report-heatmap-detail">{heatFocusText}</div>
      <div class="lv-heat-legend" aria-hidden="true">
        <span>{t("report.heatLegendLess", "少")}</span>
        <i class="lv-heat-sw l0"></i><i class="lv-heat-sw l1"></i><i class="lv-heat-sw l2"></i><i class="lv-heat-sw l3"></i><i class="lv-heat-sw l4"></i>
        <span>{t("report.heatLegendMore", "多")}</span>
      </div>
      <div class="lv-row" style="margin:6px 0 0">
        <button class="lv-btn sm lv-btn--ghost" aria-expanded={tableOpen === "heat"} aria-controls="report-heatmap-table" onclick={() => tableOpen = tableOpen === "heat" ? "" : "heat"}><Icon name="table" size={13} /> {t("data.table")}</button>
        <button class="lv-btn sm lv-btn--ghost" onclick={() => downloadChartCsv(heatmapToCsv(heat), "heatmap")}><Icon name="export" size={13} /> CSV</button>
      </div>
      {#if tableOpen === "heat"}
        <div class="lv-heat-table-wrap" id="report-heatmap-table" data-testid="report-heatmap-table">
          {#if heat.some((c) => c.count > 0)}
            <table class="lv-dtable">
              <caption>{t("report.heatTableCaption", "每日作答数据表")}</caption>
              <thead><tr><th scope="col">{t("report.heatDate", "日期")}</th><th scope="col">{t("report.heatCount", "作答题数")}</th></tr></thead>
              <tbody>
                {#each heat.filter((c) => c.count > 0) as c, _i (_i)}
                  <tr><td class="num">{c.date}</td><td class="num">{c.count}</td></tr>
                {/each}
              </tbody>
            </table>
          {:else}<span class="lv-muted" role="status">{t("report.noData")}</span>{/if}
        </div>
      {/if}
    </div>

    <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "knowledge"}>
      <div class="lv-row" style="justify-content:space-between;align-items:center;margin-bottom:var(--lv-space-2)">
        <b>{t("report.mastery")}</b>
        {#if mastery.length >= 3}
          <div class="lv-row" style="gap:var(--lv-space-2);align-items:center;flex-wrap:wrap">
            <div class="lv-session-dock" role="tablist" tabindex="-1" aria-label="呈现形式" style="margin:0" onkeydown={handleTablistKeydown}>
              <button
                type="button"
                role="tab"
                tabindex={masteryTab === "radar" ? 0 : -1}
                class="lv-chip sm"
                class:acc={masteryTab === "radar"}
                aria-selected={masteryTab === "radar"}
                onclick={() => masteryTab = "radar"}
                title={t("report.radarTitle")}
              >
                <Icon name="sparkles" size={12} /> {t("report.asChart")}
              </button>
              <button
                type="button"
                role="tab"
                tabindex={masteryTab === "list" ? 0 : -1}
                class="lv-chip sm"
                class:acc={masteryTab === "list"}
                aria-selected={masteryTab === "list"}
                onclick={() => masteryTab = "list"}
                title={t("report.asTable")}
              >
                <Icon name="table" size={12} /> {t("report.asTable")}
              </button>
              <button
                type="button"
                role="tab"
                tabindex={masteryTab === "roadmap" ? 0 : -1}
                class="lv-chip sm"
                class:acc={masteryTab === "roadmap"}
                aria-selected={masteryTab === "roadmap"}
                onclick={() => { masteryTab = "roadmap"; void loadClearancePlan(); }}
                title="考点因果拓扑图谱与逐阶段通关学习路线"
              >
                <Icon name="compass" size={12} /> {t("report.asRoadmap", "通关地图")}
              </button>
            </div>
            <button
              type="button"
              class="lv-chip sm"
              onclick={exportRadarCsv}
              title={t("report.exportRadarCsv")}
            >
              <Icon name="export" size={12} /> CSV
            </button>
            <button
              type="button"
              class="lv-chip sm lv-chip--acc"
              onclick={exportFullHtmlReport}
              title="生成出版级 A4 双栏全景学情诊断分析报告（HTML/可直接打印成 PDF）"
            >
              <Icon name="file" size={12} /> {t("report.fullHtmlReport")}
            </button>
            <button
              type="button"
              class="lv-chip sm"
              onclick={exportReadinessReport}
              disabled={readinessExportBusy}
              title="导出五维健康度体检雷达与考点盲区清单 Markdown 报告"
            >
              <Icon name="sparkles" size={12} /> {readinessExportBusy ? "…" : t("report.readinessReport")}
            </button>
            <button
              type="button"
              class="lv-chip sm"
              onclick={exportClearanceGuide}
              disabled={graphGuideBusy}
              title="导出考点拓扑图谱与阶段通关路径导学案"
            >
              <Icon name="book" size={12} /> {graphGuideBusy ? "…" : t("report.graphGuide")}
            </button>
            <button
              type="button"
              class="lv-chip sm"
              onclick={exportBadgeWall}
              disabled={badgeWallBusy}
              title="导出个人备考荣誉勋章与成长里程碑手账"
            >
              <Icon name="activity" size={12} /> {badgeWallBusy ? "…" : t("milestone.badgeWall")}
            </button>
          </div>
        {/if}
      </div>
      {#if mastery.length}
        <!-- 39-07：算法与口径标注（启发式估计；非真实 FSRS 卡片状态） -->
        <div class="lv-row lv-muted" style="font-size:var(--lv-font-size-label);margin:2px 0 6px">{t("report.masteryNote")}</div>
      {/if}
      {#if !mastery.length}
        <p class="lv-muted">{t("report.noData")}</p>
      {:else if masteryTab === "radar"}
        {#if radarChart}
          <div class="lv-radar-container" style="display:flex;flex-direction:column;align-items:center;padding:var(--lv-space-3) 0">
            <svg
              viewBox="0 0 320 320"
              style="width:100%;max-width:320px;height:auto;overflow:visible;"
              role="img"
              aria-label={t("report.radarTitle") + " - " + t("report.radarSubtitle")}
            >
              <!-- 1. 同心网格环（极淡半透明微网格） -->
              {#each radarChart.rings as ring, ringIdx (ringIdx)}
                <polygon
                  points={ring.pointsString}
                  fill="none"
                  stroke="var(--lv-border-subtle)"
                  stroke-width="0.8"
                />
              {/each}

              <!-- 2. 同心轴线与文字标签（极淡微轴线） -->
              {#each radarChart.axes as axis, axisIdx (axisIdx)}
                <line
                  x1={axis.from.x}
                  y1={axis.from.y}
                  x2={axis.to.x}
                  y2={axis.to.y}
                  stroke="var(--lv-border-subtle)"
                  stroke-width="0.8"
                />
                <text
                  x={axis.labelPoint.x}
                  y={axis.labelPoint.y}
                  text-anchor={axis.anchor}
                  font-size="12"
                  fill="var(--lv-text)"
                  font-weight="var(--lv-font-weight-medium)"
                >
                  {axis.label}
                </text>
              {/each}

              <!-- 3. 能力多边形面积 -->
              <polygon
                points={radarChart.polygonPointsString}
                fill="color-mix(in srgb, var(--lv-data-accent) 20%, transparent)"
                stroke="var(--lv-data-accent)"
                stroke-width="2.2"
                stroke-linejoin="round"
              />

              <!-- 4. 顶点微圆点徽章 -->
              {#each radarChart.points as pt, idx (idx)}
                {@const dim = radarChart.dimensions[idx]}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="var(--lv-surface)"
                  stroke="var(--lv-data-accent)"
                  stroke-width="2"
                >
                  <title>{dim ? `${dim.label}: ${dim.score}%` : ""}</title>
                </circle>
              {/each}
            </svg>
            <div class="lv-row lv-muted" style="font-size:var(--lv-font-size-xs);margin-top:var(--lv-space-2);justify-content:center">
              <span>{t("report.radarSubtitle")}</span>
            </div>
          </div>
        {:else}
          <div class="lv-muted" style="padding:var(--lv-space-3) 0;font-size:var(--lv-font-size-sm)">
            {t("report.radarNeedMore")}
          </div>
        {/if}
      {:else if masteryTab === "list"}
        {#each mastery.slice(0, 8) as m, _i (_i)}
          <!-- 栅格行：五列定宽对齐，窄屏末列折行到第二行（避免 flex-wrap 造成的悬挂碎片） -->
          <div class="lv-mastery-row">
            <span>{m.root}</span>
            <div class="progress">
              {#if m.mastery < 0}<i style="width:100%;background:var(--lv-border)"></i>
              {:else}<i class:ok={m.mastery >= 0.8} class:mid={m.mastery >= 0.5 && m.mastery < 0.8} class:low={m.mastery < 0.5} style="width:{Math.round(m.mastery * 100)}%"></i>{/if}
            </div>
            <span class="num lv-muted">{m.mastery < 0 ? t("report.insufficient") : Math.round(m.mastery * 100) + "%"}</span>
            <span class="num lv-muted">{m.total} {t("browse.count")}</span>
            <!-- 39-07：独立题/覆盖率（覆盖率 -1=题库无该考点题，不显示） -->
            <span class="num lv-muted" title={t("report.uniqueTip")}>{t("report.uniqueQ")} {m.uniqueQids}{#if m.coverage >= 0} · {t("report.coverage")} {Math.round(m.coverage * 100)}%{/if}</span>
          </div>
        {/each}
      {:else if masteryTab === "roadmap"}
        <!-- 阶段通关学习路线与核心阻断图谱 -->
        {#if clearanceLoading}
          <div class="lv-pad" style="text-align:center"><p class="lv-muted">{t("u1252.ReportTab.09", "正在根据考点前后拓扑因果关系计算通关地图…")}</p></div>
        {:else if clearanceError}
          <div class="lv-error" role="alert" style="margin-top:8px">{clearanceError}</div>
        {:else if clearancePlan}
          <div class="stack-md" style="margin-top:10px">
            <!-- 核心阻断溯源关键链 -->
            {#if clearancePlan.criticalChain.length > 0}
              <div class="lv-card" style="padding:14px;background:var(--lv-surface-2);border-left:3.5px solid var(--lv-red);border-radius:var(--lv-r-3, 16px);border:1px solid var(--lv-border-subtle)">
                <div class="lv-row" style="justify-content:space-between;align-items:center;margin-bottom:6px">
                  <b style="color:var(--lv-red);font-size:13px;display:flex;align-items:center;gap:6px">
                    <Icon name="alert-triangle" size={13} /> {t("u1252.ReportTab.10", "核心阻断溯源关键链（前修考点薄弱阻断了后续进阶）")}
                  </b>
                  <span class="lv-chip sm num lv-chip--red">{clearancePlan.criticalChain.length} {t("u1252.ReportTab.11", "个考点")}</span>
                </div>
                <div class="lv-row" style="margin:4px 0 0;gap:6px;align-items:center;flex-wrap:wrap">
                  {#each clearancePlan.criticalChain as kp, ki (kp)}
                    <span class="lv-chip lv-chip--amb num" style="font-weight:600">
                      {kp}
                    </span>
                    {#if ki < clearancePlan.criticalChain.length - 1}
                      <span style="color:var(--lv-accent);display:inline-flex;align-items:center"><Icon name="chev-right" size={13} /></span>
                    {/if}
                  {/each}
                </div>
              </div>
            {/if}

            <!-- 阶段路线概览 -->
            <div class="lv-row" style="gap:8px;flex-wrap:wrap;margin:0">
              <span class="lv-chip num">{t("u1252.ReportTab.12", "阶段总数: {0}").replace("{0}", String(clearancePlan.summary.totalStages))}</span>
              <span class="lv-chip lv-chip--grn num">{t("u1252.ReportTab.13", "已牢固: {0}").replace("{0}", String(clearancePlan.summary.masteredCount))}</span>
              <span class="lv-chip lv-chip--red num">{t("u1252.ReportTab.14", "薄弱待攻坚: {0}").replace("{0}", String(clearancePlan.summary.weakCount))}</span>
              <span class="lv-chip num">{t("u1252.ReportTab.15", "预估用时: ~{0} 分钟").replace("{0}", String(clearancePlan.summary.estimatedStudyMinutes))}</span>
            </div>

            <!-- 逐阶段路线卡片 -->
            <div class="stack-sm">
              {#each clearancePlan.stages as stg (stg.stage)}
                <div class="lv-card" style="padding:14px 18px;background:var(--lv-surface);border-radius:var(--lv-r-3, 16px);border:1px solid var(--lv-border-subtle);box-shadow:var(--lv-sh-1)">
                  <div class="lv-row" style="justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
                    <div class="lv-row" style="align-items:center;gap:8px">
                      <span class="lv-chip sm lv-chip--acc num" style="font-weight:700">{t("u1252.ReportTab.16", "阶段 {0}").replace("{0}", String(stg.stage))}</span>
                      <b style="font-size:14px;color:var(--lv-text)">{stg.kps.map((k) => k.kp.split('/').pop()).join('、')}</b>
                      <span class="lv-muted" style="font-size:12px">{t("u1252.ReportTab.17", "共 {0} 题 · 包含 {1} 个考点").replace("{0}", String(stg.totalQuestions || 0)).replace("{1}", String(stg.kps.length))}</span>
                    </div>
                    {#if stg.kps.length > 0}
                      <button class="lv-btn sm lv-btn--primary" onclick={() => startWeakDrill(stg.kps[0].kp.split('/')[0])}>
                        <Icon name="play" size={12} /> {t("u1252.ReportTab.18", "攻坚本阶段")}
                      </button>
                    {/if}
                  </div>
                  <div class="lv-row" style="margin:0;gap:6px;flex-wrap:wrap">
                    {#each stg.kps as item (item.kp)}
                      <span
                        class="lv-chip num sm"
                        class:lv-chip--grn={item.status === "mastered"}
                        class:lv-chip--red={item.status === "weak"}
                        class:lv-chip--amb={item.status === "learning"}
                        title={`状态: ${item.status === "mastered" ? "已掌握" : item.status === "weak" ? "薄弱" : item.status === "learning" ? "学习中" : "未练习"}`}
                      >
                        {item.kp}
                      </span>
                    {/each}
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {:else}
          <div class="lv-muted" style="padding:16px 0;text-align:center">{t("u1252.ReportTab.19", "暂无可推演的考点拓扑路径。")}</div>
        {/if}
      {/if}
    </div>

    {#if weak.length}
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "knowledge"}>
        <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 8px;flex-wrap:wrap;gap:8px">
          <b>{t("report.weak")}</b>
          <button class="lv-btn sm lv-btn--primary" onclick={exportWeakKnowledgeHandbook} disabled={weakHandbookBusy} title="将 Top5 薄弱考点的全部题目、答案与解析一键整理生成思源原生《薄弱专题手册》文档">
            <Icon name="book" size={13} /> {weakHandbookBusy ? "正在生成手册…" : "整理为思源薄弱手册"}
          </button>
        </div>
        {#each weak.slice(0, 5) as w, i (i)}
          <div class="lv-row" style="margin:4px 0;align-items:center;gap:8px">
            <span class="lv-chip lv-chip--red num">{i + 1}</span>
            <span style="flex:1">{w.root}</span>
            <span class="num" style="color:var(--lv-red);font-weight:var(--lv-font-weight-bold)">{Math.round(w.accuracy * 100)}%</span>
            <button class="lv-btn sm lv-btn--primary" onclick={() => startWeakDrill(w.root)} title="针对该考点立即开启专项靶向刷题"><Icon name="play" size={12} /> {t("u1252.ReportTab.20", "专项特训")}</button>
            <button class="lv-btn sm lv-btn--ghost" onclick={() => drillWeak(w.root)} title={t("report.drillKp")}>{t("report.drillKp")}</button>
          </div>
        {/each}
      </div>
    {/if}

    {#if calib && (calib.rows.length || calib.unreported)}
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "knowledge"}>
        <b>{t("report.calibration")}</b>
        <p class="lv-muted" style="margin:0 0 8px">{t("report.calibrationHint")}</p>
        {#each calib.rows as r, _i (_i)}
          <!-- 44-02：样本门槛 UI——不足 3 题的档位淡化并标注（不参与 spread 但仍如实显示） -->
          <div class="lv-row" style="margin:4px 0" class:low-sample={r.attempts < 3}
            title={r.attempts < 3 ? t("report.lowSampleTip") : ""}>
            <span class="lv-chip num">{t("confidence." + r.confidence)}</span>
            <div class="progress" style="flex:1"><i class:ok={r.accuracy >= 80} class:mid={r.accuracy >= 50 && r.accuracy < 80} class:low={r.accuracy < 50} style="width:{r.accuracy}%"></i></div>
            <span class="num lv-muted" style="width:130px">{r.accuracy}% · {r.attempts} {t("browse.count")}{r.attempts < 3 ? " · " + t("report.lowSample") : ""}</span>
            {#if r.assisted}
              <span class="lv-chip lv-chip--amb num" title={t("report.assistedTip")}><Icon name="bulb" size={11} /> {r.assisted}</span>
            {/if}
          </div>
        {/each}
        {#if calib.rows.some((r) => r.confidence === "sure" && r.accuracy < 80 && r.attempts > 0)}
          <!-- 44-02 lite：确定-错 下钻（低样本不误导，样本门槛沿用校准卡口径） -->
          <button class="lv-btn sm lv-btn--ghost" style="margin-top:4px;display:inline-flex;align-items:center;gap:4px" onclick={() => cwOpen = !cwOpen}>
            <Icon name={cwOpen ? "arrow-down" : "chev-right"} size={11} />
            <span>{t("report.cwDrill")}</span>
          </button>
          {#if cwOpen}
            <div class="lv-row" style="margin:6px 0 0;flex-direction:column;align-items:stretch;gap:var(--lv-space-1)">
              {#each cwList as c, _ci (_ci)}
                {@const stem = questionMap.get(c.qid)?.stem}
                <div class="lv-error-row" style="white-space:normal" title={stem ?? c.qid}>
                  <b class="num" style="display:inline-flex;align-items:center;color:var(--lv-red)"><Icon name="close" size={13} /></b> {stem ? stem.slice(0, 70) : c.qid}
                  {#if c.myAnswer}<span class="lv-muted"> · {t("session.myAnswer")}: {c.myAnswer}</span>{/if}
                  <span class="lv-muted num"> · {new Date(c.ts).toLocaleDateString()}</span>
                </div>
              {:else}
                <span class="lv-muted num">{t("report.cwEmpty")}</span>
              {/each}
            </div>
          {/if}
        {/if}
        {#if calib.rows.some((r) => (r.confidence === "fuzzy" || r.confidence === "guess") && r.accuracy > 0 && r.attempts > 0)}
          <!-- 44-02 lite 对偶：不确定-对 下钻（运气/直觉 vs 真实掌握） -->
          <button class="lv-btn sm lv-btn--ghost" style="margin-top:4px;display:inline-flex;align-items:center;gap:4px" onclick={() => ucOpen = !ucOpen}>
            <Icon name={ucOpen ? "arrow-down" : "chev-right"} size={11} />
            <span>{t("report.ucDrill")}</span>
          </button>
          {#if ucOpen}
            <div class="lv-row" style="margin:6px 0 0;flex-direction:column;align-items:stretch;gap:var(--lv-space-1)">
              {#each ucList as u, _ui (_ui)}
                {@const stem = questionMap.get(u.qid)?.stem}
                <div class="lv-row" style="margin:0;white-space:normal" title={stem ?? u.qid}>
                  <span class="lv-chip num">{t("confidence." + u.confidence)}</span>
                  <span style="font-size:var(--lv-font-size-meta)">{stem ? stem.slice(0, 70) : u.qid}</span>
                  <span class="lv-muted num"> · {new Date(u.ts).toLocaleDateString()}</span>
                </div>
              {:else}
                <span class="lv-muted num">{t("report.ucEmpty")}</span>
              {/each}
            </div>
          {/if}
        {/if}
        {#if calib.spread != null}
          <div class="lv-row" style="margin:6px 0 0">
            <span class="lv-chip num" class:acc={calib.spread >= 20}>Δ {t("report.calibSpread")} {calib.spread}%</span>
          </div>
        {/if}
        {#if calib.unreported}
          <p class="lv-muted num" style="margin:6px 0 0">{t("report.calibUnreported").replace("{n}", String(calib.unreported))}</p>
        {/if}
      </div>
    {/if}

    {#if recall && recall.pairs > 0}
      <!-- 39-08 lite：延迟独立回忆（错后隔日首次作答口径；受助单列防虚增留存） -->
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "knowledge"}>
        <b>{t("report.recallTitle")}</b>
        <p class="lv-muted" style="margin:0 0 8px;font-size:var(--lv-font-size-caption)">{t("report.recallHint")}</p>
        <div class="lv-row" style="margin:4px 0">
          <span class="lv-chip num">{t("report.recallPairs").replace("{n}", String(recall.pairs))}</span>
          <span class="lv-chip acc num">{t("report.recallIndependent").replace("{n}", String(recall.independentRecall))}</span>
          {#if recall.assistedCorrect}<span class="lv-chip lv-chip--amb num">{t("report.recallAssisted").replace("{n}", String(recall.assistedCorrect))}</span>{/if}
          {#if recall.stillWrong}<span class="lv-chip lv-chip--red num">{t("report.recallWrong").replace("{n}", String(recall.stillWrong))}</span>{/if}
          <span class="lv-chip num">{t("report.recallRate").replace("{n}", String(recall.rate ?? 0))}</span>
        </div>
      </div>
    {/if}

    {#if exposure && exposure.attempts > 0}
      <!-- 52-02/114-01 呈现端：独立/受助/先回忆三口径分栏（互不混算） -->
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"}>
        <b>{t("report.exposureTitle")}</b>
        <p class="lv-muted" style="margin:0 0 8px;font-size:var(--lv-font-size-caption)">{t("report.exposureHint")}</p>
        <div class="lv-row" style="margin:4px 0">
          <span class="lv-chip acc num">{t("report.exposureIndependent").replace("{n}", String(exposure.independent))}</span>
          {#if exposure.assisted}<span class="lv-chip lv-chip--amb num">{t("report.exposureAssisted").replace("{n}", String(exposure.assisted))}</span>{/if}
          {#if exposure.recallFirst}<span class="lv-chip num">{t("report.exposureRecall").replace("{n}", String(exposure.recallFirst))}</span>{/if}
          <span class="lv-chip num">{t("report.exposureTotal").replace("{n}", String(exposure.attempts))}</span>
        </div>
      </div>
    {/if}

    {#if openActionList.length}
      <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"}>
        <div class="lv-row" style="justify-content:space-between;align-items:center;margin:0 0 6px;flex-wrap:wrap;gap:6px">
          <b style="margin:0">{t("action.title")}（{openActionList.length}）</b>
          <div class="lv-row" style="margin:0;gap:6px">
            <button type="button" class="lv-btn sm lv-btn--ghost" disabled={syncReportDocsBusy} onclick={pullDocActions} title={t("report.pullCheckedTip", "从思源《03 备考行动与复盘日志》拉取任务块勾选完成状态")}>
              <Icon name="check" size={12} /> {t("u1252.ReportTab.21", "从思源拉取勾选")}
            </button>
            <button type="button" class="lv-btn sm lv-btn--ghost" disabled={syncReportDocsBusy} onclick={syncReportDocsToSiYuan} title={t("report.syncJournalTip", "将待办行动清单与错题反思同步至《03 备考行动与复盘日志》思源文档")}>
              <Icon name="save" size={12} /> {syncReportDocsBusy ? "…" : "同步至思源日志"}
            </button>
            {#if lastJournalDocId}
              <button type="button" class="lv-btn sm lv-btn--ghost" title={t("report.openJournalTip", "打开复盘日志（右键呼出原生菜单）")} onclick={() => openInSiYuan(lastJournalDocId)} oncontextmenu={(e) => void openNativeDocMenu(e, lastJournalDocId)}>
                <Icon name="link" size={12} /> {t("u1252.ReportTab.22", "打开复盘日志 ↗")}
              </button>
            {/if}
          </div>
        </div>
        <p class="lv-muted" style="margin:0 0 8px">{t("action.hint")}</p>
        {#each openActionList.slice(0, 10) as a, _i (_i)}
          {@const aq = a.qid ? questionMap.get(a.qid) : undefined}
          <div class="lv-row" style="margin:4px 0">
            <span class="lv-chip num">{t("action.kind." + a.kind)}</span>
            <span style="flex:1;min-width:140px">{a.detail}</span>
            {#if aq?.blockId}
              <button type="button" class="lv-btn sm lv-btn--ghost" title={t("report.openBlockTip", "在思源笔记中打开并高亮原题块（按住 Ctrl/Cmd 点击可在右侧分屏打开，右键呼出原生菜单）")} onclick={(e) => openInSiYuan(aq.rootId || "", aq.blockId, { event: e })} oncontextmenu={(e) => void openNativeDocMenu(e, aq.rootId || aq.blockId)}>
                <Icon name="pin" size={12} /> {t("u1252.ReportTab.23", "原题 ↗")}
              </button>
            {/if}
            {#if a.qid}<button class="lv-btn sm" disabled={!!actionBusyId} aria-busy={actionBusyId === a.id} onclick={() => redoAction(a)}><Icon name="rotate" size={13} /> {actionBusyId === a.id ? t("action.working", "处理中…") : t("action.kind.redo")}</button>{/if}
            <button class="lv-btn sm" disabled={!!actionBusyId} aria-busy={actionBusyId === a.id} onclick={() => finishAction(a.id)} style="display:inline-flex;align-items:center;gap:4px">{#if actionBusyId === a.id}…{:else}<Icon name="check" size={13} />{/if} <span>{t("action.doneBtn")}</span></button>
            <button class="lv-btn sm lv-btn--ghost" disabled={!!actionBusyId} aria-busy={actionBusyId === a.id} aria-label={t("action.dismiss")} title={t("action.dismiss")} onclick={() => dropAction(a.id)}>{#if actionBusyId === a.id}…{:else}<Icon name="close" size={13} />{/if}</button>
          </div>
        {/each}
        {#if openActionList.length > 10}
          <p class="lv-muted num" style="margin:6px 0 0">… +{openActionList.length - 10}</p>
        {/if}
      </div>
    {/if}

    {#if mockHistory.length >= 2}
    <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"}>
        <b>{t("mock.history")}</b>
        <p class="lv-muted">{t("mock.historyScope", "历史记录可能来自不同题库、卷面或时长，百分比仅供回看，不直接比较进步或能力。")}</p>
        <svg viewBox="0 0 300 110" style="width:100%;max-width:420px;display:block;overflow:visible" role="img" aria-label={t("mock.history")}>
          <defs>
            <linearGradient id="lv-mock-history-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--lv-data-accent)" stop-opacity="0.2" />
              <stop offset="100%" stop-color="var(--lv-data-accent)" stop-opacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" y1="105" x2="300" y2="105" stroke="var(--lv-border-subtle)" stroke-width="0.8" />
          <polygon
            points={`0,105 ${mockHistory.map((h, i) => `${(i / Math.max(1, mockHistory.length - 1)) * 300},${100 - Math.round(h.percent)}`).join(" ")} 300,105`}
            fill="url(#lv-mock-history-fill)"
          />
          <polyline
            points={mockHistory.map((h, i) => `${(i / Math.max(1, mockHistory.length - 1)) * 300},${100 - Math.round(h.percent)}`).join(" ")}
            fill="none"
            stroke="var(--lv-data-accent)"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          {#each mockHistory as h, i (i)}
            <circle
              cx={(i / Math.max(1, mockHistory.length - 1)) * 300}
              cy={100 - Math.round(h.percent)}
              r="3.5"
              fill="var(--lv-data-accent)"
              stroke="var(--lv-surface)"
              stroke-width="2"
            >
              <title>{h.name ?? `第${i+1}次`} · {Math.round(h.percent)}%</title>
            </circle>
          {/each}
        </svg>
        <!-- 45-08 同口径：模考历史也提供数据表等价物（与趋势/热力/时段一致），读屏与打印取同一快照 -->
        <div class="lv-row" style="margin:4px 0 0">
          <button class="lv-btn sm lv-btn--ghost" aria-expanded={tableOpen === "mockhist"} onclick={() => tableOpen = tableOpen === "mockhist" ? "" : "mockhist"}><Icon name="table" size={13} /> {t("data.table")}</button>
        </div>
        {#if tableOpen === "mockhist"}
          <table class="lv-dtable">
            <thead><tr><th>{t("report.mockDate")}</th><th>{t("report.mockRound")}</th><th>{t("report.accuracy")}</th></tr></thead>
            <tbody>
              {#each mockHistory as h, i (i)}
                <tr>
                  <td class="num">{h.startedAt ? new Date(h.startedAt).toLocaleDateString() : "—"}</td>
                  <td>{h.name ?? t("report.mockRoundIndex", "第{n}次", { n: i + 1 })}</td>
                  <td class="num">{Math.round(h.percent)}%{#if h.pass}<Icon name="check" size={11} />{/if}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    {/if}

    <div class="lv-card lv-section" class:lv-report-section--hidden={reportSection !== "evidence"}>
      <b>{t("report.hourly")}</b>
      <svg viewBox="0 0 300 46" style="width:100%;max-width:420px;display:block;overflow:visible" role="img" aria-label={t("report.hourly")}>
        <defs>
          <linearGradient id="lv-hourly-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--lv-data-accent)" stop-opacity="0.2" />
            <stop offset="100%" stop-color="var(--lv-data-accent)" stop-opacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1="42" x2="300" y2="42" stroke="var(--lv-border-subtle)" stroke-width="0.8" />
        {#if hours.some((n) => n > 0)}
          <polygon
            points={`0,42 ${hoursSvg} 300,42`}
            fill="url(#lv-hourly-fill)"
          />
        {/if}
        <polyline points={hoursSvg} fill="none" stroke="var(--lv-data-accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div class="lv-row" style="margin:4px 0 0">
        <button class="lv-btn sm lv-btn--ghost" aria-expanded={tableOpen === "hourly"} onclick={() => tableOpen = tableOpen === "hourly" ? "" : "hourly"}><Icon name="table" size={13} /> {t("data.table")}</button>
        <button class="lv-btn sm lv-btn--ghost" onclick={() => downloadChartCsv(hourlyToCsv(hours), "hourly")}><Icon name="export" size={13} /> CSV</button>
      </div>
      {#if tableOpen === "hourly"}
        <div class="lv-row" style="margin:6px 0 0;flex-direction:column;align-items:stretch;gap:2px;max-height:180px;overflow:auto">
          {#if hours.some((n) => n > 0)}
            {#each hours.map((n, i) => [i, n] as const).filter(([, n]) => n > 0) as [h, n], _i (_i)}
              <span class="lv-muted num">{String(h).padStart(2, "0")}:00 · {n}</span>
            {/each}
          {:else}<span class="lv-muted" role="status">{t("report.noData")}</span>{/if}
        </div>
      {/if}
      <div class="lv-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;align-items:center">
        <button class="lv-btn sm" disabled={reportBusy || reportRefreshing} onclick={writeDaily} title={t("report.dailyScope", "写入当前题库今日作答的战报，与上方日期筛选无关。")}>
          <Icon name="table" size={14} /> {reportBusy ? "…" : t("report.writeDaily")}
        </button>
        <button class="lv-btn sm lv-btn--ghost" disabled={syncReportDocsBusy || reportRefreshing} onclick={syncReportDocsToSiYuan} title="将《00 题库总览与考纲导航》与《03 备考行动与复盘日志》同步写入思源笔记文档">
          <Icon name="book" size={14} /> {syncReportDocsBusy ? "…" : "同步总览与复盘日志到思源"}
        </button>
        {#if lastDailyDocId}
          <button type="button" class="lv-btn sm lv-btn--ghost" title={t("report.openDailyTip", "打开今日战报（右键呼出原生菜单）")} onclick={() => openInSiYuan(lastDailyDocId)} oncontextmenu={(e) => void openNativeDocMenu(e, lastDailyDocId)}>
            <Icon name="link" size={12} /> {t("u1252.ReportTab.24", "打开今日战报 ↗")}
          </button>
        {/if}
        {#if lastOverviewDocId}
          <button type="button" class="lv-btn sm lv-btn--ghost" title={t("report.openOverviewTip", "打开题库总览（右键呼出原生菜单）")} onclick={() => openInSiYuan(lastOverviewDocId)} oncontextmenu={(e) => void openNativeDocMenu(e, lastOverviewDocId)}>
            <Icon name="compass" size={12} /> {t("u1252.ReportTab.25", "打开题库总览 ↗")}
          </button>
        {/if}
        {#if lastJournalDocId}
          <button type="button" class="lv-btn sm lv-btn--ghost" title={t("report.openJournalTip", "打开复盘日志（右键呼出原生菜单）")} onclick={() => openInSiYuan(lastJournalDocId)} oncontextmenu={(e) => void openNativeDocMenu(e, lastJournalDocId)}>
            <Icon name="clipboard" size={12} /> {t("u1252.ReportTab.26", "打开复盘日志 ↗")}
          </button>
        {/if}
      </div>
      <p class="lv-muted lv-daily-report-scope">{t("report.dailyScope", "写入当前题库今日作答的战报，与上方日期筛选无关。")}</p>
      <button class="lv-btn sm lv-btn--ghost" style="margin-top:8px" disabled={diagnosticsBusy} aria-busy={diagnosticsBusy} onclick={exportDiagnostics}>
        <Icon name="activity" size={13} /> {diagnosticsBusy ? t("diag.exporting", "正在生成诊断信息…") : t("diag.export")}
      </button>
      <!-- 69-01/69-06/58-01 lite：存储占用 / 数据体检 / 数据出库 -->
      <button class="lv-btn sm lv-btn--ghost" style="margin-top:8px" disabled={storageBusy} aria-expanded={storageOpen} onclick={() => void toggleStorage()}>
        <Icon name="save" size={13} /> {storageBusy ? "…" : storageOpen ? t("data.hideStorage") : t("data.showStorage")}{#if storageRows.length}&nbsp;· {storageTotalKb} KB{/if}
      </button>
      {#if storageOpen}
        {#if storageBusy}
          <p class="lv-muted" role="status" aria-busy="true" style="margin:6px 0 0">{t("data.storageLoading", "正在读取插件存储占用…")}</p>
        {:else if storageError}
          <div class="lv-error" role="alert" style="margin:6px 0 0;overflow-wrap:anywhere">
            <span>{t("data.storageReadError", "读取存储占用失败")}: {storageError}</span>
            <button class="lv-btn sm lv-btn--ghost" style="margin-left:8px" disabled={storageBusy} onclick={() => void loadStorage()}>
              <Icon name="rotate" size={13} /> {storageBusy ? "…" : t("data.auditRetry", "重试")}
            </button>
          </div>
        {:else if storageRows.length}
          <div class="lv-row" style="margin:6px 0 0">
            {#each storageRows as r, _i (_i)}
              <span class="lv-chip num" class:lv-chip--amb={!r.present} class:lv-chip--red={!!r.error} title={r.error ? `${r.key}: ${r.error}` : r.key}>{r.key} · {r.error ? t("data.storageUnknown", "读取失败") : `${Math.round(r.bytes / 1024 * 10) / 10}K`}</span>
            {/each}
          </div>
        {:else}
          <div class="lv-empty" role="status" style="margin-top:6px;padding:12px">
            <div class="lv-empty-icon"><Icon name="save" size={18} /></div>
            <span>{t("data.storageEmpty", "没有可显示的存储记录")}</span>
            <button class="lv-btn sm lv-btn--ghost" style="margin-top:6px" disabled={storageBusy} onclick={() => void loadStorage()}>
              <Icon name="rotate" size={13} /> {t("data.auditRetry", "重新读取")}
            </button>
          </div>
        {/if}
        <div class="lv-muted" style="margin-top:4px;font-size:var(--lv-font-size-caption)">{t("data.storageNote")}</div>
      {/if}
      <button class="lv-btn sm lv-btn--ghost" style="margin-top:8px" disabled={auditBusy} aria-busy={auditBusy} onclick={() => void runDataAudit()}>
        {auditBusy ? "…" : t("data.audit")}
      </button>
      {#if auditBusy}
        <p class="lv-muted" role="status" aria-busy="true" style="margin:6px 0 0">{t("data.auditLoading", "正在扫描题库与作答流水…")}</p>
      {:else if auditError}
        <div class="lv-error" role="alert" style="margin:6px 0 0;overflow-wrap:anywhere">
          <span>{t("data.auditReadError", "数据体检失败")}: {auditError}</span>
          <button class="lv-btn sm lv-btn--ghost" style="margin-left:8px" disabled={auditBusy} onclick={() => void runDataAudit()}>
            <Icon name="rotate" size={13} /> {t("data.auditRetry", "重试")}
          </button>
        </div>
      {/if}
      {#if auditSkippedBanks > 0 && !auditBusy && !auditError}
        <div class="lv-error" role="alert" style="margin:6px 0 0;overflow-wrap:anywhere">
          <span>{t("data.auditPartial", "有 {n} 个题库读取失败，本次体检结果不完整。请重试。").replace("{n}", String(auditSkippedBanks))}</span>
          <button class="lv-btn sm lv-btn--ghost" style="margin-left:8px" disabled={auditBusy} onclick={() => void runDataAudit()}>
            <Icon name="rotate" size={13} /> {t("data.auditRetry", "重试")}
          </button>
        </div>
      {/if}
      {#if auditResult}
        <div class="lv-row" style="margin:6px 0 0" role="status">
          <span class="lv-chip num">{t("data.auditEvents").replace("{n}", String(auditResult.events))}</span>
          {#if auditResult.problemCount === 0}
            <span class="lv-chip acc" style="display:inline-flex;align-items:center;gap:4px"><Icon name="check" size={12} /> {t("data.auditClean")}</span>
          {:else}
            {#if auditResult.duplicateEids}<span class="lv-chip lv-chip--red num">{t("data.auditDup").replace("{n}", String(auditResult.duplicateEids))}</span>{/if}
            {#if auditResult.badEvents}<span class="lv-chip lv-chip--red num">{t("data.auditBad").replace("{n}", String(auditResult.badEvents))}</span>{/if}
            {#if auditResult.futureEvents}<span class="lv-chip lv-chip--amb num">{t("data.auditFuture").replace("{n}", String(auditResult.futureEvents))}</span>{/if}
          {/if}
          {#if auditResult.orphanEvents}<span class="lv-chip num" title={t("data.auditOrphanTip")}>{t("data.auditOrphan").replace("{n}", String(auditResult.orphanEvents))}</span>{/if}
        </div>
      {/if}
      <button class="lv-btn sm lv-btn--ghost" style="margin-top:8px" disabled={exportBusy} onclick={() => void exportAllData()}>
        <Icon name="export" size={14} /> {t("data.export")}
      </button>
      <button type="button" class="lv-btn sm lv-btn--ghost" style="margin-top:8px" disabled={vaultBackupBusy} aria-busy={vaultBackupBusy} onclick={() => void runVaultBackupNow()}>
        <Icon name="save" size={14} /> {vaultBackupBusy ? "正在备份…" : "立即备份到跨机容灾中心"}
      </button>
      <button type="button" class="lv-btn sm lv-btn--ghost" style="margin-top:8px" onclick={openVaultRestoreWizard}>
        <Icon name="rotate" size={14} /> {t("u1252.ReportTab.27", "全生态跨机恢复向导")}
      </button>
      <button class="lv-btn sm" style="margin-top:8px;color:var(--lv-red);border-color:color-mix(in srgb, var(--lv-red) 35%, var(--lv-border))" disabled={purgeBusy} onclick={() => void purgeAllData()}>
        {purgeBusy ? "…" : t("data.purge")}
      </button>
      {#if purgeReceipts.length}
        <!-- 58-03/U30：逐对象回执（不冒充全部删除）；重载思源后内存态归零 -->
        <div class="lv-row" style="margin:6px 0 0" role="status">
          {#each purgeReceipts as r, _i (_i)}
            <span class="lv-chip num" class:lv-chip--red={!r.ok} title={r.key} style="display:inline-flex;align-items:center;gap:3px">
              <span>{r.key}</span>
              <Icon name={r.ok ? "check" : "close"} size={11} />
            </span>
          {/each}
        </div>
        <div class="lv-muted" style="margin-top:4px;font-size:var(--lv-font-size-caption)">{t("data.purgeNote")}</div>
      {/if}
    </div>

  {/if}
</div>
  </div>
  <Palette commands={paletteCommands} bind:open={paletteOpen} {t} />
</div>
</div>

<style>
  .lv-report-topbar { flex-wrap: nowrap !important; overflow: visible; gap: 6px; }
  .lv-report-topbar > .lv-crumbs { flex: 0 1 auto !important; min-width: 0; white-space: nowrap; overflow: hidden; }
  .lv-report-topbar > .lv-crumbs .lv-crumb { max-width: 110px; }
  .lv-report-topbar .lv-report-picker-group { flex: 0 1 auto; flex-wrap: nowrap !important; min-width: 0; overflow: visible; }
  /* 两个下拉按当前值/选项文案完整展示：题库下拉放宽到 220px，时间范围至少 112px（「全部时间」不再截成「全部…」） */
  .lv-report-topbar .lv-report-picker-group .lv-select { width: auto; max-width: 220px !important; min-width: 0; text-overflow: clip; }
  .lv-report-topbar .lv-report-picker-group .lv-range-select { min-width: 112px; max-width: 160px !important; }
  .lv-report-topbar .lv-btn,
  .lv-report-topbar .lv-chip { white-space: nowrap; flex-shrink: 0; }
  /* 容器变窄（≤1180）时顶栏允许自然折行，避免放宽下拉后挤压/溢出其它按钮 */
  @container lv-exam (max-width: 1180px) {
    .lv-report-topbar { flex-wrap: wrap !important; height: auto !important; row-gap: 4px !important; }
  }
  /* EX-04：移动端复盘顶栏分两行——第一行菜单/命令面板/更多/关闭，第二行时间范围 + 题库下拉各占满可读宽度 */
  @container lv-exam (max-width: 680px) {
    .lv-report-topbar { flex-wrap: wrap !important; height: auto !important; row-gap: 4px !important; }
    .lv-report-topbar .lv-palette-btn { order: 2; margin-left: auto; }
    .lv-report-topbar .lv-report-mobile-more { order: 3; }
    .lv-report-topbar .lv-mobile-close-btn { order: 4; margin-left: 0 !important; }
    .lv-report-topbar .lv-report-picker-group {
      order: 5;
      flex: 1 1 100% !important;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      overflow: visible;
      gap: 6px !important;
    }
    .lv-report-topbar .lv-report-picker-group .lv-select {
      flex: 1 1 0;
      width: auto;
      min-width: 0;
      max-width: none !important;
      height: 44px;
    }
    .lv-report-topbar .lv-report-picker-group .lv-select.lv-range-select {
      flex: 0 0 auto;
      min-width: 112px;
      max-width: 46% !important;
    }
    .lv-report-topbar .lv-report-picker-group .lv-btn {
      width: 44px;
      min-width: 44px;
      height: 44px;
      min-height: 44px;
    }
  }
  @container lv-exam (max-width: 1320px) {
    .lv-report-topbar .lv-scope-hint,
    .lv-report-topbar .lv-report-data-chip { display: none; }
  }
  @container lv-exam (max-width: 1240px) {
    .lv-report-topbar .lv-palette-label,
    .lv-report-topbar .lv-palette-btn .lv-kbd,
    .lv-report-topbar .lv-topbar-btn-label { display: none; }
  }
  .lv-pad { padding: var(--lv-space-4) 22px var(--lv-space-9); overflow: auto; }
  .lv-report-tabs { display: flex; box-sizing: border-box; gap: 3px; margin: 10px 0 14px; padding: 3px 4px; border: 1px solid var(--lv-border); border-radius: var(--lv-r-2); background: var(--lv-surface-2); width: fit-content; max-width: 100%; overflow-x: auto; box-shadow: var(--lv-inset-subtle, inset 0 1px 0 transparent); }
  .lv-report-tab { min-height: 36px; padding: 4px 14px; border: 0; border-radius: var(--lv-r-1); color: var(--lv-text-3); background: transparent; font-size: var(--lv-font-size-body-compact); font-weight: 600; white-space: nowrap; cursor: pointer; transition: transform var(--lv-dur-micro) var(--lv-ease-out), background var(--lv-dur-micro) var(--lv-ease-out), border-color var(--lv-dur-micro) var(--lv-ease-out), box-shadow var(--lv-dur-micro) var(--lv-ease-out), color var(--lv-dur-micro) var(--lv-ease-out), opacity var(--lv-dur-micro) var(--lv-ease-out); }
  .lv-report-tab .lv-tab-inner { display: inline-flex; align-items: center; gap: 6px; }
  .lv-report-tab:hover { color: var(--lv-text); background: var(--lv-surface); }
  .lv-report-tab.active { color: var(--lv-accent); background: var(--lv-surface); box-shadow: var(--lv-sh-1); }
  .lv-report-section--hidden { display: none !important; }
  .lv-report-overview-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--lv-space-3); align-items: stretch; margin-bottom: 12px; }
  .lv-report-overview-grid.has-both { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lv-report-overview-grid > .lv-card { margin-bottom: 0; }
  .lv-report-next { display: flex; align-items: center; justify-content: space-between; gap: var(--lv-space-4); padding: 16px 20px; border-left: 3.5px solid var(--lv-accent); border-color: color-mix(in srgb, var(--lv-accent) 26%, var(--lv-border)); background: color-mix(in srgb, var(--lv-accent-soft) 55%, var(--lv-surface)); box-shadow: var(--lv-sh-1), var(--lv-inset-highlight, inset 0 1px 0 transparent); }
  .lv-report-next b { display: block; margin-top: 3px; font-size: var(--lv-font-size-h3); }
  .lv-report-next p { margin: 4px 0 0; }
  .lv-daily-report-scope { max-width: 480px; margin: 4px 0 10px; }
  .lv-report-week-scope { margin: 0 0 8px; font-size: var(--lv-font-size-caption); line-height: 1.5; }
  @container lv-exam (max-width: 960px) { .lv-report-overview-grid.has-both { grid-template-columns: minmax(0, 1fr); } }
  @container lv-exam (max-width: 680px) {
    .lv-card,
    .lv-section,
    .lv-radar-container,
    .lv-dtable {
      min-width: 0;
      max-width: 100%;
    }
    .lv-card {
      padding: 14px 12px;
    }
    .lv-heat-scroll {
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      max-width: 100%;
      padding-bottom: 4px;
    }
    .lv-heat-grid,
    .lv-heat-months {
      gap: 2px;
      min-width: max(100%, calc(24px + var(--lv-heat-cols, 53) * 9px));
    }
    .lv-quad-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .lv-quad {
      padding: 12px 14px;
    }
    .lv-quad .v {
      font-size: 24px;
    }
    .lv-quad .l {
      font-size: 12px;
    }
  }
  @container lv-exam (max-width: 600px) { .lv-report-tabs { width: 100%; } .lv-report-tab { flex: 1 0 auto; } .lv-report-next { align-items: flex-start; flex-direction: column; } }
  /* .lv-btn/.lv-select 外观基线上收 lv-base.scss（修复暗色露 UA 白底） */
  .lv-card-title { display: inline-flex; align-items: center; gap: var(--lv-space-compact); }
  .lv-inline-icon { display: inline-flex; margin-right: 5px; }
  .lv-card { background: var(--lv-surface); border: 1px solid var(--lv-border-subtle, var(--lv-border)); border-radius: var(--lv-r-3); padding: var(--lv-space-5) 22px; box-shadow: var(--lv-sh-card, var(--lv-sh-1)), var(--lv-inset-card); transition: box-shadow var(--lv-dur-view) var(--lv-ease-out), transform var(--lv-dur-micro) var(--lv-ease-out), border-color var(--lv-dur-micro) var(--lv-ease-out); margin-bottom: var(--lv-space-3); }
  .lv-row.low-sample { opacity: .55; }
  .lv-section b { display: block; font-size: var(--lv-font-size-h3); font-weight: var(--lv-font-weight-semibold); letter-spacing: -.2px; margin-bottom: 12px; }
  /* —— 63-01 四象限（现代微质感指标卡） —— */
  .lv-quad-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--lv-space-3); }
  .lv-quad { border: 1px solid var(--lv-border-subtle, var(--lv-border)); border-radius: var(--lv-r-card, 20px); padding: 18px 20px; background: var(--lv-surface); box-shadow: var(--lv-sh-card), var(--lv-inset-card); display: flex; flex-direction: column; gap: var(--lv-space-2); transition: transform var(--lv-dur-micro) var(--lv-ease-out), box-shadow var(--lv-dur-micro) var(--lv-ease-out); }
  .lv-quad:hover { transform: translateY(-1px); box-shadow: var(--lv-sh-2); }
  .lv-quad .v { font-size: 32px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.05; font-variant-numeric: tabular-nums; }
  .lv-quad .l { font-size: 12px; color: var(--lv-text-3); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
  .lv-quad--grn { background: color-mix(in srgb, var(--lv-green-soft) 22%, var(--lv-surface)); border-color: color-mix(in srgb, var(--lv-green) 20%, var(--lv-border)); } .lv-quad--grn .v { color: var(--lv-green); }
  .lv-quad--red { background: color-mix(in srgb, var(--lv-red-soft) 22%, var(--lv-surface)); border-color: color-mix(in srgb, var(--lv-red) 20%, var(--lv-border)); } .lv-quad--red .v { color: var(--lv-red); }
  .lv-quad--amb { background: color-mix(in srgb, var(--lv-amber-soft) 22%, var(--lv-surface)); border-color: color-mix(in srgb, var(--lv-amber) 20%, var(--lv-border)); } .lv-quad--amb .v { color: var(--lv-amber-deep); }
  @container lv-exam (max-width: 960px) { .lv-quad-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @container lv-exam (max-width: 759px) { .lv-quad { padding: 10px 12px; } .lv-quad .v { font-size: 20px; } }
  .lv-heat-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
  .lv-heat-head b { margin-bottom: 0; }
  .lv-heat-summary { font-size: var(--lv-font-size-caption); color: var(--lv-text-3); }
  .lv-heat-months { display: grid; grid-template-columns: 22px repeat(var(--lv-heat-cols, 53), minmax(0, 1fr)); min-width: max(100%, calc(24px + var(--lv-heat-cols, 53) * 10px)); height: 16px; gap: 2.5px; font-size: var(--lv-font-size-caption); color: var(--lv-text-3); white-space: nowrap; }
  .lv-heat-months span { grid-row: 1; }
  .lv-heat-grid { display: grid; grid-template-columns: 22px repeat(var(--lv-heat-cols, 53), minmax(0, 1fr)); grid-template-rows: repeat(7, auto); grid-auto-flow: column; gap: 2.5px; min-width: max(100%, calc(24px + var(--lv-heat-cols, 53) * 10px)); }
  .lv-heat-weekday { display: flex; align-items: center; justify-content: flex-end; padding-right: 4px; font-size: var(--lv-font-size-caption); line-height: 1; color: var(--lv-text-3); user-select: none; }
  .lv-heat-pad { aspect-ratio: 1; }
  /* 空格子 = 卡片上的轻微抬升（border 混合），暗色不再呈黑洞；有值格子在抬升底上叠主色 */
  .lv-heat-cell { appearance: none; border: 0; padding: 0; margin: 0; aspect-ratio: 1; min-width: 0; border-radius: 3px; background: color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface)); transition: transform var(--lv-dur-micro) var(--lv-ease-out), filter var(--lv-dur-micro) var(--lv-ease-out), box-shadow var(--lv-dur-micro) var(--lv-ease-out); position: relative; cursor: pointer; }
  .lv-heat-cell:hover { transform: scale(1.15); filter: brightness(1.1); z-index: 3; box-shadow: 0 0 4px color-mix(in srgb, var(--lv-accent) 40%, transparent); }
  .lv-heat-cell:focus-visible { outline: 2px solid var(--lv-accent); outline-offset: 1px; z-index: 4; }
  .lv-heat-cell.l1 { background: color-mix(in srgb, var(--lv-accent) 26%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-cell.l2 { background: color-mix(in srgb, var(--lv-accent) 48%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-cell.l3 { background: color-mix(in srgb, var(--lv-accent) 72%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-cell.l4 { background: var(--lv-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--lv-accent) 40%, transparent); }
  .lv-heat-cell.is-today { box-shadow: 0 0 0 1.5px var(--lv-accent); }
  .lv-heat-detail { min-height: 16px; margin-top: 4px; font-size: var(--lv-font-size-caption); color: var(--lv-text-2); }
  .lv-heat-legend { display: flex; align-items: center; gap: 4px; margin-top: 2px; font-size: var(--lv-font-size-caption); color: var(--lv-text-3); }
  .lv-heat-sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface)); }
  .lv-heat-sw.l1 { background: color-mix(in srgb, var(--lv-accent) 26%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-sw.l2 { background: color-mix(in srgb, var(--lv-accent) 48%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-sw.l3 { background: color-mix(in srgb, var(--lv-accent) 72%, color-mix(in srgb, var(--lv-border) 45%, var(--lv-surface))); }
  .lv-heat-sw.l4 { background: var(--lv-accent); }
  .lv-heat-table-wrap { margin-top: 6px; max-height: 180px; overflow: auto; }
  .lv-heat-table-wrap caption { text-align: left; padding: 6px 4px; color: var(--lv-text-3); font-size: var(--lv-font-size-caption); }
  .progress { height: 7px; border-radius: var(--lv-radius-pill); background: var(--lv-surface-2); box-shadow: inset 0 1px 2px color-mix(in srgb, var(--lv-text) 10%, transparent); overflow: hidden; }
  .progress i { display: block; height: 100%; border-radius: var(--lv-radius-pill); background: var(--lv-accent); }
  .progress i.ok { background: var(--lv-green); }
  .progress i.mid { background: var(--lv-amber); }
  .progress i.low { background: var(--lv-red); }
  /* —— 考点掌握度行：五列栅格（考点/条/掌握度/题数/独立题·覆盖），窄屏末列折行 —— */
  .lv-mastery-row { display: grid; grid-template-columns: 88px minmax(0, 1fr) 52px 64px minmax(0, 150px); gap: var(--lv-space-relaxed); align-items: center; margin: 8px 0; font-size: var(--lv-font-size-meta); }
  .lv-mastery-row > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lv-mastery-row > span.num { text-align: right; font-variant-numeric: tabular-nums; }
  @container lv-exam (max-width: 720px) {
    .lv-mastery-row { grid-template-columns: 72px minmax(0, 1fr) 44px 52px; }
    .lv-mastery-row > span:last-child { grid-column: 2 / -1; padding-left: 0; text-align: left; }
  }
  .lv-report-more-trigger { width: 36px; min-width: 36px; height: 36px; min-height: 36px; padding: 0; justify-content: center; }
  @container lv-exam (max-width: 759px) {
    .lv-report-more-trigger { width: 44px; min-width: 44px; height: 44px; min-height: 44px; }
    .lv-report-tab { min-height: 44px; padding: 8px 14px; }
    /* topic#203（孙堃 msg#23143）：趋势周期/视图切换等次级胶囊视觉 30px，借透明伪元素保 44px 纵向热区 */
    .lv-session-dock .lv-chip, button.lv-chip { position: relative; min-height: 30px; height: auto; padding: 4px 10px; }
    .lv-session-dock .lv-chip::after, button.lv-chip::after { content: ""; position: absolute; top: 50%; left: 0; right: 0; height: 44px; transform: translateY(-50%); }
  }
  @media (max-width: 768px), (pointer: coarse) {
    .lv-report-more-trigger { width: 44px; min-width: 44px; height: 44px; min-height: 44px; }
    .lv-report-tab { min-height: 44px; padding: 8px 14px; }
    .lv-session-dock .lv-chip, button.lv-chip { position: relative; min-height: 30px; height: auto; padding: 4px 10px; }
    .lv-session-dock .lv-chip::after, button.lv-chip::after { content: ""; position: absolute; top: 50%; left: 0; right: 0; height: 44px; transform: translateY(-50%); }
  }
  @container lv-exam (max-width: 600px) { .lv-report-tabs { width: 100%; } .lv-report-tab { flex: 1 0 auto; } .lv-report-next { align-items: flex-start; flex-direction: column; } .lv-report-next .lv-btn { width: 100%; justify-content: center; min-height: 44px; } }
  @media (max-width: 600px) { .lv-report-tabs { width: 100%; } .lv-report-tab { flex: 1 0 auto; } .lv-report-next { align-items: flex-start; flex-direction: column; } .lv-report-next .lv-btn { width: 100%; justify-content: center; min-height: 44px; } }
  .lv-error { margin: 8px 0; padding: 10px 14px; border-radius: var(--lv-r-2); background: var(--lv-red-soft); color: var(--lv-red); font-size: var(--lv-font-size-body-compact); }
  .lv-skeleton { height: 160px; border-radius: var(--lv-r-3); background: linear-gradient(100deg, var(--lv-surface-2) 40%, var(--lv-surface) 50%, var(--lv-surface-2) 60%); background-size: 200% 100%; animation: lv-shim 1.4s infinite; }
  @keyframes lv-shim { to { background-position: -200% 0; } }
  @media (prefers-reduced-motion: reduce) { .lv-skeleton { animation: none; } }
</style>
