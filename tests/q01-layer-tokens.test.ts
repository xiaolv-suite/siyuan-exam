import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Q-01 小驴考试层级令牌统一", () => {
    it("Dialog 宿主模态层 1300、确认框层 1350 令牌分离", () => {
        const scss = read("src/index.scss");
        expect(scss).toMatch(/\.b3-dialog\.lv-exam-dialog-host:not\(\.lv-exam-mobile-dialog\):not\(\.lv-exam-setting-dialog\),\s*\.b3-dialog\.lv-exam-exit-dialog-host\s*\{\s*\/\*[^*]*\*\/\s*z-index:\s*var\(--lv-z-modal,\s*1300\) !important;/);
        expect(scss).toMatch(/\.b3-dialog\.lv-exam-dialog-host\.lv-exam-confirm-host:not\(\.lv-exam-mobile-dialog\):not\(\.lv-exam-setting-dialog\),\s*\.b3-dialog\.lv-exam-exit-dialog-host\.lv-exam-confirm-host\s*\{\s*z-index:\s*var\(--lv-z-confirm,\s*1350\) !important;/);
        expect(scss).not.toMatch(/z-index:\s*999\s*!important/);

        const dialog = read("src/libs/dialog.ts");
        expect(dialog).toContain('"lv-exam-confirm-host"');
        expect(dialog).toMatch(/markExamDialogHost\(dialog\.element, extraHostClasses\)/);
        expect(dialog).toMatch(/lv-exam-exit-dialog"\s*\?\s*\["lv-exam-exit-dialog-host"\]/);
    });

    it("业务模态统一 --lv-z-modal(1300)，菜单/浮层统一 --lv-z-pop(1000)，无 999/1000/1150/1200 硬编码", () => {
        const modalFiles = [
            "src/ui/practice/MarketplacePublishModal.svelte",
            "src/ui/practice/PaperAssembleModal.svelte",
            "src/ui/practice/PdfCropModal.svelte",
            "src/ui/practice/SocraticGuidanceModal.svelte",
            "src/ui/practice/VariantDrillModal.svelte",
            "src/ui/shared/ImageZoomLightbox.svelte",
            "src/ui/shared/PaperPresentationModal.svelte",
        ];
        for (const file of modalFiles) {
            const src = read(file);
            expect(src, `${file} 必须使用模态令牌`).toMatch(/z-index:\s*var\(--lv-z-modal,\s*1300\)/);
            expect(src, `${file} 不得残留旧高值`).not.toMatch(/z-index:\s*(?:999|1000|1150|1200)\b/);
        }
        const bank = read("src/ui/practice/BankManagerView.svelte");
        expect(bank).toMatch(/z-index:var\(--lv-z-pop, 1000\);/);
        expect(bank).toMatch(/z-index:\s*var\(--lv-z-pop,\s*1000\);/);
        expect(bank).not.toMatch(/z-index:\s*1200/);
        const practice = read("src/ui/practice/PracticeSessionView.svelte");
        expect(practice).toMatch(/z-index:var\(--lv-z-pop, 1000\);/);
        expect(practice).toMatch(/z-index:\s*var\(--lv-z-pop,\s*1000\);/);
        expect(practice).not.toMatch(/z-index:\s*1200/);
    });

    it("纯装饰水印/描边层保留 pointer-events:none 并带有可审计 layer-ok 豁免", () => {
        const printPro = read("src/core/printPro.ts");
        expect(printPro).toMatch(/pointer-events:\s*none;[\s\S]{0,160}?\/\* layer-ok: 打印水印[\s\S]{0,120}?z-index:\s*9999;/);
        const lvBase = read("src/scss/lv-base.scss");
        expect(lvBase).toMatch(/\.lv-exam-trace-overlay\s*\{[\s\S]{0,160}?pointer-events:\s*none;[\s\S]{0,120}?\/\* layer-ok:[\s\S]{0,160}?z-index:\s*9999;/);
    });

    it("层叠关系保持：pop 1000 < modal 1300 < confirm 1350", () => {
        const pop = Number(read("src/ui/practice/BankManagerView.svelte").match(/var\(--lv-z-pop,\s*(\d+)\)/)?.[1] ?? 0);
        const modal = Number(read("src/index.scss").match(/var\(--lv-z-modal,\s*(\d+)\)/)?.[1] ?? 0);
        const confirm = Number(read("src/index.scss").match(/var\(--lv-z-confirm,\s*(\d+)\)/)?.[1] ?? 0);
        expect(pop).toBe(1000);
        expect(modal).toBe(1300);
        expect(confirm).toBe(1350);
        expect(pop).toBeLessThan(modal);
        expect(modal).toBeLessThan(confirm);
    });
});
