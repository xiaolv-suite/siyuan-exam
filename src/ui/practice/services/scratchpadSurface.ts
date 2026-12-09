import type { LvSurfaceHandle } from "@/libs/lv-notice-kit";

let nextSurfaceId = 0;

export function registerExpandedScratchpad(
  stack: { push(handle: LvSurfaceHandle): () => void },
  hostZIndex: unknown,
  onClose: () => void,
): { zIndex: number; dispose: () => void } {
  const baseZ = typeof hostZIndex === "number" && Number.isFinite(hostZIndex) ? hostZIndex : 200;
  const zIndex = baseZ + 2;
  // Reserve the layer so any native SiYuan Dialog opened afterwards receives
  // host.zIndex + 1 and remains above the expanded scratchpad.
  try {
    const host = typeof window !== "undefined" ? (window.siyuan as { zIndex?: number } | undefined) : undefined;
    if (host && typeof hostZIndex === "number" && Number.isFinite(hostZIndex)) host.zIndex = zIndex;
  } catch {
    /* host layering is best-effort; the surface stack still arbitrates Esc */
  }
  const pop = stack.push({
    id: `lv-exam-scratchpad-${++nextSurfaceId}`,
    type: "drawer",
    layer: "sheet",
    dismiss() {
      onClose();
      return true;
    },
  });
  return { zIndex, dispose: pop };
}
