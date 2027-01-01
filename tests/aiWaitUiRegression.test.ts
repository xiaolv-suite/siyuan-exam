// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readPracticeSource } from "./helpers/practiceSource";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("siyuan", () => ({
  fetchSyncPost: vi.fn().mockRejectedValue(new Error("fetchSyncPost must not be called for OCR/upload/AI")),
  Plugin: class {},
  showMessage: vi.fn(),
}));

import { fetchSyncPost } from "siyuan";
import { isNonBlockingKernelUrl, postWithTimeout } from "@/app-runtime";
import { saveAiSecretToHost } from "@/ai/secrets";
import { SiyuanAiChannel } from "@/ai/client";
import { AiTaskRunner, type AiTaskContext } from "@/ai/task";
import { KernelApiClient, type KernelTransport } from "@/kernel/client";
import { beginLvAiWindowSuppression } from "@/libs/ai-window-suppression";
import { mountLvAiThinkingCard, withLvAiWait } from "@/libs/lv-notice-kit";
import { processOcrImageUpload } from "@/ui/practice/services/manualOcrService";

const ROOT = process.cwd();
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("AI & OCR 等待体验统一与 AbortSignal 透传回归套件", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = "";
  });

  describe("1. 非阻塞 OCR / Upload / AI 内核请求路由 (app-runtime.ts)", () => {
    it("isNonBlockingKernelUrl 放行 /api/asset/ocr、/api/asset/upload、/api/ai/* 与 /api/network/*", () => {
      expect(isNonBlockingKernelUrl("/api/asset/ocr")).toBe(true);
      expect(isNonBlockingKernelUrl("/api/asset/upload")).toBe(true);
      expect(isNonBlockingKernelUrl("/api/ai/chatGPT")).toBe(true);
      expect(isNonBlockingKernelUrl("/api/network/forwardProxy")).toBe(true);
      expect(isNonBlockingKernelUrl("/api/query/sql")).toBe(false);
    });

    it("/api/network/forwardProxy 与 secrets.ts 默认写入均走非阻塞 fetch（绝不触发 fetchSyncPost 全屏遮罩）", async () => {
      const fetchMock = vi.fn(async (url: string, init?: any) => {
        if (url === "/api/network/forwardProxy") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ code: 0, msg: "", data: { status: 200, body: "{}" } }),
          };
        }
        if (url === "/api/system/getConf") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              code: 0,
              msg: "",
              data: { conf: { secrets: { items: [{ name: "other-plugin-key", value: "keep-me" }] } } },
            }),
          };
        }
        if (url === "/api/setting/setSecrets") {
          const payload = JSON.parse(String(init?.body || "{}"));
          return {
            ok: true,
            status: 200,
            json: async () => ({ code: 0, msg: "", data: { items: payload.items } }),
          };
        }
        throw new Error(`unexpected fetch url: ${url}`);
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const proxyRes = await postWithTimeout("/api/network/forwardProxy", { url: "https://example.com" });
      expect(proxyRes.code).toBe(0);
      await saveAiSecretToHost("sk-nonblocking-test");
      expect(fetchSyncPost).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[0][0]).toBe("/api/network/forwardProxy");
      expect(fetchMock.mock.calls[1][0]).toBe("/api/system/getConf");
      expect(fetchMock.mock.calls[2][0]).toBe("/api/setting/setSecrets");
    });

    it("/api/asset/ocr 走非阻塞 fetch（绝不触发 fetchSyncPost 全屏遮罩）且支持 AbortSignal", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ code: 0, msg: "", data: { text: "1. 测试题干", ocrJSON: null } }),
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const ctrl = new AbortController();
      const res = await postWithTimeout("/api/asset/ocr", { path: "assets/test.png" }, { signal: ctrl.signal });

      expect(res.code).toBe(0);
      expect(fetchSyncPost).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/asset/ocr");
      expect(init.headers).toEqual({ "Content-Type": "application/json" });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("/api/asset/upload 走非阻塞 fetch 并正确透传 FormData（不覆写 Content-Type）", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ code: 0, msg: "", data: { succMap: { "q.png": "assets/q-123.png" } } }),
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const fd = new FormData();
      fd.append("assetsDirPath", "/assets/");
      fd.append("file[]", new Blob(["png"]), "q.png");

      const res = await postWithTimeout("/api/asset/upload", fd);
      expect(res.code).toBe(0);
      expect(fetchSyncPost).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/asset/upload");
      expect(init.body).toBe(fd);
      expect(init.headers).toBeUndefined();
    });

    it("postWithTimeout 收到已取消信号时立即中止，不发起网络请求", async () => {
      const fetchMock = vi.fn();
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const ctrl = new AbortController();
      ctrl.abort();

      await expect(postWithTimeout("/api/asset/ocr", { path: "assets/a.png" }, { signal: ctrl.signal })).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fetchSyncPost).not.toHaveBeenCalled();
    });
  });

  describe("2. 全链路 AbortSignal 真实透传 (SiyuanAiChannel / KernelApiClient / AiTaskRunner)", () => {
    it("KernelApiClient.aiChat 将 signal 透传给底层 transport", async () => {
      const post = vi.fn().mockResolvedValue({ code: 0, msg: "", data: "ok" });
      const transport: KernelTransport = { post };
      const client = new KernelApiClient(transport);
      const ctrl = new AbortController();

      await client.aiChat("hello", ctrl.signal);
      expect(post).toHaveBeenCalledWith(
        "/api/ai/chat",
        { msg: "hello" },
        expect.objectContaining({ signal: ctrl.signal, affectsConnection: false }),
      );
    });

    it("SiyuanAiChannel.chat 透传 signal 并在 abort 时拒绝返回", async () => {
      const aiChat = vi.fn().mockResolvedValue("不应被使用的结果");
      const channel = new SiyuanAiChannel({ aiChat } as unknown as KernelApiClient);

      const ctrl = new AbortController();
      await channel.chat([{ role: "user", content: "hi" }], ctrl.signal);
      expect(aiChat).toHaveBeenCalledWith("hi", ctrl.signal);

      ctrl.abort();
      await expect(channel.chat([{ role: "user", content: "hi" }], ctrl.signal)).rejects.toThrow(/Aborted/i);
    });

    it("AiTaskRunner.run 将 signal 透传至 channel.chat", async () => {
      const chat = vi.fn().mockResolvedValue("导学结果");
      const runner = new AiTaskRunner({ id: "siyuan", chat });
      const ctrl = new AbortController();
      const ctx: AiTaskContext = {
        templateId: "practice.socratic",
        templateVersion: 2,
        qid: "q1",
        questionRevision: "rev1",
        learnerAnswer: null,
        submitted: false,
        mode: "practice",
        sessionId: "s1",
      };

      const env = await runner.run(ctx, [{ role: "user", content: "test" }], ctrl.signal);
      expect(env.status).toBe("ok");
      expect(chat).toHaveBeenCalledWith([{ role: "user", content: "test" }], ctrl.signal);
    });

    it("processOcrImageUpload 透传 AbortSignal 并正确标识取消状态", async () => {
      const ctrl = new AbortController();
      const mockApp = {
        uploadAndOcrQuestion: vi.fn().mockImplementation(async (_f, _n, opts) => {
          expect(opts?.signal).toBe(ctrl.signal);
          throw new DOMException("Aborted", "AbortError");
        }),
      };
      ctrl.abort();
      const res = await processOcrImageUpload(mockApp, new File(["a"], "a.png"), (k) => k, ctrl.signal);
      expect(res.success).toBe(false);
      expect(res.isError).toBe(false);
      expect(res.cancelled).toBe(true);
    });
  });

  describe("3. 设计态 .lv-ai-thinking 卡片与 withLvAiWait 运行时行为", () => {
    it("mountLvAiThinkingCard 注入样式、渲染标准结构并支持真实取消", () => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const onCancel = vi.fn();

      const handle = mountLvAiThinkingCard(host, {
        scenario: "socratic",
        compact: true,
        title: "测试思考卡",
        cancelLabel: "⏹ 取消生成",
        onCancel,
      });

      expect(document.getElementById("lv-notice-styles")).not.toBeNull();
      expect(host.querySelector(".lv-ai-thinking")).not.toBeNull();
      expect(host.querySelector(".lv-ai-thinking--compact")).not.toBeNull();
      expect(host.querySelector(".lv-ai-thinking__stage")?.textContent).toBeTruthy();
      expect(host.querySelector(".lv-ai-thinking__timer")?.textContent).toContain("已思考");
      expect(host.querySelector(".lv-ai-thinking__progress .lv-ai-thinking__bar")).not.toBeNull();

      const cancelBtn = host.querySelector<HTMLButtonElement>(".lv-ai-thinking__cancel");
      expect(cancelBtn?.textContent).toBe("⏹ 取消生成");
      cancelBtn?.click();

      expect(handle.aborted).toBe(true);
      expect(handle.signal.aborted).toBe(true);
      expect(onCancel).toHaveBeenCalledTimes(1);
      handle.destroy();
    });

    it("withLvAiWait 挂载非阻塞浮层、透传 AbortSignal 并在完成后自动清理 DOM", async () => {
      let seenAborted = false;
      const res = await withLvAiWait(
        { scenario: "transform", title: "OCR 识题", cancelLabel: "⏹ 取消" },
        async (signal) => {
          expect(document.querySelector(".lv-ai-wait-mask .lv-ai-thinking")).not.toBeNull();
          seenAborted = signal.aborted;
          return "done";
        },
      );
      expect(res).toBe("done");
      expect(seenAborted).toBe(false);
      expect(document.querySelector(".lv-ai-wait-mask")).toBeNull();
    });
  });

  describe("3b. suppress native Requesting overlay while custom AI window/card is active", () => {
    function appendNativeRequestingDialog(id = "progress"): HTMLElement {
      const dialog = document.createElement("div");
      dialog.id = id;
      dialog.className = "b3-dialog";
      const message = document.createElement("div");
      message.setAttribute("data-type", "message");
      message.textContent = "Requesting...";
      dialog.appendChild(message);
      document.body.appendChild(dialog);
      return dialog;
    }

    it("hides existing and late Requesting dialogs, restores after end", async () => {
      const existing = appendNativeRequestingDialog("progress");
      const end = await beginLvAiWindowSuppression();
      await new Promise((r) => setTimeout(r, 30));
      expect(existing.style.display).toBe("none");

      const late = appendNativeRequestingDialog("progress");
      await new Promise((r) => setTimeout(r, 30));
      expect(late.style.display).toBe("none");

      end();
      await new Promise((r) => setTimeout(r, 30));
      expect(existing.style.display).not.toBe("none");
      expect(late.style.display).not.toBe("none");
    });

    it("wires the window-level suppressor into AiThinkingCard and StudioAiHost", () => {
      expect(readSrc("src/ui/shared/AiThinkingCard.svelte")).toContain("beginLvAiWindowSuppression");
      expect(readSrc("src/chunks/StudioAiHost.svelte")).toContain("beginLvAiWindowSuppression");
    });
  });

  describe("4. 全仓 10 处业务 AI/OCR 入口均已切换为 .lv-ai-thinking，无退化文本/阻塞遮罩", () => {
    it("AiThinkingCard 统一委托给 mountLvAiThinkingCard", () => {
      const src = readSrc("src/ui/shared/AiThinkingCard.svelte");
      expect(src).toContain("mountLvAiThinkingCard");
    });

    it("编辑器图片右键 / 手工录题 OCR / 整卷 OCR 均已接入等待卡与取消", () => {
      const editorMenu = readSrc("src/bootstrap/editorMenuListeners.ts");
      expect(editorMenu).toContain("withLvAiWait");
      expect(editorMenu).toContain("ocrAndParseQuestion(cleanPath, { signal })");

      const manual = readSrc("src/ui/practice/ManualStudioView.svelte");
      expect(manual).toContain("AiThinkingCard");
      expect(manual).toContain("ocrUploadBusy");
      expect(manual).toContain("oncancelOcr");

      const imp = readSrc("src/ui/practice/ImportStudioView.svelte");
      expect(imp).toContain("AiThinkingCard");
      expect(imp).toContain("paperOcrBusy");
      expect(imp).toContain("onCancelPaperOcr");
    });

    it("SocraticGuidanceModal 与 PracticeSessionView 收起/提示等待态升级为 AiThinkingCard 且保留后台收起+真取消", () => {
      const modal = readSrc("src/ui/practice/SocraticGuidanceModal.svelte");
      expect(modal).toContain("<AiThinkingCard");
      expect(modal).toContain("收起等待 (后台继续生成)");
      expect(modal).toContain("取消生成");
      expect(modal).not.toContain("lv-socratic-thinking");

      const sessionView = readSrc("src/ui/practice/PracticeSessionView.svelte");
      expect(sessionView).toContain("<AiThinkingCard");
      expect(sessionView).toContain("oncancelExplain");
      expect(sessionView).not.toContain("⏳ AI 正在深入思考中…（启发式导学处理中）");

      const practiceTab = readPracticeSource();
      const hintFn = practiceTab.match(/async function requestHint\(\)\s*\{([\s\S]*?)\n {4}\}/);
      expect(hintFn).toBeTruthy();
      const socraticOpenIdx = hintFn![1].indexOf("socraticModalOpen = true");
      const execHintIdx = hintFn![1].indexOf("executeAiHint(");
      expect(socraticOpenIdx).toBeGreaterThan(-1);
      expect(socraticOpenIdx).toBeLessThan(execHintIdx);
    });

    it("AI 出题工坊、变式衍生、结算错因、抽屉错因与闪卡拆解、学情报告全部接入 AiThinkingCard + signal", () => {
      const aiStudio = readSrc("src/ui/practice/AiStudioView.svelte");
      expect(aiStudio).toContain("<AiThinkingCard");
      expect(aiStudio).toContain("aiBusy || aiRegenBusy");

      const variant = readSrc("src/ui/practice/VariantDrillModal.svelte");
      expect(variant).toContain("<AiThinkingCard");
      expect(variant).toContain("variantAbortCtrl");

      const doneCard = readSrc("src/ui/practice/PracticeDoneCard.svelte");
      expect(doneCard).toContain("<AiThinkingCard");
      expect(doneCard).toContain("oncancelMisdiagnosis");

      const peek = readSrc("src/ui/practice/QuestionPeekDrawer.svelte");
      expect(peek).toContain("<AiThinkingCard");
      expect(peek).toContain("oncancelReceiptMisdiagnosis");
      expect(peek).toContain("oncancelFlashCandidates");

      const report = readSrc("src/ui/report/ReportTab.svelte");
      expect(report).toContain("<AiThinkingCard");
      expect(report).toContain("cancelReportExplain");
      expect(report).toContain("cancelNextAction");
      expect(report).toContain("run(reqCtx, messages, ctrl.signal)");
      expect(report).not.toContain("正在解读当前统计，请稍候…");
      expect(report).not.toContain("正在根据当前统计生成行动建议，请稍候…");
    });
  });
});
