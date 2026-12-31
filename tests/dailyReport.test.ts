import { describe, expect, it, vi } from "vitest";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { HostBridge } from "../src/bridge/hostBridge";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";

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

describe("今日战报", () => {
  it("只统计当前库本地今日作答，并保留跨日错题的消灭状态", async () => {
    let now = new Date(2026, 9, 8, 23, 58).getTime();
    const write = vi.fn(async () => "block-report");
    const client = {
      listQuestions: async (bank: string) => bank === "bank-a" ? [{ id: "q-a" }] : [{ id: "q-b" }],
      getNotebookConf: async () => ({ dailyNoteSavePath: "/daily" }),
      sql: async () => [{ id: "daily-doc" }],
      appendBlock: write,
    } as unknown as KernelApiClient;
    const app = new ExamApp({ client, storage: new MemoryStorage(), now: () => now });
    app.listBanks = () => [{ id: "bank-a", name: "库甲", createdAt: now }];
    await app.attempts.load("test-device");
    const answer = (qid: string, verdict: "wrong" | "correct") => app.attempts.append({ qid, verdict, kind: "practice", mode: "quick", myAnswer: "A", sessionId: "test" });
    answer("q-a", "wrong");
    now = new Date(2026, 9, 10, 0, 1).getTime();
    answer("q-a", "correct");
    now = new Date(2026, 9, 11, 0, 1).getTime();
    answer("q-a", "correct");
    answer("q-a", "correct");
    answer("q-b", "wrong");
    await app.writeDailyReport("bank-a", "库甲");
    const text = write.mock.calls[0][1];
    expect(text).toContain("2026-10-11");
    expect(text).toContain("刷题：**2** 题 · 正确率 **100%**");
    expect(text).toContain("今日新消灭错题：**1**");
    expect(text).toContain("题库：库甲");
    expect(text).toContain('custom-exam-report="1"');
    expect(text).toContain('custom-exam-report-date="2026-10-11"');
  });

  it("当前库今日无作答时不混入昨天和其他库记录", async () => {
    let now = new Date(2026, 9, 10, 22).getTime();
    const write = vi.fn(async () => "block-report");
    const app = new ExamApp({ client: {
      listQuestions: async () => [{ id: "q-a" }], getNotebookConf: async () => ({ dailyNoteSavePath: "/daily" }),
      sql: async () => [{ id: "daily-doc" }], appendBlock: write,
    } as unknown as KernelApiClient, storage: new MemoryStorage(), now: () => now });
    app.listBanks = () => [{ id: "bank-a", name: "库甲", createdAt: now }];
    await app.attempts.load("test-device");
    app.attempts.append({ qid: "q-a", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });
    now = new Date(2026, 9, 11, 15).getTime();
    app.attempts.append({ qid: "q-b", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });
    await app.writeDailyReport("bank-a", "库甲");
    expect(write.mock.calls[0][1]).toContain("刷题：**0** 题");
  });

  it("同一天二次生成或重启后，通过 SQL 反查已存在的战报块并原地 updateBlock，绝不重复追加新块", async () => {
    const now = new Date(2026, 9, 11, 10).getTime();
    const update = vi.fn(async () => {});
    const querySql = vi.fn(async () => [{ id: "existing-report-block-001" }]);
    const client = {
      listQuestions: async () => [{ id: "q-a" }],
      getNotebookConf: async () => ({ dailyNoteSavePath: "/daily" }),
      sql: async () => [{ id: "daily-doc-123" }],
      querySql,
      updateBlock: update,
      appendBlock: vi.fn(),
    } as unknown as KernelApiClient;

    const app = new ExamApp({ client, storage: new MemoryStorage(), now: () => now });
    app.listBanks = () => [{ id: "bank-a", name: "库甲", createdAt: now }];
    await app.attempts.load("test-device");
    app.attempts.append({ qid: "q-a", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });

    await app.writeDailyReport("bank-a", "库甲");
    expect(querySql).toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith("existing-report-block-001", expect.stringContaining("刷题：**1** 题"));
  });

  it("命中今日日记时，writeDailyReport 与 appendScoreToDailyNote 均经 ensureXiaolvDiaryZone 落入四级折叠区并附统一 LifeLog 属性", async () => {
    const calls: { endpoint: string; payload: any }[] = [];
    const transport: KernelTransport = {
      post: async (endpoint, payload: any) => {
        calls.push({ endpoint, payload });
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-daily", name: "我的笔记", closed: false }] } };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "20261126103000-dailyz1" } };
        }
        if (endpoint === "/api/block/getChildBlocks") {
          // 模拟已有用户手动移位的四级折叠区 #### 🐴 小驴记录 及区尾锚点块
          return {
            code: 0,
            msg: "",
            data: [
              { id: "manual-intro", type: "p", content: "用户手写开头" },
              {
                id: "zone-h4",
                type: "h",
                subtype: "h4",
                content: "🐴 小驴记录",
                ial: '{: id="zone-h4" custom-lv-diary-zone="1" fold="1"}',
              },
              { id: "zone-prev-item", type: "p", content: "已有记录" },
              { id: "manual-tail", type: "h", subtype: "h2", content: "用户后续章节" },
            ],
          };
        }
        if (endpoint === "/api/attr/getBlockAttrs") {
          return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        }
        if (endpoint === "/api/block/insertBlock") {
          const id = `inserted-${calls.filter((c) => c.endpoint === "/api/block/insertBlock").length}`;
          return { code: 0, msg: "", data: [{ doOperations: [{ id }] }] };
        }
        if (endpoint === "/api/attr/setBlockAttrs") {
          return { code: 0, msg: "", data: null };
        }
        if (endpoint === "/api/query/sql") {
          return { code: 0, msg: "", data: [] };
        }
        return { code: 0, msg: "", data: null };
      },
    };

    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);
    const now = new Date(2026, 10, 26, 10, 30).getTime();
    const app = new ExamApp({ client, bridge, storage: new MemoryStorage(), now: () => now });
    app.kernelOnline = true;
    app.listBanks = () => [{ id: "bank-z", name: "测试库", createdAt: now }];
    await app.attempts.load("test-device");
    app.attempts.append({ qid: "q-1", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });

    // 1. writeDailyReport 命中今日日记
    const reportDocId = await app.writeDailyReport("bank-z", "测试库");
    expect(reportDocId).toBe("20261126103000-dailyz1");

    const reportInsert = calls.find(
      (c) => c.endpoint === "/api/block/insertBlock" && String(c.payload?.data ?? "").includes("今日备考战报"),
    );
    expect(reportInsert?.payload?.parentID).toBe("20261126103000-dailyz1");
    expect(reportInsert?.payload?.previousID).toBe("zone-prev-item");

    const reportAttrsCall = calls.find(
      (c) => c.endpoint === "/api/attr/setBlockAttrs" && c.payload?.id === "inserted-1",
    );
    expect(reportAttrsCall?.payload?.attrs?.["custom-lv-lifelog"]).toBe("1");
    expect(reportAttrsCall?.payload?.attrs?.["custom-lv-source"]).toBe("siyuan-exam");
    expect(reportAttrsCall?.payload?.attrs?.["custom-lv-module"]).toBe("daily-report");
    expect(reportAttrsCall?.payload?.attrs?.["custom-lifelog-type"]).toBe("备考战报");
    expect(reportAttrsCall?.payload?.attrs?.["custom-exam-report"]).toBe("1");
    expect(reportAttrsCall?.payload?.attrs?.["custom-lv-event-id"]).toBeTruthy();

    // 2. appendScoreToDailyNote 命中今日日记
    const scoreRes = await app.appendScoreToDailyNote("> 🎯 **小驴考试 · 全真模考战绩归档**\n> - **卷面得分**：92 / 100");
    expect(scoreRes.docId).toBe("20261126103000-dailyz1");

    const scoreInsert = calls.find(
      (c) => c.endpoint === "/api/block/insertBlock" && String(c.payload?.data ?? "").includes("全真模考战绩归档"),
    );
    expect(scoreInsert?.payload?.parentID).toBe("20261126103000-dailyz1");
    expect(scoreInsert?.payload?.previousID).toBe("zone-prev-item");

    const scoreAttrsCall = calls.find(
      (c) => c.endpoint === "/api/attr/setBlockAttrs" && c.payload?.id === "inserted-2",
    );
    expect(scoreAttrsCall?.payload?.attrs?.["custom-lv-lifelog"]).toBe("1");
    expect(scoreAttrsCall?.payload?.attrs?.["custom-lv-source"]).toBe("siyuan-exam");
    expect(scoreAttrsCall?.payload?.attrs?.["custom-lv-module"]).toBe("mock-score");
    expect(scoreAttrsCall?.payload?.attrs?.["custom-lifelog-type"]).toBe("模拟考成绩");
    expect(scoreAttrsCall?.payload?.attrs?.["custom-lv-event-id"]).toBeTruthy();
  });

  it("存在区外旧版战报时，不更新区外旧块、保留区外旧块，而在折叠区内新建带完整 LifeLog 属性的战报", async () => {
    const calls: { endpoint: string; payload: any }[] = [];
    const now = new Date(2026, 10, 26, 11, 0).getTime();
    let inZoneCreated = false;

    const transport: KernelTransport = {
      post: async (endpoint, payload: any) => {
        calls.push({ endpoint, payload });
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-daily", name: "我的笔记", closed: false }] } };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "20261126110000-dailyl1" } };
        }
        if (endpoint === "/api/block/getChildBlocks") {
          const children = [
            {
              id: "old-outside-report",
              type: "s",
              content: "旧版区外战报",
              ial: '{: id="old-outside-report" custom-exam-report="1" custom-exam-report-date="2026-11-26" custom-exam-bank="bank-legacy"}',
            },
            {
              id: "zone-h4",
              type: "h",
              subtype: "h4",
              content: "🐴 小驴记录",
              ial: '{: id="zone-h4" custom-lv-diary-zone="1" fold="1"}',
            },
            { id: "zone-other-item", type: "p", content: "已有其他记录" },
            ...(inZoneCreated
              ? [
                  {
                    id: "in-zone-report-1",
                    type: "s",
                    content: "区内新战报",
                    ial: '{: id="in-zone-report-1" custom-exam-report="1" custom-exam-report-date="2026-11-26" custom-exam-bank="bank-legacy"}',
                  },
                ]
              : []),
            { id: "manual-tail", type: "h", subtype: "h2", content: "用户后续章节" },
          ];
          return { code: 0, msg: "", data: children };
        }
        if (endpoint === "/api/attr/getBlockAttrs") {
          return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        }
        if (endpoint === "/api/query/sql") {
          const stmt = String(payload?.stmt ?? "");
          if (!stmt.includes("custom-exam-report-date")) {
            return { code: 0, msg: "", data: [] };
          }
          return {
            code: 0,
            msg: "",
            data: inZoneCreated
              ? [{ id: "old-outside-report" }, { id: "in-zone-report-1" }]
              : [{ id: "old-outside-report" }],
          };
        }
        if (endpoint === "/api/block/insertBlock") {
          inZoneCreated = true;
          return { code: 0, msg: "", data: [{ doOperations: [{ id: "in-zone-report-1" }] }] };
        }
        if (endpoint === "/api/block/updateBlock") {
          return { code: 0, msg: "", data: null };
        }
        if (endpoint === "/api/attr/setBlockAttrs") {
          return { code: 0, msg: "", data: null };
        }
        return { code: 0, msg: "", data: null };
      },
    };

    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);
    const app = new ExamApp({ client, bridge, storage: new MemoryStorage(), now: () => now });
    app.kernelOnline = true;
    app.listBanks = () => [{ id: "bank-legacy", name: "旧版题库", createdAt: now }];
    await app.attempts.load("test-device");
    app.attempts.append({ qid: "q-1", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });

    // 1. 仅有区外旧块时：不 update/delete 区外旧块，而在折叠区内新建战报并写入完整 LifeLog 属性
    const docId = await app.writeDailyReport("bank-legacy", "旧版题库");
    expect(docId).toBe("20261126110000-dailyl1");

    const updateOutsideCalls = calls.filter(
      (c) => c.endpoint === "/api/block/updateBlock" && c.payload?.id === "old-outside-report",
    );
    expect(updateOutsideCalls).toHaveLength(0);
    const deleteCalls = calls.filter(
      (c) => c.endpoint === "/api/block/deleteBlock" || c.endpoint === "/api/block/removeBlock",
    );
    expect(deleteCalls).toHaveLength(0);

    const insertCall = calls.find((c) => c.endpoint === "/api/block/insertBlock");
    expect(insertCall?.payload?.parentID).toBe("20261126110000-dailyl1");
    expect(insertCall?.payload?.previousID).toBe("zone-other-item");

    const attrsCall = calls.find(
      (c) => c.endpoint === "/api/attr/setBlockAttrs" && c.payload?.id === "in-zone-report-1",
    );
    expect(attrsCall?.payload?.attrs?.["custom-lv-lifelog"]).toBe("1");
    expect(attrsCall?.payload?.attrs?.["custom-lv-source"]).toBe("siyuan-exam");
    expect(attrsCall?.payload?.attrs?.["custom-lv-module"]).toBe("daily-report");
    expect(attrsCall?.payload?.attrs?.["custom-exam-report"]).toBe("1");
    expect(attrsCall?.payload?.attrs?.["custom-exam-report-date"]).toBe("2026-11-26");
    expect(attrsCall?.payload?.attrs?.["custom-exam-bank"]).toBe("bank-legacy");

    // 2. 重启新实例后同时存在区外旧块与区内块：仅原地更新区内块 in-zone-report-1，绝不碰 old-outside-report
    calls.length = 0;
    const appRestarted = new ExamApp({ client, bridge, storage: new MemoryStorage(), now: () => now });
    appRestarted.kernelOnline = true;
    appRestarted.listBanks = () => [{ id: "bank-legacy", name: "旧版题库", createdAt: now }];
    await appRestarted.attempts.load("test-device");
    await appRestarted.writeDailyReport("bank-legacy", "旧版题库");

    const updatesAfterRestart = calls.filter((c) => c.endpoint === "/api/block/updateBlock");
    expect(updatesAfterRestart).toHaveLength(1);
    expect(updatesAfterRestart[0]?.payload?.id).toBe("in-zone-report-1");
    expect(calls.some((c) => c.endpoint === "/api/block/insertBlock")).toBe(false);
  });

  it("setBlockAttrs 返回失败时不静默吞错（原地更新与区内新建均显式抛出）", async () => {
    const now = new Date(2026, 10, 26, 12, 0).getTime();

    // Case A: 原地更新区内已有战报时 setBlockAttrs 返回 code: -1 -> 不静默吞错、不重复新建
    const callsA: { endpoint: string; payload: any }[] = [];
    const clientA = new KernelApiClient({
      post: async (endpoint, payload: any) => {
        callsA.push({ endpoint, payload });
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-daily", name: "我的笔记", closed: false }] } };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/query/sql") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "20261126120000-dailyea" } };
        }
        if (endpoint === "/api/block/getChildBlocks") {
          return {
            code: 0,
            msg: "",
            data: [
              {
                id: "zone-h4",
                type: "h",
                subtype: "h4",
                content: "🐴 小驴记录",
                ial: '{: id="zone-h4" custom-lv-diary-zone="1" fold="1"}',
              },
              {
                id: "in-zone-existing",
                type: "s",
                content: "已有区内战报",
                ial: '{: id="in-zone-existing" custom-exam-report="1" custom-exam-report-date="2026-11-26" custom-exam-bank="bank-err"}',
              },
            ],
          };
        }
        if (endpoint === "/api/attr/getBlockAttrs") {
          return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        }
        if (endpoint === "/api/block/updateBlock") {
          return { code: 0, msg: "", data: null };
        }
        if (endpoint === "/api/attr/setBlockAttrs") {
          return { code: -1, msg: "attr write denied", data: null };
        }
        return { code: 0, msg: "", data: null };
      },
    });
    const appA = new ExamApp({ client: clientA, bridge: new HostBridge(clientA), storage: new MemoryStorage(), now: () => now });
    appA.kernelOnline = true;
    appA.listBanks = () => [{ id: "bank-err", name: "报错库A", createdAt: now }];
    await appA.attempts.load("test-device");

    await expect(appA.writeDailyReport("bank-err", "报错库A")).rejects.toThrow(/attr write denied/);
    expect(callsA.some((c) => c.endpoint === "/api/block/updateBlock" && c.payload?.id === "in-zone-existing")).toBe(true);
    expect(callsA.some((c) => c.endpoint === "/api/block/insertBlock")).toBe(false);

    // Case B: 区内新建战报时 setBlockAttrs 返回失败 -> 同样不静默吞错
    const clientB = new KernelApiClient({
      post: async (endpoint) => {
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-daily", name: "我的笔记", closed: false }] } };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/query/sql") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "20261126120000-dailyeb" } };
        }
        if (endpoint === "/api/block/getChildBlocks") {
          return {
            code: 0,
            msg: "",
            data: [
              {
                id: "zone-h4",
                type: "h",
                subtype: "h4",
                content: "🐴 小驴记录",
                ial: '{: id="zone-h4" custom-lv-diary-zone="1" fold="1"}',
              },
            ],
          };
        }
        if (endpoint === "/api/attr/getBlockAttrs") {
          return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        }
        if (endpoint === "/api/block/insertBlock") {
          return { code: 0, msg: "", data: [{ doOperations: [{ id: "new-in-zone-err" }] }] };
        }
        if (endpoint === "/api/attr/setBlockAttrs") {
          return { code: -1, msg: "lifelog attrs write failed", data: null };
        }
        return { code: 0, msg: "", data: null };
      },
    });
    const appB = new ExamApp({ client: clientB, bridge: new HostBridge(clientB), storage: new MemoryStorage(), now: () => now });
    appB.kernelOnline = true;
    appB.listBanks = () => [{ id: "bank-err-b", name: "报错库B", createdAt: now }];
    await appB.attempts.load("test-device");

    await expect(appB.writeDailyReport("bank-err-b", "报错库B")).rejects.toThrow(/lifelog attrs write failed/);
  });

  it("getChildBlocks 瞬时读失败（非零返回码或抛错）时显式中止，绝不误判无战报而 insertBlock 生成重复战报", async () => {
    const now = new Date(2026, 10, 26, 14, 0).getTime();
    const calls: { endpoint: string; payload: any }[] = [];
    let getChildBlocksAttempt = 0;

    const transport: KernelTransport = {
      post: async (endpoint, payload: any) => {
        calls.push({ endpoint, payload });
        if (endpoint === "/api/notebook/lsNotebooks") {
          return { code: 0, msg: "", data: { notebooks: [{ id: "nb-daily", name: "我的笔记", closed: false }] } };
        }
        if (endpoint === "/api/notebook/getNotebookConf") {
          return { code: 0, msg: "", data: { name: "我的笔记", conf: { dailyNoteSavePath: "/daily/{{now | date \"2006-01-02\"}}" } } };
        }
        if (endpoint === "/api/filetree/getIDsByHPath") {
          return { code: 0, msg: "", data: [] };
        }
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "20261126140000-dailytr" } };
        }
        if (endpoint === "/api/block/getChildBlocks") {
          getChildBlocksAttempt += 1;
          if (getChildBlocksAttempt === 1) {
            return { code: -1, msg: "transient getChildBlocks failure", data: null };
          }
          if (getChildBlocksAttempt === 2) {
            throw new Error("network timeout on getChildBlocks");
          }
          return {
            code: 0,
            msg: "",
            data: [
              {
                id: "zone-h4",
                type: "h",
                subtype: "h4",
                content: "🐴 小驴记录",
                ial: '{: id="zone-h4" custom-lv-diary-zone="1" fold="1"}',
              },
              {
                id: "first-report",
                type: "s",
                content: "已有首次战报",
                ial: '{: id="first-report" custom-exam-report="1" custom-exam-report-date="2026-11-26" custom-exam-bank="bank-transient"}',
              },
            ],
          };
        }
        if (endpoint === "/api/attr/getBlockAttrs") {
          return { code: 0, msg: "", data: { "custom-lv-diary-zone": "1", fold: "1" } };
        }
        if (endpoint === "/api/block/insertBlock") {
          return { code: 0, msg: "", data: [{ doOperations: [{ id: "duplicate-report-should-never-exist" }] }] };
        }
        if (endpoint === "/api/block/updateBlock") {
          return { code: 0, msg: "", data: null };
        }
        if (endpoint === "/api/attr/setBlockAttrs") {
          return { code: 0, msg: "", data: null };
        }
        if (endpoint === "/api/query/sql") {
          const stmt = String(payload?.stmt ?? "");
          if (!stmt.includes("custom-exam-report-date")) {
            return { code: 0, msg: "", data: [] };
          }
          return { code: 0, msg: "", data: [{ id: "first-report" }] };
        }
        return { code: 0, msg: "", data: null };
      },
    };

    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);
    const app = new ExamApp({ client, bridge, storage: new MemoryStorage(), now: () => now });
    app.kernelOnline = true;
    app.listBanks = () => [{ id: "bank-transient", name: "瞬时读失败库", createdAt: now }];
    await app.attempts.load("test-device");
    app.attempts.append({ qid: "q-1", kind: "practice", mode: "quick", verdict: "correct", myAnswer: "A", sessionId: "s" });

    // 1. 第一次 getChildBlocks 返回 code: -1 -> 必须显式抛错、0 次 insertBlock、0 次 updateBlock
    await expect(app.dataTransfer.writeDailyReport("bank-transient", "瞬时读失败库")).rejects.toThrow(
      /DIARY-ZONE-API.*transient getChildBlocks failure/,
    );
    expect(calls.filter((c) => c.endpoint === "/api/block/insertBlock")).toHaveLength(0);
    expect(calls.filter((c) => c.endpoint === "/api/block/appendBlock")).toHaveLength(0);
    expect(calls.filter((c) => c.endpoint === "/api/block/updateBlock")).toHaveLength(0);

    // 2. 第二次 getChildBlocks 抛异常 -> 同样显式抛错、0 次 insertBlock
    await expect(app.dataTransfer.writeDailyReport("bank-transient", "瞬时读失败库")).rejects.toThrow(
      /network timeout on getChildBlocks/,
    );
    expect(calls.filter((c) => c.endpoint === "/api/block/insertBlock")).toHaveLength(0);
    expect(calls.filter((c) => c.endpoint === "/api/block/appendBlock")).toHaveLength(0);

    // 3. 第三次读恢复成功 -> 识别区内已有 first-report 并原地 updateBlock，全程 0 次 insertBlock 无重复战报
    const docId = await app.dataTransfer.writeDailyReport("bank-transient", "瞬时读失败库");
    expect(docId).toBe("20261126140000-dailytr");
    expect(calls.filter((c) => c.endpoint === "/api/block/insertBlock")).toHaveLength(0);
    expect(calls.filter((c) => c.endpoint === "/api/block/appendBlock")).toHaveLength(0);
    const updateCalls = calls.filter((c) => c.endpoint === "/api/block/updateBlock");
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]?.payload?.id).toBe("first-report");
  });
});
