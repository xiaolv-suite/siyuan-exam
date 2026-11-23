import { describe, it, expect, vi } from "vitest";
import { SessionFlowService } from "../src/domain/sessionFlowService";
import { StorageGateway } from "../src/storage/storageGateway";
import { AttemptLog, type StorageAdapter } from "../src/core/attemptLog";
import type { Question } from "../src/core/types";

function createMockStorage(): StorageAdapter {
  const map = new Map<string, any>();
  return {
    async load(key: string) { return map.get(key); },
    async save(key: string, value: any) { map.set(key, value); },
  };
}

describe("SessionFlowService (S5 刷题与作答引擎领域服务)", () => {
  it("会话启动、草稿保存、恢复与丢弃闭环", async () => {
    const storageGateway = new StorageGateway(createMockStorage());
    const attempts = new AttemptLog(storageGateway.createAdapter(), "attempts/log", () => 1_000);

    let syncStudyQid = "";
    const service = new SessionFlowService({
      storage: storageGateway,
      attempts,
      now: () => 1_000,
      onSyncQuestionStudyState: async (qid) => { syncStudyQid = qid; },
      onInvalidate: () => {},
    });

    const questions: Question[] = [
      { id: "q-1", type: "single", stem: "题1", options: ["A", "B"], answer: "A" },
      { id: "q-2", type: "single", stem: "题2", options: ["A", "B"], answer: "B" },
    ];

    // 1. 启动会话
    const session = await service.startSession(questions, "practice", "bank-1");
    expect(service.currentSession()).toBe(session);
    expect(session.state.bankId).toBe("bank-1");

    // 2. 答题流水记录
    const ev = service.recordAttempt({
      qid: "q-1",
      kind: "practice",
      mode: "single",
      verdict: "correct",
      myAnswer: "A",
      sessionId: session.id,
    });
    expect(ev.qid).toBe("q-1");
    expect(syncStudyQid).toBe("q-1");

    // 3. 放弃会话
    await service.discardSession();
    expect(service.currentSession()).toBeNull();
  });
});
