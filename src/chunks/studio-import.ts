import { mount, unmount } from "svelte";
import StudioImportHost from "./StudioImportHost.svelte";
import { downloadImportTemplate } from "@/ui/practice/services/bankImportService";
import { executeApplyRowFix } from "@/ui/practice/services/importRepairService";
import { extractTextRowAt } from "@/importer/pipeline";
import type { ExamChunkMount } from "@/libs/chunk-loader";

export interface StudioImportChunkApi extends ExamChunkMount {
  downloadImportTemplate: typeof downloadImportTemplate;
  executeApplyRowFix: typeof executeApplyRowFix;
  extractTextRowAt: typeof extractTextRowAt;
}

const studioImportModule: StudioImportChunkApi = {
  mount(target: HTMLElement, props: Record<string, unknown>) {
    const app = mount(StudioImportHost, {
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
  downloadImportTemplate,
  executeApplyRowFix,
  extractTextRowAt,
};

const w = window as unknown as { __lvChunks?: Record<string, unknown> };
(w.__lvChunks ??= {})["siyuan-exam:studio-import"] = studioImportModule;

export default studioImportModule;
