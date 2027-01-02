import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractMockCheckinSettings, syncMockSessionCheckin } from "../src/ui/mock/mockCheckin";

function fakeApp() {
  const store = new Map<string, unknown>();
  let attempts = 12;
  return {
    store,
    setAttempts(n: number) { attempts = n; },
    loadAux: async (key: string) => store.get(key),
    saveAux: async (key: string, value: unknown) => { store.set(key, structuredClone(value)); },
    attempts: { all: () => Array.from({ length: attempts }, () => ({ ts: Date.now(), verdict: "correct" })) },
  } as any;
}

describe("T-P2-06 mock hand-in check-in", () => {
  it("reads check-in bridge settings from the plugin host", () => {
    expect(extractMockCheckinSettings({
      settingUtils: { get: (key: string) => ({ checkinItemId: " study ", checkinThreshold: "5", dailyGoal: 20 } as Record<string, unknown>)[key] },
    })).toEqual({ checkinItemId: "study", checkinThreshold: 5, dailyGoal: 20 });
    expect(extractMockCheckinSettings(null)).toEqual({ checkinItemId: "", checkinThreshold: 0, dailyGoal: 10 });
  });

  it("records exam:session identity on hand-in and replay stays idempotent", async () => {
    const app = fakeApp();
    const recordEventsBatch = vi.fn(async ([event]: any[]) => [{ kind: "recorded", eventId: `ev-${event.externalRef}` }]);
    const win = {
      siyuanCheckin: {
        protocol: "siyuan-checkin",
        whenReady: async () => true,
        hasCapability: (name: string) => name === "events.record.batch",
        recordEventsBatch,
      },
    } as any;
    const plugin = { settingUtils: { get: (key: string) => (key === "checkinItemId" ? "study" : key === "dailyGoal" ? 10 : 0) } };
    const session = { id: "r-mock-1", total: 4, correct: 3, endedAt: Date.now() };

    expect((await syncMockSessionCheckin(app, plugin, session, win))?.status).toBe("synced");
    expect(recordEventsBatch).toHaveBeenCalledTimes(1);
    const [event] = recordEventsBatch.mock.calls[0][0];
    expect(event).toMatchObject({
      itemId: "study",
      value: 4,
      unit: "题",
      source: "api",
      externalRef: "exam:session:study:r-mock-1",
    });

    expect((await syncMockSessionCheckin(app, plugin, session, win))?.status).toBe("below-threshold");
    expect(recordEventsBatch).toHaveBeenCalledTimes(1);
  });

  it("stays disabled without an explicit item and keeps below-threshold sessions pending in the ledger", async () => {
    const app = fakeApp();
    const recordEventsBatch = vi.fn();
    const win = { siyuanCheckin: { protocol: "siyuan-checkin", whenReady: async () => true, hasCapability: () => true, recordEventsBatch } } as any;
    expect(await syncMockSessionCheckin(app, { settingUtils: { get: () => "" } }, { id: "r-a", total: 4, correct: 4 }, win)).toBeNull();
    expect(recordEventsBatch).not.toHaveBeenCalled();

    app.setAttempts(2);
    const plugin = { settingUtils: { get: (key: string) => (key === "checkinItemId" ? "study" : 10) } };
    const res = await syncMockSessionCheckin(app, plugin, { id: "r-low", total: 4, correct: 4, endedAt: Date.now() }, win);
    expect(res?.status).toBe("below-threshold");
    expect(recordEventsBatch).not.toHaveBeenCalled();
  });

  it("MockTab emits hand-in check-in from both finish and retry paths", () => {
    const src = readFileSync(resolve(import.meta.dirname, "../src/ui/mock/MockTab.svelte"), "utf8");
    expect(src).toContain("syncMockSessionCheckin(app, plugin");
    expect(src).toContain("id: effectiveRunId");
    expect(src).toContain("endedAt: session.state.finishedAt ?? Date.now()");
  });
});
