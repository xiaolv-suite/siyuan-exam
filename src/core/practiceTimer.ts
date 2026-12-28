/**
 * 练习/背诵单题秒表的可暂停累计时钟（纯函数，Node 可单测）。
 *
 * 语义：活动期间仍以壁钟为准；跳转思源原笔记查看期间暂停计时，
 * 返回/交互后恢复，已暂停的时长不计入单题作答耗时（与闪卡 CF-03 一致）。
 * 全真模考倒计时（MockSession/MockTab）不使用本模块，仍按真实壁钟计时。
 */
export interface PausableClock {
  startedAt: number;
  pausedAt: number;
  pausedMs: number;
}

export function idleClock(): PausableClock {
  return { startedAt: 0, pausedAt: 0, pausedMs: 0 };
}

export function startClock(now: number = Date.now()): PausableClock {
  const startedAt = Number.isFinite(now) && now > 0 ? now : Date.now();
  return { startedAt, pausedAt: 0, pausedMs: 0 };
}

export function pauseClock(clock: PausableClock, now: number = Date.now()): PausableClock {
  if (!clock || clock.startedAt <= 0 || clock.pausedAt > 0) return clock;
  return { ...clock, pausedAt: Math.max(clock.startedAt, now) };
}

export function resumeClock(clock: PausableClock, now: number = Date.now()): PausableClock {
  if (!clock || clock.pausedAt <= 0) return clock;
  const delta = Math.max(0, now - clock.pausedAt);
  return { ...clock, pausedAt: 0, pausedMs: Math.max(0, clock.pausedMs) + delta };
}

export function isClockPaused(clock: PausableClock | null | undefined): boolean {
  return Boolean(clock && clock.pausedAt > 0);
}

/** 当前已累计的有效作答毫秒数；暂停期间冻结在暂停时刻，恢复后自动扣除暂停段。 */
export function elapsedClockMs(clock: PausableClock | null | undefined, now: number = Date.now()): number {
  if (!clock || clock.startedAt <= 0) return 0;
  const end = clock.pausedAt > 0 ? clock.pausedAt : now;
  return Math.max(0, end - clock.startedAt - Math.max(0, clock.pausedMs));
}
