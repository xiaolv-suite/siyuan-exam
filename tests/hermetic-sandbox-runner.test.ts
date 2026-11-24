import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertSelfStartedSandboxOnly,
  findChromePidsForProfile,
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
      if (pid === 44444) return null; // kernel exited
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

describe("hermetic-sandbox-runner 负例与 Fail-Closed 守卫", () => {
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

  it("3. 漏登记浏览器 PID（browserLaunchStarted 且 0 登记）时 fail-closed 保留目录与 .xiaolv-sandbox.json 且抛错", async () => {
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
          // 故意漏掉 registerBrowserPid，模拟 0 PID 情况
        },
      ),
    ).rejects.toThrow(/SANDBOX-CLEANUP-UNVERIFIED/);

    expect(fakeShared.deletedDirs).toHaveLength(0);
    expect(fs.existsSync(capturedRunDir)).toBe(true);
    expect(fs.existsSync(path.join(capturedRunDir, ".xiaolv-sandbox.json"))).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("4. 关窗 context.close() 失败（markBrowserCloseError）时 fail-closed 保留目录且抛错不吞异常", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-neg2-"));
    const fakeShared = makeFakeShared(tempRoot);
    let capturedRunDir = "";

    await expect(
      runInVerifiedHermeticSandbox(
        {
          port: 32502,
          runId: "neg-close-error",
          runsRoot: tempRoot,
          shared: fakeShared,
          registerSignals: false,
        },
        async ({ run, markBrowserLaunchStarted, registerBrowserPid, markBrowserCloseError }) => {
          capturedRunDir = run.runDir;
          markBrowserLaunchStarted();
          registerBrowserPid(55555);
          markBrowserCloseError(new Error("CTX_CLOSE_FAILED"));
        },
      ),
    ).rejects.toThrow(/Browser context close failed: CTX_CLOSE_FAILED/);

    expect(fakeShared.deletedDirs).toHaveLength(0);
    expect(fs.existsSync(capturedRunDir)).toBe(true);
    expect(fs.existsSync(path.join(capturedRunDir, ".xiaolv-sandbox.json"))).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("5. 信号中断路径 performEmergencyCleanup 在未登记浏览器时传 runDir='' 保留沙箱目录", () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "exam-sb-neg3-"));
    const fakeShared = makeFakeShared(tempRoot);
    const run = fakeShared.createSandboxRun({ runId: "neg-signal-preserve", port: 32503 });

    const out = performEmergencyCleanup({
      shared: fakeShared,
      run,
      spawned: { pid: 44444 },
      browserEntries: [],
      browserLaunchStarted: true,
    });

    expect(out.browsersCleared).toBe(false);
    expect(out.dirDeleted).toBe(false);
    expect(out.preservedForDoctor).toBe(true);
    expect(fakeShared.emergencyCalls[0].run.runDir).toBe("");
    expect(fs.existsSync(path.join(run.runDir, ".xiaolv-sandbox.json"))).toBe(true);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });
});
