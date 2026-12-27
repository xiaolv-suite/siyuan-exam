// MCP POC 隔离 E2E：小驴考试 lv_exam 只读内核能力 → 官方 /mcp
// - 自起隔离空工作区（共享 hermetic-sandbox：--home-dir + 环境重定向 + --fixed-port=false）
// - 只安装本仓 dist（含 kernel.js）；不连接 D:\SIYUAN / 6806 主区
// - 验证：initialize / tools/list / tools/call 只读 actions、无 token 401、
//   只读模式拒绝 POST /mcp、exposurePolicy.default=deny 隐藏插件工具、
//   禁用插件（petals.json enabled=false）后工具消失、宿主配置不变、结束强杀并清理临时目录
// 用法：node scripts/mcp-poc-e2e.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { loadSharedSandbox, pickAvailableSandboxPort } from "./lib/hermetic-sandbox-runner.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const REPORT_DIR = path.join(ROOT, "output", "mcp-poc-exam");
const RUNS_ROOT = process.env.MCP_POC_RUNS_ROOT || path.resolve(ROOT, "..", "mcp-poc-e2e", "runs");
const PLUGIN_NAME = "siyuan-exam";
// 内核 pluginCapabilityModelName 用 SanitizeName 把插件名里的 - 转为 _（实测 v3.9.1: plugin__siyuan_exam__lv_exam__<hash>）
const CAPABILITY_PREFIX = "plugin__siyuan_exam__lv_exam__";
const isPluginToolName = (name) => String(name || "").startsWith(CAPABILITY_PREFIX);

if (!existsSync(path.join(DIST_DIR, "index.js")) || !existsSync(path.join(DIST_DIR, "kernel.js")) || !existsSync(path.join(DIST_DIR, "plugin.json"))) {
    throw new Error("dist/ 缺少 index.js / kernel.js / plugin.json，请先 pnpm build");
}

const checks = [];
const report = {
    startedAt: new Date().toISOString(),
    node: process.version,
    plugin: PLUGIN_NAME,
    runsRoot: RUNS_ROOT,
    checks,
    evidence: {},
};

function record(name, ok, detail = "") {
    checks.push({ name, ok: Boolean(ok), detail });
    console.log(`${ok ? "✓" : "✗ FAIL"} ${name}${detail ? " — " + detail : ""}`);
    return Boolean(ok);
}

