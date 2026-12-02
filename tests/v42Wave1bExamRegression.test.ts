import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { AttemptLog, type StorageAdapter } from "../src/core/attemptLog";
import {
  getAttemptWriteShardMonth,
  loadAndMergeAttemptShards,
  restoreAttemptBackupSnapshot,
  sanitizeAttemptDeviceId,
} from "../src/core/attempt-shards";
import {
  buildSiyuanExamDocMarkdown,
  computeQuestionDriftFingerprint,
  detectQuestionRevisionDrift,
} from "../src/core/siyuanSyncDoc";
import { wrongbookToMarkdown } from "../src/core/exportMd";
import { makeQuestion } from "../src/core/blockTemplate";
import { WrongbookService } from "../src/domain/wrongbookService";
import { StorageGateway } from "../src/storage/storageGateway";
import { detectTextParserKindSync, parseText } from "../src/importer/pipeline";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import { clearExamBridgeCallerProof, getExamBridgeCallerProof, initExamBridgeCallerProof } from "../src/core/bridge-caller-proof";

const ROOT = path.resolve(import.meta.dirname, "..");

class ShardCapableMemoryStorage implements StorageAdapter {
  readonly map = new Map<string, unknown>();

  async load(key: string): Promise<unknown> {
    if (!this.map.has(key)) return undefined;
    return JSON.parse(JSON.stringify(this.map.get(key)));
  }

  async save(key: string, value: unknown): Promise<void> {
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }

  async listKeys(prefix = ""): Promise<string[]> {
    const clean = prefix.replace(/^\/+/, "");
    return [...this.map.keys()].filter((k) => (!clean ? true : k.startsWith(clean))).sort();
  }

  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}

