// T-W4-08 · 小驴考试 Doctor 采集与浏览器动作（复制 / 打开白名单 Bug 模板）
// 仅经 core/doctorDiagnostics 调用 lv-en-wire；0-Key / 0-正文 / 仅白名单字段。
import {
  EXAM_DOCTOR_BUG_TEMPLATE,
  EXAM_DOCTOR_REPO_SLUG,
  createExamDoctorBundle,
  type ExamDoctorNotebookLike,
  type ExamDoctorResult,
} from "../core/doctorDiagnostics";
import { resolveAiKey } from "../ai/secrets";
import { PLUGIN_VERSION } from "./const";

type ExamDoctorNotebookAccess = ExamDoctorNotebookLike & { closed?: boolean };

export interface ExamDoctorAppLike {
  kernelOnline?: boolean;
  attempts?: { all?: () => readonly unknown[] };
  derived?: () => unknown;
  bridge?: {
    listNotebookAccess?: () => Promise<ExamDoctorNotebookAccess[]>;
    listNotebooks?: () => Promise<Array<{ id?: string; name?: string }>>;
  };
  listBanks?: () => unknown[];
  wrongItems?: () => unknown[];
  listMockResults?: () => Promise<unknown[]>;
  listOpenActions?: () => Promise<unknown[]>;
  storageUsage?: () => Promise<Array<{ bytes?: number }>>;
  aiUsage?: () => Promise<{ totalTokens?: number; totalCalls?: number }>;
  auditData?: (knownQids: Set<string>) => {
    events?: number;
    duplicateEids?: number;
    badEvents?: number;
    futureEvents?: number;
  };
}

export interface ExamDoctorPluginLike {
  isMobile?: boolean;
  examApp?: ExamDoctorAppLike | null;
  settingUtils?: { get?: (key: string) => unknown };
  getSecret?: (name: string) => unknown;
}

export interface ExamDoctorCollectOptions {
  frontend?: string;
  siyuanVersion?: string;
  generatedAt?: number;
  maxUrlLength?: number;
}

function readKernelVersion(): string {
  const version = (globalThis as unknown as { siyuan?: { config?: { system?: { kernelVersion?: unknown } } } })
    .siyuan?.config?.system?.kernelVersion;
  return typeof version === "string" && version.trim() ? version.trim() : "unknown";
}

async function readNotebooks(app: ExamDoctorAppLike): Promise<ExamDoctorNotebookAccess[]> {
  try {
    if (typeof app.bridge?.listNotebookAccess === "function") {
      const rows = await app.bridge.listNotebookAccess();
      if (Array.isArray(rows)) return rows;
    }
  } catch { /* 访问标记不可用时退回普通清单 */ }
  try {
    if (typeof app.bridge?.listNotebooks === "function") {
      const rows = await app.bridge.listNotebooks();
      if (Array.isArray(rows)) return rows.map((nb) => ({ id: nb.id, name: nb.name }));
    }
  } catch { /* 保持未采集，由 Doctor 标记未接入 */ }
  return [];
}

/** 只读采集考试仓脱敏快照：版本、计数、笔记本访问标记与 AI 布尔事实；不读题目/正文/Key 原文。 */
export async function collectExamDoctorBundle(
  plugin: ExamDoctorPluginLike,
  options: ExamDoctorCollectOptions = {},
): Promise<ExamDoctorResult> {
  const app = plugin?.examApp ?? null;
  let kernelOnline = true;
  let banks = 0;
  let attempts = 0;
  let wrongbookActive = 0;
  let mockResults = 0;
  let openActions = 0;
  let storageKB = 0;
  let aiUsageCalls: number | undefined;
  let aiUsageTokens: number | undefined;
  let dataAudit: { events?: number; duplicateEids?: number; badEvents?: number; futureEvents?: number } | undefined;
  let notebooks: ExamDoctorNotebookAccess[] | undefined;

  if (app) {
    try { kernelOnline = app.kernelOnline !== false; } catch { /* 默认在线 */ }
    try { banks = app.listBanks?.().length ?? 0; } catch { /* 0 */ }
    try { attempts = app.attempts?.all?.().length ?? 0; } catch { /* 0 */ }
    try { wrongbookActive = app.wrongItems?.().length ?? 0; } catch { /* 0 */ }
    try { mockResults = (await app.listMockResults?.())?.length ?? 0; } catch { /* 0 */ }
    try { openActions = (await app.listOpenActions?.())?.length ?? 0; } catch { /* 0 */ }
    try {
      const rows = await app.storageUsage?.();
      if (Array.isArray(rows)) {
        storageKB = Math.round(rows.reduce((sum, row) => sum + (Number(row?.bytes) || 0), 0) / 1024);
      }
    } catch { /* 0 */ }
    try {
      const usage = await app.aiUsage?.();
      if (usage) {
        aiUsageCalls = Math.max(0, Number(usage.totalCalls) || 0);
        aiUsageTokens = Math.max(0, Number(usage.totalTokens) || 0);
      }
    } catch { /* 未采集 */ }
    try {
      const audit = app.auditData?.(new Set());
      if (audit) {
        dataAudit = {
          events: audit.events,
          duplicateEids: audit.duplicateEids,
          badEvents: audit.badEvents,
          futureEvents: audit.futureEvents,
        };
      }
    } catch { /* 未采集 */ }
    notebooks = await readNotebooks(app);
  }

  const hasKey = (() => {
    try { return Boolean(resolveAiKey(plugin)); } catch { return false; }
  })();
  const hasEndpoint = (() => {
    try { return Boolean(String(plugin?.settingUtils?.get?.("aiEndpoint") ?? "").trim()); } catch { return false; }
  })();
  const frontend = options.frontend ?? (plugin?.isMobile ? "mobile" : "desktop");

  return createExamDoctorBundle(
    {
      pluginVersion: PLUGIN_VERSION,
      siyuanVersion: options.siyuanVersion ?? readKernelVersion(),
      frontend,
      kernelOnline,
      runtimeReady: Boolean(app),
      banks,
      attempts,
      wrongbookActive,
      mockResults,
      openActions,
      storageKB,
      aiUsageCalls,
      aiUsageTokens,
      dataAudit,
      notebooks: notebooks ? { selectedIDs: [], list: notebooks } : undefined,
      ai: {
        channel: hasEndpoint || hasKey ? "custom" : "siyuan",
        enabled: hasEndpoint || hasKey,
        hasKey,
      },
      generatedAt: options.generatedAt,
    },
    { maxUrlLength: options.maxUrlLength },
  );
}

export function isApprovedExamIssueUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      url.pathname === `/${EXAM_DOCTOR_REPO_SLUG}/issues/new` &&
      url.searchParams.get("template") === EXAM_DOCTOR_BUG_TEMPLATE
    );
  } catch {
    return false;
  }
}

export function openApprovedExamIssueUrl(issueUrl: string): boolean {
  if (!isApprovedExamIssueUrl(issueUrl) || typeof window === "undefined" || typeof window.open !== "function") return false;
  window.open(new URL(issueUrl).toString(), "_blank", "noopener,noreferrer");
  return true;
}

export async function copyDoctorText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    console.warn("[小驴考试] clipboard write failed; falling back to execCommand");
  }
  if (typeof document === "undefined" || !document.body) return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "true");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  document.body.appendChild(area);
  try {
    area.select();
    return typeof document.execCommand === "function" && document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
