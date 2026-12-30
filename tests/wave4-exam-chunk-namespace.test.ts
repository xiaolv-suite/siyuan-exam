// @vitest-environment jsdom
// Wave 4 / topic#202：考试分包 __lvChunks 命名空间 + DOM id 专属前缀跨插件回归。
// 闪卡/人脉/拾遗也使用共享 window.__lvChunks 与 DOM 节点；考试不得覆盖/误删它们。
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  EXAM_CHUNK_DOM_ID_PREFIX,
  EXAM_CHUNK_REGISTRY_PREFIX,
  examChunkDomId,
  examChunkRegistryKey,
  hasCompleteExamLibs,
  invalidateChunk,
  loadChunk,
} from "@/libs/chunk-loader";

const ROOT = join(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete (window as any).__lvLibs;
  delete (window as any).__lvChunks;
});

describe("Wave 4 exam chunk namespace isolation", () => {
  it("静态契约：loader 使用专属 __lvChunks/DOM id 前缀，分包注册不再使用裸键", () => {
    expect(EXAM_CHUNK_REGISTRY_PREFIX).toBe("siyuan-exam:");
    expect(EXAM_CHUNK_DOM_ID_PREFIX).toBe("siyuan-exam-chunk");
    expect(examChunkRegistryKey("libs")).toBe("siyuan-exam:libs");
    expect(examChunkDomId("js", "libs")).toBe("siyuan-exam-chunk-js-libs");
    const loader = read("src/libs/chunk-loader.ts");
    expect(loader).not.toContain('lv-chunk-js-${name}');
    expect(loader).not.toContain('lv-chunk-css-${name}');
    for (const file of [
      "src/chunks/libs.ts", "src/chunks/analysis.ts", "src/chunks/samples.ts", "src/chunks/pdfjs.ts", "src/chunks/sheetjs.ts",
    ]) {
      expect(read(file), file).toContain("siyuan-exam:");
    }
  });

  it("跨插件：考试 libs/practice 使用 siyuan-exam: 键，不覆盖也不误删闪卡/人脉/拾遗裸键", async () => {
    const foreignLibs = { shared: ["cards-only"] };
    const foreignHub = { mount: () => ({ destroy() {} }), marker: "cards-hub" };
    const foreignSettings = { marker: "glean-settings" };
    (window as any).__lvChunks = { libs: foreignLibs, hub: foreignHub, settings: foreignSettings };
    // 其它插件的半成品 __lvLibs（不含 lvAiRouter）不得被误判为考试底座就位。
    (window as any).__lvLibs = { foreignOnly: {} };
    expect(hasCompleteExamLibs()).toBe(false);

    const fakeLibs = { shared: ["lvAiRouter"] };
    const fakePractice = { mount: () => ({ destroy() { return undefined; } }) };
    const names: string[] = [];
    const mod = await loadChunk("practice", {
      version: "test",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (name) => {
        names.push(name);
        if (name === "libs") {
          (window as any).__lvLibs = { ...(window as any).__lvLibs, lvAiRouter: {} };
          (window as any).__lvChunks = { ...(window as any).__lvChunks, "siyuan-exam:libs": fakeLibs };
        } else {
          (window as any).__lvChunks = { ...(window as any).__lvChunks, "siyuan-exam:practice": fakePractice };
        }
      },
      cssInjector: () => {},
    });
    expect(names).toEqual(["libs", "practice"]);
    expect(mod).toBe(fakePractice);
    expect((window as any).__lvChunks.libs).toBe(foreignLibs);
    expect((window as any).__lvChunks.hub).toBe(foreignHub);
    expect((window as any).__lvChunks.settings).toBe(foreignSettings);
    expect((window as any).__lvChunks["siyuan-exam:libs"]).toBe(fakeLibs);
    expect((window as any).__lvChunks["siyuan-exam:practice"]).toBe(fakePractice);

    invalidateChunk("practice");
    expect((window as any).__lvChunks["siyuan-exam:practice"]).toBeUndefined();
    expect((window as any).__lvChunks.libs).toBe(foreignLibs);
    expect((window as any).__lvChunks.hub).toBe(foreignHub);
    expect((window as any).__lvChunks.settings).toBe(foreignSettings);
  });

  it("跨插件：DOM id 加 siyuan-exam-chunk 前缀，invalidates 只摘自己的节点不误删 lv-chunk-* 节点", () => {
    const foreignJs = document.createElement("script");
    foreignJs.id = "lv-chunk-js-libs";
    const foreignCss = document.createElement("link");
    foreignCss.id = "lv-chunk-css-libs";
    const ownJs = document.createElement("script");
    ownJs.id = "siyuan-exam-chunk-js-libs";
    const ownCss = document.createElement("link");
    ownCss.id = "siyuan-exam-chunk-css-libs";
    document.head.append(foreignJs, foreignCss, ownJs, ownCss);
    (window as any).__lvChunks = { libs: { shared: ["cards-only"] }, "siyuan-exam:libs": { shared: ["lvAiRouter"] } };

    invalidateChunk("libs");
    expect(document.getElementById("siyuan-exam-chunk-js-libs")).toBeNull();
    expect(document.getElementById("siyuan-exam-chunk-css-libs")).toBeNull();
    expect(document.getElementById("lv-chunk-js-libs")).toBe(foreignJs);
    expect(document.getElementById("lv-chunk-css-libs")).toBe(foreignCss);
    expect((window as any).__lvChunks.libs).toEqual({ shared: ["cards-only"] });
    expect((window as any).__lvChunks["siyuan-exam:libs"]).toBeUndefined();
  });
});
