import { describe, it, expect, vi } from "vitest";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { HostBridge } from "../src/bridge/hostBridge";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { StorageGateway } from "../src/storage/storageGateway";
import { BankDomainService } from "../src/domain/bankService";
import { CardBridgeService } from "../src/domain/cardBridgeService";
import { WrongbookService } from "../src/domain/wrongbookService";
import { sanitizeKpDocSegment } from "../src/core/blockTemplate";
import { buildSiyuanExamDocMarkdown, buildSiyuanBankOverviewDocMarkdown } from "../src/core/siyuanSyncDoc";
import { scoreToMarkdown } from "../src/core/exportScore";
import { mockResultToDocMarkdown } from "../src/core/exportMd";
import { makeQuestion } from "../src/core/blockTemplate";

// W5-B3：日记/写锁链下沉 lv-kit-compass-daily 后，compass 内部经 host.window 查找分包注册表；
// Node 测试环境无 window，补一个最小 window 桥接预注册的 __LV_KIT_CHUNKS__。
if (typeof (globalThis as Record<string, unknown>).window === "undefined") {
  (globalThis as Record<string, unknown>).window = { __LV_KIT_CHUNKS__: (globalThis as Record<string, unknown>).__LV_KIT_CHUNKS__ || {} };
}

// B1 3.9 加密本 fail-closed 夹具：为守卫提供只读 lsNotebooks / SELECT box mock（不放宽业务断言）。
(globalThis as any).fetchSyncPost = async (endpoint: string, payload?: any) => {
  if (endpoint === "/api/notebook/lsNotebooks") return { code: 0, msg: "", data: { notebooks: [] } };
  if (endpoint === "/api/query/sql" && /SELECT box FROM blocks/i.test(String(payload?.stmt ?? ""))) return { code: 0, msg: "", data: [{ box: "nb-plain" }] };
  return { code: 0, msg: "", data: null };
};

