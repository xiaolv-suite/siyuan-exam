// T-W4-08 · 小驴考试只读 Doctor 诊断摘要与 Bug 反馈链接（0-Key / 0-正文 / 白名单字段）
// 纯函数层：不依赖 UI/内核；翻译/导出/Issue URL 拼装均可直接单测。
import {
  assertDoctorExportSafe,
  buildDoctorExport,
  evaluateDoctor,
  redactDoctorText,
  type LvDoctorCheckResult,
  type LvDoctorReport,
  type LvDoctorSnapshot,
} from "../libs/lv-en-wire";
import { LV_ECOSYSTEM_VERSION } from "../libs/lv-notice-kit";
import { PLUGIN_VERSION } from "../libs/const";

export const EXAM_DOCTOR_REPO_SLUG = "xiaolv-suite/siyuan-exam";
export const EXAM_DOCTOR_BUG_TEMPLATE = "bug.yml";
export const EXAM_DOCTOR_ISSUES_NEW_URL = `https://github.com/${EXAM_DOCTOR_REPO_SLUG}/issues/new`;
export const EXAM_DOCTOR_BUG_BASE_URL = `${EXAM_DOCTOR_ISSUES_NEW_URL}?template=${EXAM_DOCTOR_BUG_TEMPLATE}`;
export const EXAM_DOCTOR_MAX_URL_LENGTH = 4500;

export type ExamDoctorExportShape = ReturnType<typeof buildDoctorExport>;

export interface ExamDoctorNotebookLike {
  id?: string;
  name?: string;
  encrypted?: boolean;
  unlocked?: boolean;
  state?: string;
}

export interface ExamDoctorSnapshotInput {
  pluginVersion?: string;
  siyuanVersion?: string;
  frontend?: string;
  kernelOnline?: boolean;
  runtimeReady?: boolean;
  banks?: number;
  attempts?: number;
  wrongbookActive?: number;
  mockResults?: number;
  openActions?: number;
  storageKB?: number;
  aiUsageCalls?: number;
  aiUsageTokens?: number;
  dataAudit?: { events?: number; duplicateEids?: number; badEvents?: number; futureEvents?: number };
  notebooks?: { selectedIDs?: readonly string[]; list?: readonly ExamDoctorNotebookLike[] };
  ai?: { channel?: "siyuan" | "custom"; enabled?: boolean; hasKey?: boolean };
  safety?: LvDoctorSnapshot["safety"];
  extraChecks?: LvDoctorCheckResult[];
  generatedAt?: number;
}

export interface ExamDoctorResult {
  snapshot: LvDoctorSnapshot;
  versions: NonNullable<LvDoctorSnapshot["versions"]>;
  report: LvDoctorReport;
  exportObject: ExamDoctorExportShape;
  /** 脱敏自检通过时的完整 JSON；未通过时为空串（fail-closed）。 */
  exportJson: string;
  audit: { ok: boolean; violations: string[] };
  summaryLine: string;
  issueUrl: string;
  issueTitle: string;
  issueBody: string;
  urlTruncated: boolean;
}

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SAFE_VER_RE = /^[0-9A-Za-z._+-]{1,32}$/;
const EXAM_HUB_NOTEBOOK_RE = /^(🐴\s*)?小驴(生态|空间|笔记本)/;
const countOf = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const safeId = (value: unknown, index: number): string => {
  const text = String(value ?? "").trim();
  return SAFE_ID_RE.test(text) ? text : `nb-${index + 1}`;
};

function safeVersion(raw: unknown, fallback: string): string {
  const text = redactDoctorText(raw, 32);
  if (!text) return fallback;
  if (SAFE_VER_RE.test(text)) return text;
  const normalized = text.replace(/[，。！？；\s]+/g, "-");
  return SAFE_VER_RE.test(normalized) ? normalized : fallback;
}

/** 只保留小驴统一空间前缀的笔记本名供探针识别；其它私有笔记名一律匿名化，避免任何导出泄漏。 */
function safeNotebookName(raw: unknown): string {
  const text = redactDoctorText(raw, 80);
  if (!text) return "";
  return EXAM_HUB_NOTEBOOK_RE.test(text) ? text : "notebook";
}

function buildAiSnapshot(ai: ExamDoctorSnapshotInput["ai"]): NonNullable<LvDoctorSnapshot["ai"]> {
  const channel = ai?.channel === "custom" ? "custom" : "siyuan";
  const hasKey = ai?.hasKey === true;
  const enabled = ai?.enabled === true || hasKey;
  return {
    channels: [
      {
        id: channel,
        label: channel === "custom" ? "自定义端点" : "思源本体 AI",
        kind: channel,
        enabled,
        hasKey,
        keyStorage: hasKey ? "siyuan-slot" : "none",
      },
    ],
    activeChannelId: channel,
    siyuanOnly: channel === "siyuan",
  };
}

