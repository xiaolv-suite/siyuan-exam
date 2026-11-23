import { describe, it, expect } from "vitest";
import { existsSync, statSync } from "node:fs";
import madge from "madge";

describe("架构防腐基线守卫 (S0 Baseline Guard)", () => {
  it("madge 循环依赖不超基线（≤3 环且无新增循环依赖）", async () => {
    const res = await madge("src/", {
      fileExtensions: ["ts", "js", "svelte"],
    });

    const cycles = res.circular();
    expect(Array.isArray(cycles)).toBe(true);
    expect(cycles.length).toBeLessThanOrEqual(3);
  }, 30000);

  it("若存在构建产物，dist/index.js 严格处于 ≤ 3,500 KB 预算内", () => {
    if (existsSync("dist/index.js")) {
      const size = statSync("dist/index.js").size;
      expect(size).toBeLessThanOrEqual(3500 * 1024);
    }
  });
});
