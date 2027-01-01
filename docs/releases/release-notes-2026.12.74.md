# 小驴考试 v2026.12.74 发版说明

> 状态：发版准备（待合并、待打标发布；发布后回填 GitHub Release 实际资产与回执）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2026.12.74-change-log.md`](../v2026.12.74-change-log.md)。

## 本版亮点

### 1. WP2 Stage B 共享 kit 同步（PR #159，根仓 kit PR #90）
- `lv-ui` 浅色主题 muted 文本对比度加深：`#26262eb0`（深色保持 `#ececf3a8`），改善卡片/说明/次级文本的可读性。
- `lv-notice-kit` 小字号统一 12px：`.lv-notice-more`、`.lv-notice-source-badge`、`.lv-notice-repeat`、`.lv-notice-btn`、`.lv-notice-btn--mute`、`.lv-notice-capsule-action` 等统一到 12px 字号底线。
- `sync-kit --emit-lock` 同步 `.lv-kit.lock.json`、`src/libs/lv-notice-kit.ts`、`src/libs/ui/lv-ui.css` 与 `src/libs/ui/lv-ui.ts`；不改 lv-kit 托管文件、pins、sidecar、tag 与预算阈值。

### 2. WP2 白名单收口（根仓 PR #91）
- 根仓 `wp2-whitelist` 清理到剩 4 条已批准例外：`raikiri-font-2xs-badge`、`common-favorite-star-icon`、`cards-topic203-budget-pill`、`cards-topic203-budget-select`。
- 8 仓 `wp2-gates` 0 failures / 0 unused；静态投影、样式测试、预算门禁、打卡真实浏览器 UI 与 8 仓夹具基线对比均为 0 回归。

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 814,458 B（gzip 271,033 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 38,819 B
- `dist/plugin.json` 3,974 B（`version: 2026.12.74`）
- `package.zip` 3,410,070 B / SHA-256 `0bf2b5d2882146e15cd8d148bbbaffa6715965491723e95127ca1981b9f61393`（本地 Windows 快照；tracked `package.zip.sha256` 保持 v2026.12.73 官方 sidecar 等 Linux Release 回写）

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`（metadata 2026.12.74）、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`。
- CI：`check.yml` / PR 检查与 `v2026.12.74` tag CI Release；结果以实际 PR 检查与 tag Release 为准。

## 兼容与边界

- 不改用户题库数据、数据模型、FSRS 状态、桌面布局、预算阈值与既有配置。
- 本次发版不改 lv-kit 托管文件、根仓 pins、sidecar、tag 或预算阈值。
- 升级覆盖安装即可；`package.zip` 包布局与 v2026.12.73 一致（`verify-archive-layout: false`，含 `asset/pinyin-dict.json`）。
