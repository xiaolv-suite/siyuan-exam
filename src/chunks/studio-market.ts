import { mount, unmount } from "svelte";
import StudioMarketHost from "./StudioMarketHost.svelte";
import type { ExamChunkMount } from "@/libs/chunk-loader";

const studioMarketModule: ExamChunkMount = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(StudioMarketHost, {
      target,
      props: { initialProps: props as any },
    }) as unknown as { updateProps?: (next: Record<string, unknown>) => void };
    return {
      update(nextProps: Record<string, unknown>) {
        app.updateProps?.(nextProps);
      },
      destroy() {
        void unmount(app as any);
      },
    };
  },
};

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:studio-market"] = studioMarketModule;

export default studioMarketModule;
