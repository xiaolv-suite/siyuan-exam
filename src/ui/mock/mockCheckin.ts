import type { ExamApp } from "../../app";
import { syncSessionCheckin } from "../practice/services/sessionCheckinService";
import type { CheckinPluginSettings } from "../practice/services/checkinBridgeService";

type SettingHost = {
  settingUtils?: {
    get?<T = unknown>(key: string): T;
  };
};

/** Read the same check-in bridge settings used by practice/recite settlement. */
export function extractMockCheckinSettings(plugin: SettingHost | null | undefined): CheckinPluginSettings {
  const get = (key: string): unknown => plugin?.settingUtils?.get?.(key);
  return {
    checkinItemId: String(get("checkinItemId") ?? "").trim(),
    checkinThreshold: Number(get("checkinThreshold") ?? 0) || 0,
    dailyGoal: Number(get("dailyGoal") ?? 10) || 10,
  };
}

/** Mock hand-in uses the shared per-session ledger and stable `exam:session:<itemId>:<runId>` identity. */
export async function syncMockSessionCheckin(
  app: ExamApp | null | undefined,
  plugin: SettingHost | null | undefined,
  session: { id: string; total: number; correct: number; endedAt?: number },
  win: Window = typeof window !== "undefined" ? window : ({} as Window),
): Promise<{ status: "disabled" | "below-threshold" | "pending" | "synced"; note: string } | null> {
  if (!app) return null;
  const settings = extractMockCheckinSettings(plugin);
  if (!settings.checkinItemId) return null;
  return syncSessionCheckin(app, settings, session, win);
}
