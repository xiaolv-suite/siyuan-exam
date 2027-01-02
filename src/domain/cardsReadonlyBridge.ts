/** T-P2-01：小驴闪卡公开只读桥消费（hasCapability 协商，失败静默降级，不写闪卡/人脉）。 */
export interface CardsReadonlyBridge {
  hasCapability?: (name: string) => boolean;
  queryCards?: (options: Record<string, unknown>) => Promise<any>;
  getSessionResult?: (sessionID: string) => Promise<any>;
  subscribe?: (event: string, listener: (detail: any) => void) => () => void;
}
export interface CardsSummary { id: string; front: string; state: string; due: number | null }
export interface CardsSessionSummary { sessionID: string; reviewed: number; again: number; hard: number; good: number; easy: number; durationMs: number }

function bridge(): CardsReadonlyBridge | null {
  try {
    const raw = (globalThis as any).xiaolvCards;
    return raw && typeof raw === "object" ? raw as CardsReadonlyBridge : null;
  } catch { return null; }
}
export function hasCardsCapability(name: "queryCards" | "getSessionResult" | "subscribe"): boolean {
  try { return bridge()?.hasCapability?.(name) === true; } catch { return false; }
}
async function safeRead(name: "queryCards" | "getSessionResult", arg: unknown): Promise<any> {
  if (!hasCardsCapability(name)) return null;
  try {
    const r = await (bridge() as any)?.[name]?.(arg);
    return r?.ok ? r.data : null;
  } catch { return null; }
}
export async function queryCardsReadonly(options: { docID?: string; tagID?: string; status?: "new" | "learning" | "review" | "relearning" | "suspended"; page?: number; pageSize?: number } = {}): Promise<CardsSummary[] | null> {
  return (await safeRead("queryCards", options))?.items ?? null;
}
export async function getCardsSessionResultReadonly(sessionID: string): Promise<CardsSessionSummary | null> {
  const id = String(sessionID ?? "").trim();
  return id ? safeRead("getSessionResult", id) : null;
}
export function subscribeCardsSessionEnded(listener: (detail: Record<string, any>) => void): () => void {
  const call = (d: unknown) => { try { listener(d as Record<string, any>); } catch { /* 隔离 */ } };
  if (hasCardsCapability("subscribe")) {
    try {
      const off = bridge()?.subscribe?.("session-ended", call);
      if (off) return off;
    } catch { /* 降级 */ }
  }
  if (typeof window === "undefined") return () => {};
  const handler = (evt: Event) => call((evt as CustomEvent).detail);
  window.addEventListener("lv-cards:session-ended", handler);
  return () => window.removeEventListener("lv-cards:session-ended", handler);
}
