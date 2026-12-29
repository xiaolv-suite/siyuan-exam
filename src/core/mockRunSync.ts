import { sanitizeLvUserError } from "@/libs/lv-notice-kit";
// ============================================================
// KS2 模考运行快照保存协调器
// - 作答/标旗/导航与加时共用同一条串行保存队列，慢存储下不会由旧回包覆盖新选择
// - 每次本地变更都有单调序号（写入快照 saveSeq）；只有最新序号落盘才标记“已保存”
// - 切后台/卸载/重试强制落盘，防抖窗口内的最后答案与题号不留在内存
// - 加时保存失败回滚后重新落盘，盘上倒计时与页面一致
// - 交卷先写带 finishedAt 的最终快照，重进只走成绩恢复，不重考、不重复交卷
// ============================================================
import type { MockRunSnapshot } from "./mock";

export interface MockRunSaveStatus {
  busy: boolean;
  queued: boolean;
  confirmed: boolean;
  error: string;
}

export interface MockRunSyncOptions {
  /** 用当前页面状态生成快照；没有进行中的考试时返回 null。 */
  build: (now: number) => MockRunSnapshot | null;
  /** 串行落盘（RunSync 已保证同一时刻只有一次调用）。 */
  save: (snap: MockRunSnapshot) => Promise<void>;
  now?: () => number;
  debounceMs?: number;
  describeError?: (error: unknown) => string;
  onStatus?: (status: MockRunSaveStatus) => void;
}

const IDLE: MockRunSaveStatus = { busy: false, queued: false, confirmed: false, error: "" };

export class MockRunSync {
  private readonly now: () => number;
  private readonly debounceMs: number;
  /** reset 世代：旧考试/旧页面的在途回包不得改写新考试状态 */
  private epoch = 0;
  /** 本地变更序号（每次作答/导航/加时 +1） */
  private requestSeq = 0;
  /** 已交给保存队列的最大序号 */
  private dispatchedSeq = 0;
  /** 已确认落盘的最大序号 */
  private savedSeq = 0;
  private inFlight = 0;
  private pending = false;
  /** 交卷后封盘：任何迟到的作答/导航都不得再写快照覆盖 finishedAt */
  private sealed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = 0;
  private failure: { seq: number; message: string } | null = null;
  private tail: Promise<void> = Promise.resolve();
  private status: MockRunSaveStatus = { ...IDLE };

  constructor(private readonly opts: MockRunSyncOptions) {
    this.now = opts.now ?? Date.now;
    this.debounceMs = opts.debounceMs ?? 500;
  }

  getState(): MockRunSaveStatus {
    return { ...this.status };
  }

  /** 新考试/放弃/离开页面：作废旧回包，清空状态（在途写入仍在后台完成）。
   *  initialSeq：续考重开 Tab 时从已落盘/已保存序号继续，保证新写入严格大于历史序号。 */
  reset(initialSeq = 0) {
    this.epoch++;
    this.cancelTimer();
    this.pending = false;
    this.sealed = false;
    const start = Number.isFinite(initialSeq) ? Math.max(0, Math.floor(initialSeq)) : 0;
    this.requestSeq = start;
    this.dispatchedSeq = start;
    this.savedSeq = start;
    this.inFlight = 0;
    this.lastAt = 0;
    this.failure = null;
    this.emit({ ...IDLE });
  }

  /** 本地状态已变化：防抖窗口内合并，force=true 立即落盘（切后台/退出/重试）。 */
  request(force = false) {
    if (this.sealed) return;
    this.requestSeq += 1;
    this.pending = true;
    const now = this.now();
    if (!force && now - this.lastAt < this.debounceMs) {
      this.failure = null;
      this.emit();
      if (!this.timer) {
        this.timer = setTimeout(() => {
          this.timer = null;
          this.dispatch();
        }, this.debounceMs - (now - this.lastAt));
      }
      return;
    }
    this.dispatch();
  }

  /** 立即保存当前状态并等到最新序号落盘；返回最新状态是否已确认。 */
  async saveNow(): Promise<boolean> {
    if (this.sealed) return false;
    const epoch = this.epoch;
    this.request(true);
    for (let round = 0; round < 4; round++) {
      await this.flush();
      // 保存期间离开考场/切到新考试/交卷封盘：本次结果不再代表当前会话，不得报成功
      if (epoch !== this.epoch || this.sealed) return false;
      const failedLatest = this.failure !== null && this.failure.seq === this.requestSeq;
      if (!this.pending && !failedLatest && this.savedSeq === this.requestSeq) return true;
      if (failedLatest) break;
      // 等待期间又发生本地变更：继续排空，避免把最新选择留在内存
    }
    if (epoch !== this.epoch || this.sealed) return false;
    return !this.pending && this.savedSeq === this.requestSeq;
  }

  /** 清掉防抖并等待在途写入完成（切后台/卸载前）。 */
  async flush(): Promise<void> {
    this.cancelTimer();
    if (this.pending) this.dispatch();
    await this.tail;
    while (this.pending) {
      this.cancelTimer();
      this.dispatch();
      await this.tail;
    }
  }

