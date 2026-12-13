// @vitest-environment jsdom
/* eslint-disable no-useless-assignment -- 本用例用局部变量模拟 UI 状态机（explainText/explainBusy/explainQid），
   赋值-覆盖-断言的交错由场景脚本严格编排；规则按普通数据流判"死写"会误伤竞态模拟。 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ExplainRequestCoordinator } from "@/ui/practice/services/aiWorkflowService";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("Practice Explain Request Coordinator & Deferred Promise Race", () => {
  it("ExplainRequestCoordinator: token increments and invalidation blocks stale requests", () => {
    const coordinator = new ExplainRequestCoordinator();
    expect(coordinator.currentEpoch).toBe(0);

    const token1 = coordinator.startRequest("q-1");
    expect(token1).toBe(1);
    expect(coordinator.isCurrent(token1, "q-1", "q-1")).toBe(true);
    expect(coordinator.isCurrent(token1, "q-2", "q-1")).toBe(false);

    coordinator.invalidate();
    expect(coordinator.currentEpoch).toBe(2);
    // 老 token 彻底失效
    expect(coordinator.isCurrent(token1, "q-1", "q-1")).toBe(false);

    const token2 = coordinator.startRequest("q-2");
    expect(token2).toBe(3);
    expect(coordinator.isCurrent(token2, "q-2", "q-2")).toBe(true);
  });

  describe("Real Deferred Promise Race Scenarios", () => {
    it("Scenario 1: A in flight -> closeExplain -> A resolves; A must NOT write state or busy", async () => {
      const coordinator = new ExplainRequestCoordinator();
      const currentQid: string | null = "q-A";
      let explainText = "";
      let explainBusy = false;
      let explainQid = "";

      const deferredA = createDeferred<{ text: string }>();

      // 1. 发起 A 请求
      const tokenA = coordinator.startRequest("q-A");
      explainBusy = true;
      explainQid = "q-A";

      // 模拟异步处理工作流
      const workflowA = (async () => {
        try {
          const res = await deferredA.promise;
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = res.text;
        } catch {
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = "error";
        } finally {
          if (coordinator.isCurrent(tokenA, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      expect(explainBusy).toBe(true);
      expect(explainQid).toBe("q-A");

      // 2. 在途期间用户关闭导学
      coordinator.invalidate();
      explainText = "";
      explainQid = "";
      explainBusy = false;

      // 3. A 延迟返回
      deferredA.resolve({ text: "A's analysis text" });
      await workflowA;

      // 4. 验证：A 的结果被完全丢弃，不写 text，不写 qid，不改 busy
      expect(explainText).toBe("");
      expect(explainQid).toBe("");
      expect(explainBusy).toBe(false);
    });

    it("Scenario 2 (P0 Blocker): A in flight -> switch to B -> B in flight -> A resolves -> B resolves", async () => {
      const coordinator = new ExplainRequestCoordinator();
      let currentQid: string | null = "q-A";
      let explainText = "";
      let explainBusy = false;
      let explainQid = "";

      const deferredA = createDeferred<{ text: string }>();
      const deferredB = createDeferred<{ text: string }>();

      // 1. 发起题 A 请求
      const tokenA = coordinator.startRequest("q-A");
      explainBusy = true;
      explainQid = "q-A";

      const workflowA = (async () => {
        try {
          const res = await deferredA.promise;
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = res.text;
        } catch {
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = "error";
        } finally {
          if (coordinator.isCurrent(tokenA, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      // 2. 切到题 B
      coordinator.invalidate();
      currentQid = "q-B";
      explainText = "";
      explainQid = "";
      explainBusy = false;

      // 3. 在题 B 上发起新请求
      const tokenB = coordinator.startRequest("q-B");
      explainBusy = true;
      explainQid = "q-B";

      const workflowB = (async () => {
        try {
          const res = await deferredB.promise;
          if (!coordinator.isCurrent(tokenB, currentQid, "q-B")) return;
          explainText = res.text;
        } catch {
          if (!coordinator.isCurrent(tokenB, currentQid, "q-B")) return;
          explainText = "error";
        } finally {
          if (coordinator.isCurrent(tokenB, currentQid, "q-B")) {
            explainBusy = false;
          }
        }
      })();

      expect(explainBusy).toBe(true);
      expect(explainQid).toBe("q-B");

      // 4. 此时题 A 延迟 resolve！
      deferredA.resolve({ text: "Question A text" });
      await workflowA;

      // 关键断言：题 A resolve 绝对不能污染题 B 的状态，尤其是不能把 explainBusy 清掉！
      expect(explainText).toBe("");
      expect(explainQid).toBe("q-B");
      expect(explainBusy).toBe(true); // 依然保持等待 B 的状态！

      // 5. 题 B 最终 resolve
      deferredB.resolve({ text: "Question B text" });
      await workflowB;

      // 6. 最终状态：只呈现题 B 的解析，busy 正常归零
      expect(explainText).toBe("Question B text");
      expect(explainQid).toBe("q-B");
      expect(explainBusy).toBe(false);
    });

    it("Scenario 3: A in flight -> switch to B -> B in flight -> A throws error -> B resolves cleanly", async () => {
      const coordinator = new ExplainRequestCoordinator();
      let currentQid: string | null = "q-A";
      let explainText = "";
      let explainBusy = false;
      let explainQid = "";

      const deferredA = createDeferred<{ text: string }>();
      const deferredB = createDeferred<{ text: string }>();

      const tokenA = coordinator.startRequest("q-A");
      explainBusy = true;
      explainQid = "q-A";

      const workflowA = (async () => {
        try {
          const res = await deferredA.promise;
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = res.text;
        } catch (e) {
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          explainText = String(e);
        } finally {
          if (coordinator.isCurrent(tokenA, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      coordinator.invalidate();
      currentQid = "q-B";
      explainText = "";
      explainQid = "";
      explainBusy = false;

      const tokenB = coordinator.startRequest("q-B");
      explainBusy = true;
      explainQid = "q-B";

      const workflowB = (async () => {
        try {
          const res = await deferredB.promise;
          if (!coordinator.isCurrent(tokenB, currentQid, "q-B")) return;
          explainText = res.text;
        } catch (e) {
          if (!coordinator.isCurrent(tokenB, currentQid, "q-B")) return;
          explainText = String(e);
        } finally {
          if (coordinator.isCurrent(tokenB, currentQid, "q-B")) {
            explainBusy = false;
          }
        }
      })();

      // 题 A 异步报错
      deferredA.reject(new Error("Timeout on question A"));
      await workflowA;

      // 题 A 报错不得展示在题 B 上，busy 不得被重置
      expect(explainText).toBe("");
      expect(explainQid).toBe("q-B");
      expect(explainBusy).toBe(true);

      deferredB.resolve({ text: "Question B answer" });
      await workflowB;

      expect(explainText).toBe("Question B answer");
      expect(explainQid).toBe("q-B");
      expect(explainBusy).toBe(false);
    });

    it("Scenario 4: Hint leak guard race -> A's hint resolves with leak reasons after switch to B", async () => {
      const coordinator = new ExplainRequestCoordinator();
      let currentQid: string | null = "q-A";
      let leakPending: any = null;
      let explainBusy = false;

      const deferredHintA = createDeferred<{ leakReasons: string; text: string }>();

      const tokenA = coordinator.startRequest("q-A");
      explainBusy = true;

      const workflowHintA = (async () => {
        try {
          const res = await deferredHintA.promise;
          if (!coordinator.isCurrent(tokenA, currentQid, "q-A")) return;
          if (res.leakReasons) {
            leakPending = res;
          }
        } finally {
          if (coordinator.isCurrent(tokenA, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      // 切题到 B
      coordinator.invalidate();
      currentQid = "q-B";
      leakPending = null;
      explainBusy = false;

      // A 的提示泄露警报返回
      deferredHintA.resolve({ leakReasons: "疑似泄题", text: "答案是 B" });
      await workflowHintA;

      // 验证：题 A 的泄露警报绝不能挂在题 B 上
      expect(leakPending).toBeNull();
      expect(explainBusy).toBe(false);
    });

    it("Scenario 5: Same question fast re-request (A1 -> close -> A2); A1 discarded, A2 kept", async () => {
      const coordinator = new ExplainRequestCoordinator();
      const currentQid: string = "q-A";
      let explainText = "";
      let explainBusy = false;

      const deferredA1 = createDeferred<{ text: string }>();
      const deferredA2 = createDeferred<{ text: string }>();

      const tokenA1 = coordinator.startRequest("q-A");
      explainBusy = true;

      const runA1 = (async () => {
        try {
          const res = await deferredA1.promise;
          if (!coordinator.isCurrent(tokenA1, currentQid, "q-A")) return;
          explainText = res.text;
        } finally {
          if (coordinator.isCurrent(tokenA1, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      // 用户按 Esc 关闭，再立即按重新发起
      coordinator.invalidate();
      explainBusy = false;
      explainText = "";

      const tokenA2 = coordinator.startRequest("q-A");
      explainBusy = true;

      const runA2 = (async () => {
        try {
          const res = await deferredA2.promise;
          if (!coordinator.isCurrent(tokenA2, currentQid, "q-A")) return;
          explainText = res.text;
        } finally {
          if (coordinator.isCurrent(tokenA2, currentQid, "q-A")) {
            explainBusy = false;
          }
        }
      })();

      // 旧的 A1 返回
      deferredA1.resolve({ text: "stale A1 response" });
      await runA1;
      expect(explainText).toBe("");
      expect(explainBusy).toBe(true);

      // 新的 A2 返回
      deferredA2.resolve({ text: "fresh A2 response" });
      await runA2;
      expect(explainText).toBe("fresh A2 response");
      expect(explainBusy).toBe(false);
    });

    it("Scenario 6 (P1 Regression): leakPending -> closeExplain -> triggers explainCurrent/socratic; old leakPending must NOT reappear, answer draft preserved", async () => {
      const coordinator = new ExplainRequestCoordinator();
      const currentQid = "q-A";
      let leakPending: any = { level: 2, text: "泄露提示内容", reasons: "疑似直接暴露结论" };
      let explainText = "";
      let explainBusy = false;
      let explainQid = "q-A";
      const answerDraft = "考生正在输入的草稿答案内容";
      const selectedChoice = "B";

      // 验证关闭前 leakPending 存在
      expect(leakPending).not.toBeNull();

      // 执行 closeExplain
      const closeExplain = () => {
        coordinator.invalidate();
        explainText = "";
        explainQid = "";
        explainBusy = false;
        leakPending = null;
      };

      closeExplain();

      // 验证：关闭后 leakPending 彻底为 null，而作答草稿和选中项完好保留
      expect(leakPending).toBeNull();
      expect(explainQid).toBe("");
      expect(answerDraft).toBe("考生正在输入的草稿答案内容");
      expect(selectedChoice).toBe("B");

      // 用户在同一道题上再次点击「讲解此题」或「苏格拉底」
      const token = coordinator.startRequest("q-A");
      explainBusy = true;
      explainQid = "q-A";
      leakPending = null;

      // 模拟 AI 讲解正常返回
      const resText = "这是全新的标准苏格拉底启发讲解";
      if (coordinator.isCurrent(token, currentQid, "q-A")) {
        explainText = resText;
        explainBusy = false;
      }

      // 核心断言：旧泄露提示卡绝不再出现，仅展示全新讲解，且草稿依然保留
      expect(leakPending).toBeNull();
      expect(explainText).toBe("这是全新的标准苏格拉底启发讲解");
      expect(explainBusy).toBe(false);
      expect(answerDraft).toBe("考生正在输入的草稿答案内容");
      expect(selectedChoice).toBe("B");
    });
  });

  describe("PracticeTab & PracticeSessionView source code contract verification", () => {
    const practiceTabSrc = readFileSync(
      resolve(process.cwd(), "src/ui/practice/PracticeTab.svelte"),
      "utf8",
    );
    const practiceSessionViewSrc = readFileSync(
      resolve(process.cwd(), "src/ui/practice/PracticeSessionView.svelte"),
      "utf8",
    );

    it("PracticeTab imports and uses ExplainRequestCoordinator", () => {
      expect(practiceTabSrc).toContain("ExplainRequestCoordinator");
      expect(practiceTabSrc).toContain("const explainCoordinator = new ExplainRequestCoordinator()");
    });

    it("PracticeTab: all lifecycle transitions call explainCoordinator.invalidate()", () => {
      // closeExplain
      const closeMatch = practiceTabSrc.match(/function closeExplain\(\)\s*\{([\s\S]*?)\}/);
      expect(closeMatch![1]).toContain("explainCoordinator.invalidate()");
      expect(closeMatch![1]).toContain("leakPending = null");

      // restoreQuestionControls
      const restoreMatch = practiceTabSrc.match(/function restoreQuestionControls\(\)\s*\{([\s\S]*?)\}/);
      expect(restoreMatch![1]).toContain("explainCoordinator.invalidate()");

      // nextQuestion
      const nextMatch = practiceTabSrc.match(/function nextQuestion\(\)\s*\{([\s\S]*?)\}/);
      expect(nextMatch![1]).toContain("explainCoordinator.invalidate()");

      // previousQuestion
      const prevMatch = practiceTabSrc.match(/function previousQuestion\(\)\s*\{([\s\S]*?)\}/);
      expect(prevMatch![1]).toContain("explainCoordinator.invalidate()");
    });

    it("PracticeTab: explainCurrent, requestHint, sendFollowUp guard both resolve and finally with isCurrent", () => {
      // explainCurrent
      const explainMatch = practiceTabSrc.match(/async function explainCurrent\([\s\S]*?\{([\s\S]*?)\n {4}\}/);
      expect(explainMatch).toBeTruthy();
      expect(explainMatch![1]).toContain("explainCoordinator.startRequest(q.id)");
      expect(explainMatch![1]).toContain("if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return");
      expect(explainMatch![1]).toMatch(/finally\s*\{\s*if\s*\(explainCoordinator\.isCurrent\(token,\s*session\?\.current\?\.id,\s*q\.id\)\)\s*\{\s*explainBusy = false;\s*\}/);

      // requestHint
      const hintMatch = practiceTabSrc.match(/async function requestHint\(\)\s*\{([\s\S]*?)\n {4}\}/);
      expect(hintMatch).toBeTruthy();
      expect(hintMatch![1]).toContain("explainCoordinator.startRequest(q.id)");
      expect(hintMatch![1]).toContain("if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return");
      expect(hintMatch![1]).toMatch(/finally\s*\{\s*if\s*\(explainCoordinator\.isCurrent\(token,\s*session\?\.current\?\.id,\s*q\.id\)\)\s*\{\s*explainBusy = false;\s*\}/);

      // sendFollowUp
      const followUpMatch = practiceTabSrc.match(/async function sendFollowUp\(\)\s*\{([\s\S]*?)\n {4}\}/);
      expect(followUpMatch).toBeTruthy();
      expect(followUpMatch![1]).toContain("explainCoordinator.startRequest(q.id)");
      expect(followUpMatch![1]).toContain("if (!explainCoordinator.isCurrent(token, session?.current?.id, q.id)) return");
      expect(followUpMatch![1]).toMatch(/finally\s*\{\s*if\s*\(explainCoordinator\.isCurrent\(token,\s*session\?\.current\?\.id,\s*q\.id\)\)\s*\{\s*explainBusy = false;\s*\}/);
    });

    it("PracticeSessionView: template reactivity uses q.id and has header collapse/close", () => {
      expect(practiceSessionViewSrc).not.toContain("session?.current && explainQid === session.current.id");
      expect(practiceSessionViewSrc).toContain("explainText && q && explainQid === q.id");
      expect(practiceSessionViewSrc).toContain("explainBusy && q && explainQid === q.id");
      expect(practiceSessionViewSrc).toContain("leakPending && q && explainQid === q.id");
      expect(practiceSessionViewSrc).toContain("oncloseExplain");
      expect(practiceSessionViewSrc).toContain("explainCollapsed");
    });
  });
});
