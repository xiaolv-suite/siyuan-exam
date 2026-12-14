import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ExamApp } from "../src/app";
import { assemble, MockSession, type Blueprint, type MockRunSnapshot } from "../src/core/mock";
import { MockRunSync, type MockRunSaveStatus } from "../src/core/mockRunSync";
import { makeQuestion } from "../src/core/blockTemplate";
import type { Question } from "../src/core/types";
import type { StorageAdapter } from "../src/core/attemptLog";
import type { MockRecord } from "../src/domain/mockService";

// KS2：弱网连续作答、加时与切后台恢复
// 作答和计时共用一条串行保存队列；延迟旧回包、加时失败、切后台都不能覆盖最后一次有效选择。

const q = (id: string): Question & { blockId?: string } => ({
  ...makeQuestion({ type: "single", stem: `题${id}`, options: ["1", "2"], answer: "A" }),
  id,
  sourceKind: "mock" as const,
  kp: "言语",
});

const bank: Question[] = [q("k1"), q("k2"), q("k3"), q("k4")];

const bp: Blueprint = {
  id: "bp-ks2",
  name: "行测模拟",
  durationS: 1800,
  passLine: 60,
  shuffleOptions: false,
  sectionTimed: false,
  sections: [{ name: "言语", count: 4, scoreEach: 1, source: "mixed", types: [] }],
};

const START = 1_000_000;

function newSession() {
  const r = assemble(bp, bank, () => 0);
  return new MockSession(bp, r.paper, { sectionOf: r.sectionOf, scoreOf: r.scoreOf }, START);
}

type Gate = { value: MockRunSnapshot; resolve: () => void; reject: (e: unknown) => void };

