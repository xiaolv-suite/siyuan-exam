import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fetchWithTimeout, isLvFetchTimeoutError } from "../src/libs/core/lv-http";

const ROOT = resolve(import.meta.dirname, "..");

function readSrc(rel: string): string {
  return readFileSync(resolve(ROOT, rel), "utf8");
}

describe("OPT-04 残余项回归", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("3 处 Esc 双绑窗口处理器统一让路 IME 与已被上层处理的 Esc", () => {
    const cases: Array<[string, string, string]> = [
      ["src/ui/report/ReportTab.svelte", "onkeydown={(e) => {", "if (reportMoreOpen"],
      ["src/ui/practice/BankManagerView.svelte", "const onWinKey = (e: KeyboardEvent) => {", 'if (e.key === "Escape")'],
      ["src/ui/mock/MockTab.svelte", "function onExamKey(e: KeyboardEvent) {", 'if (view !== "exam"'],
    ];
    for (const [file, startMarker, endMarker] of cases) {
      const src = readSrc(file);
      const start = src.indexOf(startMarker);
      expect(start, `${file} 缺少处理器`).toBeGreaterThan(0);
      const end = src.indexOf(endMarker, start + startMarker.length);
      expect(end, `${file} 处理器结构变化`).toBeGreaterThan(start);
      const body = src.slice(start, end);
      expect(body, `${file} 缺 defaultPrevented`).toContain("e.defaultPrevented");
      expect(body, `${file} 缺共享 IME 守卫`).toContain("isImeComposing(e)");
    }
  });

  it("2 处业务裸 fetch 已接超时，且 fetchWithTimeout 在超时后 abort 请求", async () => {
    expect(readSrc("src/domain/diaryZoneWriter.ts")).toContain("fetchWithTimeout(");
    expect(readSrc("src/ai/secrets.ts")).toContain("fetchWithTimeout(");

    vi.useFakeTimers();
    const fetchMock = vi.fn((_input: unknown, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => {
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      }, { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchWithTimeout("http://127.0.0.1:1/hang", {}, { timeoutMs: 50 });
    const assertion = expect(pending).rejects.toMatchObject({ name: "LvFetchTimeoutError", code: "LV_FETCH_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(60);
    let caught: unknown;
    try {
      await pending;
    } catch (err) {
      caught = err;
    }
    expect(isLvFetchTimeoutError(caught)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit)?.signal?.aborted).toBe(true);
    await assertion;
  });
});