function must(name, ok, detail = "") {
    if (!record(name, ok, detail)) throw new Error(`${name}${detail ? ": " + detail : ""}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function snippet(value, max = 160) {
    const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
    return s.length > max ? s.slice(0, max) + "…" : s;
}

const manifest = JSON.parse(readFileSync(path.join(ROOT, "plugin.json"), "utf8"));
const shared = await loadSharedSandbox();
const hostBefore = shared.captureHostConfigHashes();
const port = await pickAvailableSandboxPort(shared);
const runId = `mcp-poc-exam-${Date.now()}-${process.pid}`;
const run = shared.createSandboxRun({ runsRoot: RUNS_ROOT, runId, port });
const TOKEN = randomBytes(24).toString("hex");
const BASE = run.baseURL;

report.runId = runId;
report.port = port;
report.baseURL = BASE;

let kernel = null;
let fatalError = null;
let reportSaved = false;

function saveReport() {
    try {
        mkdirSync(REPORT_DIR, { recursive: true });
        report.finishedAt = new Date().toISOString();
        report.fatalError = fatalError ? String(fatalError.message || fatalError) : null;
        writeFileSync(path.join(REPORT_DIR, "e2e-report.json"), JSON.stringify(report, null, 2), "utf8");
        reportSaved = true;
    } catch (e) {
        console.error("saveReport failed:", snippet(e?.message || e));
    }
}

function prepareWorkspace() {
    mkdirSync(path.join(run.wsDir, "conf"), { recursive: true });
    mkdirSync(path.join(run.wsDir, "data", "plugins", PLUGIN_NAME), { recursive: true });
    mkdirSync(path.join(run.wsDir, "data", "storage", "petal"), { recursive: true });
    mkdirSync(path.join(run.wsDir, "data", "assets"), { recursive: true });

    writeFileSync(
        path.join(run.wsDir, "conf", "conf.json"),
        JSON.stringify(
            {
                confVersion: 8,
                appearance: { mode: 0, lang: "zh_CN", themeJS: false },
                lang: "zh_CN",
                bazaar: { trust: true, petalDisabled: false },
                onboarding: false,
                showChangelog: false,
                // 非空锁屏访问码使 CheckAuth 不再对本机匿名请求自动放行；API token 仍可访问 /mcp 与 /api/*
                accessAuthCode: "mcp-poc-lock-only",
                api: { token: TOKEN },
            },
            null,
            2,
        ),
        "utf8",
    );

    writeFileSync(
        path.join(run.wsDir, "data", "storage", "petal", "petals.json"),
        JSON.stringify(
            [
                {
                    name: PLUGIN_NAME,
                    displayName: manifest.displayName?.["zh-CN"] ?? "小驴考试",
                    version: manifest.version,
                    enabled: true,
                    incompatible: false,
                    disabledInPublish: true,
                    userDisabledInPublish: false,
                    disallowInstall: false,
                    js: "",
                    css: "",
                    i18n: null,
                    kernel: { js: "", existed: true, incompatible: false },
                },
            ],
            null,
            2,
        ),
        "utf8",
    );

    cpSync(DIST_DIR, path.join(run.wsDir, "data", "plugins", PLUGIN_NAME), { recursive: true });
}

async function startKernel(extraArgs = ["--mode", "prod"]) {
    kernel = await shared.startIsolatedKernel({
        run,
        extraArgs,
        timeoutMs: 60000,
    });
    report.evidence.kernelVersion = kernel.version;
    return kernel;
}

async function stopKernel() {
    if (!kernel) return;
    const current = kernel;
    kernel = null;
    await shared.stopIsolatedKernel({
        kernel: current,
        port: run.port,
        expectedMarker: current.expectedMarker || null,
    });
    const free = await shared.waitForPortFree(run.port, 10000);
    if (!free) throw new Error("port did not become free after kernel stop");
}

function confPath() {
    return path.join(run.wsDir, "conf", "conf.json");
}

function readConf() {
    return JSON.parse(readFileSync(confPath(), "utf8"));
}

function writeConf(conf) {
    writeFileSync(confPath(), JSON.stringify(conf, null, 2), "utf8");
}

async function api(apiPath, body = {}) {
    let attempts = 0;
    for (;;) {
        const res = await fetch(BASE + apiPath, {
            method: "POST",
            headers: { Authorization: `Token ${TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`kernel api ${apiPath} HTTP ${res.status}`);
        let json;
        try {
            json = JSON.parse(text);
        } catch {
            throw new Error(`kernel api ${apiPath} non-JSON response`);
        }
        if (json.code !== 0 && /metadata is not ready|indexUnavailable/i.test(String(json.msg ?? "")) && attempts++ < 8) {
            await sleep(400);
            continue;
        }
        if (json.code !== 0) throw new Error(`kernel api ${apiPath} code=${json.code} msg=${snippet(json.msg, 100)}`);
        return json.data;
    }
}

function parseMcpResponse(contentType, text) {
    const messages = [];
    if (String(contentType || "").includes("text/event-stream")) {
        let dataLines = [];
        const flush = () => {
            if (!dataLines.length) return;
            const raw = dataLines.join("\n").trim();
            dataLines = [];
            if (!raw) return;
            try {
                messages.push(JSON.parse(raw));
            } catch {
                /* ignore non-JSON event */
            }
        };
        for (const line of String(text || "").split(/\r?\n/)) {
            if (line === "") {
                flush();
                continue;
            }
            if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
        }
        flush();
    } else if (String(text || "").trim()) {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) messages.push(...parsed);
            else messages.push(parsed);
        } catch {
            /* non-JSON */
        }
    }
    return messages;
}

class McpClient {
    constructor() {
        this.sessionId = "";
        this.protocolVersion = "";
        this.nextId = 1;
    }

