/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { ExamApp } from "../src/app";
import { KernelApiClient, KernelError } from "../src/kernel/client";
import { HostBridge } from "../src/bridge/hostBridge";
import { MemoryStorage } from "../src/core/attemptLog";
import { onExamEvent } from "../src/core/bus";

describe("ExamApp 内核断线与恢复状态机 (KernelConnectionStateMachine)", () => {
  let app: ExamApp;
  let probeMock: ReturnType<typeof vi.fn>;
  let events: any[];
  let unlisten: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    unlisten = onExamEvent("kernel-connection", (e: any) => {
      events.push(e.payload);
    });

    const client = new KernelApiClient({
      send: vi.fn(),
    } as any);
    const bridge = new HostBridge(client);
    probeMock = vi.fn().mockResolvedValue({ kernelOk: true, version: "3.8.8", md2html: true, query: true, riff: true });
    bridge.probe = probeMock;

    app = new ExamApp({
      client,
      bridge,
      storage: new MemoryStorage(),
    });
    app.setKernelOnline(true);
    events = []; // 清空初始状态事件
  });

  afterEach(() => {
    app?.stopOfflineReprobe();
    unlisten?.();
    vi.useRealTimers();
  });

  it("可重试错误 (retryable): 驱动内核置离线、启动后台重探、保留错误并派发 kernel-connection 事件", () => {
    const error = new KernelError("retryable", "/api/query/sql", "内核连接超时", null, undefined, "network");
    app.setKernelError(error);

    expect(app.kernelOnline).toBe(false);
    expect(app.lastKernelError).toBe(error);

    // 验证事件派发
    expect(events.length).toBeGreaterThanOrEqual(1);
    const lastEvent = events.at(-1);
    expect(lastEvent).toMatchObject({
      online: false,
      category: "network",
    });

    // 验证离线后台重探定时器已启动
    expect((app.lifecycle as any).offlineProbeTimer).not.toBeNull();
  });

  it("致命端点错误 (fatal): 表明内核可达，保持在线状态、记录错误并派发事件", () => {
    const fatalError = new KernelError("fatal", "/api/notebook/ls", "会话未授权", null, 401, "auth");
    app.setKernelError(fatalError);

    expect(app.kernelOnline).toBe(true);
    expect(app.lastKernelError).toBe(fatalError);

    expect(events.length).toBe(1);
    expect(events[0]).toMatchObject({
      online: true,
      category: "auth",
    });

    // fatal 错误不需要启动离线重探
    expect((app.lifecycle as any).offlineProbeTimer).toBeNull();
  });

  it("恢复在线: 清除旧错误、停止离线重探并派发恢复事件", () => {
    // 1. 先触发一次离线
    const retryError = new KernelError("retryable", "/api/query/sql", "网络中断", null, undefined, "network");
    app.setKernelError(retryError);
    expect(app.kernelOnline).toBe(false);
    expect(app.lastKernelError).toBe(retryError);
    expect((app.lifecycle as any).offlineProbeTimer).not.toBeNull();

    // 2. 恢复在线
    events = [];
    app.setKernelOnline(true);

    expect(app.kernelOnline).toBe(true);
    expect(app.lastKernelError).toBeNull();
    expect((app.lifecycle as any).offlineProbeTimer).toBeNull();

    expect(events.length).toBe(1);
    expect(events[0]).toEqual({ online: true });
  });

  it("后台重探定时器退避至 60s 触发探测成功时，自动翻转回在线并清空旧错误与定时器", async () => {
    // 1. 离线
    app.setKernelError(new KernelError("retryable", "/api/query/sql", "内核离线", null, undefined, "network"));
    expect(app.kernelOnline).toBe(false);
    probeMock.mockClear();

    // 2. 30s 内不提前重探
    await vi.advanceTimersByTimeAsync(30_000);
    expect(probeMock).not.toHaveBeenCalled();

    // 3. 快进至 60s 触发重探（light 模式）
    await vi.advanceTimersByTimeAsync(30_000);
    expect(probeMock).toHaveBeenCalledWith({ light: true });

    // 4. 验证已自愈恢复在线
    expect(app.kernelOnline).toBe(true);
    expect(app.lastKernelError).toBeNull();
    expect((app.lifecycle as any).offlineProbeTimer).toBeNull();
  });

  it("后台重探具备 document.hidden 门控与单飞防叠加", async () => {
    let resolveProbe!: (v: any) => void;
    probeMock.mockImplementation(() => new Promise((r) => { resolveProbe = r; }));

    app.setKernelError(new KernelError("retryable", "/api/query/sql", "内核离线", null, undefined, "network"));
    probeMock.mockClear();

    const origHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      expect(probeMock).not.toHaveBeenCalled();
    } finally {
      if (origHidden) Object.defineProperty(document, "hidden", origHidden);
      else delete (document as any).hidden;
    }

    // 页面可见后第 1 个 60s 发起单飞请求，第 2 个 60s 在未返回时不叠加并发
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probeMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probeMock).toHaveBeenCalledTimes(1);

    resolveProbe({ kernelOk: true, version: "3.8.8", md2html: true, query: true, riff: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(app.kernelOnline).toBe(true);
  });

  it("stopOfflineReprobe 正确排空定时器引用", () => {
    app.setKernelError(new KernelError("retryable", "/api/query/sql", "离线", null, undefined, "network"));
    expect((app.lifecycle as any).offlineProbeTimer).not.toBeNull();

    app.stopOfflineReprobe();
    expect((app.lifecycle as any).offlineProbeTimer).toBeNull();
  });
});
