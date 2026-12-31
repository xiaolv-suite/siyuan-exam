/**
 * W5-B2 路径 C 第三轮（exam 共享 kit 库去重）：
 * 主包与懒加载 chunk 共享同一份共享 kit 库的 canonical sharedSlots 槽名。
 *
 * 槽挂在既有 canonical 状态树 Symbol.for("xiaolv.runtime.v2") 的 sharedSlots Map 上
 * （由 src/libs/core/lv-shared-slots.ts 管理），不新增任何 window 字符串全局键 / __LV_*__ 全局。
 * 槽命名：plugin.<repo>.<lib>。
 * 写入方：src/libs/shared-kit-shell-share.ts（主包 index.js 启动时同步写入）；
 * 读取方：UI chunk / libs chunk 构建期由 vite.config.ts 的 externalizeExamSharedLib() 生成的代理模块。
 */
export const EXAM_AI_GATE_SHARED_SLOT = "plugin.siyuan-exam.lv-ai-gate";
export const EXAM_BRIDGE_SHARED_SLOT = "plugin.siyuan-exam.ecosystem-bridge-kit";
export const EXAM_UI_PREFS_SHARED_SLOT = "plugin.siyuan-exam.lv-ui-prefs";
export const EXAM_SECRET_HOST_SHARED_SLOT = "plugin.siyuan-exam.lv-secret-host";
