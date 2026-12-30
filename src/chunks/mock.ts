import { mount, unmount } from "svelte";
import MockTab from "@/ui/mock/MockTab.svelte";

const mockModule = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(MockTab, { target, props });
    return {
      destroy: () => {
        void unmount(app);
      },
    };
  },
};

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:mock"] = mockModule;

export default mockModule;
