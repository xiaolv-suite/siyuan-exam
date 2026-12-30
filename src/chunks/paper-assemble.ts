import { mount, unmount } from "svelte";
import PaperAssembleHost from "./PaperAssembleHost.svelte";
import type { ExamChunkMount } from "@/libs/chunk-loader";

const paperAssembleModule: ExamChunkMount = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(PaperAssembleHost, {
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
(w.__lvChunks ??= {})["siyuan-exam:paper-assemble"] = paperAssembleModule;

export default paperAssembleModule;
