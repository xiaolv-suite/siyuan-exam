import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callUmiOcr, DEFAULT_UMI_OCR_TIMEOUT_MS } from "../src/core/pdfImport";
import { fetchMarketplaceCatalog, installMarketplaceItem } from "../src/ui/practice/services/marketplaceService";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("T-W2-16 第二批：考试 fetch 超时 abort / clearTimeout / 外链 noopener,noreferrer", () => {
  it("callUmiOcr 默认有界超时：超时即 abort 底层 fetch", async () => {
    expect(DEFAULT_UMI_OCR_TIMEOUT_MS).toBeGreaterThan(0);
    let aborted = false;
    let capturedSignal: AbortSignal | undefined;
    const hangingFetch = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    });
    vi.stubGlobal("fetch", hangingFetch);
    const started = Date.now();
    await expect(callUmiOcr("http://127.0.0.1:1224/api/ocr", "AAAA", undefined, 25)).rejects.toThrow(/超时/);
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("callUmiOcr 透传外部 signal：外部取消仍按 AbortError 抛出", async () => {
    let aborted = false;
    const external = new AbortController();
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    }));
    const pending = callUmiOcr("http://127.0.0.1:1224/api/ocr", "AAAA", external.signal, 1000);
    external.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(aborted).toBe(true);
  });

  it("marketplace 下载失败时在 finally 清理超时定时器（无泄漏）", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const catalog = await fetchMarketplaceCatalog("https://offline.invalid/catalog.json");
    expect(catalog.error).toContain("拉取外部源失败");
    expect(vi.getTimerCount()).toBe(0);

    const item = {
      id: "remote-1",
      title: "远端题库",
      description: "desc",
      category: "math" as const,
      downloadUrl: "https://offline.invalid/cards.json",
      verified: true,
      license: "MIT",
    };
    const mockApp: any = {
      createBank: vi.fn(),
      writeManualQuestion: vi.fn(),
    };
    const res = await installMarketplaceItem(item as any, mockApp);
    expect(res.success).toBe(false);
    expect(res.error).toContain("下载失败");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("PracticeBrowseController 外链窗口声明 noopener,noreferrer", () => {
    const root = path.resolve(__dirname, "..");
    const src = fs.readFileSync(path.join(root, "src/ui/practice/controllers/PracticeBrowseController.svelte.ts"), "utf8");
    expect(src).toMatch(/window\.open\(url,\s*"_blank",\s*"noopener,noreferrer"\)/);
    const offenders = src.split(/\r?\n/).filter((line) => /window\.open\(/.test(line) && /_blank/.test(line) && !/noopener/.test(line));
    expect(offenders).toEqual([]);
  });
});