function buildRuntimeCheck(input: ExamDoctorSnapshotInput): LvDoctorCheckResult {
  const banks = countOf(input.banks);
  const attempts = countOf(input.attempts);
  const wrongbookActive = countOf(input.wrongbookActive);
  const mockResults = countOf(input.mockResults);
  const openActions = countOf(input.openActions);
  const storageKB = countOf(input.storageKB);
  const audit = input.dataAudit ?? {};
  const details = [
    `题库：${banks} 个`,
    `作答：${attempts} 条`,
    `在册错题：${wrongbookActive} 道`,
    `模考记录：${mockResults} 条`,
    `待完成行动：${openActions} 条`,
    `存储占用：${storageKB} KB`,
    `数据体检：事件 ${countOf(audit.events)} / 重复 ${countOf(audit.duplicateEids)} / 异常 ${countOf(audit.badEvents)} / 未来 ${countOf(audit.futureEvents)}`,
  ];
  if (input.aiUsageCalls !== undefined || input.aiUsageTokens !== undefined) {
    details.push(`AI 使用：${countOf(input.aiUsageCalls)} 次 / ${countOf(input.aiUsageTokens)} tokens`);
  }
  if (input.runtimeReady === false) {
    return {
      id: "exam.runtime",
      title: "考试 · 运行与数据",
      status: "warn",
      summary: "考试应用尚未就绪",
      details: ["等待考试应用初始化完成后采集运行计数"],
      safeForExport: true,
    };
  }
  if (input.kernelOnline === false) {
    return {
      id: "exam.runtime",
      title: "考试 · 运行与数据",
      status: "warn",
      summary: `内核离线（题库 ${banks} 个 / 作答 ${attempts} 条）`,
      details,
      safeForExport: true,
    };
  }
  return {
    id: "exam.runtime",
    title: "考试 · 运行与数据",
    status: "ok",
    summary: `题库 ${banks} 个 · 作答 ${attempts} 条 · 在册错题 ${wrongbookActive} 道`,
    details,
    safeForExport: true,
  };
}

/** 构造只读 Doctor 快照：仅版本、脱敏笔记本访问标记、AI 布尔事实与运行计数。 */
export function buildExamDoctorSnapshot(input: ExamDoctorSnapshotInput = {}): LvDoctorSnapshot {
  const versions: NonNullable<LvDoctorSnapshot["versions"]> = {
    kitProtocol: Number(LV_ECOSYSTEM_VERSION) || 0,
    siyuanVersion: safeVersion(input.siyuanVersion, "unknown"),
    pluginVersion: safeVersion(input.pluginVersion || PLUGIN_VERSION, "unknown"),
    chunkProtocols: [],
  };
  const snapshot: LvDoctorSnapshot = {
    generatedAt: Number.isFinite(Number(input.generatedAt)) ? Number(input.generatedAt) : Date.now(),
    versions,
    ai: buildAiSnapshot(input.ai),
    safety: input.safety ?? { disabledModules: [] },
    extraChecks: [buildRuntimeCheck(input), ...(Array.isArray(input.extraChecks) ? input.extraChecks : [])],
  };
  if (input.notebooks) {
    const list = (input.notebooks.list ?? [])
      .filter((nb) => nb && typeof nb === "object")
      .map((nb, index) => ({
        id: safeId(nb.id, index),
        name: safeNotebookName(nb.name),
        encrypted: nb.encrypted === true,
        unlocked: nb.unlocked === true,
        state: typeof nb.state === "string" && /^[A-Za-z]{1,16}$/.test(nb.state) ? nb.state : undefined,
      }));
    snapshot.notebooks = {
      selectedIDs: (input.notebooks.selectedIDs ?? []).map(safeId),
      list,
    };
  }
  return snapshot;
}

function frontendEnvLabel(frontend: string | undefined): string {
  const f = String(frontend ?? "").trim().toLowerCase();
  if (f === "mobile") return "手机端";
  if (f === "browser-desktop" || f === "browser-mobile") return "浏览器端";
  return "桌面端";
}

function buildIssueTitle(exportObject: ExamDoctorExportShape): string {
  const s = exportObject.summary;
  return redactDoctorText(
    `[体检] 小驴考试 v${exportObject.product.pluginVersion} · 正常${s.ok}/注意${s.warn}/失败${s.fail}`,
    120,
  );
}

function buildIssueBody(exportObject: ExamDoctorExportShape): string {
  const s = exportObject.summary;
  const product = exportObject.product;
  const lines: string[] = [
    "### 脱敏诊断摘要 / Redacted doctor summary (0 Key / 0 正文)",
    `- 结论：${s.verdict}（正常 ${s.ok} · 注意 ${s.warn} · 失败 ${s.fail} · 未接入 ${s.skipped} · 共 ${s.total}）`,
    `- 思源版本：${product.siyuanVersion}`,
    `- 插件版本：${product.pluginVersion}`,
    `- lv-kit 协议：${product.kitProtocol ?? "未知"}`,
  ];
  for (const check of exportObject.checks) {
    const summaryText = check.textSafe === true ? `：${check.summary}` : "";
    lines.push(`- [${check.status}] ${check.id} · ${check.title}${summaryText}`);
  }
  lines.push("", "> 完整脱敏 JSON 可在 设置 → 诊断与反馈 → 全生态只读体检（Doctor） 一键复制后粘贴到下方。");
  return lines.join("\n").slice(0, 1800);
}

