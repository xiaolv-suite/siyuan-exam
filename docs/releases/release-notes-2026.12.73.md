# 小驴考试 v2026.12.73 发版说明（补发修复）

> 状态：已发布 GitHub Release（release id `505981606`，published `2027-01-01T00:41:06Z`）。`v2026.12.72` tag 保留不动、不复用（该 tag 触发的 Release 因包布局检查失败未生成 Release、未上传任何资产）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2026.12.73-change-log.md`](../v2026.12.73-change-log.md)。

## 为什么要补发 2026.12.73

- v2026.12.72 统一发版中，考试仓 `v2026.12.72` tag 触发的 Release 在复用模板的 `verify-archive-layout` 检查处失败：模板 `if grep -q '^asset/' package.zip` 报 `Unexpected asset/ directory in package.zip`。
- 根因：T-W2-17 共享拼音迁移让本版包内首次带上 `asset/pinyin-dict.json`（`public/asset/pinyin-dict.json` 随构建进入 `dist/asset/` 并打进 `package.zip`）；home 仓的 `release.yml` 已有 `verify-archive-layout: false`（注释注明模板 `reject-^asset/` 需关闭，preflight 仍强制包根必要文件/dot 检查），因此 home 12.72 成功，而 exam 的 `release.yml` 仍为 `verify-archive-layout: true`。
- 纪律：坏 tag 不删、不复用；`v2026.12.72` 保留在原处不动，本次修复 `release.yml` 并把版本升到 `2026.12.73` 后另打 `v2026.12.73` tag 补发。

## 本版改动

### 1. 修复 release 包布局检查（唯一功能改动）
- `.github/workflows/release.yml`：`verify-archive-layout: true` → `false`（与 `siyuan-home` 同口径），并补注释说明模板 `reject-^asset/` 会误拦 T-W2-17 共享拼音字典公共资产 `asset/pinyin-dict.json`，而 `bazaar-release-preflight.mjs` 仍强制校验非空 `package.zip`、包根 `README.md`/`plugin.json`/`index.js` 并拒绝 dot 前缀条目。
- `scripts/verify-package.mjs` 白名单保持 `/^asset\/pinyin-dict\.json$/`；`release.yml` 的 `zip-from-dist: false`、`checksum-mode: sidecar` 与 `repro:audit` 契约不变。

### 2. 版本与发版文档同步
- `package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量 → `2026.12.73`。
- 契约测试同步：`tests/wave4-exam-doctor.test.ts` 版本断言 → `2026.12.73`；`tests/wave5-deterministic-zip.test.ts` 新增 `release.yml` `verify-archive-layout: false` 与 `asset/pinyin-dict.json` 说明守卫；`release:check`（版本一致性 / CHANGELOG 用户可读摘要 / 文档链接 / 打包白名单）全通过。
- `CHANGELOG.md`、中英文 README、`docs/CURRENT-STATUS.md`、`docs/releases/release-notes-2026.12.73.md` 与 `docs/v2026.12.73-change-log.md` 同步 `v2026.12.73`。

### 3. 包含 2026.12.72 全部功能改动
- T-W2-16 fetch 超时/外链安全/IME 守卫统一共享 `isImeComposing`（PR #152）与 Phase 2 共享 `lv-ial`/`lv-http` 投影（PR #154）。
- T-W3-11 WP2 A 类 entry-count 深色 hero 同底色背景（PR #153）。
- T-W3-03 确定性 zip 尾项 `repro:audit` 双构建审计 + 回归守卫（PR #155）。
- T-W4-02 Stage B `ecosystem-reliability` 5 分片 + helpers + 薄 shim（PR #151）。
- T-W2-13 Svelte `{#each}` key 静态守门测试（PR #150，0 残留）。

## 实际发行资产（2027-01-01，GitHub Release v2026.12.73）

- Release：id `505981606`，published `2027-01-01T00:41:06Z`，tag `v2026.12.73`
- `package.zip` 3,410,121 B / SHA-256 `d86e8e22dc1ace888688b01bbe4ad6e54f8c2b20cea0bc70e055135654472482`（已按实际资产回写 tracked `package.zip.sha256`）
- `package.zip.sha256` 78 B / asset digest `013cb3f131ca4a51c6acb6a3c836de38180aa9e6ea038acb8362c756ddf9dfc5`
- `release-provenance.json` 14,686 B / SHA-256 `a381d0c75325efa446c2b77ca90edaa92cf87083111f05296b31521010e89bdc`
- `index.css` 216,800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`
- `index.js` 814,462 B / digest `0b7743c199546ac3263f0da75f83e4494f63602644de1b587caf0592af4ed5df`
- `plugin.json` 3,974 B / digest `65ec03f31b7a863950e75fca05b505fbc209c9ad45795564d6964abe489ac70c`

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 814,462 B（gzip 271,040 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 38,819 B
- `dist/plugin.json` 3,974 B（`version: 2026.12.73`）
- `package.zip` 3,409,798 B / SHA-256 `283cc704a5b60811af3ee118fb12ad44ba16a5ab011dc37819a68659980e35c6`（本地 Windows 快照，与 Release 资产字节数差 323 B、散列不同，以 Release 为准；tracked `package.zip.sha256` 已按 Release 实际资产回写）
- `package.zip` 根含 `README.md` / `README.en-US.md` / `plugin.json` / `index.js` / `kernel.js`，含 `asset/pinyin-dict.json`，无 dot 前缀条目

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`、`bazaar-release-preflight.mjs`。
- CI：PR Level 1 / Level 2 Full Gates / UI Regression；结果以 PR 检查与 `v2026.12.73` tag CI Release 为准。
- 已由发版负责人打 `v2026.12.73` tag 触发 Release；`v2026.12.72` tag 保留不动。

## 兼容与边界

- 不改用户数据模型、题库内容、桌面布局、预算阈值与既有学习记录。
- 本次发版不改 lv-kit 托管文件、根仓 pins、tag 或预算阈值；tracked `package.zip.sha256` 已按 Release 实际资产回写。
