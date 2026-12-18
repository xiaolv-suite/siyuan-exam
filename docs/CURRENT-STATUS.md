# 小驴考试当前状态

更新：2026-12-18（v2026.12.28 已发布 GitHub Release）。本文件是当前状态入口；旧 STATUS/HANDOFF 与路线文档保留历史，不作为当前测试或发布结论。

- 源码版本：`2026.12.28`。
- 发布/安装：v2026.12.28 已发布 GitHub Release（`package.zip` 3234149 B / SHA-256 `2cb7c66de6903da38c4465c3d3275c8fbf786532a62a9e6ad0358c566fc16978`）；本机 live 同步由后续发布流程执行。公开 Release 与已安装版本须分别实查。
- 本版内容：不新增功能；同步共享 lv-kit K-01 通知套件零行为瘦身与 K-02 罗盘 `lv-kit-capture.js` 懒分包（备份/恢复族并入 `lv-kit-vault.js`），`verify-package` 白名单补 `lv-kit-capture.js`；不改用户 Markdown。阶段 1 项按 cut line 顺延。
- 验证口径：`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录；主包 gzip 298,283 B（棘轮 303,844 B，Release 实际 zip 内 index.js 实测）。本地测试不替代真实宿主验收。
- v2026.12.28 Release 实际构建（Linux CI，2026-12-18）：`dist/index.js` 880935 B（gzip 298283 B，棘轮 303,844 B）、`dist/index.css` 202280 B、`package.zip` 3234149 B / SHA-256 `2cb7c66de6903da38c4465c3d3275c8fbf786532a62a9e6ad0358c566fc16978`（`package.zip.sha256` 已按 Release 回填；Release 资产另附 `SHA256SUMS`，实际下载 zip 实算 SHA 一致）。
- 历史：v2026.12.22 Release 实际构建（Linux CI，2026-12-17）：`dist/index.js` 886912 B（gzip 298497 B）、`dist/index.css` 202280 B、`package.zip` 3228840 B / SHA-256 `13d85f12f605f610ca8ab638e99fdcd3231155d3d8890f0be422875937c90d5e`。
- 已知边界：候补 A-E-04 restore 事务化、A-E-06 错题行/设置分区、OBS-03 不在本版；LP5（块助手/低频工作台拆包）仍 blocked，不在本版。
- 下一步：live 同步与发版后复核由 lead 另行安排。

## 开放待办与历史归档（G0-3，2026-12-17）

- 当前开放待办只在本文件维护；历史 TODO/ROADMAP/backlog 池已移至 [docs/archive/README.md](archive/README.md)，原路径（除特殊说明外）保留短指针。
- 归档注记：已落地/历史口径：阶段 2「全量导出漏键」「草稿纸固定 z-index」等已完成；TODO-09 已落地，docs/33 为 v0.14 旧方向且与 docs/29/当前实现冲突，仅作历史留档；开放待办只在 docs/CURRENT-STATUS.md 维护。
