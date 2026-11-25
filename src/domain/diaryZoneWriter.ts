import type { IHostBridge } from "../kernel/client";
import {
  buildXiaolvLifeLogAttrs,
  ensureXiaolvDiaryZone,
  type XiaolvLifeLogEntry,
} from "../libs/lv-notice-kit";

async function fallbackBrowserKernelPost(
  endpoint: string,
  payload: unknown,
): Promise<{ code: number; msg?: string; data?: unknown }> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  return (await res.json()) as { code: number; msg?: string; data?: unknown };
}

function hasBridgeRawPost(bridge: IHostBridge): boolean {
  if (typeof bridge.canRawPost === "function") return bridge.canRawPost();
  return typeof bridge.rawPost === "function";
}

function hasRealSiYuanRuntime(): boolean {
  return typeof globalThis !== "undefined" && Boolean((globalThis as unknown as { siyuan?: unknown }).siyuan);
}

function extractCreatedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ops = (raw as { doOperations?: { id?: string }[] }[])[0]?.doOperations;
  if (!Array.isArray(ops)) return [];
  return ops.map((o) => String(o?.id ?? "")).filter(Boolean);
}

export async function attachLifeLogAttrsToBlock(
  bridge: IHostBridge,
  blockId: string,
  entry: XiaolvLifeLogEntry,
): Promise<Record<string, string>> {
  const attrs = buildXiaolvLifeLogAttrs(entry);
  if (!blockId) return attrs;
  if (hasBridgeRawPost(bridge)) {
    if (typeof bridge.setBlockAttrs === "function") {
      await bridge.setBlockAttrs(blockId, attrs);
    } else {
      await bridge.rawPost!("/api/attr/setBlockAttrs", { id: blockId, attrs });
    }
    return attrs;
  }
  if (hasRealSiYuanRuntime()) {
    await fallbackBrowserKernelPost("/api/attr/setBlockAttrs", { id: blockId, attrs });
  }
  return attrs;
}

export async function writeInsideXiaolvDiaryZone(params: {
  bridge: IHostBridge;
  docId: string;
  markdown: string;
  lifeLogEntry: XiaolvLifeLogEntry;
}): Promise<{ blockIds: string[]; zoneHeadingId?: string; anchorBlockId?: string; attrs: Record<string, string> }> {
  const { bridge, docId, markdown, lifeLogEntry } = params;
  const attrs = buildXiaolvLifeLogAttrs(lifeLogEntry);

  if (hasBridgeRawPost(bridge) || (bridge.constructor === Object && typeof bridge.insertBlockAfter === "function")) {
    const postFn = hasBridgeRawPost(bridge)
      ? (ep: string, payload: unknown) => bridge.rawPost!(ep, payload)
      : undefined;
    const zone = await ensureXiaolvDiaryZone(docId, postFn ? { postFn } : undefined);
    let blockIds: string[];
    if (typeof bridge.insertBlockAfter === "function" && (bridge.constructor === Object || typeof (bridge as unknown as { client?: unknown }).client === "object")) {
      blockIds = await bridge.insertBlockAfter(docId, zone.anchorBlockId, markdown);
    } else if (postFn) {
      const insRes = await postFn("/api/block/insertBlock", {
        dataType: "markdown",
        data: markdown,
        previousID: zone.anchorBlockId,
        parentID: docId,
      });
      blockIds = extractCreatedIds(insRes?.data);
    } else {
      const insRes = await fallbackBrowserKernelPost("/api/block/insertBlock", {
        dataType: "markdown",
        data: markdown,
        previousID: zone.anchorBlockId,
        parentID: docId,
      });
      blockIds = extractCreatedIds(insRes?.data);
    }
    const createdId = blockIds[0];
    if (createdId) {
      if (typeof bridge.setBlockAttrs === "function" && (bridge.constructor === Object || hasBridgeRawPost(bridge))) {
        await bridge.setBlockAttrs(createdId, attrs);
      } else if (postFn) {
        await postFn("/api/attr/setBlockAttrs", { id: createdId, attrs });
      } else {
        await fallbackBrowserKernelPost("/api/attr/setBlockAttrs", { id: createdId, attrs });
      }
    }
    return { blockIds, zoneHeadingId: zone.zoneHeadingId, anchorBlockId: zone.anchorBlockId, attrs };
  }

  if (hasRealSiYuanRuntime()) {
    const zone = await ensureXiaolvDiaryZone(docId);
    const insRes = await fallbackBrowserKernelPost("/api/block/insertBlock", {
      dataType: "markdown",
      data: markdown,
      previousID: zone.anchorBlockId,
      parentID: docId,
    });
    const blockIds = extractCreatedIds(insRes?.data);
    const createdId = blockIds[0];
    if (createdId) {
      await fallbackBrowserKernelPost("/api/attr/setBlockAttrs", { id: createdId, attrs });
    }
    return { blockIds, zoneHeadingId: zone.zoneHeadingId, anchorBlockId: zone.anchorBlockId, attrs };
  }

  // 无宿主内核的精简单测桩回退分支（保留 appendBlock 契约兼容）
  const rawIds = await bridge.appendBlock(docId, markdown);
  const blockIds = Array.isArray(rawIds) ? rawIds.map(String).filter(Boolean) : typeof rawIds === "string" && rawIds ? [rawIds] : [];
  if (blockIds[0] && typeof bridge.setBlockAttrs === "function") {
    await bridge.setBlockAttrs(blockIds[0], attrs);
  }
  return { blockIds, attrs };
}
