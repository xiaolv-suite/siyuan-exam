import { describe, it, expect, vi } from "vitest";
import {
  createEncryptedNotebookGate,
  encryptedNotebookBlockedMessage,
  isEncryptedNotebook,
  containsSiyuanTag,
  notebookIDOfAssetPath,
  createBlockNotebookLookup,
} from "../src/core/encrypted-notebook";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { makeQuestion } from "../src/core/blockTemplate";
import type { KernelApiClient } from "../src/kernel/client";

const ENCRYPTED_BOX = "20260101000000-encbox1";
const NORMAL_BOX = "20260101000000-normbox";

function notebooks(encrypted = true) {
  return [
    { id: NORMAL_BOX, name: "普通笔记本" },
    { id: ENCRYPTED_BOX, name: "私密笔记本", encrypted },
  ];
}

function stubClient(overrides: Partial<Record<string, unknown>> = {}) {
  const client = {
    createNotebook: async () => NORMAL_BOX,
    createDocWithMd: async () => "20260101000001-doc0001",
    appendQuestions: async () => [],
    sql: async () => [],
    listNotebookAccess: async () => notebooks(),
    getRiffDecks: async () => [],
    createRiffDeck: async () => "deck-1",
    addRiffCards: async () => undefined,
    setExamAttrs: async () => undefined,
    ...overrides,
  } as unknown as KernelApiClient;
  return client;
}

function newApp(client: KernelApiClient) {
  const app = new ExamApp({ client, storage: new MemoryStorage(), now: () => 1_800_000_000_000 });
  app.kernelOnline = true;
  return app;
}

describe("加密笔记本判定（3.9 encrypted/unlocked/state）", () => {
  it("识别 encrypted、unlocked 与 state，普通笔记本不误判", () => {
    expect(isEncryptedNotebook({ id: "a", name: "A", encrypted: true })).toBe(true);
    expect(isEncryptedNotebook({ id: "a", name: "A", unlocked: true })).toBe(true);
    expect(isEncryptedNotebook({ id: "a", name: "A", state: "Locked" })).toBe(true);
    expect(isEncryptedNotebook({ id: "a", name: "A", state: "Unlocked" })).toBe(true);
    expect(isEncryptedNotebook({ id: "a", name: "A", state: "Opening" })).toBe(false);
    expect(isEncryptedNotebook({ id: "a", name: "A" })).toBe(false);
    expect(isEncryptedNotebook(null)).toBe(false);
    expect(isEncryptedNotebook(undefined)).toBe(false);
  });

  it("gate 命中加密本并给出可读提示，普通本保持放行", async () => {
    const gate = createEncryptedNotebookGate({
      listNotebooks: async () => notebooks(),
      blockNotebooks: async () => new Map(),
    });
    const hit = await gate.checkNotebook(ENCRYPTED_BOX);
    expect(hit.ok).toBe(false);
    expect(hit.notebookIDs).toEqual([ENCRYPTED_BOX]);
    expect(hit.names).toEqual(["私密笔记本"]);
    const text = encryptedNotebookBlockedMessage(hit);
    expect(text).toContain("私密笔记本");
    expect(text).toContain("加密笔记本");

    const ok = await gate.checkNotebook(NORMAL_BOX);
    expect(ok.ok).toBe(true);
    expect(encryptedNotebookBlockedMessage(ok)).toBe("");
  });

  it("gate 按块归属拦截，只在命中加密本时返回 blockedBlockIDs", async () => {
    const gate = createEncryptedNotebookGate({
      listNotebooks: async () => notebooks(),
      blockNotebooks: async () => new Map([
        ["20260101000002-block001", ENCRYPTED_BOX],
        ["20260101000002-block002", NORMAL_BOX],
      ]),
    });
    const res = await gate.checkBlocks(["20260101000002-block001", "20260101000002-block002", "20260101000002-missing"]);
    expect(res.ok).toBe(false);
    expect(res.blockedBlockIDs).toEqual(["20260101000002-block001"]);
    expect(res.names).toEqual(["私密笔记本"]);
  });

  it("判断失败放行（不缓存坏结果），恢复后仍能拦截", async () => {
    let fail = true;
    const gate = createEncryptedNotebookGate({
      listNotebooks: async () => {
        if (fail) throw new Error("kernel offline");
        return notebooks();
      },
      blockNotebooks: async () => new Map(),
    });
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(true);
    fail = false;
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(false);
  });

  it("缓存按 TTL 过期，invalidate 立即失效", async () => {
    let version = 1;
    let now = 1_000;
    const gate = createEncryptedNotebookGate({
      listNotebooks: async () => notebooks(version === 1),
      blockNotebooks: async () => new Map(),
      ttlMs: 1_000,
      now: () => now,
    });
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(false);
    version = 2;
    now += 500;
    // TTL 内仍读缓存（旧判断），避免每次写入都拉一次清单
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(false);
    now += 600;
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(true);
    gate.invalidate();
    expect((await gate.checkNotebook(ENCRYPTED_BOX)).ok).toBe(true);
  });

  it("薄适配器透出共享源能力：标签判定 / 资源归属 / 块查询缓存", async () => {
    expect(containsSiyuanTag("正文 #高频错题# 结束")).toBe(true);
    expect(containsSiyuanTag("`#代码标签#`")).toBe(false);
    expect(notebookIDOfAssetPath("/20260101000000-encbox1/assets/a.png")).toBe(ENCRYPTED_BOX);
    expect(notebookIDOfAssetPath("/assets/a.png?box=20260101000000-normbox")).toBe(NORMAL_BOX);

    const querySql = vi.fn(async () => [{ id: "20260101000002-block001", box: ENCRYPTED_BOX }]);
    const lookup = createBlockNotebookLookup(querySql);
    const first = await lookup.lookup(["20260101000002-block001"]);
    expect(first.get("20260101000002-block001")).toBe(ENCRYPTED_BOX);
    await lookup.lookup(["20260101000002-block001"]);
    expect(querySql).toHaveBeenCalledTimes(1);
  });
});

