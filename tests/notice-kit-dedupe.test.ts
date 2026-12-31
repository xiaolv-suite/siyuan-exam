import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const NOTICE_GLOBAL = "__lvExamNoticeKit";
// notice-kit 内部常量字符串：仅用于判定“整份 notice-kit 是否被内联”，不与业务文案冲突。
const NOTICE_KIT_MARKER = "lv-topbar-display-none";

describe("W5-B2 路径 C 第二轮：exam notice-kit 分包去重", () => {
    it("vite 配置对 UI chunk 与 analysis/print-pro/samples 统一外置 notice-kit（libs 不在此列）", () => {
        const config = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
        expect(config).toContain("externalizeExamNoticeKit");
        expect(config).toMatch(/externalizesNoticeKit\s*=\s*isUiChunk\s*\|\|\s*\["analysis",\s*"print-pro",\s*"samples"\]\.includes\(chunkTarget\)/);
        expect(config).toMatch(/plugins:\s*\[\s*\.\.\.\(externalizesNoticeKit/s);
    });

    it("主包 index.ts 在加载任何懒分包前同步暴露 window.__lvExamNoticeKit", () => {
        const indexSrc = readFileSync(join(ROOT, "src/index.ts"), "utf8");
        const assignPos = indexSrc.indexOf(NOTICE_GLOBAL);
        expect(assignPos, "index.ts 必须暴露 __lvExamNoticeKit").toBeGreaterThan(-1);
        const onloadPos = indexSrc.indexOf("onload(");
        if (onloadPos >= 0) {
            expect(assignPos, "global 暴露必须早于插件 onload").toBeLessThan(onloadPos);
        }
        // 懒分包由主包 chunk-loader 注入，而 12 个 UI chunk 既有实现同样依赖该同步全局。
        expect(readFileSync(join(ROOT, "src/libs/chunk-loader.ts"), "utf8")).toContain("chunks/${name}.js");
    });

    it("构建产物：analysis/print-pro/samples 不再内联整份 notice-kit，只保留全局引用", () => {
        const distChunks = join(ROOT, "dist/chunks");
        if (!existsSync(distChunks)) return;
        const indexJs = readFileSync(join(ROOT, "dist/index.js"), "utf8");
        expect(indexJs).toContain(NOTICE_GLOBAL);
        expect(indexJs).toContain(NOTICE_KIT_MARKER);

        for (const name of ["analysis", "print-pro", "samples"]) {
            const file = join(distChunks, `${name}.js`);
            expect(existsSync(file), `missing dist/chunks/${name}.js`).toBe(true);
            const js = readFileSync(file, "utf8");
            expect(js, `${name}.js must reuse main-bundle notice-kit global`).toContain(NOTICE_GLOBAL);
            expect(js, `${name}.js must not inline whole lv-notice-kit`).not.toContain(NOTICE_KIT_MARKER);
            expect(js, `${name}.js must not inline whole lv-notice-kit`).not.toContain("lv-topbar-pinned-absent");
            expect(js, `${name}.js must stay 0-require`).not.toMatch(/\brequire\(\s*["']/);
        }
    });
});
