/**
 * 考试导入/导出安全净化与上限守卫（T-P0-12，对齐思源 v3.9.2-beta.1 安全公告）：
 * 导入文本中的 JS/SQL 查询嵌入惰性化/打断，原始 HTML 与 callout 转义，超限输入拒绝。
 * 业务侧生成的合法 `{{SELECT ...}}` 由导出器单独拼接并做参数白名单（不经过本函数）。
 */

export const IMPORT_SECURITY_LIMITS = { maxInputChars: 8 * 1024 * 1024, maxNestingDepth: 64 } as const;

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function toInertInlineCode(text: string): string {
  const n = text.replace(/\s*\r?\n\s*/g, " ").trim();
  let f = "`";
  while (n.includes(f)) f += "`";
  const p = n.startsWith("`") || n.endsWith("`") ? " " : "";
  return `${f}${p}${n}${p}${f}`;
}

/** JS 查询嵌入 `{{//!js ...}}` → 惰性行内代码，绝不落成可执行嵌入。 */
export function neutralizeJsQueryEmbeds(text: string): string {
  return !text || !text.includes("{{")
    ? text
    : text.replace(/\{\{\s*\/\/!js\b([\s\S]*?)\}\}/gi, (_m, body: string) => toInertInlineCode(`//!js${body}`));
}

/** 打断剩余双花括号（含普通查询嵌入 `{{select ...}}`），插零宽空格后 Lute 不再识别为嵌入。 */
export function defuseBraceEmbeds(text: string): string {
  let guard = 0;
  while (text && text.includes("{{") && guard++ < 8) text = text.replace(/\{\{/g, "{\u200B{");
  return text;
}

/** 转义原始 HTML 标签起始（`<tag`/`</tag`/`<!--` 等），保留行内代码与普通大小比较。 */
export function escapeImportedInlineHtml(text: string): string {
  if (!text || !text.includes("<")) return text;
  return text.replace(/(`+)([\s\S]*?)\1|<(?=[A-Za-z/!?])/g, (m, fence) => (fence ? m : "&lt;"));
}

/** 引用块 callout 头标记 `> [!NOTE]` → `> \[!NOTE]`。 */
export function neutralizeCalloutSyntax(text: string): string {
  return !text || !text.includes("[!") ? text : text.replace(/^([ \t]*(?:>[ \t]*)+)\[!/gm, "$1\\[!");
}

/** 打断超级块围栏：`}}}` 插入零宽空格，防止题干破坏题块结构。 */
export function neutralizeSuperblockFences(text: string): string {
  return text ? text.replace(/\}\}\}/g, "}\u200B}}") : text;
}

/** 围栏代码块（``` / ~~~）内原样保留，仅对块外文本执行净化。 */
function mapOutsideFencedCode(text: string, fn: (chunk: string) => string): string {
  const out: string[] = [];
  let buf: string[] = [];
  let fence = "";
  let len = 0;
  const flush = () => {
    if (!buf.length) return;
    out.push(fence ? buf.join("\n") : fn(buf.join("\n")));
    buf = [];
  };
  for (const line of text.split("\n")) {
    if (!fence) {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (m) {
        flush();
        fence = m[1]![0]!;
        len = m[1]!.length;
      }
      buf.push(line);
    } else {
      buf.push(line);
      if (new RegExp(`^ {0,3}${fence === "`" ? "`" : "~"}{${len},}\\s*$`).test(line)) {
        flush();
        fence = "";
        len = 0;
      }
    }
  }
  flush();
  return out.join("\n");
}

/** 导入文本统一净化（题干 / 选项 / 解析 / 答案 / 文档导出字段）。 */
export function sanitizeImportedMarkdown(text: string): string {
  return mapOutsideFencedCode(String(text ?? ""), (chunk) => {
    let o = neutralizeJsQueryEmbeds(chunk);
    o = defuseBraceEmbeds(o);
    o = escapeImportedInlineHtml(o);
    o = neutralizeCalloutSyntax(o);
    return neutralizeSuperblockFences(o);
  });
}

/** 单行短文本净化：折叠换行后走同一净化。 */
export function sanitizeImportedText(text: string): string {
  return sanitizeImportedMarkdown(String(text ?? "").replace(/\s+/g, " ").trim());
}

/** 扫描 Markdown 的括号 / HTML 标签 / 引用块嵌套深度是否超限。 */
export function exceedsMarkdownNestingDepth(text: string, maxDepth: number = IMPORT_SECURITY_LIMITS.maxNestingDepth): boolean {
  const s = String(text ?? "");
  let d = 0;
  for (const ch of s) {
    if ("([{".includes(ch)) {
      if (++d > maxDepth) return true;
    } else if (")]}".includes(ch) && d > 0) d--;
  }
  d = 0;
  for (const m of s.matchAll(/<(\/?)([A-Za-z][\w:-]*)([^<>]*)>/g)) {
    if (m[1] === "/") {
      if (d > 0) d--;
    } else if (!/\/\s*$/.test(m[3] ?? "") && !VOID_TAGS.has(m[2]!.toLowerCase())) {
      if (++d > maxDepth) return true;
    }
  }
  for (const line of s.split(/\r?\n/)) {
    const q = line.match(/^[ \t]*(?:>[ \t]*)+/);
    if (q && (q[0].match(/>/g)?.length ?? 0) > maxDepth) return true;
  }
  return false;
}

/** 校验导入文本大小与嵌套深度；超限直接抛错。 */
export function assertImportTextWithinLimits(
  text: string,
  label = "导入内容",
  limits: { maxChars?: number; maxDepth?: number } = {},
): void {
  const maxChars = limits.maxChars ?? IMPORT_SECURITY_LIMITS.maxInputChars;
  const maxDepth = limits.maxDepth ?? IMPORT_SECURITY_LIMITS.maxNestingDepth;
  const input = String(text ?? "");
  if (input.length > maxChars) throw new Error(`${label}超过大小上限（最多 ${maxChars} 字符），已中止导入`);
  if (exceedsMarkdownNestingDepth(input, maxDepth)) throw new Error(`${label}嵌套层级超过上限（最多 ${maxDepth} 层），已中止导入`);
}

/** 业务 SQL 嵌入参数白名单：去换行/花括号/控制字符，单引号双写，并限制长度。 */
export function sanitizeEmbedSqlParam(value: unknown, maxLen = 128): string {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f{}]/g, "")
    .replace(/'/g, "''")
    .slice(0, maxLen);
}
