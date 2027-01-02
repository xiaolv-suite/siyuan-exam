import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const viteSource = read("vite.config.ts");
const packageJson = JSON.parse(read("package.json"));

describe("T-W3-03 exam 确定性 package.zip 打包与 CI/发布接线守卫", () => {
    it("vite deterministicZipPack 固定 RELEASE_ZIP_MTIME、排序条目、level 9、无 Date.now", () => {
        expect(viteSource).toContain("const RELEASE_ZIP_MTIME = resolveReleaseZipMtime();");
        expect(viteSource).toContain("function deterministicZipPack(");
        expect(viteSource).toContain("date: RELEASE_ZIP_MTIME");
        expect(viteSource).toContain("readdirSync(dir).sort()");
        expect(viteSource).toContain('compression: "DEFLATE"');
        expect(viteSource).toContain("compressionOptions: { level: 9 }");
        expect(viteSource).not.toContain("Date.now()");
    });

    it("release zip-from-dist: false；preflight 不调用 Info-ZIP 覆盖 package.zip", () => {
        const release = read(".github/workflows/release.yml");
        expect(release).toMatch(/zip-from-dist:\s*false/);
        expect(release).not.toMatch(/zip-from-dist:\s*true/);
        const preflight = read(".github/workflows/linux-zip-preflight.yml");
        expect(preflight).not.toMatch(/\bzip\s+-r\b/);
        expect(preflight).toContain("pnpm build");
    });

    it("repro:audit 双构建审计脚本已接入 package.json 与 CI post-test", () => {
        expect(packageJson.scripts["repro:audit"]).toBe("node scripts/reproducible-build-audit.mjs");
        const script = read("scripts/reproducible-build-audit.mjs");
        expect(script).toMatch(/for \(let round = 1; round <= 2; round \+= 1\)/);
        expect(script).toContain("dist/index.js");
        expect(script).toContain("dist/index.css");
        expect(script).toContain("package.zip");
        expect(script).toMatch(/createHash\(['"]sha256['"]\)/);
        const ci = read(".github/workflows/check.yml");
        expect(ci).toMatch(/post-test-commands:[\s\S]*pnpm run repro:audit/);
    });

    it("release.yml 开启 verify-archive-layout + allow-asset-dir（放行包内 asset/pinyin-dict.json），与模板 O1 同口径", () => {
        const release = read(".github/workflows/release.yml");
        expect(release).toMatch(/verify-archive-layout:\s*true/);
        expect(release).not.toMatch(/verify-archive-layout:\s*false/);
        expect(release).toMatch(/allow-asset-dir:\s*true/);
        expect(release).toContain("asset/pinyin-dict.json");
        expect(read("scripts/verify-package.mjs")).toContain("/^asset\\/pinyin-dict\\.json$/");
    });
});
