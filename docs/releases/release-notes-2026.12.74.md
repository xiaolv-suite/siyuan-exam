# 小驴考试 v2026.12.74 发版说明

> 状态：已发布 GitHub Release（release id `506139038`，published `2027-01-01T04:53:00Z`）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2026.12.74-change-log.md`](../v2026.12.74-change-log.md)。

## 本版亮点

### 1. WP2 Stage B 共享 kit 同步（PR #159，根仓 kit PR #90）
- `lv-ui` 浅色主题 muted 文本对比度加深：`#26262eb0`（深色保持 `#ececf3a8`），改善卡片/说明/次级文本的可读性。
- `lv-notice-kit` 小字号统一 12px：`.lv-notice-more`、`.lv-notice-source-badge`、`.lv-notice-repeat`、`.lv-notice-btn`、`.lv-notice-btn--mute`、`.lv-notice-capsule-action` 等统一到 12px 字号底线。
- `sync-kit --emit-lock` 同步 `.lv-kit.lock.json`、`src/libs/lv-notice-kit.ts`、`src/libs/ui/lv-ui.css` 与 `src/libs/ui/lv-ui.ts`；不改 lv-kit 托管文件、pins、sidecar、tag 与预算阈值。

### 2. WP2 白名单收口（根仓 PR #91）
- 根仓 `wp2-whitelist` 清理到剩 4 条已批准例外：`raikiri-font-2xs-badge`、`common-favorite-star-icon`、`cards-topic203-budget-pill`、`cards-topic203-budget-select`。
- 8 仓 `wp2-gates` 0 failures / 0 unused；静态投影、样式测试、预算门禁、打卡真实浏览器 UI 与 8 仓夹具基线对比均为 0 回归。

## 实际发行资产（2027-01-01，GitHub Release v2026.12.74）

- Release：id `506139038`，published `2027-01-01T04:53:00Z`，tag `v2026.12.74`
- `package.zip` 3,410,067 B / SHA-256 `53e17cd4b8dcb03d211fe5fd571e827cca2016d0da8c8bf9d6b173095745d643`（已按实际资产回写 tracked `package.zip.sha256`）
- `package.zip.sha256` 78 B / asset digest `4b9ac1dd637f80f940a78fcae9f885d0d8b42d8e92bbd70c5c50cbc859cede45`
- `release-provenance.json` 14,686 B / SHA-256 `a94f56a0a26d0715a092afaf09c8e58d973b878ffb99e7e89a8ff1581f556428`
- `index.css` 216,800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`
- `index.js` 814,458 B / digest `3571908728ddd6d3cd7ecae57243af6b52938cb9246b004083b242982015754a`
- `plugin.json` 3,974 B / digest `ae371a8efbc89f5ec4b5d63314c8e89974fafb0e847d9955b63f3441e8fccf0c`

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 814,458 B（gzip 271,033 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 38,819 B
- `dist/plugin.json` 3,974 B（`version: 2026.12.74`）
- `package.zip` 3,410,070 B / SHA-256 `0bf2b5d2882146e15cd8d148bbbaffa6715965491723e95127ca1981b9f61393`（本地 Windows 快照，与 Release 资产字节数差 3 B、散列不同，以 Release 为准；tracked `package.zip.sha256` 已按 Release 实际资产回写）

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`（metadata 2026.12.74）、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`。
- CI：`check.yml` / PR 检查与 `v2026.12.74` tag CI Release；结果以实际 PR 检查与 tag Release 为准（`v2026.12.74` tag 已由发版负责人推送触发 Release）。

## 兼容与边界

- 不改用户题库数据、数据模型、FSRS 状态、桌面布局、预算阈值与既有配置。
- 本次发版不改 lv-kit 托管文件、根仓 pins、tag 或预算阈值；tracked `package.zip.sha256` 已按 Release 实际资产回写。
- 升级覆盖安装即可；`package.zip` 包布局与 v2026.12.73 一致（`verify-archive-layout: false`，含 `asset/pinyin-dict.json`）。
