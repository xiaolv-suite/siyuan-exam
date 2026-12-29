import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
// ============================================================
// renderer 运行时胶水：petal fetchSyncPost / plugin loadData/saveData
// → ExamApp 所需的 KernelTransport 与 StorageAdapter
// ============================================================
import { fetchSyncPost, Plugin } from "siyuan";
import { KernelApiClient, KernelError } from "./kernel/client";
import type { KernelTransport, RequestOptions } from "./kernel/client";
import { HostBridge } from "./bridge/hostBridge";
import { ExamApp } from "./app";
import type { ExamAppDeps } from "./app";
import type { StorageAdapter } from "./core/attemptLog";

// 通用内核请求超时：导入/同步等较重操作在 12s 下会被误杀并误翻离线标志；
// AI 推理走 aiChat 专用 120s 长超时（AI_CHAT_TIMEOUT_MS），不受此值约束。
const KERNEL_TIMEOUT_MS = 30_000;

export function isNonBlockingKernelUrl(url: string, options: RequestOptions = {}): boolean {
  return (
    url.startsWith("/api/ai/") ||
    url.startsWith("/api/network/") ||
    url === "/api/asset/ocr" ||
    url === "/api/asset/upload" ||
    (options.affectsConnection === false && (url.includes("/ai/") || url.includes("/network/")))
  );
}

export async function postWithTimeout(url: string, data: unknown, options: RequestOptions = {}): Promise<{ code: number; msg: string; data: unknown }> {
  if (options.signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortHandler: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    abortHandler = () => {
      ctrl.abort(options.signal?.reason);
      reject(new DOMException("Aborted", "AbortError"));
    };
    options.signal?.addEventListener("abort", abortHandler, { once: true });
  });
  // 防御性显式挂静默消费：Promise.race 会处理常规 promise rejection，但未来重构或非标准 thenable
  // 漏接时，外部取消/超时先落败后的迟到 rejection 仍不会外泄为 unhandledrejection。
  void aborted.catch(() => undefined);
  try {
    // 关键优化：AI 生成与 OCR/上传耗时较长，若使用 fetchSyncPost 会触发思源核心的全屏「Requesting...」阻塞遮罩，
    // 导致用户无法操作、无法看到精细进度。针对 AI 推理与 /api/asset/ocr、/api/asset/upload 等长请求，
    // 优先使用无全局遮罩的异步 fetch，并保留超时与 AbortSignal 取消控制。
    const isAiRequest = isNonBlockingKernelUrl(url, options);
    const isFormData = typeof FormData !== "undefined" && data instanceof FormData;
    const requestPromise = (isAiRequest && typeof fetch === "function")
      ? fetch(url, {
          method: "POST",
          ...(isFormData ? {} : { headers: { "Content-Type": "application/json" } }),
          body: isFormData ? (data as FormData) : JSON.stringify(data),
          signal: ctrl.signal,
        }).then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json() as Promise<{ code: number; msg: string; data: unknown }>;
        })
      // 第 4 参数 process=false：静默探测/降级查询不触发 fetchSyncPost 内置的宿主 toast
      // （processMessage 会把内核 code<0 的英文 msg 原样弹成错误提示）。
      : fetchSyncPost(url, data, undefined, options.silent === true ? false : undefined, ctrl.signal);
    // 防御性静默消费：底层请求在超时/外部取消先落败后仍可能迟到 rejection；显式消费不影响 race 结果。
    void requestPromise.catch(() => undefined);

    const effectiveTimeout = isAiRequest
      ? Math.max(options.timeoutMs ?? 0, 90_000)
      : (options.timeoutMs ?? KERNEL_TIMEOUT_MS);

    const race = await Promise.race([
      requestPromise,
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => {
          ctrl.abort();
          rej(new Error(`timeout after ${effectiveTimeout}ms`));
        }, effectiveTimeout);
      }),
      aborted,
    ]);
    return race as { code: number; msg: string; data: unknown };
  } finally {
    if (timer) clearTimeout(timer);
    if (abortHandler) options.signal?.removeEventListener("abort", abortHandler);
  }
}

