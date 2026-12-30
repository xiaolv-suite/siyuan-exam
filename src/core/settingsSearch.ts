/**
 * 设置搜索（快赢 · exam 仓）：纯检索逻辑。
 *
 * 设置弹窗由宿主的 SettingUtils 原生渲染，目录在打开时由各设置项的
 * 标题 / 描述 / 分组 / 选项文案即时构建；本模块只负责归一化、匹配与稳定排序，
 * 不依赖 DOM / siyuan / i18n 运行时，便于单测与真实浏览器回归。
 */

export interface SettingsSearchEntry {
  /** 对应 SettingUtils 的 item.key。 */
  id: string;
  /** 去掉「[分组]」前缀后的设置标题（实际展示文案）。 */
  title: string;
  description: string;
  /** 标题前缀中的分组名（已有 UI 分组或空）。 */
  group?: string;
  /** 额外可检索文案：select 选项等。 */
  extra?: string;
  /** 技术别名/英文近义词（仅 ASCII，不新增裸中文）。 */
  keywords?: readonly string[];
}

export interface SettingsSearchHit {
  id: string;
  title: string;
  description: string;
  group: string;
  score: number;
}

/** 26 个设置项的技术别名表；未知/未来新增项缺省也能按标题、描述检索。 */
export const SETTING_SEARCH_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  examDate: ["exam", "date", "deadline", "countdown"],
  sprintDays: ["sprint", "days", "threshold"],
  dailyGoal: ["daily", "goal", "quota"],
  reciteGroupSize: ["recite", "group", "size"],
  perQuestionTimeoutS: ["timeout", "timer", "seconds"],
  feedbackTiming: ["feedback", "timing", "immediate", "group", "end"],
  materialInterleave: ["material", "interleave", "shuffle", "interleaving"],
  examProfiles: ["profiles", "exam", "dates", "multiple"],
  quickAvoidDays: ["avoid", "dedup", "window", "days"],
  eliminateStreak: ["streak", "eliminate", "wrong", "clearing"],
  reviewReminderEnabled: ["reminder", "notification", "review", "daily"],
  checkinItemId: ["checkin", "check-in", "bridge", "item", "id"],
  checkinThreshold: ["checkin", "check-in", "threshold", "goal"],
  desiredRetention: ["retention", "memory", "fsrs", "algorithm"],
  aiEndpoint: ["ai", "endpoint", "api", "openai", "url"],
  aiModel: ["ai", "model", "gpt"],
  aiCustomHint: ["ai", "prompt", "custom", "hint"],
  aiKey: ["ai", "key", "api", "secret", "token"],
  ocrEndpoint: ["ocr", "umi", "endpoint", "scan"],
  ttsLang: ["tts", "language", "voice", "speech", "sound"],
  ttsRate: ["tts", "rate", "speed", "voice"],
  soundEnabled: ["sound", "audio", "effects"],
  speechEvalEnabled: ["speech", "pronunciation", "eval", "microphone", "speaking"],
  snapshotVaultActions: ["backup", "vault", "snapshot", "restore", "disaster", "recovery"],
  legacyReflectionMigration: ["legacy", "reflection", "migration", "wrongbook", "diagnosis"],
  doctorDiagnostics: ["doctor", "diagnostic", "redact", "issue", "bug", "feedback", "copy"],
};

export function normalizeSettingsSearchText(value: string): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** ASCII 词按词边界匹配，避免 "ai" 命中 "daily"；中文等非 ASCII 词保持子串匹配。 */
function containsNormalizedTerm(haystack: string, needle: string): boolean {
  if (!needle) return false;
  if (!/^[\x20-\x7e]+$/.test(needle) || !/[a-z0-9]/.test(needle)) return haystack.includes(needle);
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?=$|[^a-z0-9])`).test(haystack);
}

export function searchSettingsEntries(entries: readonly SettingsSearchEntry[], rawQuery: string): SettingsSearchHit[] {
  const query = normalizeSettingsSearchText(rawQuery);
  if (!query) return [];
  const tokens = query.split(" ").filter(Boolean);
  const scored: Array<SettingsSearchHit & { order: number }> = [];

  entries.forEach((entry, order) => {
    const title = normalizeSettingsSearchText(entry.title);
    const description = normalizeSettingsSearchText(entry.description);
    const group = normalizeSettingsSearchText(entry.group ?? "");
    const extra = normalizeSettingsSearchText(entry.extra ?? "");
    const keywords = (entry.keywords ?? []).map((keyword) => normalizeSettingsSearchText(keyword));
    const searchableTexts = [title, description, group, extra, ...keywords];
    if (!tokens.every((token) => searchableTexts.some((text) => containsNormalizedTerm(text, token)))) return;

    let score = 0;
    if (title === query) score += 1200;
    else if (title.startsWith(query)) score += 700;
    else if (containsNormalizedTerm(title, query)) score += 450;
    if (containsNormalizedTerm(description, query)) score += 90;
    if (containsNormalizedTerm(group, query)) score += 80;
    if (containsNormalizedTerm(extra, query)) score += 70;
    if (keywords.some((keyword) => containsNormalizedTerm(keyword, query))) score += 70;
    for (const token of tokens) {
      if (containsNormalizedTerm(title, token)) score += 40;
      if (containsNormalizedTerm(description, token)) score += 12;
      if (containsNormalizedTerm(group, token)) score += 10;
      if (containsNormalizedTerm(extra, token)) score += 10;
      if (keywords.some((keyword) => containsNormalizedTerm(keyword, token))) score += 8;
    }
    scored.push({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      group: entry.group ?? "",
      score,
      order,
    });
  });

  return scored
    .sort((first, second) => second.score - first.score || first.order - second.order)
    .map(({ order: _order, ...hit }) => hit);
}
