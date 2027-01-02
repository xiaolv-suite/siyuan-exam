/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { ExamApp } from "@/app";
import { StorageGateway, SyncConflictError } from "@/storage/storageGateway";
import { copyScratchpadText } from "@/ui/practice/services/scratchpadWorkflowService";
import {
  clearTracePulseOverlays,
  highlightTracePulse,
} from "@/ui/practice/services/tracebackService";

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, acc);
    else if (/\.(ts|js|svelte|scss|css)$/.test(name)) acc.push(full);
  }
  return acc;
}

function createMemoryStorage(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    adapter: {
      load: vi.fn(async (key: string) => data.get(key)),
      save: vi.fn(async (key: string, value: unknown) => {
        if (value === null || value === undefined) data.delete(key);
        else data.set(key, structuredClone(value));
      }),
    },
  };
}

describe("T-P0-02b + T-P0-03a: 跨端防回滚 / 非 HTTPS 复制 / 副窗 Portal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearTracePulseOverlays();
  });

  it("StorageGateway 写前乐观锁拦截双端并发覆盖，保护磁盘新数据", async () => {
    const store = createMemoryStorage({
      banks: [{ id: "b1", name: "设备A旧题库", notebookId: "nb1", createdAt: 1 }],
    });
    const gw = new StorageGateway(store.adapter);
    gw.enableOptimisticLock(true);
    const conflicts: string[] = [];
    gw.onSyncConflict((info) => conflicts.push(info.key));

    // 设备 A 读取并建立磁盘指纹基线
    const loaded = await gw.load<Array<{ id: string; name: string }>>("banks");
    expect(loaded?.[0].name).toBe("设备A旧题库");

    // 模拟设备 B 经同步写入更新版本到磁盘
    const remoteBanks = [{ id: "b1", name: "设备B新题库", notebookId: "nb1", createdAt: 2 }];
    store.data.set("banks", remoteBanks);

    // 设备 A 用旧内存尝试保存 → 必须抛出 SyncConflictError，禁止覆盖设备 B 数据
    await expect(
      gw.save("banks", [{ id: "b1", name: "设备A回滚写入", notebookId: "nb1", createdAt: 3 }]),
    ).rejects.toBeInstanceOf(SyncConflictError);
    expect(conflicts).toEqual(["banks"]);
    expect(store.data.get("banks")).toEqual(remoteBanks);

    // 热刷新登记新基线后，正常写入方可放行并推进基线
    gw.markBaseline("banks", remoteBanks);
    const merged = [{ id: "b1", name: "合并后题库", notebookId: "nb1", createdAt: 4 }];
    await gw.save("banks", merged);
    expect(store.data.get("banks")).toEqual(merged);
  });

  it("AppLifecycleService.handleSyncEnd 仅对磁盘指纹变化的键热刷新（无变化 0 重载）", async () => {
    const store = createMemoryStorage({
      banks: [{ id: "b1", name: "初始题库", notebookId: "nb1", createdAt: 1 }],
      "wrongbook/reasons": { q1: { reason: "careless" } },
    });
    const bridge = {
      probe: vi.fn(async () => ({ kernelOk: true, version: "3.9.1", md2html: true, query: true, riff: true })),
      listAllNotebooks: vi.fn(async () => [{ id: "nb1", name: "题库本", closed: false }]),
    } as any;
    const app = new ExamApp({ client: {} as any, storage: store.adapter, bridge });
    await app.init("dev-a");

    const invalidateSpy = vi.spyOn(app, "invalidate");
    // 1. 磁盘未变动 → 0 刷新、0 invalidate
    const unchanged = await app.lifecycle.handleSyncEnd();
    expect(unchanged.refreshedKeys).toEqual([]);
    expect(invalidateSpy).not.toHaveBeenCalled();

    // 2. 模拟另一设备改写 banks 与 wrongbook/reasons
    store.data.set("banks", [{ id: "b1", name: "远程更新题库", notebookId: "nb1", createdAt: 5 }]);
    store.data.set("wrongbook/reasons", { q1: { reason: "trap" } });

    const refreshed = await app.lifecycle.handleSyncEnd();
    expect(refreshed.refreshedKeys.sort()).toEqual(["banks", "wrongbook/reasons"]);
    expect(app.banks[0].name).toBe("远程更新题库");
    expect(app.wrongReasons.get("q1")).toBe("trap");
    expect(invalidateSpy).toHaveBeenCalledTimes(1);

    // 3. 基线已更新，再次 sync-end 应幂等跳过
    const second = await app.lifecycle.handleSyncEnd();
    expect(second.refreshedKeys).toEqual([]);
  });

  it("非 HTTPS 局域网无 navigator.clipboard 时，safeCopyText 降级 execCommand 复制成功", async () => {
    vi.stubGlobal("navigator", {});
    const execSpy = vi.fn(() => true);
    Object.defineProperty(document, "execCommand", { value: execSpy, configurable: true });
    const showMsg = vi.fn();
    const ok = await copyScratchpadText("局域网推导结果", showMsg, (k, fb) => fb ?? k, document);
    expect(ok).toBe(true);
    expect(execSpy).toHaveBeenCalledWith("copy");
    expect(showMsg).toHaveBeenCalledWith("scratchpad.copied", 2000, "info");
  });

  it("源码静态门禁：业务代码 0 裸 navigator.clipboard.writeText、0 裸 document.body.appendChild、0 硬编码 z-index:900", () => {
    const srcRoot = resolve(import.meta.dirname, "../src");
    const files = walkFiles(srcRoot).filter((f) => !f.replace(/\\/g, "/").includes("/src/libs/"));
    const bareClip: string[] = [];
    const bareBodyAppend: string[] = [];
    const z900: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      if (/navigator\.clipboard(?:\??\.writeText|\s*\.\s*writeText)/.test(content)) bareClip.push(file);
      if (/document\.body\.appendChild\s*\(/.test(content)) bareBodyAppend.push(file);
      if (/z-index\s*:\s*900\b/.test(content)) z900.push(file);
    }
    expect(bareClip).toEqual([]);
    expect(bareBodyAppend).toEqual([]);
    expect(z900).toEqual([]);
  });

  it("highlightTracePulse 使用 resolvePortalRoot 挂载到副窗 ownerDocument.body", async () => {
    vi.useFakeTimers();
    const secondaryDoc = document.implementation.createHTMLDocument("secondary");
    const block = secondaryDoc.createElement("div");
    block.setAttribute("data-node-id", "b-secondary-1");
    block.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, x: 10, y: 20, toJSON: () => ({}) }) as DOMRect;
    secondaryDoc.body.appendChild(block);

    highlightTracePulse("b-secondary-1", 500, block);
    vi.advanceTimersByTime(60);

    expect(secondaryDoc.body.querySelector(".lv-exam-trace-overlay")).not.toBeNull();
    expect(document.body.querySelector(".lv-exam-trace-overlay")).toBeNull();

    clearTracePulseOverlays(secondaryDoc.body);
    expect(secondaryDoc.body.querySelector(".lv-exam-trace-overlay")).toBeNull();
    vi.useRealTimers();
  });
});
