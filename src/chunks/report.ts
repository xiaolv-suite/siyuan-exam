import { mount, unmount } from "svelte";
import ReportTab from "@/ui/report/ReportTab.svelte";

const reportModule = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(ReportTab, { target, props });
    return {
      destroy: () => {
        void unmount(app);
      },
    };
  },
};

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:report"] = reportModule;

export default reportModule;
