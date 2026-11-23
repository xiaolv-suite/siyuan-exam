import { showMessage } from "siyuan";
import { SettingUtils } from "../libs/setting-utils";
import type { PluginHost } from "./pluginContext";

export function setupPluginSettings(plugin: PluginHost): Map<string, unknown> {
  plugin.settingUtils = new SettingUtils({
    plugin,
    callback: () => {
      showMessage(plugin.i18n["settingSaved"], 2600, "info");
    },
    onSaveError: (error) => {
      showMessage((plugin.i18n["setting.saveFailed"] ?? "设置保存失败；输入已保留，重新打开插件设置后可再次保存。") + " " + String(error instanceof Error ? error.message : error), 6000, "error");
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
    title: `[提醒与通知] ${plugin.i18n["setting.reviewReminder.title"] ?? "每日错题到期提醒"}`,
    description: plugin.i18n["setting.reviewReminder.desc"] ?? "题库中存在艾宾浩斯临界衰减期错题时，在桌面右上角弹窗提醒复习巩固（关闭后彻底静默）",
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
    title: `[AI智能体] ${plugin.i18n["setting.aiKey.title"]}`,
    description: plugin.i18n["setting.aiKey.desc"],
    type: "textinput",
    key: "aiKey",
    value: "",
    direction: "row",
    password: true,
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

  return new Map([...plugin.settingUtils.settings].map(([k, item]) => [k, item.value]));
}
