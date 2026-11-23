import { describe, it, expect, vi } from "vitest";
import { HostBridge } from "../src/bridge/hostBridge";
import { KernelApiClient } from "../src/kernel/client";
import type { KernelTransport } from "../src/kernel/client";
import { ExamApp } from "../src/app";

function createMockTransport(handlers: Record<string, any> = {}): KernelTransport {
  return {
    async post(endpoint: string, payload: unknown) {
      if (handlers[endpoint]) {
        const res = typeof handlers[endpoint] === "function" ? handlers[endpoint](payload) : handlers[endpoint];
        return { code: 0, msg: "", data: res };
      }
      return { code: 0, msg: "", data: {} };
    },
  };
}

describe("HostBridge (S1 宿主独立网桥)", () => {
  it("基础实例化与方法单向委托（无递归调用）", async () => {
    const transport = createMockTransport({
      "/api/query/sql": (p: any) => [{ count: 42, stmt: p.stmt }],
      "/api/attr/getBlockAttrs": { "custom-exam-id": "q-101", "custom-exam-status": "active" },
      "/api/attr/setBlockAttrs": {},
      "/api/system/version": { version: "3.8.8" },
      "/api/lute/md2html": { html: "<p>test</p>" },
      "/api/riff/getRiffDecks": [{ id: "deck-1", name: "错题卡包" }],
    });

    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);

    // 1. SQL 委托
    const rows = await bridge.sql<{ count: number }>("SELECT count(*) FROM blocks");
    expect(rows).toEqual([{ count: 42, stmt: "SELECT count(*) FROM blocks" }]);

    // 2. IAL 属性读取
    const attrs = await bridge.getBlockAttrs("block-1");
    expect(attrs["custom-exam-id"]).toBe("q-101");

    // 3. IAL 属性写入
    await expect(bridge.setExamAttrs("block-1", { status: "mastered" })).resolves.toBeUndefined();

    // 4. 收藏属性
    await expect(bridge.setExamFav("block-1", true)).resolves.toBeUndefined();

    // 5. 探针能力
    const probe = await bridge.probe();
    expect(probe.kernelOk).toBe(true);
    expect(probe.version).toBe("3.8.8");

    // 6. Riff 牌组
    const decks = await bridge.getRiffDecks();
    expect(decks).toEqual([{ id: "deck-1", name: "错题卡包" }]);
  });

  it("宿主环境感知与移动端降级保护", () => {
    const transport = createMockTransport();
    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);

    // 在 Node/JSDOM 测试环境默认非移动端
    expect(bridge.isMobile()).toBe(false);
  });

  it("ExamApp 生产组装依赖真实持有 HostBridge", () => {
    const transport = createMockTransport();
    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);

    const storage = {
      load: vi.fn().mockResolvedValue(undefined),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const app = new ExamApp({ client, storage, bridge });
    expect(app.bridge).toBe(bridge);
    expect(typeof app.bridge.sql).toBe("function");
    expect(typeof app.bridge.setExamAttrs).toBe("function");
  });

  it("ExamApp 生产路径真实经由 HostBridge 执行 SQL 与 IAL 调用（非影子态）", async () => {
    const transport = createMockTransport({
      "/api/attr/setBlockAttrs": {},
      "/api/system/version": { version: "3.8.8" },
      "/api/lute/md2html": { html: "<p>test</p>" },
      "/api/query/sql": [{ count: 1 }],
      "/api/riff/getRiffDecks": [],
    });
    const client = new KernelApiClient(transport);
    const bridge = new HostBridge(client);

    const setFavSpy = vi.spyOn(bridge, "setExamFav");
    const probeSpy = vi.spyOn(bridge, "probe");

    const storage = {
      load: vi.fn().mockResolvedValue(undefined),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const app = new ExamApp({ client, storage, bridge });
    await app.init();
    expect(probeSpy).toHaveBeenCalled();

    await app.toggleFav({ id: "q-1", blockId: "block-1", type: "single", stem: "题" } as any);
    expect(setFavSpy).toHaveBeenCalledWith("block-1", true);
  });

  it("负向架构守卫：断言全仓 src/ 源码业务路径零残留 deps.client（仅允许 app.ts 装配构造处）", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    function walkDir(dir: string): string[] {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...walkDir(full));
        } else if (/\.(ts|svelte)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    }

    const srcFiles = walkDir(path.resolve(__dirname, "../src"));
    const offenders: Array<{ file: string; line: number; text: string }> = [];

    for (const file of srcFiles) {
      const rel = path.relative(path.resolve(__dirname, ".."), file).replace(/\\/g, "/");
      const content = fs.readFileSync(file, "utf8");
      const lines = content.split("\n");
      lines.forEach((l: string, idx: number) => {
        if (/deps\.client/.test(l)) {
          // 仅允许 src/app.ts 中的网桥构造装配行
          if (rel === "src/app.ts" && l.includes("this.bridge = deps.bridge ?? new HostBridge(deps.client);")) {
            return;
          }
          offenders.push({ file: rel, line: idx + 1, text: l.trim() });
        }
      });
    }

    expect(offenders).toEqual([]);
  });
});
