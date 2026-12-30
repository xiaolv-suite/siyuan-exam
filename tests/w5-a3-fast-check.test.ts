import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { computePageSlice, computeVirtualWindow, normalizePageSize } from "../src/core/listWindow";
import {
    NEAR_DUPLICATE_THRESHOLD,
    findNearDuplicate,
    findNearDuplicates,
    isChoiceOptionCountAllowed,
    resolveDedupAction,
    type DedupStrategy,
} from "../src/core/questionDedup";
import { parseTsv } from "../src/importer/tsv";
import type { Question } from "../src/core/types";

/**
 * W5-A3 fast-check 属性回归（固定 seed，可复现）：
 * - 分页/虚拟窗口边界：空列表、非法页码/页大小夹取、窗口不越界且覆盖可见首行
 * - 题目近似重复：相同题干命中、过短不命中、选项上限与策略处置不变量
 * - TSV 题目导入：合法两列数据零错误且 ok+duplicates 守恒
 */
const FC_SEED = 20261231;
const FC_RUNS = 150;
const FC_OPTS = { seed: FC_SEED, numRuns: FC_RUNS };

describe("W5-A3 fast-check exam 属性回归（seed=20261231）", () => {
    it("computePageSlice：空/非空、非法页码与页大小夹取后切片守恒", () => {
        fc.assert(
            fc.property(
                fc.array(fc.integer({ min: -1000, max: 1000 }), { maxLength: 100 }),
                fc.integer({ min: -50, max: 500 }),
                fc.integer({ min: -5, max: 500 }),
                (items, page, pageSize) => {
                    const slice = computePageSlice(items, page, pageSize);
                    const safeSize = Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : 24;
                    expect(slice.pageSize).toBe(safeSize);
                    expect(slice.totalItems).toBe(items.length);
                    expect(slice.items.length).toBeLessThanOrEqual(safeSize);
                    expect(slice.page).toBeGreaterThanOrEqual(1);
                    expect(slice.page).toBeLessThanOrEqual(slice.totalPages);
                    if (items.length === 0) {
                        expect(slice).toEqual({
                            items: [],
                            page: 1,
                            pageSize: safeSize,
                            totalItems: 0,
                            totalPages: 1,
                            startIndex: 0,
                            endIndex: 0,
                            hasPrev: false,
                            hasNext: false,
                        });
                        return;
                    }
                    const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
                    const safePage = Math.max(1, Math.min(totalPages, Math.floor(page)));
                    expect(slice.totalPages).toBe(totalPages);
                    expect(slice.page).toBe(safePage);
                    expect(slice.startIndex).toBe((safePage - 1) * safeSize + 1);
                    expect(slice.endIndex).toBe((safePage - 1) * safeSize + slice.items.length);
                    expect(slice.items).toEqual(items.slice(slice.startIndex - 1, slice.endIndex));
                    expect(slice.hasPrev).toBe(safePage > 1);
                    expect(slice.hasNext).toBe(safePage < totalPages);
                },
            ),
            FC_OPTS,
        );
    });

    it("normalizePageSize：只返回允许值或 fallback", () => {
        const allowed = [10, 20, 50];
        const rawArb = fc.oneof(
            fc.integer({ min: -5, max: 100 }),
            fc.constantFrom(10, 20, 50, 1.5, 0, Number.NaN, Number.POSITIVE_INFINITY, "20", "abc", null, undefined),
        );
        fc.assert(
            fc.property(rawArb, (raw) => {
                const result = normalizePageSize(raw, allowed, 20);
                expect(allowed.includes(result)).toBe(true);
                if (result !== 20) {
                    expect(allowed).toContain(result);
                    expect(Number(raw)).toBe(result);
                }
            }),
            FC_OPTS,
        );
    });

    it("computeVirtualWindow：任意滚动位置窗口不越界、偏移与可见数一致且覆盖首行", () => {
        fc.assert(
            fc.property(
                fc.integer({ min: 0, max: 200 }),
                fc.integer({ min: -50, max: 50_000 }),
                fc.integer({ min: 100, max: 1200 }),
                fc.integer({ min: 20, max: 120 }),
                fc.integer({ min: 0, max: 12 }),
                (totalItems, scrollTop, viewportHeight, itemHeight, overscan) => {
                    const win = computeVirtualWindow({ totalItems, scrollTop, viewportHeight, itemHeight, overscan });
                    if (totalItems === 0) {
                        expect(win).toEqual({
                            startIndex: 0,
                            endIndex: 0,
                            offsetTop: 0,
                            offsetBottom: 0,
                            totalHeight: 0,
                            visibleCount: 0,
                        });
                        return;
                    }
                    expect(win.totalHeight).toBe(totalItems * itemHeight);
                    expect(win.startIndex).toBeGreaterThanOrEqual(0);
                    expect(win.endIndex).toBeLessThanOrEqual(totalItems);
                    expect(win.startIndex).toBeLessThanOrEqual(win.endIndex);
                    expect(win.visibleCount).toBe(win.endIndex - win.startIndex);
                    expect(win.offsetTop).toBe(win.startIndex * itemHeight);
                    expect(win.offsetBottom).toBe((totalItems - win.endIndex) * itemHeight);
                    const clamped = Math.max(0, Math.min(Math.max(0, win.totalHeight - viewportHeight), scrollTop));
                    const firstVisible = Math.floor(clamped / itemHeight);
                    expect(win.startIndex).toBeLessThanOrEqual(firstVisible);
                    expect(win.endIndex).toBeGreaterThan(firstVisible);
                },
            ),
            FC_OPTS,
        );
    });

    it("questionDedup：相同题干命中、短题干不命中、选项上限与处置策略不变量", () => {
        const stemArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{4,39}$/);
        fc.assert(
            fc.property(stemArb, (stem) => {
                const existing = [{ id: "existing-1", stem } as unknown as Question];
                const hit = findNearDuplicate({ stem }, existing);
                expect(hit).not.toBeNull();
                expect(hit?.existing.id).toBe("existing-1");
                expect(hit?.similarity).toBeGreaterThanOrEqual(NEAR_DUPLICATE_THRESHOLD);
            }),
            FC_OPTS,
        );
        fc.assert(
            fc.property(fc.stringMatching(/^[A-Za-z]{0,4}$/), (shortStem) => {
                const existing = [{ id: "e", stem: shortStem } as unknown as Question];
                expect(findNearDuplicate({ stem: shortStem }, existing)).toBeNull();
            }),
            FC_OPTS,
        );
        fc.assert(
            fc.property(fc.integer({ min: -10, max: 20 }), (count) => {
                expect(isChoiceOptionCountAllowed(count)).toBe(count >= 2 && count <= 10);
            }),
            FC_OPTS,
        );
        fc.assert(
            fc.property(
                fc.constantFrom<DedupStrategy>("skip", "coexist", "overwrite"),
                fc.boolean(),
                (strategy, matched) => {
                    expect(resolveDedupAction(strategy, matched)).toBe(matched ? strategy : "coexist");
                },
            ),
            FC_OPTS,
        );
        fc.assert(
            fc.property(
                fc.array(fc.stringMatching(/^[a-z]{5,12}$/), { maxLength: 8 }),
                fc.stringMatching(/^[a-z]{5,12}$/),
                (candidates, existingStem) => {
                    const existing = [{ id: "existing", stem: existingStem } as unknown as Question];
                    const qs = candidates.map((stem, i) => ({ id: `q-${i}`, stem } as unknown as Question));
                    const hits = findNearDuplicates(qs, existing);
                    for (const hit of hits) {
                        expect(hit.existingId).toBe("existing");
                        expect(hit.similarity).toBeGreaterThanOrEqual(NEAR_DUPLICATE_THRESHOLD);
                    }
                },
            ),
            FC_OPTS,
        );
    });

    it("parseTsv 题目导入：合法两列 Anki 问答守恒且无错误", () => {
        fc.assert(
            fc.property(
                fc.array(
                    fc.tuple(
                        fc.stringMatching(/^q[a-zA-Z0-9 ]{1,15}$/),
                        fc.stringMatching(/^q[a-zA-Z0-9 ]{1,15}$/),
                    ),
                    { minLength: 1, maxLength: 15 },
                ),
                (rows) => {
                    const text = rows.map(([front, back]) => `${front}\t${back}`).join("\n");
                    const report = parseTsv(text);
                    expect(report.errors).toEqual([]);
                    expect(report.ok.length + report.duplicates).toBe(rows.length);
                    expect(report.ok.every((q) => q.stem.length > 0 && q.answer.length > 0 && q.type === "fill")).toBe(true);
                },
            ),
            FC_OPTS,
        );
    });
});
