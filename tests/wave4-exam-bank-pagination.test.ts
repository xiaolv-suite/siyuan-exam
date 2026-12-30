import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BankInfo } from "@/domain/bankService";
import type { AttemptEvent, Question } from "@/core/types";
import {
  computePageSlice,
  computeVirtualWindow,
  createBoundedLruCache,
  normalizePageSize,
} from "@/core/listWindow";
import {
  BANK_PAGE_SIZE_OPTIONS,
  DEFAULT_BANK_PAGE_SIZE,
  fetchBanksMetricsBatch,
  filterAndSortBanks,
  loadBankPageSize,
  saveBankPageSize,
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

function makeSyntheticBanks(count: number): {
  banks: BankInfo[];
  metrics: Record<string, BankMetrics>;
  recentMap: Record<string, number>;
} {
  const categories: Array<BankInfo["category"]> = ["exam", "higher", "language", "teaching", "general"];
  const banks: BankInfo[] = [];
  const metrics: Record<string, BankMetrics> = {};
  const recentMap: Record<string, number> = {};

  for (let i = 0; i < count; i++) {
    const id = `bank-${String(i).padStart(4, "0")}`;
    banks.push({
      id,
      name: `${i % 3 === 0 ? "公考" : i % 3 === 1 ? "英语" : "数理"}题库-${String(i).padStart(4, "0")}`,
      createdAt: 1_700_000_000_000 + i * 1000,
      category: categories[i % categories.length],
    });
    metrics[id] = {
      status: "ready",
      total: (i * 17) % 1500,
      due: i % 40,
      wrong: i % 15,
      updatedAt: 1_700_000_500_000,
    };
    if (i % 5 === 0) {
      recentMap[id] = 1_700_001_000_000 + i * 100;
    }
  }
  return { banks, metrics, recentMap };
}

describe("T-W4-05：siyuan-exam BankManagerView 与千题浏览分页/虚拟列表性能优化", () => {
  const root = process.cwd();

  it("1. listWindow 纯函数分页边界：空数组、越界页码夹取与非法 pageSize 回退", () => {
    const empty = computePageSlice<number>([], 3, 24);
    expect(empty).toEqual({
      items: [],
      page: 1,
      pageSize: 24,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      hasPrev: false,
      hasNext: false,
    });

    const items = Array.from({ length: 100 }, (_, i) => i + 1);
    const p1 = computePageSlice(items, -5, 24);
    expect(p1.page).toBe(1);
    expect(p1.totalPages).toBe(5);
    expect(p1.startIndex).toBe(1);
    expect(p1.endIndex).toBe(24);
    expect(p1.items.length).toBe(24);
    expect(p1.hasPrev).toBe(false);
    expect(p1.hasNext).toBe(true);

    const last = computePageSlice(items, 999, 24);
    expect(last.page).toBe(5);
    expect(last.startIndex).toBe(97);
    expect(last.endIndex).toBe(100);
    expect(last.items).toEqual([97, 98, 99, 100]);
    expect(last.hasPrev).toBe(true);
    expect(last.hasNext).toBe(false);

    expect(normalizePageSize("48", BANK_PAGE_SIZE_OPTIONS, DEFAULT_BANK_PAGE_SIZE)).toBe(48);
    expect(normalizePageSize("999", BANK_PAGE_SIZE_OPTIONS, DEFAULT_BANK_PAGE_SIZE)).toBe(24);
    expect(normalizePageSize(null, BANK_PAGE_SIZE_OPTIONS, DEFAULT_BANK_PAGE_SIZE)).toBe(24);
  });

  it("2. listWindow 虚拟滚动窗口：首/中/尾位置精确切片且上下占位高度严格守恒", () => {
    const emptyWin = computeVirtualWindow({
      totalItems: 0,
      scrollTop: 500,
      viewportHeight: 560,
      itemHeight: 64,
      overscan: 6,
    });
    expect(emptyWin.visibleCount).toBe(0);
    expect(emptyWin.totalHeight).toBe(0);

    const totalItems = 1200;
    const itemHeight = 64;
    const viewportHeight = 560;
    const overscan = 6;

    for (const scrollTop of [0, 3200, 38400, 999999]) {
      const win = computeVirtualWindow({
        totalItems,
        scrollTop,
        viewportHeight,
        itemHeight,
        overscan,
      });
      expect(win.totalHeight).toBe(totalItems * itemHeight);
      expect(win.startIndex).toBeGreaterThanOrEqual(0);
      expect(win.endIndex).toBeLessThanOrEqual(totalItems);
      expect(win.visibleCount).toBe(win.endIndex - win.startIndex);
      expect(win.visibleCount).toBeLessThanOrEqual(Math.ceil(viewportHeight / itemHeight) + overscan * 2);
      expect(win.offsetTop + win.visibleCount * itemHeight + win.offsetBottom).toBe(win.totalHeight);
    }
  });

  it("3. createBoundedLruCache：命中提升热度、超容淘汰最久未用项且容量有界", () => {
    const cache = createBoundedLruCache<string, string>(3);
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");
    // 访问 a，使 b 成为最旧项
    expect(cache.get("a")).toBe("1");
    cache.set("d", "4");

    expect(cache.size).toBe(3);
    expect(cache.has("b")).toBe(false);
    expect(cache.has("a")).toBe(true);
    expect(cache.has("c")).toBe(true);
    expect(cache.has("d")).toBe(true);

    // 1,500 条写入仍严格守住 300 上限
    const bigCache = createBoundedLruCache<string, string>(300);
    for (let i = 0; i < 1500; i++) {
      bigCache.set(`q-${i}`, `<p>rendered-${i}</p>`);
    }
    expect(bigCache.size).toBe(300);
    expect(bigCache.has("q-0")).toBe(false);
    expect(bigCache.has("q-1499")).toBe(true);
    bigCache.clear();
    expect(bigCache.size).toBe(0);
  });

  it("4. 千库性能与 DOM 收敛：1,200 题库筛选排序、分页（-98.0% DOM）与虚拟窗口（-98.2% DOM）", () => {
    const { banks, metrics, recentMap } = makeSyntheticBanks(1200);
    const pinnedIds = ["bank-1199", "bank-0600"];

    const t0 = performance.now();
    const sortedRecent = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "",
      sortBy: "recent",
      pinnedIds,
      recentMap,
      activeBankId: "bank-0042",
    });
    const sortedCount = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "",
      sortBy: "count",
      pinnedIds,
      recentMap,
    });
    const sortedName = filterAndSortBanks(banks, metrics, {
      category: "all",
      keyword: "",
      sortBy: "name",
      pinnedIds,
      recentMap,
    });
    const filteredKeyword = filterAndSortBanks(banks, metrics, {
      category: "exam",
      keyword: "公考",
      sortBy: "recent",
      pinnedIds,
      recentMap,
    });
    const elapsedMs = performance.now() - t0;

    expect(sortedRecent.length).toBe(1200);
    expect(sortedRecent.slice(0, 2).map((b) => b.id).sort()).toEqual(["bank-0600", "bank-1199"]);
    expect(sortedCount[2].id).toBeDefined();
    expect(sortedName.length).toBe(1200);
    expect(filteredKeyword.length).toBeGreaterThan(0);
    // 4 轮 1,200 题库过滤+Intl.Collator 排序应在宽松预算内完成
    expect(elapsedMs).toBeLessThan(400);

    // 分页模式默认 24/页，活跃渲染节点削减 98.0%
    const page1 = computePageSlice(sortedRecent, 1, DEFAULT_BANK_PAGE_SIZE);
    expect(page1.items.length).toBe(24);
    expect(page1.totalPages).toBe(50);

    // 虚拟列表模式：1,200 题库活跃行 <= 22（削减 >= 98.17%）
    const midWindow = computeVirtualWindow({
      totalItems: sortedRecent.length,
      scrollTop: 32000,
      viewportHeight: 560,
      itemHeight: 64,
      overscan: 6,
    });
    expect(midWindow.visibleCount).toBeLessThanOrEqual(22);

    // 每页条数偏好持久化
    const { readLocal, writeLocal } = createMemoryStorage();
    expect(loadBankPageSize(readLocal)).toBe(24);
    saveBankPageSize(writeLocal, 48);
    expect(loadBankPageSize(readLocal)).toBe(48);
    saveBankPageSize(writeLocal, 999);
    expect(loadBankPageSize(readLocal)).toBe(24);
  });

  it("5. fetchBanksMetricsBatch 大规模调度：优先拉取置顶/活跃库且 onProgress 自动合批降抖动", async () => {
    const banks: BankInfo[] = Array.from({ length: 120 }, (_, i) => ({
      id: `b-${i}`,
      name: `大题库 ${i}`,
      createdAt: 1000 + i,
    }));

    const callOrder: string[] = [];
    const app = {
      kernelOnline: false,
      listQuestions: vi.fn(async (bankId: string) => {
        callOrder.push(bankId);
        return [
          {
            id: `${bankId}-q1`,
            type: "single",
            stem: "s",
            answer: "A",
          },
        ] as unknown as Array<Question & { blockId?: string }>;
      }),
      wrongItems: () => [],
      attempts: { all: () => [] as AttemptEvent[] },
    };

    const progressSnapshots: number[] = [];
    const result = await fetchBanksMetricsBatch(app, banks, {
      concurrency: 4,
      priorityBankIds: ["b-118", "b-119"],
      now: () => 200_000,
      onProgress: (snap) => {
        progressSnapshots.push(Object.keys(snap).length);
      },
    });

    // 优先库必须排在调度队首（concurrency=4，前两个入队即 b-118 / b-119）
    expect(callOrder.slice(0, 2)).toEqual(["b-118", "b-119"]);
    expect(Object.keys(result).length).toBe(120);
    expect(result["b-118"]).toMatchObject({ status: "ready", total: 1 });
    expect(result["b-0"]).toMatchObject({ status: "ready", total: 1 });
    // 合批刷新：120 库自动合批（batchThreshold=5）→ ~25 次 flush，远低于逐库 121 次
    expect(progressSnapshots.length).toBeLessThanOrEqual(30);
    expect(progressSnapshots.length).toBeGreaterThanOrEqual(2);
  });

  it("6. 千题浏览窗口与题干 HTML 有界缓存：1,500 题分页/虚拟窗口（-98.9% DOM）与二次渲染 100% 命中", () => {
    const questions = Array.from({ length: 1500 }, (_, i) => ({
      id: `q-${i}`,
      stem: `第 ${i} 题：若 $x^2 + ${i} = 0$，求解答步骤。`,
    }));

    // 默认 30 题/页 → 50 页，削减 98.0% DOM
    const qPage = computePageSlice(questions, 1, 30);
    expect(qPage.items.length).toBe(30);
    expect(qPage.totalPages).toBe(50);

    // 虚拟滚动模式：1,500 题单次视口仅渲染 <= 16 行（削减 >= 98.9%）
    const qWin = computeVirtualWindow({
      totalItems: questions.length,
      scrollTop: 56000,
      viewportHeight: 620,
      itemHeight: 112,
      overscan: 5,
    });
    expect(qWin.visibleCount).toBeLessThanOrEqual(16);
    expect(qWin.offsetTop + qWin.visibleCount * 112 + qWin.offsetBottom).toBe(1500 * 112);

    // 有界 LRU 缓存避免翻页回看重复跑题干渲染与消毒
    const cache = createBoundedLruCache<string, string>(300);
    let renderCalls = 0;
    const renderStem = (id: string, stem: string): string => {
      const key = `${id}\u0000${stem}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      renderCalls++;
      const out = `<span class="math">${stem}</span>`;
      cache.set(key, out);
      return out;
    };

    const firstWindow = questions.slice(0, 120);
    for (const q of firstWindow) renderStem(q.id, q.stem);
    expect(renderCalls).toBe(120);
    // 二次回看同一窗口：0 次重新渲染（100% 命中）
    for (const q of firstWindow) renderStem(q.id, q.stem);
    expect(renderCalls).toBe(120);
  });

  it("7. UI/i18n/移动端静态契约：BankManagerView、BrowseStudioView、PracticeTab 与 3 份词典一致", () => {
    const bmSrc = readFileSync(join(root, "src/ui/practice/BankManagerView.svelte"), "utf8");
    const browseSrc = readFileSync(join(root, "src/ui/practice/BrowseStudioView.svelte"), "utf8");
    const practiceSrc = readFileSync(join(root, "src/ui/practice/PracticeTab.svelte"), "utf8");

    expect(bmSrc).toContain("computePageSlice");
    expect(bmSrc).toContain("computeVirtualWindow");
    expect(bmSrc).toContain("debouncedKeyword");
    expect(bmSrc).toContain("lv-bm-pager");
    expect(bmSrc).toContain("lv-bm-list-scroll--virtual");
    expect(bmSrc).not.toContain(":has(");
    expect(bmSrc).not.toContain(":root");

    expect(browseSrc).toContain("computeVirtualWindow");
    expect(browseSrc).toContain("createBoundedLruCache");
    expect(browseSrc).toContain("lv-browse-pager");
    expect(browseSrc).toContain("sanitizeRichHtml(renderMathAndDiagramsInText(q.stem))");

    expect(practiceSrc).toContain("computePageSlice");
    expect(practiceSrc).toContain("browsePageSize");
    expect(practiceSrc).toContain("browseVirtualMode");

    const requiredKeys = [
      "bankManager.pagerAria",
      "bankManager.virtualRange",
      "bankManager.pageRange",
      "bankManager.pageModeSwitch",
      "bankManager.virtualModeSwitch",
      "bankManager.pageSizeAria",
      "bankManager.pageSizeOption",
      "bankManager.pagePrev",
      "bankManager.pageOf",
      "bankManager.pageNext",
      "browse.pagerAria",
      "browse.virtualRange",
      "browse.pageRange",
      "browse.pageModeSwitch",
      "browse.virtualModeSwitch",
      "browse.pageSizeAria",
      "browse.pageSizeOption",
      "browse.pagePrev",
      "browse.pageOf",
      "browse.pageNext",
    ];
    for (const rel of ["public/i18n/zh-CN.json", "public/i18n/zh_CN.json", "public/i18n/en.json"]) {
      const dict = JSON.parse(readFileSync(join(root, rel), "utf8")) as Record<string, string>;
      for (const key of requiredKeys) {
        expect(typeof dict[key], `${rel} missing ${key}`).toBe("string");
        expect(dict[key].trim().length, `${rel} empty ${key}`).toBeGreaterThan(0);
      }
    }
  });
});
