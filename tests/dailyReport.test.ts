import { describe, expect, it, vi } from "vitest";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { HostBridge } from "../src/bridge/hostBridge";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";

describe("今日战报", () => {
  it("只统计当前库本地今日作答，并保留跨日错题的消灭状态", async () => {
    let now = new Date(2026, 9, 10, 23, 58).getTime();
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
        if (endpoint === "/api/filetree/createDailyNote") {
          return { code: 0, msg: "", data: { id: "daily-doc-zone" } };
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
    expect(reportDocId).toBe("daily-doc-zone");

    const reportInsert = calls.find(
      (c) => c.endpoint === "/api/block/insertBlock" && String(c.payload?.data ?? "").includes("今日备考战报"),
    );
    expect(reportInsert?.payload?.parentID).toBe("daily-doc-zone");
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
    expect(scoreRes.docId).toBe("daily-doc-zone");

    const scoreInsert = calls.find(
      (c) => c.endpoint === "/api/block/insertBlock" && String(c.payload?.data ?? "").includes("全真模考战绩归档"),
    );
    expect(scoreInsert?.payload?.parentID).toBe("daily-doc-zone");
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
});
