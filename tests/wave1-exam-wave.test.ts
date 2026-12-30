// @vitest-environment jsdom
// T-W1-08 v2026.12.57 Wave 1 exam: shared libs / Form XSS / assets / checksum asset naming
import { afterEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { mount, tick, unmount } from "svelte";
import FormWrap from "@/libs/components/Form/form-wrap.svelte";
import { NON_CSS_CHUNKS, invalidateChunk, loadChunk } from "@/libs/chunk-loader";

const ROOT = resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
let mounted: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of mounted) await unmount(app);
  mounted = [];
  document.body.innerHTML = "";
  delete (window as any).__lvLibs;
  delete (window as any).__lvChunks;
  invalidateChunk("libs");
  invalidateChunk("practice");
});

describe("T-W1-08 exam Wave 1", () => {
  it("共享 chunks/libs.js 进入构建链/资源清单/打包门禁，并先于业务分包注入", async () => {
    const pkg = JSON.parse(read("package.json"));
    const plugin = JSON.parse(read("plugin.json"));
    expect(pkg.scripts["build:chunks"]).toMatch(/^cross-env NODE_ENV=production VITE_CHUNK=libs vite build && /);
    expect(plugin.publish.resources).toContain("chunks/libs.js");
    expect(read("scripts/verify-package.mjs")).toContain('"chunks/libs.js"');
    expect(read("vite.config.ts")).toContain('"lv-ai-router": "__lvLibs.lvAiRouter"');
    expect(read("src/chunks/libs.ts")).toContain("lvAiRouter");
    expect(NON_CSS_CHUNKS.has("libs")).toBe(true);

    const names: string[] = [];
    const fakeLibs = { shared: ["lvAiRouter"] };
    const fakePractice = { mount: () => ({ destroy() {} }) };
    const mod = await loadChunk("practice", {
      version: "test",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (name) => {
        names.push(name);
        if (name === "libs") {
          (window as any).__lvLibs = { lvAiRouter: {} };
          (window as any).__lvChunks = { ...(window as any).__lvChunks, "siyuan-exam:libs": fakeLibs };
        } else {
          (window as any).__lvChunks = { ...(window as any).__lvChunks, ["siyuan-exam:" + name]: fakePractice };
        }
      },
      cssInjector: () => {},
    });
    expect(names).toEqual(["libs", "practice"]);
    expect(mod).toBe(fakePractice);
  });

  it("构建产物中 lv-ai-router 只由 chunks/libs.js 承载（UI/分析分包不重复内联）", () => {
    const chunksDir = join(ROOT, "dist/chunks");
    if (!existsSync(chunksDir)) return;
    const chunkFiles = readdirSync(chunksDir).filter((f) => f.endsWith(".js"));
    expect(chunkFiles).toContain("libs.js");
    expect(chunkFiles).toContain("analysis.js");
    expect(readFileSync(join(chunksDir, "libs.js"), "utf8")).toContain("protocol-v2");
    for (const file of chunkFiles) {
      if (file === "libs.js") continue;
      const code = readFileSync(join(chunksDir, file), "utf8");
      expect(code, `${file} must not inline lv-ai-router`).not.toContain("protocol-v2");
    }
  });

  it("Form.Wrap description 经 sanitizeRichHtml 消毒（row/column 两分支）", async () => {
    const payload = '<b>ok</b><img src=x onerror="window.__xss=1"><script>window.__xss=2</script><a href="javascript:alert(1)">bad</a>';
    for (const direction of ["row", "column"] as const) {
      const target = document.createElement("div");
      document.body.appendChild(target);
      const app = mount(FormWrap, { target, props: { title: "Title", description: payload, direction } });
      mounted.push(app as Record<string, unknown>);
      await tick();
      expect(target.textContent).toContain("ok");
      expect(target.innerHTML).not.toMatch(/<script|onerror|javascript:/i);
      expect((window as any).__xss).toBeUndefined();
    }
  });

  it("preview.png 压缩到约 200KB、i18n JSON 单行化且 zh_CN/zh-CN 同步", () => {
    const preview = readFileSync(join(ROOT, "preview.png"));
    expect(preview.length).toBeLessThanOrEqual(220_000);
    expect(preview.length).toBeGreaterThan(150_000);
    expect(preview.subarray(1, 4).toString("ascii")).toBe("PNG");
    const width = preview.readUInt32BE(16);
    const height = preview.readUInt32BE(20);
    expect([width, height]).toEqual([1600, 900]);
    for (const name of ["en.json", "zh-CN.json", "zh_CN.json"]) {
      const raw = read("public/i18n/" + name);
      expect(raw.trim().split("\n").length, `${name} must be single line`).toBe(1);
      expect(() => JSON.parse(raw)).not.toThrow();
    }
    expect(JSON.parse(read("public/i18n/zh_CN.json"))).toEqual(JSON.parse(read("public/i18n/zh-CN.json")));
    // dist i18n 同步压缩后体积（构建存在时）
    const distI18n = join(ROOT, "dist/i18n/zh-CN.json");
    if (existsSync(distI18n)) expect(statSync(distI18n).size).toBeLessThanOrEqual(210_000);
  });

  it("Release 校验和资产命名统一为 package.zip.sha256", () => {
    const workflow = read(".github/workflows/release.yml");
    expect(workflow).toContain("checksum-mode: sidecar");
    expect(workflow).not.toContain("checksum-mode: sha256sums");
    expect(read("README.md")).toContain("package.zip.sha256");
    expect(read("README.en-US.md")).toContain("package.zip.sha256");
    expect(read("package.zip.sha256")).toMatch(/^[0-9a-f]{64} {2}package\.zip\n?$/);
  });
});
