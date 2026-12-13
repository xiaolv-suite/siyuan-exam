/**
 * SQL 文本转义（思源内核 SQLite）。
 * - escapeSqlText：转义单引号，用于普通字符串字面量。
 * - escapeSqlLike：在 escapeSqlText 基础上转义 LIKE 通配符 `%` / `_` / `\`，
 *   使用时必须配套 `ESCAPE '\'`，否则用户输入的 `%`/`_` 会被当成通配符。
 */
export function escapeSqlText(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/'/g, "''");
}

export function escapeSqlLike(raw: string | null | undefined): string {
  return escapeSqlText(raw).replace(/[\\%_]/g, (m) => `\\${m}`);
}
