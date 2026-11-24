import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertSelfStartedSandboxOnly,
  findChromePidsForProfile,
  launchVerifiedBrowserContext,
  performEmergencyCleanup,
  runInVerifiedHermeticSandbox,
} from "../scripts/lib/hermetic-sandbox-runner.mjs";

function makeFakeShared(tempRoot: string) {
  const createdRuns = new Map<string, any>();
  const emergencyCalls: any[] = [];
  const deletedDirs: string[] = [];

  return {
    createdRuns,
    emergencyCalls,
    deletedDirs,
    assertValidPort: vi.fn((p: number) => {
      if (!Number.isInteger(p) || p < 32000 || p > 32999) throw new Error("BAD_PORT");
    }),
    captureHostConfigHashes: vi.fn(() => ({ workspaceJson: "aaa", portJson: "bbb" })),
    assertHostUnchanged: vi.fn(() => ({ ok: true })),
    createSandboxRun: vi.fn(({ runId, port }: { runId: string; port: number }) => {
      const runDir = path.join(tempRoot, runId);
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(path.join(runDir, ".xiaolv-sandbox.json"), JSON.stringify({ runId, port }), "utf8");
      const run = {
        runId,
        port,
        runDir,
        wsDir: path.join(runDir, "ws"),
        homeDir: path.join(runDir, "home"),
        tmpDir: path.join(runDir, "tmp"),
        browserProfileDir: path.join(runDir, "browser-profile"),
        baseURL: `http://127.0.0.1:${port}`,
      };
      fs.mkdirSync(run.wsDir, { recursive: true });
      fs.mkdirSync(run.browserProfileDir, { recursive: true });
      createdRuns.set(runId, run);
      return run;
    }),
    startIsolatedKernel: vi.fn(async ({ run, onSpawn }: any) => {
      const info = { pid: 44444, port: run.port, expectedMarker: { kernelPid: 44444 } };
      onSpawn?.(info);
      return { ...info, version: "3.8.12", child: { exitCode: null } };
    }),
    stopIsolatedKernel: vi.fn(async () => ({
      httpExitSent: true,
      skippedExitedChild: false,
      skippedUnverifiedBarePid: false,
      skippedOnPreKillReverify: false,
      probeError: null,
    })),
    inspectProcessIdentity: vi.fn((pid: number) => {
      if (pid === 44444) return null;
      if (pid === 55555) {
        return {
          pid: 55555,
          name: "chrome.exe",
          executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          creationTimeMs: 1000,
        };
      }
      return null;
    }),
    verifyBrowserProcessOwnership: vi.fn((proc: any) => ({
      owned: Boolean(proc && proc.pid === 55555),
      reason: proc?.pid === 55555 ? "ok" : "mismatch",
    })),
    cleanupVerifiedBrowserPids: vi.fn(async (entries: any[]) =>
      entries.map((e) => ({ pid: e.pid, terminated: true, released: true })),
    ),
    waitForPortFree: vi.fn(async () => true),
    safeDeleteSandboxRun: vi.fn((run: any) => {
      deletedDirs.push(run.runDir);
      fs.rmSync(run.runDir, { recursive: true, force: true });
      return true;
    }),
    emergencyCleanupSandbox: vi.fn((args: any) => {
      emergencyCalls.push(args);
      return {
        kernelCleared: true,
        browsersCleared: true,
        dirDeleted: Boolean(args.run?.runDir),
        preservedForDoctor: !args.run?.runDir,
      };
    }),
  };
}

