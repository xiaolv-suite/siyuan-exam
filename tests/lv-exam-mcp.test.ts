import { afterEach, describe, expect, it, vi } from "vitest";

const ACTIONS = ["list_banks", "stats", "search_questions", "get_question", "wrong_summary"];

interface Registered {
    name: string;
    config: {
        title?: string;
        description: string;
        inputSchema: {
            type: string;
            required: string[];
            additionalProperties: boolean;
            properties: Record<string, any>;
        };
        effects: Record<string, boolean>;
        actionEffects: Record<string, Record<string, boolean>>;
    };
    handler: (input: Record<string, unknown>) => Promise<any>;
}

function makeMockSiyuan(opts: { broken?: boolean; scopeFixture?: boolean; truncationFixture?: boolean } = {}) {
    const scoped = Boolean(opts.scopeFixture);
    const truncating = Boolean(opts.truncationFixture);
    const truncationQuestions = Array.from({ length: 70 }, (_, index) => {
        const n = index + 1;
        const blockId = `b${n}`;
        return {
            blockId,
            qid: `q${n}`,
            row: {
                blockId,
                rootId: `root-${n}`,
                content: `题干${n}`,
                markdown: `题干${n}\n- A. 选项A${n}\n- B. 选项B${n}`,
                hpath: `/题库/卷${n}`,
            },
            attrs: [
                { blockId, attrName: "custom-exam-id", attrValue: `q${n}` },
                { blockId, attrName: "custom-exam-type", attrValue: "single" },
                { blockId, attrName: "custom-exam-answer", attrValue: "A" },
                { blockId, attrName: "custom-exam-kp", attrValue: `考点${n}` },
                { blockId, attrName: "custom-exam-analysis", attrValue: `解析${n}` },
            ],
        };
    });
    const truncationSqlResult = (stmt: string): unknown => {
        let rows: Record<string, unknown>[] = [];
        if (stmt.includes("COUNT(*) AS total")) {
            rows = [{ total: truncationQuestions.length }];
        } else if (stmt.includes("SELECT DISTINCT a.value AS qid")) {
            rows = truncationQuestions.map((q) => ({ qid: q.qid }));
        } else if (stmt.includes("SELECT a.block_id AS blockId FROM attributes a")) {
            const hit = stmt.match(/a\.value = '([^']+)'/);
            const found = hit ? truncationQuestions.find((q) => q.qid === hit[1]) : undefined;
            rows = found ? [{ blockId: found.blockId }] : [];
        } else if (stmt.includes("SELECT a.block_id AS blockId, a.name AS attrName, a.value AS attrValue")) {
            const inMatch = stmt.match(/a\.block_id IN \(([^)]*)\)/);
            const ids = new Set(inMatch ? [...inMatch[1].matchAll(/'([^']*)'/g)].map((m) => m[1]) : []);
            rows = truncationQuestions.flatMap((q) => q.attrs).filter((attr) => ids.has(attr.blockId));
        } else if (stmt.includes("SELECT b.id AS blockId")) {
            const inMatch = stmt.match(/b\.id IN \(([^)]*)\)/);
            if (inMatch) {
                const ids = new Set([...inMatch[1].matchAll(/'([^']*)'/g)].map((m) => m[1]));
                rows = truncationQuestions.map((q) => q.row).filter((row) => ids.has(row.blockId));
            } else {
                rows = truncationQuestions.map((q) => q.row);
            }
        }
        if (!rows.length) return rows;
        const limitMatch = stmt.match(/\bLIMIT\s+(\d+)(?:\s+OFFSET\s+(\d+))?\s*$/i);
        if (!limitMatch) return rows.slice(0, 64);
        const limit = Number(limitMatch[1]);
        const offset = Number(limitMatch[2] ?? 0);
        return rows.slice(offset, offset + limit);
    };
    const files: Record<string, string> = {
        "banks.json": JSON.stringify({
            banks: scoped
                ? [
                      { id: "b-open", name: "正常题库", notebookId: "nb-open", rootHPath: "/open", category: "数学", createdAt: 100 },
                      { id: "b-enc", name: "加密题库", notebookId: "nb-enc", rootHPath: "/enc", category: "数学", createdAt: 100 },
                      { id: "b-closed", name: "关闭题库", notebookId: "nb-closed", rootHPath: "/closed", category: "数学", createdAt: 100 },
                      { id: "b-ghost", name: "失踪题库", notebookId: "nb-missing", rootHPath: "/ghost", category: "数学", createdAt: 100 },
                  ]
                : [
                      { id: "b1", name: "题库一", notebookId: "nb1", rootHPath: "/题库", category: "数学", createdAt: 100 },
                  ],
        }),
        "attempts/log.json": JSON.stringify({
            events: scoped
                ? [
                      { eid: "e-open", ts: 1000, qid: "q-open", verdict: "wrong" },
                      { eid: "e-enc", ts: 2000, qid: "q-enc", verdict: "wrong" },
                      { eid: "e-enc2", ts: 2100, qid: "q-enc", verdict: "wrong" },
                      { eid: "e-closed", ts: 3000, qid: "q-closed", verdict: "wrong" },
                      { eid: "e-other", ts: 4000, qid: "q-other", verdict: "wrong" },
                  ]
                : truncating
                  ? [
                        { eid: "t1", ts: 1000, qid: "q1", verdict: "wrong" },
                        { eid: "t2", ts: 2000, qid: "q70", verdict: "wrong" },
                        { eid: "t3", ts: 3000, qid: "q70", verdict: "correct" },
                    ]
                  : [
                        { eid: "e1", ts: 1000, qid: "q1", verdict: "wrong" },
                        { eid: "e2", ts: 2000, qid: "q1", verdict: "wrong" },
                        { eid: "e3", ts: 3000, qid: "q2", verdict: "correct" },
                    ],
        }),
    };
    const registered: Registered[] = [];
    const unregistered: string[] = [];
    const infoLogs: string[] = [];
    const warnLogs: string[] = [];
    const fetchCalls: string[] = [];
    const openBlockRow = {
        blockId: "b-open1",
        rootId: "root-open",
        content: "正常题干",
        markdown: "正常题干\n- A. 对\n- B. 错",
        hpath: "/open/卷",
    };
    const openAttrs = [
        { blockId: "b-open1", attrName: "custom-exam-id", attrValue: "q-open" },
        { blockId: "b-open1", attrName: "custom-exam-type", attrValue: "single" },
        { blockId: "b-open1", attrName: "custom-exam-answer", attrValue: "A" },
        { blockId: "b-open1", attrName: "custom-exam-kp", attrValue: "数学" },
    ];
    const sqlResult = (stmt: string): unknown => {
        if (truncating) return truncationSqlResult(stmt);
        if (scoped) {
            // 仅允许正常题库 nb-open 的题目进入 SQL 范围；其它笔记本必须被内核 scope 条件排除
            const allowsOpen = stmt.includes("'nb-open'");
            const touchesBlocked = /'nb-enc'|'nb-closed'|'nb-missing'|'nb-other'/.test(stmt);
            if (stmt.includes("SELECT DISTINCT a.value AS qid")) return allowsOpen && !touchesBlocked ? [{ qid: "q-open" }] : [];
            if (stmt.includes("SELECT a.block_id AS blockId FROM attributes a")) {
                return allowsOpen && !touchesBlocked && stmt.includes("'q-open'") ? [{ blockId: "b-open1" }] : [];
            }
            if (stmt.includes("SELECT a.block_id AS blockId, a.name AS attrName, a.value AS attrValue")) {
                return stmt.includes("'b-open1'") ? openAttrs : [];
            }
            if (stmt.includes("COUNT(*) AS total")) return allowsOpen && !touchesBlocked ? [{ total: 1 }] : [{ total: 0 }];
            if (stmt.includes("SELECT b.id AS blockId")) return (allowsOpen && !touchesBlocked) || stmt.includes("'b-open1'") ? [openBlockRow] : [];
            return [];
        }
        if (stmt.includes("SELECT DISTINCT a.value AS qid")) return [{ qid: "q1" }, { qid: "q2" }];
        if (stmt.includes("SELECT a.block_id AS blockId FROM attributes a")) return [{ blockId: "b1" }];
        if (stmt.includes("SELECT a.block_id AS blockId, a.name AS attrName, a.value AS attrValue")) {
            return [
                { blockId: "b1", attrName: "custom-exam-id", attrValue: "q1" },
                { blockId: "b1", attrName: "custom-exam-type", attrValue: "single" },
                { blockId: "b1", attrName: "custom-exam-answer", attrValue: "A" },
                { blockId: "b1", attrName: "custom-exam-kp", attrValue: "集合" },
                { blockId: "b1", attrName: "custom-exam-analysis", attrValue: "解析文本" },
            ];
        }
        if (stmt.includes("COUNT(*) AS total")) return [{ total: 1 }];
        if (stmt.includes("SELECT b.id AS blockId")) {
            return [
                {
                    blockId: "b1",
                    rootId: "root1",
                    content: "题干一",
                    markdown: "题干一\n- A. 选项A\n- B. 选项B",
                    hpath: "/题库/卷",
                },
            ];
        }
        return [];
    };
    const siyuan = {
        plugin: { name: "siyuan-exam", lifecycle: { onload: undefined as any, onunload: undefined as any } },
        storage: {
            get: async (rel: string) => {
                if (!Object.prototype.hasOwnProperty.call(files, rel)) throw new Error("no such file");
                return { text: async () => files[rel] ?? "" };
            },
        },
        logger: {
            info: async (m: string) => {
                infoLogs.push(String(m));
            },
            warn: async (m: string) => {
                warnLogs.push(String(m));
            },
            error: async (m: string) => {
                warnLogs.push(String(m));
            },
        },
        client: {
            fetch: async (endpoint: string, init?: { body?: string }) => {
                fetchCalls.push(endpoint);
                if (opts.broken) {
                    throw new Error("upstream failed Authorization: Bearer TOPSECRET123456 sk-abcdefghijklmnopqrstuvwxyz");
                }
                if (endpoint === "/api/notebook/lsNotebooks") {
                    const notebooks = scoped
                        ? [
                              { id: "nb-open", name: "正常本" },
                              { id: "nb-enc", name: "加密本", encrypted: true, unlocked: true },
                              { id: "nb-closed", name: "关闭本", closed: true },
                              { id: "nb-other", name: "越界本" },
                          ]
                        : [{ id: "nb1", name: "题库一本" }];
                    return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: { notebooks } }) };
                }
                const stmt = String(JSON.parse(init?.body || "{}").stmt || "");
                return { ok: true, status: 200, text: async () => JSON.stringify({ code: 0, data: sqlResult(stmt) }) };
            },
        },
        agent: {
            registerCapability: async (name: string, config: Registered["config"], handler: Registered["handler"]) => {
                registered.push({ name, config, handler });
                return { name: "plugin__siyuan_exam__lv_exam__test" };
            },
            unregisterCapability: async (name: string) => {
                unregistered.push(name);
            },
        },
    };
    return { siyuan, registered, unregistered, infoLogs, warnLogs, fetchCalls };
}

