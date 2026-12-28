/**
 * 设置恢复默认（共享 helper）：确认框 → 跳过 AI Key → 写回默认值 → 保存 → 结果/失败提示。
 * 设置页顶栏「恢复默认」按钮、命令面板与命令注册统一复用此逻辑。
 */
import { confirmDialogSync } from "./dialog";
import { showMessage } from "./notice";

export type SettingResetNotify = (message: string, timeout?: number, type?: "info" | "error" | "warning") => void;

export interface SettingResetContext {
  i18n?: Readonly<Record<string, string>>;
  defaults?: Iterable<readonly [string, unknown]> | null;
  utils?: {
    set(key: string, value: unknown): void;
    save(): Promise<unknown>;
  } | null;
}

export interface SettingResetDeps {
  confirm?: (options: { title: string; content: string }) => boolean | Promise<boolean>;
  notify?: SettingResetNotify;
}

/**
 * 弹出确认框并在确认后恢复默认设置。
 * - 绝不重置 `aiKey`（AI 密钥保留，由宿主密钥库独立管理）。
 * - 确认取消/无设置工具时返回 false，不写入任何值。
 * - 保存失败时回显现有 `setting.saveFailed` 提示并返回 false，不丢弃已输入内容。
 */
export async function resetExamSettings(ctx: SettingResetContext, deps: SettingResetDeps = {}): Promise<boolean> {
  const pack = ctx.i18n;
  const t = (key: string, fallback: string): string => {
    const value = pack?.[key];
    return typeof value === "string" && value.trim() ? value : fallback;
  };
  const confirm = deps.confirm ?? confirmDialogSync;
  const notify = deps.notify ?? showMessage;
  const ok = await confirm({
    title: t("setting.resetConfirmTitle", "Restore default settings"),
    content: t(
      "setting.resetConfirmContent",
      "Restore all default Lv Exam settings? Your AI key will be preserved and will not be cleared.",
    ),
  });
  if (!ok) return false;
  const utils = ctx.utils;
  if (!utils || typeof utils.set !== "function" || typeof utils.save !== "function") return false;
  for (const [key, def] of ctx.defaults ?? []) {
    if (key === "aiKey") continue;
    utils.set(key, def);
  }
  try {
    await utils.save();
    notify(t("setting.resetDone", "Settings restored to defaults (AI key fallback copy preserved)"), 4000, "info");
    return true;
  } catch (error) {
    notify(
      `${t("setting.saveFailed", "Settings could not be saved. Your inputs are kept; reopen plugin settings to retry.")} ${String(
        error instanceof Error ? error.message : error,
      )}`,
      6000,
      "error",
    );
    return false;
  }
}
