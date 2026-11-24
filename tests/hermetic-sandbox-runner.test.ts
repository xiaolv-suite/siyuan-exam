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
  runWithVerifiedBrowserContext,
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
      if ([101, 102, 103, 55555].includes(pid)) {
        return {
          pid,
          name: "chrome.exe",
          executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          creationTimeMs: 1000,
        };
      }
      return null;
    }),
    verifyBrowserProcessOwnership: vi.fn((proc: any) => ({
      owned: Boolean(proc && [101, 102, 103, 55555].includes(proc.pid)),
      reason: proc ? "ok" : "mismatch",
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

describe("hermetic-sandbox-runner 唯一主进程门禁、双错与 5 路信号守卫", () => {
  it("1. 严禁通过 --base/--token 或环境变量附着外部实例", () => {
    expect(() => assertSelfStartedSandboxOnly({ argv: ["--base=http://127.0.0.1:6806"], env: {} })).toThrow(/SANDBOX-ONLY/);
    expect(() => assertSelfStartedSandboxOnly({ argv: [], env: { SIYUAN_TOKEN: "abc" } })).toThrow(/SANDBOX-ONLY/);
    expect(() => assertSelfStartedSandboxOnly({ argv: [], env: {} })).not.toThrow();
  });

  it("2. findChromePidsForProfile 精确区分无 --type= 主进程与 --type= 子进程，探针异常时 fail-closed 抛错", () => {
    const chromeExe = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const prof = "C:\\Temp\\prof-main";
    const probeJson = JSON.stringify([
      { pid: 101, exe: chromeExe, cmd: `"${chromeExe}" --no-first-run --user-data-dir="${prof}"` },
      { pid: 102, exe: chromeExe, cmd: `"${chromeExe}" --type=gpu-process --user-data-dir="${prof}"` },
      { pid: 103, exe: chromeExe, cmd: `"${chromeExe}" --type=renderer --user-data-dir="${prof}"` },
      { pid: 201, exe: chromeExe, cmd: `"${chromeExe}" --user-data-dir="C:\\Temp\\other-prof"` },
      { pid: 301, exe: "C:\\Other\\chrome.exe", cmd: `"C:\\Other\\chrome.exe" --user-data-dir="${prof}"` },
    ]);

    const res = findChromePidsForProfile(prof, {
      chromePath: chromeExe,
      execSyncFn: () => probeJson,
    });
    expect(res).toEqual({
      mainPids: [101],
      subPids: [102, 103],
      allPids: [101, 102, 103],
    });

    expect(() =>
      findChromePidsForProfile(prof, {
        execSyncFn: () => {
          throw new Error("CIM_FAIL");
        },
      }),
    ).toThrow(/SANDBOX-BROWSER-PROBE-FAILED/);

    expect(() =>
      findChromePidsForProfile(prof, {
        execSyncFn: () => "{not-json",
      }),
    ).toThrow(/SANDBOX-BROWSER-PROBE-FAILED/);
  });

  it("3. launchVerifiedBrowserContext 严格要求恰好 1 个无 --type= 主进程：1主+子进程放行 / 仅子进程0主拒绝 / 多主拒绝 / probe+close 双错 AggregateError", async () => {
    const registerPid = vi.fn();

    // 3a. 1 主 + 2 子进程放行并登记全部，且透传 serviceWorkers: "block"
    const close3a = vi.fn(async () => undefined);
    const launch3a = vi.fn(async () => ({ close: close3a }));
    const okLaunch = await launchVerifiedBrowserContext({
      chromium: { launchPersistentContext: launch3a },
      run: { browserProfileDir: "C:\\Temp\\prof-ok" },
      chromePath: "C:\\Chrome\\chrome.exe",
      serviceWorkers: "block",
      findChromePidsForProfileFn: () => ({ mainPids: [101], subPids: [102, 103], allPids: [101, 102, 103] }),
      markBrowserLaunchStarted: vi.fn(),
      markBrowserUnverified: vi.fn(),
      markBrowserCloseError: vi.fn(),
      registerBrowserPid: registerPid,
    });
    expect(launch3a).toHaveBeenCalledWith("C:\\Temp\\prof-ok", expect.objectContaining({ serviceWorkers: "block" }));
    expect(okLaunch.mainPid).toBe(101);
    expect(okLaunch.subPids).toEqual([102, 103]);
    expect(registerPid.mock.calls.map((c) => c[0])).toEqual([101, 102, 103]);

    // 3b. 仅子进程（0 主进程）拒绝且先关闭 ctx
    const close0Main = vi.fn(async () => undefined);
    const markUnverified0 = vi.fn();
    await expect(
      launchVerifiedBrowserContext({
        chromium: { launchPersistentContext: vi.fn(async () => ({ close: close0Main })) },
        run: { browserProfileDir: "C:\\Temp\\prof-0main" },
        chromePath: "C:\\Chrome\\chrome.exe",
        findChromePidsForProfileFn: () => ({ mainPids: [], subPids: [102, 103], allPids: [102, 103] }),
        markBrowserLaunchStarted: vi.fn(),
        markBrowserUnverified: markUnverified0,
        markBrowserCloseError: vi.fn(),
        registerBrowserPid: vi.fn(),
      }),
    ).rejects.toThrow(/Expected exactly 1 main chrome\.exe process.*got 0/);
    expect(markUnverified0).toHaveBeenCalledWith("0_main_chrome_pids");
    expect(close0Main).toHaveBeenCalledTimes(1);

    // 3c. 多主进程（>1 无 --type=）拒绝且先关闭 ctx
    const closeMultiMain = vi.fn(async () => undefined);
    const markUnverifiedMulti = vi.fn();
    await expect(
      launchVerifiedBrowserContext({
        chromium: { launchPersistentContext: vi.fn(async () => ({ close: closeMultiMain })) },
        run: { browserProfileDir: "C:\\Temp\\prof-multi" },
        chromePath: "C:\\Chrome\\chrome.exe",
        findChromePidsForProfileFn: () => ({ mainPids: [101, 202], subPids: [102], allPids: [101, 202, 102] }),
        markBrowserLaunchStarted: vi.fn(),
        markBrowserUnverified: markUnverifiedMulti,
        markBrowserCloseError: vi.fn(),
        registerBrowserPid: vi.fn(),
      }),
    ).rejects.toThrow(/Expected exactly 1 main chrome\.exe process.*got 2/);
    expect(markUnverifiedMulti).toHaveBeenCalledWith("multiple_main_chrome_pids:2");
    expect(closeMultiMain).toHaveBeenCalledTimes(1);

    // 3d. 探针失败且 close 也失败：抛出 AggregateError 包含双错
    const closeFail = vi.fn(async () => {
      throw new Error("CLOSE_ERR_ON_PROBE_FAIL");
    });
    const markCloseErr = vi.fn();
    let caught: unknown;
    try {
      await launchVerifiedBrowserContext({
        chromium: { launchPersistentContext: vi.fn(async () => ({ close: closeFail })) },
        run: { browserProfileDir: "C:\\Temp\\prof-b" },
        chromePath: "C:\\Chrome\\chrome.exe",
        findChromePidsForProfileFn: () => {
          throw new Error("PROBE_ERR");
        },
        markBrowserLaunchStarted: vi.fn(),
        markBrowserUnverified: vi.fn(),
        markBrowserCloseError: markCloseErr,
        registerBrowserPid: vi.fn(),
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

  it("5. 真实 fake context.close() 抛错触发 body + close 双错 AggregateError（不手调 markBrowserCloseError）且保留沙箱目录", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-neg2-"));
    const fakeShared = makeFakeShared(tempRoot);
    let capturedRunDir = "";

    const fakeClose = vi.fn(async () => {
      throw new Error("REAL_FAKE_CTX_CLOSE_FAILED");
    });
    const fakeChromium = {
      launchPersistentContext: vi.fn(async () => ({ close: fakeClose })),
    };

    let caught: unknown;
    try {
      await runInVerifiedHermeticSandbox(
        {
          port: 32502,
          runId: "neg-real-ctx-dual-error",
          runsRoot: tempRoot,
          shared: fakeShared,
          registerSignals: false,
        },
        async ({ run, markBrowserLaunchStarted, markBrowserUnverified, markBrowserCloseError, registerBrowserPid }) => {
          capturedRunDir = run.runDir;
          await runWithVerifiedBrowserContext(
            {
              chromium: fakeChromium,
              run,
              chromePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
              findChromePidsForProfileFn: () => ({ mainPids: [101], subPids: [102], allPids: [101, 102] }),
              markBrowserLaunchStarted,
              markBrowserUnverified,
              markBrowserCloseError,
              registerBrowserPid,
            },
            async () => {
              throw new Error("BODY_FAILED");
            },
          );
        },
      );
    } catch (e) {
      caught = e;
    }

    expect(fakeClose).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(AggregateError);
    const messages = (caught as AggregateError).errors.map((e: any) => e.message).join(" | ");
    expect(messages).toContain("BODY_FAILED");
    expect(messages).toContain("REAL_FAKE_CTX_CLOSE_FAILED");
    expect(messages).toContain("SANDBOX-CLEANUP-PRESERVED");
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
