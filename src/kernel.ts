import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
// 小驴考试 · 内核插件：只读 MCP capability lv_exam（复用共享 lv-kernel-mcp 运行时）
// 通过 siyuan.agent.registerCapability 暴露到官方 /mcp；数据来源仅限插件 petal storage（banks.json / attempts/*）与内核只读 API（/api/query/sql）。
// 不注册任何写 action；不读取凭据；不打印请求 token；错误详情经共享运行时脱敏后落内核日志。
import type * as kernel from "siyuan/kernel";
import { questionFromBlock } from "./core/blockTemplate";
import type { Question } from "./core/types";
import {
    McpToolError,
    registerKernelMcpCapability,
    unregisterKernelMcpCapability,
    type KernelMcpSiyuanLike,
    type McpCapabilityDefinition,
    type McpSchema,
} from "./libs/lv-kernel-mcp";

const api: kernel.ISiyuan = siyuan;

const CAPABILITY_NAME = "lv_exam";
const QUESTION_TYPES = ["single", "multiple", "judge", "fill", "short", "material"] as const;
const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 10;
const MAX_OFFSET = 100000;
const MAX_QUERY_LEN = 100;
const MAX_KP_LEN = 80;
const MAX_QID_LEN = 84;
const MAX_BANK_ID_LEN = 120;

interface BankLite {
    id: string;
    name: string;
    createdAt: number | null;
    notebookId: string;
    rootHPath: string;
    category: string | null;
    sampleState: string | null;
}

interface NotebookLite {
    id: string;
    closed?: boolean;
    encrypted?: boolean;
    unlocked?: boolean;
    state?: string;
}

interface AttemptLite {
    eid: string;
    ts: number;
    qid: string;
    verdict: string;
}

const BUSINESS_PROPERTIES: Record<string, McpSchema> = {
    bankId: {
        type: "string",
        maxLength: MAX_BANK_ID_LEN,
        description: "题库 id（search_questions 可选；省略时在所有已登记题库的笔记本范围内检索）。",
    },
    query: {
        type: "string",
        maxLength: MAX_QUERY_LEN,
        description: "search_questions 的题面关键字（可选，匹配块内容）。",
    },
    type: {
        type: "string",
        enum: [...QUESTION_TYPES],
        description: "search_questions 的题型过滤（可选）。",
    },
    kp: {
        type: "string",
        maxLength: MAX_KP_LEN,
        description: "search_questions 的考点过滤（可选，按 custom-exam-kp 模糊匹配）。",
    },
    qid: {
        type: "string",
        maxLength: MAX_QID_LEN,
        description: "get_question 的题目 exam-id（必填）。",
    },
    limit: {
        type: "integer",
        minimum: 1,
        maximum: MAX_LIMIT,
        description: "search_questions / wrong_summary 的返回条数上限（默认 10，最大 50）。",
    },
    offset: {
        type: "integer",
        minimum: 0,
        maximum: MAX_OFFSET,
        description: "search_questions 的分页偏移（默认 0）。",
    },
};

const DESCRIPTION = [
    "[read] 小驴考试（Lv Exam）只读查询工具：读取题库登记、题目块（custom-exam-* 属性）与作答流水，用于外部 MCP 客户端检索题目、查看统计与错题概况。",
    "全部 action 均为只读，不写任何数据、不修改用户 Markdown；返回统一为 {ok, action, data} 或 {ok:false, action, error:{code,message}}。",
    "题目数据来源：思源 blocks/attributes 中带 custom-exam-* 属性的块（只读 SQL）与插件 petal 存储（banks.json、attempts/log.json 及其月分片）。",
].join(" ");

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

function errText(e: unknown): string {
    if (e instanceof Error) return e.message || e.name;
    return sanitizeLvUserError(e);
}

function asText(v: unknown, fallback = ""): string {
    return typeof v === "string" ? v : fallback;
}

function asNumber(v: unknown): number | null {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
    return null;
}

function snippet(text: string, max: number): string {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, max)}…`;
}

function sqlQuote(value: string): string {
    return `'${value.replace(/'/g, "''")}'`;
}

