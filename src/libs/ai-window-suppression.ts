/**
 * 自定义 AI 窗口/非阻塞 AI 卡片存活期间的「原生 Requesting 遮罩」抑制。
 *
 * 思源宿主的部分普通内核请求（插件存储 loadData、材料读取等）会弹出全局
 * "Requesting..." 模态；设计好的 AI 窗口不应被它覆盖。这里复用 lv-kit AI
 * chunk 的进度抑制器：窗口/卡片打开时启用，关闭时释放。
 *
 * 抑制范围严格由 lv-kit 的文案匹配决定：仅隐藏 `#progress` / 进度类 `.b3-dialog`
 * 中精确匹配 "Requesting..." 的条目；重建索引（data-reindex-progress）、
 * 同步专用面板（sync-checkout__panel）等不会命中，也不会被隐藏。
 * 这是有意的取舍：AI 窗口打开期间用户触发的其它普通 Requesting 也一并隐身，
 * 避免其再次覆盖设计好的 AI 界面。
 */
import { loadLvKitChunk } from "./lv-notice-kit";

const AI_HUB_CHUNK = "lv-kit-ai-hub";

export async function beginLvAiWindowSuppression(): Promise<() => void> {
  const chunk = await loadLvKitChunk(AI_HUB_CHUNK).catch((): any => null);
  const end = chunk?.beginLvAiWaitSession?.();
  return typeof end === "function" ? end : () => {};
}
