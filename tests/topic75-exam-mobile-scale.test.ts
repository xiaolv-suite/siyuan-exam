import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

describe("topic#75 第二批 · 考试手机尺度", () => {
    it("390 手机任务导航视觉/热区固定 44，不再被内容撑高或回落 52", () => {
        const rail = read("src/ui/shared/Rail.svelte");
        const block = rail.slice(rail.indexOf(".lv-mobile-task {"), rail.indexOf(".lv-mobile-task.on"));
        expect(block).toMatch(/height:\s*44px;/);
        expect(block).toMatch(/min-height:\s*44px;/);
        expect(block).toMatch(/padding:\s*2px 2px;/);
        expect(block).toMatch(/gap:\s*2px;/);
        expect(block).not.toMatch(/min-height:\s*52px/);
    });

    it("首启步骤数字仅窄容器 20，桌面保留 26；题干 16.5 / 选项 44 未回退", () => {
        const entry = read("src/ui/practice/EntryStudioView.svelte");
        expect(entry).toMatch(/\.lv-onboard-no \{[^}]*font-size:\s*26px;/);
        const mobile = entry.slice(entry.indexOf("@container lv-exam (max-width: 760px)"));
        expect(mobile.slice(0, 240)).toContain(".lv-onboard-no { font-size: 20px; }");

        const session = read("src/ui/practice/PracticeSessionView.svelte");
        expect(session).toMatch(/font-size:\s*16\.5px/);
        expect(session).toMatch(/min-height:\s*44px/);
    });
});
