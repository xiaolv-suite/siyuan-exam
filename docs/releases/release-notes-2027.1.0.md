# 小驴考试 v2027.1.0 发版说明

> 状态：已发布 GitHub Release（release id `506659143`，published `2027-01-01T16:23:51Z`）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2027.1.0-change-log.md`](../v2027.1.0-change-log.md)。

## 本版亮点

### 1. SQL 无 LIMIT 清零（PR #166，跟 O6 默认 strict）
- `src/app.ts`：加密本块所属本查询改用共享 `createBlockNotebookLookup`（64 个 blockId 分块查询 + 30s 缓存），不再拼接无 LIMIT 的 `IN (...)` 查询。
- `src/domain/appSyncExportService.ts`：任务块查询改用 `bridge.sqlPaged` 分页取全量。
- `src/domain/bankService.ts`：文档回退查询改用 `bridge.sqlPaged` 分页取全量，避开内核 `/api/query/sql` 默认 64 行截断。
- 回归补齐：`tests/bankService.test.ts`、`tests/encryptedNotebook.test.ts`、`tests/siyuanNativeDoc.test.ts`。

### 2. 宿主只读守卫 `isHostReadOnly`（PR #168）
- `src/bridge/hostBridge.ts` 新增 `HostBridgeReadOnlyError`（`code` / `reason` = `host-readonly`、`readOnly: true`，消息取 kit `hostReadOnlyMessage()`）与私有 `assertHostWritable()` 单一收口守卫。
- 覆盖文档写桥：`setExamAttrs`、`setExamFav`、`appendBlock`、`insertBlockAfter`、`setBlockAttrs`、`appendQuestions`、`updateBlock`、`removeBlock`、`deleteBlock`、`createNotebook`、`createDocWithMd`、`createDailyNote`、`importSyUpload`。宿主只读时在调用内核前即抛出结构化失败，不触达写端点。
- 读桥（`getBlockAttrs`、`getBlockKramdown`、`listNotebooks`、`openNotebook`、`getNotebookConf` 等）与导出桥不受影响。
- 新增 `tests/four-primitives-host-readonly.test.ts` 覆盖只读拒绝（结构化 code/reason）、正常写透传与读桥放行。

### 3. 2027.1.0 共享 kit 投影与红线基线（PR #165/#167）
- 同步 `.lv-kit.lock.json` 与 `lv-boundary-schema.ts`（`compatVersions` / `migrate` 兼容迁移，未知/未来/不可迁移版本 fail-closed 并隔离，B8）、`lv-bounded-log.ts`、`lv-host-readonly.ts`、`lv-window-bus.ts`（storage 监听 dispose 摘除）、`ecosystem-bridge-kit.ts`；kit #102 同步 `lv-host-readonly.ts` 收口。
- `scripts/important-baseline.json` 同步根仓 PR #98（全生态 !important 6,697 / position:fixed 138；考试仓维持 690/32）。
- 本次升版准备 PR 只改版本号与发版文档，不改 lv-kit 托管文件、pins、sidecar、tag 与预算阈值。

## 实际发行资产（2027-01-01，GitHub Release v2027.1.0）

- Release：id `506659143`，published `2027-01-01T16:23:51Z`，tag `v2027.1.0`
- `package.zip` 3,413,169 B / SHA-256 `08657eb6e1691d5e087e872b7b2c768a581fd11c820f5d0d3f99cedd1379589a`（已按实际资产回写 tracked `package.zip.sha256`）
- `package.zip.sha256` 78 B / asset digest `873ed77014edd40906b8f7aa06d5a6156daeda30409a5bb0057def671d7aa868`
- `release-provenance.json` 14,682 B / SHA-256 `cd47fcbc883286273b2a3ad3e2fbb311a8e41b477d9a231a6c0f88bff6539405`
- `index.css` 216,800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`
- `index.js` 817,335 B / digest `61e54b6352c53f55be219cb05d2c179be0fee530547206235b5f489a825e3bbc`
- `plugin.json` 3,972 B / digest `237d7fd7b63e8eee9c533a290a266b15562df682c49cc82ebf9f22dc142f4b6a`

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 817,335 B（gzip 272,061 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 39,123 B
- `dist/plugin.json` 3,972 B（`version: 2027.1.0`）
- `package.zip` 3,412,734 B / SHA-256 `b228d44e48778f30750f153bb0fde13b28eb6e87db2f6be6699692ec1d354a84`（本地 Windows 快照，与 Release 资产字节数差 435 B、散列不同，以 Release 为准；tracked `package.zip.sha256` 已按 Release 实际资产回写）

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`、全量 `pnpm test`（`vitest run && node tests/ecosystem-reliability.test.cjs`）、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`。
- CI：PR 检查（Level 1 Fast Gates / Level 2 Full Gates / UI Regression）；结果以实际 PR 检查与 `v2027.1.0` tag Release 为准。

## 兼容与边界

- 不改用户数据模型、题库 Markdown、桌面布局、预算阈值与既有配置。
- 本次发版不改 lv-kit 托管文件、根仓 pins、tag 或预算阈值；tracked `package.zip.sha256` 已按 Release 实际资产回写。
- 升级覆盖安装即可；如遇同步冲突沿用既有安全副本与回滚机制。
