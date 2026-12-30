// @vitest-environment jsdom
/**
 * Wave 4 · T-W4-08：小驴考试 lv-doctor 脱敏诊断摘要 + 预填 Bug 模板跳转闭环单测。
 * 覆盖 0-Key / 0-正文 / 白名单字段、fail-closed、bug.yml 参数映射与前端标注、
 * 采集器异常兜底、复制降级与设置页 / 搜索 / i18n / 懒加载契约。
 */
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EXAM_DOCTOR_BUG_TEMPLATE,
  buildExamDoctorIssue,
  createExamDoctorBundle,
  type ExamDoctorExportShape,
} from "../src/core/doctorDiagnostics";
import {
  collectExamDoctorBundle,
  copyDoctorText,
  isApprovedExamIssueUrl,
  openApprovedExamIssueUrl,
  type ExamDoctorPluginLike,
} from "../src/libs/doctorIssue";
import { registerDoctorChecks, assertDoctorExportSafe } from "../src/libs/lv-en-wire";
import { SETTING_SEARCH_KEYWORDS, searchSettingsEntries } from "../src/core/settingsSearch";

const ROOT = resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const zh = JSON.parse(read("public/i18n/zh-CN.json")) as Record<string, string>;
const zhUnderscore = JSON.parse(read("public/i18n/zh_CN.json")) as Record<string, string>;
const en = JSON.parse(read("public/i18n/en.json")) as Record<string, string>;

function clearGlobalDoctorChecks(): void {
  delete (globalThis as Record<string, unknown>).__LV_DOCTOR_CHECKS__;
}

afterEach(() => {
  clearGlobalDoctorChecks();
});

