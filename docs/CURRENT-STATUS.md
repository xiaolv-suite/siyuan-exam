# 小驴考试当前状态

更新：2026-12-17（v2026.12.22 发布候选准备）。本文件是当前状态入口；旧 STATUS/HANDOFF 与路线文档保留历史，不作为当前测试或发布结论。

- 源码版本：`2026.12.22`。
- 发布/安装：本版仅准备发布候选；未 tag、未 Release、未同步 6806/6807。公开 Release 与已安装版本须分别实查。
- 本版内容：A-E-01 有闪卡桥只走 `lv-cards:reviewed`、无桥回退 V2，稳定去重键/60s 窗口、反向 Map 与负缓存、`dispatchPublicStats` 120ms 去抖；A-E-02 统一 `collectExamPublicStats` 与 `getOverview` 补 `examDate/examTitle`；A-E-03 `.lvcards` qid 冲突重命名并记账；A-E-05 报告/练习台/侧栏小字 ≥12px；不改用户 Markdown。
- 验证口径：`pnpm test`（vitest 全量 320 文件 / 2,505 测试 + ecosystem 72）、`pnpm check`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录；主包 gzip 298,497 B ≤ 棘轮 303,844 B。本地测试不替代真实宿主验收。
- 本轮本地构建（Windows 快照，2026-12-17）：`dist/index.js` 886912 B（gzip 298497 B，棘轮 303,844 B）、`dist/index.css` 202280 B、`package.zip` 3228855 B / SHA-256 `7bba569445ac31f95609ce3468dc2af27e690860e92a7a95e181a066725d6f58`（`package.zip.sha256` 已按本地构建回填，正式发行以 Release 资产为准）。
- 已知边界：候补 A-E-04 restore 事务化、A-E-06 错题行/设置分区、OBS-03 不在本版；LP5（块助手/低频工作台拆包）仍 blocked，不在本版。
- 下一步：等待发版授权，由 tag CI 生成正式产物与 sidecar 后再同步 6806。
