// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { invalidateChunk, loadChunk, type ChunkName } from "@/libs/chunk-loader";

const ROOT = join(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const NON_UI_NOTICE_CHUNKS = ["print-pro", "samples", "analysis"] as const;

afterEach(() => {
  for (const name of ["libs", ...NON_UI_NOTICE_CHUNKS]) invalidateChunk(name);
  delete (window as any).__lvExamNoticeKit;
});

describe("exam notice-kit externalization for non-UI chunks", () => {
  it("vite.config.ts applies externalizeExamNoticeKit to print-pro / samples / analysis", () => {
    const cfg = read("vite.config.ts");
    expect(cfg).toContain('const NOTICE_EXTERNALIZED_NON_UI_CHUNKS = ["print-pro", "samples", "analysis"]');
    expect(cfg).toMatch(/const isNoticeExternalizedChunk = isUiChunk \|\| NOTICE_EXTERNALIZED_NON_UI_CHUNKS\.includes\(chunkTarget\)/);
    expect(cfg).toMatch(/plugins: isUiChunk \? \[svelte\(\), externalizeExamNoticeKit\(\)\] : isNoticeExternalizedChunk \? \[externalizeExamNoticeKit\(\)\] : \[\]/);
    // externalize 虚拟模块只读主包挂载的同一实例，不创建新全局键。
    expect(cfg).toContain('const __kit = (typeof globalThis !== \'undefined\' && globalThis.__lvExamNoticeKit) || (typeof window !== \'undefined\' && window.__lvExamNoticeKit) || {};');
    const index = read("src/index.ts");
    expect(index).toContain("__lvExamNoticeKit: lvNoticeKitNamespace");
    expect((index.match(/__lvExamNoticeKit/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it.each(NON_UI_NOTICE_CHUNKS)("loadChunk('%s') loads shared libs first, then injects the chunk once", async (name) => {
    const injected: string[] = [];
    const registryKey = `siyuan-exam:${name}`;
    const fakeChunk = { marker: name };
    const mod = await loadChunk(name as ChunkName, {
      version: "2026.12.70",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (chunkName) => {
        injected.push(chunkName);
        if (chunkName === "libs") {
          (window as any).__lvLibs = { lvAiRouter: {} };
          (window as any).__lvChunks = { ...(window as any).__lvChunks, "siyuan-exam:libs": { shared: ["lvAiRouter"] } };
        } else {
          (window as any).__lvChunks = { ...(window as any).__lvChunks, [registryKey]: fakeChunk };
        }
      },
      cssInjector: () => {},
    });
    expect(injected).toEqual(["libs", name]);
    expect(mod).toBe(fakeChunk);
    expect((window as any).__lvChunks[registryKey]).toBe(fakeChunk);
  });

  it("does not re-inject when libs and the chunk are already registered", async () => {
    (window as any).__lvLibs = { lvAiRouter: {} };
    const existing = { cached: true };
    (window as any).__lvChunks = { "siyuan-exam:libs": { shared: ["lvAiRouter"] }, "siyuan-exam:samples": existing };
    const injected: string[] = [];
    const mod = await loadChunk("samples", {
      version: "2026.12.70",
      baseCandidates: ["/plugins/siyuan-exam/"],
      scriptInjector: async (n) => { injected.push(n); },
    });
    expect(mod).toBe(existing);
    expect(injected).toEqual([]);
  });
});
