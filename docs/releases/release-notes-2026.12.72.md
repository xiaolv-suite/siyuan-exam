# 小驴考试 v2026.12.72 发版说明（升版准备草稿）

> 状态：STOP-BEFORE-MERGE 升版准备 PR（2027-01-01），尚未发布。发布资产、tag CI 实测体积与散列待 `v2026.12.72` GitHub Release 后回填；完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2026.12.72-change-log.md`](../v2026.12.72-change-log.md)。

## 本版亮点

### 1. 网络请求与内容交互安全（T-W2-16）
- OCR 等网络请求补超时控制与 cause 传播，避免网络挂起长期占用请求。
- `window.open` 外链统一加固 `noopener` / `noreferrer`，防止新窗口反向操纵宿主。
- keydown 组合键守卫统一到共享 `isImeComposing`，避免输入法确认候选时误触快捷键。
- Phase 2 接入根仓共享 `core/lv-http.ts` / `core/lv-ial.ts` 投影，统一 HTTP 超时与 IAL 行写入口。

### 2. 确定性打包收口（T-W3-03）
- 新增 `repro:audit` 双构建审计与回归守卫：同源两次构建 `package.zip` 字节与 SHA-256 一致。
- `vite.config.ts` 的 `deterministicZipPack` 固定 `RELEASE_ZIP_MTIME`、排序条目、level 9、无 `Date.now()`；`release.yml` `zip-from-dist: false`，preflight 不覆盖 `package.zip`。

### 3. 底座与质量门禁（T-W3-11 / T-W2-13 / T-W4-02）
- WP2 A 类：考试 entry-count 补深色 hero 同底色背景，清理对应白名单条目。
- Svelte `{#each}` 显式 key 静态守门测试（实测 0 残留）。
- Stage B 同步 `ecosystem-reliability` 5 分片 + helpers + 薄 shim。

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 814,462 B（gzip 271,040 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 38,819 B
- `dist/plugin.json` 3,974 B（`version: 2026.12.72`）
- `package.zip` 3,408,995 B / SHA-256 `3bbd8286d4ffa379704d830ff5d4d51d6ed44b0a871a4247f6e3c165622badd5`（本地 Windows 快照；tracked `package.zip.sha256` 未改，仍为 v2026.12.71 官方 sidecar，待 Linux Release 回写）

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`、bazaar preflight/bazaar-check。
- CI：PR Level 1 / Level 2 Full Gates / UI Regression；结果以 PR 检查与 `v2026.12.72` tag CI Release 为准。

## 兼容与边界

- 不改用户数据模型、题库内容、桌面布局、预算阈值与既有学习记录。
- 本次升版准备 PR 不修改 lv-kit 托管文件、根仓 pins、sidecar、tag 或预算阈值。
- 升级覆盖安装即可；如遇同步冲突沿用既有安全副本与回滚机制。
