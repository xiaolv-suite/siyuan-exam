/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { flushSync, mount, unmount } from "svelte";
import { generate, extractIncrementalQuestionPreviews } from "@/ai/gen";
import { OpenAiChannel, type AiChannel } from "@/ai/client";
import { CountingChannel } from "@/ai/counting";
import { isQuestionBlockElement } from "@/bootstrap/blockMenuHandler";
import { resolveCbtKeyAction } from "@/core/cbtKeyboard";
import {
  detectHotkeyConflicts,
  isInputTarget,
  resolveKeyboardAction,
  shouldBlockGlobalHotkeys,
} from "@/ui/practice/services/practiceKeyboardService";
import { lvSurfaceStack } from "@/libs/lv-notice-kit";
import ShortcutsHelpModal from "@/ui/practice/ShortcutsHelpModal.svelte";

const sampleQuestionObj = (stem: string) => ({
  type: "single",
  stem,
  options: ["A 选项1", "B 选项2", "C 选项3", "D 选项4"],
  answer: "A",
  analysis: "解析说明足够长用于通过质检",
  kp: "测试考点",
});

describe("T-P1-03 考试流式出题 / 块菜单 4+5 / 热键防误触", () => {
  const mounted: Array<ReturnType<typeof mount>> = [];

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    while (mounted.length) {
      const app = mounted.pop();
      if (app) unmount(app);
    }
    lvSurfaceStack.pop("lv-exam-shortcuts-help");
    lvSurfaceStack.pop("lv-test-lower-session");
  });

  it("OpenAiChannel 支持 SSE 流式 onChunk 与非 SSE JSON 回退", async () => {
    const chunks: string[] = [];
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"[{\\"type\\":\\"single\\""}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":",\\"stem\\":\\"流式题\\"}]"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    const sseChannel = new OpenAiChannel(
      { endpoint: "https://api.example.com/v1/chat/completions", apiKey: "sk-test-key", model: "gpt-4o-mini" },
      async (_url, init) => {
        const parsed = JSON.parse(init.body);
        expect(parsed.stream).toBe(true);
        return {
          ok: true,
          status: 200,
          headers: { get: (k: string) => (k.toLowerCase() === "content-type" ? "text/event-stream" : null) },
          body: stream,
          text: async () => "",
        };
      },
    );
    const full = await sseChannel.chat([{ role: "user", content: "hi" }], undefined, (c) => chunks.push(c));
    expect(chunks.length).toBe(2);
    expect(full).toBe('[{"type":"single","stem":"流式题"}]');

    const jsonChunks: string[] = [];
    const jsonChannel = new OpenAiChannel(
      { endpoint: "https://api.example.com/v1/chat/completions", apiKey: "sk-test-key", model: "gpt-4o-mini" },
      async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () => JSON.stringify({ choices: [{ message: { content: "普通响应" } }] }),
      }),
    );
    const counting = new CountingChannel(jsonChannel);
    const fallbackOut = await counting.chat([{ role: "user", content: "hi" }], undefined, (c) => jsonChunks.push(c));
    expect(fallbackOut).toBe("普通响应");
    expect(jsonChunks).toEqual(["普通响应"]);
    expect(counting.calls).toBe(1);
  });

  it("extractIncrementalQuestionPreviews 忽略未闭合 JSON，并在首题闭合时立即回调", () => {
    const seen = new Set<string>();
    const opt = {
      types: ["single"] as const as ["single"],
      count: 2,
      difficulty: "medium" as const,
    };
    const partial = `[${JSON.stringify(sampleQuestionObj("第一题完整"))},{"type":"single","stem":"未闭合`;
    const first = extractIncrementalQuestionPreviews(partial, opt, "b1", seen);
    expect(first).toHaveLength(1);
    expect(first[0].stem).toBe("第一题完整");

    const completed = `${partial}完整","options":["A 甲","B 乙","C 丙","D 丁"],"answer":"A","analysis":"完整解析内容足够长通过质检"}]`;
    const second = extractIncrementalQuestionPreviews(completed, opt, "b1", seen);
    expect(second).toHaveLength(1);
    expect(second[0].stem).toBe("未闭合完整");
  });

  it("generate 透传 stream onChunk / onPreviewQuestion（generate + review）且取消后不再发射", async () => {
    const phases: string[] = [];
    const previews: string[] = [];
    const q1 = sampleQuestionObj("流式第一题");
    const q2 = sampleQuestionObj("流式第二题");
    let callNum = 0;
    const channel: AiChannel = {
      id: "openai",
      async chat(messages, _signal, onChunk) {
        callNum++;
        if (callNum === 1) {
          onChunk?.("[");
          onChunk?.(JSON.stringify(q1));
          onChunk?.(",");
          onChunk?.(JSON.stringify(q2));
          onChunk?.("]");
          return JSON.stringify([q1, q2]);
        }
        const payload = JSON.parse(messages[1].content.split("【待核题目】\n")[1]);
        const verdicts = JSON.stringify(
          payload.map((it: { id: string; answer: string }) => ({
            id: it.id,
            verified_answer: it.answer,
            answer_matches_analysis: true,
            confidence: 0.95,
            pass: true,
          })),
        );
        onChunk?.(verdicts.slice(0, 12));
        onChunk?.(verdicts.slice(12));
        return verdicts;
      },
    };
    const res = await generate(channel, "这是一段足够长的测试材料用于流式出题。", {
      types: ["single"],
      count: 2,
      difficulty: "medium",
      quality: "standard",
      onChunk: (_c, meta) => phases.push(meta.phase),
      onPreviewQuestion: (q) => previews.push(q.stem),
    });
    expect(res.pending).toHaveLength(2);
    expect(previews).toEqual(["流式第一题", "流式第二题"]);
    expect(phases).toContain("generate");
    expect(phases).toContain("review");

    // 取消态下中途不再发射回调
    const cancel = { aborted: false };
    const afterAbortChunks: string[] = [];
    const abortChannel: AiChannel = {
      id: "openai",
      async chat(_m, _s, onChunk) {
        onChunk?.("[");
        cancel.aborted = true;
        onChunk?.(JSON.stringify(q1) + "]");
        return JSON.stringify([q1]);
      },
    };
    const abortedRes = await generate(abortChannel, "材料", {
      types: ["single"],
      count: 1,
      difficulty: "easy",
      quality: "economy",
      signal: cancel,
      onChunk: (c) => afterAbortChunks.push(c),
    });
    expect(abortedRes.pending).toHaveLength(0);
    expect(afterAbortChunks).toEqual(["["]);
  });

  it("isQuestionBlockElement 识别已有题块属性", () => {
    const normal = document.createElement("div");
    normal.setAttribute("data-node-id", "b-1");
    expect(isQuestionBlockElement(normal)).toBe(false);

    const exam = document.createElement("div");
    exam.setAttribute("custom-exam-id", "q-1");
    expect(isQuestionBlockElement(exam)).toBe(true);

    const dataExam = document.createElement("div");
    dataExam.setAttribute("data-custom-exam-id", "q-2");
    expect(isQuestionBlockElement(dataExam)).toBe(true);
  });

  it("简答/填空题、输入框、contenteditable 与 IME 合成态严格锁定 A–J", () => {
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "");
    const textNode = document.createTextNode("abc");
    editable.appendChild(textNode);
    const textbox = document.createElement("div");
    textbox.setAttribute("role", "textbox");
    expect(isInputTarget(editable)).toBe(true);
    expect(isInputTarget(textNode)).toBe(true);
    expect(isInputTarget(textbox)).toBe(true);

    const root = document.createElement("div");
    document.body.appendChild(root);
    root.getClientRects = () => ({ length: 1 } as DOMRectList);
    expect(
      shouldBlockGlobalHotkeys({
        tabRoot: root,
        target: root,
        isComposing: true,
      }),
    ).toBe(true);
    root.remove();

    expect(
      resolveKeyboardAction({
        event: { key: "a" },
        view: "session",
        isTextInputFocused: true,
        session: {
          hasSession: true,
          isSessionDone: false,
          currentQuestion: { id: "q1", type: "single", stem: "s", options: ["1", "2"], answer: "A", hash: "h" },
          hasFeedback: false,
          canSubmit: false,
          doneCount: 0,
        },
      }),
    ).toBeNull();

    expect(resolveCbtKeyAction({ key: "A" }, { questionType: "short" }).type).toBe("ignore");
    expect(resolveCbtKeyAction({ key: "B" }, { questionType: "fill" }).type).toBe("ignore");
    expect(resolveCbtKeyAction({ key: "A" }, { questionType: "single", optionCount: 4 }).type).toBe("select_option");
  });

  it("detectHotkeyConflicts 返回 4 组冲突提示并准确高亮当前生效项", () => {
    const choice7 = detectHotkeyConflicts({ questionType: "single", choiceCount: 7, hasFeedback: false });
    expect(choice7).toHaveLength(4);
    expect(choice7.find((w) => w.id === "guess_vs_option_g")?.active).toBe(true);
    expect(choice7.find((w) => w.id === "j_option_vs_next")?.active).toBe(false);

    const choice10 = detectHotkeyConflicts({ questionType: "single", choiceCount: 10, hasFeedback: false });
    expect(choice10.find((w) => w.id === "j_option_vs_next")?.active).toBe(true);

    const wrongFb = detectHotkeyConflicts({ questionType: "single", choiceCount: 4, hasFeedback: true, feedbackVerdict: "wrong" });
    expect(wrongFb.find((w) => w.id === "judge_confidence_reason")?.active).toBe(true);

    const shortQ = detectHotkeyConflicts({ questionType: "short", isInputFocused: true });
    expect(shortQ.find((w) => w.id === "enter_space_vs_control")?.active).toBe(true);
  });

  it("ShortcutsHelpModal 入 Esc 栈（priority 260），Esc 先关小抄且不抢输入框焦点", async () => {
    const lowerDismiss = vi.fn(() => true);
    lvSurfaceStack.push({ id: "lv-test-lower-session", type: "dialog", priority: 200, dismiss: lowerDismiss });
    const onclose = vi.fn();
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    const target = document.createElement("div");
    document.body.appendChild(target);
    const app = mount(ShortcutsHelpModal, {
      target,
      props: {
        open: true,
        version: "2027.1.1",
        title: "快捷键指南",
        conflictContext: { questionType: "single", choiceCount: 7, hasFeedback: false },
        onclose,
      },
    });
    mounted.push(app);
    flushSync();
    await Promise.resolve();

    expect(target.querySelector('[data-testid="hotkey-conflicts-section"]')).not.toBeNull();
    expect(target.textContent).toContain("当前生效");

    // 在输入框内按 ? 不得关闭弹窗或触发冲突
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true, cancelable: true }));
    expect(onclose).not.toHaveBeenCalled();

    // Esc 经 lvSurfaceStack 先关闭 ShortcutsHelpModal，不穿透到底层 session
    expect(lvSurfaceStack.dismissTop()).toBe(true);
    expect(onclose).toHaveBeenCalledTimes(1);
    expect(lowerDismiss).not.toHaveBeenCalled();

    input.remove();
    target.remove();
  });
});
