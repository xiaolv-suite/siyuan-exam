import { mount, unmount } from "svelte";
import PracticeTab from "@/ui/practice/PracticeTab.svelte";

const practiceModule = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(PracticeTab, { target, props });
    return {
      destroy: () => {
        void unmount(app);
      },
    };
  },
};

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:practice"] = practiceModule;

export default practiceModule;
