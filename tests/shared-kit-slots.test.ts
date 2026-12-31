import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { peekSharedSlot } from "../src/libs/core/lv-shared-slots";
import {
    EXAM_AI_GATE_SHARED_SLOT,
    EXAM_BRIDGE_SHARED_SLOT,
    EXAM_SECRET_HOST_SHARED_SLOT,
    EXAM_UI_PREFS_SHARED_SLOT,
} from "../src/libs/shared-kit-shared-slot";
import "../src/libs/shared-kit-shell-share";

const ROOT = join(import.meta.dirname, "..");

describe("W5-B2 路径 C 三轮：exam 主包↔懒 chunk 共享 kit 库", () => {
    it("槽名遵循 plugin.<repo>.<lib>，主包 index.ts 启动时同步写入 canonical sharedSlots（无字符串全局键）", () => {
        expect(EXAM_AI_GATE_SHARED_SLOT).toBe("plugin.siyuan-exam.lv-ai-gate");
        expect(EXAM_BRIDGE_SHARED_SLOT).toBe("plugin.siyuan-exam.ecosystem-bridge-kit");
        expect(EXAM_UI_PREFS_SHARED_SLOT).toBe("plugin.siyuan-exam.lv-ui-prefs");
        expect(EXAM_SECRET_HOST_SHARED_SLOT).toBe("plugin.siyuan-exam.lv-secret-host");
        const config = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
        const slotFile = readFileSync(join(ROOT, "src/libs/shared-kit-shared-slot.ts"), "utf8");
        const shareFile = readFileSync(join(ROOT, "src/libs/shared-kit-shell-share.ts"), "utf8");
        const indexSrc = readFileSync(join(ROOT, "src/index.ts"), "utf8");
        for (const slot of [EXAM_AI_GATE_SHARED_SLOT, EXAM_BRIDGE_SHARED_SLOT, EXAM_UI_PREFS_SHARED_SLOT, EXAM_SECRET_HOST_SHARED_SLOT]) {
            expect(config).toContain(slot);
            expect(slotFile).toContain(`"${slot}"`);
        }
        for (const name of ["EXAM_AI_GATE_SHARED_SLOT", "EXAM_BRIDGE_SHARED_SLOT", "EXAM_UI_PREFS_SHARED_SLOT", "EXAM_SECRET_HOST_SHARED_SLOT"]) {
            expect(shareFile).toContain(name);
        }
        expect(config).toContain("externalizeExamSharedLibsForChunk");
        expect(shareFile).toContain("writeSharedSlot");
        expect(shareFile).not.toMatch(/__LV_[A-Z0-9_]+__/);
        expect(indexSrc).toContain('import "./libs/shared-kit-shell-share"');
        expect(indexSrc.indexOf('import "./libs/shared-kit-shell-share"')).toBeLessThan(indexSrc.search(/\bclass\s+\w+\s+extends\s+Plugin\b/));
    });

    it("主包写入后四个槽位均可读到完整接口（非空壳）", () => {
        const gate = peekSharedSlot<Record<string, unknown>>(globalThis as any, EXAM_AI_GATE_SHARED_SLOT);
        expect(gate).toBeTruthy();
        for (const name of ["LvAiPolicyBlockedError", "assertLvAiChannelAllowed", "resolveLvAiDestinationLabel"]) {
            expect((gate as any)[name], name).not.toBeUndefined();
        }
        const bridge = peekSharedSlot<Record<string, unknown>>(globalThis as any, EXAM_BRIDGE_SHARED_SLOT);
        expect(bridge).toBeTruthy();
        for (const name of ["callBridgeOutcome", "createBridgeCallerProofSession", "getBridgeSafely", "logCheckinEventOutcome"]) {
            expect((bridge as any)[name], name).not.toBeUndefined();
        }
        const prefs = peekSharedSlot<Record<string, unknown>>(globalThis as any, EXAM_UI_PREFS_SHARED_SLOT);
        expect(typeof (prefs as any)?.resolveEffectiveMotion).toBe("function");
        const secret = peekSharedSlot<Record<string, unknown>>(globalThis as any, EXAM_SECRET_HOST_SHARED_SLOT);
        expect(typeof (secret as any)?.getLvSecretHostService).toBe("function");
    });

    it("构建产物：UI chunk 不再重复内联 gate/bridge/ui-prefs，libs 不再内联 secret-host，主包保留唯一份", () => {
        const dist = join(ROOT, "dist");
        if (!existsSync(join(dist, "chunks/libs.js"))) return;
        const indexJs = readFileSync(join(dist, "index.js"), "utf8");
        const readChunk = (name: string) => readFileSync(join(dist, "chunks", `${name}.js`), "utf8");
        expect(indexJs).toContain("lv:ai-config-changed");
        expect(indexJs).toContain("lv_ecosystem_bridge_policy_v1");
        expect(indexJs).toContain("lv_ui_prefs_v1");
        expect(indexJs).toContain("lv-secret-host/v1");
        for (const chunk of ["practice", "wrongbook", "report", "studio-ai"]) {
            const js = readChunk(chunk);
            expect(js, `${chunk} should read gate shared slot`).toContain(EXAM_AI_GATE_SHARED_SLOT);
            expect(js, `${chunk} must not inline lv-ai-gate`).not.toContain("lv:ai-config-changed");
        }
        for (const chunk of ["practice", "studio-import"]) {
            const js = readChunk(chunk);
            expect(js, `${chunk} should read bridge shared slot`).toContain(EXAM_BRIDGE_SHARED_SLOT);
            expect(js, `${chunk} must not inline ecosystem-bridge-kit`).not.toContain("lv_ecosystem_bridge_policy_v1");
        }
        const mock = readChunk("mock");
        expect(mock).toContain(EXAM_UI_PREFS_SHARED_SLOT);
        expect(mock).not.toContain("lv_ui_prefs_v1");
        const libs = readChunk("libs");
        expect(libs).toContain(EXAM_SECRET_HOST_SHARED_SLOT);
        expect(libs).not.toContain("lv-secret-host/v1");
    });
});
