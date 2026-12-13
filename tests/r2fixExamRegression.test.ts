/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("siyuan", () => {
  class MockDialog {
    element: HTMLElement;
    options: any;
    constructor(options: any) {
      this.options = options;
      this.element = document.createElement("div");
      document.body.appendChild(this.element);
    }
    destroy() {
      this.element.remove();
    }
  }

  class MockPlugin {
    name = "siyuan-exam";
    data: any = {};
    eventBus = { on: vi.fn(), off: vi.fn() };
    protyleSlash: any[] = [];
    addIcons = vi.fn();
    addTopBar = vi.fn().mockReturnValue({ remove: vi.fn() });
    addCommand = vi.fn();
    addTab = vi.fn();
    getOpenedTab = vi.fn().mockReturnValue([]);
    loadData = vi.fn().mockResolvedValue({});
    saveData = vi.fn().mockResolvedValue(null);
  }

  class MockSetting {
    items: any[] = [];
    constructor(readonly options?: any) {}
    addItem(item: any) {
      this.items.push(item);
    }
    open = vi.fn();
  }

  return {
    Plugin: MockPlugin,
    Dialog: MockDialog,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (h: string) => h,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn().mockResolvedValue({ code: 0 }),
  };
});
import { BankDomainService } from "../src/domain/bankService";
import { StorageGateway } from "../src/storage/storageGateway";
import type { IHostBridge } from "../src/bridge/hostBridge";
import type { StorageAdapter } from "../src/core/attemptLog";
import { MemoryStorage } from "../src/core/attemptLog";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { ExamApp } from "../src/app";
import { exportBankPackageZip } from "../src/ui/practice/services/bankImportService";
import { MockSession, type Blueprint } from "../src/core/mock";
import { calculateItemScore } from "../src/core/scoringPolicy";
import type { Question } from "../src/core/types";
import {
  PROTYLE_SLASH_CONVERT_ID,
  registerProtyleSlash,
  unregisterProtyleSlash,
} from "../src/bootstrap/commandRegistrars";
import LvExamPlugin from "../src/index";

const ROOT = resolve(import.meta.dirname, "..");

function createMockStorage(): StorageAdapter {
  const map = new Map<string, any>();
  return {
    async load(key: string) {
      return map.get(key);
    },
    async save(key: string, value: any) {
      map.set(key, value);
    },
  };
}