  /** 交卷：与普通保存共用同一条 tail（并发 finalize 也不会并排写），
   *  写一张带 finishedAt 的最终快照；重进只恢复成绩。 */
  async finalize(): Promise<boolean> {
    this.sealed = true;
    this.cancelTimer();
    this.pending = false;
    this.requestSeq += 1;
    this.dispatchedSeq = this.requestSeq;
    this.failure = null;
    const epoch = this.epoch;
    const seq = this.requestSeq;
    const snap = this.opts.build(this.now());
    if (!snap) {
      this.emit();
      return false;
    }
    snap.saveSeq = seq;
    this.inFlight += 1;
    this.emit();
    // 与 dispatch 同款串行：即使两次 finalize 同时到达，也按调用顺序逐张落盘
    const run = this.tail.then(() => this.opts.save(snap));
    this.tail = run.catch(() => undefined);
    try {
      await run;
      if (epoch !== this.epoch) return false;
      this.inFlight -= 1;
      this.savedSeq = seq;
      this.emit();
      return true;
    } catch (e) {
      if (epoch !== this.epoch) return false;
      this.inFlight -= 1;
      this.failure = { seq, message: this.describe(e) };
      this.emit();
      return false;
    }
  }

  /** 加时等“本地先改、保存失败要回滚”的动作：失败时回滚，并把回滚值重新写盘。 */
  async extend(change: () => number | null, rollback: (previous: number) => void): Promise<{ ok: boolean; error: string }> {
    if (this.sealed) return { ok: false, error: "" };
    const epoch = this.epoch;
    const previous = change();
    if (previous === null) return { ok: false, error: "" };
    if (await this.saveNow()) return { ok: true, error: "" };
    // 保存期间已离开考场/开始新考试/交卷：不得回滚到另一个会话，也不得提示成功
    if (epoch !== this.epoch || this.sealed) return { ok: false, error: "" };
    const error = this.getState().error;
    rollback(previous);
    await this.saveNow(); // 回滚也要落盘；若再次失败，错误与重试入口保留
    return { ok: false, error };
  }

  private dispatch() {
    this.cancelTimer();
    if (!this.pending && this.dispatchedSeq === this.requestSeq) return;
    const seq = this.requestSeq;
    const now = this.now();
    this.pending = false;
    this.lastAt = now;
    this.failure = null;
    const snap = this.opts.build(now);
    this.dispatchedSeq = seq;
    if (!snap) {
      this.emit();
      return;
    }
    snap.saveSeq = seq;
    this.inFlight += 1;
    this.emit();
    const epoch = this.epoch;
    const run = this.tail.then(() => this.opts.save(snap));
    this.tail = run.catch(() => undefined);
    void run
      .then(() => {
        if (epoch !== this.epoch) return;
        this.inFlight -= 1;
        this.savedSeq = Math.max(this.savedSeq, seq);
        this.emit();
      })
      .catch((e) => {
        if (epoch !== this.epoch) return;
        this.inFlight -= 1;
        // 旧快照失败不覆盖新选择的保存状态：只有最新序号失败才提示
        if (seq === this.requestSeq) this.failure = { seq, message: this.describe(e) };
        this.emit();
      });
  }

  private emit(override?: MockRunSaveStatus) {
    const error = this.failure !== null && this.failure.seq === this.requestSeq ? this.failure.message : "";
    this.status = override ?? {
      busy: this.inFlight > 0,
      queued: this.pending,
      confirmed: this.inFlight === 0 && !this.pending && this.savedSeq === this.requestSeq && this.requestSeq > 0,
      error,
    };
    this.opts.onStatus?.({ ...this.status });
  }

  private cancelTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private describe(error: unknown): string {
    if (this.opts.describeError) return this.opts.describeError(error);
    return readableError(error);
  }
}

/** 宿主/内核可能抛出普通错误对象（{message}/{msg}/{code}），避免 String() 后提示 [object Object]。 */
function readableError(error: unknown, depth = 0): string {
  if (typeof error === "string") return error.trim() || "未知错误";
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    for (const key of ["message", "msg", "reason"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    const nested = record.error;
    if (typeof nested === "string" && nested.trim()) return nested.trim();
    if (nested && typeof nested === "object" && nested !== error && depth < 2) {
      const nestedText = readableError(nested, depth + 1);
      if (nestedText !== "未知错误") return nestedText;
    }
    const code = record.code;
    if (typeof code === "string" && code.trim()) return code.trim();
    if (typeof code === "number" && Number.isFinite(code)) return `code ${code}`;
    if (error instanceof Error && error.name) return error.name;
    try {
      const json = JSON.stringify(error);
      if (json && json !== "{}" && json !== "[]") return json;
    } catch {
      /* 循环引用等无法序列化时退回通用文案 */
    }
    return "未知错误";
  }
  if (error === undefined || error === null) return "未知错误";
  const text = sanitizeLvUserError(error);
  return text === "[object Object]" ? "未知错误" : text;
}
