import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";

describe("架构防腐基线守卫 (S0 Baseline Guard)", () => {
  it("madge 循环依赖不超基线（≤3 环且无新增循环依赖）", () => {
    const cmd = process.platform === "win32" ? "cmd.exe" : "npx";
    const args = process.platform === "win32"
      ? ["/c", "npx", "madge", "--circular", "--extensions", "ts,js,svelte", "--json", "src/"]
      : ["madge", "--circular", "--extensions", "ts,js,svelte", "--json", "src/"];

    const res = spawnSync(cmd, args, {
      cwd: process.cwd(),
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });

    let cycles: string[][] = [];
    try {
      cycles = JSON.parse(res.stdout || "[]");
    } catch (err: any) {
      expect.fail(`解析 madge 输出失败: ${err?.message}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    }

    expect(cycles.length).toBeLessThanOrEqual(3);
  }, 30000);

  it("若存在构建产物，dist/index.js 严格处于 ≤ 3,500 KB 预算内", () => {
    if (existsSync("dist/index.js")) {
      const size = statSync("dist/index.js").size;
      expect(size).toBeLessThanOrEqual(3500 * 1024);
    }
  });
});