/** mock/run 写入闸门：手动放行/失败，其余键直写；读回 JSON 副本，贴近真实存储 */
function gatedStorage() {
  const map = new Map<string, unknown>();
  const gates: Gate[] = [];
  let gated = false;
  const adapter: StorageAdapter = {
    async load(key: string) {
      const v = map.get(key);
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    async save(key: string, value: unknown) {
      if (key === "mock/run" && gated) {
        await new Promise<void>((resolve, reject) => {
          gates.push({ value: value as MockRunSnapshot, resolve, reject });
        });
        return;
      }
      map.set(key, value === undefined ? value : JSON.parse(JSON.stringify(value)));
    },
  };
  return {
    adapter,
    gates,
    map,
    open() { gated = false; },
    close() { gated = true; },
    async release(ok = true, error: unknown = new Error("网络超时")) {
      const gate = gates.shift();
      if (!gate) throw new Error("没有待放行的写入");
      if (ok) {
        map.set("mock/run", JSON.parse(JSON.stringify(gate.value)));
        gate.resolve();
      } else {
        gate.reject(error);
      }
      await tick();
    },
  };
}

async function tick(rounds = 16) {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function waitForGates(store: ReturnType<typeof gatedStorage>, count: number) {
  for (let i = 0; i < 200 && store.gates.length < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  expect(store.gates).toHaveLength(count);
}

function makeApp(store: ReturnType<typeof gatedStorage>) {
  return new ExamApp({ client: {} as never, storage: store.adapter });
}

function makeSync(app: ExamApp, session: MockSession, runId: string, clock: () => number) {
  const states: MockRunSaveStatus[] = [];
  const sync = new MockRunSync({
    build: (now) => session.toSnapshot(runId, now),
    save: (snap) => app.saveMockRun(snap),
    now: clock,
    debounceMs: 500,
    onStatus: (s) => states.push(s),
  });
  return { sync, states };
}

function recordOf(session: MockSession, runId: string): MockRecord {
  const sc = session.score();
  return {
    id: bp.id,
    runId,
    name: bp.name,
    startedAt: session.state.startedAt,
    submittedAt: session.state.finishedAt ?? Date.now(),
    total: sc.total,
    full: sc.full,
    percent: sc.percent,
    pass: sc.pass,
    extraTimeS: session.state.extraTimeS,
  };
}

describe("KS2 弱网作答/加时/切后台保存协调", () => {
  it("延迟旧回包不能确认已保存；最新选择、题号、倒计时一致", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 10_000;
    const { sync } = makeSync(app, session, "r-order", () => now);

    // S1：第一次选择 A，旧回包故意延迟
    store.close();
    session.setAnswer("k1", "A", now);
    sync.request(true);
    await tick();
    expect(store.gates).toHaveLength(1);

    // 用户快速改答 B 并跳到第 3 题（仍在 500ms 防抖窗口）
    now += 100;
    session.setAnswer("k1", "B", now);
    session.navigateTo(2, now);
    sync.request();
    expect(sync.getState()).toMatchObject({ busy: true, queued: true, confirmed: false });

    // 旧回包此刻才回来：不得把“B 已改”标成已保存
    await store.release(true);
    expect(sync.getState().confirmed).toBe(false);
    expect(sync.getState().queued).toBe(true);
    expect((await app.loadMockRun())?.answers.find((a) => a.qid === "k1")?.answer).toBe("A");

    // 防抖到点/切后台强制保存：最新快照胜出
    const flushing = sync.flush();
    await tick();
    expect(store.gates).toHaveLength(1);
    expect(store.gates[0].value.answers.find((a) => a.qid === "k1")?.answer).toBe("B");
    expect(store.gates[0].value.cursor).toBe(2);
    await store.release(true);
    await flushing;
    expect(sync.getState()).toMatchObject({ busy: false, queued: false, confirmed: true, error: "" });

    const onDisk = await app.loadMockRun();
    expect(onDisk?.answers.find((a) => a.qid === "k1")?.answer).toBe("B");
    expect(onDisk?.cursor).toBe(2);
    const restored = MockSession.restore(onDisk!, bank);
    expect(restored.session.answers.get("k1")?.answer).toBe("B");
    expect(restored.session.cursor).toBe(2);
    expect(restored.session.remaining(now)).toBe(session.remaining(now));
  });

  it("加时保存失败：回滚并重写快照，切后台再进入倒计时不虚增", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 20_000;
    const { sync } = makeSync(app, session, "r-extend", () => now);

    session.setAnswer("k1", "A", now);
    await sync.saveNow();
    expect(sync.getState().confirmed).toBe(true);

    // S2：加时 +300s，写入失败
    now += 1000;
    store.close();
    const extend = sync.extend(
      () => {
        const previous = session.state.extraTimeS ?? 0;
        return session.extendTime(300) === null ? null : previous;
      },
      (previous) => { session.state.extraTimeS = previous > 0 ? previous : undefined; },
    );
    await tick();
    expect(store.gates[0].value.extraTimeS).toBe(300);
    await store.release(false); // S2 失败
    await waitForGates(store, 1); // 回滚后的 S3 已排队
    expect(session.state.extraTimeS ?? 0).toBe(0); // 内存已回滚
    expect(store.gates[0].value.extraTimeS).toBeUndefined();
    expect(store.gates[0].value.answers.find((a) => a.qid === "k1")?.answer).toBe("A");
    await store.release(true);
    const result = await extend;
    expect(result.ok).toBe(false);
    expect(result.error).toContain("网络超时");
    expect(sync.getState()).toMatchObject({ busy: false, confirmed: true, error: "" });

    // 切后台再进入：盘上是回滚后的倒计时，不是失败却生效的 +300s
    store.open();
    sync.request(true);
    await sync.flush();
    const onDisk = await app.loadMockRun();
    expect(onDisk?.extraTimeS).toBeUndefined();
    expect((onDisk?.answers ?? []).find((a) => a.qid === "k1")?.answer).toBe("A");
    const restored = MockSession.restore(onDisk!, bank);
    expect(restored.session.state.extraTimeS).toBeUndefined();
    expect(restored.session.remaining(now)).toBe(session.remaining(now));

    // 失败可重试：下一次保存成功后错误清除、状态回到已保存
    store.close();
    sync.request(true);
    await tick();
    await store.release(false);
    await tick();
    expect(sync.getState().error).toContain("网络超时");
    store.open();
    await expect(sync.saveNow()).resolves.toBe(true);
    expect(sync.getState()).toMatchObject({ busy: false, confirmed: true, error: "" });
  });

  it("加时保存失败：宿主抛非 Error 错误对象时提示可读原因，不含 [object Object]；回滚与重试不变", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 25_000;
    const { sync, states } = makeSync(app, session, "r-extend-object", () => now);

    session.setAnswer("k1", "A", now);
    await sync.saveNow();
    expect(sync.getState()).toMatchObject({ busy: false, confirmed: true, error: "" });

    // 复现：宿主 saveData 直接抛出普通错误对象 { code, msg }，不是 Error 实例
    const hostError = { code: 500, msg: "思源写入失败：存储目录只读" };
    now += 1000;
    store.close();
    const extend = sync.extend(
      () => {
        const previous = session.state.extraTimeS ?? 0;
        return session.extendTime(300) === null ? null : previous;
      },
      (previous) => { session.state.extraTimeS = previous > 0 ? previous : undefined; },
    );
    await tick();
    expect(store.gates[0].value.extraTimeS).toBe(300);
    await store.release(false, hostError); // S2 以普通对象失败
    await waitForGates(store, 1); // 回滚后的 S3 已排队
    expect(session.state.extraTimeS ?? 0).toBe(0);
    expect(store.gates[0].value.extraTimeS).toBeUndefined();
    await store.release(true);
    const result = await extend;

    expect(result.ok).toBe(false);
    expect(result.error).toContain("思源写入失败：存储目录只读");
    expect(result.error).not.toContain("[object Object]");
    expect(sync.getState()).toMatchObject({ busy: false, confirmed: true, error: "" });
    expect(states.every((s) => !s.error.includes("[object Object]"))).toBe(true);
    expect(states.some((s) => s.error.includes("思源写入失败：存储目录只读"))).toBe(true);

    // 与 MockTab 相同的提示模板：格式保持原意，且含可读原因
    const prompt = "加时未保存，已撤销本次调整：{message}".replace("{message}", result.error);
    expect(prompt).toBe("加时未保存，已撤销本次调整：思源写入失败：存储目录只读");
    expect(prompt).not.toContain("[object Object]");

    // 回滚值已重新落盘，盘上没有失败却生效的 +300s
    const rolledBack = await app.loadMockRun();
    expect(rolledBack?.extraTimeS).toBeUndefined();
    expect(rolledBack?.answers.find((a) => a.qid === "k1")?.answer).toBe("A");

    // 成功路径不变：重试加时成功并落盘，错误状态清除
    store.open();
    now += 1000;
    const retry = await sync.extend(
      () => {
        const previous = session.state.extraTimeS ?? 0;
        return session.extendTime(300) === null ? null : previous;
      },
      (previous) => { session.state.extraTimeS = previous > 0 ? previous : undefined; },
    );
    expect(retry).toEqual({ ok: true, error: "" });
    expect(session.state.extraTimeS).toBe(300);
    expect((await app.loadMockRun())?.extraTimeS).toBe(300);
    expect(sync.getState()).toMatchObject({ busy: false, confirmed: true, error: "" });
  });

  it("保存错误对象格式化：message/msg/code 均可读，不出现 [object Object]", async () => {
    const cases: Array<[unknown, string]> = [
      [{ message: "磁盘只读" }, "磁盘只读"],
      [{ code: 500, msg: "内核拒绝写入" }, "内核拒绝写入"],
      [{ code: 503 }, "503"],
      [{ code: "EACCES" }, "EACCES"],
      [new Error("网络超时"), "网络超时"],
      ["字符串错误", "字符串错误"],
    ];
    for (const [thrown, expected] of cases) {
      const session = newSession();
      session.setAnswer("k1", "A", START);
      const sync = new MockRunSync({
        build: (now) => session.toSnapshot("r-error-shape", now),
        save: async () => { throw thrown; },
        now: () => START,
      });
      const result = await sync.extend(
        () => {
          const previous = session.state.extraTimeS ?? 0;
          return session.extendTime(300) === null ? null : previous;
        },
        (previous) => { session.state.extraTimeS = previous > 0 ? previous : undefined; },
      );
      expect(result.ok).toBe(false);
      expect(result.error).toContain(expected);
      expect(result.error).not.toContain("[object Object]");
    }
  });

  it("切后台强制落盘：防抖窗口内的最后答案与题号在重进时仍在", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 30_000;
    const { sync } = makeSync(app, session, "r-hidden", () => now);

    session.setAnswer("k1", "A", now);
    await sync.saveNow();

    now += 100;
    session.setAnswer("k3", "B", now);
    session.navigateTo(3, now);
    sync.request(); // 500ms 防抖内：还没有发出写入
    expect(store.gates).toHaveLength(0);
    expect((await app.loadMockRun())?.cursor).toBe(0);

    // visibilitychange=hidden → persistRun(true)：立即落盘，不再等防抖定时器
    store.close();
    sync.request(true);
    await tick();
    expect(store.gates).toHaveLength(1);
    await store.release(true);
    await sync.flush();

    const onDisk = await app.loadMockRun();
    expect(onDisk?.cursor).toBe(3);
    expect(onDisk?.answers.find((a) => a.qid === "k3")?.answer).toBe("B");
    const restored = MockSession.restore(onDisk!, bank);
    expect(restored.session.cursor).toBe(3);
    expect(restored.session.remaining(now)).toBe(session.remaining(now));
  });

  it("交卷只写一张最终快照：旧的在途进行中快照不能覆盖 finishedAt", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 60_000;
    const { sync } = makeSync(app, session, "r-submit", () => now);

    session.setAnswer("k1", "A", now);
    store.close();
    sync.request(true); // 进行中快照 S1 在途
    await tick();

    now += 1000;
    session.submit(now);
    const finalize = sync.finalize(); // 排在 S1 之后
    await tick();
    expect(store.gates).toHaveLength(1); // 仍卡在 S1

    await store.release(true); // S1 成功
    await waitForGates(store, 1); // 最终快照开始
    expect(store.gates[0].value.finishedAt).toBe(now);
    await store.release(true);
    await expect(finalize).resolves.toBe(true);

    // 封盘后任何迟到的保存请求都不再写快照
    sync.request(true);
    await tick();
    expect(store.gates).toHaveLength(0);

    const onDisk = await app.loadMockRun();
    expect(onDisk?.finishedAt).toBe(now); // 最终仍是已交卷快照

    // 成绩已写：重进只确认成绩并清快照，不再交卷、不再多一条记录
    store.open(); // 恢复存储，允许 clearMockRun 写入 null
    const record = recordOf(session, "r-submit");
    await app.saveMockResult(record);
    expect(await app.recoverSubmittedRun(onDisk!, record)).toBe("present");
    expect(await app.loadMockRun()).toBeNull();
    expect(await app.listMockResults()).toHaveLength(1);

    // 同一快照再恢复一次（模拟重复回放）也不会生成第二条
    expect(await app.recoverSubmittedRun(onDisk!, record)).toBe("present");
    expect(await app.listMockResults()).toHaveLength(1);
  });

  it("保存序号守卫：晚到的旧 saveSeq 明确报错，不覆盖已落盘的新选择", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    const now = START + 70_000;

    const answerOf = (snap: MockRunSnapshot, qid: string) => snap.answers.find((a) => a.qid === qid)?.answer;

    session.setAnswer("k1", "A", now);
    const newer: MockRunSnapshot = { ...session.toSnapshot("r-seq", now), saveSeq: 5 };
    session.setAnswer("k1", "B", now + 1);
    const older: MockRunSnapshot = { ...session.toSnapshot("r-seq", now + 1), saveSeq: 4 };

    await app.saveMockRun(newer);
    await expect(app.saveMockRun(older)).rejects.toThrow(/saveSeq 4 小于已落盘 5/);
    expect(answerOf((await app.loadMockRun())!, "k1")).toBe("A");

    // 更大序号正常生效
    await app.saveMockRun({ ...older, saveSeq: 6 });
    expect(answerOf((await app.loadMockRun())!, "k1")).toBe("B");
  });

  it("P0 续考重开 Tab：reset 续接历史 saveSeq，最终快照仍真正落盘", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    const runId = "r-resume";
    let now = START + 80_000;
    const first = makeSync(app, session, runId, () => now);

    // 同一 ExamApp 同一 run 连续保存 5 次（模拟续考前已落盘的历史）
    for (let i = 1; i <= 5; i++) {
      now += 1000;
      session.setAnswer(`k${((i - 1) % 4) + 1}`, i % 2 ? "A" : "B", now);
      await first.sync.saveNow();
    }
    const persisted = await app.loadMockRun();
    expect(persisted?.saveSeq).toBe(5);
    expect(app.getLastMockRunSaveSeq(runId)).toBe(5);
    expect(app.getLastMockRunSaveSeq("other-run")).toBe(0);

    // 模拟关闭 Tab 后重开：新 MockRunSync，从快照恢复会话，续接序号
    const restored = MockSession.restore(persisted!, bank);
    expect(restored.alreadySubmitted).toBe(false);
    const second = makeSync(app, restored.session, runId, () => now);
    second.sync.reset(Math.max(persisted!.saveSeq ?? 0, app.getLastMockRunSaveSeq(runId)));

    now += 1000;
    restored.session.setAnswer("k4", "B", now);
    now += 1000;
    restored.session.submit(now);
    await expect(second.sync.finalize()).resolves.toBe(true);

    const onDisk = await app.loadMockRun();
    expect(onDisk?.saveSeq).toBe(6); // 严格大于历史 5
    expect(onDisk?.finishedAt).toBe(now);
    expect(onDisk?.answers.find((a) => a.qid === "k4")?.answer).toBe("B");
    expect(app.getLastMockRunSaveSeq(runId)).toBe(6);
  });

  it("P1 saveNow 期间 reset：不把归零状态误报为已保存", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    let now = START + 90_000;
    const { sync } = makeSync(app, session, "r-reset-save", () => now);

    session.setAnswer("k1", "A", now);
    await sync.saveNow();
    store.close();
    now += 100;
    session.setAnswer("k2", "B", now);
    const pending = sync.saveNow();
    await tick();
    expect(store.gates).toHaveLength(1);

    sync.reset(); // 离开考场/新考试
    await store.release(true);
    await expect(pending).resolves.toBe(false);
  });

  it("P1 extend 期间 reset：不回滚另一个会话、不提示成功", async () => {
    const store = gatedStorage();
    const app = makeApp(store);
    const session = newSession();
    const now = START + 95_000;
    const { sync } = makeSync(app, session, "r-reset-extend", () => now);

    session.setAnswer("k1", "A", now);
    await sync.saveNow();
    store.close();
    const rollback = vi.fn();
    const extend = sync.extend(
      () => {
        const previous = session.state.extraTimeS ?? 0;
        return session.extendTime(300) === null ? null : previous;
      },
      rollback,
    );
    await tick();
    expect(store.gates[0].value.extraTimeS).toBe(300);

    sync.reset();
    await store.release(true);
    await expect(extend).resolves.toEqual({ ok: false, error: "" });
    expect(rollback).not.toHaveBeenCalled();
  });

  it("P1 并发 finalize 共用同一条 tail，不并排写", async () => {
    const session = newSession();
    let active = 0;
    let maxActive = 0;
    const done: number[] = [];
    const sync = new MockRunSync({
      build: () => session.toSnapshot("r-finalize-two", START),
      save: async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        done.push(active);
      },
      now: () => START,
    });

    const [a, b] = await Promise.all([sync.finalize(), sync.finalize()]);
    expect([a, b]).toEqual([true, true]);
    expect(maxActive).toBe(1);
    expect(done).toHaveLength(2);
  });

  it("接线守卫：作答/计时共用协调器，hidden/pagehide 强制落盘，交卷先 finalize", () => {
    const src = readFileSync(resolve(import.meta.dirname, "../src/ui/mock/MockTab.svelte"), "utf8");
    expect(src).toContain("new MockRunSync(");
    expect(src).toContain("void runSync.flush()");
    expect(src).not.toContain("lastSnapAt");
    expect(src).not.toContain("snapshotTimer");

    const visStart = src.indexOf("function onVisibilityChange");
    const visEnd = src.indexOf("function onPageHide", visStart);
    expect(src.slice(visStart, visEnd)).toContain("persistRun(true)");
    expect(src).toContain('window.addEventListener("pagehide", onPageHide)');

    const fadeStart = src.indexOf("async function resumeExam");
    const fadeEnd = src.indexOf("async function discardRun", fadeStart);
    const resumeBlock = src.slice(fadeStart, fadeEnd);
    expect(resumeBlock).toContain("getLastMockRunSaveSeq");
    expect(resumeBlock).toContain("runSync.reset(initialSaveSeq)");
    expect(resumeBlock.indexOf("runSync.reset(initialSaveSeq)")).toBeLessThan(resumeBlock.indexOf("finishExam(true)"));
    expect(resumeBlock.indexOf("runSync.reset(initialSaveSeq)")).toBeLessThan(resumeBlock.indexOf("persistRun()"));
    expect(resumeBlock).toContain("snap.saveSeq ?? 0");

    const extStart = src.indexOf("async function extendExamTime");
    const extEnd = src.indexOf("已交卷快照的卷面", extStart);
    expect(src.slice(extStart, extEnd)).toContain("runSync.extend(");

    const finishStart = src.indexOf("async function finishExam");
    const finishEnd = src.indexOf("async function retryFinishExam", finishStart);
    const finishBlock = src.slice(finishStart, finishEnd);
    expect(finishBlock).toContain("session.submit(submitNow)");
    expect(finishBlock.indexOf("runSync.finalize()")).toBeGreaterThan(finishBlock.indexOf("session.submit(submitNow)"));
    expect(finishBlock.indexOf("runSync.finalize()")).toBeLessThan(finishBlock.indexOf("app.saveMockResult"));
    const retryBlock = src.slice(finishEnd, src.indexOf("function handleToggleFlag", finishEnd));
    expect(retryBlock).toContain("runSync.finalize()");
  });
});