function escapeLike(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

async function readStorageJson(relPath: string): Promise<unknown | null> {
    try {
        const obj = await api.storage.get(relPath);
        const text = await obj.text();
        if (!text || !text.trim()) return null;
        return JSON.parse(text);
    } catch (e: unknown) {
        const message = errText(e);
        if (/no such file|not exist|not found|ENOENT|404/i.test(message)) return null;
        throw e;
    }
}

async function kernelPost(endpoint: string, payload: Record<string, unknown>): Promise<unknown> {
    const res = await api.client.fetch(endpoint as `/api/${string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const rawText = await res.text();
    let parsed: unknown;
    try {
        parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
        throw new Error(`内核接口 ${endpoint} 返回非 JSON（HTTP ${res.status}）`);
    }
    if (!res.ok) {
        throw new Error(`内核接口 ${endpoint} HTTP ${res.status}`);
    }
    if (!isRecord(parsed)) {
        throw new Error(`内核接口 ${endpoint} 响应格式异常`);
    }
    const code = asNumber(parsed.code);
    if (code !== 0) {
        const msg = asText(parsed.msg, "未知错误");
        throw new Error(`内核接口 ${endpoint} 失败 code=${code ?? "?"}：${snippet(msg, 160)}`);
    }
    return parsed.data;
}

const SQL_PAGE_SIZE = 1000;
const SQL_MAX_ROWS = 1_000_000;
const HYDRATE_BLOCK_CHUNK = 64;

function hasExplicitSqlLimit(statement: string): boolean {
    return /\blimit\b/i.test(statement);
}

/**
 * 内核 /api/query/sql 对不带 LIMIT 的 SELECT 默认只返回前 64 行（truncated:true）。
 * 未自带 LIMIT 的只读查询统一显式追加 LIMIT/OFFSET 翻页取全量；已带 LIMIT 的语句保持单次执行。
 */
async function sqlRows(statement: string): Promise<Record<string, unknown>[]> {
    if (hasExplicitSqlLimit(statement)) {
        const data = await kernelPost("/api/query/sql", { stmt: statement });
        if (!Array.isArray(data)) return [];
        return data.filter(isRecord);
    }
    const all: Record<string, unknown>[] = [];
    for (let offset = 0; offset < SQL_MAX_ROWS; offset += SQL_PAGE_SIZE) {
        const data = await kernelPost("/api/query/sql", {
            stmt: `${statement} LIMIT ${SQL_PAGE_SIZE} OFFSET ${offset}`,
        });
        const rows = Array.isArray(data) ? data.filter(isRecord) : [];
        all.push(...rows);
        if (rows.length < SQL_PAGE_SIZE) break;
    }
    return all;
}

async function readBanks(): Promise<BankLite[]> {
    const raw = await readStorageJson("banks.json");
    let list: unknown[] = [];
    if (Array.isArray(raw)) list = raw;
    else if (isRecord(raw) && Array.isArray(raw.banks)) list = raw.banks;
    const out: BankLite[] = [];
    const seen = new Set<string>();
    for (const item of list) {
        if (!isRecord(item)) continue;
        const id = asText(item.id).trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const rootHPath = asText(item.rootHPath).replace(/\/+$/, "");
        out.push({
            id,
            name: asText(item.name, id).trim() || id,
            createdAt: asNumber(item.createdAt),
            notebookId: asText(item.notebookId, id).trim() || id,
            rootHPath,
            category: asText(item.category) || null,
            sampleState: asText(item.sampleState) || null,
        });
        if (out.length >= 200) break;
    }
    return out;
}

function buildBankScopeSql(banks: BankLite[], bankId: string | null): string {
    if (bankId) {
        const bank = banks.find((b) => b.id === bankId);
        if (!bank) throw new McpToolError("BANK_NOT_FOUND", "未找到对应题库，请先调用 list_banks 获取 bankId");
        let cond = `box=${sqlQuote(bank.notebookId)} AND type='d'`;
        if (bank.rootHPath) {
            const rootLike = `${escapeLike(bank.rootHPath)}/%`;
            cond += ` AND (hpath=${sqlQuote(bank.rootHPath)} OR hpath LIKE ${sqlQuote(rootLike)} ESCAPE '\\')`;
        }
        return `b.root_id IN (SELECT id FROM blocks WHERE ${cond})`;
    }
    const notebooks = Array.from(new Set(banks.map((b) => b.notebookId).filter(Boolean)));
    if (!notebooks.length) return "";
    return `b.root_id IN (SELECT id FROM blocks WHERE type='d' AND box IN (${notebooks.map(sqlQuote).join(",")}))`;
}

async function readNotebookAccess(): Promise<Map<string, NotebookLite>> {
    const data = await kernelPost("/api/notebook/lsNotebooks", {});
    const out = new Map<string, NotebookLite>();
    const list = Array.isArray(data)
        ? data
        : isRecord(data) && Array.isArray(data.notebooks)
          ? data.notebooks
          : [];
    for (const item of list) {
        if (!isRecord(item)) continue;
        const id = asText(item.id).trim();
        if (!id) continue;
        out.set(id, {
            id,
            closed: item.closed === true,
            encrypted: item.encrypted === true,
            unlocked: item.unlocked === true,
            state: asText(item.state),
        });
    }
    return out;
}

function isBlockedNotebook(notebook: NotebookLite | undefined): boolean {
    if (!notebook) return true;
    if (notebook.closed === true || notebook.encrypted === true || notebook.unlocked === true) return true;
    const state = String(notebook.state ?? "").trim();
    return state === "Locked" || state === "Unlocked" || state === "Unlocking" || state === "Locking";
}

/** 加密/关闭/未登记笔记本一律 fail-closed 剔除，只保留允许的题库 */
async function readScopedBanks(): Promise<BankLite[]> {
    const banks = await readBanks();
    if (!banks.length) return [];
    const notebooks = await readNotebookAccess();
    return banks.filter((bank) => !isBlockedNotebook(notebooks.get(bank.notebookId)));
}

async function readScopedQids(scopeSql: string): Promise<Set<string>> {
    const out = new Set<string>();
    if (!scopeSql) return out;
    const rows = await sqlRows(
        `SELECT DISTINCT a.value AS qid FROM attributes a
         JOIN blocks b ON b.id = a.block_id
         WHERE a.name = 'custom-exam-id' AND ${scopeSql}`,
    );
    for (const row of rows) {
        const qid = asText(row.qid).trim();
        if (qid) out.add(qid);
    }
    return out;
}

async function hydrateQuestions(
    rows: Record<string, unknown>[],
    detail: boolean,
): Promise<Record<string, unknown>[]> {
    const blockIds: string[] = [];
    const seenBlock = new Set<string>();
    for (const row of rows) {
        const blockId = asText(row.blockId).trim();
        if (!blockId || seenBlock.has(blockId)) continue;
        seenBlock.add(blockId);
        blockIds.push(blockId);
    }
    if (!blockIds.length) return [];

    const attrsByBlock = new Map<string, Record<string, string>>();
    for (let chunkStart = 0; chunkStart < blockIds.length; chunkStart += HYDRATE_BLOCK_CHUNK) {
        const chunk = blockIds.slice(chunkStart, chunkStart + HYDRATE_BLOCK_CHUNK);
        const attrRows = await sqlRows(
            `SELECT a.block_id AS blockId, a.name AS attrName, a.value AS attrValue
             FROM attributes a
             WHERE a.block_id IN (${chunk.map(sqlQuote).join(",")})
               AND a.name LIKE 'custom-exam-%' ESCAPE '\\'
             ORDER BY a.block_id, a.name`,
        );
        for (const attr of attrRows) {
            const blockId = asText(attr.blockId);
            const name = asText(attr.attrName);
            if (!blockId || !name) continue;
            let map = attrsByBlock.get(blockId);
            if (!map) {
                map = {};
                attrsByBlock.set(blockId, map);
            }
            map[name] = asText(attr.attrValue);
        }
    }

    const outById = new Map<string, Record<string, unknown>>();
    for (const row of rows) {
        const blockId = asText(row.blockId);
        if (!blockId) continue;
        const attrs = attrsByBlock.get(blockId);
        if (!attrs) continue;
        const text = asText(row.markdown) || asText(row.content);
        if (!text) continue;
        let q: Question | null;
        try {
            q = questionFromBlock({ attrs, text, unescapeTextAttrs: true });
        } catch {
            continue;
        }
        if (!q || !q.id || outById.has(q.id)) continue;
        const base: Record<string, unknown> = {
            qid: q.id,
            type: q.type,
            kp: q.kp ?? null,
            difficulty: typeof q.difficulty === "number" && Number.isFinite(q.difficulty) ? q.difficulty : null,
            score: typeof q.score === "number" && Number.isFinite(q.score) ? q.score : null,
            source: q.source ?? null,
            year: q.year ?? null,
            tags: Array.isArray(q.userTags) ? q.userTags : [],
            blockId,
            rootId: asText(row.rootId) || null,
            hpath: asText(row.hpath) || null,
            hasAnalysis: Boolean(q.analysis),
        };
        if (detail) {
            base.stem = q.stem ?? "";
            base.options = Array.isArray(q.options) ? q.options : [];
            base.answer = q.answer ?? "";
            base.analysis = q.analysis ?? "";
            base.expansion = q.expansion ?? "";
            base.origin = q.origin ?? null;
            base.batch = q.batch ?? null;
            base.review = q.review ?? null;
            base.status = q.status ?? null;
            base.hash = q.hash ?? null;
        } else {
            base.stemSnippet = snippet(q.stem ?? "", 200);
            base.optionsCount = Array.isArray(q.options) ? q.options.length : 0;
            base.hasAnswer = Boolean(q.answer);
        }
        outById.set(q.id, base);
    }
    return Array.from(outById.values());
}

async function actionListBanks(): Promise<Record<string, unknown>> {
    const banks = await readScopedBanks();
    return { total: banks.length, banks };
}

async function actionStats(): Promise<Record<string, unknown>> {
    const banks = await readScopedBanks();
    const scopeSql = buildBankScopeSql(banks, null);
    let questionCount = 0;
    let allowedQids = new Set<string>();
    if (scopeSql) {
        const countRows = await sqlRows(
            `SELECT COUNT(*) AS total FROM blocks b
             WHERE ${scopeSql}
               AND EXISTS (SELECT 1 FROM attributes a WHERE a.block_id = b.id AND a.name LIKE 'custom-exam-%' ESCAPE '\\')`,
        );
        questionCount = asNumber(countRows[0]?.total) ?? 0;
        allowedQids = await readScopedQids(scopeSql);
    }
    const events = (await readAttemptEvents()).filter((event) => allowedQids.has(event.qid));
    const summary = summarizeAttempts(events);
    return {
        banks: banks.length,
        questions: questionCount,
        attempts: summary.counts,
        wrongQuestions: summary.wrongQuestions,
        generatedAt: Date.now(),
    };
}

async function actionSearchQuestions(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const bankId = readOptionalString(input, "bankId", MAX_BANK_ID_LEN);
    const query = readOptionalString(input, "query", MAX_QUERY_LEN);
    const kp = readOptionalString(input, "kp", MAX_KP_LEN);
    const typeRaw = readOptionalString(input, "type", 16);
    let type: string | null = null;
    if (typeRaw) {
        if (!(QUESTION_TYPES as readonly string[]).includes(typeRaw)) {
            throw new McpToolError("INVALID_ARGUMENT", `不支持的题型：${snippet(typeRaw, 16)}`);
        }
        type = typeRaw;
    }
    const limit = readInt(input, "limit", DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = readInt(input, "offset", 0, 0, MAX_OFFSET);

    const banks = await readScopedBanks();
    const scopeSql = buildBankScopeSql(banks, bankId);
    if (!scopeSql) {
        return { total: 0, limit, offset, bankId, items: [], note: "尚未登记任何题库（banks.json 为空）" };
    }
    const where: string[] = [
        scopeSql,
        "EXISTS (SELECT 1 FROM attributes a WHERE a.block_id = b.id AND a.name LIKE 'custom-exam-%' ESCAPE '\\')",
    ];
    if (query) {
        const pattern = sqlQuote(`%${escapeLike(query)}%`);
        where.push(`(b.content LIKE ${pattern} ESCAPE '\\' OR b.markdown LIKE ${pattern} ESCAPE '\\')`);
    }
    if (type) {
        where.push(
            `EXISTS (SELECT 1 FROM attributes t WHERE t.block_id = b.id AND t.name = 'custom-exam-type' AND t.value = ${sqlQuote(type)})`,
        );
    }
    if (kp) {
        const pattern = sqlQuote(`%${escapeLike(kp)}%`);
        where.push(
            `EXISTS (SELECT 1 FROM attributes k WHERE k.block_id = b.id AND k.name = 'custom-exam-kp' AND k.value LIKE ${pattern} ESCAPE '\\')`,
        );
    }
    const whereSql = where.join(" AND ");
    const countRows = await sqlRows(`SELECT COUNT(*) AS total FROM blocks b WHERE ${whereSql}`);
    const total = asNumber(countRows[0]?.total) ?? 0;
    const rows = await sqlRows(
        `SELECT b.id AS blockId, b.root_id AS rootId, b.content AS content, b.markdown AS markdown, b.hpath AS hpath
         FROM blocks b
         WHERE ${whereSql}
         ORDER BY b.id
         LIMIT ${limit} OFFSET ${offset}`,
    );
    const items = await hydrateQuestions(rows, false);
    return { total, limit, offset, bankId, items };
}

async function actionGetQuestion(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const qid = readOptionalString(input, "qid", MAX_QID_LEN);
    if (!qid) throw new McpToolError("MISSING_ARGUMENT", "get_question 需要提供 qid");
    const banks = await readScopedBanks();
    const scopeSql = buildBankScopeSql(banks, null);
    if (!scopeSql) throw new McpToolError("QUESTION_NOT_FOUND", "未找到该 qid 对应的题目块");
    const hitRows = await sqlRows(
        `SELECT a.block_id AS blockId FROM attributes a
         JOIN blocks b ON b.id = a.block_id
         WHERE a.name = 'custom-exam-id' AND a.value = ${sqlQuote(qid)}
           AND ${scopeSql}
         LIMIT 5`,
    );
    const ids = hitRows.map((r) => asText(r.blockId)).filter(Boolean);
    if (!ids.length) throw new McpToolError("QUESTION_NOT_FOUND", "未找到该 qid 对应的题目块");
    const rows = await sqlRows(
        `SELECT b.id AS blockId, b.root_id AS rootId, b.content AS content, b.markdown AS markdown, b.hpath AS hpath
         FROM blocks b
         WHERE b.id IN (${ids.map(sqlQuote).join(",")})`,
    );
    const items = await hydrateQuestions(rows, true);
    if (!items.length) throw new McpToolError("QUESTION_PARSE_FAILED", "题目块存在但解析失败（属性或内容不完整）");
    return { question: items[0] };
}

async function actionWrongSummary(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const limit = readInt(input, "limit", DEFAULT_LIMIT, 1, MAX_LIMIT);
    const banks = await readScopedBanks();
    const scopeSql = buildBankScopeSql(banks, null);
    const allowedQids = await readScopedQids(scopeSql);
    const events = (await readAttemptEvents()).filter((event) => allowedQids.has(event.qid));
    const summary = summarizeAttempts(events);
    return {
        attempts: summary.counts,
        wrongQuestions: summary.wrongQuestions,
        topWrong: summary.topWrong.slice(0, limit),
    };
}

function readOptionalString(input: Record<string, unknown>, key: string, maxLen: number): string | null {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === "") return null;
    if (typeof raw !== "string") throw new McpToolError("INVALID_ARGUMENT", `参数 ${key} 必须是字符串`);
    const value = raw.trim();
    if (!value) return null;
    if (value.length > maxLen) throw new McpToolError("INVALID_ARGUMENT", `参数 ${key} 超过长度上限 ${maxLen}`);
    return value;
}

function readInt(input: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number {
    const raw = input[key];
    if (raw === undefined || raw === null) return fallback;
    if (typeof raw !== "number" || !Number.isInteger(raw)) {
        throw new McpToolError("INVALID_ARGUMENT", `参数 ${key} 必须是整数`);
    }
    if (raw < min || raw > max) throw new McpToolError("INVALID_ARGUMENT", `参数 ${key} 超出范围 ${min}..${max}`);
    return raw;
}

function extractShardOps(raw: unknown): Record<string, unknown>[] {
    if (Array.isArray(raw)) return raw.filter(isRecord);
    if (!isRecord(raw)) return [];
    if (Array.isArray(raw.records)) return raw.records.filter(isRecord);
    if (Array.isArray(raw.events)) {
        return raw.events
            .filter(isRecord)
            .map((ev) => ({ op: "append", eventId: ev.eid, event: ev }));
    }
    return [];
}

function toAttemptEvent(raw: unknown): AttemptLite | null {
    if (!isRecord(raw)) return null;
    const eid = asText(raw.eid).trim();
    const qid = asText(raw.qid).trim();
    const verdict = asText(raw.verdict).trim();
    const ts = asNumber(raw.ts);
    if (!eid || !qid || !verdict || ts === null) return null;
    return { eid, ts, qid, verdict };
}

function applyAttemptOps(ops: Record<string, unknown>[], byEid: Map<string, AttemptLite>): void {
    for (const rec of ops) {
        const op = asText(rec.op, "append");
        if (op === "append" || !rec.op) {
            const event = toAttemptEvent(rec.event ?? rec);
            if (event && !byEid.has(event.eid)) byEid.set(event.eid, event);
            continue;
        }
        if (op === "pop") {
            const target = asText(rec.targetEventId);
            if (target) byEid.delete(target);
            continue;
        }
        if (op === "update") {
            const target = asText(rec.targetEventId);
            const existing = target ? byEid.get(target) : undefined;
            if (existing && isRecord(rec.patch) && typeof rec.patch.verdict === "string") {
                existing.verdict = rec.patch.verdict;
            }
            continue;
        }
        // remap / prune 等操作不参与本次只读统计
    }
}

async function readAttemptEvents(): Promise<AttemptLite[]> {
    const byEid = new Map<string, AttemptLite>();
    const raw = await readStorageJson("attempts/log.json");
    if (raw === null) return [];
    if (isRecord(raw) && raw.sharded === true) {
        const keys = Array.isArray(raw.shardKeys) ? raw.shardKeys : [];
        for (const key of keys) {
            if (typeof key !== "string" || !/^attempts\/shards\/[A-Za-z0-9._-]+$/.test(key) || key.includes("..")) continue;
            const shard = await readStorageJson(`${key}.json`);
            if (shard === null) continue;
            applyAttemptOps(extractShardOps(shard), byEid);
        }
    } else if (Array.isArray(raw)) {
        for (const item of raw) {
            const event = toAttemptEvent(item);
            if (event && !byEid.has(event.eid)) byEid.set(event.eid, event);
        }
    } else if (isRecord(raw) && Array.isArray(raw.events)) {
        for (const item of raw.events) {
            const event = toAttemptEvent(item);
            if (event && !byEid.has(event.eid)) byEid.set(event.eid, event);
        }
    }
    return Array.from(byEid.values()).sort((a, b) => a.ts - b.ts);
}

function summarizeAttempts(events: AttemptLite[]): {
    counts: {
        total: number;
        correct: number;
        wrong: number;
        notAttempted: number;
        uniqueQuestions: number;
        lastAttemptAt: number | null;
    };
    wrongQuestions: number;
    topWrong: Array<{
        qid: string;
        wrongCount: number;
        attempts: number;
        lastVerdict: string;
        lastWrongAt: number | null;
        lastAttemptAt: number;
    }>;
} {
    let correct = 0;
    let wrong = 0;
    let notAttempted = 0;
    let lastAttemptAt: number | null = null;
    const byQid = new Map<
        string,
        { wrongCount: number; attempts: number; lastVerdict: string; lastWrongAt: number | null; lastAttemptAt: number }
    >();
    for (const ev of events) {
        if (ev.verdict === "correct") correct += 1;
        else if (ev.verdict === "wrong") wrong += 1;
        else notAttempted += 1;
        if (lastAttemptAt === null || ev.ts > lastAttemptAt) lastAttemptAt = ev.ts;
        let item = byQid.get(ev.qid);
        if (!item) {
            item = { wrongCount: 0, attempts: 0, lastVerdict: "", lastWrongAt: null, lastAttemptAt: 0 };
            byQid.set(ev.qid, item);
        }
        item.attempts += 1;
        if (ev.verdict === "wrong") {
            item.wrongCount += 1;
            if (item.lastWrongAt === null || ev.ts > item.lastWrongAt) item.lastWrongAt = ev.ts;
        }
        if (ev.ts >= item.lastAttemptAt) {
            item.lastAttemptAt = ev.ts;
            item.lastVerdict = ev.verdict;
        }
    }
    const topWrong = Array.from(byQid.entries())
        .filter(([, v]) => v.wrongCount > 0)
        .map(([qid, v]) => ({ qid, ...v }))
        .sort((a, b) => b.wrongCount - a.wrongCount || b.lastAttemptAt - a.lastAttemptAt);
    return {
        counts: {
            total: events.length,
            correct,
            wrong,
            notAttempted,
            uniqueQuestions: byQid.size,
            lastAttemptAt,
        },
        wrongQuestions: topWrong.length,
        topWrong,
    };
}

const CAPABILITY_DEFINITION: McpCapabilityDefinition = {
    name: CAPABILITY_NAME,
    title: "小驴考试 · 只读查询",
    description: DESCRIPTION,
    properties: BUSINESS_PROPERTIES,
    actions: {
        list_banks: {
            description: "列出已登记题库（[read]）",
            effects: { localRead: true },
            run: () => actionListBanks(),
        },
        stats: {
            description: "题库/题目/作答汇总统计（[read]）",
            effects: { localRead: true },
            run: () => actionStats(),
        },
        search_questions: {
            description: "按题库/关键字/题型/考点检索题目摘要（[read]）",
            effects: { localRead: true },
            run: (input) => actionSearchQuestions(input),
        },
        get_question: {
            description: "按 qid 读取题目详情（[read]）",
            effects: { localRead: true },
            run: (input) => actionGetQuestion(input),
        },
        wrong_summary: {
            description: "按作答流水聚合错题统计（[read]）",
            effects: { localRead: true },
            run: (input) => actionWrongSummary(input),
        },
    },
};

let registeredName = "";

api.plugin.lifecycle.onload = async () => {
    await api.logger.info(`[${api.plugin.name}] kernel MCP loading (read-only ${CAPABILITY_NAME})`);
    const reg = await registerKernelMcpCapability(api as unknown as KernelMcpSiyuanLike, CAPABILITY_DEFINITION);
    registeredName = reg.registered.name || CAPABILITY_NAME;
    await api.logger.info(`[${api.plugin.name}] registered capability ${CAPABILITY_NAME} as ${registeredName} (read-only)`);
};

api.plugin.lifecycle.onunload = async () => {
    if (!registeredName) return;
    try {
        await unregisterKernelMcpCapability(api as unknown as KernelMcpSiyuanLike, CAPABILITY_NAME);
        await api.logger.info(`[${api.plugin.name}] unregistered capability ${CAPABILITY_NAME}`);
    } catch (e: unknown) {
        await api.logger.warn(`[${api.plugin.name}] unregisterCapability failed: ${snippet(errText(e), 200)}`);
    }
    registeredName = "";
};
