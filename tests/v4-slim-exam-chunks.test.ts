// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  NON_CSS_CHUNKS,
  buildExamChunkBaseCandidates,
  invalidateChunk,
  loadChunk,
  loadPrintPro,
  type ChunkName,
} from "@/libs/chunk-loader";

const ROOT = join(import.meta.dirname, "..");

afterEach(() => {
  for (const name of [
    "print-pro",
    "paper-assemble",
    "pdf-crop",
    "studio-market",
    "studio-ai",
    "studio-materials",
    "studio-import",
    "bank-manager",
    "recite",
    "wrongbook",
    "analysis",
  ] as ChunkName[]) {
    invalidateChunk(name);
  }
});

describe("v4 确定性二级 IIFE 分包加载、缺失报错与重试（小驴考试）", () => {
  beforeEach(() => {
    // T-W1-08：这些用例聚焦目标分包注入/重试，共享 libs 底座视为已就位。
    (window as any).__lvLibs = { lvAiRouter: {} };
  });

  it("所有二级分包均禁用缓存回退并按候选路径依次尝试，全部缺失时显式报错且清理 DOM/注册表", async () => {
    const triedSrcs: string[] = [];
    const cssCalls: string[] = [];
    await expect(
      loadChunk("studio-import", {
        version: "2026.12.1",
        baseCandidates: ["/plugins/siyuan-exam/", "./plugins/siyuan-exam/", "./"],
        scriptInjector: async (name, baseUrl) => {
          triedSrcs.push(`${baseUrl}chunks/${name}.js`);
          throw new Error(`分包加载失败（${baseUrl}chunks/${name}.js）`);
        },
        cssInjector: (name, baseUrl) => {
          cssCalls.push(`${baseUrl}chunks/${name}.css`);
        },
      }),
    ).rejects.toThrow("分包加载失败");

    expect(triedSrcs).toEqual([
      "/plugins/siyuan-exam/chunks/studio-import.js",
      "./plugins/siyuan-exam/chunks/studio-import.js",
      "./chunks/studio-import.js",
    ]);
    expect(cssCalls).toEqual([]);
    expect((window as any).__lvChunks?.["siyuan-exam:studio-import"]).toBeUndefined();
  });

  it("分包脚本加载成功但未注册 window.__lvChunks[name] 导出时显式失败且不注入样式", async () => {
    const cssCalls: string[] = [];
    await expect(
      loadChunk("studio-ai", {
        version: "2026.12.1",
        baseCandidates: ["/plugins/siyuan-exam/"],
        scriptInjector: async () => {
          // 模拟脚本执行但缺失挂载导出
        },
        cssInjector: (name, baseUrl) => {
          cssCalls.push(`${baseUrl}chunks/${name}.css`);
        },
      }),
    ).rejects.toThrow("分包缺少有效注册导出：studio-ai");
    expect(cssCalls).toEqual([]);
  });

  it("首次加载失败后支持用户重试并从相对回退路径成功恢复", async () => {
    let attempt = 0;
    const mockMount = {
      mount: vi.fn(() => ({ destroy: vi.fn() })),
    };

    await expect(
      loadChunk("studio-market", {
        baseCandidates: ["/plugins/siyuan-exam/"],
        scriptInjector: async () => {
          attempt++;
          throw new Error("404 Not Found");
        },
      }),
    ).rejects.toThrow("404 Not Found");

    const mod = await loadChunk<typeof mockMount>("studio-market", {
      baseCandidates: ["/plugins/siyuan-exam/", "./plugins/siyuan-exam/"],
      scriptInjector: async (name, baseUrl) => {
        attempt++;
        if (baseUrl.startsWith("/")) {
          throw new Error("root path blocked");
        }
        (window as any).__lvChunks = { ...(window as any).__lvChunks, ["siyuan-exam:" + name]: mockMount };
      },
      cssInjector: () => {},
    });

    expect(attempt).toBe(3);
    expect(mod).toBe(mockMount);
    expect(buildExamChunkBaseCandidates()).toContain("./plugins/siyuan-exam/");
  });

  it("loadPrintPro 在显式注入器下走确定性 print-pro 分包通道，缺失显式抛错", async () => {
    await expect(
      loadPrintPro({
        baseCandidates: ["/plugins/siyuan-exam/"],
        scriptInjector: async () => {
          throw new Error("missing print-pro");
        },
      }),
    ).rejects.toThrow("missing print-pro");
  });

  it("build:chunks 产出的二级 IIFE 分包全部 0 require、0 :has(，且 practice.js 净瘦身 >= 500 KB", () => {
    const distChunksDir = join(ROOT, "dist/chunks");
    if (!existsSync(distChunksDir)) return;

    const plugin = JSON.parse(readFileSync(join(ROOT, "plugin.json"), "utf8"));
    const resources = Array.isArray(plugin.publish?.resources) ? (plugin.publish.resources as string[]) : [];

    for (const reqChunk of [
      "chunks/print-pro.js",
      "chunks/paper-assemble.js",
      "chunks/pdf-crop.js",
      "chunks/studio-market.js",
      "chunks/studio-ai.js",
      "chunks/studio-materials.js",
      "chunks/studio-import.js",
      "chunks/bank-manager.js",
      "chunks/recite.js",
      "chunks/wrongbook.js",
      "chunks/practice.js",
      "chunks/samples.js",
      "chunks/analysis.js",
    ]) {
      expect(resources).toContain(reqChunk);
      expect(existsSync(join(ROOT, "dist", reqChunk))).toBe(true);
    }

    // NON_CSS_CHUNKS 之外的每个分包都必须产出同名 CSS 并在 publish.resources 中声明（防 UI 分包漏样式 404）
    for (const file of readdirSync(distChunksDir)) {
      if (!file.endsWith(".js")) continue;
      const name = file.slice(0, -3) as ChunkName;
      if (NON_CSS_CHUNKS.has(name)) continue;
      expect(resources, `chunks/${name}.css must be declared in publish.resources`).toContain(`chunks/${name}.css`);
      expect(existsSync(join(distChunksDir, `${name}.css`)), `chunks/${name}.css must exist in dist/chunks`).toBe(true);
    }

    for (const file of readdirSync(distChunksDir)) {
      const fullPath = join(distChunksDir, file);
      if (file.endsWith(".js") || file.endsWith(".mjs")) {
        const js = readFileSync(fullPath, "utf8");
        const reqs = [...js.matchAll(/\brequire\(\s*(["'])([^"']+)\1\s*\)/g)].map((m) => m[2]);
        expect(reqs, `${file} must have 0 require`).toEqual([]);
        expect(js, `${file} must not leak bare specifier lv-exam-notice-kit`).not.toContain("lv-exam-notice-kit");
        const bareLvImports = [...js.matchAll(/\bimport\s*\(\s*["'`]((?:lv-[a-z0-9-]+|siyuan))["'`]\s*\)/g)].map((m) => m[1]);
        expect(bareLvImports, `${file} must have 0 unbundled external dynamic imports`).toEqual([]);
      } else if (file.endsWith(".css")) {
        const css = readFileSync(fullPath, "utf8");
        expect(css.match(/:has\(/g) ?? [], `${file} must have 0 :has(`).toEqual([]);
      }
    }

    const indexJs = readFileSync(join(ROOT, "dist/index.js"), "utf8");
    expect(indexJs).not.toContain("lv-exam-notice-kit");

    const practiceSize = statSync(join(ROOT, "dist/chunks/practice.js")).size;
    // 基线 1,782,230 B；目标净瘦身 >= 500 KB (<= 1,270,000 B)
    expect(practiceSize).toBeLessThanOrEqual(1_270_000);
  });

  it("WrongbookHost 用 Svelte 5 同步函数绑定桥接 8 个 $bindable，并剥离宿主专用回调（无异步 $effect 回显）", () => {
    const src = readFileSync(join(ROOT, "src/chunks/WrongbookHost.svelte"), "utf8");
    expect(src).not.toContain("$effect(");
    expect(src).not.toContain("BOUND_SYNC");
    expect(src).toContain("{...viewProps}");
    const bindings: Array<[string, string, string]> = [
      ["wbTab", "onwbTabChange", "WbTab"],
      ["wbReasonFilter", "onwbReasonFilterChange", "WbReasonFilter"],
      ["wbFilterStubborn", "onwbFilterStubbornChange", "boolean"],
      ["wbLadderFilter", "onwbLadderFilterChange", "string"],
      ["wbKpFilter", "onwbKpFilterChange", "string"],
      ["wbTagFilter", "onwbTagFilterChange", "string"],
      ["wbDocFilter", "onwbDocFilterChange", "string"],
      ["wbSortMode", "onwbSortModeChange", "WbSortMode"],
    ];
    for (const [name, cb, type] of bindings) {
      expect(src).toContain(`bind:${name}={() => currentProps.${name}, (v: ${type}) => { currentProps.${name} = v; currentProps.${cb}?.(v); }}`);
    }
  });

  it("BankDomainService.queryQuestionsTargeted 走定向下推查询，0 次触发 listQuestions 全库扫描", async () => {
    const { BankDomainService } = await import("@/domain/bankService");
    const listQuestionsSpy = vi.fn();
    const queryQuestionsTargetedSpy = vi.fn(async (scopes, query) => {
      expect(scopes).toHaveLength(2);
      expect(query.ids).toEqual(["q-42"]);
      return {
        total: 1,
        items: [
          {
            id: "q-42",
            type: "single" as const,
            stem: "极限定义",
            options: ["A", "B"],
            answer: "A",
            score: 1,
            origin: "manual" as const,
            hash: "h-42",
            createdAt: 1,
            blockId: "blk-42",
            rootId: "doc-42",
            hpath: "/高数",
          },
        ],
      };
    });

    const svc = new BankDomainService({
      bridge: {
        listQuestions: listQuestionsSpy,
        queryQuestionsTargeted: queryQuestionsTargetedSpy,
      } as any,
      storage: { save: vi.fn() } as any,
      ensureTier2Loaded: async () => {},
      assertStorageWritable: () => {},
      isKernelOnline: () => true,
      noteError: vi.fn(),
    });
    svc.setBanks([
      { id: "b-1", name: "高数", notebookId: "nb-1", createdAt: 1 },
      { id: "b-2", name: "线代", notebookId: "nb-2", rootHPath: "/线代", createdAt: 2 },
    ]);

    const res = await svc.queryQuestionsTargeted({ ids: ["q-42"], limit: 10, offset: 0 });
    expect(res.total).toBe(1);
    expect(res.items[0].id).toBe("q-42");
    expect(queryQuestionsTargetedSpy).toHaveBeenCalledTimes(1);
    expect(listQuestionsSpy).not.toHaveBeenCalled();
  });
});
