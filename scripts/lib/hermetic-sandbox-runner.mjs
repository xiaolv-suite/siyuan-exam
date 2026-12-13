/**
 * 小驴考试 · Wave 0-B 共享隔离沙箱接入层
 *
 * 直接复用 D:\思源插件\scripts\e2e\shared\hermetic-sandbox.mjs 全部 14 项安全不变量，
 * 并在退出/中断路径中强制执行 fail-closed 清理门控：
 * 1. 仅允许自起并验证归属的沙箱（拒绝 --base/--token/SIYUAN_BASE_URL/SIYUAN_TOKEN 与任意外部附着）；
 * 2. 冲突端口零连接、零 HTTP、零强杀；
 * 3. 浏览器严禁回退至不受共享守卫识别的 Playwright Chromium，仅用 CHROME_PATH + browserProfileDir；
 * 4. 启动尝试已开始但浏览器 PID 枚举失败/匹配 0 个/身份登记失败/关窗失败，或内核/端口释放不确定时，
 *    严格置 browsersCleared/kernelCleared = false 并保留沙箱目录与 .xiaolv-sandbox.json 供 doctor 恢复，且非零退出。
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ENV_SHARED_SANDBOX = process.env.XIAOLV_E2E_SHARED_SANDBOX;
const DEFAULT_SHARED_SANDBOX = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "scripts",
  "e2e",
  "shared",
  "hermetic-sandbox.mjs",
);
const FALLBACK_SHARED_SANDBOX = path.join(process.env.XIAOLV_E2E_ROOT || "D:\\思源插件", "scripts", "e2e", "shared", "hermetic-sandbox.mjs");
export const SHARED_SANDBOX_PATH = ENV_SHARED_SANDBOX
    ? path.resolve(ENV_SHARED_SANDBOX)
    : (fs.existsSync(DEFAULT_SHARED_SANDBOX) ? DEFAULT_SHARED_SANDBOX : FALLBACK_SHARED_SANDBOX);

export async function loadSharedSandbox(sharedPath = SHARED_SANDBOX_PATH) {
  if (!fs.existsSync(sharedPath)) {
    throw new Error(`[SANDBOX-MISSING] Wave 0-B shared hermetic-sandbox.mjs not found: ${sharedPath}`);
  }
  try {
    return await import(/* @vite-ignore */ pathToFileURL(sharedPath).href);
  } catch {
    const req = createRequire(import.meta.url);
    return req(sharedPath);
  }
}

export function assertSelfStartedSandboxOnly({ argv = process.argv.slice(2), env = process.env } = {}) {
  const hasFlag = (flag) => argv.some((a) => a === flag || String(a).startsWith(`${flag}=`));
  if (hasFlag("--base") || hasFlag("--token") || env.SIYUAN_BASE_URL || env.SIYUAN_TOKEN) {
    throw new Error(
      "[SANDBOX-ONLY] e2e-isolated 仅允许自起并验证归属的隔离沙箱，禁止通过 --base/--token 或 SIYUAN_BASE_URL/SIYUAN_TOKEN 附着外部实例",
    );
  }
}

function isPortBindable(port) {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve(true)));
  });
}

export async function pickAvailableSandboxPort(shared) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const port = 32000 + Math.floor(Math.random() * 1000);
    try {
      shared.assertValidPort(port);
    } catch {
      continue;
    }
    if (shared.getListeningPids(port).size > 0) continue;
    if (await isPortBindable(port)) return port;
  }
  throw new Error("[SANDBOX-PORT] 无法在 32000–32999 分配空闲隔离端口");
}

/**
 * 枚举与沙箱 profile 匹配的受管 chrome.exe PID（fail-closed：枚举失败直接抛错，绝不静默返回 []）
 */
