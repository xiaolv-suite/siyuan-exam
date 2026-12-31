/**
 * W5-B2 路径 C 第三轮（exam 共享 kit 库去重）：主包启动时把内联的共享 kit 库写入 canonical sharedSlots，
 * 供 UI chunks（practice/wrongbook/report/studio-ai/studio-import/mock）与 chunks/libs.js 的虚拟代理读取。
 *
 * 背景：exam 主包 index.js 已内联 lv-ai-gate / ecosystem-bridge-kit / lv-ui-prefs / lv-secret-host；
 * 4 个 UI chunk 又各自 tree-shaking 后内联部分 gate，2 个 UI chunk 内联 bridge，mock 内联 ui-prefs，
 * chunks/libs.js 的 lv-ai-router 依赖 lv-secret-host。主包与所有懒 chunk 共享同一份实现后，
 * 各 chunk 不再重复打包（行为/状态反而统一到同一模块实例）。
 *
 * 约束：只共享懒 chunk 实际消费的值导出；不新增任何 window 字符串全局键 / __LV_*__ 全局。
 */
import { writeSharedSlot } from "./core/lv-shared-slots";
import {
    EXAM_AI_GATE_SHARED_SLOT,
    EXAM_BRIDGE_SHARED_SLOT,
    EXAM_SECRET_HOST_SHARED_SLOT,
    EXAM_UI_PREFS_SHARED_SLOT,
} from "./shared-kit-shared-slot";
import {
    LvAiPolicyBlockedError,
    assertLvAiChannelAllowed,
    resolveLvAiDestinationLabel,
} from "./lv-ai-gate";
import {
    callBridgeOutcome,
    createBridgeCallerProofSession,
    getBridgeSafely,
    logCheckinEventOutcome,
} from "./ecosystem-bridge-kit";
import { resolveEffectiveMotion } from "./lv-ui-prefs";
import { getLvSecretHostService } from "./lv-secret-host";

const registries: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    [EXAM_AI_GATE_SHARED_SLOT, { LvAiPolicyBlockedError, assertLvAiChannelAllowed, resolveLvAiDestinationLabel }],
    [EXAM_BRIDGE_SHARED_SLOT, { callBridgeOutcome, createBridgeCallerProofSession, getBridgeSafely, logCheckinEventOutcome }],
    [EXAM_UI_PREFS_SHARED_SLOT, { resolveEffectiveMotion }],
    [EXAM_SECRET_HOST_SHARED_SLOT, { getLvSecretHostService }],
];

const host = (typeof globalThis !== "undefined" ? globalThis : window) as unknown as Record<string | symbol, unknown>;
for (const [slot, value] of registries) {
    try {
        writeSharedSlot(host, slot, value, { ownerId: "siyuan-exam", version: 1 });
    } catch (err) {
        /* 共享槽写入失败不阻塞主包启动；chunk 代理会按缺失降级 */
        console.warn(`[siyuan-exam] shared slot write failed: ${slot}`, err);
    }
}