function makeTransport(onConnectionChange?: (ok: boolean, error?: KernelError) => void): KernelTransport {
  let down = false; // 只在状态翻转时回调，避免每次失败都刷 UI
  const mark = (ok: boolean, error?: KernelError) => {
    if (down === !ok) return;
    down = !ok;
    onConnectionChange?.(ok, error);
  };
  const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(done, ms);
    function done() { signal?.removeEventListener("abort", abort); resolve(); }
    function abort() { clearTimeout(timer); signal?.removeEventListener("abort", abort); reject(new DOMException("Aborted", "AbortError")); }
    signal?.addEventListener("abort", abort, { once: true });
  });
  const SYNC_LOCK_MSG_RE = /正在应用同步改动|处理或取消恢复结束后可继续编辑|applying\s*sync|sync\s*(?:lock|in\s*progress)/i;
  const run = async (endpoint: string, payload: unknown, options: RequestOptions): Promise<{ code: number; msg: string; data: unknown }> => {
    const retries = options.retryable === false ? 0 : Math.min(3, Math.max(0, options.retries ?? 1));
    let last: unknown;
    let syncLockAttempts = 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (options.signal?.aborted) throw new KernelError("retryable", endpoint, "请求已取消", options.signal.reason);
      try {
        const res = await postWithTimeout(endpoint, payload, options);
        if (res.code !== 0) {
          if (res.code === 429) throw new KernelError("retryable", endpoint, "HTTP 429 限流，稍后重试", undefined, res.code);
          if (res.code === -1 && SYNC_LOCK_MSG_RE.test(res.msg || "")) {
            throw new KernelError("retryable", endpoint, res.msg || "正在应用同步改动", undefined, res.code);
          }
          throw new KernelError("fatal", endpoint, res.msg || `code ${res.code}`, undefined, res.code);
        }
        // A kernel-level error envelope may be returned with HTTP 200; the
        // host request itself is reachable, so auth/permission failures must
        // not poison the connection status as offline.
        mark(true);
        return res;
      } catch (e) {
        last = e;
        const isSyncLockErr = e instanceof KernelError && e.code === -1 && SYNC_LOCK_MSG_RE.test(e.message);
        const kind = e instanceof KernelError ? e.kind : /timeout|abort|network|fail/i.test(sanitizeLvUserError(e)) ? "retryable" : "fatal";
        if (isSyncLockErr && syncLockAttempts < 2 && !options.signal?.aborted) {
          syncLockAttempts += 1;
          await wait(syncLockAttempts === 1 ? 600 : 1400, options.signal);
          attempt -= 1;
          continue;
        }
        if (options.signal?.aborted || kind === "fatal" || attempt === retries) {
          const error = e instanceof KernelError ? e : new KernelError(kind, endpoint, sanitizeLvUserError(e), e);
          if (kind === "fatal") {
            // Kernel-level errors (auth, permission, validation, missing
            // endpoint) prove the host responded. Keep connection online but
            // retain the category for a useful recovery message.
            const wasDown = down;
            mark(true, error);
            if (!wasDown) onConnectionChange?.(true, error);
          } else if (options.affectsConnection !== false) {
            // 端点级长请求（AI 推理等，affectsConnection=false）的抖动/超时
            // 不代表内核不可达，不把全站连接标志误翻为离线。
            mark(false, error);
          }
          throw error;
        }
        await wait(300 * (attempt + 1), options.signal);
      }
    }
    throw last;
  };
  return {
    async post(endpoint, payload, options = {}) {
      return run(endpoint, payload ?? {}, options);
    },
    async postForm(endpoint, fileOrForm, filename = "file.bin", options = {}) {
      // fetchSyncPost 对 FormData 原生使用 multipart/form-data；不要传普通对象，
      // 否则会按 JSON 序列化。也不要手工设置 Content-Type，让宿主补 boundary。
      let form: FormData;
      if (typeof FormData !== "undefined" && fileOrForm instanceof FormData) {
        form = fileOrForm;
      } else {
        form = new FormData();
        form.append("file", fileOrForm as Blob, filename);
      }
      return run(endpoint, form, options);
    },
  };
}

