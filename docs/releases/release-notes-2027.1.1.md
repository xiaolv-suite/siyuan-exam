# 小驴考试 v2027.1.1 发版说明

> 状态：已发布 GitHub Release（release id `507094820`，published `2027-01-02T01:06:02Z`）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2027.1.1-change-log.md`](../v2027.1.1-change-log.md)。

## 本版定位

2027.1.1 为收尾版。本仓本次升版准备 PR 为**纯版本升版**：只把版本号与门禁要求的版本文本事实同步到 `2027.1.1`，不引入功能改动，不改 lv-kit 托管文件、根仓 pins、tag、预算阈值、用户数据模型与桌面布局。

## 版本与契约同步

- `package.json` / `plugin.json` → `2027.1.1`
- `src/libs/const.ts` 的 `PLUGIN_VERSION` 与 `src/libs/chunk-loader.ts` 的 `__LV_VERSION__` 回退 → `2027.1.1`
- `tests/wave4-exam-doctor.test.ts` 的 `pluginVersion` 断言 → `2027.1.1`
- 中英文 README（`README.md` / `README.en-US.md`）、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2027.1.1.md` / `docs/v2027.1.1-change-log.md` 同步；README 仅最新 `v2027.1.1` 直显，旧版保留在折叠区
- tracked `package.zip.sha256` 已按 Release 实际资产回写

## 并入本版的自 v2027.1.0 tag 后 main 改动

以下改动在 v2027.1.0 tag 后已合入 main，随 `v2027.1.1` 一并发布（非本升版 PR 引入）：

- **T-W4-07 PR4（PR #171）**：接入共享内核端点契约与 4.0 差异门禁。
- **四原语第二批兼容读门禁（PR #172）**：attempts/log v1→v2 真快照与恢复边界。
- **T-W3-13 PR2 kit 投影同步（PR #174）**：同步 host-readonly + bounded-log 投影。
- **bundle ratchet 基线收紧（PR #173）**：按 v2027.1.0 实测 `329,392 → 272,061 B`。
- **v2027.1.0 sidecar 与发布说明回写（PR #170）**；**Dependabot 开发依赖升级（PR #108）**。

## 实际发行资产（2027-01-02，GitHub Release v2027.1.1）

- Release：id `507094820`，published `2027-01-02T01:06:02Z`，tag `v2027.1.1`
- `package.zip` 3,413,325 B / SHA-256 `790d1be94452fc76af177d6e6f8e2c338e147a9ebabf65df857b26033ec416eb`（已按实际资产回写 tracked `package.zip.sha256`）
- `package.zip.sha256` 78 B / asset digest `ca4899ee98bd0715d8316178e44f8303f9013e32d15d1b9b4ab9e60b8df30018`
- `release-provenance.json` 14,682 B / SHA-256 `c0e347797c8015fce8a6a1234c68a794cffb51077c2ab310376bc4b725e531fc`
- `index.css` 216,800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`
- `index.js` 825,898 B / digest `a870c658c1c95e345b3963b3d0b0c8259391d11d5b690716106ee8d2acd8f794`
- `plugin.json` 3,972 B / digest `c28a8e1a583c76b9a5971fc8c1ead0fe0f8c717c4aad18ff548dec244a4b5827`

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`。
- CI：PR 检查（Level 1 Fast Gates / Level 2 Full Gates / UI Regression）；结果以实际 PR 检查与 `v2027.1.1` tag CI Release 为准。

## 兼容与边界

- 不改用户数据模型、题干 Markdown、桌面布局、预算阈值与既有配置。
- 本次发版不改 lv-kit 托管文件、根仓 pins、tag 或预算阈值；tracked `package.zip.sha256` 已按 Release 实际资产回写。
- 升级覆盖安装即可；如遇同步冲突沿用既有安全副本与回滚机制。
