import { showMessage, lvNotify, CATEGORY_DAILY_REVIEW } from "../libs/notice";
import { SettingUtils } from "../libs/setting-utils";
import { resolveAiKey, saveAiSecretToHost } from "../ai/secrets";
import { emitExamEvent } from "../core/bus";
import { lvSnapshotVault } from "../libs/lv-notice-kit";
import { withPreMigrationSnapshot } from "../libs/lv-en-wire";
import type { PluginHost } from "./pluginContext";
const tr = (plugin: PluginHost, key: string, fallback: string): string => (plugin.i18n ?? {})[key] ?? fallback;

export function setupPluginSettings(plugin: PluginHost): Map<string, unknown> {
  plugin.settingUtils = new SettingUtils({
    plugin,
    callback: (data) => {
      if (data?.reviewReminderEnabled !== false) {
        try {
          localStorage.removeItem("lv_exam_review_reminder_disabled");
          lvNotify.clearCategoryMute?.(CATEGORY_DAILY_REVIEW);
        } catch { /* ignore */ }
      }
      plugin.examApp?.invalidate();
      emitExamEvent("bank-changed", { bank: "" });
      plugin.dispatchPublicStats();
      showMessage(plugin.i18n["settingSaved"], 2600, "info");
    },
    onSaveError: (error) => {
      showMessage((plugin.i18n["setting.saveFailed"]) + " " + String(error instanceof Error ? error.message : error), 6000, "error");
    },
  });

  plugin.settingUtils.addItem({
    title: `[考期与目标] ${plugin.i18n["setting.examDate.title"]}`,
    description: plugin.i18n["setting.examDate.desc"],
    type: "textinput",
    key: "examDate",
    value: "",
    placeholder: "YYYY-MM-DD",
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[考期与目标] ${plugin.i18n["setting.sprintDays.title"]}`,
    description: plugin.i18n["setting.sprintDays.desc"],
    type: "number",
    key: "sprintDays",
    value: 14,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[考期与目标] ${plugin.i18n["setting.dailyGoal.title"]}`,
    description: plugin.i18n["setting.dailyGoal.desc"],
    type: "number",
    key: "dailyGoal",
    value: 10,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.reciteGroup.title"]}`,
    description: plugin.i18n["setting.reciteGroup.desc"],
    type: "number",
    key: "reciteGroupSize",
    value: 15,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.perQuestionTimeout.title"]}`,
    description: plugin.i18n["setting.perQuestionTimeout.desc"],
    type: "number",
    key: "perQuestionTimeoutS",
    value: 0,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.feedbackTiming.title"]}`,
    description: plugin.i18n["setting.feedbackTiming.desc"],
    type: "select",
    key: "feedbackTiming",
    value: "immediate",
    options: {
      immediate: plugin.i18n["setting.feedbackTiming.immediate"],
      group: plugin.i18n["setting.feedbackTiming.group"],
      end: plugin.i18n["setting.feedbackTiming.end"],
    },
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.materialInterleave.title"]}`,
    description: plugin.i18n["setting.materialInterleave.desc"],
    type: "checkbox",
    key: "materialInterleave",
    value: false,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[考期与目标] ${plugin.i18n["setting.examProfiles.title"]}`,
    description: plugin.i18n["setting.examProfiles.desc"],
    type: "textarea",
    key: "examProfiles",
    value: "",
    direction: "column",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.quickAvoidDays.title"]}`,
    description: plugin.i18n["setting.quickAvoidDays.desc"],
    type: "number",
    key: "quickAvoidDays",
    value: 3,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[做题偏好] ${plugin.i18n["setting.eliminateStreak.title"]}`,
    description: plugin.i18n["setting.eliminateStreak.desc"],
    type: "number",
    key: "eliminateStreak",
    value: 2,
    number: { min: 1, max: 5 },
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[提醒与通知] ${plugin.i18n["setting.reviewReminder.title"]}`,
    description: plugin.i18n["setting.reviewReminder.desc"],
    type: "checkbox",
    key: "reviewReminderEnabled",
    value: true,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[生态联动] ${plugin.i18n["setting.checkinItemId.title"]}`,
    description: plugin.i18n["setting.checkinItemId.desc"],
    type: "textinput",
    key: "checkinItemId",
    value: "",
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[生态联动] ${plugin.i18n["setting.checkinThreshold.title"]}`,
    description: plugin.i18n["setting.checkinThreshold.desc"],
    type: "number",
    key: "checkinThreshold",
    value: 0,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[算法调度] ${plugin.i18n["setting.retention.title"]}`,
    description: plugin.i18n["setting.retention.desc"],
    type: "slider",
    key: "desiredRetention",
    value: 0.9,
    direction: "row",
    slider: { min: 0.85, max: 0.97, step: 0.01 },
  });
  plugin.settingUtils.addItem({
    title: `[AI智能体] ${plugin.i18n["setting.aiEndpoint.title"]}`,
    description: plugin.i18n["setting.aiEndpoint.desc"],
    type: "textinput",
    key: "aiEndpoint",
    value: "",
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[AI智能体] ${plugin.i18n["setting.aiModel.title"]}`,
    description: plugin.i18n["setting.aiModel.desc"],
    type: "textinput",
    key: "aiModel",
    value: "gpt-4o-mini",
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[AI智能体] ${plugin.i18n["setting.aiCustomHint.title"]}`,
    description: plugin.i18n["setting.aiCustomHint.desc"],
    type: "textarea",
    key: "aiCustomHint",
    value: "",
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[OCR识图] ${plugin.i18n["setting.ocrEndpoint.title"]}`,
    description: plugin.i18n["setting.ocrEndpoint.desc"],
    type: "textinput",
    key: "ocrEndpoint",
    value: "",
    direction: "row",
  });
  let pendingAiKeyInput: HTMLInputElement | null = null;
  let pendingAiKeyClear = false;
  const syncAiKeyPlaceholder = (el: HTMLInputElement) => {
    if (pendingAiKeyClear) {
      el.placeholder = "点击保存后将从密钥库清除";
    } else if (resolveAiKey(plugin)) {
      el.placeholder = "已存入思源加密密钥库（留空不变，输入可覆盖）";
    } else {
      el.placeholder = "输入 API Key（加密存入思源密钥库，不落盘明文）";
    }
  };

  plugin.settingUtils.addItem({
    title: `[AI智能体] ${plugin.i18n["setting.aiKey.title"]}`,
    description: "加密存入思源官方密钥库（设置 → 密钥和变量），不在本地配置或界面中保存明文。",
    type: "custom",
    key: "aiKey",
    value: undefined,
    direction: "row",
    createElement: () => {
      const wrap = document.createElement("div");
      wrap.className = "fn__flex fn__flex-center";
      wrap.style.gap = "6px";
      const input = document.createElement("input");
      input.type = "password";
      input.className = "b3-text-field fn__flex-center fn__size200";
      input.autocomplete = "new-password";
      input.setAttribute("aria-label", `[AI智能体] ${plugin.i18n["setting.aiKey.title"]}`);
      input.value = "";
      syncAiKeyPlaceholder(input);
      input.addEventListener("input", () => {
        if (input.value.trim()) pendingAiKeyClear = false;
      });
      input.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.isComposing || event.keyCode === 229 || event.key === "Enter") {
          if (event.key === "Enter") event.stopPropagation();
        }
      });
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "b3-button b3-button--outline";
      clearBtn.textContent = "清空";
      clearBtn.title = "保存时从思源密钥库清除 AI API Key";
      clearBtn.addEventListener("click", () => {
        input.value = "";
        pendingAiKeyClear = true;
        syncAiKeyPlaceholder(input);
      });
      pendingAiKeyInput = input;
      wrap.appendChild(input);
      wrap.appendChild(clearBtn);
      return wrap;
    },
    getEleVal: () => undefined,
    setEleVal: () => {
      if (pendingAiKeyInput) {
        pendingAiKeyInput.value = "";
        pendingAiKeyClear = false;
        syncAiKeyPlaceholder(pendingAiKeyInput);
      }
    },
    onConfirmSave: async () => {
      if (!pendingAiKeyInput) return;
      const typed = pendingAiKeyInput.value.trim();
      if (pendingAiKeyClear) {
        await saveAiSecretToHost("");
        pendingAiKeyClear = false;
      } else if (typed) {
        await saveAiSecretToHost(typed);
        pendingAiKeyInput.value = "";
      }
      syncAiKeyPlaceholder(pendingAiKeyInput);
    },
  });
  plugin.settingUtils.addItem({
    title: `[语音音效] ${plugin.i18n["setting.ttsLang.title"]}`,
    description: plugin.i18n["setting.ttsLang.desc"],
    type: "select",
    key: "ttsLang",
    value: "zh-CN",
    options: {
      "zh-CN": plugin.i18n["setting.ttsLang.mandarin"],
      "zh-HK": plugin.i18n["setting.ttsLang.cantonese"],
      "en-US": plugin.i18n["setting.ttsLang.english"],
      "ja-JP": plugin.i18n["setting.ttsLang.japanese"],
    },
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[语音音效] ${plugin.i18n["setting.ttsRate.title"]}`,
    description: plugin.i18n["setting.ttsRate.desc"],
    type: "slider",
    key: "ttsRate",
    value: 1.0,
    direction: "row",
    slider: { min: 0.8, max: 1.5, step: 0.05 },
  });
  plugin.settingUtils.addItem({
    title: `[语音音效] ${plugin.i18n["setting.soundEnabled.title"]}`,
    description: plugin.i18n["setting.soundEnabled.desc"],
    type: "checkbox",
    key: "soundEnabled",
    value: true,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: `[语音音效] ${plugin.i18n["setting.speechEvalEnabled.title"]}`,
    description: plugin.i18n["setting.speechEvalEnabled.desc"],
    type: "checkbox",
    key: "speechEvalEnabled",
    value: false,
    direction: "row",
  });
  plugin.settingUtils.addItem({
    title: "[数据与容灾] 跨机容灾快照中心",
    description: "将题库配置、错题本、刷题记录、模考统计与自定义模板压缩备份至共享快照中心（绝不含任何 API Key/Token），支持新设备一键合并恢复。",
    type: "custom",
    key: "snapshotVaultActions",
    value: undefined,
    direction: "row",
    createElement: () => {
      const wrap = document.createElement("div");
      wrap.className = "fn__flex fn__flex-center";
      wrap.style.gap = "8px";
      wrap.style.flexWrap = "wrap";

      const backupBtn = document.createElement("button");
      backupBtn.type = "button";
      backupBtn.className = "b3-button b3-button--outline";
      backupBtn.textContent = "立即备份到跨机容灾中心";
      backupBtn.addEventListener("click", async () => {
        backupBtn.disabled = true;
        const origText = backupBtn.textContent;
        backupBtn.textContent = "正在备份…";
        try {
          const res = (await lvSnapshotVault.runBackupNow("siyuan-exam", { force: true })) as
            | { ok?: boolean; skipped?: boolean; reason?: string; error?: string; recordCount?: number }
            | undefined;
          if (res?.ok) {
            showMessage(tr(plugin, "e4.settings.backupDonePrefix", "已备份小驴考试快照到跨机容灾中心（") + (res.recordCount ?? 0) + tr(plugin, "e4.settings.backupDoneSuffix", " 条记录）✓"), 3200, "info");
          } else {
            showMessage(res?.error || res?.reason || tr(plugin, "e4.settings.backupEmpty", "当前暂无可备份的数据记录或已跳过"), 3400, res?.error ? "error" : "info");
          }
        } catch (err) {
          showMessage(tr(plugin, "e4.settings.backupFailedPrefix", "跨机容灾备份失败：") + String(err instanceof Error ? err.message : err), 4000, "error");
        } finally {
          backupBtn.disabled = false;
          backupBtn.textContent = origText;
        }
      });

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "b3-button b3-button--outline";
      restoreBtn.textContent = "全生态跨机恢复向导";
      restoreBtn.addEventListener("click", () => {
        void lvSnapshotVault.openRestoreWizardDialog().catch((err) => {
          showMessage(tr(plugin, "e4.settings.restoreOpenFailedPrefix", "打开跨机恢复向导失败：") + String(err instanceof Error ? err.message : err), 4000, "error");
        });
      });

      wrap.appendChild(backupBtn);
      wrap.appendChild(restoreBtn);
      return wrap;
    },
    getEleVal: () => undefined,
    setEleVal: () => {},
  });

  plugin.settingUtils.addItem({
    title: "[数据与容灾] 旧版错题反思批量迁移",
    description: "把旧版 wrongbook/reflections 与诊断记录迁入题目块下的受控反思子块；迁移前强制落一份跨机快照，备份失败即中止（0 修改）。",
    type: "custom",
    key: "legacyReflectionMigration",
    value: undefined,
    direction: "row",
    createElement: () => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "b3-button b3-button--outline";
      btn.textContent = "批量迁移旧反思";
      btn.addEventListener("click", async () => {
        const wrongbook = (plugin.examApp as { wrongbook?: { migrateLegacyReflectionsToBlocks: () => Promise<{ originalCount: number; migratedCount: number; conflictCount: number }> } } | null)?.wrongbook;
        if (!wrongbook) {
          showMessage(tr(plugin, "e4.settings.appNotReady", "考试应用尚未就绪，请稍后重试"), 3200, "error");
          return;
        }
        btn.disabled = true;
        const origText = btn.textContent;
        btn.textContent = "迁移中…";
        try {
          const report = await withPreMigrationSnapshot(
            { host: lvSnapshotVault, pluginId: "siyuan-exam", reason: "旧版错题反思迁移" },
            () => wrongbook.migrateLegacyReflectionsToBlocks(),
          );
          showMessage(tr(plugin, "e4.settings.legacyMigrationDonePrefix", "旧反思迁移完成：") + report.migratedCount + "/" + report.originalCount + tr(plugin, "e4.settings.legacyMigrationDoneSuffix", " 条") + (report.conflictCount ? tr(plugin, "e4.settings.legacyMigrationConflictPrefix", "，冲突 ") + report.conflictCount : ""), 4200, "info");
        } catch (err) {
          showMessage(tr(plugin, "e4.settings.legacyMigrationFailedPrefix", "旧反思迁移失败：") + String(err instanceof Error ? err.message : err), 5000, "error");
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
      return btn;
    },
    getEleVal: () => undefined,
    setEleVal: () => {},
  });

  return new Map([...plugin.settingUtils.settings].map(([k, item]) => [k, item.value]));
}
