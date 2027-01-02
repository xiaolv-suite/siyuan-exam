import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { BankInfo } from "@/domain/bankService";
import type { AttemptEvent, Question } from "@/core/types";
import {
  fetchBanksMetricsBatch,
  filterAndSortBanks,
  loadBankRecentMap,
  loadBankSortMode,
  loadBankViewMode,
  loadPinnedBankIds,
  recordBankRecentUse,
  saveBankSortMode,
  saveBankViewMode,
  summarizeBankMetrics,
  togglePinnedBankId,
  type BankMetrics,
} from "@/ui/practice/services/bankStatsService";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    readLocal: (k: string) => store.get(k) ?? null,
    writeLocal: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe("小驴考试 · 全页题库管理中心、13→6 导航瘦身与诚实边界回归", () => {
  const root = process.cwd();

  it("1. Rail.svelte 收束为 6 项主导航（今日/题库/错题本/出题工作台/模考/复盘）与 4 项快捷行动", () => {
    const railSrc = readFileSync(join(root, "src/ui/shared/Rail.svelte"), "utf8");

    // 6 大主导航目标
    expect(railSrc).toContain('target: "today"');
    expect(railSrc).toContain('target: "bank"');
    expect(railSrc).toContain('target: "wrong"');
    expect(railSrc).toContain('target: "create"');
    expect(railSrc).toContain('target: "mock"');
    expect(railSrc).toContain('target: "report"');
    // 集市从左侧主导航移至题库管理右上角
    expect(railSrc).not.toContain('target: "marketplace" as const, icon: "sparkles"');

    // 默认点「题库」路由至全页 banks 视图而非 browse
    expect(railSrc).toContain('target === "bank" ? "banks"');

    // 快捷行动仅保留 4 项高频直达
    expect(railSrc).toContain('runQuickAction("drill")');
    expect(railSrc).toContain('runQuickAction("create")');
    expect(railSrc).toContain('runQuickAction("wrong")');
    expect(railSrc).toContain('runQuickAction("mock")');
    expect(railSrc).not.toContain('runQuickAction("siyuan")');
    expect(railSrc).not.toContain('runQuickAction("import")');
    expect(railSrc).not.toContain('runQuickAction("ai")');
  });

  it("2. PracticeTab / MockTab / ReportTab / TopBar 路由对齐：点题库进 banks，选库后切入 browse，无重复浏览", () => {
    const practiceSrc = readFileSync(join(root, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const topBarSrc = readFileSync(join(root, "src/ui/practice/PracticeTopBar.svelte"), "utf8");
    const mockSrc = readFileSync(join(root, "src/ui/mock/MockTab.svelte"), "utf8");
    const reportSrc = readFileSync(join(root, "src/ui/report/ReportTab.svelte"), "utf8");
    const browseSrc = readFileSync(join(root, "src/ui/practice/BrowseStudioView.svelte"), "utf8");

    // BankGalleryModal 已升级为全页 BankManagerView
    expect(existsSync(join(root, "src/ui/practice/BankGalleryModal.svelte"))).toBe(false);
    expect(existsSync(join(root, "src/ui/practice/BankManagerView.svelte"))).toBe(true);
    expect(practiceSrc).toContain('chunkName="bank-manager"');
    expect(readFileSync(join(root, "src/chunks/BankManagerHost.svelte"), "utf8")).toContain('import BankManagerView from "@/ui/practice/BankManagerView.svelte"');
    expect(practiceSrc).toContain('{:else if view === "banks"}');
    expect(practiceSrc).not.toContain("BankGalleryModal");

    // 左侧 railItems 为空，不再重复平铺「浏览」及 5 个出题入口
    expect(practiceSrc).toContain("const railItems: Array<");
    expect(practiceSrc).toContain("> = [];");

    // 选库后自动激活并切换 browse
    expect(practiceSrc).toContain("onenterBank: async (id) => {");
    expect(practiceSrc).toContain('switchView("browse")');
    expect(browseSrc).toContain("返回题库管理");

    // TopBar 保留快捷切库下拉框，题库管理按钮直达 banks，无冗余集市按钮
    expect(topBarSrc).toContain("bind:value={activeBankId}");
    expect(topBarSrc).toContain("onopenBankHub");
    expect(topBarSrc).not.toContain("onopenMarketplace");

    // MockTab & ReportTab 导航对齐
    expect(mockSrc).toContain('target === "bank" ? "banks"');
    expect(reportSrc).toContain('target === "bank" ? "banks"');
    expect(reportSrc).toContain('target === "wrong"');

    // 复盘报告零作答不再弹窗拦路
    expect(practiceSrc).not.toContain("学情复盘报告使用说明");
  });

  it("3. BankManagerView.svelte 扁平轻盈契约：网格/清单切换、置顶排序、折叠示例、无全家桶横幅与裸露 ID", () => {
    const bmSrc = readFileSync(join(root, "src/ui/practice/BankManagerView.svelte"), "utf8");

    expect(bmSrc).toContain("卡片网格");
    expect(bmSrc).toContain("紧凑清单");
    expect(bmSrc).toContain("置顶题库");
    expect(bmSrc).toContain("最近使用");
    expect(bmSrc).toContain("题量最多");
    expect(bmSrc).toContain("按名称");
    expect(bmSrc).toContain("新建题库");
    expect(bmSrc).toContain("导入题目");
    expect(bmSrc).toContain("题库集市");
    expect(bmSrc).toContain("从列表移出（不删原笔记）");
    expect(bmSrc).toContain("内置示例题库（新手体验用，不占用上方主列表）");
    expect(bmSrc).toContain("未统计");

    // 禁止出现全家桶状态横幅与直接平铺的 ID: {b.id}
    expect(bmSrc).not.toContain("lvEcosystem");
    expect(bmSrc).not.toContain("lv-ecosystem-badge");
    expect(bmSrc).not.toContain("ID: {b.id}");
    // 禁止禁用 CSS 特性
    expect(bmSrc).not.toContain(":has(");
    expect(bmSrc).not.toContain(":root");
  });

  it("4. bankStatsService：置顶持久化、最近使用、分类过滤与多维排序", () => {
    const { readLocal, writeLocal } = createMemoryStorage();
    const banks: BankInfo[] = [
      { id: "b1", name: "雅思核心词汇", createdAt: 100, category: "language" },
      { id: "b2", name: "教师资格证", createdAt: 200, category: "certificate" },
      { id: "b3", name: "高等数学", createdAt: 300, category: "higher" },
      { id: "b4", name: "通识常识", createdAt: 400, category: "general" },
    ];
    const metrics: Record<string, BankMetrics> = {
      b1: { status: "ready", total: 120, due: 4, wrong: 2, updatedAt: 1 },
      b2: { status: "ready", total: 350, due: 10, wrong: 5, updatedAt: 1 },
      b3: { status: "ready", total: 80, due: 0, wrong: 0, updatedAt: 1 },
      b4: { status: "ready", total: 20, due: 1, wrong: 1, updatedAt: 1 },
    };

    // 置顶与最近使用持久化
    const pinned = togglePinnedBankId([], "b1", writeLocal);
    expect(loadPinnedBankIds(readLocal)).toEqual(["b1"]);
    const recent = recordBankRecentUse({}, "b4", 9999, writeLocal);
    expect(loadBankRecentMap(readLocal)).toEqual({ b4: 9999 });

    saveBankViewMode(writeLocal, "list");
    expect(loadBankViewMode(readLocal)).toBe("list");
    saveBankSortMode(writeLocal, "count");
    expect(loadBankSortMode(readLocal)).toBe("count");

    // 按题量排序（置顶 b1 始终最前，其次 b2=350, b3=80, b4=20）
    const byCount = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "",
      sortBy: "count",
      pinnedIds: pinned,
      recentMap: recent,
      activeBankId: "b3",
    });
    expect(byCount.map((b) => b.id)).toEqual(["b1", "b2", "b3", "b4"]);

    // 按最近使用排序（置顶 b1 最前，其次刚使用的 b4）
    const byRecent = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "",
      sortBy: "recent",
      pinnedIds: pinned,
      recentMap: recent,
      activeBankId: "b3",
    });
    expect(byRecent[0].id).toBe("b1");
    expect(byRecent[1].id).toBe("b4");

    // 按分类筛选（exam 涵盖 exam & certificate）
    const examOnly = filterAndSortBanks(banks, metrics, {
      category: "exam",
      keyword: "",
      sortBy: "name",
      pinnedIds: [],
      recentMap: {},
    });
    expect(examOnly.map((b) => b.id)).toEqual(["b2"]);

    // 关键词过滤
    const searchRes = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "高数".slice(0, 1), // "高" matches 高等数学
      sortBy: "name",
      pinnedIds: [],
      recentMap: {},
    });
    expect(searchRes.map((b) => b.id)).toEqual(["b3"]);
  });

  it("5. fetchBanksMetricsBatch：并发限流、只读查卡组、缓存复用与单库失败诚实降级", async () => {
    const banks: BankInfo[] = Array.from({ length: 10 }, (_, i) => ({
      id: `bank-${i}`,
      name: `题库 ${i}`,
      createdAt: 1000 + i,
    }));

    let inFlight = 0;
    let maxInFlight = 0;
    const listQuestions = vi.fn(async (bankId: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 8));
      inFlight--;
      if (bankId === "bank-3") {
        throw new Error("read timeout");
      }
      const idx = Number(bankId.split("-")[1]);
      return Array.from({ length: idx + 1 }, (_, qIdx) => ({
        id: `${bankId}-q${qIdx}`,
        type: "single",
        stem: "stem",
        answer: "A",
        blockId: `blk-${bankId}-${qIdx}`,
      })) as unknown as Array<Question & { blockId?: string }>;
    });

    const getRiffDecks = vi.fn(async () => [{ id: "deck-2", name: "小驴考试/题库 2" }]);
    const getDueCards = vi.fn(async () => [{ blockID: "blk-bank-2-0" }, { blockID: "blk-bank-2-1" }]);

    const app = {
      kernelOnline: true,
      listQuestions,
      wrongItems: () => [{ qid: "bank-5-q0" }, { qid: "bank-5-q1" }],
      attempts: {
        all: () => [] as AttemptEvent[],
      },
      bridge: {
        getRiffDecks,
        getDueCards,
      },
    };

    const metrics = await fetchBanksMetricsBatch(app, banks, {
      concurrency: 3,
      now: () => 100_000,
    });

    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(getRiffDecks).toHaveBeenCalledTimes(1);
    expect(metrics["bank-2"]).toMatchObject({ status: "ready", total: 3, due: 2, wrong: 0 });
    expect(metrics["bank-5"]).toMatchObject({ status: "ready", total: 6, due: 2, wrong: 2 });
    // 失败库诚实标记 error 与 null
    expect(metrics["bank-3"]).toMatchObject({ status: "error", total: null, due: null, wrong: null });

    const summary = summarizeBankMetrics(banks, metrics);
    expect(summary.bankCount).toBe(10);
    expect(summary.countedBanks).toBe(9);
    expect(summary.hasUncounted).toBe(true);
    expect(summary.totalWrong).toBe(2);

    // TTL 内走缓存，不再重复拉取正常库
    listQuestions.mockClear();
    await fetchBanksMetricsBatch(app, banks, {
      existingMetrics: metrics,
      cacheTtlMs: 20_000,
      now: () => 105_000,
    });
    // 仅重试上次 error 的 bank-3
    expect(listQuestions).toHaveBeenCalledTimes(1);
    expect(listQuestions).toHaveBeenCalledWith("bank-3");
  });

  it("6. 诚实边界与文案清晰化：AI 密钥前提、集市离线/联网区分、移出不删原笔记与快照文案", () => {
    const aiSrc = readFileSync(join(root, "src/ui/practice/AiStudioView.svelte"), "utf8");
    const mktStudioSrc = readFileSync(join(root, "src/ui/practice/MarketplaceStudioView.svelte"), "utf8");
    const mktModalSrc = readFileSync(join(root, "src/ui/practice/MarketplaceModal.svelte"), "utf8");
    const zh = JSON.parse(readFileSync(join(root, "public/i18n/zh_CN.json"), "utf8"));
    const en = JSON.parse(readFileSync(join(root, "public/i18n/en.json"), "utf8"));

    expect(aiSrc).toContain("aiKeyConfigured");
    expect(aiSrc).toContain("打开插件设置");
    expect(aiSrc).toContain("尚未配置模型 API 密钥");

    expect(mktStudioSrc).toContain("内置精选（离线立即可用）");
    expect(mktStudioSrc).toContain("自定义网络订阅");
    expect(mktModalSrc).toContain("内置精选（离线立即可用）");

    expect(zh["bank.removeConfirm"]).toContain("不删除思源原笔记与文档");
    expect(zh["bank.removed"]).toContain("原笔记完整保留");
    expect(zh["bank.syncToDoc"]).toContain("静态快照");
    expect(zh["report.noAttemptsDesc"]).toContain("完成一次练习或模考后自动生成");
    expect(en["bank.removeConfirm"]).toContain("original SiYuan notes and documents are preserved");
  });
});
