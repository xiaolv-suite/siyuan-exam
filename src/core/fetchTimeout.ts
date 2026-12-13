/**
 * 带超时的 fetch 薄封装。
 * 用于没有统一内核传输层的裸 fetch 路径：防止死链/无响应永久占用 UI 或写队列。
 * 外部 AbortSignal 与内部超时共同生效；abort 时由 fetch 抛 AbortError。
 */
export const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

export async function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  if (typeof AbortController !== "function") return fetch(input, init);
  const controller = new AbortController();
  const external = init.signal;
  const abortFromExternal = () => controller.abort(external?.reason);
  if (external?.aborted) abortFromExternal();
  else external?.addEventListener("abort", abortFromExternal, { once: true });
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", abortFromExternal);
  }
}