describe("T-W4-08 小驴考试 Doctor 脱敏摘要与 Bug 模板", () => {
  it("正向：生成脱敏 lv-doctor 摘要并按 bug.yml 参数预填（桌面/手机/浏览器）", () => {
    clearGlobalDoctorChecks();
    const bundle = createExamDoctorBundle({
      pluginVersion: "2026.12.61",
      siyuanVersion: "3.9.2",
      frontend: "desktop",
      generatedAt: Date.UTC(2026, 11, 30, 8, 0, 0),
      kernelOnline: true,
      runtimeReady: true,
      banks: 3,
      attempts: 120,
      wrongbookActive: 12,
      mockResults: 4,
      openActions: 5,
      storageKB: 256,
      aiUsageCalls: 7,
      aiUsageTokens: 800,
      dataAudit: { events: 120, duplicateEids: 0, badEvents: 1, futureEvents: 0 },
      notebooks: {
        selectedIDs: ["20260101000000-nb00001"],
        list: [
          { id: "20260101000000-nb00001", name: "小驴生态", encrypted: false, unlocked: false },
          { id: "20260101000000-nb00002", name: "私人错题本", encrypted: true, unlocked: false, state: "Locked" },
        ],
      },
      ai: { channel: "custom", enabled: true, hasKey: true },
    });

    expect(bundle.exportObject.kind).toBe("lv-doctor-export");
    expect(bundle.exportObject.redaction.keysIncluded).toBe(0);
    expect(bundle.exportObject.redaction.bodyTextIncluded).toBe(0);
    expect(assertDoctorExportSafe(bundle.exportJson)).toEqual({ ok: true, violations: [] });
    expect(bundle.report.checks.some((c) => c.id === "exam.runtime" && c.status === "ok")).toBe(true);
    expect(bundle.report.checks.some((c) => c.id === "notebook-encrypted")).toBe(true);

    expect(isApprovedExamIssueUrl(bundle.issueUrl)).toBe(true);
    const parsed = new URL(bundle.issueUrl);
    expect(`${parsed.origin}${parsed.pathname}`).toBe("https://github.com/xiaolv-suite/siyuan-exam/issues/new");
    expect(parsed.searchParams.get("template")).toBe(EXAM_DOCTOR_BUG_TEMPLATE);
    expect(parsed.searchParams.get("title")).toContain("[体检] 小驴考试 v2026.12.61");
    expect(parsed.searchParams.get("env")).toBe("思源 3.9.2 / 桌面端");
    const diagnostics = parsed.searchParams.get("diagnostics") ?? "";
    expect(diagnostics).toContain("lv-doctor-export");
    expect(diagnostics).toContain("exam.runtime");
    expect(diagnostics).toContain("题库 3 个");
    expect(diagnostics).not.toContain("私人错题本");

    const mobile = createExamDoctorBundle({ pluginVersion: "2026.12.61", siyuanVersion: "3.9.2", frontend: "mobile" });
    expect(new URL(mobile.issueUrl).searchParams.get("env")).toBe("思源 3.9.2 / 手机端");
    const browser = createExamDoctorBundle({ pluginVersion: "2026.12.61", siyuanVersion: "3.9.2", frontend: "browser-mobile" });
    expect(new URL(browser.issueUrl).searchParams.get("env")).toBe("思源 3.9.2 / 浏览器端");
  });

  it("负向 0-泄漏：注入 API Key / Bearer / 私有笔记本名 / 异常探针后导出与 URL 均 0 泄漏", () => {
    clearGlobalDoctorChecks();
    try {
      registerDoctorChecks([
        {
          id: "exam-throwing-probe",
          title: "异常探针",
          run: () => {
            throw new TypeError("Failed with sk-proj-THROWLEAK999999 and Bearer tok_secret_88888888; 私密正文，绝不能泄出！");
          },
        },
        {
          id: "exam-unsafe-probe",
          title: "未标记正文探针",
          run: () => ({
            id: "exam-unsafe-probe",
            title: "未标记正文探针",
            status: "warn",
            summary: "这是一段真实用户题目正文，包含很多句子。不能进入诊断摘要！sk-body-LEAK12345678",
            details: ["https://private.internal/doc?api_key=SECRET999"],
            safeForExport: false,
          }),
        },
      ]);

      const bundle = createExamDoctorBundle({
        pluginVersion: "2026.12.61 sk-ver-LEAK12345678",
        siyuanVersion: "3.9.2 Bearer header_secret_123456",
        frontend: "mobile",
        kernelOnline: false,
        runtimeReady: true,
        banks: 2,
        attempts: 30,
        wrongbookActive: 3,
        storageKB: 10,
        notebooks: {
          selectedIDs: ["sk-nb-LEAK1234567890", "我的私密笔记本，绝不外泄。"],
          list: [
            { id: "sk-nb-LEAK1234567890", name: "绝密财务报表分析", encrypted: true, unlocked: false, state: "api_key=STATE_SECRET" },
            { id: "20260101000000-nb00001", name: "我的私密笔记本，绝不外泄。", encrypted: false },
          ],
        },
        ai: { channel: "custom", enabled: true, hasKey: true },
      });

      expect(assertDoctorExportSafe(bundle.exportJson)).toEqual({ ok: true, violations: [] });
      const decodedUrl = decodeURIComponent(bundle.issueUrl);
      const combined = `${bundle.exportJson}\n${decodedUrl}`;
      for (const forbidden of [
        "sk-proj-THROWLEAK999999",
        "tok_secret_88888888",
        "sk-body-LEAK12345678",
        "sk-ver-LEAK12345678",
        "header_secret_123456",
        "STATE_SECRET",
        "sk-nb-LEAK1234567890",
        "私密正文",
        "真实用户题目正文",
        "绝密财务报表分析",
        "我的私密笔记本",
        "private.internal",
        "TypeError:",
      ]) {
        expect(combined, `leaked: ${forbidden}`).not.toContain(forbidden);
      }
      const unsafeEntry = bundle.exportObject.checks.find((c) => c.id === "exam-unsafe-probe");
      expect(unsafeEntry?.textSafe).toBe(false);
      expect(unsafeEntry?.summary).toBe("状态：warn（自由文本已省略）");
      expect(unsafeEntry?.details).toEqual([]);
    } finally {
      clearGlobalDoctorChecks();
    }
  });

  it("采集器闭环：不泄露题库名 / 题干 / 自定义端点 / 密钥 / 笔记本名，并容忍单点读取失败", async () => {
    clearGlobalDoctorChecks();
    const fakePlugin: ExamDoctorPluginLike = {
      getSecret: () => "sk-live-SUPERSECRETVALUE1234567890",
      settingUtils: {
        get: (key) => key === "aiEndpoint" ? "https://corp-secret-llm.internal/v1?api_key=CORPSECRET999" : null,
      },
      examApp: {
        kernelOnline: true,
        listBanks: () => [
          { id: "b1", name: "绝密高考押题题库", rootId: "r1" },
          { id: "b2", name: "私密题库 B" },
        ],
        attempts: { all: () => [{ qid: "q1", raw: "题干正文不能泄出" }, { qid: "q2" }] },
        wrongItems: () => [{ qid: "q1", status: "active" }],
        listMockResults: async () => [{ name: "机密模考卷" }],
        listOpenActions: async () => [{ detail: "私密行动内容不能泄出" }],
        storageUsage: async () => [{ key: "banks", bytes: 4096 }, { key: "attempts/log", bytes: 2048 }],
        aiUsage: async () => ({ totalCalls: 4, totalTokens: 1200 }),
        auditData: () => ({ events: 3, duplicateEids: 0, badEvents: 1, futureEvents: 0 }),
        bridge: {
          listNotebookAccess: async () => [
            { id: "20260101000000-nb00001", name: "小驴生态", encrypted: false, unlocked: false },
            { id: "20260101000000-nb00002", name: "私密笔记本文档", encrypted: true, unlocked: false, state: "Locked" },
          ],
        },
      },
    };
    const bundle = await collectExamDoctorBundle(fakePlugin, {
      siyuanVersion: "3.9.2",
      frontend: "mobile",
      generatedAt: Date.UTC(2026, 11, 30, 9, 0, 0),
    });

    expect(assertDoctorExportSafe(bundle.exportJson)).toEqual({ ok: true, violations: [] });
    expect(bundle.exportJson).toContain("题库：2 个");
    expect(bundle.exportJson).toContain("作答：2 条");
    expect(bundle.exportJson).toContain("存储占用：6 KB");
    expect(bundle.exportJson).toContain("AI 使用：4 次 / 1200 tokens");
    expect(bundle.exportObject.product.pluginVersion).toBe("2026.12.64");
    expect(new URL(bundle.issueUrl).searchParams.get("env")).toBe("思源 3.9.2 / 手机端");
    expect(bundle.exportJson).toContain("当前首选：custom");
    const combined = `${bundle.exportJson}\n${decodeURIComponent(bundle.issueUrl)}`;
    for (const secret of [
      "corp-secret-llm.internal",
      "CORPSECRET999",
      "sk-live-SUPERSECRETVALUE1234567890",
      "绝密高考押题题库",
      "私密题库 B",
      "题干正文不能泄出",
      "机密模考卷",
      "私密行动内容不能泄出",
      "私密笔记本文档",
    ]) {
      expect(combined, `collector leaked: ${secret}`).not.toContain(secret);
    }

    // 应用 API 同步抛错 / 异步 reject 时仍输出脱敏摘要并标记未就绪
    const failingPlugin: ExamDoctorPluginLike = {
      examApp: {
        listBanks: () => { throw new Error("boom sk-app-LEAK12345678"); },
        attempts: { all: () => { throw new Error("boom"); } },
        listMockResults: async () => { throw new Error("boom"); },
        listOpenActions: async () => { throw new Error("boom"); },
        storageUsage: async () => { throw new Error("boom"); },
        bridge: { listNotebookAccess: async () => { throw new Error("boom"); } },
      },
    };
    const failing = await collectExamDoctorBundle(failingPlugin, { siyuanVersion: "3.9.2", frontend: "mobile" });
    expect(assertDoctorExportSafe(failing.exportJson)).toEqual({ ok: true, violations: [] });
    expect(failing.exportJson).toContain("题库：0 个");
    expect(failing.exportJson).not.toContain("sk-app-LEAK12345678");
  });

  it("fail-closed 拦截、URL 控长、白名单校验、复制与打开降级", async () => {
    clearGlobalDoctorChecks();
    const base = createExamDoctorBundle({
      pluginVersion: "2026.12.61",
      siyuanVersion: "3.9.2",
      frontend: "desktop",
      kernelOnline: true,
      runtimeReady: true,
      banks: 1,
      attempts: 5,
      wrongbookActive: 1,
    });
    const poisoned = structuredClone(base.exportObject) as ExamDoctorExportShape;
    poisoned.checks[0].summary = "leaked sk-poisoned-1234567890";
    expect(() => buildExamDoctorIssue(poisoned, true, { frontend: "desktop" })).toThrow(/Doctor export rejected/);
    const blocked = buildExamDoctorIssue(poisoned, false, { frontend: "desktop" });
    expect(blocked.url).toBe("https://github.com/xiaolv-suite/siyuan-exam/issues/new?template=bug.yml");
    expect(blocked.title).toBe("");
    expect(blocked.body).toBe("");

    const slimmed = buildExamDoctorIssue(base.exportObject, true, { frontend: "desktop", maxUrlLength: 1400 });
    expect(slimmed.truncated).toBe(true);
    expect(slimmed.url.length).toBeLessThanOrEqual(1400);
    const ev = new URL(slimmed.url).searchParams.get("diagnostics") ?? "";
    const jsonMatch = ev.match(/```json\n([\s\S]+?)\n```/);
    expect(jsonMatch?.[1]).toBeTruthy();
    expect(assertDoctorExportSafe(jsonMatch![1])).toEqual({ ok: true, violations: [] });

    expect(isApprovedExamIssueUrl(base.issueUrl)).toBe(true);
    expect(isApprovedExamIssueUrl("javascript:alert(1)")).toBe(false);
    expect(isApprovedExamIssueUrl("http://github.com/xiaolv-suite/siyuan-exam/issues/new?template=bug.yml")).toBe(false);
    expect(isApprovedExamIssueUrl("https://evil.example/xiaolv-suite/siyuan-exam/issues/new?template=bug.yml")).toBe(false);
    expect(isApprovedExamIssueUrl("https://github.com/xiaolv-suite/siyuan-exam/issues/new?template=other.yml")).toBe(false);

    const calls: Array<[string, string, string]> = [];
    const prevOpen = window.open;
    window.open = ((url: string, target: string, features: string) => {
      calls.push([url, target, features]);
      return null;
    }) as typeof window.open;
    try {
      expect(openApprovedExamIssueUrl("https://evil.example/phish")).toBe(false);
      expect(calls).toHaveLength(0);
      expect(openApprovedExamIssueUrl(base.issueUrl)).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0][1]).toBe("_blank");
      expect(calls[0][2]).toBe("noopener,noreferrer");
    } finally {
      window.open = prevOpen;
    }

    let copiedText = "";
    const prevClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { async writeText(value: string) { copiedText = value; } },
    });
    try {
      expect(await copyDoctorText(base.exportJson)).toBe(true);
      expect(copiedText).toBe(base.exportJson);
    } finally {
      if (prevClipboard) Object.defineProperty(navigator, "clipboard", prevClipboard);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }

    const prevExec = document.execCommand;
    document.execCommand = (() => true) as typeof document.execCommand;
    try {
      expect(await copyDoctorText("fallback-copy")).toBe(true);
    } finally {
      document.execCommand = prevExec;
    }
  });

  it("UI / 设置搜索 / 双语 i18n / 懒加载与 44px 契约", () => {
    const coreSrc = read("src/core/doctorDiagnostics.ts");
    const issueSrc = read("src/libs/doctorIssue.ts");
    const settingsSrc = read("src/bootstrap/settingsSetup.ts");
    const bugTemplate = read(".github/ISSUE_TEMPLATE/bug.yml");

    expect(coreSrc).toMatch(/from "\.\.\/libs\/lv-en-wire"/);
    expect(coreSrc).not.toContain("core/lv-doctor");
    expect(coreSrc).not.toMatch(/from\s+["']siyuan["']/);
    expect(issueSrc).toMatch(/from "\.\.\/core\/doctorDiagnostics"/);
    expect(issueSrc).not.toContain("core/lv-doctor");
    expect(settingsSrc).toContain('key: "doctorDiagnostics"');
    expect(settingsSrc).toContain("[诊断与反馈]");
    expect(settingsSrc).toContain("collectExamDoctorBundle");
    expect(settingsSrc).toContain("copyDoctorText");
    expect(settingsSrc).toContain("openApprovedExamIssueUrl");
    expect(settingsSrc).toContain("min-height:44px");
    expect(settingsSrc).toContain("setting.doctor.copy");
    expect(settingsSrc).toContain("setting.doctor.issue");
    expect(bugTemplate).toContain("全生态只读体检（Doctor）");

    const keys = [
      "setting.doctor.title",
      "setting.doctor.desc",
      "setting.doctor.copy",
      "setting.doctor.issue",
      "setting.doctor.collecting",
      "setting.doctor.copied",
      "setting.doctor.copyFailed",
      "setting.doctor.blocked",
      "setting.doctor.issueOpened",
      "setting.doctor.issueOpenedNoCopy",
      "setting.doctor.issueFailed",
      "setting.doctor.failed",
    ];
    for (const key of keys) {
      expect(zh[key]?.trim(), key).toBeTruthy();
      expect(zhUnderscore[key], key).toBe(zh[key]);
      expect(en[key]?.trim(), key).toBeTruthy();
      expect(en[key], key).not.toMatch(/[\u3400-\u9fff]/);
    }

    expect(SETTING_SEARCH_KEYWORDS.doctorDiagnostics?.length).toBeGreaterThan(0);
    for (const value of SETTING_SEARCH_KEYWORDS.doctorDiagnostics ?? []) {
      expect(value).not.toMatch(/[\u3400-\u9fff]/);
    }
    const entries = [
      {
        id: "doctorDiagnostics",
        title: zh["setting.doctor.title"],
        description: zh["setting.doctor.desc"],
        group: "诊断与反馈",
        keywords: SETTING_SEARCH_KEYWORDS.doctorDiagnostics,
      },
    ];
    expect(searchSettingsEntries(entries, "doctor")[0]?.id).toBe("doctorDiagnostics");
    expect(searchSettingsEntries(entries, "bug")[0]?.id).toBe("doctorDiagnostics");
    expect(searchSettingsEntries(entries, "脱敏")[0]?.id).toBe("doctorDiagnostics");
  });
});