async function boot(opts: { broken?: boolean; scopeFixture?: boolean; truncationFixture?: boolean } = {}) {
    const mock = makeMockSiyuan(opts);
    vi.resetModules();
    vi.stubGlobal("siyuan", mock.siyuan);
    await import("../src/kernel");
    await mock.siyuan.plugin.lifecycle.onload();
    return { ...mock, reg: mock.registered[0] };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("lv_exam 只读 MCP capability（共享 lv-kernel-mcp 运行时）", () => {
    it("注册 5 个只读 action 与严格 schema，所有 action 均声明 localRead，无写能力", async () => {
        const { mock, reg } = await boot().then((x) => ({ mock: x, reg: x.reg }));
        expect(mock.registered).toHaveLength(1);
        expect(mock.registered[0].name).toBe("lv_exam");
        expect(reg.config.title).toBe("小驴考试 · 只读查询");
        expect(reg.config.description).toContain("[read]");
        expect(reg.config.inputSchema.type).toBe("object");
        expect(reg.config.inputSchema.required).toEqual(["action"]);
        expect(reg.config.inputSchema.additionalProperties).toBe(false);
        expect(reg.config.inputSchema.properties.action.enum).toEqual(ACTIONS);
        expect(reg.config.inputSchema.properties.type.enum).toEqual(["single", "multiple", "judge", "fill", "short", "material"]);
        expect(reg.config.effects).toEqual({ localRead: true });
        expect(Object.keys(reg.config.actionEffects).sort()).toEqual([...ACTIONS].sort());
        for (const action of ACTIONS) {
            expect(reg.config.actionEffects[action]).toEqual({ localRead: true });
        }
        await mock.siyuan.plugin.lifecycle.onunload();
        expect(mock.unregistered).toEqual(["lv_exam"]);
    });

    it("list_banks / stats / search_questions / wrong_summary / get_question 只读返回统一信封", async () => {
        const { reg } = await boot();
        const banks = await reg.handler({ action: "list_banks" });
        expect(banks).toMatchObject({ ok: true, action: "list_banks" });
        expect(banks.data.total).toBe(1);
        expect(banks.data.banks[0]).toMatchObject({ id: "b1", name: "题库一", notebookId: "nb1", rootHPath: "/题库" });

        const stats = await reg.handler({ action: "stats" });
        expect(stats.ok).toBe(true);
        expect(stats.data).toMatchObject({ banks: 1, questions: 1, wrongQuestions: 1 });
        expect(stats.data.attempts).toMatchObject({ total: 3, correct: 1, wrong: 2, uniqueQuestions: 2 });

        const search = await reg.handler({ action: "search_questions", bankId: "b1", query: "题干", type: "single", limit: 5, offset: 0 });
        expect(search.ok).toBe(true);
        expect(search.data).toMatchObject({ total: 1, limit: 5, offset: 0, bankId: "b1" });
        expect(search.data.items[0]).toMatchObject({ qid: "q1", type: "single", kp: "集合", hasAnswer: true });

        const detail = await reg.handler({ action: "get_question", qid: "q1" });
        expect(detail).toMatchObject({ ok: true, action: "get_question" });
        expect(detail.data.question).toMatchObject({ qid: "q1", stem: "题干一", answer: "A", analysis: "解析文本" });
        expect(Array.isArray(detail.data.question.options)).toBe(true);

        const wrong = await reg.handler({ action: "wrong_summary", limit: 1 });
        expect(wrong.ok).toBe(true);
        expect(wrong.data.wrongQuestions).toBe(1);
        expect(wrong.data.topWrong[0]).toMatchObject({ qid: "q1", wrongCount: 2, attempts: 2 });
    });

    it("未知 action、非法参数、未知题库/qid 均走统一错误信封", async () => {
        const { reg } = await boot();
        const unknown = await reg.handler({ action: "delete_bank" });
        expect(unknown).toMatchObject({ ok: false, action: "delete_bank", error: { code: "UNKNOWN_ACTION" } });

        const noAction = await reg.handler({});
        expect(noAction.ok).toBe(false);
        expect(noAction.error).toBeTruthy();

        const extra = await reg.handler({ action: "stats", bogus: 1 });
        expect(extra).toMatchObject({ ok: false, error: { code: "INVALID_ARGUMENT" } });

        const badType = await reg.handler({ action: "search_questions", type: "not-a-type" });
        expect(badType).toMatchObject({ ok: false, error: { code: "INVALID_ARGUMENT" } });

        const badLimit = await reg.handler({ action: "wrong_summary", limit: 0 });
        expect(badLimit).toMatchObject({ ok: false, error: { code: "INVALID_ARGUMENT" } });

        const missingQid = await reg.handler({ action: "get_question" });
        expect(missingQid).toMatchObject({ ok: false, error: { code: "MISSING_ARGUMENT" } });

        const badBank = await reg.handler({ action: "search_questions", bankId: "nope" });
        expect(badBank).toMatchObject({ ok: false, error: { code: "BANK_NOT_FOUND" } });

        const dry = await reg.handler({ action: "list_banks", dryRun: true });
        expect(dry).toMatchObject({ ok: false, error: { code: "INVALID_ARGUMENT" } });
    });

    it("加密本/关闭本/越界题目在全部 5 个只读 action 均不泄露", async () => {
        const { reg, fetchCalls } = await boot({ scopeFixture: true });

        const banks = await reg.handler({ action: "list_banks" });
        expect(banks.ok).toBe(true);
        expect(banks.data.total).toBe(1);
        expect(banks.data.banks.map((b: any) => b.id)).toEqual(["b-open"]);

        const searchAll = await reg.handler({ action: "search_questions" });
        expect(searchAll.ok).toBe(true);
        expect(searchAll.data.total).toBe(1);
        expect(searchAll.data.items.map((i: any) => i.qid)).toEqual(["q-open"]);
        expect(JSON.stringify(searchAll)).not.toContain("q-enc");
        expect(JSON.stringify(searchAll)).not.toContain("q-closed");
        expect(JSON.stringify(searchAll)).not.toContain("q-other");

        for (const bankId of ["b-enc", "b-closed", "b-ghost"]) {
            const denied = await reg.handler({ action: "search_questions", bankId });
            expect(denied).toMatchObject({ ok: false, error: { code: "BANK_NOT_FOUND" } });
        }

        const openDetail = await reg.handler({ action: "get_question", qid: "q-open" });
        expect(openDetail.ok).toBe(true);
        expect(openDetail.data.question.qid).toBe("q-open");
        for (const qid of ["q-enc", "q-closed", "q-other"]) {
            const blocked = await reg.handler({ action: "get_question", qid });
            expect(blocked).toMatchObject({ ok: false, error: { code: "QUESTION_NOT_FOUND" } });
            expect(JSON.stringify(blocked)).not.toContain("敏感");
        }

        const stats = await reg.handler({ action: "stats" });
        expect(stats.ok).toBe(true);
        expect(stats.data).toMatchObject({ banks: 1, questions: 1, wrongQuestions: 1 });
        expect(stats.data.attempts).toMatchObject({ total: 1, wrong: 1, correct: 0, uniqueQuestions: 1 });

        const wrong = await reg.handler({ action: "wrong_summary", limit: 50 });
        expect(wrong.ok).toBe(true);
        expect(wrong.data.attempts).toMatchObject({ total: 1, wrong: 1, uniqueQuestions: 1 });
        expect(wrong.data.topWrong.map((w: any) => w.qid)).toEqual(["q-open"]);
        expect(JSON.stringify(wrong)).not.toContain("q-enc");
        expect(JSON.stringify(wrong)).not.toContain("q-closed");

        expect(fetchCalls).toContain("/api/notebook/lsNotebooks");
        const sqlCalls = fetchCalls.filter((e) => e === "/api/query/sql").length;
        expect(sqlCalls).toBeGreaterThan(0);
    });

    it("内核无 LIMIT 默认 64 行截断下仍能分页取全量题目/属性（>64 题 + >64 属性行）", async () => {
        const { reg, fetchCalls } = await boot({ truncationFixture: true });

        const stats = await reg.handler({ action: "stats" });
        expect(stats.ok).toBe(true);
        expect(stats.data).toMatchObject({ banks: 1, questions: 70, wrongQuestions: 2 });
        expect(stats.data.attempts).toMatchObject({ total: 3, wrong: 2, correct: 1, uniqueQuestions: 2 });

        const wrong = await reg.handler({ action: "wrong_summary", limit: 5 });
        expect(wrong.ok).toBe(true);
        expect(wrong.data.topWrong.map((w: any) => w.qid).sort()).toEqual(["q1", "q70"]);

        const search = await reg.handler({ action: "search_questions", bankId: "b1", limit: 50, offset: 0 });
        expect(search.ok).toBe(true);
        expect(search.data.total).toBe(70);
        expect(search.data.items).toHaveLength(50);
        expect(search.data.items.map((item: any) => item.qid)).toContain("q50");
        expect(search.data.items.find((item: any) => item.qid === "q50")).toMatchObject({
            kp: "考点50",
            hasAnswer: true,
            hasAnalysis: true,
        });

        const detail = await reg.handler({ action: "get_question", qid: "q70" });
        expect(detail.ok).toBe(true);
        expect(detail.data.question).toMatchObject({ qid: "q70", stem: "题干70", answer: "A", kp: "考点70" });

        const sqlCalls = fetchCalls.filter((e) => e === "/api/query/sql").length;
        expect(sqlCalls).toBeGreaterThan(5);
    });

    it("内部错误不泄露凭据/Token，日志经共享运行时脱敏", async () => {
        const { reg, warnLogs } = await boot({ broken: true });
        const res = await reg.handler({ action: "stats" });
        expect(res).toEqual({
            ok: false,
            action: "stats",
            error: { code: "INTERNAL_ERROR", message: "工具执行失败，请查看思源内核日志" },
        });
        const joined = warnLogs.join("\n");
        expect(joined).toContain("[lv-kernel-mcp] lv_exam.stats read failed code=INTERNAL_ERROR");
        expect(joined).not.toContain("TOPSECRET123456");
        expect(joined).not.toContain("sk-abcdefghijklmnopqrstuvwxyz");
    });
});