/** 预填 bug.yml 的 GitHub Issue 链接：只由脱敏导出对象拼装；自检失败时退化为纯模板链接。 */
export function buildExamDoctorIssue(
  exportObject: ExamDoctorExportShape,
  auditOk: boolean,
  options: { frontend?: string; maxUrlLength?: number } = {},
): { title: string; body: string; url: string; truncated: boolean } {
  if (!auditOk) {
    return { title: "", body: "", url: EXAM_DOCTOR_BUG_BASE_URL, truncated: false };
  }
  const title = buildIssueTitle(exportObject);
  const body = buildIssueBody(exportObject);
  const env = `思源 ${exportObject.product.siyuanVersion} / ${frontendEnvLabel(options.frontend)}`;
  const maxLen = Math.max(1200, Math.floor(options.maxUrlLength ?? EXAM_DOCTOR_MAX_URL_LENGTH));
  const makeUrl = (json: string, note: string) => {
    const url = new URL(EXAM_DOCTOR_ISSUES_NEW_URL);
    url.searchParams.set("template", EXAM_DOCTOR_BUG_TEMPLATE);
    url.searchParams.set("title", title);
    url.searchParams.set("env", env);
    url.searchParams.set("diagnostics", `\`\`\`json\n${json}\n\`\`\`${note}`);
    return url.toString();
  };
  const candidates = [
    { json: JSON.stringify(exportObject, null, 2), truncated: false, note: "" },
    { json: JSON.stringify(exportObject), truncated: false, note: "" },
    {
      json: JSON.stringify({
        ...exportObject,
        checks: exportObject.checks.map((check) => ({ ...check, details: [] })),
      }),
      truncated: true,
      note: "\n(完整脱敏 JSON 请用复制脱敏诊断摘要按钮获取)",
    },
    {
      json: JSON.stringify({
        ...exportObject,
        checks: exportObject.checks
          .filter((check) => check.status !== "skipped")
          .map((check) => ({ ...check, details: [] })),
      }),
      truncated: true,
      note: "\n(完整脱敏 JSON 请用复制脱敏诊断摘要按钮获取)",
    },
    {
      json: JSON.stringify({ ...exportObject, checks: [] }),
      truncated: true,
      note: "\n(完整脱敏 JSON 请用复制脱敏诊断摘要按钮获取)",
    },
  ];
  let last = { url: makeUrl(candidates[candidates.length - 1].json, candidates[candidates.length - 1].note), truncated: true };
  for (const candidate of candidates) {
    const safe = assertDoctorExportSafe(candidate.json);
    if (!safe.ok) throw new Error(`Doctor export rejected: ${safe.violations.join(", ")}`);
    const url = makeUrl(candidate.json, candidate.note);
    last = { url, truncated: candidate.truncated };
    if (url.length <= maxLen) return { title, body, url, truncated: candidate.truncated };
  }
  return { title, body, url: last.url, truncated: true };
}

/** 评估快照 → 只读报告 → 脱敏导出 → 自检 + 预填 Issue 链接（纯函数，可单测）。 */
export function buildExamDoctorResult(
  snapshot: LvDoctorSnapshot | null | undefined,
  options: { frontend?: string; maxUrlLength?: number } = {},
): ExamDoctorResult {
  const safeSnapshot: LvDoctorSnapshot = snapshot && typeof snapshot === "object" ? snapshot : {};
  const versions = safeSnapshot.versions || {
    kitProtocol: Number(LV_ECOSYSTEM_VERSION) || 0,
    siyuanVersion: "unknown",
    pluginVersion: PLUGIN_VERSION,
    chunkProtocols: [],
  };
  const report = evaluateDoctor(safeSnapshot);
  const exportObject = buildDoctorExport(report, versions);
  const exportJson = JSON.stringify(exportObject, null, 2);
  const audit = assertDoctorExportSafe(exportJson);
  const issue = buildExamDoctorIssue(exportObject, audit.ok, options);
  const s = report.summary;
  return {
    snapshot: safeSnapshot,
    versions,
    report,
    exportObject,
    exportJson: audit.ok ? exportJson : "",
    audit,
    summaryLine: `正常 ${s.ok} · 注意 ${s.warn} · 失败 ${s.fail} · 未接入 ${s.skipped}`,
    issueUrl: issue.url,
    issueTitle: issue.title,
    issueBody: issue.body,
    urlTruncated: issue.truncated,
  };
}

export function createExamDoctorBundle(
  input: ExamDoctorSnapshotInput = {},
  options: { maxUrlLength?: number } = {},
): ExamDoctorResult {
  const snapshot = buildExamDoctorSnapshot(input);
  return buildExamDoctorResult(snapshot, { frontend: input.frontend, maxUrlLength: options.maxUrlLength });
}