describe("v4.2 Wave 1B · 小驴考试分片、SSOT 零双写与体验回归", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("1. attempts/log (deviceId, YYYY-MM) 写月分片：2s/10条合并 flush + 关键操作即时 flush", async () => {
    vi.useFakeTimers();
    const storage = new ShardCapableMemoryStorage();
    let clock = Date.UTC(2026, 11, 2, 9, 0, 0);
    const log = new AttemptLog(storage, "attempts/log", () => clock, 10, 2000, undefined, undefined, { enableSharding: true });
    await log.load("dev-alpha");

    for (let i = 1; i <= 9; i++) {
      log.append({
        qid: `q-${i}`,
        kind: "practice",
        mode: "drill",
        verdict: "correct",
        myAnswer: "A",
        sessionId: "sess-1",
      });
    }
    expect((await storage.listKeys("attempts/shards/")).length).toBe(0);

    log.append({
      qid: "q-10",
      kind: "practice",
      mode: "drill",
      verdict: "wrong",
      myAnswer: "B",
      sessionId: "sess-1",
    });
    await vi.advanceTimersByTimeAsync(10);

    const shardKey = `attempts/shards/dev-alpha-${getAttemptWriteShardMonth(clock)}`;
    expect(shardKey).toBe("attempts/shards/dev-alpha-2026-12");
    const shard = (await storage.load(shardKey)) as { records: unknown[] };
    expect(shard.records).toHaveLength(10);

    clock += 1000;
    log.append({
      qid: "q-11",
      kind: "practice",
      mode: "drill",
      verdict: "correct",
      myAnswer: "A",
      sessionId: "sess-1",
    });
    await vi.advanceTimersByTimeAsync(2050);
    const shardAfter2s = (await storage.load(shardKey)) as { records: unknown[] };
    expect(shardAfter2s.records).toHaveLength(11);

    log.append({
      qid: "q-12",
      kind: "mock",
      mode: "mock",
      verdict: "correct",
      myAnswer: "C",
      sessionId: "sess-mock",
    });
    await log.flush();
    const shardAfterFlush = (await storage.load(shardKey)) as { records: unknown[] };
    expect(shardAfterFlush.records).toHaveLength(12);
  });

  it("2. attempts 存量迁移 + 30天.bak(SHA-256) + 双读去重 + 冲突副本自愈 + 只压缩自身分片 + 对账单", async () => {
    const storage = new ShardCapableMemoryStorage();
    const now = Date.UTC(2026, 11, 2, 10, 0, 0);

    await storage.save("attempts/bak-20261001-000000", {
      schema: "attempts-bak-v1",
      createdAt: now - 35 * 86_400_000,
      expiresAt: now - 5 * 86_400_000,
      sha256: "stale",
      events: [],
    });

    await storage.save("attempts/log", {
      v: 2,
      events: [
        { v: 2, eid: "ev-leg-1", ts: Date.UTC(2026, 10, 1, 8, 0, 0), qid: "q1", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "s1", examId: null, queue: "normal", device: "old", seq: 1 },
        { v: 2, eid: "ev-leg-2", ts: Date.UTC(2026, 10, 2, 8, 0, 0), qid: "q2", kind: "practice", mode: "drill", verdict: "wrong", myAnswer: "B", sessionId: "s1", examId: null, queue: "normal", device: "old", seq: 2 },
      ],
    });

    await storage.save("attempts/shards/dev-win-2026-12", {
      v: 1,
      deviceId: "dev-win",
      month: "2026-12",
      records: [
        {
          v: 1,
          eventId: "ev-win-1",
          deviceId: "dev-win",
          seq: 1,
          op: "append",
          recordedAt: "2026-12-01T09:00:00.000Z",
          event: { v: 2, eid: "ev-win-1", ts: Date.UTC(2026, 11, 1, 9, 0, 0), qid: "q3", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "C", sessionId: "s2", examId: null, queue: "normal", device: "dev-win", seq: 1 },
        },
      ],
    });
    await storage.save("attempts/shards/dev-win-2026-12 (sync-conflict)", {
      v: 1,
      deviceId: "dev-win",
      month: "2026-12",
      records: [
        {
          v: 1,
          eventId: "ev-conflict-1",
          deviceId: "dev-win",
          seq: 2,
          op: "append",
          recordedAt: "2026-12-02T09:00:00.000Z",
          event: { v: 2, eid: "ev-conflict-1", ts: Date.UTC(2026, 11, 2, 9, 0, 0), qid: "q4", kind: "practice", mode: "drill", verdict: "wrong", myAnswer: "D", sessionId: "s2", examId: null, queue: "normal", device: "dev-win", seq: 2 },
        },
      ],
    });

    const log = new AttemptLog(storage, "attempts/log", () => now, 10, 2000, undefined, undefined, { enableSharding: true });
    const loaded = await log.load("dev-mac");
    expect(loaded.loaded).toBe(4);
    expect(log.lastMigrationReport).not.toBeNull();
    expect(log.lastMigrationReport!.originalCount).toBe(2);
    expect(log.lastMigrationReport!.migratedCount).toBe(2);
    expect(log.lastMigrationReport!.conflictCount).toBe(1);
    expect(log.lastMigrationReport!.shardTotalCount).toBe(4);
    expect(log.lastMigrationReport!.reconciled).toBe(true);
    expect(log.lastMigrationReport!.rollbackAnchor?.sha256).toHaveLength(64);

    expect(await storage.load("attempts/bak-20261001-000000")).toBeUndefined();
    const restored = await restoreAttemptBackupSnapshot(storage, log.lastMigrationReport!.rollbackAnchor!.bakKey);
    expect(restored).toHaveLength(2);
    expect(await storage.load("attempts/shards/dev-win-2026-12 (sync-conflict)")).toBeUndefined();

    log.append({ qid: "q-temp", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "s-tmp" });
    log.popLatest("s-tmp", "q-temp");
    await log.flush();

    const winBefore = await storage.load("attempts/shards/dev-win-2026-12");
    const compactRes = await log.compactOwnShards();
    expect(compactRes.removedRecords).toBe(2);
    expect(compactRes.compactedKeys.every((k) => k.startsWith("attempts/shards/dev-mac-"))).toBe(true);
    expect(await storage.load("attempts/shards/dev-win-2026-12")).toEqual(winBefore);
  });

  it("2b. [负向回归] 冲突副本写盘失败/损坏保留 + deviceId 无碰撞编码 + flush 重试与卸载保 dirty", async () => {
    // 1. 严格不前置 trim 的单射 enc__h__ / enc__s__ deviceId 编码与防路径遍历
    const enc = sanitizeAttemptDeviceId("a/b");
    expect(enc).toBe("enc__h__612f62");
    expect(sanitizeAttemptDeviceId(enc)).not.toBe(enc);
    expect(sanitizeAttemptDeviceId("a")).not.toBe(sanitizeAttemptDeviceId(" a "));
    expect(sanitizeAttemptDeviceId("")).toBe("enc__empty");
    expect(sanitizeAttemptDeviceId("")).not.toBe(sanitizeAttemptDeviceId("unknown"));
    expect(sanitizeAttemptDeviceId(" ")).not.toBe(sanitizeAttemptDeviceId(""));
    expect(new Set([
      enc,
      sanitizeAttemptDeviceId("a:b"),
      sanitizeAttemptDeviceId("a_b"),
      sanitizeAttemptDeviceId(enc),
    ]).size).toBe(4);
    expect(sanitizeAttemptDeviceId("enc__forged")).not.toBe("enc__forged");
    expect(sanitizeAttemptDeviceId("enc__empty")).not.toBe("enc__empty");
    expect(sanitizeAttemptDeviceId("x".repeat(65))).toMatch(/^enc__s__[0-9a-f]{64}$/);
    expect(sanitizeAttemptDeviceId("../bad/path")).not.toContain("..");

    // 2. 冲突副本写失败不删除，损坏/空副本 Fail-Closed 保留
    const base = new ShardCapableMemoryStorage();
    const now = Date.UTC(2026, 11, 2, 10, 0, 0);
    const validConflictKey = "attempts/shards/dev-win-2026-12 (sync-conflict-ok)";
    const emptyConflictKey = "attempts/shards/dev-win-2026-12 (sync-conflict-empty)";
    const corruptConflictKey = "attempts/shards/dev-win-2026-12 (sync-conflict-bad)";
    await base.save(validConflictKey, {
      v: 1,
      records: [
        {
          v: 1,
          eventId: "cf-ev-1",
          deviceId: "dev-win",
          seq: 1,
          op: "append",
          recordedAt: "2026-12-02T09:00:00.000Z",
          event: { v: 2, eid: "cf-ev-1", ts: now, qid: "q1", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "s", examId: null, queue: "normal", device: "dev-win", seq: 1 },
        },
      ],
    });
    await base.save(emptyConflictKey, { v: 1, records: [] });
    await base.save(corruptConflictKey, "corrupt");

    let failShardWrite = true;
    const guardedStorage: StorageAdapter = {
      load: async (k) => {
        if (k === corruptConflictKey) throw new SyntaxError("Bad JSON");
        return base.load(k);
      },
      save: async (k, v) => {
        if (failShardWrite && k.startsWith("attempts/shards/dev-mac-")) {
          throw new Error("shard write error");
        }
        return base.save(k, v);
      },
      listKeys: (p) => base.listKeys(p),
      remove: (k) => base.remove(k),
    };

    await expect(loadAndMergeAttemptShards({ storage: guardedStorage, deviceId: "dev-mac", now })).rejects.toThrow("shard write error");
    expect(await base.load(validConflictKey)).not.toBeUndefined();
    expect(await base.load(emptyConflictKey)).not.toBeUndefined();
    expect(await base.load(corruptConflictKey)).not.toBeUndefined();

    failShardWrite = false;
    const healed = await loadAndMergeAttemptShards({ storage: guardedStorage, deviceId: "dev-mac", now });
    expect(healed.report.conflictCount).toBe(1);
    expect(await base.load(validConflictKey)).toBeUndefined();
    expect(await base.load(emptyConflictKey)).not.toBeUndefined();
    expect(await base.load(corruptConflictKey)).not.toBeUndefined();

    // 3. flush 失败后重排退避重试 + dispose() 保留未落盘 dirty=true
    vi.useFakeTimers();
    let failAttemptSave = true;
    const retryBase = new ShardCapableMemoryStorage();
    const retryStorage: StorageAdapter = {
      load: (k) => retryBase.load(k),
      save: async (k, v) => {
        if (failAttemptSave) throw new Error("io busy");
        return retryBase.save(k, v);
      },
      listKeys: (p) => retryBase.listKeys(p),
      remove: (k) => retryBase.remove(k),
    };
    const log = new AttemptLog(retryStorage, "attempts/log", () => now, 10, 2000, undefined, undefined, { enableSharding: true });
    await log.load("dev-mac");
    log.append({ qid: "q-r", kind: "practice", mode: "drill", verdict: "correct", myAnswer: "A", sessionId: "s-r" });

    await expect(log.flush()).rejects.toThrow("io busy");
    expect(log.isDirty).toBe(true);

    // 恢复写能力，自动退避重试定时器在 2s 后成功落盘并清空 dirty
    failAttemptSave = false;
    await vi.advanceTimersByTimeAsync(2100);
    expect(log.isDirty).toBe(false);
    const persistedShard = (await retryBase.load("attempts/shards/dev-mac-2026-12")) as { records: unknown[] };
    expect(persistedShard.records).toHaveLength(1);

    // 卸载时写失败调用 dispose() 不可误清 dirty
    failAttemptSave = true;
    log.append({ qid: "q-un", kind: "practice", mode: "drill", verdict: "wrong", myAnswer: "B", sessionId: "s-r" });
    await expect(log.flush()).rejects.toThrow("io busy");
    log.dispose();
    expect(log.isDirty).toBe(true);
  });

  it("3. SSOT：《完整题册》与错题本改为块引 ((id)) + SQL 嵌入块 + 双向防漂移指纹", () => {
    const q = {
      ...makeQuestion({
        type: "single",
        stem: "以下哪项属于传输层协议？",
        options: ["TCP", "IP", "ARP", "ICMP"],
        answer: "A",
        analysis: "TCP 工作在传输层。",
        kp: "计算机网络/传输层",
      }),
      blockId: "20261202100000-qblk001",
    };

    const bankRefDoc = buildSiyuanExamDocMarkdown("计算机网络 · 完整题册", [q], {
      projectionMode: "ref",
      bankId: "nb-net",
    });
    expect(bankRefDoc).toContain("((20261202100000-qblk001");
    expect(bankRefDoc).toContain("{{SELECT * FROM blocks WHERE box='nb-net' AND ial LIKE '%custom-exam-id=%'");
    expect(bankRefDoc).toContain("custom-exam-qhash=");
    expect(bankRefDoc).toContain("custom-exam-drift-check=\"1\"");
    expect(bankRefDoc).not.toContain("TCP 工作在传输层。");

    const wrongRefDoc = wrongbookToMarkdown(
      [
        {
          wrong: { qid: q.id, firstWrongAt: 1, wrongCount: 2, streakCorrect: 0, myAnswer: "B", status: "active", reason: "trap" },
          q,
          reflection: "混淆了传输层与网络层",
        },
      ],
      { bankName: "计算机网络", exportedAt: new Date(2026, 11, 2), projectionMode: "ref", bankId: "nb-net" },
    );
    expect(wrongRefDoc).toContain("((20261202100000-qblk001");
    expect(wrongRefDoc).toContain("{{SELECT * FROM blocks WHERE box='nb-net' AND ial LIKE '%custom-exam-wrong-status=\"active\"%'");
    expect(wrongRefDoc).not.toContain("TCP 工作在传输层。");

    const hash = computeQuestionDriftFingerprint(q);
    expect(detectQuestionRevisionDrift(q, `{: custom-exam-qhash="${hash}"}`).drifted).toBe(false);
    const modifiedQ = { ...q, stem: "改题后的新题干" };
    const drift = detectQuestionRevisionDrift(modifiedQ, `{: custom-exam-qhash="${hash}"}`);
    expect(drift.drifted).toBe(true);
    expect(drift.reason).toContain("不一致");
  });

  it("4. SSOT + [负向回归]：错题反思唯一子块并发串行化、缺失 querySql Fail-Closed 禁盲插与迁移对账", async () => {
    const rawMap = new Map<string, unknown>([
      ["wrongbook/reflections", { q1: { text: "旧版遗留反思", at: 1000 } }],
    ]);
    const storage = new StorageGateway({
      load: async (k) => rawMap.get(k),
      save: async (k, v) => { rawMap.set(k, v); },
    });
    const appendedBlocks: Array<{ parentId: string; md: string }> = [];
    const updatedBlocks: Array<{ id: string; md: string }> = [];
    const svc = new WrongbookService({
      bridge: {
        querySql: async () => {
          await new Promise((r) => setTimeout(r, 5));
          return [];
        },
        appendBlock: async (parentId: string, md: string) => {
          appendedBlocks.push({ parentId, md });
          return ["20261202101010-refl001"];
        },
        updateBlock: async (id: string, md: string) => {
          updatedBlocks.push({ id, md });
        },
        deleteBlock: async () => {},
      } as any,
      storage,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
      questionBlockMap: new Map([["q1", "20261202100000-qblk1"], ["q2", "20261202100000-qblk2"]]),
      getDerivedWrongbook: () => new Map(),
    });

    // 并发两次保存同一题 q2 反思：必须串行化（第1次 append，第2次 update 同块，绝不重复建 2 个子块）
    await Promise.all([
      svc.saveWrongReflection("q2", "第一版反思"),
      svc.saveWrongReflection("q2", "第二版反思"),
    ]);
    expect(appendedBlocks).toHaveLength(1);
    expect(updatedBlocks).toHaveLength(1);
    expect(updatedBlocks[0].id).toBe("20261202101010-refl001");
    expect(updatedBlocks[0].md).toContain("第二版反思");
    expect((rawMap.get("wrongbook/reflections") as Record<string, unknown>)["q2"]).toBeUndefined();
    expect(rawMap.get("wrongbook/diagnosis")).toBeUndefined();

    // 缺失 querySql 时严格 Fail-Closed 拒绝盲目 appendBlock
    let blindAppends = 0;
    const noSqlSvc = new WrongbookService({
      bridge: {
        appendBlock: async () => { blindAppends++; return ["b-dup"]; },
      } as any,
      storage,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
      questionBlockMap: new Map([["q3", "20261202100000-qblk3"]]),
      getDerivedWrongbook: () => new Map(),
    });
    await expect(noSqlSvc.saveWrongReflection("q3", "测试无SQL查重")).rejects.toThrow(/SQL 查重能力不可用/);
    expect(blindAppends).toBe(0);

    // 迁移存量 reflections.json：保留 30 天 .bak (SHA-256) + 迁入 q1 子块 + 输出对账单
    const report = await svc.migrateLegacyReflectionsToBlocks(Date.UTC(2026, 11, 2, 10, 0, 0));
    expect(report.originalCount).toBe(1);
    expect(report.migratedCount).toBe(1);
    expect(report.rollbackAnchors).toHaveLength(1);
    expect(report.rollbackAnchors[0].sha256).toHaveLength(64);
    expect(appendedBlocks.some((b) => b.parentId === "20261202100000-qblk1")).toBe(true);
  });

  it("5. 体验①：导入区自动分流格式徽章 + 一键切解析器", async () => {
    const giftText = "::Q1:: 2+2 等于多少？ {=4 ~3 ~5}";
    expect(detectTextParserKindSync(giftText)).toBe("gift");

    const reportAuto = await parseText(giftText);
    expect(reportAuto.detectedParser).toBe("gift");
    expect(reportAuto.ok).toHaveLength(1);

    const aikenText = "What is 2+2?\nA. 3\nB. 4\nANSWER: B";
    const forcedAiken = await parseText(aikenText, { parser: "aiken" });
    expect(forcedAiken.detectedParser).toBe("aiken");
    expect(forcedAiken.ok).toHaveLength(1);

    const mdText = "### 1. TCP 的中文全称是？\nA. 传输控制协议\nB. 网际协议\n【答案】A";
    expect(detectTextParserKindSync(mdText)).toBe("markdownExam");
    const forcedReport = await parseText(mdText, { parser: "markdownExam" });
    expect(forcedReport.detectedParser).toBe("markdownExam");
    expect(forcedReport.ok).toHaveLength(1);

    const importViewSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/ImportStudioView.svelte"), "utf8");
    expect(importViewSrc).toContain("import-parser-badge");
    expect(importViewSrc).toContain("switchTextParser");
  });

  it("6. 体验②：考后诊断 (MockTab wrongList + PracticeDoneCard cbmSettle) 一键推闪卡携带 custom-exam-qid + callerProof", async () => {
    const fakePlugin = { name: "siyuan-exam", loadData: async () => null, saveData: async () => {} };
    const sentInputs: any[] = [];
    vi.stubGlobal("window", {
      siyuan: { ws: { app: { plugins: [fakePlugin] } } },
      xiaolvCards: {
        protocol: 1,
        protocolName: "siyuan-lv-cards",
        capabilities: ["cards.read", "cards.write", "createCard"],
        whenReady: async () => true,
        hasCapability: () => true,
        createCard: async (input: any) => {
          sentInputs.push(input);
          return { ok: true, data: { createdBlockID: input.sourceBlockId, blockID: input.sourceBlockId, enrolled: true, ok: true } };
        },
      },
    });
    initExamBridgeCallerProof(fakePlugin);

    try {
      const examAttrsWritten: Array<{ id: string; attrs: Record<string, string> }> = [];
      const mockApp: any = {
        kernelOnline: true,
        questionBlockMap: new Map<string, string>(),
        qualifyBankHPath: (_b: string, p: string) => ({ notebookId: "nb-1", hpath: p }),
        bridge: {
          sql: async () => [],
          setExamAttrs: async (id: string, attrs: Record<string, string>) => {
            examAttrsWritten.push({ id, attrs });
          },
        },
      };
      const svc = new CardBridgeService(mockApp);
      const q = {
        ...makeQuestion({ type: "single", stem: "高危盲区题", options: ["A", "B"], answer: "A" }),
        blockId: "20261202100000-origblk",
        rootId: "20261202100000-origdoc",
      };

      const count = await svc.convertToCards("nb-1", "操作系统", [q]);
      expect(count).toBe(1);
      expect(sentInputs).toHaveLength(1);
      expect(sentInputs[0].qid).toBe(q.id);
      expect(sentInputs[0].sourceBlockId).toBe("20261202100000-origblk");
      expect(getExamBridgeCallerProof()?.pluginId).toBe("siyuan-exam");
      expect(examAttrsWritten[0].attrs["exam-qid"]).toBe(q.id);

      const mockTabSrc = fs.readFileSync(path.join(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
      expect(mockTabSrc).toContain("mock-push-cards-btn");
      expect(mockTabSrc).toContain("pushMockWrongsToCards");

      const doneCardSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeDoneCard.svelte"), "utf8");
      expect(doneCardSrc).toContain("cbm-push-cards-btn");
      expect(doneCardSrc).toContain("onpushCbmToCards");
    } finally {
      clearExamBridgeCallerProof(fakePlugin);
    }
  });

  it("7. doc#59 通知清理：src/bootstrap 零直调 siyuan.showMessage，一次性成绩单卡不开启静音", () => {
    const bootstrapDir = path.join(ROOT, "src/bootstrap");
    for (const file of fs.readdirSync(bootstrapDir)) {
      if (!file.endsWith(".ts")) continue;
      const src = fs.readFileSync(path.join(bootstrapDir, file), "utf8");
      expect(src).not.toMatch(/import[^;]*\bshowMessage\b[^;]*from\s+["']siyuan["']/);
      expect(src).not.toMatch(/\bshowMessage\s*\}\s*=\s*siyuan/);
    }
    const noticeSrc = fs.readFileSync(path.join(ROOT, "src/libs/notice.ts"), "utf8");
    expect(noticeSrc).not.toContain("lvNotify.muteToday(CATEGORY_DAILY_REVIEW)");
    expect(noticeSrc).toContain("allowMute: true");
    expect(noticeSrc).toContain("startupDigest: true");
  });
});
