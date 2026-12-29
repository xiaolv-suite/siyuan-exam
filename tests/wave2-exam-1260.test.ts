/**
 * Wave 2 T-W2-05 回归：统一用户可读错误翻译器、块菜单建库规则与 CI/元数据切片。
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { sanitizeLvUserError } from "@/libs/lv-notice-kit";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|svelte)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

describe("T-W2-05 exam 统一错误翻译、块菜单与 CI 元数据切片", () => {
  it("用户可读错误翻译器复用 lv-notice-kit，源码不再裸露 String(e) / e.message 拼接", () => {
    expect(sanitizeLvUserError(new Error("题库写入失败"))).toBe("题库写入失败");
    const httpError = sanitizeLvUserError(new Error("HTTP 503 Service Unavailable"));
    expect(httpError).not.toContain("HTTP 503");
    const bad = /String\(\s*e\s*\)|String\(\s*err\s*\)|String\(\s*error\s*\)|e\s+instanceof\s+Error\s*\?\s*e\.message\s*:\s*e|err\s+instanceof\s+Error\s*\?\s*err\.message\s*:\s*err/;
    const offenders: string[] = [];
    for (const file of walk(path.join(root, "src"))) {
      const rel = path.relative(path.join(root, "src"), file).replace(/\\/g, "/");
      if (rel.startsWith("libs/") || rel.startsWith("kernel/")) continue;
      if (bad.test(fs.readFileSync(file, "utf8"))) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
    const blockMenu = read("src/bootstrap/blockMenuHandler.ts");
    expect(blockMenu).toContain("sanitizeLvUserError(e)");
    expect(read("src/ui/practice/services/marketplaceService.ts")).toContain("sanitizeLvUserError(err)");
  });

  it("块菜单统一 resolveActionBank：无题库自动创建默认题库，高亮制卡/扫描/查询均复用", () => {
    const blockMenu = read("src/bootstrap/blockMenuHandler.ts");
    expect(blockMenu).toContain("async function resolveActionBank(");
    expect((blockMenu.match(/await resolveActionBank\(plugin, exam\)/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((blockMenu.match(/await resolveActionBank\(plugin, plugin\.examApp!\)/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect(blockMenu.match(/exam\.createBank\(/g)?.length).toBe(1);
    expect(blockMenu).toContain('tr(plugin, "bank.defaultName", "默认题库")');
    expect(blockMenu).toContain('blockMenu.highlightCard');
    expect(blockMenu).toContain('blockMenu.scanHighlightCards');
    const zh = JSON.parse(read("public/i18n/zh-CN.json"));
    const zhU = JSON.parse(read("public/i18n/zh_CN.json"));
    const en = JSON.parse(read("public/i18n/en.json"));
    for (const key of ["bank.defaultName", "blockMenu.highlightCard", "blockMenu.scanHighlightCards", "blockMenu.currentBlock"]) {
      expect(zh[key], `zh-CN missing ${key}`).toBeTruthy();
      expect(zhU[key], `zh_CN missing ${key}`).toBeTruthy();
      expect(en[key], `en missing ${key}`).toBeTruthy();
      expect(/[\u4e00-\u9fff]/.test(String(en[key]))).toBe(false);
    }
    expect(new Set(Object.keys(zh))).toEqual(new Set(Object.keys(en)));
  });

  it("CI/元数据切片：release-provenance、run-provenance、40 位 upload-artifact SHA 与 plugin.json 关键词", () => {
    const provenance = path.join(root, "scripts", "release-provenance.mjs");
    expect(fs.existsSync(provenance)).toBe(true);
    const sha = crypto.createHash("sha256").update(fs.readFileSync(provenance)).digest("hex");
    expect(sha).toBe("1ccb50812ec4c68374760fa13d6fc12d56ed7f025547ce9e79cda2c75bf875e3");
    const release = read(".github/workflows/release.yml");
    expect(release).toMatch(/run-provenance:\s*true/);
    expect(release).toMatch(/extra-release-assets:\s*dist\/index\.js,dist\/index\.css,plugin\.json/);
    const preflight = read(".github/workflows/linux-zip-preflight.yml");
    expect(preflight).toContain("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9");
    const plugin = JSON.parse(read("plugin.json"));
    expect(plugin.readme.default).toBe("README.md");
    expect(plugin.readme.en).toBe("README.en-US.md");
    expect(plugin.disabledInPublish).toBe(true);
    for (const kw of ["MCP", "AI 出题", "智能出题", "FSRS", "question bank", "exam prep", "mock exam"]) {
      expect(plugin.keywords).toContain(kw);
    }
  });

  it("i18n 词典保持单行压缩与三本同步，en 无 CJK 残留", () => {
    for (const name of ["zh-CN.json", "zh_CN.json", "en.json"]) {
      const raw = read(`public/i18n/${name}`);
      expect(raw.trim().split("\n").length, name).toBe(1);
    }
    const zh = JSON.parse(read("public/i18n/zh-CN.json"));
    const zhU = JSON.parse(read("public/i18n/zh_CN.json"));
    expect(zhU).toEqual(zh);
    const en = JSON.parse(read("public/i18n/en.json"));
    const cjk = Object.entries(en).filter(([, v]) => typeof v === "string" && /[\u4e00-\u9fff]/.test(v.replace(/小驴/g, "")));
    expect(cjk).toEqual([]);
  });
});