export function findChromePidsForProfile(
  browserProfileDir,
  {
    chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    execSyncFn = execFileSync,
  } = {},
) {
  if (!browserProfileDir) {
    throw new Error("[SANDBOX-BROWSER-PROBE-FAILED] Missing browserProfileDir");
  }
  const normTarget = path.resolve(browserProfileDir).toLowerCase().replace(/\\/g, "/");
  const normChrome = path.resolve(chromePath).toLowerCase().replace(/\\/g, "/");
  const cmd = `Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; exe = [string]$_.ExecutablePath; cmd = [string]$_.CommandLine } } | ConvertTo-Json -Compress`;
  let out;
  try {
    out = execSyncFn("pwsh", ["-NoProfile", "-Command", cmd], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    throw new Error(
      `[SANDBOX-BROWSER-PROBE-FAILED] Cannot enumerate chrome.exe processes: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
  if (!out) return { mainPids: [], subPids: [], allPids: [] };
  let parsed;
  try {
    parsed = JSON.parse(out);
  } catch (err) {
    throw new Error(
      `[SANDBOX-BROWSER-PROBE-FAILED] Invalid JSON from chrome process probe: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const mainSet = new Set();
  const subSet = new Set();
  for (const item of list) {
    const actualExe = item?.exe ? path.resolve(String(item.exe)).toLowerCase().replace(/\\/g, "/") : "";
    if (!actualExe || actualExe !== normChrome) continue;
    const rawCmd = String(item?.cmd || "");
    const m = rawCmd.match(/(?:^|\s)--user-data-dir=(?:"([^"]+)"|(\S+))/i);
    const actualProfile = m ? path.resolve(m[1] || m[2] || "").toLowerCase().replace(/\\/g, "/") : "";
    if (actualProfile && actualProfile === normTarget && Number.isInteger(item?.pid) && item.pid > 0) {
      if (/(?:^|\s)--type=/i.test(rawCmd)) {
        subSet.add(item.pid);
      } else {
        mainSet.add(item.pid);
      }
    }
  }
  const mainPids = [...mainSet];
  const subPids = [...subSet].filter((pid) => !mainSet.has(pid));
  return {
    mainPids,
    subPids,
    allPids: [...mainPids, ...subPids],
  };
}

function readSandboxMarkerSafe(run) {
  if (!run?.runDir) return null;
  try {
    const markerPath = path.join(run.runDir, ".xiaolv-sandbox.json");
    if (fs.existsSync(markerPath)) {
      return JSON.parse(fs.readFileSync(markerPath, "utf8"));
    }
  } catch {
    /* marker 缺失/损坏一律视为无标记，由调用方 fail-closed */
  }
  return null;
}

/**
 * 中断/异常路径紧急清退（Fail-Closed）：
 * - 若浏览器启动已开始但尚未完成 PID 核验登记（browserEntries.length === 0），
 *   或存在未核验/关窗失败状态，则只通过 Wave 0-B 共享守卫停止已核验进程，
 *   严禁删除沙箱目录与 .xiaolv-sandbox.json！
 */
export function performEmergencyCleanup({
  shared,
  run,
  spawned = null,
  browserEntries = [],
  browserLaunchStarted = false,
  browserUnverifiedReason = null,
  browserCloseError = null,
  releaseWaitMs = 2000,
}) {
  const browserStateUncertain = Boolean(
    (browserLaunchStarted && (!Array.isArray(browserEntries) || browserEntries.length === 0))
    || browserUnverifiedReason
    || browserCloseError,
  );

  if (!browserStateUncertain) {
    return shared.emergencyCleanupSandbox({ run, spawned, browserEntries, releaseWaitMs });
  }

  const markerFallback = spawned ? (spawned.expectedMarker || readSandboxMarkerSafe(run)) : null;
  const safeSpawned = spawned ? { ...spawned, expectedMarker: markerFallback } : null;
  // 传 runDir: "" 阻止共享 emergencyCleanupSandbox 删除目录与 marker，同时保留 run.port 与 run.browserProfileDir 用于停止已核验进程
  const noDeleteRun = { ...run, runDir: "" };
  const res = shared.emergencyCleanupSandbox({
    run: noDeleteRun,
    spawned: safeSpawned,
    browserEntries,
    releaseWaitMs,
  });
  return {
    ...res,
    browsersCleared: false,
    dirDeleted: false,
    preservedForDoctor: true,
    preserveReason:
      browserUnverifiedReason ||
      browserCloseError ||
      "browser_launch_started_without_verified_pids",
  };
}

/**
 * 启动受管 Chrome 并严格完成 PID 枚举与身份核验登记：
 * 若启动后 PID 探针抛错、0 PID 匹配或归属校验拒绝，先关闭已启动的 ctx（防 Chrome 泄漏），
 * 若 close 也失败则调用 markBrowserCloseError 并抛出 AggregateError 保留双错。
 */
export async function launchVerifiedBrowserContext({
  chromium,
  run,
  chromePath,
  headed = false,
  viewport = { width: 1440, height: 960 },
  serviceWorkers,
  extraBrowserArgs = [],
  findChromePidsForProfileFn = findChromePidsForProfile,
  markBrowserLaunchStarted,
  markBrowserUnverified,
  markBrowserCloseError,
  registerBrowserPid,
}) {
  markBrowserLaunchStarted?.();
  const ctx = await chromium.launchPersistentContext(run.browserProfileDir, {
    executablePath: chromePath,
    headless: !headed,
    viewport,
    ...(serviceWorkers ? { serviceWorkers } : {}),
    args: [
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-popup-blocking",
      "--disable-translate",
      "--disable-features=Translate,OptimizationHints,MediaRouter",
      `--window-size=${viewport.width},${viewport.height}`,
      ...extraBrowserArgs,
    ],
  });

  try {
    const probed = findChromePidsForProfileFn(run.browserProfileDir, { chromePath });
    const mainPids = Array.isArray(probed) ? probed : Array.isArray(probed?.mainPids) ? probed.mainPids : [];
    const subPids = Array.isArray(probed) ? [] : Array.isArray(probed?.subPids) ? probed.subPids : [];

    if (mainPids.length === 0) {
      markBrowserUnverified?.("0_main_chrome_pids");
      throw new Error(
        `[SANDBOX-BROWSER-UNVERIFIED] Expected exactly 1 main chrome.exe process (without --type=), got 0 (subprocesses=${subPids.length})`,
      );
    }
    if (mainPids.length > 1) {
      markBrowserUnverified?.(`multiple_main_chrome_pids:${mainPids.length}`);
      throw new Error(
        `[SANDBOX-BROWSER-UNVERIFIED] Expected exactly 1 main chrome.exe process (without --type=), got ${mainPids.length}: [${mainPids.join(", ")}]`,
      );
    }

    const chromePids = [...new Set([mainPids[0], ...subPids])];
    for (const bpid of chromePids) {
      registerBrowserPid(bpid);
    }
    return { ctx, mainPid: mainPids[0], subPids, chromePids };
  } catch (probeErr) {
    markBrowserUnverified?.(probeErr instanceof Error ? probeErr.message : String(probeErr));
    try {
      await ctx.close();
    } catch (closeErr) {
      markBrowserCloseError?.(closeErr);
      throw new AggregateError(
        [probeErr, closeErr],
        `[SANDBOX-BROWSER-UNVERIFIED] Probe/ownership failed and ctx.close() also failed: ${closeErr instanceof Error ? closeErr.message : String(closeErr)}`,
        { cause: closeErr },
      );
    }
    throw probeErr;
  }
}

/**
 * 托管受管 Chrome 上下文的完整生命周期（启动+唯一主进程核验 → 执行回调 → 必关 ctx 且不吞 close 异常）。
 * 若回调已抛出 bodyErr 且 ctx.close() 也抛错，则抛出 AggregateError([bodyErr, closeErr]) 保留双错。
 */
export async function runWithVerifiedBrowserContext(opts, fn) {
  const launched = await launchVerifiedBrowserContext(opts);
  let bodyErr = null;
  let result;
  try {
    result = await fn(launched);
  } catch (err) {
    bodyErr = err;
  }
  try {
    await launched.ctx.close();
  } catch (closeErr) {
    opts.markBrowserCloseError?.(closeErr);
    if (bodyErr) {
      throw new AggregateError(
        [bodyErr, closeErr],
        `[E2E] Body failed and context.close() also failed: ${closeErr instanceof Error ? closeErr.message : String(closeErr)}`,
        { cause: closeErr },
      );
    }
    throw closeErr;
  }
  if (bodyErr) throw bodyErr;
  return result;
}


function createExternalSandboxRun({ shared, workspacePath, runId, port }) {
    if (!workspacePath || !path.isAbsolute(workspacePath) || !fs.existsSync(workspacePath)) {
        throw new Error("[SANDBOX-INJECTION-FAIL-CLOSED] External workspace must be an existing absolute directory");
    }
    const canonical = fs.realpathSync(workspacePath);
    if (canonical.toLowerCase() !== path.resolve(workspacePath).toLowerCase()) {
        throw new Error("[SANDBOX-INJECTION-FAIL-CLOSED] External workspace resolves through a reparse point");
    }
    const markerPath = path.join(canonical, ".xiaolv-sandbox.json");
    if (!fs.existsSync(markerPath) || fs.lstatSync(markerPath).isSymbolicLink()) {
        throw new Error("[SANDBOX-INJECTION-FAIL-CLOSED] Missing shared sandbox marker");
    }
    const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
    if (marker.marker !== "xiaolv-wave0-sandbox" || marker.runId !== runId || Number(marker.port) !== Number(port) ||
        String(marker.canonicalRealpath).toLowerCase() !== canonical.toLowerCase()) {
        throw new Error("[SANDBOX-INJECTION-FAIL-CLOSED] Shared sandbox marker mismatch");
    }
    shared.assertValidPort(Number(port));
    const homeDir = path.join(canonical, ".xiaolv-e2e-home");
    const tmpDir = path.join(canonical, ".xiaolv-e2e-tmp");
    const browserProfileDir = path.join(canonical, ".xiaolv-e2e-browser-profile");
    for (const dir of [homeDir, tmpDir, browserProfileDir]) fs.mkdirSync(dir, { recursive: true });
    return {
        runId,
        port: Number(port),
        runDir: canonical,
        canonicalRealpath: canonical,
        wsDir: canonical,
        homeDir,
        tmpDir,
        browserProfileDir,
        baseURL: `http://127.0.0.1:${port}`,
        external: true,
    };
}

export async function runInVerifiedHermeticSandbox(
  {
    port,
    workspacePath = "",
    runId = `lvexam-${Date.now()}-${process.pid}`,
    runsRoot,
    extraArgs = ["--mode", "prod"],
    timeoutMs = 60000,
    prepareWorkspace = null,
    releaseWaitMs = 2000,
    shared: injectedShared = null,
    registerSignals = true,
    onEmergencyCleanup = null,
  },
  fn,
) {
  const shared = injectedShared ?? (await loadSharedSandbox());
  const chosenPort = port ?? (await pickAvailableSandboxPort(shared));
  shared.assertValidPort(chosenPort);

  const hostBefore = shared.captureHostConfigHashes();
  const run = workspacePath
    ? createExternalSandboxRun({ shared, workspacePath, runId, port: chosenPort })
    : shared.createSandboxRun({
      ...(runsRoot ? { runsRoot } : {}),
      runId,
      port: chosenPort,
    });

  let spawned = null;
  let kernel = null;
  let bodyThrew = false;
  let bodyErrorObj = null;
  const browserEntries = [];
  let browserLaunchStarted = false;
  let browserUnverifiedReason = null;
  let browserCloseError = null;
  const cleanupErrors = [];
  let dirDeleted;
  let exitError = null;
  let outcome = null;

  const emergencyCleanup = () => {
    try {
      const out = performEmergencyCleanup({
        shared,
        run,
        spawned,
        browserEntries,
        browserLaunchStarted,
        browserUnverifiedReason,
        browserCloseError,
        releaseWaitMs,
      });
      onEmergencyCleanup?.(out);
      return out;
    } catch {
      return { dirDeleted: false, preservedForDoctor: true };
    }
  };

  const onSigInt = () => {
    emergencyCleanup();
    process.exit(130);
  };
  const onSigBreak = () => {
    emergencyCleanup();
    process.exit(131);
  };
  const onSigTerm = () => {
    emergencyCleanup();
    process.exit(143);
  };
  const onUncaught = (err) => {
    emergencyCleanup();
    throw err;
  };
  const onUnhandled = (reason) => {
    emergencyCleanup();
    throw reason instanceof Error ? reason : new Error(String(reason));
  };

  if (registerSignals) {
    process.once("SIGINT", onSigInt);
    process.once("SIGBREAK", onSigBreak);
    process.once("SIGTERM", onSigTerm);
    process.once("uncaughtException", onUncaught);
    process.once("unhandledRejection", onUnhandled);
  }

  try {
    if (typeof prepareWorkspace === "function") {
      await prepareWorkspace(run);
    }

    // 启动前再次确认目标端口无人监听：若被占，startIsolatedKernel 零连接零HTTP抛错且不产生 spawned
    kernel = await shared.startIsolatedKernel({
      run,
      extraArgs,
      timeoutMs,
      onSpawn: (info) => {
        spawned = info;
      },
    });

    const markBrowserLaunchStarted = () => {
      browserLaunchStarted = true;
    };

    const markBrowserUnverified = (reason) => {
      browserUnverifiedReason = String(reason || "browser_unverified");
    };

    const markBrowserCloseError = (err) => {
      browserCloseError = err instanceof Error ? err.message : String(err || "browser_close_failed");
    };

    const registerBrowserPid = (p) => {
      if (!Number.isInteger(p) || p < 1) {
        browserUnverifiedReason = `invalid_browser_pid:${String(p)}`;
        throw new Error(`[SANDBOX-BROWSER-UNVERIFIED] ${browserUnverifiedReason}`);
      }
      let proc;
      try {
        proc = shared.inspectProcessIdentity(p);
      } catch (err) {
        browserUnverifiedReason = `browser_inspect_failed:${err instanceof Error ? err.message : String(err)}`;
        throw err;
      }
      const own = shared.verifyBrowserProcessOwnership(proc, run, proc?.creationTimeMs);
      if (!own.owned) {
        browserUnverifiedReason = `browser_ownership_failed:${own.reason}`;
        throw new Error(`[SANDBOX-BROWSER-UNVERIFIED] ${browserUnverifiedReason}`);
      }
      if (!browserEntries.some((b) => b.pid === p)) {
        browserEntries.push({ pid: p, createdAtMs: proc.creationTimeMs });
      }
    };

    const result = await fn({
      run,
      kernel,
      shared,
      hostBefore,
      markBrowserLaunchStarted,
      markBrowserUnverified,
      markBrowserCloseError,
      registerBrowserPid,
      triggerEmergencyCleanup: emergencyCleanup,
    });

    outcome = {
      result,
      run,
      hostBefore,
      hostAfter: shared.captureHostConfigHashes(),
    };
  } catch (err) {
    bodyThrew = true;
    bodyErrorObj = err;
  } finally {
    if (registerSignals) {
      process.removeListener("SIGINT", onSigInt);
      process.removeListener("SIGBREAK", onSigBreak);
      process.removeListener("SIGTERM", onSigTerm);
      process.removeListener("uncaughtException", onUncaught);
      process.removeListener("unhandledRejection", onUnhandled);
    }

    let browsersCleared;
    try {
      const browserResults = await shared.cleanupVerifiedBrowserPids(browserEntries, run, { releaseWaitMs });
      const allReleased = browserResults.every((r) => r.released === true);
      if (!allReleased) {
        const stuck = browserResults.filter((r) => !r.released);
        cleanupErrors.push(
          new Error(`[SANDBOX-CLEANUP-UNVERIFIED] Browser cleanup incomplete: ${JSON.stringify(stuck)}`),
        );
      }
      if (browserLaunchStarted) {
        if (browserEntries.length === 0) {
          cleanupErrors.push(
            new Error(
              `[SANDBOX-CLEANUP-UNVERIFIED] Browser launch started but 0 verified PIDs registered (${browserUnverifiedReason || "unverified"})`,
            ),
          );
        } else if (browserUnverifiedReason) {
          cleanupErrors.push(
            new Error(`[SANDBOX-CLEANUP-UNVERIFIED] Browser verification failed: ${browserUnverifiedReason}`),
          );
        } else if (browserCloseError) {
          cleanupErrors.push(
            new Error(`[SANDBOX-CLEANUP-UNVERIFIED] Browser context close failed: ${browserCloseError}`),
          );
        }
        browsersCleared = Boolean(
          browserEntries.length > 0 && !browserUnverifiedReason && !browserCloseError && allReleased,
        );
      } else {
        browsersCleared = Boolean(
          browserEntries.length === 0 && !browserUnverifiedReason && !browserCloseError && allReleased,
        );
      }
    } catch (e) {
      browsersCleared = false;
      cleanupErrors.push(e);
    }

    let kernelCleared;
    const kernelHandle = kernel || spawned;
    if (!kernelHandle) {
      kernelCleared = true;
    } else {
      let stopInfo = {
        httpExitSent: false,
        skippedExitedChild: false,
        skippedUnverifiedBarePid: false,
        skippedOnPreKillReverify: false,
        probeError: null,
      };
      try {
        stopInfo = await shared.stopIsolatedKernel({
          kernel: kernelHandle,
          port: run.port,
          expectedMarker: kernelHandle.expectedMarker || null,
        });
        if (stopInfo?.probeError) {
          cleanupErrors.push(new Error(stopInfo.probeError));
        }
      } catch (e) {
        cleanupErrors.push(e);
      }

      let kernelProcGone = false;
      const kPid = kernelHandle.pid || kernelHandle.child?.pid;
      if (kPid) {
        const deadline = Date.now() + releaseWaitMs;
        let lastProbeErr;
        while (true) {
          try {
            const proc = shared.inspectProcessIdentity(kPid);
            lastProbeErr = null;
            if (proc === null) {
              kernelProcGone = true;
              break;
            }
          } catch (e) {
            lastProbeErr = e instanceof Error ? e.message : String(e);
          }
          if (Date.now() >= deadline) {
            cleanupErrors.push(
              new Error(
                lastProbeErr
                  ? `[SANDBOX-CLEANUP-UNVERIFIED] Post-stop kernel inspect failed for PID ${kPid}: ${lastProbeErr}`
                  : `[SANDBOX-CLEANUP-UNVERIFIED] Kernel PID ${kPid} still present after stop`,
              ),
            );
            break;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
      } else {
        kernelProcGone = true;
      }

      let portFree;
      try {
        portFree = await shared.waitForPortFree(run.port, 5000);
        if (!portFree) {
          cleanupErrors.push(new Error(`[SANDBOX-CLEANUP-UNVERIFIED] Port ${run.port} still listening after stop`));
        }
      } catch (e) {
        portFree = false;
        cleanupErrors.push(e);
      }

      kernelCleared = Boolean(
        kernelProcGone &&
          portFree &&
          !stopInfo?.probeError &&
          !stopInfo?.skippedUnverifiedBarePid &&
          !stopInfo?.skippedOnPreKillReverify,
      );
    }

    // Fail-Closed：仅当浏览器句柄全部核验释放、内核已确认消失、端口空闲且身份核验通过时才删目录；
    // 否则严格保留沙箱目录与 .xiaolv-sandbox.json 供 doctor 安全排查恢复！
    if (browsersCleared && kernelCleared) {
      try {
        if (run.external) {
            // The shared orchestrator owns this directory and performs the final marker-verified delete.
            dirDeleted = true;
        } else {
            dirDeleted = shared.safeDeleteSandboxRun(run);
        }
      } catch (e) {
        dirDeleted = false;
        cleanupErrors.push(e);
      }
    } else {
      dirDeleted = false;
      cleanupErrors.push(
        new Error(
          `[SANDBOX-CLEANUP-PRESERVED] Preserving sandbox ${run.runDir} for doctor recovery (browsersCleared=${browsersCleared}, kernelCleared=${kernelCleared})`,
        ),
      );
    }

    const hostCheck = shared.assertHostUnchanged(hostBefore);
    if (!hostCheck.ok) {
      exitError = new Error(`[HOST-POLLUTION] Host config changed! ${JSON.stringify(hostCheck)}`);
    } else if (cleanupErrors.length > 0) {
      const cleanupMsg = cleanupErrors.map((e) => (e instanceof Error ? e.message : String(e))).join("; ");
      if (bodyThrew && bodyErrorObj) {
        const bodyList = bodyErrorObj instanceof AggregateError ? bodyErrorObj.errors : [bodyErrorObj];
        exitError = new AggregateError(
          [...bodyList, ...cleanupErrors],
          `Sandbox body failed and cleanup recorded errors (dirDeleted=${dirDeleted}): ${cleanupMsg}`,
        );
      } else {
        exitError = cleanupErrors.length === 1
          ? cleanupErrors[0]
          : new AggregateError(cleanupErrors, `Sandbox cleanup failed (${cleanupErrors.length} errors): ${cleanupMsg}`);
      }
    }
  }

  // Fail-Closed：清理/宿主污染错误优先于业务体错误（与旧 finally 内抛出的优先级一致）
  if (exitError) throw exitError;
  if (bodyThrew) throw bodyErrorObj;
  return outcome;
}