/** plugin 私有存储（data/storage/petal/siyuan-exam/）适配 */
function makeStorage(plugin: Plugin & { isUnloaded?: boolean }): StorageAdapter {
  return {
    async load(key) {
      if (plugin.isUnloaded) return undefined;
      try {
        const v = await plugin.loadData(`${key}.json`);
        // 思源 loadData 对不存在的文件返回 ""；只有这个明确哨兵归一化为空，其他异常必须上抛，
        // 否则暂时的权限/IO 失败会被误当成空数据并在下一次写入时覆盖原文件。
        return v === "" || v == null ? undefined : v;
      } catch (e: unknown) {
        const errObj = e as { code?: number; message?: string } | undefined;
        if (errObj?.code === 410 || String(errObj?.message).includes("lifecycle has ended")) {
          return undefined;
        }
        throw e;
      }
    },
    async save(key, value) {
      if (plugin.isUnloaded) return;
      try {
        await plugin.saveData(`${key}.json`, value);
      } catch (e: unknown) {
        const errObj = e as { code?: number; message?: string } | undefined;
        if (errObj?.code === 410 || String(errObj?.message).includes("lifecycle has ended")) {
          return;
        }
        throw e;
      }
    },
    async listKeys(prefix = "") {
      if (plugin.isUnloaded) return [];
      const cleanPrefix = String(prefix || "").replace(/\\/g, "/").replace(/^\/+/, "");
      const dirs = ["", "attempts", "attempts/shards", "wrongbook"];
      const out = new Set<string>();
      for (const dir of dirs) {
        const dirPath = dir ? `/data/storage/petal/siyuan-exam/${dir}` : "/data/storage/petal/siyuan-exam";
        try {
          const res = await fetchSyncPost("/api/file/readDir", { path: dirPath });
          if (res?.code === 0 && Array.isArray(res.data)) {
            for (const entry of res.data as Array<{ name?: string; isDir?: boolean }>) {
              if (!entry?.name || entry.isDir || !entry.name.endsWith(".json")) continue;
              const rawKey = (dir ? `${dir}/` : "") + entry.name.slice(0, -5);
              if (!cleanPrefix || rawKey.startsWith(cleanPrefix)) out.add(rawKey);
            }
          }
        } catch {
          /* ignore missing directory */
        }
      }
      return [...out].sort();
    },
    async remove(key) {
      if (plugin.isUnloaded) return;
      try {
        await fetchSyncPost("/api/file/removeFile", { path: `/data/storage/petal/siyuan-exam/${key}.json` });
      } catch {
        /* ignore */
      }
    },
  };
}

function readOrCreateDeviceId(): string {
  const K = "lv-exam-device-id";
  try {
    let id = localStorage.getItem(K);
    if (id) return id;
    if (!globalThis.crypto?.randomUUID) throw new Error("[LvExam] WebCrypto 不可用");
    id = `d-${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`;
    localStorage.setItem(K, id);
    return id;
  } catch {
    // 隐私模式/宿主策略禁止 localStorage 时仍允许插件启动；本次会话使用临时设备标识。
    return `volatile-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
  }
}

export async function createExamApp(plugin: Plugin, options?: { deferTier2?: boolean }): Promise<ExamApp> {
  // 运行时连接标记：retryable 失败翻离线、成功翻回在线（离线横幅与降级提示依赖它；
  // 启动初值仍由 init 的能力探针设定）
  let appRef: ExamApp | null = null;
  const client = new KernelApiClient(makeTransport((ok, error) => {
    if (ok) {
      appRef?.setKernelOnline(true);
      if (error) appRef?.setKernelError(error);
    }
    else if (error) appRef?.setKernelError(error);
    else appRef?.setKernelOnline(false);
  }));
  const bridge = new HostBridge(client);
  const deps: ExamAppDeps = {
    client,
    bridge,
    storage: makeStorage(plugin),
    getEliminateStreak: () => Math.max(1, Number((plugin as unknown as { settingUtils?: { get?: (k: string) => unknown } }).settingUtils?.get?.("eliminateStreak") ?? 2) || 2),
  };
  const app = new ExamApp(deps);
  appRef = app;
  await app.init(readOrCreateDeviceId(), { deferTier2: options?.deferTier2 ?? true });
  return app;
}