describe("R2 四项缺陷修复回归套件 (r2fix-exam)", () => {
  describe("1. [P1] 统一小驴空间子目录题库安全导出 & 非「题库/」前缀含题库包导入登记", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("统一空间子目录题库 (bank-* + notebookId + rootHPath) 导出走文档子树 exportSY，绝不调用宿主 exportNotebookSy", async () => {
      const storageGateway = new StorageGateway(createMockStorage());
      const exportNotebookSy = vi.fn().mockResolvedValue({ zipPath: "/export/should-not-happen.sy.zip" });
      const exportDocTreeSy = vi.fn().mockResolvedValue({ zipPath: "/export/R2深度测试库.sy.zip" });
      const docTree = vi.fn().mockResolvedValue({
        docs: [
          { id: "doc-root", title: "R2深度测试库", hpath: "/06-小驴考试/题库中心/R2深度测试库" },
          { id: "doc-home", title: "首页", hpath: "/06-小驴考试/题库中心/R2深度测试库/首页" },
          { id: "doc-sample", title: "示例题", hpath: "/06-小驴考试/题库中心/R2深度测试库/示例题" },
        ],
        headings: [],
      });

      const service = new BankDomainService({
        bridge: {
          exportNotebookSy,
          exportDocTreeSy,
          docTree,
          listNotebooks: vi.fn().mockResolvedValue([]),
          listQuestions: vi.fn().mockResolvedValue([]),
        } as unknown as IHostBridge,
        storage: storageGateway,
        ensureTier2Loaded: async () => {},
        assertStorageWritable: () => {},
        isKernelOnline: () => true,
      });

      service.setBanks([
        {
          id: "bank-7eab1232",
          notebookId: "20261127220024-qwboljg",
          rootHPath: "/06-小驴考试/题库中心/R2深度测试库",
          name: "R2深度测试库",
          createdAt: 1_700_000_000_000,
        },
      ]);

      const res = await service.exportBankSyZip("bank-7eab1232");
      expect(exportNotebookSy).not.toHaveBeenCalled();
      expect(docTree).toHaveBeenCalledWith("20261127220024-qwboljg", "/06-小驴考试/题库中心/R2深度测试库");
      expect(exportDocTreeSy).toHaveBeenCalledWith(["doc-root"]);
      expect(res).toEqual({
        zipPath: "/export/R2深度测试库.sy.zip",
        filename: "R2深度测试库.sy.zip",
      });
    });

    it("统一空间子目录题库无精确根文档时聚合顶层子文档走 exportSYs，并支持 KernelApiClient.exportDocTreeSy 降级 exportMd", async () => {
      const posts: Array<{ endpoint: string; payload: unknown }> = [];
      const transport: KernelTransport = {
        post: async (endpoint, payload) => {
          posts.push({ endpoint, payload });
          if (endpoint === "/api/export/exportSYs") {
            return { code: 0, msg: "", data: { zip: "" } };
          }
          if (endpoint === "/api/export/exportMds") {
            return { code: 0, msg: "", data: { name: "sub", zip: "/export/R2子树.zip" } };
          }
          return { code: 0, msg: "", data: null };
        },
      };
      const client = new KernelApiClient(transport);
      const res = await client.exportDocTreeSy(["doc-a", "doc-b"]);
      expect(res.zipPath).toBe("/export/R2子树.zip");
      expect(posts.map((p) => p.endpoint)).toEqual(["/api/export/exportSYs", "/api/export/exportMds"]);
    });

    it("独立笔记本题库仍维持 /api/export/exportNotebookSY", async () => {
      const storageGateway = new StorageGateway(createMockStorage());
      const exportNotebookSy = vi.fn().mockResolvedValue({ zipPath: "/export/独立题库.sy.zip" });
      const exportDocTreeSy = vi.fn();

      const service = new BankDomainService({
        bridge: { exportNotebookSy, exportDocTreeSy } as unknown as IHostBridge,
        storage: storageGateway,
        ensureTier2Loaded: async () => {},
        assertStorageWritable: () => {},
        isKernelOnline: () => true,
      });
      service.setBanks([{ id: "nb-standalone-1", name: "独立题库", createdAt: 1 }]);

      const res = await service.exportBankSyZip("nb-standalone-1");
      expect(exportNotebookSy).toHaveBeenCalledWith("nb-standalone-1");
      expect(exportDocTreeSy).not.toHaveBeenCalled();
      expect(res.filename).toBe("独立题库.sy.zip");
    });

    it("exportBankPackageZip 对无前导斜杠的 zipPath 自动补齐并触发下载", async () => {
      const clicked = { href: "", download: "", click: vi.fn() };
      vi.stubGlobal("document", { createElement: vi.fn().mockReturnValue(clicked) });
      vi.stubGlobal("window", { location: { origin: "http://127.0.0.1:6806" } });
      const msgs: string[] = [];
      const mockApp = {
        exportBankSyZip: vi.fn().mockResolvedValue({
          zipPath: "export/R2%E6%B5%8B%E8%AF%95.sy.zip",
          filename: "R2测试.sy.zip",
        }),
      } as unknown as ExamApp;

      await exportBankPackageZip(mockApp, "bank-1", (m) => msgs.push(m), false, (k) => k);
      expect(clicked.href).toBe("http://127.0.0.1:6806/export/R2%E6%B5%8B%E8%AF%95.sy.zip");
      expect(clicked.download).toBe("R2测试.sy.zip");
      expect(clicked.click).toHaveBeenCalledTimes(1);
    });

    it("importBankSyZip 放行无「题库/」前缀但含 custom-exam-id 试题块的导入笔记本，且绝不误收普通笔记本或宿主空间", async () => {
      const storage = new MemoryStorage();
      const client = {
        importSyUpload: async () => {},
        listNotebooks: async () => [
          { id: "hub-host-1", name: "🐴 小驴生态" },
          { id: "nb-no-prefix-exam", name: "2026政治冲刺包" },
          { id: "nb-plain-note", name: "日常随笔" },
          { id: "nb-prefixed", name: "题库/传统前缀库" },
        ],
        sql: async (stmt: string) => {
          if (stmt.includes("nb-no-prefix-exam") || stmt.includes("hub-host-1")) {
            return [{ id: "blk-q-1" }];
          }
          return [];
        },
      } as unknown as KernelApiClient;

      const app = new ExamApp({ client, storage, now: () => 1_800_000_000_000 });
      (app as unknown as { banks: any[] }).banks.push({
        id: "bank-existing",
        notebookId: "hub-host-1",
        rootHPath: "/06-小驴考试/题库中心/已有子库",
        name: "已有子库",
        createdAt: 1,
      });

      const res = await app.importBankSyZip(new Blob(["zip"]), "external.sy.zip");
      expect(res.registered).toEqual(["2026政治冲刺包", "题库/传统前缀库"]);
      const names = app.listBanks().map((b) => b.name);
      expect(names).toContain("2026政治冲刺包");
      expect(names).toContain("传统前缀库");
      expect(names).not.toContain("日常随笔");
      expect(names).not.toContain("🐴 小驴生态");
    });
  });

  describe("2. [P1] 模考配置页「标准答题卡」(value='card') 打印选项完整接通", () => {
    it("ExamApp.buildStandardAnswerCard 输出标准填涂答题卡 HTML 而非测试卷", async () => {
      const storage = new MemoryStorage();
      const q1: Question = {
        id: "q-card-1",
        type: "single",
        stem: "测试单选题",
        options: ["A选项", "B选项", "C选项", "D选项"],
        answer: "A",
        hash: "h-card-1",
        origin: "manual",
      };
      const client = {
        sql: async () => [],
        listQuestions: async () => [{ ...q1, blockId: "b1", rootId: "r1", hpath: "/首页" }],
      } as unknown as KernelApiClient;

      const app = new ExamApp({ client, storage });
      (app as unknown as { banks: any[] }).banks.push({ id: "nb-1", name: "模考测试库", createdAt: 1 });

      const html = await app.buildStandardAnswerCard("2026全真模考", "nb-1");
      expect(html).toContain("omr-sheet");
      expect(html).toContain("2026全真模考 · 答题卡");
      expect(html).toContain("bubble-row");
    });

    it("MockTab.svelte printMockByFormat 与下拉状态完整接通 'card' 分支", () => {
      const mockSrc = readFileSync(resolve(ROOT, "src/ui/mock/MockTab.svelte"), "utf8");
      const fnStart = mockSrc.indexOf("async function printMockByFormat");
      const fnEnd = mockSrc.indexOf("async function printMockWrongSheet");
      expect(fnStart).toBeGreaterThan(0);
      expect(fnEnd).toBeGreaterThan(fnStart);
      const fnBody = mockSrc.slice(fnStart, fnEnd);

      // 卷面构建已抽到纯函数（只接收本次所选 questions，保证所选=所印）
      expect(fnBody).toContain("buildMockPaperHtml");
      expect(fnBody).toContain("questions");
      const helperSrc = readFileSync(resolve(ROOT, "src/ui/mock/printMockPaper.ts"), "utf8");
      expect(helperSrc).toContain('case "card"');
      expect(helperSrc).toContain("buildStandardAnswerCardPro");
      expect(mockSrc).toContain("let mockPrintFormat = $state<MockPrintFormat>");
      expect(mockSrc).toContain('<option value="card">');
    });
  });

  describe("3. [P2] 模考简答题自评 >= 0.6 口径统一不再残留错题列表", () => {
    it("MockSession.rateSubjectiveQuestion 在 0.6 / 0.8 记为 correct 且保持按 factor 比例得分与 partial 统计", () => {
      const qShort1: Question = {
        id: "q-short-60",
        type: "short",
        stem: "简答题1",
        options: [],
        answer: "要点A、要点B",
        score: 10,
        hash: "hs1",
        origin: "manual",
      };
      const qShort2: Question = {
        id: "q-short-40",
        type: "short",
        stem: "简答题2",
        options: [],
        answer: "要点C、要点D",
        score: 10,
        hash: "hs2",
        origin: "manual",
      };
      const bp: Blueprint = {
        id: "bp-sub",
        name: "简答统一口径测试",
        durationS: 3600,
        passLine: 60,
        shuffleOptions: false,
        sectionTimed: false,
        sections: [{ name: "简答题", count: 2, scoreEach: 10, source: "mixed", types: ["short"] }],
      };
      const session = new MockSession(
        bp,
        [qShort1, qShort2],
        {
          sectionOf: new Map([
            [qShort1.id, "简答题"],
            [qShort2.id, "简答题"],
          ]),
          scoreOf: new Map([
            [qShort1.id, 10],
            [qShort2.id, 10],
          ]),
        },
        1000,
      );

      session.setAnswer(qShort1.id, "要点A", 2000);
      session.setAnswer(qShort2.id, "模糊作答", 3000);
      session.submit(4000);

      // 自评 60% (0.6) 与 80% (0.8) -> 均应记为 correct（不再滞留 wrongList）
      session.rateSubjectiveQuestion(qShort1.id, 0.6);
      expect(session.answers.get(qShort1.id)?.verdict).toBe("correct");
      expect(session.answers.get(qShort1.id)?.factor).toBe(0.6);

      session.rateSubjectiveQuestion(qShort1.id, 0.8);
      expect(session.answers.get(qShort1.id)?.verdict).toBe("correct");

      // 自评 40% (0.4) -> 仍为 wrong（保留在 wrongList 中）
      session.rateSubjectiveQuestion(qShort2.id, 0.4);
      expect(session.answers.get(qShort2.id)?.verdict).toBe("wrong");

      const wrongIds = [...session.answers.values()].filter((a) => a.verdict === "wrong").map((a) => a.qid);
      expect(wrongIds).toEqual([qShort2.id]);

      const score = session.score();
      expect(score.total).toBe(12); // 10 * 0.8 + 10 * 0.4 = 12
      expect(score.sections[0].partial).toBe(2);
      expect(score.sections[0].correct).toBe(0);

      // penalty 模式下 correct + factor 0.6 仍按 0.6 计分，不倒扣且不虚高为满分
      expect(
        calculateItemScore(
          { scoreEach: 10, verdict: "correct", type: "short", factor: 0.6 },
          { v: 1, kind: "penalty", penaltyRatio: 0.5 },
        ),
      ).toBe(6);
    });
  });

  describe("4. [P2] LvExamPlugin 热重载不重复推入 protyleSlash", () => {
    let plugin: LvExamPlugin;

    beforeEach(() => {
      plugin = new LvExamPlugin();
      (plugin as any).i18n = {
        "slash.convertToQuestion": "转为小驴试题（录入题库）",
        "tab.practice": "练习台",
        "tab.mock": "模拟考试",
        "tab.report": "备考战报",
      };
      (plugin as any).name = "siyuan-exam";
      (plugin as any).addIcons = () => {};
      (plugin as any).addTopBar = () => ({ remove() {} });
      (plugin as any).addCommand = () => {};
      (plugin as any).addTab = () => ({});
      (plugin as any).eventBus = { on: () => {}, off: () => {} };
      (plugin as any).loadData = async () => null;
      (plugin as any).saveData = async () => {};
    });

    it("registerProtyleSlash 重复注册按 id 去重，unregisterProtyleSlash 干净移除", () => {
      registerProtyleSlash(plugin as any);
      registerProtyleSlash(plugin as any);
      expect(plugin.protyleSlash.filter((x) => x.id === PROTYLE_SLASH_CONVERT_ID)).toHaveLength(1);

      unregisterProtyleSlash(plugin as any);
      expect(plugin.protyleSlash.filter((x) => x.id === PROTYLE_SLASH_CONVERT_ID)).toHaveLength(0);
    });

    it("真实 LvExamPlugin onload -> onunload -> onload 后 protyleSlash 保持 length === 1", async () => {
      await plugin.onload();
      expect(plugin.protyleSlash.filter((x) => x.id === PROTYLE_SLASH_CONVERT_ID)).toHaveLength(1);

      await plugin.onunload();
      expect(plugin.protyleSlash.filter((x) => x.id === PROTYLE_SLASH_CONVERT_ID)).toHaveLength(0);

      await plugin.onload();
      expect(plugin.protyleSlash.filter((x) => x.id === PROTYLE_SLASH_CONVERT_ID)).toHaveLength(1);
      expect(plugin.protyleSlash).toHaveLength(1);

      await plugin.onunload();
    });
  });
});