describe("小驴考试 P1 安全巡查回归测试集", () => {
  it("P1-1: writeDailyReport 与 appendScoreToDailyNote 在探针 unknown 时 fail-closed 中止，选本须校 dailyNoteSavePath", async () => {
    const now = new Date();
    const todayCompact = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const fakeDailyId = `${todayCompact}160000-daily01`;
    const fakeFallbackDocId = `${todayCompact}160000-fbdoc01`;
    const createDailyNote = vi.fn(async () => fakeDailyId);
    const createDocWithMd = vi.fn(async () => fakeFallbackDocId);
    const appendBlock = vi.fn(async () => ["blk-1"]);

    // 1. SQL 异常（unknown）时严禁盲建日记或回退到 fallbackBankId / candidates[0]
    const failTransport: KernelTransport = {
      post: async (endpoint) => {
        if (endpoint === "/api/query/sql") return { code: -1, msg: "sqlite busy", data: null };
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-0", name: "我的笔记", closed: false }] } };
        }
        return { code: 0, msg: "", data: null };
      },
    };
    const failClient = new KernelApiClient(failTransport);
    const failApp = new ExamApp({ client: failClient, bridge: new HostBridge(failClient), storage: new MemoryStorage() });
    failApp.kernelOnline = true;
    failApp.listBanks = () => [{ id: "bank-1", name: "测试库", createdAt: Date.now() }];
    failApp.bridge.createDailyNote = createDailyNote;
    failApp.bridge.createDocWithMd = createDocWithMd;

    await expect(failApp.writeDailyReport("bank-1", "测试库")).rejects.toThrow(/今日日记探查状态未知/);
    await expect(failApp.appendScoreToDailyNote("> 成绩")).rejects.toThrow(/今日日记探查状态未知/);
    expect(createDailyNote).not.toHaveBeenCalled();
    expect(createDocWithMd).not.toHaveBeenCalled();

    // 2. 选取笔记本必须校 dailyNoteSavePath 非空，跳过无配置的 candidates[0] 而选 candidates[1]
    const pickTransport: KernelTransport = {
      post: async (endpoint, payload: any) => {
        if (endpoint === "/api/query/sql") return { code: 0, msg: "", data: [] };
        if (endpoint === "/api/notebook/lsNotebooks") {
          return {
            code: 0,
            msg: "",
            data: {
              notebooks: [
                { id: "nb-no-daily", name: "我的笔记", closed: false },
                { id: "nb-has-daily", name: "个人记录", closed: false },
              ],
            },
          };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          if (payload?.notebook === "nb-has-daily") {
            return { code: 0, msg: "", data: { name: "个人记录", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
          }
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") return { code: 0, msg: "", data: [] };
        if (endpoint === "/api/block/getChildBlocks") {
          return {
            code: 0,
            msg: "",
            data: [{ id: "zone-h4", type: "h", subtype: "h4", content: "🐴 小驴记录", ial: '{: custom-lv-diary-zone="1" fold="1"}' }],
          };
        }
        if (endpoint === "/api/attr/getBlockAttrs") return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        if (endpoint === "/api/block/insertBlock") return { code: 0, msg: "", data: [{ doOperations: [{ id: "20261201160000-ins0001" }] }] };
        if (endpoint === "/api/attr/setBlockAttrs") return { code: 0, msg: "", data: null };
        return { code: 0, msg: "", data: null };
      },
    };
    const pickClient = new KernelApiClient(pickTransport);
    const pickApp = new ExamApp({ client: pickClient, bridge: new HostBridge(pickClient), storage: new MemoryStorage() });
    pickApp.kernelOnline = true;
    pickApp.bridge.createDailyNote = createDailyNote;
    pickApp.bridge.appendBlock = appendBlock;

    const scoreRes = await pickApp.appendScoreToDailyNote("> 模考战绩");
    expect(scoreRes.docId).toBe(fakeDailyId);
    expect(createDailyNote).toHaveBeenCalledWith("nb-has-daily");
  });

  it("P1-2: KernelApiClient createDailyNote 与 createDocWithMd 严格校验 14+7 思源块 ID 形状", async () => {
    for (const badId of ["", "doc-1", "[object Object]", "20261201-short", "not-an-id"]) {
      const badClient = new KernelApiClient({
        post: async () => ({ code: 0, msg: "", data: { id: badId } }),
      });
      await expect(badClient.createDailyNote("nb-1")).rejects.toThrow(/未取得合法日记文档 ID/);

      const badDocClient = new KernelApiClient({
        post: async () => ({ code: 0, msg: "", data: badId }),
      });
      await expect(badDocClient.createDocWithMd("nb-1", "/路径", "# 内容")).rejects.toThrow(/未取得合法文档 ID/);
    }

    const okDailyClient = new KernelApiClient({
      post: async () => ({ code: 0, msg: "", data: { id: "20261201160000-valid01" } }),
    });
    await expect(okDailyClient.createDailyNote("nb-1")).resolves.toBe("20261201160000-valid01");

    const okDocClient = new KernelApiClient({
      post: async () => ({ code: 0, msg: "", data: "20261201160000-valid02" }),
    });
    await expect(okDocClient.createDocWithMd("nb-1", "/路径", "# 内容")).resolves.toBe("20261201160000-valid02");
  });

  it("P1-3: 写前查重 fail-closed、单飞锁与 updateBlock 失败禁重复追加", async () => {
    // 1. BankDomainService.upsertDocWithMd: SQL 异常必须抛错且不得 createDocWithMd；并发同路径仅调 1 次 createDocWithMd
    const createDocWithMd = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return "20261201160000-upsert1";
    });
    const sqlMock = vi.fn(async () => { throw new Error("sql offline"); });
    const bankSvc = new BankDomainService({
      bridge: {
        sql: sqlMock,
        createDocWithMd,
      } as unknown as HostBridge,
      storage: new StorageGateway(new MemoryStorage()),
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
    });
    await expect(bankSvc.upsertDocWithMd("nb-1", "/小驴考试/总览", "# hi")).rejects.toThrow("sql offline");
    expect(createDocWithMd).not.toHaveBeenCalled();

    let callSeq = 0;
    sqlMock.mockImplementation(async () => {
      callSeq += 1;
      return callSeq === 1 ? [] : [{ id: "20261201160000-upsert1" }];
    });
    const updateBlock = vi.fn(async () => {});
    const getBlockKramdown = vi.fn(async () => "<!-- lv-exam-managed:end -->");
    (bankSvc as any).deps.bridge.updateBlock = updateBlock;
    (bankSvc as any).deps.bridge.getBlockKramdown = getBlockKramdown;
    const [d1, d2] = await Promise.all([
      bankSvc.upsertDocWithMd("nb-1", "/小驴考试/并发测试", "# v1"),
      bankSvc.upsertDocWithMd("nb-1", "/小驴考试/并发测试", "# v2"),
    ]);
    expect(d1).toBe("20261201160000-upsert1");
    expect(d2).toBe("20261201160000-upsert1");
    expect(createDocWithMd).toHaveBeenCalledTimes(1);
    expect(updateBlock).toHaveBeenCalledTimes(1);

    // 2. CardBridgeService: findExistingCardBlockId 限定 box 且 SQL 失败抛错；createFlashCards 并发单飞锁
    const cardSqlStatements: string[] = [];
    const cardCreateDoc = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return "20261201160000-cardd01";
    });
    const cardBridge = new CardBridgeService({
      kernelOnline: true,
      qualifyBankHPath: (bankId: string, sub: string) => ({ notebookId: bankId, hpath: `/06-小驴考试/${sub.replace(/^\//, "")}` }),
      bridge: {
        sql: async (stmt: string) => {
          cardSqlStatements.push(stmt);
          if (stmt.includes("custom-exam-card-qid")) throw new Error("card lookup sql failed");
          return [];
        },
        getRiffDecks: async () => [{ id: "dk-1", name: "小驴考试::测试库" }],
        createRiffDeck: async () => "dk-1",
        createDocWithMd: cardCreateDoc,
        appendBlock: async () => ["20261201160000-cardb01"],
        addRiffCards: async () => {},
      },
    } as any);
    await expect(
      cardBridge.convertToCards("20261201160000-box0001", "测试库", [makeQuestion({ type: "single", stem: "q", options: ["A"], answer: "A" })]),
    ).rejects.toThrow("card lookup sql failed");
    expect(cardSqlStatements.some((s) => s.includes("box = '20261201160000-box0001'"))).toBe(true);

    // 并发 createFlashCards 仅建 1 次 /AI 闪卡 文档
    let flashDocCreated = false;
    (cardBridge as any).app.bridge.sql = async () => (flashDocCreated ? [{ id: "20261201160000-cardd01" }] : []);
    cardCreateDoc.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      flashDocCreated = true;
      return "20261201160000-cardd01";
    });
    await Promise.all([
      cardBridge.createFlashCards("20261201160000-box0001", "测试库", [{ type: "概念", front: "F1", back: "B1", source: "S1" }]),
      cardBridge.createFlashCards("20261201160000-box0001", "测试库", [{ type: "概念", front: "F2", back: "B2", source: "S2" }]),
    ]);
    expect(cardCreateDoc).toHaveBeenCalledTimes(1);

    // 3. WrongbookService.saveWrongReflection: SQL 失败抛错且限定 parent_id/root_id，禁止吞错追加重复块
    const wbAppend = vi.fn(async () => ["20261201160000-note001"]);
    const wbSqlStmts: string[] = [];
    const wbSvc = new WrongbookService({
      bridge: {
        querySql: async (stmt: string) => {
          wbSqlStmts.push(stmt);
          throw new Error("reflection query failed");
        },
        appendBlock: wbAppend,
      } as unknown as HostBridge,
      storage: new StorageGateway(new MemoryStorage()),
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
      questionBlockMap: new Map([["q-1", "20261201160000-qblk001"]]),
    });
    await expect(wbSvc.saveWrongReflection("q-1", "复盘内容")).rejects.toThrow("reflection query failed");
    expect(wbAppend).not.toHaveBeenCalled();
    expect(wbSqlStmts[0]).toContain("parent_id='20261201160000-qblk001'");

    // 4. DataTransferDomainService.writeDailyReport: 非日记区 updateBlock 失败必须抛错，不得吞错再 appendBlock
    const dtAppend = vi.fn(async () => ["blk-dup"]);
    const dtApp = new ExamApp({
      client: {
        listQuestions: async () => [],
        getNotebookConf: async () => ({ name: "nb", dailyNoteSavePath: "" }),
        listNotebooks: async () => [],
        sql: async () => [],
        querySql: async () => [{ id: "20261201160000-rep0001" }],
        updateBlock: async () => { throw new Error("update failed"); },
        appendBlock: dtAppend,
        createDocWithMd: async () => "20261201160000-repdoc1",
      } as unknown as KernelApiClient,
      storage: new MemoryStorage(),
    });
    dtApp.listBanks = () => [{ id: "20261201160000-bank001", name: "库", createdAt: Date.now() }];
    await expect(dtApp.writeDailyReport("20261201160000-bank001", "库")).rejects.toThrow("update failed");
    expect(dtAppend).not.toHaveBeenCalled();
  });

  it("P1-4: 手写区保护、读失败 fail-closed、kp 路径与 Markdown 转义完整生效", async () => {
    // 1. upsertDocWithMd 保护非托管文档 & 保留 <!-- lv-exam-managed:end --> 后的用户手写笔记
    const updatedPayloads: string[] = [];
    const bankSvc = new BankDomainService({
      bridge: {
        sql: async () => [{ id: "20261201160000-doc0001" }],
        getBlockAttrs: async () => ({}),
        getBlockKramdown: async () => "# 用户私人随笔\n\n这里有手写笔记",
        updateBlock: async (_id: string, md: string) => { updatedPayloads.push(md); },
      } as unknown as HostBridge,
      storage: new StorageGateway(new MemoryStorage()),
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
    });
    await expect(bankSvc.upsertDocWithMd("nb-1", "/小驴考试/00 题库总览与考纲导航", "# 新总览")).rejects.toThrow(/非小驴考试托管文档/);
    expect(updatedPayloads).toHaveLength(0);

    (bankSvc as any).deps.bridge.getBlockKramdown = async () =>
      "# 旧总览\n\n<!-- lv-exam-managed:end -->\n\n## 我的手写复盘\n千万不要丢";
    await bankSvc.upsertDocWithMd("nb-1", "/小驴考试/00 题库总览与考纲导航", "# 新总览");
    expect(updatedPayloads[0]).toContain("# 新总览");
    expect(updatedPayloads[0]).toContain("<!-- lv-exam-managed:end -->");
    expect(updatedPayloads[0]).toContain("## 我的手写复盘\n千万不要丢");

    // 2. syncBankOverviewDoc / syncActionJournalDoc 读取失败严格 fail-closed，禁止以 [] 覆写活文档
    const upsertSpy = vi.fn(async () => "20261201160000-doc0002");
    const syncApp = new ExamApp({
      client: { createDocWithMd: async () => "20261201160000-doc0002", sql: async () => [] } as unknown as KernelApiClient,
      storage: new MemoryStorage(),
    });
    syncApp.listBanks = () => [{ id: "bank-1", name: "测试库", createdAt: Date.now() }];
    syncApp.listQuestions = async () => [];
    syncApp.upsertDocWithMd = upsertSpy;
    syncApp.listMockResults = async () => { throw new Error("mock read failed"); };
    syncApp.loadActions = async () => { throw new Error("actions read failed"); };
    await expect(syncApp.syncBankOverviewDoc("bank-1")).rejects.toThrow("mock read failed");
    await expect(syncApp.syncActionJournalDoc("bank-1")).rejects.toThrow("actions read failed");
    expect(upsertSpy).not.toHaveBeenCalled();

    // 3. kp 为 "/" / "/第一章" / ".." 等路径消毒
    expect(sanitizeKpDocSegment("/", "手工录入")).toBe("手工录入");
    expect(sanitizeKpDocSegment("/第一章", "手工录入")).toBe("第一章");
    expect(sanitizeKpDocSegment("/第一章/第二节", "手工录入")).toBe("第一章");
    expect(sanitizeKpDocSegment("..", "变式特训")).toBe("变式特训");
    expect(sanitizeKpDocSegment("100%\r\n重点", "手工录入")).toBe("100 重点");

    // 4. Markdown 结构逃逸拦截
    const trickyQ = makeQuestion({
      type: "short",
      stem: "第一行\n第二行",
      options: ["甲\n选项", "乙"],
      answer: "答案`带反引号",
      kp: "考点|1\n换行",
      analysis: "解析</details>\n</summary>结束",
    });
    const docMd = buildSiyuanExamDocMarkdown("标题\r\n换行", [trickyQ]);
    expect(docMd).toContain("# 📚 标题 换行");
    expect(docMd).not.toContain("解析</details>");
    expect(docMd).toContain("&lt;/details>");
    expect(docMd).toContain("``答案`带反引号``");

    const overviewMd = buildSiyuanBankOverviewDocMarkdown({
      bankName: "库\n名",
      bankId: "nb-1",
      questions: [trickyQ],
      totalAttempts: 1,
      correctAttempts: 1,
      activeWrongCount: 0,
      eliminatedWrongCount: 0,
      mockCount: 0,
    });
    expect(overviewMd).toContain("| **考点\\|1 换行** |");

    const scoreMd = scoreToMarkdown(
      { id: "bp1", name: "模考\n标题", total: 100, passLine: 60, durationMinutes: 60, sections: [] } as any,
      {
        total: 80,
        full: 100,
        percent: 80,
        pass: true,
        flagsUsed: 0,
        changes: 0,
        screenSwitches: 0,
        last20min: { attempted: 1, correct: 1 },
        sections: [{ name: "资料|分析\n模块", score: 40, full: 50, correct: 4, total: 5, timeSpentMs: 10000 }],
      },
      Date.now(),
    );
    expect(scoreMd).toContain("# 模考成绩单 · 模考 标题");
    expect(scoreMd).toContain("| 资料\\|分析 模块 |");

    const mockDocMd = mockResultToDocMarkdown(
      "试卷|名\n换",
      {
        total: 90,
        full: 100,
        percent: 90,
        pass: true,
        sections: [{ name: "模块|1\n换", score: 90, full: 100, correct: 9, total: 10, timeSpentMs: 5000 }],
      },
      { note: "第一行\n第二行" },
    );
    expect(mockDocMd).toContain("# ⏱️ 模考战报 · 试卷\\|名 换");
    expect(mockDocMd).toContain("| **模块\\|1 换** |");
    expect(mockDocMd).toContain("> 第一行\n> 第二行");
  });

  it("P1-3b: SQL 查重返回非数组或非法行结构时严格 fail-closed 零写中止（dataTransfer/cardBridge/wrongbook）", async () => {
    const malformedResponses: unknown[] = [null, { broken: true }, "unexpected", [null], [["nested-array"]]];

    for (const badRows of malformedResponses) {
      // 1. dataTransferService.writeDailyReport（非日记区路径）
      const dtAppend = vi.fn(async () => ["blk-dup"]);
      const dtUpdate = vi.fn(async () => {});
      const dtApp = new ExamApp({
        client: {
          listQuestions: async () => [],
          getNotebookConf: async () => ({ name: "普通本", dailyNoteSavePath: "" }),
          listNotebooks: async () => [{ id: "nb-1", name: "普通本", closed: false }],
          sql: async () => [],
          querySql: async (stmt: string) => (stmt.includes("custom-exam-report-date") ? (badRows as any) : []),
          updateBlock: dtUpdate,
          appendBlock: dtAppend,
          createDocWithMd: async () => "20261201160000-repdoc1",
        } as unknown as KernelApiClient,
        storage: new MemoryStorage(),
      });
      dtApp.listBanks = () => [{ id: "20261201160000-bank001", name: "库", createdAt: Date.now() }];
      await expect(dtApp.writeDailyReport("20261201160000-bank001", "库")).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      expect(dtAppend).not.toHaveBeenCalled();
      expect(dtUpdate).not.toHaveBeenCalled();

      // 2. dataTransferService.writeDailyReport（日记折叠区路径）
      const zoneInsert = vi.fn(async () => ["blk-dup"]);
      const zoneApp = new ExamApp({
        client: {
          listQuestions: async () => [],
          getNotebookConf: async () => ({ name: "nb", dailyNoteSavePath: "" }),
          listNotebooks: async () => [],
          sql: async () => [{ id: "20261201160000-daily01" }],
          querySql: async () => badRows as any,
          updateBlock: vi.fn(),
          appendBlock: zoneInsert,
        } as unknown as KernelApiClient,
        storage: new MemoryStorage(),
      });
      (zoneApp.bridge as any).canRawPost = () => true;
      (zoneApp.bridge as any).rawPost = async (ep: string) => {
        if (ep === "/api/query/sql") return { code: 0, msg: "", data: [{ id: "20261201160000-daily01" }] };
        if (ep === "/api/block/getChildBlocks") {
          return {
            code: 0,
            msg: "",
            data: [
              { id: "zone-h4", type: "h", subtype: "h4", content: "🐴 小驴记录", ial: '{: custom-lv-diary-zone="1" fold="1"}' },
              { id: "zone-item-1", type: "p", content: "既有记录" },
            ],
          };
        }
        if (ep === "/api/attr/getBlockAttrs") return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        if (ep === "/api/block/insertBlock") {
          await zoneInsert();
          return { code: 0, msg: "", data: [{ doOperations: [{ id: "dup" }] }] };
        }
        return { code: 0, msg: "", data: null };
      };
      zoneApp.listBanks = () => [{ id: "20261201160000-bank001", name: "库", createdAt: Date.now() }];
      await expect(zoneApp.writeDailyReport("20261201160000-bank001", "库")).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      expect(zoneInsert).not.toHaveBeenCalled();

      // 3. cardBridgeService.convertToCards（findExistingCardBlockId + /学习闪卡）& createFlashCards（/AI 闪卡）
      const cardCreateDoc = vi.fn(async () => "20261201160000-cardd01");
      const cardAppend = vi.fn(async () => ["20261201160000-cardb01"]);
      const cardRiffAdd = vi.fn(async () => {});
      const cbFind = new CardBridgeService({
        kernelOnline: true,
        qualifyBankHPath: (bankId: string, sub: string) => ({ notebookId: bankId, hpath: `/06-小驴考试/${sub.replace(/^\//, "")}` }),
        bridge: {
          sql: async () => badRows as any,
          getRiffDecks: async () => [{ id: "dk-1", name: "小驴考试::测试库" }],
          createRiffDeck: async () => "dk-1",
          createDocWithMd: cardCreateDoc,
          appendBlock: cardAppend,
          addRiffCards: cardRiffAdd,
        },
      } as any);
      await expect(
        cbFind.convertToCards("20261201160000-box0001", "测试库", [makeQuestion({ type: "single", stem: "q", options: ["A"], answer: "A" })]),
      ).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      await expect(
        cbFind.createFlashCards("20261201160000-box0001", "测试库", [{ type: "概念", front: "F", back: "B", source: "S" }]),
      ).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      // /学习闪卡 路径：findExistingCardBlockId 正常返回 []，但 /学习闪卡 建文前 SQL 返回非法非数组 -> 零写中止
      const cbLearnDoc = new CardBridgeService({
        kernelOnline: true,
        qualifyBankHPath: (bankId: string, sub: string) => ({ notebookId: bankId, hpath: `/06-小驴考试/${sub.replace(/^\//, "")}` }),
        bridge: {
          sql: async (stmt: string) => (stmt.includes("custom-exam-card-qid") ? [] : (badRows as any)),
          getRiffDecks: async () => [{ id: "dk-1", name: "小驴考试::测试库" }],
          createRiffDeck: async () => "dk-1",
          createDocWithMd: cardCreateDoc,
          appendBlock: cardAppend,
          addRiffCards: cardRiffAdd,
        },
      } as any);
      await expect(
        cbLearnDoc.convertToCards("20261201160000-box0001", "测试库", [makeQuestion({ type: "single", stem: "q", options: ["A"], answer: "A" })]),
      ).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      expect(cardCreateDoc).not.toHaveBeenCalled();
      expect(cardAppend).not.toHaveBeenCalled();
      expect(cardRiffAdd).not.toHaveBeenCalled();

      // 4. wrongbookService.saveWrongReflection
      const wbAppend = vi.fn(async () => ["20261201160000-note001"]);
      const wbUpdate = vi.fn(async () => {});
      const wbSvc = new WrongbookService({
        bridge: {
          querySql: async () => badRows as any,
          appendBlock: wbAppend,
          updateBlock: wbUpdate,
        } as unknown as HostBridge,
        storage: new StorageGateway(new MemoryStorage()),
        ensureTier2Loaded: async () => {},
        assertStorageWritable: () => {},
        isKernelOnline: () => true,
        questionBlockMap: new Map([["q-1", "20261201160000-qblk001"]]),
      });
      await expect(wbSvc.saveWrongReflection("q-1", "复盘内容")).rejects.toThrow(/SQL 查重返回非法非数组响应/);
      expect(wbAppend).not.toHaveBeenCalled();
      expect(wbUpdate).not.toHaveBeenCalled();
    }
  });
});