describe("小驴考试加密本写入口拦截", () => {
  it("题库在加密本内：createBank 的落点被拒（统一同步问空间）", async () => {
    const client = stubClient({
      listNotebookAccess: async () => [
        { id: ENCRYPTED_BOX, name: "私密笔记本", encrypted: true },
        { id: NORMAL_BOX, name: "🐴 小驴生态", encrypted: false },
      ],
    });
    const app = newApp(client);
    // 模拟题库登记在加密本：bankId 直接就是笔记本 ID
    app.bankService.banks = [{ id: ENCRYPTED_BOX, name: "私密题库", createdAt: 1 }];
    await expect(app.assertBankWritable(ENCRYPTED_BOX)).rejects.toThrow("加密笔记本");
  });

  it("块查询按 ≤64 分片并带显式 LIMIT，覆盖大列表去重后不截断", async () => {
    const sqlStmts: string[] = [];
    const ids = Array.from({ length: 70 }, (_, i) => `20260101000002-blk${String(i).padStart(4, "0")}`);
    const sql = vi.fn(async (stmt: string) => {
      sqlStmts.push(stmt);
      const inMatch = stmt.match(/IN \(([^)]*)\)/);
      const chunk = inMatch ? [...inMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
      return chunk.map((id) => ({
        id,
        box: id === "20260101000002-blk0069" ? ENCRYPTED_BOX : NORMAL_BOX,
      }));
    });
    const client = stubClient({ sql });
    const app = newApp(client);

    const res = await app.checkEncryptedBlocks([...ids, ids[0]]);
    expect(res.ok).toBe(false);
    expect(sqlStmts).toHaveLength(2);
    for (const stmt of sqlStmts) {
      expect(stmt).toMatch(/LIMIT 64\b/);
      const inMatch = stmt.match(/IN \(([^)]*)\)/);
      const items = inMatch ? inMatch[1].split(",") : [];
      expect(items.length).toBeLessThanOrEqual(64);
    }
    expect(sqlStmts[0]).not.toContain("blk0064");
  });

  it("错题转卡：加密本题库直接拒绝，不调用闪卡网关与 Riff 写入", async () => {
    const addRiffCards = vi.fn(async () => undefined);
    const client = stubClient({ addRiffCards });
    const app = newApp(client);
    app.bankService.banks = [{ id: ENCRYPTED_BOX, name: "私密题库", createdAt: 1 }];

    const q = { ...makeQuestion({ type: "single", stem: "1+1=?", options: ["1", "2"], answer: "B" }), blockId: "20260101000002-block001" };
    await expect(app.convertToCards(ENCRYPTED_BOX, "私密题库", [q])).rejects.toThrow("加密笔记本");
    expect(addRiffCards).not.toHaveBeenCalled();
  });

  it("批量导入：加密本落点在写第一个文档前就被拒绝", async () => {
    const createDocWithMd = vi.fn(async () => "20260101000001-doc0001");
    const client = stubClient({ createDocWithMd });
    const app = newApp(client);
    app.bankService.banks = [{ id: ENCRYPTED_BOX, name: "私密题库", createdAt: 1 }];

    const report = {
      ok: [makeQuestion({ type: "judge", stem: "地球是圆的。", options: [], answer: "对" })],
      errors: [],
      duplicates: 0,
      batch: "测试批次",
    };
    await expect(app.commitImport(ENCRYPTED_BOX, report as never)).rejects.toThrow("加密笔记本");
    expect(createDocWithMd).not.toHaveBeenCalled();
  });

  it("学习记录写回：题目块在加密本内时静默跳过，不触发内核属性写入", async () => {
    const setExamAttrs = vi.fn(async () => undefined);
    const client = stubClient({
      setExamAttrs,
      sql: async (stmt: string) => (
        stmt.includes("FROM blocks") && stmt.includes("IN (")
          ? [{ id: "20260101000002-block001", box: ENCRYPTED_BOX }]
          : []
      ),
    });
    const app = newApp(client);
    app.questionBlockMap.set("q-1", "20260101000002-block001");
    await app.syncQuestionStudyStateToBlock("q-1");
    expect(setExamAttrs).not.toHaveBeenCalled();
  });

  it("普通笔记本不受影响：同样的写入口正常放行", async () => {
    const setExamAttrs = vi.fn(async () => undefined);
    const client = stubClient({
      setExamAttrs,
      sql: async (stmt: string) => (
        stmt.includes("FROM blocks") && stmt.includes("IN (")
          ? [{ id: "20260101000002-block002", box: NORMAL_BOX }]
          : []
      ),
    });
    const app = newApp(client);
    app.questionBlockMap.set("q-2", "20260101000002-block002");
    await app.syncQuestionStudyStateToBlock("q-2");
    expect(setExamAttrs).toHaveBeenCalledTimes(1);
    await expect(app.assertBankWritable(NORMAL_BOX)).resolves.toBeUndefined();
  });
});