    headers(extra = {}) {
        const h = {
            Authorization: `Token ${TOKEN}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...extra,
        };
        if (this.sessionId) h["Mcp-Session-Id"] = this.sessionId;
        if (this.protocolVersion) h["MCP-Protocol-Version"] = this.protocolVersion;
        return h;
    }

    async rawPost(payload, extraHeaders = {}) {
        return fetch(BASE + "/mcp", {
            method: "POST",
            headers: this.headers(extraHeaders),
            body: JSON.stringify(payload),
        });
    }

    async post(payload, { allowEmpty = false } = {}) {
        const res = await this.rawPost(payload);
        const sid = res.headers.get("mcp-session-id");
        if (sid) this.sessionId = sid;
        const text = await res.text();
        if (!res.ok) {
            if (allowEmpty && (res.status === 202 || res.status === 204)) return { status: res.status, messages: [] };
            throw new Error(`/mcp HTTP ${res.status}: ${snippet(text, 160)}`);
        }
        const messages = parseMcpResponse(res.headers.get("content-type"), text);
        return { status: res.status, messages };
    }

    async request(method, params) {
        const id = this.nextId++;
        const { messages } = await this.post({ jsonrpc: "2.0", id, method, params });
        const response = messages.find((m) => m && m.id === id);
        if (!response) throw new Error(`no JSON-RPC response for ${method}`);
        if (response.error) {
            const err = new Error(`RPC ${method} error ${response.error.code}: ${snippet(response.error.message, 200)}`);
            err.rpcError = response.error;
            throw err;
        }
        return response.result;
    }

    async initialize(requestedVersion = "2026-07-28") {
        const result = await this.request("initialize", {
            protocolVersion: requestedVersion,
            capabilities: {},
            clientInfo: { name: "xiaolv-mcp-poc", version: "0.1.0" },
        });
        this.protocolVersion = result?.protocolVersion || requestedVersion;
        const note = await this.post({ jsonrpc: "2.0", method: "notifications/initialized" }, { allowEmpty: true });
        if (note.status !== 200 && note.status !== 202 && note.status !== 204) {
            throw new Error(`notifications/initialized HTTP ${note.status}`);
        }
        return result;
    }

    async listTools() {
        return await this.request("tools/list", {});
    }

    async callTool(name, args) {
        return await this.request("tools/call", { name, arguments: args });
    }
}

function toolText(result) {
    const content = Array.isArray(result?.content) ? result.content : [];
    const textItem = content.find((c) => c && c.type === "text");
    return String(textItem?.text ?? "");
}

function parseToolPayload(result) {
    const text = toolText(result);
    try {
        return { payload: JSON.parse(text), rawText: text };
    } catch {
        return { payload: null, rawText: text };
    }
}

function parseRpcTextFromInvalidRequest(result) {
    if (!result) return "";
    return snippet(JSON.stringify(result), 240);
}

async function seedTestData() {
    const pluginPetalDir = path.join(run.wsDir, "data", "storage", "petal", PLUGIN_NAME);
    mkdirSync(path.join(pluginPetalDir, "attempts", "shards"), { recursive: true });

    const nbData = await api("/api/notebook/createNotebook", { name: "lv-exam-mcp-poc" });
    const notebookId = nbData?.notebook?.id ?? nbData?.notebook ?? nbData?.id ?? "";
    if (!notebookId) throw new Error("createNotebook returned no notebook id");

    const rootHPath = "/06-小驴考试/题库中心/基础学习题库";
    const docData = await api("/api/filetree/createDocWithMd", {
        notebook: notebookId,
        path: `${rootHPath}/MCP-POC`,
        markdown: "# MCP POC 题库\n\n用于 MCP 只读冒烟。\n",
    });
    const docId = typeof docData === "string" ? docData : docData?.id || "";
    if (!docId) throw new Error("createDocWithMd returned no doc id");

    const questionMd = [
        "{{{row",
        "下列哪个数是质数？",
        "- A. 4",
        "- B. 7",
        "- C. 9",
        "- D. 10",
        "}}}",
        '{: custom-exam-id="q-poc-001" custom-exam-type="single" custom-exam-answer="B" custom-exam-origin="manual" custom-exam-score="2" custom-exam-difficulty="2" custom-exam-kp="数学/质数" custom-exam-tags="poc,素数" custom-exam-source="MCP POC"}',
    ].join("\n");
    const questionMd2 = [
        "{{{row",
        '判断：质数一定大于 1。',
        "- A. 正确",
        "- B. 错误",
        "}}}",
        '{: custom-exam-id="q-poc-002" custom-exam-type="judge" custom-exam-answer="A" custom-exam-origin="manual" custom-exam-score="1" custom-exam-difficulty="1" custom-exam-kp="数学/质数" custom-exam-analysis="1 既不是质数也不是合数。"}',
    ].join("\n");

    for (const md of [questionMd, questionMd2]) {
        await api("/api/block/insertBlock", { dataType: "markdown", data: md, parentID: docId });
    }

    // 等 SQL 索引看到 custom-exam-* 属性（最多 ~20 秒）
    let indexed = 0;
    for (let i = 0; i < 40; i++) {
        const rows = await api("/api/query/sql", {
            stmt: "SELECT COUNT(*) AS c FROM attributes WHERE name LIKE 'custom-exam-%' ESCAPE '\\'",
        });
        indexed = Number(rows?.[0]?.c ?? 0);
        if (indexed >= 2) break;
        await sleep(500);
    }
    if (indexed < 2) throw new Error(`custom-exam attributes not indexed, count=${indexed}`);

    const now = Date.now();
    writeFileSync(
        path.join(pluginPetalDir, "banks.json"),
        JSON.stringify(
            [
                {
                    id: notebookId,
                    name: "MCP-POC 题库",
                    createdAt: now - 60000,
                    notebookId,
                    rootHPath,
                    category: "general",
                    sampleState: "ready",
                },
            ],
            null,
            2,
        ),
        "utf8",
    );
    const ensureEid = (index, qid, verdict, offsetMs) => ({
        v: 1,
        eventId: `poc-e${index}`,
        deviceId: "dev-poc",
        seq: index,
        op: "append",
        recordedAt: new Date(now + offsetMs).toISOString(),
        event: {
            v: 2,
            eid: `poc-e${index}`,
            ts: now + offsetMs,
            qid,
            kind: "practice",
            mode: "single",
            verdict,
            myAnswer: verdict === "correct" ? "B" : "A",
            sessionId: "poc-session",
            queue: "normal",
            device: "dev-poc",
            seq: index,
        },
    });
    writeFileSync(
        path.join(pluginPetalDir, "attempts", "log.json"),
        JSON.stringify({ v: 2, sharded: true, shardKeys: ["attempts/shards/dev-poc-2026-12"] }, null, 2),
        "utf8",
    );
    writeFileSync(
        path.join(pluginPetalDir, "attempts", "shards", "dev-poc-2026-12.json"),
        JSON.stringify(
            {
                v: 1,
                deviceId: "dev-poc",
                month: "2026-12",
                records: [
                    ensureEid(1, "q-poc-001", "wrong", -3000),
                    ensureEid(2, "q-poc-002", "correct", -2000),
                    ensureEid(3, "q-poc-001", "wrong", -1000),
                ],
            },
            null,
            2,
        ),
        "utf8",
    );
    return { notebookId, docId, rootHPath, indexed };
}

async function waitForPluginTool(client) {
    let lastNames = [];
    for (let i = 0; i < 30; i++) {
        const tools = await client.listTools();
        lastNames = (tools?.tools || []).map((t) => t?.name).filter(Boolean);
        if (lastNames.some(isPluginToolName)) {
            return tools;
        }
        await sleep(500);
    }
    const logs = (kernel?.getLogs?.() || []).filter((l) => /plugin|petal|kernel\.js/i.test(l));
    throw new Error(`plugin tool not found in tools/list; names=${JSON.stringify(lastNames.slice(0, 20))}; logs=${JSON.stringify(logs.slice(-25))}`);
}

async function runNormalScenario() {
    await startKernel(["--mode", "prod"]);
    try {
        // 无 token / 错 token 必须 401，不触发 initialize
        const initPayload = JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2026-07-28", capabilities: {}, clientInfo: { name: "anon", version: "0" } },
        });
        for (const [label, headers] of [
            ["无 token", { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }],
            ["错误 token", { Authorization: "Token not-a-valid-token", "Content-Type": "application/json", Accept: "application/json, text/event-stream" }],
        ]) {
            const res = await fetch(BASE + "/mcp", { method: "POST", headers, body: initPayload });
            const text = await res.text();
            report.evidence[`auth_${label === "无 token" ? "missing" : "wrong"}`] = {
                status: res.status,
                body: snippet(text, 120),
            };
            const rejected =
                res.status === 401 ||
                res.status === 403 ||
                (String(text || "").includes('"code":-1') && !String(text || "").includes("serverInfo"));
            must(`/mcp ${label} 被拒绝（401/403 或业务拒绝码）`, rejected, `HTTP ${res.status}`);
        }

        const client = new McpClient();
        const init = await client.initialize();
        report.evidence.initialize = {
            protocolVersion: init?.protocolVersion,
            serverInfo: init?.serverInfo,
            sessionCreated: Boolean(client.sessionId),
        };
        must("initialize 成功并建立会话", Boolean(init?.serverInfo) && Boolean(client.sessionId), `protocol=${init?.protocolVersion}`);

        const tools = await waitForPluginTool(client);
        const allTools = tools?.tools || [];
        const pluginTools = allTools.filter((t) => isPluginToolName(t?.name));
        const pluginTool = pluginTools[0];
        must("tools/list 出现 plugin__siyuan_exam__lv_exam__* 工具", Boolean(pluginTool), pluginTool?.name || "");
        report.evidence.tool = {
            name: pluginTool.name,
            title: pluginTool.title,
            description: snippet(pluginTool.description, 280),
            inputSchema: pluginTool.inputSchema,
            annotations: pluginTool.annotations ?? null,
            nativeToolCount: allTools.length - pluginTools.length,
        };
        must(
            "工具 inputSchema 为 additionalProperties:false 且 required=[action]",
            pluginTool.inputSchema?.additionalProperties === false &&
                Array.isArray(pluginTool.inputSchema?.required) &&
                pluginTool.inputSchema.required.includes("action"),
            `additionalProperties=${pluginTool.inputSchema?.additionalProperties}, required=${JSON.stringify(pluginTool.inputSchema?.required)}`,
        );
        must(
            "工具 schema 暴露 5 个只读 action 枚举",
            Array.isArray(pluginTool.inputSchema?.properties?.action?.enum) &&
                pluginTool.inputSchema.properties.action.enum.length === 5,
            JSON.stringify(pluginTool.inputSchema?.properties?.action?.enum),
        );

        const seed = await seedTestData();
        report.evidence.seed = { notebookId: seed.notebookId, docId: seed.docId, indexedAttributes: seed.indexed };

        const call = async (action, extra = {}) => {
            const result = await client.callTool(pluginTool.name, { action, ...extra });
            return { result, parsed: parseToolPayload(result) };
        };

        const listBanks = await call("list_banks");
        const lb = listBanks.parsed.payload;
        must("list_banks ok", lb?.ok === true && lb?.data?.total === 1, snippet(listBanks.parsed.rawText, 180));
        must(
            "list_banks 返回测试题库",
            lb?.data?.banks?.[0]?.id === seed.notebookId && lb?.data?.banks?.[0]?.name === "MCP-POC 题库",
            snippet(lb?.data?.banks?.[0] ?? null, 160),
        );

        const stats = await call("stats");
        const st = stats.parsed.payload;
        must(
            "stats 返回题库 1 / 题目 2 / 作答 3（correct=1 wrong=2）",
            st?.ok === true &&
                st?.data?.banks === 1 &&
                st?.data?.questions === 2 &&
                st?.data?.attempts?.total === 3 &&
                st?.data?.attempts?.correct === 1 &&
                st?.data?.attempts?.wrong === 2,
            snippet(st?.data ?? st, 220),
        );

        const search = await call("search_questions", { bankId: seed.notebookId, query: "质数" });
        const sr = search.parsed.payload;
        must(
            "search_questions(query=质数) 命中题目块",
            sr?.ok === true && sr?.data?.total >= 1 && sr?.data?.items?.some((it) => it.qid === "q-poc-001"),
            snippet(sr?.data ?? sr, 240),
        );
        const sItem = sr?.data?.items?.find((it) => it.qid === "q-poc-001");
        must(
            "search_questions 解析题型/考点/标签/块 ID",
            sItem?.type === "single" && sItem?.kp === "数学/质数" && sItem?.blockId && Array.isArray(sItem?.tags) && sItem.tags.includes("poc"),
            snippet(sItem ?? null, 220),
        );

        const searchByType = await call("search_questions", { bankId: seed.notebookId, type: "single", kp: "数学" });
        const st2 = searchByType.parsed.payload;
        must(
            "search_questions(type=single,kp=数学) 仅命中 1 题",
            st2?.ok === true && st2?.data?.total === 1 && st2?.data?.items?.[0]?.qid === "q-poc-001",
            snippet(st2?.data ?? st2, 180),
        );

        const getQ = await call("get_question", { qid: "q-poc-001" });
        const gq = getQ.parsed.payload;
        must(
            "get_question(q-poc-001) 返回完整题面/选项/答案",
            gq?.ok === true &&
                gq?.data?.question?.qid === "q-poc-001" &&
                gq?.data?.question?.answer === "B" &&
                Array.isArray(gq?.data?.question?.options) &&
                gq.data.question.options.length === 4 &&
                String(gq?.data?.question?.stem || "").includes("质数"),
            snippet(gq?.data?.question ?? gq, 240),
        );

        const wrong = await call("wrong_summary", { limit: 5 });
        const wr = wrong.parsed.payload;
        must(
            "wrong_summary 聚合到 q-poc-001 wrongCount=2",
            wr?.ok === true &&
                wr?.data?.attempts?.total === 3 &&
                wr?.data?.wrongQuestions === 1 &&
                wr?.data?.topWrong?.[0]?.qid === "q-poc-001" &&
                wr?.data?.topWrong?.[0]?.wrongCount === 2,
            snippet(wr?.data ?? wr, 220),
        );

        // 统一 {ok,data,error} 与错误分支
        const badBank = await call("search_questions", { bankId: "not-exist-bank" });
        must(
            "未知 bankId 返回 ok:false BANK_NOT_FOUND（统一信封）",
            badBank.parsed.payload?.ok === false && badBank.parsed.payload?.error?.code === "BANK_NOT_FOUND",
            snippet(badBank.parsed.rawText, 160),
        );
        const missingQid = await call("get_question");
        must(
            "get_question 缺 qid 返回 MISSING_ARGUMENT",
            missingQid.parsed.payload?.ok === false && missingQid.parsed.payload?.error?.code === "MISSING_ARGUMENT",
            snippet(missingQid.parsed.rawText, 160),
        );

        // additionalProperties:false 校验：服务端应拒绝未声明字段
        let extraRejected = false;
        let extraDetail = "";
        try {
            const extraRes = await client.callTool(pluginTool.name, { action: "list_banks", bogus: 1 });
            extraRejected = Boolean(extraRes?.isError) || String(extraRes?.content?.[0]?.text || "").includes("bogus");
            extraDetail = parseRpcTextFromInvalidRequest(extraRes);
        } catch (e) {
            extraRejected = true;
            extraDetail = snippet(e?.rpcError?.message || e?.message || e, 200);
        }
        must("additionalProperties:false 拒绝未知参数 bogus", extraRejected, extraDetail);

        // 2026-07-28 现代协议（3.9.1 支持：MCP-Protocol-Version + Mcp-Method + params._meta；无状态、无会话）
        const modernMeta = {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
        };
        let modernReqId = 1;
        const modernPost = async (method, params, extraHeaders = {}) => {
            const body = { jsonrpc: "2.0", id: modernReqId++, method, params: { ...params, _meta: modernMeta } };
            const res = await fetch(BASE + "/mcp", {
                method: "POST",
                headers: {
                    Authorization: `Token ${TOKEN}`,
                    "Content-Type": "application/json",
                    Accept: "application/json, text/event-stream",
                    "MCP-Protocol-Version": "2026-07-28",
                    "Mcp-Method": method,
                    ...extraHeaders,
                },
                body: JSON.stringify(body),
            });
            const text = await res.text();
            let json = null;
            try {
                json = JSON.parse(text);
            } catch {
                /* keep text */
            }
            return { status: res.status, json, text, sessionId: res.headers.get("mcp-session-id") };
        };

        const modernInit = await modernPost("initialize", {
            protocolVersion: "2026-07-28",
            capabilities: {},
            clientInfo: { name: "xiaolv-mcp-poc-modern", version: "0.1.0" },
        });
        report.evidence.modernInitialize = {
            status: modernInit.status,
            protocolVersion: modernInit.json?.result?.protocolVersion ?? null,
            sessionId: modernInit.sessionId,
            error: modernInit.json?.error ?? null,
        };
        must(
            "2026-07-28 现代协议为无状态协议：initialize 返回 JSON-RPC -32601（无会话）",
            modernInit.json?.error?.code === -32601 && !modernInit.sessionId,
            `HTTP ${modernInit.status}, error=${snippet(modernInit.json?.error ?? modernInit.text, 120)}, sid=${modernInit.sessionId || "none"}`,
        );

        const modernList = await modernPost("tools/list", {});
        const modernTools = modernList.json?.result?.tools || [];
        must(
            "现代协议 tools/list（Mcp-Method + _meta）返回插件工具",
            modernList.status === 200 &&
                Array.isArray(modernTools) &&
                modernTools.some((t) => isPluginToolName(t?.name)),
            `HTTP ${modernList.status}, tools=${modernTools.length}, resultType=${modernList.json?.result?.resultType ?? "?"}`,
        );
        report.evidence.modernList = {
            status: modernList.status,
            toolsCount: modernTools.length,
            resultType: modernList.json?.result?.resultType ?? null,
            cacheScope: modernList.json?.result?.cacheScope ?? null,
        };

        const modernCall = await modernPost(
            "tools/call",
            { name: pluginTool.name, arguments: { action: "list_banks" } },
            { "Mcp-Name": pluginTool.name },
        );
        const modernCallText = toolText(modernCall.json?.result);
        let modernCallParsed = null;
        try {
            modernCallParsed = JSON.parse(modernCallText);
        } catch {
            /* keep null */
        }
        must(
            "现代协议 tools/call（Mcp-Method + Mcp-Name + _meta）返回 list_banks 成功信封",
            modernCall.status === 200 && modernCallParsed?.ok === true && modernCallParsed?.data?.total === 1,
            `HTTP ${modernCall.status}, text=${snippet(modernCallText, 140)}`,
        );
        report.evidence.modernCall = {
            status: modernCall.status,
            parsed: modernCallParsed,
            resultType: modernCall.json?.result?.resultType ?? null,
        };

        const modernNoMethod = await (async () => {
            const body = { jsonrpc: "2.0", id: 99, method: "tools/list", params: { _meta: modernMeta } };
            const res = await fetch(BASE + "/mcp", {
                method: "POST",
                headers: {
                    Authorization: `Token ${TOKEN}`,
                    "Content-Type": "application/json",
                    Accept: "application/json, text/event-stream",
                    "MCP-Protocol-Version": "2026-07-28",
                },
                body: JSON.stringify(body),
            });
            const text = await res.text();
            let json = null;
            try {
                json = JSON.parse(text);
            } catch {
                /* keep text */
            }
            return { status: res.status, json, text };
        })();
        must(
            "现代协议缺少 Mcp-Method 被 400 header mismatch 拒绝",
            modernNoMethod.status === 400 && Boolean(modernNoMethod.json?.error),
            `HTTP ${modernNoMethod.status}, error=${snippet(modernNoMethod.json?.error ?? modernNoMethod.text, 120)}`,
        );
        report.evidence.modernMissingMethod = {
            status: modernNoMethod.status,
            error: modernNoMethod.json?.error ?? null,
        };

        // legacy 2025-03-26 回退：客户端显式请求旧协议版本，服务端协商回退且 tools/list 仍可用
        const legacyClient = new McpClient();
        const legacyInit = await legacyClient.initialize("2025-03-26");
        const legacyList = await legacyClient.listTools();
        const legacyPluginTools = (legacyList?.tools || []).filter((t) => isPluginToolName(t?.name));
        report.evidence.legacy0326 = {
            requested: "2025-03-26",
            negotiated: legacyInit?.protocolVersion ?? null,
            serverInfo: legacyInit?.serverInfo ?? null,
            sessionCreated: Boolean(legacyClient.sessionId),
            toolsCount: (legacyList?.tools || []).length,
            pluginTools: legacyPluginTools.map((t) => t?.name),
        };
        must(
            "legacy 2025-03-26 回退协商成功且 tools/list 可见插件工具",
            Boolean(legacyInit?.serverInfo) &&
                ["2025-03-26", "2025-11-25"].includes(String(legacyInit?.protocolVersion || "")) &&
                legacyPluginTools.some((t) => t?.name === pluginTool.name),
            `requested=2025-03-26, negotiated=${legacyInit?.protocolVersion ?? "?"}, tools=${(legacyList?.tools || []).length}`,
        );

        // 返回中不得出现 token
        const allRaw = JSON.stringify([listBanks.result, stats.result, search.result, getQ.result, wrong.result]);
        must("tool 响应不泄露测试 API token", !allRaw.includes(TOKEN), "token absent from outputs");

        const kernelLogs = streakFilterLogs(kernel?.getLogs?.() || []);
        report.evidence.kernelLogs = kernelLogs.slice(-40);
        must(
            "内核日志记录能力注册名且不含 token",
            kernelLogs.some((l) => l.includes(CAPABILITY_PREFIX)) && !kernelLogs.join("\n").includes(TOKEN),
            `logLines=${kernelLogs.length}`,
        );
    } finally {
        await stopKernel();
    }
}

function streakFilterLogs(lines) {
    return lines.filter((l) => /plugin:siyuan-exam|lv_exam|kernel plugin manager/i.test(l));
}

async function runReadonlyScenario() {
    await startKernel(["--mode", "prod", "--readonly", "true"]);
    try {
        const res = await fetch(BASE + "/mcp", {
            method: "POST",
            headers: {
                Authorization: `Token ${TOKEN}`,
                "Content-Type": "application/json",
                Accept: "application/json, text/event-stream",
            },
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "initialize",
                params: { protocolVersion: "2026-07-28", capabilities: {}, clientInfo: { name: "readonly-check", version: "0" } },
            }),
        });
        const text = await res.text();
        let parsed = null;
        try {
            parsed = JSON.parse(text);
        } catch {
            /* keep text */
        }
        const businessReject = parsed && typeof parsed === "object" && parsed.code !== undefined && parsed.code !== 0 && !parsed.result;
        const httpReject = res.status === 401 || res.status === 403;
        const gotServerInfo = Boolean(parsed && parsed.result && parsed.result.serverInfo);
        report.evidence.readonly = {
            status: res.status,
            body: snippet(text, 180),
            businessReject,
            gotServerInfo,
        };
        must("只读模式下 POST /mcp 被拒（非成功 initialize）", !gotServerInfo && (businessReject || httpReject), `HTTP ${res.status} ${snippet(text, 140)}`);
    } finally {
        await stopKernel();
    }
}

async function runExposureDenyScenario() {
    const conf = readConf();
    const ai = conf.ai && typeof conf.ai === "object" ? conf.ai : {};
    ai.mcp = { ...(ai.mcp && typeof ai.mcp === "object" ? ai.mcp : {}), exposurePolicy: { default: "deny", overrides: {} } };
    conf.ai = ai;
    writeConf(conf);

    await startKernel(["--mode", "prod"]);
    try {
        const client = new McpClient();
        await client.initialize();
        const tools = await client.listTools();
        const names = (tools?.tools || []).map((t) => t?.name).filter(Boolean);
        const hasPlugin = names.some(isPluginToolName);
        report.evidence.exposureDeny = {
            toolsCount: names.length,
            hasPluginTool: hasPlugin,
            sampleNames: names.slice(0, 8),
        };
        must("exposurePolicy.default=deny 时 tools/list 隐藏插件工具", !hasPlugin, `tools=${names.length}`);
    } finally {
        await stopKernel();
    }
}

async function runDisabledPluginScenario() {
    const conf = readConf();
    if (conf.ai && typeof conf.ai === "object") {
        delete conf.ai.mcp;
    }
    writeConf(conf);

    const petalsPath = path.join(run.wsDir, "data", "storage", "petal", "petals.json");
    const petals = JSON.parse(readFileSync(petalsPath, "utf8"));
    for (const p of petals) {
        if (p && p.name === PLUGIN_NAME) p.enabled = false;
    }
    writeFileSync(petalsPath, JSON.stringify(petals, null, 2), "utf8");

    await startKernel(["--mode", "prod"]);
    try {
        const client = new McpClient();
        await client.initialize();
        const tools = await client.listTools();
        const names = (tools?.tools || []).map((t) => t?.name).filter(Boolean);
        const hasPlugin = names.some(isPluginToolName);
        report.evidence.disabledPlugin = { toolsCount: names.length, hasPluginTool: hasPlugin };
        must("禁用插件后 tools/list 不再出现插件工具", !hasPlugin, `tools=${names.length}`);
    } finally {
        await stopKernel();
    }
}

let dirDeleted;
let hostUnchanged;
try {
    prepareWorkspace();
    report.evidence.initialConfKeys = Object.keys(readConf());
    await runNormalScenario();
    await runReadonlyScenario();
    await runExposureDenyScenario();
    await runDisabledPluginScenario();
} catch (e) {
    fatalError = e;
    console.error("FATAL:", snippet(e?.stack || e?.message || e, 800));
} finally {
    try {
        await stopKernel();
    } catch (e) {
        console.error("stopKernel cleanup error:", snippet(e?.message || e, 300));
    }
    try {
        dirDeleted = shared.safeDeleteSandboxRun(run);
    } catch (e) {
        dirDeleted = false;
        console.error("safeDeleteSandboxRun error:", snippet(e?.message || e, 300));
    }
    try {
        const hostCheck = shared.assertHostUnchanged(hostBefore);
        hostUnchanged = Boolean(hostCheck?.ok);
        report.evidence.hostConfigUnchanged = hostUnchanged;
    } catch (e) {
        hostUnchanged = false;
        report.evidence.hostConfigError = snippet(e?.message || e, 200);
    }
    report.evidence.sandboxDirDeleted = dirDeleted;
    record("宿主 .config/siyuan 配置未被修改", hostUnchanged === true, `unchanged=${hostUnchanged}`);
    record("临时沙箱目录已删除", dirDeleted === true, `dir=${run.runDir}`);
    saveReport();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${!fatalError && failed.length === 0 ? "ALL MCP POC CHECKS PASSED" : `FAILED ${failed.length} CHECK(S)${fatalError ? " + FATAL" : ""}`} · report=${path.join(REPORT_DIR, "e2e-report.json")}${reportSaved ? "" : " (save failed)"}`);
if (fatalError || failed.length > 0) process.exit(1);