describe("hermetic-sandbox-runner 负例、5 路信号与 Fail-Closed 守卫", () => {
  it("1. 严禁通过 --base/--token 或环境变量附着外部实例", () => {
    expect(() => assertSelfStartedSandboxOnly({ argv: ["--base=http://127.0.0.1:6806"], env: {} })).toThrow(/SANDBOX-ONLY/);
    expect(() => assertSelfStartedSandboxOnly({ argv: [], env: { SIYUAN_TOKEN: "abc" } })).toThrow(/SANDBOX-ONLY/);
    expect(() => assertSelfStartedSandboxOnly({ argv: [], env: {} })).not.toThrow();
  });

  it("2. findChromePidsForProfile 在探针异常或输出损坏时 fail-closed 抛错，不返回空数组", () => {
    expect(() =>
      findChromePidsForProfile("C:\\Temp\\prof", {
        execSyncFn: () => {
          throw new Error("CIM_FAIL");
        },
      }),
    ).toThrow(/SANDBOX-BROWSER-PROBE-FAILED/);

    expect(() =>
      findChromePidsForProfile("C:\\Temp\\prof", {
        execSyncFn: () => "{not-json",
      }),
    ).toThrow(/SANDBOX-BROWSER-PROBE-FAILED/);
  });

  it("3. launchVerifiedBrowserContext 在 ctx 启动后探针失败/0 PID 时立即关闭 ctx 防泄漏，且若 close 也失败则抛 AggregateError", async () => {
    const closeOk = vi.fn(async () => undefined);
    const markStarted = vi.fn();
    const markUnverified = vi.fn();
    const markCloseErr = vi.fn();
    const registerPid = vi.fn();

    // 3a. 0 PID 匹配：关闭已启动 ctx
    await expect(
      launchVerifiedBrowserContext({
        chromium: { launchPersistentContext: vi.fn(async () => ({ close: closeOk })) },
        run: { browserProfileDir: "C:\\Temp\\prof-a" },
        chromePath: "C:\\Chrome\\chrome.exe",
        findChromePidsForProfileFn: () => [],
        markBrowserLaunchStarted: markStarted,
        markBrowserUnverified: markUnverified,
        markBrowserCloseError: markCloseErr,
        registerBrowserPid: registerPid,
      }),
    ).rejects.toThrow(/0 chrome PIDs matched/);
    expect(markStarted).toHaveBeenCalledTimes(1);
    expect(markUnverified).toHaveBeenCalledWith("0_matched_chrome_pids");
    expect(closeOk).toHaveBeenCalledTimes(1);

    // 3b. 探针失败且 close 也失败：不吞 close 错误，抛出 AggregateError 包含双错
    const closeFail = vi.fn(async () => {
      throw new Error("CLOSE_ERR_ON_PROBE_FAIL");
    });
    let caught: unknown;
    try {
      await launchVerifiedBrowserContext({
        chromium: { launchPersistentContext: vi.fn(async () => ({ close: closeFail })) },
        run: { browserProfileDir: "C:\\Temp\\prof-b" },
        chromePath: "C:\\Chrome\\chrome.exe",
        findChromePidsForProfileFn: () => {
          throw new Error("PROBE_ERR");
        },
        markBrowserLaunchStarted: markStarted,
        markBrowserUnverified: markUnverified,
        markBrowserCloseError: markCloseErr,
        registerBrowserPid: registerPid,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors.map((e: any) => e.message)).toEqual([
      "PROBE_ERR",
      "CLOSE_ERR_ON_PROBE_FAIL",
    ]);
    expect(markCloseErr).toHaveBeenCalledTimes(1);
  });

  it("4. 漏登记浏览器 PID（browserLaunchStarted 且 0 登记）时 fail-closed 保留目录与 .xiaolv-sandbox.json 且抛错", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-neg1-"));
    const fakeShared = makeFakeShared(tempRoot);
    let capturedRunDir = "";

    await expect(
      runInVerifiedHermeticSandbox(
        {
          port: 32501,
          runId: "neg-unregistered-browser",
          runsRoot: tempRoot,
          shared: fakeShared,
          registerSignals: false,
        },
        async ({ run, markBrowserLaunchStarted }) => {
          capturedRunDir = run.runDir;
          markBrowserLaunchStarted();
        },
      ),
    ).rejects.toThrow(/SANDBOX-CLEANUP-UNVERIFIED/);

    expect(fakeShared.deletedDirs).toHaveLength(0);
    expect(fs.existsSync(capturedRunDir)).toBe(true);
    expect(fs.existsSync(path.join(capturedRunDir, ".xiaolv-sandbox.json"))).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("5. body 失败且 context.close() 也失败时以 AggregateError 保留双错并保留沙箱目录", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-neg2-"));
    const fakeShared = makeFakeShared(tempRoot);
    let capturedRunDir = "";

    let caught: unknown;
    try {
      await runInVerifiedHermeticSandbox(
        {
          port: 32502,
          runId: "neg-dual-error",
          runsRoot: tempRoot,
          shared: fakeShared,
          registerSignals: false,
        },
        async ({ run, markBrowserLaunchStarted, registerBrowserPid, markBrowserCloseError }) => {
          capturedRunDir = run.runDir;
          markBrowserLaunchStarted();
          registerBrowserPid(55555);
          try {
            throw new Error("BODY_FAILED");
          } catch (bodyErr) {
            markBrowserCloseError(new Error("CTX_CLOSE_FAILED"));
            throw new AggregateError([bodyErr, new Error("CTX_CLOSE_FAILED")], "dual error");
          }
        },
      );
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(AggregateError);
    const messages = JSON.stringify((caught as AggregateError).errors.map((e: any) => e.message));
    expect(messages).toContain("BODY_FAILED");
    expect(messages).toContain("CTX_CLOSE_FAILED");
    expect(messages).toContain("Browser context close failed: CTX_CLOSE_FAILED");
    expect(fakeShared.deletedDirs).toHaveLength(0);
    expect(fs.existsSync(capturedRunDir)).toBe(true);
    expect(fs.existsSync(path.join(capturedRunDir, ".xiaolv-sandbox.json"))).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("6. 5 路信号与异常处理器 (SIGINT / SIGBREAK / SIGTERM / uncaughtException / unhandledRejection) 全路径触发 fail-closed 保留目录", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-5sig-"));
    const fakeShared = makeFakeShared(tempRoot);

    const registeredHandlers = new Map<string, (...args: any[]) => any>();
    const origOnce = process.once.bind(process);
    const origRemove = process.removeListener.bind(process);
    const onceSpy = vi.spyOn(process, "once").mockImplementation(((ev: string, fn: any) => {
      if (["SIGINT", "SIGBREAK", "SIGTERM", "uncaughtException", "unhandledRejection"].includes(ev)) {
        registeredHandlers.set(ev, fn);
        return process;
      }
      return origOnce(ev as any, fn);
    }) as any);
    const removeSpy = vi.spyOn(process, "removeListener").mockImplementation(((ev: string, fn: any) => {
      if (["SIGINT", "SIGBREAK", "SIGTERM", "uncaughtException", "unhandledRejection"].includes(ev)) {
        return process;
      }
      return origRemove(ev as any, fn);
    }) as any);
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as any);

    const emergencyResults: any[] = [];
    let capturedRunDir = "";

    try {
      await runInVerifiedHermeticSandbox(
        {
          port: 32504,
          runId: "neg-5-signals",
          runsRoot: tempRoot,
          shared: fakeShared,
          registerSignals: true,
          onEmergencyCleanup: (out: any) => emergencyResults.push(out),
        },
        async ({ run, markBrowserLaunchStarted }) => {
          capturedRunDir = run.runDir;
          markBrowserLaunchStarted();

          expect([...registeredHandlers.keys()].sort()).toEqual([
            "SIGBREAK",
            "SIGINT",
            "SIGTERM",
            "uncaughtException",
            "unhandledRejection",
          ]);

          registeredHandlers.get("SIGINT")!();
          expect(exitSpy).toHaveBeenLastCalledWith(130);

          registeredHandlers.get("SIGBREAK")!();
          expect(exitSpy).toHaveBeenLastCalledWith(131);

          registeredHandlers.get("SIGTERM")!();
          expect(exitSpy).toHaveBeenLastCalledWith(143);

          expect(() => registeredHandlers.get("uncaughtException")!(new Error("UNCAUGHT_BOOM"))).toThrow("UNCAUGHT_BOOM");
          expect(() => registeredHandlers.get("unhandledRejection")!("UNHANDLED_REASON")).toThrow("UNHANDLED_REASON");
        },
      ).catch(() => {
        /* 0 registered browser PIDs triggers expected fail-closed cleanup error */
      });
    } finally {
      onceSpy.mockRestore();
      removeSpy.mockRestore();
      exitSpy.mockRestore();
    }

    expect(emergencyResults).toHaveLength(5);
    for (const r of emergencyResults) {
      expect(r.browsersCleared).toBe(false);
      expect(r.dirDeleted).toBe(false);
      expect(r.preservedForDoctor).toBe(true);
    }
    expect(fs.existsSync(capturedRunDir)).toBe(true);
    expect(fs.existsSync(path.join(capturedRunDir, ".xiaolv-sandbox.json"))).toBe(true);

    // 同步直测 performEmergencyCleanup 保留行为
    const directOut = performEmergencyCleanup({
      shared: fakeShared,
      run: { runDir: capturedRunDir, port: 32504, browserProfileDir: path.join(capturedRunDir, "browser-profile") },
      spawned: { pid: 44444 },
      browserEntries: [],
      browserLaunchStarted: true,
    });
    expect(directOut.preservedForDoctor).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });
});
