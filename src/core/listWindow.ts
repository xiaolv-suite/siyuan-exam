// ============================================================
// 纯函数分页与虚拟列表窗口计算引擎（listWindow.ts）
// - 零 siyuan / DOM 依赖、严格类型安全，供 BankManagerView 与 BrowseStudioView 共用
// - 支撑千级题库 / 千级试题低 DOM 渲染与有界 LRU 富文本缓存
// ============================================================

export interface PageSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** 1-based inclusive start index (0 when empty). */
  startIndex: number;
  /** 1-based inclusive end index (0 when empty). */
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export interface VirtualWindowInput {
  totalItems: number;
  scrollTop: number;
  viewportHeight: number;
  itemHeight: number;
  overscan?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  offsetTop: number;
  offsetBottom: number;
  totalHeight: number;
  visibleCount: number;
}

export interface BoundedLruCache<K, V> {
  get(key: K): V | undefined;
  set(key: K, value: V): void;
  has(key: K): boolean;
  clear(): void;
  readonly size: number;
  readonly maxEntries: number;
}

export function normalizePageSize(
  raw: unknown,
  allowed: readonly number[],
  fallback: number,
): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (Number.isInteger(num) && allowed.includes(num)) return num;
  return fallback;
}

/**
 * 纯函数分页切片：自动夹取非法页码与每页条数，保证每页渲染项数 <= pageSize。
 */
export function computePageSlice<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): PageSlice<T> {
  const safeSize = Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : 24;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Number.isFinite(page)
    ? Math.max(1, Math.min(totalPages, Math.floor(page)))
    : 1;

  if (totalItems === 0) {
    return {
      items: [],
      page: 1,
      pageSize: safeSize,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      hasPrev: false,
      hasNext: false,
    };
  }

  const zeroStart = (safePage - 1) * safeSize;
  const zeroEnd = Math.min(totalItems, zeroStart + safeSize);
  return {
    items: items.slice(zeroStart, zeroEnd),
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex: zeroStart + 1,
    endIndex: zeroEnd,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
  };
}

/**
 * 固定行高 O(1) 虚拟窗口计算：千题/千库滚动时将活跃 DOM 行数严格控制在视口 + 2*overscan 内。
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowResult {
  const totalItems = Number.isFinite(input.totalItems) && input.totalItems > 0 ? Math.floor(input.totalItems) : 0;
  const itemHeight = Number.isFinite(input.itemHeight) && input.itemHeight > 0 ? input.itemHeight : 64;
  const viewportHeight = Number.isFinite(input.viewportHeight) && input.viewportHeight > 0 ? input.viewportHeight : 560;
  const overscan = Number.isFinite(input.overscan) && (input.overscan ?? 0) >= 0 ? Math.floor(input.overscan ?? 6) : 6;

  if (totalItems === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      offsetTop: 0,
      offsetBottom: 0,
      totalHeight: 0,
      visibleCount: 0,
    };
  }

  const totalHeight = totalItems * itemHeight;
  const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
  const clampedScrollTop = Number.isFinite(input.scrollTop)
    ? Math.max(0, Math.min(maxScrollTop, input.scrollTop))
    : 0;

  const firstVisible = Math.floor(clampedScrollTop / itemHeight);
  const visibleRows = Math.max(1, Math.ceil(viewportHeight / itemHeight));
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(totalItems, firstVisible + visibleRows + overscan);
  const offsetTop = startIndex * itemHeight;
  const offsetBottom = Math.max(0, (totalItems - endIndex) * itemHeight);

  return {
    startIndex,
    endIndex,
    offsetTop,
    offsetBottom,
    totalHeight,
    visibleCount: Math.max(0, endIndex - startIndex),
  };
}

/**
 * 有界 LRU 缓存（O(1) get/set）：用于缓存千题浏览列表中已消毒渲染的题干 HTML，避免重复跑正则与 DOMPurify。
 */
export function createBoundedLruCache<K, V>(maxEntries = 300): BoundedLruCache<K, V> {
  const cap = Number.isFinite(maxEntries) && maxEntries >= 1 ? Math.floor(maxEntries) : 300;
  const store = new Map<K, V>();

  return {
    get(key: K): V | undefined {
      if (!store.has(key)) return undefined;
      const val = store.get(key);
      if (val === undefined) return undefined;
      // 命中刷新至队尾（最近使用）
      store.delete(key);
      store.set(key, val);
      return val;
    },
    set(key: K, value: V): void {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= cap) {
        const oldest = store.keys().next();
        if (!oldest.done) store.delete(oldest.value);
      }
      store.set(key, value);
    },
    has(key: K): boolean {
      return store.has(key);
    },
    clear(): void {
      store.clear();
    },
    get size(): number {
      return store.size;
    },
    get maxEntries(): number {
      return cap;
    },
  };
}
