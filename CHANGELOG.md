# Changelog

## 2027.1.1 - 2027-01-02

### 用户可读摘要 · 2027.1.1 · 收尾版纯版本升版（并入自 v2027.1.0 后的契约门禁、kit 投影与预算收紧）

> 本版为 2027.1.1 收尾版之考试仓：纯版本升版（版本号与发版文档同步到 `2027.1.1`），不引入功能改动；不改 lv-kit 托管文件、pins、tag、预算阈值、用户数据模型与桌面布局；tracked `package.zip.sha256` 已按 Release 实际资产回写。

- **版本与文档**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退与 `tests/wave4-exam-doctor.test.ts` 版本断言 → `2027.1.1`；中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2027.1.1.md` / `docs/v2027.1.1-change-log.md` 同步；README 仅最新 `v2027.1.1` 直显，旧版保留在折叠区。
- **自 v2027.1.0 后 main 已合入改动**：T-W4-07 PR4 共享内核端点契约与 4.0 差异门禁（PR #171）；四原语第二批兼容读门禁（attempts/log v1→v2 真快照 + 恢复边界，PR #172）；T-W3-13 PR2 kit 投影同步（PR #174）；bundle ratchet 基线按 v2027.1.0 实测收紧 `329,392 → 272,061 B`（PR #173）；v2027.1.0 sidecar 与发布说明回写（PR #170）；Dependabot 开发依赖升级（PR #108）。
- **发布回执**：v2027.1.1 已发布 GitHub Release（release id 507094820，published 2027-01-02T01:06:02Z；tag CI Linux 实测 `package.zip` 3413325 B / SHA-256 `790d1be94452fc76af177d6e6f8e2c338e147a9ebabf65df857b26033ec416eb`；`package.zip.sha256` 78 B / asset digest `ca4899ee98bd0715d8316178e44f8303f9013e32d15d1b9b4ab9e60b8df30018`，已按 Release 实际资产回写；`release-provenance.json` 14682 B / SHA-256 `c0e347797c8015fce8a6a1234c68a794cffb51077c2ab310376bc4b725e531fc`；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 825898 B / digest `a870c658c1c95e345b3963b3d0b0c8259391d11d5b690716106ee8d2acd8f794`、`plugin.json` 3972 B / digest `c28a8e1a583c76b9a5971fc8c1ead0fe0f8c717c4aad18ff548dec244a4b5827`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果以实际执行日志为准；发布资产以 `v2027.1.1` tag CI Release 实际资产为准（不改预算 JSON 或其他基线；tracked `package.zip.sha256` 已按 Release 实际资产回写）。

## 2027.1.0 - 2027-01-01

### 用户可读摘要 · 2027.1.0 · SQL 无 LIMIT 清零、四原语宿主只读守卫接入与 2027.1.0 kit 投影同步

> 本版为 v2027.1.0 统一发版之考试仓：SQL 无 LIMIT 清零（块所属本查询改 64 块分块 + 30s 缓存，任务块与文档回退查询改用 `sqlPaged` 分页取全量，跟 O6 默认 strict）；同步 2027.1.0 共享 kit 投影（T-W3-13 四原语加固、B8 边界 schema 未知/未来版本 fail-closed、kit #102 host-readonly 收口）；首批接入宿主只读守卫（`HostBridge` 文档写桥统一 `isHostReadOnly` 守卫，只读时抛结构化 `HostBridgeReadOnlyError` code/reason=`host-readonly`，读桥放行）；同步 !important 棘轮基线（全生态 6,697/138）。本次升版准备 PR 只改版本号与发版文档，不改 lv-kit 托管文件、pins、tag、预算阈值、用户数据模型与桌面布局；tracked `package.zip.sha256` 已按 Release 实际资产回写。

- **SQL 无 LIMIT 清零（PR #166）**：`src/app.ts` 加密本块所属本查询改用共享 `createBlockNotebookLookup`（64 个 blockId 分块查询 + 30s 缓存）；`src/domain/appSyncExportService.ts` 任务块查询与 `src/domain/bankService.ts` 文档回退查询改用 `bridge.sqlPaged` 分页取全量；补齐 `tests/bankService.test.ts` / `tests/encryptedNotebook.test.ts` / `tests/siyuanNativeDoc.test.ts` 回归断言。
- **四原语首批接入：宿主只读守卫（PR #168）**：`src/bridge/hostBridge.ts` 新增 `HostBridgeReadOnlyError`（`code`/`reason`=`host-readonly`、`readOnly: true`）与 `assertHostWritable()` 守卫，覆盖 `setExamAttrs` / `setExamFav` / `appendBlock` / `insertBlockAfter` / `setBlockAttrs` / `appendQuestions` / `updateBlock` / `removeBlock` / `deleteBlock` / `createNotebook` / `createDocWithMd` / `createDailyNote` / `importSyUpload` 等文档写桥，只读时在触达内核前即拒绝，读桥（getBlockAttrs / getBlockKramdown / listNotebooks / openNotebook / getNotebookConf 等）放行；新增 `tests/four-primitives-host-readonly.test.ts`。
- **2027.1.0 kit 投影同步（PR #165/#167）**：同步 `.lv-kit.lock.json` 与 `lv-boundary-schema.ts`（`compatVersions`/`migrate` 兼容迁移，未知/未来版本 fail-closed 并隔离）、`lv-bounded-log.ts`、`lv-host-readonly.ts`、`lv-window-bus.ts`（storage 监听 dispose 摘除）、`ecosystem-bridge-kit.ts`；kit #102 同步 `lv-host-readonly.ts` 收口。
- **红线基线（PR #165）**：`scripts/important-baseline.json` 同步根仓 PR #98（全生态 !important 6,697 / position:fixed 138；考试仓维持 690/32）。
- **版本与文档**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量、`tests/wave4-exam-doctor.test.ts` 版本断言 → `2027.1.0`；中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2027.1.0.md` / `docs/v2027.1.0-change-log.md` 同步；README 仅最新 `v2027.1.0` 直显，旧版保留在折叠区。
- **本地构建（2027-01-01，Windows，v2027.1.0 发版准备）**：`dist/index.js` 817,335 B（gzip 272,061 B，ratchet 335,979 B / hard 336,000 B）、`dist/index.css` 216,800 B、`dist/kernel.js` 39,123 B、`dist/plugin.json` 3,972 B（version 2027.1.0）、`package.zip` 3,412,734 B / SHA-256 `b228d44e48778f30750f153bb0fde13b28eb6e87db2f6be6699692ec1d354a84`（本地 Windows 快照留档；`package.zip.sha256` 已按 Release 实际资产回写）；`pnpm build` PASS、`pnpm run check:bundle` PASS（272,061 ≤ 335,979）。
- **发布回执**：v2027.1.0 已发布 GitHub Release（release id 506659143，published 2027-01-01T16:23:51Z；tag CI Linux 实测 `package.zip` 3413169 B / SHA-256 `08657eb6e1691d5e087e872b7b2c768a581fd11c820f5d0d3f99cedd1379589a`；`package.zip.sha256` 78 B / asset digest `873ed77014edd40906b8f7aa06d5a6156daeda30409a5bb0057def671d7aa868`，已按 Release 实际资产回写；`release-provenance.json` 14682 B / SHA-256 `cd47fcbc883286273b2a3ad3e2fbb311a8e41b477d9a231a6c0f88bff6539405`；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 817335 B / digest `61e54b6352c53f55be219cb05d2c179be0fee530547206235b5f489a825e3bbc`、`plugin.json` 3972 B / digest `237d7fd7b63e8eee9c533a290a266b15562df682c49cc82ebf9f22dc142f4b6a`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2027.1.0` tag CI Release 为准（不改预算 JSON 或基线；tracked `package.zip.sha256` 已按 Release 实际资产回写）。

## 2026.12.75 - 2027-01-01

### 用户可读摘要 · 2026.12.75 · B2 SQL 分页避免 64 行截断 + B4 AI 密钥写入统一 lv-secret-host 串行锁

> 本版为 v2026.12.75 统一发版之考试仓：修复 B2（内核 `/api/query/sql` 对不带 LIMIT 的 SELECT 默认只返回前 64 行，导致只读内核 MCP 题库/属性读取截断）与 B4（AI Key 写入 `/api/setting/setSecrets` 改为委托 kit `lv-secret-host` 共享写锁，避免并发覆盖与丢失其他密钥）；同步共享 kit 投影（`lv-sync-safe-persist` 看门狗与卸载冲刷、`lv-batch-write`、`lv-http`）。本次升版准备 PR 只改版本号与发版文档，不改 lv-kit 托管文件、pins、tag、预算阈值、用户数据模型与桌面布局；tracked `package.zip.sha256` 已按 Release 实际资产回写。

- **B2 SQL 分页与属性分块水合（PR #162）**：`src/kernel.ts` 的 `sqlRows` 对未自带 LIMIT 的只读 SELECT 统一追加 `LIMIT 1000 OFFSET ...` 翻页取全量（上限 1,000,000 行），已带 LIMIT 的语句保持单次执行；`hydrateQuestions` 的 `attributes` 查询按 64 个 blockId 分块，避免 IN 列表过长并绕过 64 行截断；合并 `sqlRows` 单一 SQL 调用点满足红线基线；`tests/lv-exam-mcp.test.ts` 增加翻页/分块回归。
- **B4 密钥写入迁移 lv-secret-host（PR #162）**：`src/ai/secrets.ts` 的 `saveAiSecretToHost` 改为通过 `getLvSecretHostService().installSession("siyuan-exam", [AI_SECRET_NAME])` 的 `saveSlots` 写入，由 kit 负责共享锁串行、新鲜回读合并、仅合并目标槽位与回读校验；空值删除槽位，失败抛错且不更新运行时缓存；保留 `postApi` 注入缝的 fetch 桥接兼容。新增 `tests/lv-exam-secret-host-b4.test.ts`，并同步 `tests/aiWaitUiRegression.test.ts` / `tests/deepfixP1P2Regression.test.ts` 回归。
- **共享 kit 投影同步**：同步 `.lv-kit.lock.json` 与 `src/libs/core/lv-sync-safe-persist.ts`（`DEFAULT_MAX_SYNCING_MS=60s` 看门狗、`disposeAsync()` / `{flush:true}`、`closing` 期间拒写）、`lv-batch-write.ts`（复用 `stableHash`、`labels` i18n 注入、执行前校验撤销文案、撤销失败缺省 `console.warn`）、`lv-http.ts`（`throwOnHttpError` 错误体读取走同一超时/取消 signal）。
- **版本与文档**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量、`tests/wave4-exam-doctor.test.ts` 版本断言 → `2026.12.75`；中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2026.12.75.md` / `docs/v2026.12.75-change-log.md` 同步 `2026.12.75`；README 仅最新 `v2026.12.75` 直显，旧版保留在折叠区。
- **本地构建（2027-01-01，Windows，v2026.12.75 发版准备）**：`dist/index.js` 814,625 B（gzip 271,109 B，ratchet 335,979 B / hard 336,000 B）、`dist/index.css` 216,800 B、`dist/kernel.js` 39,123 B、`dist/plugin.json` 3,974 B（version 2026.12.75）、`package.zip` 3,410,730 B / SHA-256 `1c157c41bf49a953a1986407bd459a81fa6ef17009566776c36add594f7cdecf`（本地 Windows 快照留档；`package.zip.sha256` 已按 Release 实际资产回写）；`pnpm build` PASS，`package.zip` 根目录含 `README.md`/`README.en-US.md`/`plugin.json`/`index.js` 与 `asset/pinyin-dict.json`、无 dot 前缀条目。
- **发布回执**：v2026.12.75 已发布 GitHub Release（release id 506319869，published 2027-01-01T09:35:39Z；tag CI Linux 实测 `package.zip` 3411771 B / SHA-256 `501535744c0e426f12db305b3ace169a76aea94abd52f24f3c9f2ee24df6926a`；`package.zip.sha256` 78 B / asset digest `7f7af179c908f05e5f66992354c5212b9245d5543f4dc5b71f05d671be7a0ddc`，已按 Release 实际资产回写；`release-provenance.json` 14686 B / SHA-256 `936202c873c95fe35fd53c640a2f136263c3856429ae5f3f2e370b6163b1e600`；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 814625 B / digest `70ee5ab48a28e3222a20be91c87a560c3e9c81ced06e5703fac9819d6f819bc0`、`plugin.json` 3974 B / digest `e324cd6ace493929a49a40741cdfbd2d43b3d2750de36d66807a8d476dcaf6bf`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.75` tag CI Release 实际资产为准。

## 2026.12.74 - 2027-01-01

### 用户可读摘要 · 2026.12.74 · WP2 Stage B 共享 kit 同步（lv-ui 浅色 muted 对比度加深 + notice-kit 小字号统一 12px）与白名单收口到 4 条

> 本版为 v2026.12.74 统一发版之考试仓：完成 WP2 Stage B 共享 kit 同步（PR #159，根仓 kit PR #90），同步 `lv-ui` 浅色 muted 对比度加深（`#26262eb0`，深色 `#ececf3a8`）与 `lv-notice-kit` 小字号统一 12px；根仓 `wp2-whitelist` PR #91 清理到剩 4 条已批准例外（`raikiri-font-2xs-badge`、`common-favorite-star-icon`、`cards-topic203-budget-pill`、`cards-topic203-budget-select`），8 仓 `wp2-gates` 0 failures / 0 unused。本次升版准备 PR 只改版本号与发版文档，不改 lv-kit 托管文件、pins、tag、预算阈值、用户数据模型与桌面布局；tracked `package.zip.sha256` 已按 Release 实际资产回写。

- **WP2 Stage B 共享 kit 同步（PR #159，根仓 kit PR #90）**：`sync-kit --emit-lock` 同步 `.lv-kit.lock.json`、`src/libs/lv-notice-kit.ts`、`src/libs/ui/lv-ui.css` 与 `src/libs/ui/lv-ui.ts`；`lv-ui` 浅色 muted 文本加深到 `#26262eb0`（深色 `#ececf3a8`），`lv-notice-kit` 的 11/11.5/12.5px 小字号统一为 12px（`.lv-notice-more`、`.lv-notice-source-badge`、`.lv-notice-repeat`、`.lv-notice-btn`、`.lv-notice-btn--mute`、`.lv-notice-capsule-action`）。
- **WP2 白名单收口（根仓 PR #91）**：`wp2-whitelist` 清到剩 4 条已批准例外；8 仓 `wp2-gates` 0 failures / 0 unused，静态投影、样式测试、预算门禁、打卡真 UI 与 8 仓夹具基线对比均为 0 回归。
- **版本与文档**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量、`tests/wave4-exam-doctor.test.ts` 版本断言 → `2026.12.74`；中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2026.12.74.md` / `docs/v2026.12.74-change-log.md` 同步 `2026.12.74`；README 仅最新 `v2026.12.74` 直显，旧版保留在折叠区。
- **本地构建（2027-01-01，Windows，v2026.12.74 发版准备）**：`dist/index.js` 814,458 B（gzip 271,033 B，ratchet 335,979 B / hard 336,000 B）、`dist/index.css` 216,800 B、`dist/kernel.js` 38,819 B、`dist/plugin.json` 3,974 B（version 2026.12.74）、`package.zip` 3,410,070 B / SHA-256 `0bf2b5d2882146e15cd8d148bbbaffa6715965491723e95127ca1981b9f61393`（本地 Windows 快照留档；`package.zip.sha256` 已按 Release 实际资产回写）；`pnpm build` PASS，`package.zip` 根目录含 `README.md`/`README.en-US.md`/`plugin.json`/`index.js` 与 `asset/pinyin-dict.json`、无 dot 前缀条目。
- **发布回执**：v2026.12.74 已发布 GitHub Release（release id 506139038，published 2027-01-01T04:53:00Z；tag CI Linux 实测 `package.zip` 3410067 B / SHA-256 `53e17cd4b8dcb03d211fe5fd571e827cca2016d0da8c8bf9d6b173095745d643`；`package.zip.sha256` 78 B / asset digest `4b9ac1dd637f80f940a78fcae9f885d0d8b42d8e92bbd70c5c50cbc859cede45`，已按 Release 实际资产回写；`release-provenance.json` 14686 B / SHA-256 `a94f56a0a26d0715a092afaf09c8e58d973b878ffb99e7e89a8ff1581f556428`；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 814458 B / digest `3571908728ddd6d3cd7ecae57243af6b52938cb9246b004083b242982015754a`、`plugin.json` 3974 B / digest `ae371a8efbc89f5ec4b5d63314c8e89974fafb0e847d9955b63f3441e8fccf0c`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.74` tag CI Release 实际资产为准。

## 2026.12.73 - 2027-01-01

### 用户可读摘要 · 2026.12.73 · 修复 release 包布局检查（asset/pinyin-dict.json）并补发

> 本版为 v2026.12.72 考试仓补发版本：`v2026.12.72` tag 保留不动、不复用（该 tag 触发的 Release 因复用模板 `verify-archive-layout` 的 `reject-^asset/` 布局检查拦截了包内 `asset/pinyin-dict.json`，未生成 GitHub Release，也未上传任何资产，集市仍为 2026.12.71）。本版仅把 `.github/workflows/release.yml` 的 `verify-archive-layout` 改为 `false`（与 home 同口径；`bazaar-release-preflight.mjs` 仍强制校验非空 `package.zip`、包根 `README.md`/`plugin.json`/`index.js` 并拒绝 dot 前缀条目），并把版本号升至 `2026.12.73` 重新打标发版；不改 lv-kit 托管文件、pins、sidecar、tag、预算阈值、用户数据模型与桌面布局。

- **修复 release 包布局检查（本 PR）**：`.github/workflows/release.yml` 的 `verify-archive-layout: true` → `false`，并在 workflow 注释注明模板 `reject-^asset/` 会误拦 T-W2-17 共享拼音字典公共资产 `asset/pinyin-dict.json`（`public/asset/pinyin-dict.json` 随构建进入 `dist/asset` 与 `package.zip`），与 `siyuan-home` 的 release.yml 同口径；`scripts/bazaar-release-preflight.mjs` 与 `verify-package.mjs` 仍保留包根必要文件、白名单与 dot 检查。
- **版本与契约同步（本 PR）**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量 → `2026.12.73`；`tests/wave4-exam-doctor.test.ts` 版本断言与 `tests/wave5-deterministic-zip.test.ts` 新增 `release.yml` `verify-archive-layout: false` 守卫同步；中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md`、`docs/releases/release-notes-2026.12.73.md` 与 `docs/v2026.12.73-change-log.md` 同步。
- **包含 v2026.12.72 全部功能改动**：T-W2-16 fetch 超时/外链安全/IME 守卫与共享 `lv-ial`/`lv-http`（PR #152/#154）、T-W3-11 WP2 A 类 entry-count 深色 hero 背景（PR #153）、T-W3-03 确定性 zip `repro:audit` 双构建审计（PR #155）、T-W4-02 Stage B `ecosystem-reliability` 5 分片 + shim（PR #151）、T-W2-13 Svelte `{#each}` key 静默守门（PR #150）。
- **本地构建（2027-01-01，Windows，v2026.12.73 发版准备）**：`dist/index.js` 814,462 B（gzip 271,040 B，ratchet 335,979 B / hard 336,000 B）、`dist/index.css` 216,800 B、`dist/kernel.js` 38,819 B、`dist/plugin.json` 3,974 B（version 2026.12.73）、`package.zip` 3,409,798 B / SHA-256 `283cc704a5b60811af3ee118fb12ad44ba16a5ab011dc37819a68659980e35c6`（本地 Windows 快照留档；`package.zip.sha256` 已按 Release 实际资产回写）；`pnpm build` PASS，`package.zip` 根目录含 `README.md`/`README.en-US.md`/`plugin.json`/`index.js` 与 `asset/pinyin-dict.json`、无 dot 前缀条目。
- **发布回执**：v2026.12.73 已发布 GitHub Release（release id 505981606，published 2027-01-01T00:41:06Z；tag CI Linux 实测 `package.zip` 3410121 B / SHA-256 `d86e8e22dc1ace888688b01bbe4ad6e54f8c2b20cea0bc70e055135654472482`；`package.zip.sha256` 78 B / asset digest `013cb3f131ca4a51c6acb6a3c836de38180aa9e6ea038acb8362c756ddf9dfc5`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 814462 B / digest `0b7743c199546ac3263f0da75f83e4494f63602644de1b587caf0592af4ed5df`、`plugin.json` 3974 B / digest `65ec03f31b7a863950e75fca05b505fbc209c9ad45795564d6964abe489ac70c`、`release-provenance.json` 14686 B / SHA-256 `a381d0c75325efa446c2b77ca90edaa92cf87083111f05296b31521010e89bdc`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.73` tag CI Release 实际资产为准。

## 2026.12.72 - 2027-01-01

### 用户可读摘要 · 2026.12.72 · fetch 超时/外链安全、IME 守卫、共享 lv-ial/lv-http 与确定性 zip 收口

> 本版为 2026.12.72 统一发版之考试仓：T-W2-16 fetch 超时/外链安全与 keydown IME 守卫统一到共享 `isImeComposing`（PR #152），Phase 2 接入共享 `lv-ial`/`lv-http` 投影（PR #154）；T-W3-11 WP2 A 类清理（PR #153：entry-count 深色 hero 补同底色背景）；T-W3-03 确定性 zip 尾项（PR #155：`repro:audit` 双构建审计 + 回归守卫）；T-W4-02 Stage B `ecosystem-reliability` 5 分片 + shim（PR #151）与 T-W2-13 Svelte `{#each}` key 静态守门（PR #150）。本次升版准备 PR 只改版本号与发版文档，不改 lv-kit 托管文件、pins、sidecar、tag、预算阈值、用户数据模型与桌面布局。

- **T-W2-16 fetch 超时/外链安全/IME（PR #152）**：OCR 等网络请求补超时与 cause 传播；`window.open` 外链统一加固 `noopener`/`noreferrer`；keydown 组合键守卫统一使用共享 `isImeComposing`，避免输入法确认候选误触快捷键。
- **T-W2-16 Phase 2 共享原语（PR #154）**：接入根仓共享 `lv-ial` / `lv-http` 投影，复用统一 IAL 写行与 HTTP 超时原语。
- **T-W3-03 确定性打包尾项（PR #155）**：新增 `repro:audit` 双构建审计与回归守卫，确认同源两次构建 `package.zip` 字节与 SHA-256 一致（vite 固定 `RELEASE_ZIP_MTIME`、排序条目、level 9、无 `Date.now()`）。
- **T-W3-11 WP2 A 类（PR #153）**：考试 entry-count 补深色 hero 同底色背景，清理对应 wp2 白名单条目。
- **T-W2-13 / T-W4-02（PR #150/#151）**：补 Svelte `{#each}` 显式 key 静态守门测试（实测 0 无 key 残留）；Stage B 同步 `ecosystem-reliability` 5 分片 + helpers + 薄 shim。
- **本地构建（2027-01-01，Windows，v2026.12.72 发版准备）**：`dist/index.js` 814,462 B（gzip 271,040 B，ratchet 335,979 B / hard 336,000 B）、`dist/index.css` 216,800 B、`dist/kernel.js` 38,819 B、`dist/plugin.json` 3,974 B（version 2026.12.72）、`package.zip` 3,408,995 B / SHA-256 `3bbd8286d4ffa379704d830ff5d4d51d6ed44b0a871a4247f6e3c165622badd5`（本地 Windows 快照留档；tracked `package.zip.sha256` 保持 v2026.12.71 官方 sidecar `f31a9c69…` 等 Linux Release 回写）；`pnpm build` PASS。
- **版本与文档**：`package.json`、`plugin.json`、`src/libs/const.ts`（`PLUGIN_VERSION`）、`src/libs/chunk-loader.ts` 版本回退常量、`tests/wave4-exam-doctor.test.ts` 版本断言、中英文 README、`CHANGELOG.md`、`docs/CURRENT-STATUS.md` 与新增 `docs/releases/release-notes-2026.12.72.md` / `docs/v2026.12.72-change-log.md` 同步 `2026.12.72`；README 仅最新 `v2026.12.72` 直显，旧版保留在折叠区。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.72` tag CI Release 为准。

## 2026.12.71 - 2026-12-31

### 用户可读摘要 · 2026.12.71 · P3 公共底座同步与 12.71 Stage B 底座同步

> 本版为 2026.12.71 统一发版之考试仓：基于根仓 `4dd62d07` 执行 Stage B lv-kit 同步（lock generated=45，更新 `lv-notice-kit.ts`、`core/lv-doctor.ts`、`core/lv-shared-slots.ts` 与 6 个重建 chunk；无新增 public 文件名，`publish.resources` 不变）；同步 W5-B3 P3-2a–2g 公共底座（累计 55 键迁 canonical sharedSlots）；不改用户 Markdown、数据模型、预算阈值、pins 与 sidecar。

- **Stage B 同步底座**：基于根仓 `origin/master@4dd62d07` 执行 `sync-kit --emit-lock`，`generated=45`（更新 `src/libs/lv-notice-kit.ts`、`src/libs/core/lv-doctor.ts`、`src/libs/core/lv-shared-slots.ts`、6 个重建 chunk `public/lv-kit-ai-hub.js` / `ba-store` / `compass` / `compass-daily` / `compass-dock` / `compass-settings` 与 `.lv-kit.lock.json`；无新增 public 文件名，`publish.resources` 不变）。
- **实测体积（全量 build）**：`dist/index.js` 811,530 raw / 270,004 gzip（ratchet 上限 335,979 B 内）；`package.zip` 3,358,441 B；未抬预算阈值/pins/release-manifest/sidecar。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`（370 files / 2760 tests + node 81）、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.71` tag CI Release 为准。
- **发布回执**：v2026.12.71 已发布 GitHub Release（release id 505423716，published 2026-12-31T13:55:18Z；tag CI Linux 实测 `package.zip` 3358442 B / SHA-256 `f31a9c69375141fb34d5cbe2b0ec22db0d3ee87590b6dd00315c2d03bd3d8690`；`package.zip.sha256` 78 B / asset digest `b6ec6407d3045f62abd7dc4ed65607965ab547cc648701379770a8f5ba61e725`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 811530 B / digest `8be0baeadefabd6a9ecfa4ad43cb5d7cdd0b86d8088fa79f5bbb62a947a2b61b`、`plugin.json` 3974 B / digest `818d2a4c3eb6ed85b146a622f4c12c2ab0b7b23b846181dcf342696281081e4c`、`release-provenance.json` 14417 B / SHA-256 `981015aa1a4ebf75a40e410f56d3a557fbf5b7537be9909714476f43bb41673c`）。
## 2026.12.70 - 2026-12-31

### 用户可读摘要 · 2026.12.70 · daily 分包、路径 C 三轮去重与 12.70 Stage B 底座同步

> 本版为 v2026.12.70 统一发版之考试仓：新增 `public/lv-kit-compass-daily.js` 共享分包（lock generated=45）；W5-B2 路径 C 二/三轮外置 notice-kit 并把 UI chunk / libs 的 kit 库改为主包 canonical sharedSlots 共享；基于根仓 `7bee932a` 执行 Stage B lv-kit 同步（generated=45，含 notice-kit host bridge `extractAppendIds` 修复）；同步根仓 12.70 公共项（daily 分包、P2 四波/P3-0 契约、A5 夜间体检基线）；不改用户 Markdown、数据模型与预算 JSON。

- **W5-B2 路径 C 二/三轮去重（PR #141 / #142）**：analysis/print-pro/samples 外置 notice-kit、kernel.js 改用轻量 notice-kit 替身去掉整份 `lv-notice-kit` 内联；UI chunk / libs 通过 `core/lv-shared-slots.ts` 复用主包 canonical kit 库，消除 chunk 内重复副本。
- **Stage B 同步底座**：基于根仓 `origin/master@7bee932a` 执行 `sync-kit --emit-lock`，`generated=45`（新增 `public/lv-kit-compass-daily.js`；同步 `public/lv-kit-ai-hub.js`、`public/lv-kit-compass.js`、`public/lv-kit-compass-settings.js`、`core/lv-shared-slots.ts`、`lv-safe-mode.ts`、`lv-focus-trap.ts`、`lv-notice-kit.ts`、测试夹具与 lock；`plugin.json publish.resources` 41→42）；`scripts/verify-package.mjs` 白名单补 `compass-daily`；3 个 Node 日测夹具补最小 `window.__LV_KIT_CHUNKS__` 桥接。
- **实测体积（全量 build）**：dist gzip 2,808,015→2,820,073（+12,058）；`dist/index.js` 808,551 raw / 268,797 gzip；`package.zip` 3,329,824→3,342,023（+12,199）；新增 `public/lv-kit-compass-daily.js` 47,518 raw / 17,056 gzip；未改预算阈值/pins/release-manifest/sidecar。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`（370 files / 2760 tests）、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability` 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.70` tag CI Release 为准。
- **发布回执**：v2026.12.70 已发布 GitHub Release（release id 505193454，published 2026-12-31T10:05:25Z；tag CI Linux 实测 `package.zip` 3342023 B / SHA-256 `fa2236058371b4e085fa5e8da3309ec0c1aad79cc3f0811b5ec64dc994200f86`；`package.zip.sha256` 78 B / asset digest `4a29dc7aaf6498ec5def43199ede9850d7974f02c2217e8c3e9b9a3db4049ee4`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 808551 B / digest `b8bf8f9946c2a91ce5a118ebb2708e0b90310850486d46315128e52eb78155f8`、`plugin.json` 3974 B / digest `5e3bc04625239431c08720b4380184ec1ec9fcb491ddb5dbbde3f44ce334dd8a`、`release-provenance.json` 14415 B / SHA-256 `374af08be52822b7618237495e5ea90bf409119d41528d35eba88ecc30d8cf66`）。## 2026.12.69 - 2026-12-31

### 用户可读摘要 · 2026.12.69 · 主包路径 C 瘦身与 12.69 Stage B 底座同步

> 本版为 v2026.12.69 统一发版之考试仓：W5-B2 路径 C 将 `lv-ai-router` 下沉异步 `chunks/libs.js` 并收窄共享注册表（index.js 871,057→801,827 B raw / 289,254→266,525 B gzip）；基于根仓 `d993d1eb` 执行 Stage B lv-kit 同步（generated=44，新增 `core/lv-shared-slots.ts` 与 `core/lv-runtime-v2.ts`）；不改用户 Markdown、数据模型与预算 JSON。

- **W5-B2 路径 C 主包精简（PR #136）**：移除 `src/bootstrap/ecosystemBridge.ts` 的 `lv-ai-router` 静态导入，按需经既有 `chunks/libs.js` 异步加载后读取 `__lvLibs.lvAiRouter.installLvAiRouterRuntime`（失败/无 DOM 安全降级）；`chunks/libs.ts` 收窄为具名导入并保持 `lvAiRouter` 注册表键与 `__lvChunks["siyuan-exam:libs"]`；主包 raw 871,057→801,827 B、gzip 289,254→266,525 B。
- **Stage B 同步底座**：基于根仓 `origin/master@d993d1eb` 执行 `sync-kit --emit-lock`，`generated=44`（13 个文件：`core/lv-shared-slots.ts`、`core/lv-runtime-v2.ts` 新增入投影；跨目录相对 import 按落点重写并统一无扩展名投影；同步 `public/lv-kit-ai-hub.js`、bridge/kit/gate/router/secret-host/theme/ui-prefs、测试夹具、lock 与 `.gitattributes`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.69` tag CI Release 为准。
- **发布回执**：v2026.12.69 已发布 GitHub Release（release id 504796998，published 2026-12-31T02:11:39Z；tag CI Linux 实测 `package.zip` 3585535 B / SHA-256 `6e556200b148c3d43d10f6c23ed8a96e0be9f9072e2de25670d91b8d5e19e456`；`package.zip.sha256` 78 B / asset digest `1c91f686fabc7b42455681dd33924b76593c531f662f5857e8e2efe45f4a7312`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 809032 B / digest `a33d4ded5569b4c9badf50b1ac72fbc6ab7bf38f3eb75b7b51fb8bd4dbc4d4f6`、`plugin.json` 3941 B / digest `7370277d6621052310d82586098dd56731b61ffb4ea4f39ff7622321c791e6c9`、`release-provenance.json` 14148 B / SHA-256 `e73ff09e3f0e57c1ff58044272b8be97e5342c266f2e7c33e3ab3416b9b5706a`）。
## 2026.12.68 - 2026-12-31

### 用户可读摘要 · 2026.12.68 · 分包导出去全局泄漏、Doctor 结果卡片对比度与 Stage B 底座同步

> 本版为 v2026.12.68 统一发版之考试仓：8 个 lv-kit 分包外层 IIFE 去全局泄漏（消除 `__LV_KIT_CHUNK_EXPORT__` 全局污染）；修复 Doctor 结果卡片浅色主题对比度；同步 `lv-notice-kit` 顶栏哨兵改名；基于根仓 `526bf5dc` 执行 Stage B lv-kit 同步；不改用户 Markdown、数据模型与预算 JSON。

- **W5-B3 P0 分包导出去全局泄漏（root #54）**：8 个 `public/lv-kit-*.js` 分包外层 IIFE 包裹 local 导出，消除 `__LV_KIT_CHUNK_EXPORT__` 全局泄漏，保留 `window.__LV_KIT_CHUNKS__` 与 Node `module.exports` 契约；compass 301,535 B / compass-settings 130,956 B。
- **Doctor 结果卡片对比度（root #53）**：浅色主题结果卡片状态 pill 改用语义 token（`--lv-lp-text-sub`/`--lv-lp-warn`/`--lv-b-danger`/`--lv-lp-success`），浅色对比度达标。
- **Stage B 同步底座**：基于根仓 `origin/master@526bf5dc` 执行 `sync-kit --emit-lock`，同步 8 个 `public/lv-kit-*.js`、`src/libs/lv-notice-kit.ts`（顶栏哨兵 `__LV_NONE__`→`lv-topbar-display-none`、`__LV_ABSENT__`→`lv-topbar-pinned-absent`）与 `.lv-kit.lock.json`。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.68` tag CI Release 为准。
- **发布回执**：v2026.12.68 已发布 GitHub Release（release id 504532605，published 2026-12-30T21:20:10Z；tag CI Linux 实测 `package.zip` 3579773 B / SHA-256 `afee346ff24bb622a2cee8de760b82a022d039826385c0df82ca77d5dd4a51ca`；`package.zip.sha256` 78 B / asset digest `fb11e74fc2576096d0413aeceea6add59def21461c206f6046933bacc7aa1833`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 871057 B / digest `eacd7f10761f20bd0f2d6fb8f886c1a929d349f66e4458e6883fe8603ba51cbb`、`plugin.json` 3941 B / digest `b084243cad95d74f5730899d7b86da99c0bd6686dab8661eff1ccdfdc3b90d0c`、`release-provenance.json` 14148 B / SHA-256 `2a65bf91502a48661935582c74bad0e638d2f442fb35b6fca77f304c2ea85674`）。
## 2026.12.67 - 2026-12-31

### 用户可读摘要 · 2026.12.67 · 设置台无障碍、真实版本注入与微核注入去重

> 本版为 v2026.12.67 统一发版之考试仓：修复罗盘设置台与 Doctor 区无障碍问题；补全 Doctor/关于页真实版本显示；微核 runtime 注入改为 DOM/全局 Promise 单例；同步根仓 794fb398 Stage B lv-kit 与 12.67-A 微核产物；不改用户 Markdown、数据模型与预算 JSON。

- **12.67-B 设置台 a11y（root #48）**：设置台对话框补无障碍名称；顶栏/工作台/块助手/Doctor 表单控件补可访问名称；明暗主题 accent/success/warn/danger/primary 按钮 token 调整到 WCAG AA；真实浏览器 axe 全设置 tab 36 场景 critical/serious=0。
- **12.67-A 真实版本与微核去重（root #50）**：Doctor/关于页读取 runtime Leader rank 与 shim Symbol 版本，显示真实 CalVer；wave4-canary-shim 使用 DOM `script#lv-kit-runtime-script` + 宿主 Promise 单例，8 插件并发仅 1 个 script；runtime 新 11,839 B。
- **Stage B 同步底座**：基于根仓 `origin/master@794fb398` 执行 `sync-kit --emit-lock`，同步 `public/lv-kit-compass.js`、`public/lv-kit-compass-settings.js`、`tests/ecosystem-reliability.test.cjs`、`.lv-kit.lock.json` 与 12.67-A runtime/shim/canary 产物及测试基线。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.67` tag CI Release 为准。
- **发布回执**：v2026.12.67 已发布 GitHub Release（release id 504389639，published 2026-12-30T19:02:41Z；tag CI Linux 实测 `package.zip` 3579834 B / SHA-256 `30af56beb69374a29c246def58fdac7d8e3f02e3218ee6741071b774d794cd81`；`package.zip.sha256` 78 B / asset digest `5c030bb8c0b641741f95812b16d30934a662df684b7e29b8f2dfd4e17c8c87d2`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 871061 B / digest `576a559d83c797744e5b19d90c024ba12833e3d2b1b8133e37a48221168a5400`、`plugin.json` 3941 B / digest `d6020b00c2831396de3b0d7ea9f2aad73294e40af2dcf0b61e9e4de783f15806`、`release-provenance.json` 14148 B / SHA-256 `0f0e75451c14c9974e375355eb9c6e6380b50c4a212dfa5cbaa4e5c2ed0f9411`）。
## 2026.12.66 - 2026-12-30

### 用户可读摘要 · 2026.12.66 · Wave 5 无障碍门禁、微核接入与 Stage B 底座同步

> 本版为 v2026.12.66 统一发版之考试仓：接入真实 axe-core 无障碍门禁（critical/serious=0）；接入根仓微核 `lv-kit-runtime.js` 与 shim 金丝雀；同步根仓 88387c20 Stage B lv-kit（罗盘设置 Doctor 8 仓 SLA 反馈闭环与移动端适配）；不改用户 Markdown、数据模型与预算 JSON。

- **W5-A2 axe-core 无障碍门禁**：新增真实全应用 harness 的 vitest axe 用例（桌面 1440×900 / 移动 390×844 × 浅/深共 12 场景，critical/serious 必须为 0）；修复 Rail/MockTab/ReportTab 真实 ARIA 可访问名称与范围标签问题；仅新增 devDependency `axe-core@^4.14.1`。
- **W5-B1 微核 shim 金丝雀**：接入 `lv-kit-runtime.js` 外置静态资产与共享写/只读旧全局桥，保留轻壳降级；不改行为语义。
- **Wave 5 Stage B 同步底座**：基于根仓 `origin/master@88387c20` 执行 `sync-kit --emit-lock`，同步 `public/lv-kit-compass-settings.js` 与 `.lv-kit.lock.json`（T-W4-08 罗盘设置 Doctor 闭环）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.66` tag CI Release 为准。
- **发布回执**：v2026.12.66 已发布 GitHub Release（release id 504167131，published 2026-12-30T15:59:16Z；tag CI Linux 实测 `package.zip` 3578825 B / SHA-256 `8763ebf58ad5995eabb13099daf972afa46f9bb0bd0dd8d8ef4535bc2a04d545`；`package.zip.sha256` 78 B / asset digest `4a97d15c6a612b6b68cccd4d786d3aa8030b17e3be3fb104bfe12cb748981704`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 869258 B / digest `f7f3f10f6c97e01aabe1356bec9800be710ddcd156497de18e56ec257fe5808a`、`plugin.json` 3941 B / digest `2d9640f72f6767c1d7e34a620c01a1951d4420191c26fdc6328c34b908b704ec`、`release-provenance.json` 14148 B / SHA-256 `e5dba00d8eb203582392624d442baa2b7bbe6c1113bf5312b069ec7c406a492`）。

## 2026.12.65 - 2026-12-30

### 用户可读摘要 · 2026.12.65 · README MCP 指南互链与 Stage B 底座同步

> 本版为 v2026.12.65 统一发版之考试仓：中英文 README 增加根仓 MCP 统一指南互链；同步根仓 11d555b8 Stage B lv-kit（罗盘动作坞恢复到插件磁贴上方）；不改用户 Markdown、数据模型与预算 JSON。

- **README 文档互链（T-W4-04）**：中英文 README 增加小驴生态 MCP 接入与统一规范指南链接。
- **Wave 4 Stage B 同步底座**：基于根仓 `origin/master@11d555b8` 执行 `sync-kit --emit-lock`，同步 `public/lv-kit-compass.js` 与 `.lv-kit.lock.json`（罗盘快捷动作坞恢复到插件磁贴上方）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.65` tag CI Release 为准。
- **发布回执**：v2026.12.65 已发布 GitHub Release（release id 503820619，published 2026-12-30T11:19:51Z；tag CI Linux 实测 `package.zip` 3569185 B / SHA-256 `993e3b2fc29f567c88f07f07d64a97a4c82d568d4a5225dca3fc812105663a42`；`package.zip.sha256` 78 B / asset digest `5dd84f1a0785ac0aaf10dbf4f344e766f550eb177b814456c0713e15c50a5891`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 862104 B / digest `b1f25f10893d0eb4b68c17fe8bc997c8adaa5a472836c207b31d626d7362279f`、`plugin.json` 3914 B / digest `fc4658df8b65b4b2b74be652e904554c2567b2f8e7f39e6d3fbd5e839a4a457c`、`release-provenance.json` 13889 B / SHA-256 `6095cb32d8dbd4308577c2053b274396c96fca44519ac696cfad2e636b678f2e`）。

## 2026.12.64 - 2026-12-30

### 用户可读摘要 · 2026.12.64 · topic#203 移动端 44px 精调、Wave 4 分包命名空间与 Stage B 同步

> 本版为 v2026.12.64 统一发版之考试仓：完成移动端 44px 审计次级胶囊精调（30px 视觉 + 透明 44px 热区）；完成 Wave 4 P1 分包 `__lvChunks` 命名空间与 DOM id 前缀隔离；同步根仓 30d1624d Stage B lv-kit（含 44px 精调）。不改用户 Markdown、数据模型与预算 JSON。

- **移动端 44px 审计调优（topic#203 / 孙堃 msg#23143）**：收起移动端审计确认过度膨胀的次级胶囊/标签为 30px 视觉 + 透明 `::after` 44px 触控热区（带边框胶囊热区实测 ≥44px），主按钮/输入/关闭保持 44px；桌面与既有行为不变。
- **Wave 4 P1 分包命名空间隔离**：全部 18 个分包注册键前缀化为 `siyuan-exam:<name>`，脚本/样式节点 id 改为 `siyuan-exam-chunk-js/css-<name>`，新增 `hasCompleteExamLibs()` 守卫，避免与闪卡/人脉/拾遗的裸键及节点互删；新增跨插件回归测试。
- **Wave 4 Stage B 同步底座**：基于根仓 `origin/master@30d1624d`（lv-kit 44px PR #40）执行 `sync-kit --emit-lock`，同步 `public/lv-kit-compass*.js`、`src/libs/ui/lv-ui.css/ts` 与 42 项 lock/preflight 一致。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.64` tag CI Release 为准。

## 2026.12.62 - 2026-12-30

### 用户可读摘要 · 2026.12.62 · Wave 4 lv-doctor 脱敏诊断闭环、Stage B 新底座与依赖收敛

> 本版为 v2026.12.62 统一发版之考试仓：接通 T-W4-08 全生态只读体检（Doctor）设置闭环（一键复制脱敏诊断摘要 + 预填 Bug 反馈模板，0 Key / 0 正文）；同步 Wave 4 Stage B lv-kit 新底座（42 项 lock，含罗盘主区显示方式设置）；完成 svelte 5.63.0 单变量升级、CalVer lastDay 单调确定性 mtime 统一与 A0 投影对齐。不改用户 Markdown、数据模型与预算 JSON。

- **T-W4-08 全生态只读体检（Doctor）**：新增 `src/core/doctorDiagnostics.ts` 与 `src/libs/doctorIssue.ts`；`settingsSetup.ts` 新增「[诊断与反馈] 全生态只读体检（Doctor）」custom 项与「复制脱敏诊断摘要」「打开 Bug 反馈模板」44px 双按钮；只白名单字段、私有笔记本名匿名化、脱敏自检 fail-closed、`bug.yml` 预填 title/env/diagnostics；新增 `tests/wave4-exam-doctor.test.ts` 5 组 0-泄漏/采集/fail-closed/UI 契约测试，同步 `bug.yml` 引导文案与设置搜索关键词。
- **Wave 4 Stage B 与工具链收敛**：根仓 `440b5494` 执行 `sync-kit --emit-lock` 刷新 42 项 lock；`public/lv-kit-compass.js` 300,102 B、`public/lv-kit-compass-settings.js` 121,535 B（含罗盘主区「都显示/分标签」显示方式设置）、`public/lv-kit-capture.js` 57,473 B；`svelte ^5.62.0 → ^5.63.0` 单变量升级；`vite.config.ts` 采用标准 CalVer `lastDay` 单调 mtime 公式（12:00Z 锚定 + 2 秒步进）；A0 投影与 lock 对齐。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs`、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.62` tag CI Release 为准。
- **发布回执**：v2026.12.62 已发布 GitHub Release（release id 503385705，published 2026-12-30T03:42:36Z；tag CI Linux 实测 `package.zip` 3561930 B / SHA-256 `3afb10b857f7f25c3f0cfbd704d8b936f2ff59ab2db497a8a724074a4708bfe6`；本地 Windows 快照 3561930 B / 同 SHA 一致，以 Release 为准；`package.zip.sha256` 78 B / asset digest `8d617addd1cbded5d0dc5ed721f94b206c903b002b83100bfc265c1f0d1f5cc3`，已按 Release 实际资产回写并作为统一校验和资产；`release-provenance.json` 13889 B / SHA-256 `c188e3662571fd7c256886a31c246bed65dcd58bf760381aca47a0d854c2b974`）。

- **发布回执**：v2026.12.64 已发布 GitHub Release（release id 503616002，published 2026-12-30T08:11:52Z；tag CI Linux 实测 `package.zip` 3569589 B / SHA-256 `311d519676d9f02bf477a3073fadb5030dcdf91571a0f894346ab29e36cbd571`；`package.zip.sha256` 78 B / asset digest `c0b07ab032cd73d680af5416c87ff621acafa67f69d61cb95bf702300ba54154`，已按 Release 实际资产回写并作为统一校验和资产；Release 另附 `index.css` 216800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`、`index.js` 862104 B / digest `e671b74ca32ed09b717a2ad2c76d432fae62e06e331e634bffca3e28c159e989`、`plugin.json` 3914 B / digest `13234efd9400692d871974f4aeddd3168f2432a80791bdd7638f5984d78c8d4f`、`release-provenance.json` 13889 B / SHA-256 `acb01aa1fc7fd643f470efb0ceb183a1d2724e0930b80ca25cc9b56a7db2bba7`）。

## 2026.12.61 - 2026-12-30

### 用户可读摘要 · 2026.12.61 · Wave 3 练习台拆分、现代 pdfjs、脱敏夹具与确定性打包

> 本版为 v2026.12.61 统一发版之考试仓：拆解练习台巨石（PracticeTab 脚本 6,067→2,712 行，抽出 5 个 `.svelte.ts` controller）；切换现代 pdfjs build（pdfjs 分包 −102.8 KB）并补 ES2025 TypedArray polyfill；新增自造脱敏 xlsx/pdf/sy.zip 夹具与 120 题分页/分片回归；同步 Wave 3 Stage B lv-kit（42 项 lock + redlines/重要度棘轮）并修正确定性 package.zip 条目 mtime 为 2026-12-30。不改用户 Markdown、数据模型与预算 JSON。

- **PracticeTab 拆层（T-W3-04）**：脚本 6,067→2,712 行（总 7,367→4,012 行），抽出 PracticeBrowse/Ai/Session/Studio/Shell 5 个 `.svelte.ts` controller，状态通过 host bridge 留在组件并保持 Svelte 5 响应式；现有测试断言适配新源位置（`tests/helpers/practiceSource.ts`）。
- **现代 pdfjs 与夹具**：`src/chunks/pdfjs.ts`、`src/libs/chunk-loader.ts`、`vite.config.ts` 切到 `pdfjs-dist/build/*`，新增 `src/core/pdfjsPolyfills.ts` 补 ES2025 Uint8Array helper；`dist/chunks/pdfjs.js` 1,743,614→1,640,790 B（−102,824 B）。新增自造脱敏 `tests/fixtures/w3/redacted-{questions.xlsx,paper.pdf,bank.sy.zip}` 与 `tests/w3ExamFixtures.test.ts`（xlsx 导入、现代 pdfjs 文本提取、sy.zip 包装、120 题+材料组分页、attempts/log 双设备分片防覆）。
- **Stage B 与确定性打包**：lv-kit lock 42 项、`scripts/check-redlines.mjs`/`scripts/important-baseline.json` 与根仓逐字节同步；修正 `vite.config.ts` 确定性 zip 的 CalVer mtime（第三段是序号非日期），2026.12.61 条目 mtime 为 2026-12-30 非 2027-01-29/30。
- **发布回执**：v2026.12.61 已发布 GitHub Release（release id 503124832，published 2026-12-29T22:39:27Z；tag CI Linux 实测 `package.zip` 3549628 B / SHA-256 `394e0c4732a873096b562f5211e9693398c7de88691502822ad9c4942bee9231`；本地 Windows 快照 3549628 B / 同 SHA 一致，以 Release 为准；`package.zip.sha256` 78 B / asset digest `2545521ab5a9640be0e2935b902bff1db35afb8a84c118f19095b78a70f8840a`，已按 Release 实际资产回写并作为统一校验和资产；`release-provenance.json` 13889 B / SHA-256 `9f9a1e09937a28366bf447673d44c01a14ef3abd26a4d785b3efb7ccc2189c5a`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`（358 files / 2,713 tests + ecosystem-reliability 81/81）、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs` exit 0、bazaar preflight/bazaar-check 与 GH CI 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.61` tag CI Release 为准。

## 2026.12.60 - 2026-12-29

### 用户可读摘要 · 2026.12.60 · Wave 2 错误可读化、块菜单统一建库与共享底座

> 本版为 v2026.12.60 统一发版之考试仓：63 个源文件 270 处用户可见裸错误统一走 `sanitizeLvUserError` 可读脱敏；块菜单统一 `resolveActionBank`（无题库自动创建默认题库，查询/转题/划词制卡/扫描高亮/生成题目全复用）并补齐高亮制卡/扫描动作及默认题库 i18n；同步 Wave 2 Stage B 共享 lv-kit（`.lv-kit.lock.json generated=36`，含 6 个新 core 原语）；CI/元数据锁定 `upload-artifact` 40 位 SHA、启用 `run-provenance` 与附加发布资产、补齐 MCP/高频关键词并原样同步 `release-provenance.mjs`。不改用户 Markdown、数据模型与预算 JSON。

- **用户可读错误翻译（T-W2-05）**：全仓用户可见错误统一复用 `lv-notice-kit` 的 `sanitizeLvUserError`（脱敏凭据/PII、清理内核路由/code 与超长截断），覆盖 AI/导入/题库/练习/模考/报告/集市等 63 文件 270 处裸错误拼接；内部错误分类与接口约定抛错保持不变，新增回归测试守住源码不回流。
- **块菜单统一建库与高亮制卡**：`blockMenuHandler.ts` 新增统一 `resolveActionBank`：优先当前题库，无题库自动创建「默认题库」（创建失败统一提示先建库）；查询圈题、转题、划词一键制填空卡、扫描整篇笔记高亮批量制卡、用此内容生成题目共享同一建库规则；划词/扫描高亮 label 与默认题库/当前块文案入中英词典（3305 键对齐、en 0 CJK）。
- **Stage B 共享底座（generated=36）**：原样同步根仓 lv-kit 投影与发布分包，新增 `lv-concurrency`、`lv-ime`、`lv-kernel-readonly`、`lv-lunar`、`lv-storage-layers`、`lv-sync-safe-persist` 6 个 core 原语，ABI 210、kit 1.0.0；原样同步新版 `scripts/check-redlines.mjs`（不抬基线；`eslint.config.js` 仍忽略原样脚本）。
- **CI/元数据切片**：`linux-zip-preflight.yml` `upload-artifact` 锁 40 位 SHA、`setup-node` 注释修正 v7.2.0；`release.yml` 增加 `run-provenance: true` 与 `extra-release-assets: dist/index.js,dist/index.css,plugin.json`；`plugin.json` 保持 `readme.default=README.md`、`disabledInPublish=true` 并补齐 MCP/AI 出题/FSRS 等中英文关键词。
- **本地构建（2026-12-29，Windows，v2026.12.60 发版准备）**：`dist/index.js` 834386 B（gzip 276444 B，ratchet 335979 B 余 59535 B，hard 336000 B 余 59556 B）、`dist/index.css` 217040 B、`dist/kernel.js` 209874 B、`dist/plugin.json` 3914 B（version 2026.12.60）、`package.zip` 3568036 B / SHA-256 `6d18ca5b1d21b5572e96ca793085255c194278ae32ef27e563ad0194365e5e73`（本地 Windows 快照留档；tracked `package.zip.sha256` 未改）；`pnpm lint` PASS（0 errors，1 既有 warning）、`pnpm check` PASS（架构 60 项 + 样式审计）、全量 `pnpm test` 357 files / 2707 passed（含 ecosystem-reliability 81/81）、`pnpm build` PASS、`pnpm run check:bundle` PASS（276444 ≤ 335979）、`pnpm run verify:package` PASS（52 文件、18 分包）、`CI=true pnpm run release:check` 8/8 PASS、`node scripts/check-redlines.mjs` exit 0、`bazaar-release-preflight --tag v2026.12.60`（BAZAAR_PREFLIGHT_OK，listed=2026.12.39，zip=3568036B）与 devkit `release.py bazaar-check --repo siyuan-exam --version 2026.12.60`（BAZAAR_GATE_OK，issues=0，entries=54）通过。
- **发布回执**：v2026.12.60 已发布 GitHub Release（release id 502706431，published 2026-12-29T16:48:20Z；tag CI Linux 实测 `package.zip` 3568036 B / SHA-256 `cb8d7272b7db66e81f027340bf14b9554561a7eaf54370acfdd5b87714a87c00`；本地 Windows 快照 3568036 B / SHA-256 `6d18ca5b1d21b5572e96ca793085255c194278ae32ef27e563ad0194365e5e73` 字节数相同、散列不同，以 Release 为准；`package.zip.sha256` 78 B / asset digest `833fe2d7334e128435a99bcbc4921403a97f438fcb6eda4d9981a3c713d0be2c`，已按 Release 实际资产回写并作为统一校验和资产；`release-provenance.json` 13889 B / SHA-256 `bfa8fe6ef3dc259ff45792e457cdeeeaf9faebcfc5df950ec5bce2141c9cba36`）。
- **验证口径**：`pnpm lint`、`pnpm check`、全量 `pnpm test`（含 ecosystem-reliability 81/81）、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`node scripts/check-redlines.mjs` exit 0、`bazaar-release-preflight --tag v2026.12.60` 与 devkit `bazaar-check --version 2026.12.60` 结果见 `docs/CURRENT-STATUS.md`；发布资产以 `v2026.12.60` tag CI Release 为准。

## 2026.12.57 - 2026-12-29

### 用户可读摘要 · 2026.12.57 · 共享 libs 分包、表单/压缩资产安全与同步底座对齐

> 本版为 v2026.12.57 统一发版之考试仓：拆出共享 `libs` 懒分包去重 `lv-ai-router` 等公共依赖；修复 `Form.Wrap` 潜在 XSS 并清理 preview/i18n 压缩资产边界；统一 Release sidecar 校验和资产；同步 Wave 1b 共享 lv-kit（vault 60min/内容哈希、compass 迁出 petal、encrypted-notebook fail-closed、`lv-ui` strict:false 修复）、`check-redlines.mjs` 与 CI Node 24/eco 对齐（workflow 保留 `check.yml`）。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **共享 libs 懒分包（T-W1-08）**：新增共享 `libs` IIFE 懒分包（0-require）并将 `lv-ai-router` 等跨视图公共模块去重；主包 gzip 275,581 B（棘轮 335,979 B，余 60,398 B）；`publish.resources`、`verify-package` 与 `chunks` 白名单同步。
- **安全与资源边界**：`Form.Wrap` 补齐 XSS 消毒；preview/i18n 压缩资产边界消毒；Release 校验和资产沿用 `package.zip.sha256`（`checksum-mode: sidecar`，两空格 sidecar）。
- **共享底座与 CI（Wave 1b）**：同步 lv-kit vault 60min/内容哈希、compass 迁内存/localStorage ≤50KB、encrypted-notebook fail-closed 投影、`lv-ui` strict:false 修复；原样同步 `scripts/check-redlines.mjs`（未改基线，eslint 忽略）；`check.yml` 显式执行 `pnpm test:ecosystem:reliability`、Node `"24"` 并实跑 redlines/bazaar preflight。
- **本地构建（2026-12-29，Windows，v2026.12.57 发版准备）**：`package.zip` 3386756 B / SHA-256 `96600673faa7f580572c62d60065d867d09bd88ce2e97fea1f7b303819603fe6`；`dist/index.js` 833132 B（gzip 275581 B，棘轮 335979 B 余 60398 B）、`dist/index.css` 217040 B、`dist/chunks/libs.js` 83666 B、`dist/chunks/analysis.js` 370278 B、`dist/chunks/practice.js` 1098443 B、`dist/kernel.js` 37519 B；`check:bundle` PASS；`verify:package` PASS；全量 `pnpm test` 2703 passed；`node scripts/check-redlines.mjs` exit 0；`pnpm test:ecosystem:reliability` 81/81。
- **发布回执**：v2026.12.57 已发布 GitHub Release（Release id 502148853，published 2026-12-29T09:29:00Z；tag CI Linux 实测 `package.zip` 3386756 B / SHA-256 `485e751b25a3d00c79e042e1bf14143c80c59d032dd6a54e98ef6e5e3583e2c6`；本地 Windows 快照 3386756 B / SHA-256 `96600673faa7f580572c62d60065d867d09bd88ce2e97fea1f7b303819603fe6` 字节数相同、散列不同，以 Release 为准；`package.zip.sha256` 78 B / asset digest `ce5ccebb5dff83f204d34a0c18c6fb85ee2fbe4fe7931d58f3026ea6b28bb109`，已按 Release 实际资产回写并作为统一校验和资产）。
- **测试与验证**：`pnpm check`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、全量 `pnpm test`（2,703 passed）、`pnpm test:ecosystem:reliability` 81/81、`node scripts/check-redlines.mjs` exit 0、`bazaar-release-preflight --tag v2026.12.57` 与 `release.py bazaar-check --version 2026.12.57` 结果见 `docs/CURRENT-STATUS.md`；本地构建/门禁实测在发版记录回填，发布资产以 `v2026.12.57` tag CI Release 为准。


## 2026.12.56 - 2026-12-29

### 用户可读摘要 · 2026.12.56 · 数学题干泄漏精准豁免、主包分析分包瘦身与核心解析修正

> 本版为 2026.12.56 统一发版之考试仓：修复 K12 数学题干泄漏启发式误杀（101 → 0），统一 importer 校验与 QuestionQualityGate 对纯数学/公式/数值符号表达式及比较题的精准豁免，同时严格保留中文正文答案泄题拦截；修复混合挖空答案错序、掩码占位符碰撞与 Markdown 表格转义哨兵碰撞；修正无障碍对比度与 palette 可访问名称；并将低频分析与导入导出纯函数拆入独立 `analysis` 懒分包，主包 gzip 从 334,837 B 降至 275,514 B（−59,323 B；PR #88 拆出后为 275,225 B）。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **B-EXAM-01 数学题干泄漏精准豁免（PR #89）**：新增 `src/core/stemLeak.ts` 的 `hasStemAnswerLeak`，`src/importer/validator.ts` 与 `src/core/questionQualityGate.ts` L2 共用；纯数学/公式/数值/符号表达式（`y=3x²`、`8.6×10⁵`、`3(x + y)`、`6.35`、坐标、带单位数值、不等式等）、命题条件/结论引用、题干含独立非答案子串干扰项的比较题、强数学记号题干中的短中文数学术语精准豁免；中文正文泄题（含带数字正文、几何题干长中文正文、干扰项仅为答案子串）一律保留拦截。真实 K12 数学 14,395 题隔离复跑：修前 `ok 14,274 / errors 121 / 题干泄漏 101` → 修后 `ok 14,375 / errors 20 / 题干泄漏 0`，剩余 20 个非泄漏错误逐项与修前一致（选项重复 2、解析矛盾 14、缺配图 3、禁用选项 1），零退化；新增 `tests/stemLeakMath.test.ts` 3 项。
- **F8/F9/F10 与 AXE-EXAM-01（PR #89）**：混合挖空改用候选收集 + 按文本位置单次扫描，`answers` / `spec.blanks` 与原文左→右一致；挖空掩码前缀按原文动态避让，`` `code` ==ans== @@CLOZEMASK_0@@ `` 字面量不被吞改；Markdown 表格分列移除固定 `@@ESCAPED_TABLE_PIPE@@` / `@@ESCAPED_TABLE_SLASH@@` 哨兵改无哨兵状态机（字面量保留、奇数反斜杠邻 `|` 转义消费 1 个、偶数作分隔符、`@@DOCMASK_*` 同步避让）；`.lv-onboard-no` / `.lv-quick-create` / `.lv-rail-btn.on` 等改用 `--lv-accent-deep` 达对比度门槛，三处 palette 按钮移除错配 `aria-label` 由可见文字提供名称；新增 `tests/wave1256ExamFixes.test.ts` 10 项并更新两处旧挖空顺序断言。
- **analysis 懒分包瘦身（PR #88）**：新增独立 0-require 非 CSS 懒分包 `chunks/analysis.js`（370,278 B / gzip 131,709 B），迁出 readinessRadar / adaptiveMockAssembler / knowledgeGraphPath / siyuanDocImporter / itemAnalysis / paperSnapshot / milestones / formatExporter / examPresets / paperAudit / excerptCard / weakSpot / report / mathDiagram；PR #88 拆出后主包 gzip 334,837 → 275,225 B（−59,612 B），合入后续修复后最终 275,514 B（−59,323 B）；`publish.resources` 与 `verify-package` 白名单同步。
- **测试与验证**：`pnpm check`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm test`（含 `tests/prereleaseAuditExam.test.ts`）、`pnpm test:ecosystem:reliability` 与集市 `bazaar-release-preflight --tag v2026.12.56`（`BAZAAR_PREFLIGHT_OK`）通过；预算 JSON 未改。
- **本地构建（2026-12-29，Windows）**：`package.zip` 3757436 B / SHA-256 `b2efcc94e6194b6e826d3e4078a8b242750ab5eba74af300634f42c413310c9d`（`package.zip.sha256` 已按本地构建回填 `<hex>  package.zip`；Release 实际资产以 tag CI 为准并回写；Release 校验和资产沿用 `SHA256SUMS`）；`dist/index.js` 832842 B（gzip 275514 B，棘轮 335,979 B 余 60,465 B，hard 336,000 B 余 60,486 B）、`dist/index.css` 217040 B、`dist/chunks/analysis.js` 370278 B（gzip 131709 B）、`dist/chunks/practice.js` 1181800 B（1,270,000 B 上限余 88,200 B）、`dist/kernel.js` 37519 B、`dist/plugin.json` 3657 B（version 2026.12.56）；`check:bundle` PASS（275514 ≤ 335,979）。
- **发布回执**：v2026.12.56 已发布 GitHub Release（release id 501754848，published 2026-12-29T02:17:04Z，tag CI Linux 实测 `package.zip` 3757436 B / SHA-256 `125bc607456836bab22ea52bbeae06d591ced9ec073e2b061b70127e587ec4ac`；本地 Windows 快照 3757436 B / SHA-256 `b2efcc94e6194b6e826d3e4078a8b242750ab5eba74af300634f42c413310c9d` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `8736730f193d0e6850cbf8bfb63f285a9e5eb0856a7322ec9765f930a3982068`）。
- **发布校验**：Release 校验和资产沿用 `SHA256SUMS`（不是 `package.zip.sha256`），已随 v2026.12.56 Release 发布（78 B，asset digest `8736730f193d0e6850cbf8bfb63f285a9e5eb0856a7322ec9765f930a3982068`）。

## 2026.12.55 - 2026-12-29

### 用户可读摘要 · 2026.12.55 · 分片读取失败可观测、错题行主操作收敛与设置页分区/恢复默认

> 承接 `v2026.12.54`。本版为 2026.12.55 统一发版之考试仓：作答分片读取/对账失败新增可观测字段与非阻断练习页告警（fail-closed 保留损坏分片与冲突副本）；错题行收敛为「重练 + 掌握 + 更多」（桌面浮层 / ≤680px 底部 sheet）；设置弹窗新增 9 组分区标题/跳转胶囊与「恢复默认」共享入口。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **OBS-03 分片读取/对账失败可观测（PR #82）**：`AttemptMigrationReport` / `compactOwnAttemptShards` 新增 `failedShards` 与 `readErrors[{key,phase,message}]`，覆盖 list/load/conflict/readback/remove 静默点并汇总进 `summaryText` / manifest；损坏分片、冲突副本、回读/remove 失败严格 fail-closed 保留；不调用 `noteStorageReadError`（不触发全局只读锁），练习页非阻断折叠告警「有 N 个分片读取失败/需核对」可展开查看明细，成功且无失败时清除；新增 9 项回归测试。
- **A-E-06① 错题行主操作收敛（PR #84）**：错题行主操作保留「重练 + 掌握」，其余操作（打开原题、反思、推闪卡、追踪母题、变式题机、根因溯源、延后、归档等）收敛进「更多」；桌面 fixed 浮层、≤680px 移动 bottom sheet；保留既有回调/禁用态/`wrongBusyId`，Esc/外点关闭并返回焦点，键盘方向键/Home/End 可用。
- **A-E-06② 设置页 9 组分区/跳转/恢复默认（PR #85）**：原生设置弹窗外挂 9 组分区标题行 + 分组跳转胶囊（不搬移原生 `.b3-label`，与设置搜索 #80 的隐藏/CSS/跳转兼容）；顶部 host 内新增「恢复默认」按钮，复用共享 reset helper（确认框、跳过 `aiKey`、默认值回填/保存、失败提示），不改设置 key/默认值/schema；幂等插入，关闭/搜索切换清理正确。
- **测试与验证**：`pnpm check`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm test`（含 `tests/prereleaseAuditExam.test.ts` 与 OBS-03/A-E-06 新回归）与集市 `bazaar-release-preflight --tag v2026.12.55`（`BAZAAR_PREFLIGHT_OK`）通过；预算 JSON 未改。
- **本地构建（2026-12-29）**：`dist/index.js` 1001419 B（gzip 334837 B，棘轮 335,979 B 余 1,142 B，hard 336,000 B 余 1,163 B）、`dist/index.css` 217040 B、`dist/chunks/practice.js` 1,180,930 B（1,270,000 B 上限余 89,070 B）、`package.zip` 3682354 B / SHA-256 `ec7702c5e5b190e82f6cbed09fda724615656cb0e285fbf1b7a600bd3d10af40`（本地快照留档）；仅作本地记录，发行校验以 Release 实际资产为准。
- **发布回执**：v2026.12.55 已发布 GitHub Release（release id 501296823，published 2026-12-28T18:30:23Z，tag CI Linux 实测 `package.zip` 3682354 B / SHA-256 `31ce6d9853df2f0c8b3a8ccc3147f7e18b24470153e25ac073f2fd63d363d2eb`；本地 Windows 快照 3682354 B / SHA-256 `ec7702c5e5b190e82f6cbed09fda724615656cb0e285fbf1b7a600bd3d10af40` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `be1b55e000f21038aab0a744d3d7d914a9e6689fbf4f716cd2729f4e51353a34`）。
- **发布校验**：Release 校验和资产沿用 `SHA256SUMS`（不是 `package.zip.sha256`），已随 v2026.12.55 Release 发布（78 B，asset digest `be1b55e000f21038aab0a744d3d7d914a9e6689fbf4f716cd2729f4e51353a34`）。

## 2026.12.54 - 2026-12-28

### 用户可读摘要 · 2026.12.54 · 设置搜索、跳原笔记暂停秒表、裸中文清零与状态修正

> 承接 `v2026.12.52`（`v2026.12.53` 未发考试仓）。本版为 2026.12.54 统一发版之考试仓：设置弹窗新增全局搜索（25 项 / 9 分组，支持键盘跳转与 1.8s 高亮）；练习中打开原笔记自动暂停单题秒表（全真模考不暂停）；E1–E4 裸中文清零 544→0；修正过期当前状态指针。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **设置搜索（快赢 ④ / PR #80）**：思源原生设置弹窗顶部新增只读搜索条与结果面板，覆盖 25 个设置项 / 9 个分组；支持 `/`、Ctrl/Cmd+K 聚焦，Enter 首命中，上下/Home/End、Esc、清除按钮、结果计数与无结果空态；打开结果滚动定位、聚焦控件并 1.8s 高亮；搜索期间设置正文仅 CSS 隐藏、保持挂载与未保存输入；移动端 44px 触控与 16px 输入。
- **跳原笔记暂停单题秒表（快赢 ① / PR #74）**：练习中查看原笔记时自动暂停单题计时，返回练习后继续；全真模考场景保持计时不暂停。
- **裸中文清零（E1–E4 / PR #76–#79）**：清零五大工作区视图、做题会话与提示弹层、集市/发布/批量栏/完成卡/放映/诊断弹层、bootstrap/分包/服务/共享通知裸中文，门禁口径 544→0；三本词典同步并集至 3290 键，en 零 CJK。
- **状态修正（PR #75）**：修正当前状态过期指针（E-01/E-02/E-03 已发布，A-E-04 于 12.52 交付）。
- **测试与验证**：`pnpm check`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm test`（含 `tests/prereleaseAuditExam.test.ts`）与集市 `bazaar-release-preflight --tag v2026.12.54`（`BAZAAR_PREFLIGHT_OK`）通过；预算 JSON 未改。
- **本地构建（2026-12-28）**：`dist/index.js` 994550 B（gzip 332859 B，棘轮 335,979 B 余 3,120 B，hard 336,000 B 余 3,141 B）、`dist/index.css` 213391 B、`dist/chunks/practice.js` 1,179,357 B（1,270,000 B 上限余 90,643 B）、`package.zip` 3676338 B / SHA-256 `151e6710b774c55ad1149ef84cc0b8c5785817ed4d2b724004d09fe29ef9c07b`（本地快照留档）；仅作本地记录，发行校验以 Release 实际资产为准。
- **发布回执**：v2026.12.54 已发布 GitHub Release（release id 501169684，published 2026-12-28T16:45:15Z，tag CI Linux 实测 `package.zip` 3676338 B / SHA-256 `1e96762f04049cb226eaf8cda0153b8ea6bef4b06d2cfb94773cbae1c4978952`；本地 Windows 快照 3676338 B / SHA-256 `151e6710b774c55ad1149ef84cc0b8c5785817ed4d2b724004d09fe29ef9c07b` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `b22a38fe2033ba0d5a2893aaab9a9bd2973bb0637b408bf7459f89628d593ea7`）。
- **发布校验**：Release 校验和资产沿用 `SHA256SUMS`（不是 `package.zip.sha256`），已随 v2026.12.54 Release 发布（78 B，asset digest `b22a38fe2033ba0d5a2893aaab9a9bd2973bb0637b408bf7459f89628d593ea7`）。

## 2026.12.52 - 2026-12-28

### 用户可读摘要 · 2026.12.52 · 数据恢复事务化、i18n 裸中文再降 277 与依赖升级

> 承接 `v2026.12.51`。本版为 2026.12.52 维护与减债版：A-E-04 `restoreData` 事务化（整包预校验、失败回滚、`versionTooNew` 零写入）；继续清零录题/导入审核/资料/遮挡/题库管理/报告/刷题壳 7 个模块裸中文（821 → 544，-277）；升级 `siyuan` 1.3.0 与开发/CI 依赖。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **A-E-04 数据恢复事务化**：`restoreData` 写入前做整包形状与六类版本预校验；`versionTooNew` 改为整单拒绝返回 false（零写入）；写入前快照旧磁盘值与内存 stores，任一写入失败逆序回滚（attempts 最后写入，失败重置回旧事件快照）；新增 `tests/a-e-04-restore-tx.test.ts` 3 项定向测试。
- **i18n 裸中文再降**：`ManualStudioView`、`ImportReviewPanel`、`MaterialsView`、`OcclusionEditor`、`BankManagerView`、`ReportTab`、`PracticeSessionView` 7 个模块裸中文清零，门禁口径 821 → 544（-277），三本词典同步并集至 2656 键，en 零 CJK。
- **依赖升级**：Dependabot 维护合并——`siyuan` 1.2.9 → 1.3.0、npm minor/patch 21 项、GitHub Actions 3 项。
- **测试与验证**：`pnpm check`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm test`（含 `tests/prereleaseAuditExam.test.ts`）与集市 `bazaar-release-preflight --tag v2026.12.52`（`BAZAAR_PREFLIGHT_OK`）通过；预算 JSON 未改。
- **本地构建（2026-12-28）**：`dist/index.js` 982030 B（gzip 328774 B，棘轮 335,979 B 余 7,205 B，hard 336,000 B 余 7,226 B）、`dist/index.css` 207536 B、`dist/chunks/practice.js` 1,155,969 B（1,270,000 B 上限余 114,031 B）、`package.zip` 3616259 B / SHA-256 `94b71e20d05f16ddec489267f8170dd679cd373ff293e912fd2163fb76e8113d`（本地快照留档）；仅作本地记录，发行校验以 Release 实际资产为准。
- **发布回执**：v2026.12.52 已发布 GitHub Release（release id 500410561，published 2026-12-28T05:46:16Z，tag CI Linux 实测 `package.zip` 3616259 B / SHA-256 `548a5acb998ede89ecf31c82202a3c8e212e0e8be4b62a0e882fe355ab7d5159`；本地 Windows 快照 3616259 B / SHA-256 `94b71e20d05f16ddec489267f8170dd679cd373ff293e912fd2163fb76e8113d` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `b65fcfedd9952e6d3610f8c21b279440d20bc7bfe5d3fc98c4b3e3c2ff1bd029`）。
- **发布校验**：Release 校验和资产沿用 `SHA256SUMS`（不是 `package.zip.sha256`），已随 v2026.12.52 Release 发布（78 B，asset digest `b65fcfedd9952e6d3610f8c21b279440d20bc7bfe5d3fc98c4b3e3c2ff1bd029`）。

## 2026.12.51 - 2026-12-28

### 用户可读摘要 · 2026.12.51 · 移动端体验修复、C2 裸中文清零与共享 lv-kit 加固同步

> 承接 `v2026.12.49`。本版为 2026.12.51 考试仓收口：练习相关视图拆分 `bank-manager`/`recite`/`wrongbook` 懒加载分包并保持 `practice.js ≤ 1,270,000 B`；补齐移动/粗指针自动聚焦守卫、会话头网格与底部安全区修复；C2 审计返修清零模考/集市/导入/组卷四文件裸中文；同步共享 lv-kit 加固投影（PR #10）。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **A2 练习分包**：练习相关视图拆出 `bank-manager`/`recite`/`wrongbook` 三个独立 IIFE 懒加载分包，`practice.js` 保持 ≤ 1,270,000 B 预算约束。
- **移动端体验**：移动/粗指针下弹窗不再自动聚焦输入框；会话头网格与底部安全区收口，390×844 交互走查回归。
- **C2 i18n 与裸中文**：模考/集市/导入/组卷四文件裸中文清零并完成 C2 审计返修，补齐中英文 i18n 键。
- **共享 lv-kit 加固同步**：`lv-kernel-mcp.ts` / `lv-ui.ts` 与 `.lv-kit.lock.json` 同步根仓 PR #10 投影，保留只读内核 MCP `lv_exam` 的加密/关闭本/作用域守卫与 5 个只读 action。
- **测试与验证**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check`（含 `tests/prereleaseAuditExam.test.ts`）与集市 `bazaar-check`（`BAZAAR_GATE_OK`）通过；预算 JSON 未改。
- **本地构建（2026-12-28）**：`dist/index.js` 975200 B、`dist/index.css` 207536 B、`dist/chunks/practice.js` 1133391 B、`package.zip` 3548351 B / SHA-256 `94d9d730a6d01dae277680a65aeacc3cd1657fb7f506d8e28238a229625b2b3c`（本地快照留档；发行校验以 Release 实际资产为准）。
- **发布回执**：v2026.12.51 已发布 GitHub Release（release id 500173189，published 2026-12-28T00:36:56Z，tag CI Linux 实测 `package.zip` 3548351 B / SHA-256 `74b04422d33ca0e08f1504acc9afd94ac5e7d619f40dc38a52090cc24fbc4425`；本地 Windows 快照 3548351 B / SHA-256 `94d9d730a6d01dae277680a65aeacc3cd1657fb7f506d8e28238a229625b2b3c` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `ac70e501b4fe4ffc1a6c6cefd54e92d722af0e29d27e757cd54d03c540ecd0e6`）。
- **发布校验**：Release 校验和资产沿用 `SHA256SUMS`（不是 `package.zip.sha256`），已随 v2026.12.51 Release 发布（78 B，asset digest `ac70e501b4fe4ffc1a6c6cefd54e92d722af0e29d27e757cd54d03c540ecd0e6`）。

## 2026.12.49 - 2026-12-27

### 用户可读摘要 · 2026.12.49 · 只读内核 MCP 正式化 + E-06 跨日阶梯/顽固题托管闪卡 + 裸中文持续清零

> 承接 `v2026.12.48`。本版为 2026.12.49 考试仓功能与安全收口：只读 MCP 能力 `lv_exam` 迁入共享 `lv-kernel-mcp.ts` 运行时并正式提供 5 个只读 action（`list_banks`/`stats`/`search_questions`/`get_question`/`wrong_summary`），全部先过 `lsNotebooks` 加密/关闭本/锁定本与 `banks.json` 作用域守卫，隔离 3.9.1 `/mcp` E2E 29/29 通过；错题本补齐 E-06 跨日阶梯（同一天重复答对不重复晋级、跨本地自然日独立答对才晋级/出库）与顽固错题托管闪卡入口；裸中文门禁 `1,254 → 1,162`。不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **只读内核 MCP（`lv_exam`）**：新增 `src/kernel.ts` 复用共享 `lv-kernel-mcp.ts` 注册能力（无写 action，不重复协议/schema/脱敏样板），`plugin.json` 增 `kernels: ["windows","linux","darwin"]` 且 `publish.resources` 不含 `kernel.js`/`plugin.json`；`build` 增 `build:kernel` 产出根 `kernel.js` 并打入 `package.zip`；`verify-package.mjs`/`check-arch.mjs` 同步白名单与契约；`tests/lv-exam-mcp.test.ts` + `scripts/mcp-poc-e2e.mjs` 隔离 3.9.1 `/mcp` E2E 29/29。
- **加密/关闭本与作用域守卫**：5 个只读 action 每次先 `lsNotebooks`，`closed/encrypted/unlocked/锁定态/缺失本` fail-closed 剔除；`stats`/`search_questions`/`get_question`/`wrong_summary` 严格限定到 `banks.json` 登记且准入的 notebook 范围，SQL 参数转义、分片聚合不越界、错误经 `redactSensitiveText` 脱敏。
- **E-06 跨日阶梯与顽固题托管**：`src/core/eliminationLadder.ts` 新增跨日门禁纯函数与跨日阶梯聚合（`canPromoteLadderOnDay`/`getLadderGateState`/`summarizeCrossDayLadder`/`transitionLadderAttemptOnDay`）；错题本展示「今日可晋级 / 待明日跨日复测 / 同日门禁」状态与筛选、三阶段阶梯看板，并新增顽固错题托管闪卡入口；`tests/e06-crossDay-ladder.test.ts` 覆盖。
- **i18n 与裸中文**：门禁口径裸中文 `1,254 → 1,162`，新增/调整文案同步 `public/i18n/{zh-CN,zh_CN,en}.json`。
- **测试与验证**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-27）**：`dist/index.js` 973078 B（gzip 325190 B，棘轮 335,979 B 余 10,789 B，hard 336,000 B 余 10,810 B）、`dist/index.css` 207272 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`dist/chunks/practice.js` 1,269,181 B（1,270,000 B 上限余 819 B）、`package.zip` 3341912 B / SHA-256 `a3c8e7311c6c125a5fdfae30397d5e685eb31fa5c177c30ae7df38528cd97e7e`（本地快照留档；发行校验以 Release 实际资产为准）
- **发布回执**：v2026.12.49 已发布 GitHub Release（release id 499410761，published 2026-12-27T10:08:48Z，tag CI Linux 实测 `package.zip` 3341912 B / SHA-256 `adbbbd577265f20ed5c212b65d22c484fd8d19b338691cf366b7ed0c8c0bdb20`；本地 Windows 快照 3341912 B / SHA-256 `a3c8e7311c6c125a5fdfae30397d5e685eb31fa5c177c30ae7df38528cd97e7e` 字节数相同、散列不同，以 Release 为准；`SHA256SUMS` 78 B asset digest `b4b20c504c4feaaa6e001228342cfb90a79ce6ca39681c907fccbd402f8f0337`）。

## 2026.12.48 - 2026-12-27

### 用户可读摘要 · 2026.12.48 · 第 0 档收尾小包：共享底座瘦身/实时 getDoc/内核 MCP + 考试 UI 现代化试点

> 承接 `v2026.12.43`。本版为第 0 档收尾小包统一版本（考试仓）：考试 UI 现代化试点收口（双蓝聚拢为 `#2c5580`、清理零引用 `--lv-r54-*` 与回退、苏格拉底/变式弹窗移除冗余 `!important` 并统一语义 token 与 0.18s 动效）；同步 lv-kit 2026.12.48 共享底座（`lv-notice-kit.ts` 无损瘦身至 185,051 B、动态 `getDoc()`、`lv-kernel-mcp.ts` 内核 MCP capability 封装）。不改题目/题库行为、用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **考试 UI 现代化试点**：双蓝收口为 `#2c5580`、清理零引用 `--lv-r54-*` 与回退；苏格拉底/变式弹窗去回退与冗余 `!important`，统一语义 token 与 0.18s 动效。
- **共享底座同步**：同步 lv-kit 2026.12.48（`lv-notice-kit.ts` 瘦身 + 动态 `getDoc()` 根治陈旧 `document` 引用；新增 `lv-kernel-mcp.ts` 内核 MCP capability 统一封装并兼容 8 仓 TS5/TS7）。
- **测试与验证**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-27）**：`dist/index.js` 972799 B（gzip 325123 B，棘轮 335,979 B 余 10,856 B，hard 336,000 B 余 10,877 B）、`dist/index.css` 207272 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`package.zip` 3316973 B / SHA-256 `6ba1d734611a0e80fac508ecf9d2d6bf964f5e543e24b121bfb755eeccca23ea`（`package.zip.sha256` 已按本地构建回填）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。
- **发布回执**：v2026.12.48 已由 tag CI 发布 GitHub Release（release id 499214876，published 2026-12-27T05:33:28Z）；Linux CI 构建 `package.zip` 3316973 B / SHA-256 `f4271041f9c66410b3cadfa70a10130ecaf20604e512da8a326b48f3ae60ce84`（本地 Windows 快照 3316973 B / SHA-256 `6ba1d734611a0e80fac508ecf9d2d6bf964f5e543e24b121bfb755eeccca23ea`，字节数相同、散列不同，以 Release 实际资产为准）；`package.zip.sha256` 已按 Release 实际资产回写（Release 另附 `SHA256SUMS` 校验资产 78 B / asset digest `c9c3c1435b77d01635cb195bd52166817fe3a60d0f5d2a9a3f788d2abb2e94c6`）。

## 2026.12.43 - 2026-12-25

### 用户可读摘要 · 2026.12.43 · 第一波核心流程打磨：组卷就地换题/行内分值/曝光警告与试卷快照、统一近似重复策略、A–J 选项上限

> 承接 `v2026.12.42`。本版为 2026.12.43 第一波核心流程打磨（考试仓）：组卷工坊支持就地「换一题」（同题型/知识点/难度）、行内改分值、卷内重复与最近练过曝光警告、保存试卷快照（复用 `core/paperSnapshot`）；Manual/Import/AI Studio 统一近似重复检查（题干相似度 ≥0.78，跳过/覆盖/共存）并把选项上限对齐 A–J（最多 10 项，>10 才报异常）；同步 lv-kit 2026.12.43 共享底座；不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **组卷工坊微调**：新增纯函数 `src/core/paperAssembleKit.ts`（同题型→优先同知识点→难度最接近换题、分值 0.5–100 归一化、卷内重复+最近练过警告、复用 `createPaperSnapshot` 构建/持久化快照与曝光记录）；`PaperAssembleModal.svelte` 新增可选 `candidates`/`recentQuestionIds` props、换一题/行内分值输入/重复与曝光警告 chip/底部「保存试卷快照」按钮；`PracticeTab.svelte`、`MockTab.svelte`、`BrowseStudioView.svelte` 传入完整题池。
- **统一近似重复策略**：新增 `src/core/questionDedup.ts`（`findNearDuplicate`/`findNearDuplicates` 复用 `computeStemSimilarity`，阈值 0.78；`MAX_CHOICE_OPTIONS=10`）；Manual 警告区新增共存/跳过/覆盖策略 chips 并按策略保存（覆盖调用 `app.updateQuestionContent`）；Import 新增 `applyNearDuplicatePolicy` 统一处置（共存警告/跳过计入 duplicates/覆盖写入 `report.updates` 复用更新链路）；AI Studio 新增 `aiDupStrategy`/`aiNearDupeCount`，逐题与批量入库按策略跳过/覆盖/共存；`ImportReviewPanel` 增近似重复 chip。
- **选项上限对齐 A–J**：`ImportReviewPanel.svelte` 与 `questionLinter.ts` 将 >4/>6 选项误报放宽为 >10（A–J 最多 10 项，>10 才报 `TOO_MANY_OPTIONS` 并归档裁切）；5–10 项选择题不再被判异常。
- **共享底座同步**：同步 lv-kit 2026.12.43（块助手回退菜单显式报错/批量打卡/列表项可撤销移动/Mermaid 内置弹层/加密本准入收紧等）。
- **测试与验证**：新增 `tests/topic180-w1-exam.spec.ts`；`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **i18n 清零**：根门禁 `check-i18n-stop-gain` 计数的 28 处新增裸中文（Manual/Import/AI 近似重复策略与组卷微调提示/标签/按钮）改入 `public/i18n` 语言包（zh-CN/en/zh_CN 同步 +32 键至 1948 键），并给 `PaperAssembleModal` 补齐 `t` prop 由各宿主传入；0 新增。
- **本地构建（2026-12-25）**：`dist/index.js` 975740 B（gzip 325073 B，棘轮 335,979 B 余 10,906 B，hard 336,000 B 余 10,927 B）、`dist/index.css` 208482 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`package.zip` 3317951 B / SHA-256 `48484241ff91c9dbe2837cb1c674ee4384db885f8f4deda570bb34cf6cbe6652`（本地快照留档）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。
- **发布回执**：v2026.12.43 已由 tag CI 发布 GitHub Release（release id 496886220，published 2026-12-25T03:26:23Z）；Linux CI 构建 `package.zip` 3317951 B / SHA-256 `4a357185b1ca4076b21f042668590c8a8910d6bad83a3f179c3be1ab776bb445`（本地 Windows 快照 3317951 B / SHA-256 `48484241ff91c9dbe2837cb1c674ee4384db885f8f4deda570bb34cf6cbe6652`，字节数相同、散列不同，以 Release 实际资产为准）；`package.zip.sha256` 已按 Release 实际资产回写（Release 另附 `SHA256SUMS` 校验资产 78 B / asset digest `548835729abe1cefa6bd797237ebb4bfb903802a3da5284bf5b449d4996994e2`）。

## 2026.12.42 - 2026-12-25

### 用户可读摘要 · 2026.12.42 · 维护补丁（8 仓统一版本同步，无功能改动）

> 承接 `v2026.12.41`。本版为 8 仓统一发布的 2026.12.42 维护补丁：修正发版后 CI 兼容/文档门禁并做维护性版本同步；考试仓无功能改动，仅同步版本号、README/CHANGELOG 与 docs 当前基线及构建/门禁记录；不改题目/题库行为、用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **维护性版本同步**：`package.json` / `plugin.json` / `src/libs/const.ts` 的 `PLUGIN_VERSION` / `src/libs/chunk-loader.ts` 版本兜底 → `2026.12.42`；README 双语当前版本/更新要点同步并把 v2026.12.41 归档到历史摘要；`tests/topic174-exam-ux.test.ts`、`tests/topic179-budget-slim.test.ts` 版本字面量同步；`docs/CURRENT-STATUS.md` 更新 12.42 候选状态与本地构建行。
- **门禁与验证**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-25）**：`dist/index.js` 975420 B（gzip 324961 B，棘轮 335,979 B 余 11,018 B，hard 336,000 B 余 11,039 B）、`dist/index.css` 208482 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`package.zip` 3302162 B / SHA-256 `8d9a17ffeca33e6ba1fea1bf17399efe598b47e2fdb34c937b14675e4446c990`（本地快照留档）。
- **发布回执**：v2026.12.42 已由 tag CI 发布 GitHub Release（release id 496755000，published 2026-12-25T00:20:53Z）；Linux CI 构建 `package.zip` 3302162 B / SHA-256 `c62432e1070bc46a021e31bfe0eb34becb323b821812a90e7f93977c1479f4f7`（本地 Windows 快照 3302162 B / SHA-256 `8d9a17ffeca33e6ba1fea1bf17399efe598b47e2fdb34c937b14675e4446c990`，字节数相同、散列不同，以 Release 实际资产为准）；`package.zip.sha256` 已按 Release 实际资产回写（Release 另附 `SHA256SUMS` 校验资产 78 B / asset digest `bf3e91eef41ac0f2fe6b8b28ece4c342d0788003312f9eb16491af0f44c28801`）。

## 2026.12.41 - 2026-12-25

### 用户可读摘要 · 2026.12.41 · 预算瘦身前置：示例题库种子迁入 samples 懒加载分包 + 分包门禁清单与失败重试测试

> 承接 `v2026.12.40`。本版为 12.41 Wave1 预算瘦身（考试仓）：6 类示例题库种子数据从主包迁入独立懒加载分包 `chunks/samples.js`，主包 raw 998,786→975,420 B / gzip 335,758→324,961 B（ratchet 335,979 B 余 11,018 B；目标 ≤331,500 达成）；同步补齐 samples 分包门禁清单与生产懒加载失败重试回归测试；不改题目/题库行为、用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **预算瘦身（示例题库分包）**：general/cantonese/english/qualification/k12/higher 六类种子数据迁入新 IIFE 分包 `chunks/samples.js`（raw 28,939 B / gzip 13,603 B）；`BankDomainService.writeSampleBank` 生产走 `loadChunk("samples")`，dev/test 保持进程内动态 import；`practice.js` 保持 ≤1,270,000 B 旧门禁。
- **分包登记与门禁**：`vite.config.ts` ALLOWED_CHUNKS/alias、`package.json` `build:chunks`、`plugin.json` `publish.resources`、`src/libs/chunk-loader.ts` ChunkName 登记 `samples`；`scripts/verify-package.mjs` requiredChunks 与 `tests/v4-slim-exam-chunks.test.ts` 必含列表补 `chunks/samples.js`。
- **测试**：新增 samples 模块注册/六类非空题目与 `loadChunk("samples")` 失败清 pending/占位节点→二次重试成功行为测试；旧测试未放宽。
- **验证口径**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-25）**：`dist/index.js` 975420 B（gzip 324961 B，棘轮 335,979 B 余 11,018 B，hard 336,000 B 余 11,039 B）、`dist/index.css` 208482 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`package.zip` 3302648 B / SHA-256 `727a309332aee384effa8b6982e1842e9b3baff5c2337bffd52299a610a8bb3b`（本地快照留档）。
- **发布回执**：v2026.12.41 已由 tag CI 发布 GitHub Release（release id 496459445，published 2026-12-24T18:12:14Z）；Linux CI 构建 `package.zip` 3302644 B / SHA-256 `f6a9f07336bdb3c79828109a69ac8df9c78b2fc5ff6c287b49a1e44cc2348cea`（本地 Windows 快照 3302648 B / SHA-256 `727a309332aee384effa8b6982e1842e9b3baff5c2337bffd52299a610a8bb3b`，差 4 B、散列不同，以 Release 实际资产为准）；`package.zip.sha256` 已按 Release 实际资产回写（Release 另附 `SHA256SUMS` 校验资产 78 B / asset digest `64a59a8e87cfd393b8bd70558f6542e1199426f94740823b8c291639393ee448`）。

## 2026.12.40 - 2026-12-24

### 用户可读摘要 · 2026.12.40 · 全插件 UI 细节优化专项：考试桥接结构化字段、报告热力图无障碍、题库移动卡片、快捷键焦点陷阱与 i18n 收尾

> 承接 `v2026.12.39`。本版为 2026.12.40 全插件 UI 细节优化专项之考试仓 P0/P1/P2：考试→闪卡桥透传单选/多选/判断/填空结构化字段防退化；报告中心热力图补月份/星期轴、图例、roving 键盘与数据表；题库管理清单在 ≤680px 改两行卡片；快捷键帮助接入焦点陷阱；题行查看箭头可键盘聚焦/粗指针常显；次要界面 i18n 与移动输入字号收口；不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **考试→闪卡结构化桥接（P0）**：`examCardPush.ts` 生成 single/multiple/judge/fill 结构化字段，`pushExamCardSafely` 复用 `callBridgeOutcome` 透传并保留无解析零拷贝路径；`cardBridgeService.ts` 的 `convertToCards` 改走结构化推送，避免再生成旧版退化卡。
- **报告热力图无障碍（P1）**：ReportTab 热力图按周列流式 grid，补月份轴、星期轴、图例与摘要；371 个格改单停靠点 roving tabindex（方向键/Home/End 浏览），新增可展开数据表（`<table>`）与 aria-live 明细条；原“时序周期/第 N 次”等文案接 i18n。
- **题库移动卡片（P1）**：BankManagerView 清单在 `@container lv-exam (max-width:680px)` 改为两行卡片（置顶/名称/操作 + 分类/总题数/待复习/错题标签），移除 580px 强制宽；工具栏/搜索/排序/视图/空态文案 i18n。
- **快捷键帮助与行聚焦（P1）**：ShortcutsHelpModal 接入 `createFocusTrap`（Tab 循环、背景 `tabindex=-1 aria-hidden`、关闭归还焦点与卸载释放）；题行查看箭头补 `:focus-within`/`:focus-visible` 与 `hover:none`/粗指针常显，行支持键盘焦点。
- **i18n 与输入字号收尾（P2）**：MaterialsView 使用说明、ReportTab 表头、Marketplace 搜索 placeholder 去 emoji 并双语对齐；PaperAssembleModal / ImportReviewPanel 去掉内联 12px 固定字号，移动端走全局 16px token。
- **验证口径**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-24）**：`dist/index.js` 998786 B（gzip 335758 B，棘轮 335,979 B 余 221 B，hard 336,000 B 余 242 B）、`dist/index.css` 208482 B、`package.zip` 3299853 B / SHA-256 `515df66bc6f917c9e5330c6a55a3f533f74d1c11d72f5f92ca46cc1a8688a6e7`（`package.zip.sha256` 已按本地构建回填）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。

## 2026.12.39 - 2026-12-24

### 用户可读摘要 · 2026.12.39 · 草稿纸防误清与可撤销、AI 确认/草稿纸文案 i18n、外嵌 widget 真实统计桥、快捷键与对话框契约收口

> 承接 `v2026.12.38`。本版为考试仓草稿纸、外嵌 widget、快捷键与对话框契约体验修复（不涉及共享底座代码变更）；不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **草稿纸防误清与撤销**：文本/手绘草图非空时清空前先确认并可一键撤销；确认前不写本地存储、空内容直接清空；确认后切换题目/切换模式不再误恢复旧草稿；手绘及相关操作文案接入中英 i18n（EX-UX-04）。
- **AI 批量入库确认 i18n**：含警告题批量入库确认框的标题、正文、确认与取消文案迁入中英词条（EX-UX-12）。
- **外嵌 widget 去假数据 + 真实桥接**：未连接显示「未连接/—」，不再展示假连胜/题量；`postMessage` 统一类型并校验来源/iframe，宿主仅回真实统计，支持打开练习/模考/报告/入口；字号、触控热区与深浅对比度达标（EX-UX-06）。
- **快捷键帮助与对话框契约**：`?` 可关闭快捷键帮助并修正键位优先级/≥7 选项例外说明；输入对话框补齐焦点、Esc 关闭与 `lvSurfaceStack`，去除重复 `id="confirmDialogConfirmBtn"`（EX-UX-03）。
- **验证口径**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-24）**：`dist/index.js` 998045 B（gzip 335534 B，棘轮 335,979 B 余 445 B，hard 336,000 B 余 466 B）、`dist/index.css` 207240 B、`package.zip` 3292605 B / SHA-256 `f7f3d522810cdc34c69c3b772325bf4cf4acab7585ca20f45eee9b9cf5b90681`（`package.zip.sha256` 已按本地构建回填）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。

## 2026.12.38 - 2026-12-24

### 用户可读摘要 · 2026.12.38 · 含警告题入库降级与二次确认、答题区键盘放行与首页折叠自适应

> 承接 `v2026.12.37`。本版为考试仓 AI 出题审核与答题/首页交互体验修复，不涉及共享底座代码变更；不改用户 Markdown、数据模型与预算 JSON（`bundle-budget.json` 未改）。

- **AI 出题审核与入库确认**：0 确认且含警告题时降级为「入库全部」并高亮「批量确认无警告」；含警告题入库前二次确认，取消时零写入；删除重复队列标题（EX-P0-1）。
- **答题区键盘放行**：按钮、链接、选项、菜单等原生交互元素在答题区放行 Enter/Space，题面非交互区仍可按 Enter 提交（EX-UX-02）。
- **首页详情折叠自适应**：首页详情折叠改由容器宽度驱动，桌面分屏/窄屏不再错位（EX-UX-05）。
- **验证口径**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-24）**：`dist/index.js` 999281 B（gzip 335812 B，棘轮 335,979 B 余 167 B，hard 336,000 B 余 188 B）、`dist/index.css` 206555 B、`package.zip` 3288634 B / SHA-256 `6fd05001a808dc08be85a26d711374226fcf7dcef0c7a3c8f262744d18387478`（`package.zip.sha256` 已按本地构建回填）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。

## 2026.12.37 - 2026-12-23

### 用户可读摘要 · 2026.12.37 · 共享底座 AI 安全加固、legacy 清零、确认框焦点恢复修复与发布工作流收口（八仓统一发版）

> 承接 `v2026.12.36`。本版同步小驴共享底座 AI 安全修复（P2-4/P2-5/P2-6/P2-7）、8 个 legacy 分包 TypeScript 重建清零、B-01 速记安全加固与 shared focus-trap 修复；考试仓同时包含 `src/libs/dialog.ts` 确认框延迟焦点恢复定时器 teardown 修复（调度时捕获 `document`，teardown 后不再抛 `ReferenceError` 抖动）；8 仓 `release.yml` 切换组织 `reusable-plugin-release` 模板；不改产品行为、用户 Markdown、数据模型与预算 JSON。

- **AI 安全修复**：所有显式/共享 API Key 一律必须通过已授权 source 白名单（移除私有 Key 绕过）；模型原始响应不再进入错误文案，错误脱敏 Bearer/sk-/手机号/邮箱/身份证/URL query；AI 等待浮层每实例唯一 id、只清自身栈层，支持初始焦点/Tab 焦点陷阱/关闭恢复焦点。
- **WP-11 legacy 清零**：8 个 legacy 分包全部由 TypeScript 重建——`lv-kit-ai-hub`（含 P2-6/P2-7）、`lv-kit-compass-settings`、`lv-kit-compass-dock`、`lv-kit-compass` 主包（对齐 B-02 toast 只隐藏不代点 + 修复 C-08 51 处多余右括号恢复边框/背景/阴影）；`public/lv-kit-*.js` 与 `.lv-kit.lock.json` 同步，`legacyPatches: []`。
- **B-01 capture 安全修复与 focus-trap**：`lv-kit-capture` 的 title/data-doc-id 统一 HTML 转义，上传扩展名白名单清洗防路径穿越（57,406 B）；`mountPortalOverlay` 用 `parentNode` 判重避免重复挂载（ai-hub 91,504 B）。
- **确认框焦点恢复定时器修复**：`src/libs/dialog.ts` 延迟焦点恢复在调度时捕获 `document`，关闭/teardown 后不再访问失效节点或抛 `ReferenceError`；对应回归用例改用 opener 断言实际聚焦（保留 lint 清洁）。
- **发布工作流与发版门禁**：8 仓 `release.yml` 切换 `reusable-plugin-release` 模板并完成 dry-run 验证；Linux 预检 Node 24 对齐；本仓保留 `check.yml`；不改预算 JSON/基线。
- **验证口径**：`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见 `docs/CURRENT-STATUS.md`（本地构建实测值已回填）。
- **本地构建（2026-12-23）**：`dist/index.js` 999281 B（gzip 335812 B，棘轮 335,979 B 余 167 B，hard 336,000 B 余 188 B）、`dist/index.css` 206555 B、`package.zip` 3288002 B / SHA-256 `e655a9573de02f771fbf829f6a04260be4a2568d761ab094bdff6f9d2b08a401`（`package.zip.sha256` 已按本地构建回填）；仅作本地记录，发行校验以 tag 后 CI Release 实际资产为准。

## 2026.12.36 - 2026-12-22

### 用户可读摘要 · 2026.12.36 · 共享底座批次 0 安全热修与发布门禁收口（八仓统一发版）

> 承接 `v2026.12.35`。本版同步小驴共享底座批次 0 安全热修与发布门禁修复，覆盖 vault/对账/块助手/AI 隐私/通知静默留档；不改产品行为、用户 Markdown、数据模型与预算 JSON。

- **共享底座批次 0**：vault 兼容 2026↔2027 跨年联合备份，分片读错 fail-closed 且坏行隔离 quarantine，确认框 fail-closed；对账日志目录空壳清理去掉 300 篇截断、≤250 分批核验、删除前逐篇严格空壳复验、SQL 异常 fail-closed；块助手 3.9 加密本写入 fail-closed/只读保护/属性保留/排版回滚；罗盘确认/输入框 z-index fallback 1350、Enter 仅输入/确认提交。
- **AI 隐私与通知**：AI 官方 ID 精确白名单、缓存源隔离、secret 写入 fail-closed、Tier2 Key allowedHosts 绑定、URL/私网/重定向/路径穿越校验、公共池 expectedOrigin 实际外发绑定；思源官方/第三方 `#message` 右上角 snackbar 保留原样显示，小驴通知中心静默归档，error/升级未读保留；第三方提醒弹窗仅在回执可见时收拢。
- **发版门禁与版本**：release-gate 按 files-schema hardBytes/棘轮校验小驴常用主包预算；`package.json`、`plugin.json`、版本常量、README 与 CHANGELOG 统一升级 `2026.12.36`；`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm verify:package`、`pnpm release:check` 结果见发版记录；本地构建实测值见 `docs/CURRENT-STATUS.md`。

## 2026.12.35 - 2026-12-22

### 用户可读摘要 · 2026.12.35 · 集市版本号修正与发版兼容修复（单仓补发）

> 承接 `v2026.12.34` 的单仓补发版本（仅小驴考试）。本版改用思源集市认可的合法三段语义化版本号 `2026.12.35`，并包含发版 CI 的 lint 与测试兼容修复；不改变产品行为与用户 Markdown。

- **版本号修正**：发布版本统一为 `2026.12.35`（合法三段语义化版本，严格高于集市已上架版本 `2026.12.33`），并纳入发布前思源集市规则硬门禁（CI `be63691`）。
- **CI lint 修复**：`src/kernel/client.ts` 移除无用初值赋值，测试文件修正 2 处 ESLint 告警（正则空格写法、未使用变量），运行逻辑不变。
- **测试稳定性**：确认框焦点恢复用例改为同义轮询等待（≤500ms，仍硬断言焦点回到目标），避免高负载下时序抖动。
- **验证**：版本统一 `2026.12.35`；`pnpm run lint`、`pnpm run guard`、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.34 - 2026-12-21

### 用户可读摘要 · 2026.12.34 · 收口版：交互信任、对比度/触控/减弱动效与超时隔离加固

> 承接 `v2026.12.33`。本版为 12.34 收口版（考试仓）：放弃练习/背诵必须先二次确认，确认框与触控热区统一达标 44×44 并恢复 Esc 关闭焦点；浅色主题蓝/琥珀文本与题库画像对比度达标，粗指针下 44px 命中区只作用于真实交互控件，减弱动效模式覆盖 trace 浮层；超时竞争与单坏块隔离加固。不改用户 Markdown。

- **放弃确认**：放弃练习 / 放弃背诵先弹出二次确认框（取消不清空会话/背诵进度，确认才清理）；放弃背诵失败不再静默，续背诵与放弃按钮补 busy 门禁防重复触发。
- **触控与焦点**：确认框动作按钮在窄屏/粗指针下均 ≥44×44，并补齐命名触控工具类与粗指针 44px 覆盖（只命中真实交互 chip，不误伤静态标签）；Esc 关闭确认框后焦点回到打开按钮，进度保留。
- **对比度与动效**：浅色场景蓝色/琥珀色文本及题库画像文字色对比度达标；`prefers-reduced-motion` 纳入 trace-overlay 并保留 opacity 淡入。
- **超时与坏块隔离**：超时落败 rejection 静默处理，单坏块隔离不阻断其它题目与流程；相关定向契约测试补强。
- **验证**：版本统一 `2026.12.34`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.33 - 2026-12-20

### 用户可读摘要 · 2026.12.33 · 移动端空间与密度规范 v1（第二批 · 题库管理）

> 承接 `v2026.12.32`。本版完成孙堃移动端密度专项 v1 第二批（考试 · 题库管理）：在 `@media (max-width:640px)` 内收紧页头、工具区与题库卡片，分类胶囊改单行横滚 + 右缘渐隐，排序与视图切换同行并补齐 44px 命中区；所有可点控件保持 ≥44×44 热区、字号 ≥12px，桌面 1440×900 像素一致。不改用户 Markdown。

- **页头**：kicker/标题/摘要收紧、副标题单行省略；CTA 三列等分 + 刷新 44×44 同行（页头 149→110px）。
- **工具区**：搜索 44px、分类胶囊单行横滚（视觉 34 / 热区 44、gap 10、右缘渐隐）、排序下拉 44px、网格/清单视图按钮 30px 视觉 + 44px 热区同行（工具栏 175→148px）。
- **题库卡片**：padding 8/10、gap 6；统计三格 44px；底栏 36px，进入/更多按钮视觉 34 + 44px 热区，置顶按钮 28×28 + 44×44 伪元素；示例摘要 44px（首卡 211→154px，390 首屏完整可见卡 1→2）。
- **验证**：390×844 命中矩阵 25/25 全过（9 点/控件）；1440×900 Before/After 截图 SHA-256 完全一致；深色、320×568、130% 字号 `overflowX=0`；版本统一 `2026.12.33`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.32 - 2026-12-20

### 用户可读摘要 · 2026.12.32 · KIT P1 共享底座收口：生命周期、AI 去向闸门与安全/体验统一

> 承接 `v2026.12.31`。本版完成共享层 KIT P1 与补充小批（KIT-01/06/13/07-08 阶段1/09/10/11/04/05）：顶栏收敛与恢复、AI 路由策略拒绝降级不中断与 source 感知、bridge 循环/重入防护与 caller-proof 懒重试、统一 secret-host 单写入口与默认拒绝闸门、流式 reader try/finally 释放、router/gate/ui-prefs/notice 显式 owner 生命周期与跨 bundle 恢复、snackbar 先投递后隐藏、外部弹窗默认关闭与压缩块只隐藏不代点；本仓将 KIT-10/11 接线移入 bootstrap 以守住 `index.ts` 400 行门面预算。不改用户 Markdown。

- **KIT-01 顶栏收敛**：精确 8 插件白名单与关闭/最后 owner 恢复；返工补 restore 保真、外部基线刷新与未接管保护。
- **KIT-06 / KIT-13**：AI 路由策略拒绝降级不中断与 source 感知 isConfigured；bridge 循环/重入防护、结构化打卡 outcome、caller-proof 懒重试、跨包活动链 hop/cycle 生效与管家 contact-picker 显式 allowConcurrent。
- **KIT-07/08 阶段1**：统一 secret-host 单写入口、gate 默认拒绝；router/notice 接入、AI 去向预检补 source、notice shell 默认拒绝、Web Locks 超时仅限取锁与迁移失败告警、ai-hub 12px 对齐。
- **KIT-09**：流式 reader try/finally 释放、仅 404/405 回退与移除死 User-Agent。
- **KIT-10/11**：router/gate/ui-prefs 显式 install 生命周期与全局别名可恢复；notice 监听与导入期副作用随 owner 生命周期启停并可重载；返工修 notice 兼容路径无永久 owner、跨 bundle 恢复与 gate/hub 组合清理；本仓 KIT-10/11 接线移入 `bootstrap/ecosystemBridge.ts`（`installSharedKitRuntimes`，`index.ts` 390 行）。
- **KIT-04 / KIT-05**：原生 snackbar 先投递后隐藏（post receipt）与升级文案收窄；外部弹窗收拢默认关闭、压缩块只隐藏不代点与可恢复。
- **门禁/体积**：按批准落盘 KIT P1 与返工后的 bundle 基线上调（`bundle-budget.json`：`ratchetBaselineBytes=329392`、`hardMaxBytes=336000`）；KIT P1 CI 收口含 `lv-secret-host` 静态导入、错误文案门禁与体积门禁。
- **验证**：版本统一 `2026.12.32`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.31 - 2026-12-20

### 用户可读摘要 · 2026.12.31 · P1 快修：KIT-02 无损脱敏、EX-01/03/02 批量导入与回滚

> 承接 `v2026.12.30`。本版为代码审查 P0/P1 快修批次（考试仓）：同步共享层 KIT-02 快照/DR 脱敏无损化（不再误伤普通文本与字段）；批量插块回滚原子化（EX-01，删除失败中止重插并上报部分状态、已确认映射增量回调/随错误保留）；OpenAI 200 非 JSON 响应转为可读错误（EX-03）；导入提交消除逐题 N+1 `setExamAttrs` 与 `pending` O(n²)（EX-02，元数据含 `exam-source-id` 随题块 IAL 一次写入）。不改用户 Markdown。

- **KIT-02 无损脱敏**：快照/DR 脱敏不再误伤普通文本与字段名，保持既有无损语义（共享 kit 8 仓同哈希）。
- **EX-01 回滚原子化**：`appendQuestions` 降级前删除异常块；删除失败立即中止逐题重插并抛 `AppendQuestionsError`（`partial` 携带已确认映射/已删/剩余块）；逐题重插失败保留已成功映射（`onWritten` 回调 + `partial.written`）；`removeBlock` 对非零 code 抛错。
- **EX-03 非 JSON 响应**：OpenAI 通道 200 但非 JSON（网关 HTML/代理页）返回可读错误摘要（含状态码与 ≤200 字符裁剪），不再抛裸 `SyntaxError`。
- **EX-02 导入批量优化**：`pending` 建 Map 消除 O(n²)；题块 `ialOf` 补齐 `exam-source-id`，导入提交逐题 `setExamAttrs` N+1 降为 0 次，映射/属性/读回/幂等语义等价。
- **验证**：版本统一 `2026.12.31`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.30 - 2026-12-20

### 用户可读摘要 · 2026.12.30 · 二轮 UI 走查修复与共享 kit B 现代卡片 / 44px 触控

> 承接 `v2026.12.29`。本版按孙堃二轮 skill UI 走查（oil-ui / oil-ux / oil-motion-effect / oil-frontend）修复：考试三项已报 UI（紧凑导航栏裁切、快速练习三卡对齐、错题本右侧留白）、考试-24 移动 resume 提示条紧凑化与去重、考试-25 报告工具栏下拉与卷面工坊缩放读数、考试-4 主滚动安全区与切视图回顶；同步共享 lv-kit「B 现代卡片」与移动/粗指针 44px 触控热区；浅色品牌文字对比度 4.10→5.93:1、错题本空态返回文案与标题焦点收口。不改用户 Markdown；历史大范围硬编码中文 i18n 债记录遗留。

- **已报 UI 三项**：`Rail.svelte` 紧凑容器查询级联后置（项目卡隐藏、快捷行动 44×44、按钮不再裁切）；`EntryStudioView.svelte` 快速练习三卡等高同行、头部列向对齐；`WrongbookStudioView.svelte` 错题队列跨两列整行拉伸，≤960 单列顺序 进度→列表→侧栏。
- **考试-24 / 考试-25**：移动端 resume 提示条收成单行紧凑条、去重快速练习继续入口、discard 图标钮 44px；报告工具栏时间/题库下拉完整不截断（1440 单行、390 两行），卷面工坊缩放读数仅非预设档位显示。
- **考试-4**：`.lv-main` 增加 `scroll-padding-top: 56px` 与 `switchView` 切视图回顶，错题本首屏统计条完整、滚动锚点不贴顶栏。
- **共享 lv-kit B 现代卡片**：浮层按钮与控件按 B 方案重做，补齐移动/粗指针附件与文档选择器、sheet 历史/最近 chip 44px 热区和设置静音分类展示名。
- **对比度 / 文案 / 焦点**：浅色品牌文字场景改用 `--lv-brand-deep`（#0369a1，对白 5.93:1；填充保持 `--lv-brand`）；错题本空态次按钮新增 `wrongbook.backToPractice`（返回练习台 / Back to Practice）；`h1[tabindex="-1"]` 路由切换焦点不画整行框，`prefers-contrast: more` 保留 3px 焦点环。
- **验证**：版本统一 `2026.12.30`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.29 - 2026-12-19

### 用户可读摘要 · 2026.12.29 · Q 波体验修复（阶段 1 E 系列、层级令牌与对比度 AA）

> 承接 `v2026.12.28`。本版聚焦 Q 波体验修复：阶段 1 E-01/E-02/E-03（ready 重放、12px 字号底线、PDF 键盘与离线集市 stub）、Q-01 弹窗/菜单/确认层统一 lv-z 层级令牌（装饰层豁免）、浅色数据强调色抬到 AA（5.93:1）、保存状态按钮粗指针 44px；不改用户 Markdown，阶段 1 其余项按 cut line 顺延。

- **阶段 1 E 系列（E-01/E-02/E-03）**：ready 重放、12px 字号底线、PDF 键盘可达与离线集市 stub。
- **Q-01 层级令牌**：弹窗/菜单/确认层收敛 lv-z 令牌，装饰层豁免登记。
- **对比度 AA**：浅色数据强调色加深至 5.93:1。
- **触控**：保存状态按钮粗指针 44px 热区。
- **共享底座**：lv-kit Wave1 K-03~K-06 同步。
- **构建/CI**：新增只读 Linux zip preflight 工作流。
- **验证**：版本统一 `2026.12.29`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.28 - 2026-12-18

### 用户可读摘要 · 2026.12.28 · 共享底座 K-01/K-02 分包同步与发布门禁白名单对齐

> 承接 `v2026.12.22`。本版不新增功能：同步共享 lv-kit 本轮 K-01（通知套件零行为瘦身）与 K-02（罗盘拆出 `lv-kit-capture.js` 懒分包，备份/恢复族并入 `lv-kit-vault.js`）；发布打包白名单 `verify-package` 同步登记 `lv-kit-capture.js`；不改用户 Markdown，阶段 1 项按 cut line 顺延。

- **共享底座同步（K-01/K-02）**：更新 `packages/lv-kit` 投影，`lv-notice-kit` 零行为瘦身（minified 184,122→178,050 B）；罗盘拆出 `lv-kit-capture.js` 懒分包，备份/恢复族并入 `lv-kit-vault.js`；`plugin.json publish.resources` 已登记 `lv-kit-capture.js`。
- **发布门禁**：`scripts/verify-package.mjs` 白名单补 `lv-kit-capture.js`，避免新分包被误报为未登记产物。
- **验证**：版本统一 `2026.12.28`；`pnpm check`、`pnpm test`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。

## 2026.12.22 - 2026-12-17

### 用户可读摘要 · 2026.12.22 · 闪卡评分双路单一化、统计口径统一、`.lvcards` qid 冲突重命名与字号 ≥12px

> 承接 `v2026.12.21`。本版聚焦考试与闪卡的评分/统计一致性及导入安全：有闪卡桥时只消费 `lv-cards:reviewed`，无桥才回退 V2；统一统计构造与去重键；外部 `.lvcards` qid 冲突自动重命名并记账；报告/练习台/侧栏小字抬到 12px；不改用户 Markdown。LP5（块助手/低频工作台拆包）仍 blocked，不在本版。

- **A-E-01 双路评分单一化**：挂载/消费时检测闪卡桥，有桥时 `onV2RatingCompleted` 与卡片 shown 让路，只走 `lv-cards:reviewed`；无桥回退 V2 并透传 `operationID/eventID`；去重键改为稳定 `operationID || eventID || opId || idempotencyKey`（60s 窗口），无稳定键才按 `qid|cardID|rating` 1.5s 判定；仅命中 active 错题才 `recordAttempt` 与 `dispatchPublicStats`，`dispatchPublicStats` 增加 120ms 去抖与 `flushPublicStats`；新增 `questionBlockMap` 反向 Map 与 SQL miss 30s 负缓存。
- **A-E-02 统计口径统一**：新增 `collectExamPublicStats`（`totalQuestions = max(questionBlockMap.size, byQuestion.size)`），`getStats/statsRead` 与 quickActions 共用；`getOverview` 补 `examDate/examTitle`（多考期取最近未来考期，标题回落「小驴考试」）。
- **A-E-03 外部 `.lvcards` qid 冲突**：同号同内容去重（deduped），同号不同内容/批内同号/其它题库已占用 qid 重命名为 `<id>-imp-<n>` 并记录原 qid 到 `q.sourceId`；导入回执与 `ImportReviewPanel` 显示重命名数，入库写回 `custom-exam-source-id`。
- **A-E-05 字号 ≥12px**：练习台、报告、侧栏与共享小标签（eyebrow/kbd/metric label 等）由 9–11px 统一提升到 12px。
- **测试**：新增 `tests/v22ExamBridgeStats.test.ts`（12 tests）并更新版本契约；全量 vitest + ecosystem、`pnpm check`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 结果见发版记录。
- **未做/边界**：候补 A-E-04 restore 事务化、A-E-06 错题行/设置分区、OBS-03 不在本版。

## 2026.12.21 - 2026-12-17

### 用户可读摘要 · 2026.12.21 · 共享底座同步（确认框键盘安全、通知/搜索/设置/恢复/AI 诚实文案与块助手修复）
> 承接 `v2026.12.19`。本版含共享 lv-kit 底座同步（P0 确认框键盘安全与「完成全部今日待办」诚实口径/回执；通知/搜索/速记/设置 9 分区/恢复校验与结果面板/AI 诚实文案与清除 Key；块助手多候选与冲突处理/Alt+B 改绑；治理门禁与全产物基线），同时包含考试手机首页 UI 修复（进度环/小组件标题字号与对比度、复测建议折叠指示、移动底栏 16px 安全区）；不改用户 Markdown。LP5（块助手/低频工作台拆包）仍 blocked，不在本版。

- **确认框键盘安全（P0）**：危险确认初始焦点落在「取消」，焦点在取消/关闭/弹窗外按 Enter 不确认，Esc 仍取消；保护清空通知历史、完成全部今日待办、新建今日日记等危险确认。
- **「完成全部今日待办」诚实口径/回执**：不再以含补卡机会的徽标数冒充将完成数，0 待办不提供继续执行；成功回执带真实「打开打卡」入口，失败给错误回执，不承诺批量撤销。
- **通知中心补齐**：动态来源筛选、清空已读（保留未读含免打扰分类）、动作按钮字号/触控面积达标、来源名纠正、报错过滤去内部占位文案。
- **搜索与速记**：搜索接力可点现「去雷切搜全库」并支持返回恢复查询词；速记四入口改名分流并保留旧名搜索别名。
- **设置与恢复**：设置中心 9 分区（新增「数据与恢复」「关于与支持」）、移动端去重入口、旧分区 id 别名兼容；恢复校验 M-23 fail-open 修复；导出失败可核清单入口；恢复结果面板。
- **AI 与隐私文案**：如实说明自配 Key 存思源密钥库/旧版可能残留 localStorage、提供「清除已存 Key」；第 4 级公开池仅掩码四类 PII 不含人名；自配通道无统一脱敏；AI 关闭也能用静态表。
- **块助手与治理**：联系人互动多候选/冲突状态分派与异常不回退菜单；AI 伴读去拾遗与只读文案；Alt+B 改绑让位原生反链；release-gate 真话修复、真实 dist-chunk 冒烟、全产物基线与 artifact-meta 校验。
- **验证**：`pnpm check`、`pnpm test`、`pnpm build`、`check:bundle`、`release:check` 结果见发版记录。

- **考试手机首页 UI 修复**：`Rail.svelte` 移动底栏 `padding: 6px 8px max(16px, env(safe-area-inset-bottom, 0px))`，`index.scss` 移动弹窗底栏 `padding-bottom: max(4px, calc(16px - env(safe-area-inset-bottom, 0px))) !important`（与外层 env 合计 ≥16px、iOS 不双计）；进度环 10→12px、widget 标题 10.5→12px 并去字距；`EntryStudioView` hero 圆点 `background: currentColor`、复测建议 summary 加 flex 与 `::after` ▾/▴ 折叠指示；未加 `:has(`、未动 JS/i18n。

## 2026.12.19 - 2026-12-16

### 用户可读摘要 · 2026.12.19 · 模考清库与闪卡互通修复、罗盘同步
> 承接 `v2026.12.18`。本版不新增功能，统一版本 `2026.12.19`：修复清库/清内存遗漏模考 AttemptLog 与分片（M-01）、考试错题转闪卡零拷贝泄漏解析（M-07）、`.lvcards` 判断题/多行答案/QA 与挖空解析误判（M-08），并同步共享 lv-kit 罗盘 D4。LP5（块助手/低频工作台拆包）仍 blocked，不在本版。

- **模考清库与内存收口（M-01）**：清空数据/清内存时同步清理 AttemptLog 内存态、答题分片、缓存与备份，并补回读校验；在辅助数据迁移/快照/清库清单登记 5 个遗漏键，避免旧场次状态残留或泄漏到导出/快照。
- **考试错题转闪卡不泄解析（M-07）**：`convertToCards` 检测到题目带解析时不再走零拷贝（不传 `sourceBlockId`），由闪卡生成独立原子卡，仍保留 `qid`/`requestId`/`custom-exam-*` 映射与写结果未知语义；零拷贝回退记录只指向原题块在无解析时启用，解析不会出现在闪卡题面。
- **`.lvcards` 解析修复（M-08）**：判断题只认严格 token（对/错/正确/错误/T/F/true/false 等），取消子串匹配，含「正确操作步骤」的简答与 `1/0` 填空不再误判；支持普通 `**参考答案**` 标记，捕获到解析/思路拓展/结尾为止保留多行答案；新增 `:::`/`::`/`Q: A:`/`问：答：` 等问答格式解析（屏蔽代码围栏与行内代码）；原生 `==挖空==` 复用 `parseSingleClozeSentence`，恢复 `____` 题干、答案与多空 `answerSpec`，不再落成空答案草稿填空题。
- **共享底座（罗盘 D4）**：同步 lv-kit 罗盘快捷栏「快速打卡」更名「完成全部今日待办」并加二次确认、「记人脉互动」走稳定 action `openQuickRecordDialog`、通知中心「最近 40 条 / 共 N 条」与清空确认、搜索范围/截断说明（思源文档与命令请用雷切）。
- **验证**：`pnpm test`（vitest 全量 318 文件 / 2,490 测试通过 + ecosystem）、`pnpm check`（types/svelte/i18n/arch/styles）、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 通过；主包 gzip 297,692 B / 棘轮 303,844 B（余 6,152 B，本地生产构建实测）。

## 2026.12.18 - 2026-12-15

### 用户可读摘要 · 2026.12.18 · 模考存储/答题计时/组卷印卷与考场收口
> 承接 `v2026.12.17`。本版修复 KS1–KS4 模考链路并同步 lv-kit 底座；统一版本 `2026.12.18`。LP5（块助手/低频工作台拆包）仍 blocked，不在本版。

- **KS1 已交卷成绩快照补存**：已交卷但成绩尚未落盘的模考快照，在打开模考页时自动补存唯一成绩后再清快照；已有成绩（含缺少 `runId` 的旧记录）只确认并回填 `runId`，不重复记分；写入失败保留快照，重启或重开后继续续存，最终仅 1 条成绩。
- **KS2 答题保存与计时**：弱网延迟旧回包按 `saveSeq` 丢弃，不覆盖最后一次有效答案；续考沿用保存序号高水位；加时保存失败回滚并保留重试；`visibilitychange`/`pagehide` 切后台强制落盘游标与答案，重进恢复一致；交卷先串行 finalize 再写成绩并清快照，双击/并发只留 1 条成绩；加时失败提示改为可读错误原因，不再出现 `[object Object]`。
- **KS3 组卷/印卷与管家学业**：20 题 / 100 分蓝图（单选 8×3、多选 4×5、判断 4×2、填空 4×12）按大题顺序印卷、同节内随机；窄屏配置页工具栏收进可展开的「更多工具」；管家对同一场考试成绩重复导入去重，同一 `runId` 只保留 1 条并可通过稳定内部标识追溯原考试。
- **KS4 打印偏好与草稿隔离**：组卷工坊保存/回读打印偏好，取消不改已存设置、恢复默认不改动当前试题与评分；草稿纸按 `runId + startedAt` 归属当前场次，旧场延迟保存不得覆盖新场，新场草稿为空。
- **生态底座与提示**：同步 `lv-kit 2026-12-14` 与 `lv-safe-mode` 测试桩；共享加密本底座包含 3.8 `degraded38` 降级提示能力与 GH6 Doctor 凭据整段脱敏（本仓无选库入口，未新增用户可见的 3.8 限制提示 UI）；同步 LP3 Android 返回、对话框可见性/命名空间与 ba-store 焦点修复。
- **门禁**：全量 `pnpm test`（vitest 2466 + ecosystem 72）、`pnpm check`、`pnpm build`、`pnpm check:bundle`、`pnpm release:check` 通过；主包 gzip 297,281 B / 棘轮 303,844 B（余 6,563 B）。

## 2026.12.17 - 2026-12-14

### 用户可读摘要 · 生态 2026.12.17 · 稳定性与兼容收口
> 承接 `v2026.12.15`。只补生态接入、移动端/i18n 兼容与 OPT-04 残余修复；模考存储、只读桥协议与练习流程不变。统一版本 `2026.12.17`。

- **EN-wire 接入（EN-01/03/04）**：题库写入目标 Doctor 探针（懒加载，不占主包）；旧反思迁移前生成快照；跨插件只读桥保持协议 1/1.1 兼容，不新增写路径。
- **移动端（OPT-11a）**：弹层/抽屉补 `dvh` 回退与 ≥44px 主触控目标；输入法组合输入不误触提交，本地日期按设备时区。
- **i18n（OPT-11b）**：构建别名 + `plugin.json` 语言键，SiYuan locale 直接命中；中英文键位对齐。
- **OPT-04 残余**：V2 分页与主动探测、fetch 超时、快捷键、模考卷面、契约 v1.1、本地日期与防重锁。
- **门禁与包体**：Build 提到单测之前，eslint 债务清零；`check:bundle`、`verify:package`、`release:check` 全绿，gzip 保持预算内。

## 2026.12.15 - 2026-12-12

### 用户可读摘要 · 生态 2026.12.15 · 模考成绩只读桥
> 承接 `v2026.12.14`。本版只新增跨插件只读能力，不改模考存储与练习流程。

- **模考成绩只读桥**：`window.siyuanExam.getMockScores({ since?, limit? })` 返回模考成绩元数据（无题干/答案/知识点/题库路径），协议仍为 1；默认最近 365 天、limit 50、最大 200。
- **旧记录兼容**：缺少 `runId` 的历史模考记录由桥补稳定的 `legacy-<蓝图id>-<开始时间>`，供管家幂等导入；无效成绩记录直接过滤，不抛整批错误。
- **能力协商**：`capabilities` 增加 `getMockScores`；旧版管家可继续只读 `statsRead`。

## 2026.12.14 - 2026-12-11

### 用户可读摘要 · 生态 2026.12.14 · 3.9 V2 主动探测、急救冲刺真引擎与受控跳转
> 承接 `v2026.12.13`，全生态 8 款插件统一晋级 `2026.12.14`。本版完成考试 Wave 1 的 3.9 闪卡 V2 加固、考前急救接线与裸深链清理。

- **3.9 V2 主动探测加固**：冷启动探测并发识别 V2 迁移态，命中 Active 后直接走原生 `/api/flashcard/*`，不再先撞旧 `/api/riff/*` 兼容层再回退；同一源块的多张 V2 卡会全部纳入卡包成员关系，不再只保留第一张。
- **V2 评级修订自愈**：修订缓存未命中时按 cardId 补查一次 `stateRevisionID`，缓存上限 2000 条；冷启动或长会话评级不再因丢修订号而中断。
- **AI 端点回退缓存修正**：只有旧 `/api/ai/chatGPT` 真正回退成功后才写入 legacy 缓存，临时失败不再把后续调用永久锁死。
- **考前急救真引擎**：`mode === "cram"` 接入 `emergencyCramDrill`，按考期紧急度、顽固错题与错因加权提候选并计算时间预算；无候选时优雅回退旧 `cramDrill`。
- **裸深链清理**：练习台与错题回溯的 4 处裸 `siyuan://blocks/` 跳转统一改走 `openSiYuanTarget`，兼容桌面与 Docker。
- **加密本共享准入**：`src/core/encrypted-notebook.ts` 委托 lv-kit 共享实现，保持旧导出与提示不变。
- **文档对账**：docs/TODO-POOL.md 标记 POOL-FUNC-04/05/06 闭环。

## 2026.12.13 - 2026-12-11

### 用户可读摘要 · 生态 2026.12.13 · 统一版本号
> 承接 `v2026.12.12` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.13`。

- **统一版本**：本版为 8 仓统一版本号发版，本仓无功能改动，完整承接 `2026.12.12` 的 3.9 闪卡 V2 契约、AI 去向链、加密本准入与 lv-kit 协议 v2。

## 2026.12.12 - 2026-12-11

### 用户可读摘要 · 生态 2026.12.12 · 3.9 闪卡 V2 契约、AI 去向链与加密本准入
> 承接 `v2026.12.11` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.12`。

- **3.9 闪卡 V2 契约**：建卡包、卡片入组、到期卡与卡包范围全部改走 3.9 的 V2 接口（实体变更、复习集预览、成员关系），3.8.x 旧宿主自动回退到旧链路，两端建卡结果一致；跨插件同步导出补齐 V2 新增卡。
- **3.9 AI 端点**：首次探测 3.9 的 `/api/ai/chat`，只有端点缺失时才回退旧 `/api/ai/chatGPT`；业务失败照常报错，不再被当成「换个端点就能成功」。
- **加密本准入**：向加密（未解锁）笔记本建卡包、入组、导入题目与写题时直接跳过并给出可读提示，不再尽力而为地留下半截内容。
- **AI 同意页展示真实去向链**：列出首个通道、后续降级路径与是否离开本机；AI 配置变化后需要重新确认，不再沿用旧的同意记录。
- **第 5 级离线草稿**：练习与苏格拉底引导在没有可用 AI 时给本地规则草稿并明确标注；「闪卡候选」「错因假设」这类不能接受草稿的任务显式拒绝，不出假结果。
- **块菜单收口**：块右键菜单收成单个「小驴考试」子菜单，空列表不再注入空菜单。
- **生态底座（lv-kit）**：AI 路由升级为协议 v2，同页多个插件复用同一路由实例；等待总时长改为真正的硬中断，不再出现远超预期的空白等待；新增只读去向预检，各插件统一显示真实首个通道与是否离开本机；第 5 级固定为「离线规则草稿」并如实标注；五级通道文案去掉过度承诺（T4 标注约 45 秒/次与每日 100 次上限）。

## 2026.12.11 - 2026-12-10

### 生态 2026.12.11 · 跨插件零拷贝、回执与提示修复
> 承接 `v2026.12.10` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.11`。

- **考试→闪卡零拷贝（P0）**：推卡载荷携带完整答案/选项且不带 blockId，闪卡不再生成「见题目解析」废卡。
- **write-unknown 回执**：带 createdBlockID 时计入已建并登记映射，不再回退重复建卡，也不再谎报全部成功。
- **乱序反馈字母映射**：存储字母与界面显示字母统一映射，多选答案保持原顺序。
- **难度权重生效**：`desiredRetention` 真正影响临近遗忘旧题的权重，设置不再空转。
- **错题专属模考卷**：按当前筛选的 qids 组卷；H 提示在初始 0 级也能进入第 1 层。
- **生态底座（lv-kit）**：今日活动汇编写入日记改用思源原生块引用 `((blockId "锚文本"))`，不再显示 Markdown 链接原文；活动流按日持久化，重启后今日活动不清零；全库搜索 provider 超时放宽到 2.5s 并把超时单独计数；恢复向导如实说明「按所选快照整份覆盖、恢复前自动备份本机」。

## 2026.12.10 - 2026-12-09

### 用户可读摘要 · 生态 2026.12.10 · 模考简答作答保留与恢复计分修复
> 承接 `2026.12.9` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.10`。

- **简答题作答保留（E1）**：有非空文本即保存答案，不再把“机器不判分的主观题”当成未作答；交卷流水、自评面板与恢复快照保留考场原文。
- **恢复模考计分（E2）**：恢复时同步删除已删题的作答，成绩按现存卷面结算，避免幽灵作答抬高得分或百分比。

## 2026.12.9 - 2026-12-08

### 生态 2026.12.9 · 数值填空 Enter 提交与 Conflicted 题库过滤
> 承接 `2026.12.8` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.9`。

- **数值填空 Enter 提交（topic#90）**：数值填空题按 Enter 直接提交答案，输入法组合态不误触，作答反馈保持原键盘流；
- **题库排除 Conflicted 副本（topic#90）**：导入与题库扫描跳过思源同步冲突副本 `(Conflicted …)`，示例题与正式题目不再重复。

## 2026.12.8 - 2026-12-07

### 生态 2026.12.8 · 手机端字号与控件尺寸统一
> 承接 `2026.12.7` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.8`。

- **全生态手机端字号与控件尺寸统一（topic#75）**：390×844 下题干/选项/按钮/触控热区按统一尺度收敛，触控目标 ≥44px；紧凑布局下顶栏与作答区不再挤出，桌面布局不受影响。

## 2026.12.7 - 2026-12-05

### 生态说明
> 承接 `2026.12.6` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.7`。

- **全生态 `lv-kit` 通知卡片移动端避让同步（topic#50）**：窄屏下清理桌面端 inline right/bottom 偏移与避让标记，桌面分支仍保留避让。

## 2026.12.6 - 2026-12-03

### 发版说明
> 承接 `2026.12.5` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.6`（做题态 `V` 键语音朗读、`doc#68` 快捷键与文档校准及底座罗盘 Phase 3）。

- **`doc#68` 快捷键修复与文档校准**：做题会话态（答题与反馈态）补全 `V` 键朗读当前题干，完善快捷键速查弹窗并校准中英文 README 主导航与集市入口描述；
- **全生态 `lv-kit` 底座罗盘 Phase 3 同步**：同步共享底座罗盘 Phase 3 轻量组合宏、精选预设包与 `doc#68` 底座 7 项清零（保持 `disabledInPublish: true` 与 0 `:has(`）。

## 2026.12.5 - 2026-12-03

### 发版说明
> 承接 `2026.12.4` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.5`（罗盘快捷动作坞 Phase 1/2、纯浅色实机封面/轻动图与中英文 README 全面焕新）。

- **全生态小驴罗盘快捷动作坞（Phase 1 & Phase 2）**：同步 `lv-kit-compass-dock.js`（20 项内置动作 / 3 套场景 / 短别名直触发 / 无代码自定义工坊）；
- **实机视觉与文档闭环**：替换纯浅色多核心子页 `preview.png`，新增轻量 `assets/demo-siyuan-exam.webp` 实机操作动图，中英文 README 全面对齐（含 `attempt-shards` 写月分片、题面防漂移指纹、8 大公版题库与设备独占 Vault 分片路径）并直达 `https://docs.68298100.xyz/32-考试/32.1-考试-介绍篇`。

## 2026.12.4 - 2026-12-02

### 发版说明
> 承接 `2026.12.3` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.4`（AV 主键分流、3.9 原生闪卡图标避让与 `ui-checker` 全生态 30 项 P0 UI 修复）。

- **UI 专项 P0 修复**：修复 390px 窄屏模考顶栏溢出、实施标题先洗后截及导入/组卷弹窗布局优化，保持 `disabledInPublish: true` 与 0 `:has()`；
- **全生态 `lv-kit` Wave 2 底座升级**：同步 AV `isDetached` 主键分流与 `batchReplaceAttributeViewBlocks`、诊断分离、SiYuan 3.9 原生闪卡图标避让、桌面块助手去延迟、思源升级换端口开关防复位及 390px 对账卡片防溢出。

## 2026.12.3 - 2026-12-02

### 发版说明
> 承接 `2026.12.2` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.3`（根治跨版本 `4.1`/`4.2` 混载覆写 `#lv-notice-styles` 抹除罗盘 CSS 故障、集市 `publish.resources` 合规与管家空台账闪烁根治）。

- **全生态 `lv-kit` 样式隔离与单调版本自愈**：同步 `lv-notice-kit.ts` 与 `lv-kit-compass.js` 热修——引入独立 `<style id="lv-chunk-style-...">` 标签、严格 SemVer 单调版本比较防降级、`data-lv-chunks` 升级迁移与桌面/移动打开入口自愈重注，保持 `disabledInPublish: true` 与 0 `:has(`。

## 2026.12.2 - 2026-12-02

### 发版说明
> 承接 `2026.12.1` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.2`（通用写月分片账本、对账卡片、`doc#59` 通知极简改造、7 项罗盘失效修复与日记「🐴 小驴记录」默认展开开关）。

- **做题记录写月分片与 SSOT 零双写收口**：新增 `attempt-shards.ts` 支持 `attempts/log (deviceId, YYYY-MM)` `2s/10` 条合并 flush 与关键操作即时 flush；加固 `siyuanSyncDoc.ts` 题面漂移指纹、错题本导出口径与解析体验；
- **全生态 `lv-kit` Wave 1B 底座同步**：同步 `doc#59` 通知极简改造（单卡 1 行、禁用默认 `autoSnooze`）、7 项手机/桌面罗盘失效修复与日记「🐴 小驴记录」默认展开开关（保持 `disabledInPublish: true` 与 0 `:has(`）。

## 2026.12.1 - 2026-12-02

### 发版说明
> 承接 `2026.12.0` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.1`（覆盖 8 P0 + 75 P1 修复、闪卡 v3.8.12 对齐、可重入跨窗锁与局域网 HTTP 降级、不可伪造生态桥凭据、目录唯一源与 12-01 空日记安全清理向导）。

- **不可伪造生态桥凭据与启动生命周期接线**：通过 `src/bootstrap/ecosystemBridge.ts` 接入 `packages/lv-kit` 私有 `WeakMap` `callerProof` 与宿主注册表双重核验，全写入路径显式传参、卸载自动清理且主入口严守 `< 400` 行约束；
- **全生态 `lv-kit` Wave 1A 底座同步**：同步可重入跨窗互斥锁与局域网 HTTP 降级策略、目录唯一源与 `12-01` 空日记安全清理向导、以及 `lv-kit-compass.js` / `lv-kit-reconcile.js` / `lv-notice-kit.ts` / `lv-ai-router.ts`（保持 `disabledInPublish: true` 与 0 `:has(`）。

## 2026.12.0 - 2026-12-01

### 发版说明
> 承接 `2026.11.1` 统一日历版本序列，全生态 8 款插件同步晋级 `2026.12.0`。

- **P1 写盘保护与全链路安全止血**：加固 `blockTemplate.ts`、`exportMd.ts`、`exportScore.ts`、`siyuanSyncDoc.ts`、`diaryZoneWriter.ts`、`kernel/client.ts` 与题库/错题/导入导出服务（`appSyncExportService` / `bankService` / `cardBridgeService` / `dataTransferService` / `importCommitService` / `questionService` / `wrongbookService`），补齐 `p1-safety-audit-regressions.test.ts`；
- **全生态 `lv-kit` 底座同步**：同步 `lv-kit-compass.js`（`listOpenNotebooksStrict` 严格 Fail-Closed 闭库拦截）、`lv-kit-reconcile.js`、`lv-notice-kit.ts` 与 `lv-ai-router.ts`，重新生成构建与 `package.zip.sha256` sidecar 校验锁，保持 `disabledInPublish: true` 与 0 `:has(`。

## 2026.11.1 - 2026-11-30

### 发版说明
> 全生态 8 款插件自本版起统一启用 `YYYY.M.N` 日历版本号（如 `2026.11.1`），严格单调递增兼容思源集市。

- **隐私闸门与消息源安全加固**：`variantService` 被 `aiSiyuanOnly` / 权限策略拦截时立即零外发回退或抛出 `LvAiPolicyBlockedError`；`index.ts` `window.message` 监听严格校验 `event.source === window`；
- **灾备键单一源与超级块防分裂**：`KNOWN_STORAGE_KEYS` 统一由 `constants.ts` 驱动（覆盖 `revisions` / `riff/pending-ratings` / `external/quiz-draft-pool`）确保导出/恢复/清库零孤儿；`questionToMarkdown` 转义题干/选项/解析中的 `{{{`/`}}}` 并支持批量 ops 长度不匹配降级逐题核对写入；
- **判分、错题提醒与反馈严谨性修复**：`reviewReminder` 无 0.5–30 天到期错题时返回 `0`（不回退全部错题）；判断题方言复用 `normalizeJudge`；反思写盘失败真正回滚；导出口径按 `lastWrongAt`；多空 `a;;b;;` 尾部空段判错与单位剥离词边界校验；`Hard(2)` 记为 `not_attempted` 并按 `eliminateThreshold` 动态提示；
- **全生态 `lv-kit` v4.1 底座同步**：同步最新 `lv-kit`（`openExternalUrl` 限制 `http/https` 与移除全局挂载、AI 路由路径闸门与底座防重入加固），重新生成构建与 `package.zip.sha256` sidecar 校验锁，保持 `disabledInPublish: true` 与 0 `:has(`。

## 0.15.13 - 2026-11-30

### 发版说明
- **v4.0.1 底座开关思源磁盘持久化（防动态端口重启复位）**：同步最新 `lv-kit`，块助手与生态开关持久化落盘至 `/data/storage/petal/lv-kit-prefs.json`（配 `explicitWriteEpoch` 竞态防线与离线静默降级），彻底防止动态端口重启清空 `localStorage` 后开关复位；
- **块助手资产库上架「超级块制卡」**：同步 `make-superblock-card` 动作目录（含默认启用与 `exam` 预设、只读拦截与批量支持）；重新生成构建与 `package.zip.sha256` sidecar 校验锁，保持 `disabledInPublish: true` 与 0 `:has(`。

## 0.15.12 - 2026-11-30

### 发版说明
- **第四版（v4.0）`practice.js` 二级拆包 -588 KB 与消除 6× SQL 冗余载荷**：将 `ImportStudioView` / `AiStudioView` / `MarketplaceStudioView` / `MaterialsView` / `printPro` / `PaperAssembleModal` / `PdfCropModal` 拆出为 `0 require` 确定性二级 IIFE 分包（`practice.js` 由 `1.78 MB` 净减 **-587.8 KB** 至 `1.19 MB`，`index.js` / `mock.js` / `report.js` 同步瘦身），缺失分包显式报错与重试；`listQuestions` 改两段式 SQL 消除 6× 正文冗余，`queryQuestionsTargeted` 定向下推 SQL 彻底消灭全库扫描；
- **v4.0 全生态底座同步与 sidecar 校准**：同步最新 `lv-kit`（`lv-notice-kit` 瘦身至 `172.73 KiB`、`ui/lv-ui.ts` 瘦身至 `14.65 KB`、Task Horizon 3 项兼容修复、块助手右槽 `8px` 悬停安全走廊与 BA 延迟卸载竞态防护）；重新生成全套构建与 `package.zip.sha256` sidecar 校验锁，保持 `disabledInPublish: true` 与 0 `:has(`。

## 0.15.11 - 2026-11-30

### 发版说明
- **v3.1 3.9+ V2 回退兼容、跨插件闭环与合规升级**：支持静默出题草稿池、统一 `ExamBridgeApi.statsRead` (`PublicStats`) 口径、补齐 3.9+ V2 制卡回退属性、`publish.resources` 全量清单与集市图标合规压缩（`icon.png <= 20KB`）；
- **全生态 `lv-kit` 块助手方案 B 与底座安全升级**：同步最新 `lv-kit` v210（桌面 `26×26px` 悬停单标与净空退隐、移动端零胶囊融回原生 `#keyboardToolbar`/面包屑/块菜单、根治安卓只读误判、`lvKernelPost` 同步锁重试与报错脱敏）；
- **安卓真机与桌面窄分栏同类 Bug 清零**：修复 `390px` 答题卡/操作条裁切与不透明底栏、软键盘隐藏浮条、苏格拉底填空题型标签、AI 路由兜底与报错脱敏（剥离 `/api/ai/chatGPT` 与 `(fatal)`），将窄屏规则与浮动胶囊避让镜像至 `@container lv-exam`，补齐 `HttpTransport` 与 `app-runtime` 同步锁退避重试，并修正模考 `fill` 填空答题卡涂卡与主观自评收窄为 `short`；保持 `disabledInPublish: true` 与 0 `:has(`。

## 0.15.10 - 2026-11-29

### 发版说明
- **第三版核心功能升级**：新增出题质量拦截门禁（去低级错题）、多题型与带图多模态导入模板 v2、艾宾浩斯错题本闭环及分包拆瘦优化；
- **全生态 `lv-kit` v210 与三轮 UI/块助手深扫清零**：同步最新 `lv-kit`（主入口瘦身至 203.45 KiB、统一交互层 200 LIFO Esc 栈、完整原生 `block_skill` 语义与块助手 3 项 P0 根治——外部留白槽零遮挡与 `¶` 同款静息弱化、锚定触发按钮、仅认 `.protyle-wysiwyg` 彻底排除侧栏/文件树/大纲/预览）；修复资料划词栏防压顶与滚动隐藏、AI 助学弹窗 fixed 定位与上下翻转、3 处胶囊避让移动底栏、题库/填空/追问 IME 守卫、5 处异步防连击、收口全局 `details`/`input`/`::selection` 样式、全遮罩 `pointerdown` 防拖选误关、安全区与苏格拉底防裁切、去双滚、资料空态清空筛选与块菜单只读校验；
- **发布门禁与校验同步**：升级版本号至 `0.15.10`，同步中英文 README 与 `package.zip.sha256` 校验锁。

## 0.15.9 - 2026-11-28

### 发版说明
- **全生态统一底座 v200 瘦身与罗盘图标修复**：接入 5 件根平铺确定性分包按需加载、唯一块助手收编（默认关闭与原生菜单融合）及 6 大生态开关；恢复小驴罗盘原版思源 3.8+ `litheness` 24×24 线性四宫格+菱形图标并全量加固 `lv-kit` 内联线性 SVG 防染黑；
- **阶段 2 制题工坊加强、跨机容灾与 AI 隐私闸门**：深化 Wave 1 阶段 2 制题/导入体验加强，接入 `lvSnapshotVault` 联合灾备快照（Fail-Closed 指针校验 + 可取消空闲预热）及全链路 `lvAiGate` 隐私闸门；
- **发布门禁与校验同步**：升级版本号至 `0.15.9`，同步中英文 README 与 `package.zip.sha256` 校验锁。

## 0.15.8 - 2026-11-27

### 发版说明
- **全页题库管理、13→6 导航精简与模块边界清晰化**：重构全页题库管理工作台，主导航由 13 项精简收口至 6 项高频核心视图并明晰模块边界；
- **手机端模考修复与多轮走查盲区清零**：彻底修复 `390×844` 移动端模考白屏与布局适配问题；修复苏格拉底 Esc/Enter 键盘流、题库菜单防裁切、移动端返回与细线图标；加固 `pinAttributes` 持久化、手工录题失败保留草稿及错题本重置筛选；
- **全生态 `lv-kit` 底座与 UI 专项清零**：完成二轮盲区与 `ui-checker` P0/P1 视觉整改，同步 `lv-kit` 零 Protyle DOM 残留治理、Batch 1 A1–A4 与桥接清理。

## 0.15.7 - 2026-11-26

### 发版说明
- **正式版本号晋级与样式标识清零**：版本号晋级至 `0.15.7`，彻底清理样式注释残留旧标记，同步更新中英文 `README` 与 `package.zip.sha256` 校验锁，确保思源官方集市用户顺畅收到版本升级推送；
- **默认打开直达「今日」主页与双续做卡**：通过小驴罗盘、顶栏或命令面板打开时始终落于「今日」主页，未完成练习/背诵会话展示显式续做卡片；
- **全链路 AI / OCR `.lv-ai-thinking` 等待体验与真取消**：`/api/asset/ocr` 与 `/api/asset/upload` 全面走非阻塞传输（零原生 `Requesting...` 遮罩），苏格拉底导学、渐进提示、AI 出题、变式衍生、错因诊断、报告解读与建议统一接入 `.lv-ai-thinking` 与 `AbortSignal` 真取消；
- **三大共享中枢与 `#### 🐴 小驴记录` 四级折叠日记区**：深度融合小驴罗盘、全生态 AI 路由、块助手 1–8 原生底座与自定义双击触发、活动流及联合灾备恢复；每日战报安全落盘至四级折叠日记区；
- **块助手零 DOM 侵入与删块瞬时隐身**：同步最新公共底座，块助手胶囊与菜单严格挂载于编辑器外部独立悬浮层（Zero-Touch 零篡改编辑器 DOM），删块、退格与合并瞬间立即隐身并防正文 HTML 污染；
- **60fps 极速性能重构与启动减负**：全量样式严格零 `:has()` 与零高模糊（`>=15px`），启动关键路径收敛至 1 项核心设置槽，业务页签与 SheetJS 运行时按需加载。

## 0.15.6 - 2026-11-26

### 发版说明
- **默认打开直达「今日」主页与双续做卡**：无论是从顶栏、小驴罗盘还是重开页签进入小驴考试，均默认停留在「今日」主页面并在存在未完成练习/背诵会话时展示显式续做卡片，不再擅自直进做题；
- **全链路 AI / OCR `.lv-ai-thinking` 等待体验与真取消**：将 `/api/asset/ocr` 与 `/api/asset/upload` 纳入非阻塞请求彻底消除全屏 `Requesting...` 遮罩；苏格拉底导学、渐进提示、AI 出题、变式衍生、错因诊断、报告解读与建议统一接入 `.lv-ai-thinking` 与 `AbortSignal` 取消链；
- **四级折叠日记区写入与零 `:has()` 性能**：战报记录统一写入思源默认日记四级折叠区（`#### 🐴 小驴记录`），全量样式保持零 `:has()` 与低耗能模糊；修复变式弹窗题型标签、错题冲刺按钮折行与手工录题重复提示；
- **启动减负与运行时按需执行**：启动关键路径收敛至 1 项核心设置槽，移除启动阶段遍历打开全部关闭笔记本的保活循环（用户实际访问题库时仍按需打开）；
- **运行时按需执行**：业务页签组件与 SheetJS 依赖改为运行时动态按需加载执行（当前维持单包产物形态）；
- **回归加固**：补充 UI 异步异常兜底、主页落地与 AI 等待回归测试，同步合入本周期工作区已验收功能改进与修复。

## 0.15.5 - 2026-11-17

### 设置页直达修复、日记防冲突归宿与设计系统升级 (Settings Entry, Sync Hardening & Design Tokens)
- **设置页官方入口补齐**：显式实现 `openSetting()` 接口，在思源官方插件面板点击齿轮图标 100% 顺畅唤出小驴考试设置面板；
- **战报日记防冲突落盘强化**：每日做题与考试战报支持全库日记多级探测与复用，创建失败时平滑回退思源原生默认日记，并增加 `hpath` 冲突文件双重过滤；
- **设置分组设计令牌现代升级**：对齐 `$ui-styling` 与 `$ui-checker` 规范，重构设置表单分组徽章为现代微胶囊风格，增强深色主题对比度；
- **公共基础设施定时器与待机能耗优化**：全生态公共保活定时器轻量化，大幅降低打字与后台运行时的无谓唤醒。

## 0.15.4 - 2026-11-15

### 苏格拉底 AI 导师体验与移动端全方位升级 (AI Mentor & Mobile Polish)
- **苏格拉底 AI 导师等待体验重构**：消除全屏阻断等待遮罩，换用精致局部悬浮卡与动态思考状态提示，随时可取消且不影响正文浏览；
- **页面切换自愈防白屏**：修复切出其他工作区再切回后偶发白屏异常，完善视图生命周期自愈；
- **移动端全场景交互优化**：解决手机端 AI 解答截断、无法下滑、退出模考按钮隐蔽等问题，操作动线顺畅自然；
- **全生态罗盘顶栏常驻与防抖**：消除思源 3.8.x 内置重排对罗盘中枢的拉锯推挤，单插件亦可一键直达罗盘全功能；
- **错题复训长效免打扰**：每日错题复习提醒「未来3天不提醒」与首启卡片「我知道了」跨会话跨重启严格静音。

## 0.15.3 - 2026-11-13

### 全生态基础设施与交互打磨 (Ecosystem & Quality)
- **罗盘启动防抖与顶栏对齐**：桌面罗盘与思源 3.8.x 顶栏 #barMore 严格对齐，重定位添加 600ms 速率保护与 250ms 被动重构节流，根除宿主与插件顶栏回流拉锯闪烁；
- **LifeLog 照片流与原子多块撤销**：LifeLog 记事支持粘贴或上传图片，Canvas 自动压缩（最长边 1600px，JPEG 0.85）并安全存入 /assets/ 目录；支持文本行与图片块一键原子回滚；
- **全生态双向灾备闭环**：新增全生态联合恢复弹窗（openEcosystemRestoreDialog），支持导入历史备份 JSON 预览多插件数据项并安全覆盖恢复；
- **单例全局通知总线**：8 仓 MutationObserver 汇聚为全局单例总线，DOM 监听开销降低 8 倍；
- **移动端全面去电脑化**：剔除桌面端快捷键指示，换用触控手势语义（点按、长按屏幕粘贴、点「保存」入库）。

## 0.15.2 - 2026-11-12

### 用户可读摘要

- **试题抽屉选项行幽灵空隙修复**：清除历史批量替换遗留的 5 个残缺 span 开标签——每个选项行此前多出约 50px 空隙；同时还原显式 transition 属性列表并新增内联样式完整性契约；
- **输入法合成期守卫**：题库标签检索、选项快拆、遮盖图 URL 加载与罗盘键盘导航在拼音候选合成期整体让路（已固化为回归契约）；
- **触屏与双端打磨**：移动端禁用文本域右下角拖拽把手防变形；抽屉文档搜索 300ms 防抖与乱序响应守卫；info/debug 日志构建期门控；滚动同步改用 passive 监听；全生态剪贴板写入防御覆盖契约固化。

## [0.15.1] - 2026-11-10

### Added
- 思源 3.8.10+ 原生特性适配：
  - 全屏仿真机考 CBT 模式协同原生停靠栏显隐（`toggleNativeDock`），全屏进入自动收起原生停靠栏，退出与组件销毁时平滑恢复；
  - 战报大盘、复盘日志、总览大纲与行动方案支持右键弹出思源原生文档树菜单（`showDocTreeNativeMenu`）；
  - 全面引入 `safeDocTitleFromHPath` 防止半角斜杠标题截断。

### Fixed
- 移动端：错题溯源打开原笔记后，全屏考试弹窗自动收起，不再遮挡底层文档；
- 组卷工坊排版/导出操作恢复界面提示（此前被静默吞掉）；
- 顶栏罗盘启动收敛防抖与思源同步/重启后顶栏图标自愈；
- 手机端输入法弹起与表单内滚动不再误触全屏关闭手势。


## [0.15.0] - 2026-11-02

### 用户可读摘要

> 本次重大版本聚焦【做题爽感】与【出题提速】双核闭环，吸收刷题喵 (quiz.mstts.com)、奇思妙想 LaTeX (filatex.cn)、cn-math-taxonomy 开源知识图谱与 MathPaper 试卷排版系统的旗舰精髓，带来全链路重磅升级：
> - **【做题端 · 心流与提速】⚡ 答对自动翻题（3.5s 倒计时 + 双轨交互）**：
>   - 单选题/判断题选定或提交正确后，启动 3.5 秒平滑递减倒计时动效，给考生充足时间扫读考点与核心解析；
>   - 提供 `[立即翻题 ❯]`（按 Space/Enter/→ 毫秒级跳题）与 `[停留看解析 ⏸]`（一键冻结切题驻留细读）双通道；
>   - 在 3.5 秒期间若点击题干、草稿纸或按键思考，系统智能安全打断并停留在本题，彻底告别频繁手动切题疲劳。
> - **【做题端 · 考前冲刺】📖 背题速记模式 (Recite Mode)**：
>   - 重构背题交互：彻底消除旧模式提交空答案导致错题本被污染的痛点；
>   - 开启后题面自动高亮绿底展示参考答案并常态展开解析，按空格键即可如幻灯片般连续过题，零错题负担。
> - **【做题端 · 防死记硬背】🔀 选项随机乱序 (Options Shuffling)**：
>   - 引入基于题目唯一 ID 的 Fisher-Yates 确定性伪随机洗牌算法；
>   - 界面上重新赋予顺序 A/B/C/D 标识，但选项底层精确绑定真实原值，判分与答题数据无损映射，打破“位置死记硬背”。
> - **【出题端 · 录题提速】📌 ManualStudio 手工录题属性锁定 (Pin Fields)**：
>   - 录题工坊新增「📌 锁定属性」图钉开关；
>   - 录入同张试卷或同章节题目时，点击 `📌 连录下一题` 或按 `Ctrl+Enter` 入库后，**当前题型、考点、出处与标签自动锁定保留**，仅清空题干与选项并自动将焦点归还题干首行，连续录题效率翻倍。
> - **【出题端 · 知识深度】💡 试题四层知识结构（拓展与秒杀技巧）**：
>   - 将传统的“题干 · 选项 · 答案 · 解析”三段式扩展为四段式，新增独立 `expansion` 属性；
>   - 录题、日常做题、全真模考、投屏大屏与讲题自测卷全面支持独立的「💡 思路拓展与秒杀技巧」定理卡片（定理橙/侧色条），彻底分离“常规解题推导步骤”与“命题套路/秒杀方法归纳”。
> - **【工具端 · 重点圈画】🖍️ 数理草图画板半透明荧光笔 (Highlighter)**：
>   - 演算草稿纸新增荧光笔手绘模式，内置明黄荧光、翠绿荧光、冰蓝荧光、珊瑚粉荧光 4 档高光半透明预设；
>   - 方便考生在做题演练时随手在题干中圈画题眼、标亮关键数轴区间与几何线索。
> - **【视觉关怀 · 夜间护眼】🌙 暗黑主题数学插图智能去白底反色滤镜**：
>   - 在深色主题下自动为试题插图与几何图形应用高精度柔和反色滤镜，将刺眼白底自然转化为深色背景并修正彩色曲线；
>   - 鼠标悬停（Hover）毫秒级还原原始彩色图片，兼顾夜间护眼与彩色细节核对。
> - **【智慧诊断 · 攻克短板】🧭 错题自适应先修根因诊断引擎与路线图规划 (DIAG-01/02/03)**：
>   - 吸收 `cn-math-taxonomy` 先修依赖图规范，支持题目关联先修依赖考点 `prerequisites`；
>   - 答错时提供「🧭 溯源根因」入口，沿先修关系链自动探查历史作答，定位薄弱根因（Root Cause）与不稳考点；
>   - 自动生成按逻辑拓扑排序的「先修筑基 $\rightarrow$ 强化巩固 $\rightarrow$ 冲刺目标」分阶段靶向攻克路线图。
> - **【全真模考 · 大卷答题卡】📑 百题级 CBT 模考答题卡分卷/大题手风琴折叠 (TODO-01 / EXAM-01)**：
>   - 针对 100~200 题超大题量综合考卷（公考、法考、医考），答题卡自动按大题/题型进行手风琴模块化折叠；
>   - 顶部提供「全部展开」与「仅看当前大题」快捷控制，纵向高度压缩 70%；
>   - 考场切题或跳转未答题时，目标分卷自动展开，绝不丢失焦点。
> - **【全真模考 · 评分闭环】✍️ 主观大题考后采分自评通道 (TODO-09 / ECO-02)**：
>   - 彻底解决模考主观题交卷后无法评分导致总分为 0 的痛点；
>   - 交卷后进入成绩单，直观展示主观题自评通道，考生对照标准采分点给出得分比例，卷面总分实时加权重新结算并同步更新成绩单文档。
> - **【排版与性能】📄 交互自测卷作答书写留白区 (EXAM-02/03) & ⚡ 巨型长文档分片切题调度器 (TODO-05 / ECO-01)**：
>   - 离线自测卷切换自测模式时自动展开解答题（120px）与填空题（50px）书写留白区，`@media print` 强制 `break-inside: avoid` 彻底避免大题跨页断裂；
>   - 超过 3 万字的巨型教材与真题文档分片切题处理，每批 50 题释放宏任务并向外反馈进度百分比，杜绝主线程卡顿掉帧。
> - **【出版级组卷与打印】🖨️ 专业组卷排版与打印工坊 (Paper Assemble & Print Studio)**：
>   - 专为教师出卷、试题组装与线下纸笔模考打造的沉浸式 A4 实时纸张拟真排版工作台；
>   - **五大权威版式一键切换**：标准测试卷（含密封线/总分表/留白）、教师授课讲义卷（含采分点与思路拓展）、课后分层作业单、独立高密度答案册、离线交互自测卷；
>   - **专业考场排版细节定制**：中高考规范中缝装订密封线、卷首大题阅卷总分表格（`score-grid-table`）、大题前置得分评卷小方格、考生信息条（姓名/学号/班级/座位号）、考生须知与注意事项框；
>   - **毫秒级纸面微调**：A4 双栏（省纸40%）与单栏自由切换、五号 10.5pt / 小五 9.5pt / 小四 12pt 字体无极缩放、厘米级解答题答题留白（2-15cm）、卷尾详细答案与秒杀技巧附录开关；
>   - **全场景直通拉起**：在题库管理中心（单选/多选/全选）、批量操作浮岛、公共集市跨学科试题篮（一键挑题直接组卷打印）全面贯通；
>   - **单文件离线格式导出**：一键调用系统原生打印（`Ctrl+P`），亦可一键下载单文件离线 HTML（无网络依赖、样式完整内嵌、随时随地在打印机或打印店直接出卷）。
> - **【知识集市 · 零版权争议】🏛️ 题库与闪卡公共集市 (Marketplace) 与全系生态互通**：
>   - 采用“索引与内容解耦 + 官方公版精选 + 客户端直连下载”的合规去中心化架构，彻底杜绝服务器存储成本与版权侵权风险；
>   - 提升为一级常驻导航（与出题、题库平级），引入宽幅响应式卡片网格与全域统计概览面板；
>   - 官方精选扩充至 8 大零版权公版精品体系（高中数理定理、计算机408分层、六级考研词汇、民法典物权合同、经典物理定律、数据结构与算法、中国近现代史、形式逻辑与批判性思维）；
>   - **🛒 跨学科试题篮与自由组卷 (Cart & Stash)**：支持在预览时逐题打勾挑选或整库全选加入试题篮，常驻悬浮试题篮浮岛支持「🚀 就地启动练习」、「🗂️ 导出跨学科闪卡包」与「📥 存为专属新题库」，秒级开练；
>   - **📊 题库品质画像仪表盘 (Quality Dashboard)**：卡片展示题型构成比例（单选/多选/判断）、★1-5 难度梯队三色阶梯条与秒杀技巧覆盖率指标；
>   - **🌳 考点大纲全景树与三模切换**：试看手风琴支持「📝 题库试卷 / 🗂️ 小驴闪卡 / 🌳 考点大纲」三模切换，支持按章节考点一键将该考点全部试题挑入试题篮；
>   - **⬆️ 基于内容指纹的增量差量更新与无损合并 (Delta Sync & Merge)**：智能检测本地题库与集市远端版本的差量（新题与修订），一键打补丁合并，绝对保留用户原有的答题日志、错题标记与艾宾浩斯复习状态；
>   - **📦 创作者题库发布向导与隐私脱敏自检 (Marketplace Packaging & Sanitizer)**：在题库管理中心支持一键打包自建订阅源，自动扫描 Windows/Unix 本地绝对文件路径与思源私有块超链接，生成标准 `catalog.json` 与代码片段；
>   - **🔀 多维高级排序与状态筛选**：支持按题量（多到少）、最新更新时间、名称拼音字母排序，以及「全部 / 未入库 / 已在库」多维过滤；
>   - 原生支持 `.lvcards`（`lvcards.v1` 协议）闪卡包一键导出，支持任意自建题库与集市资源直接导出并无缝导入小驴闪卡（`siyuan-lv-cards`）；
>   - 完美适配类似《阅读》App 的第三方自定义网络订阅源 (URL) 机制，支持用户自建 GitHub Gist / Gitee 题库源一键订阅。
> - **【生态互通】🤖 跨端 Agent QCards 开放协议 & 📺 大屏放映投屏模式**：
>   - 规范化 `qcard-bundle` JSON 协议，一键导入导出全字段结构；
>   - 专为教室投影与平板讲评打造全屏免打扰大字投屏模式（`P` 键 / `← →` / 空格揭晓）。
> - **【兄弟插件联动深化】🔄 小驴全家桶深度联动**：
>   - 监听小驴闪卡复习事件（`lv-cards:reviewed`），Good/Easy 评级自动将小驴考试中对应的错题标记攻克出库；
>   - 小驴打卡（`siyuan-checkin`）零配置自动探测绑定练习项，消除手工查找配置 ID 痛点；
>   - 导入工作台支持一键读取小驴剪藏（`siyuan-glean`）摘录片段并保留思源块级双链。

## [0.14.0] - 2026-11-01

### 用户可读摘要

> 试题质量巡检与细粒度置信度评分引擎、整卷智能切题多行长选项粘连修复、矩阵式密集答案卡自动反向缝合、5大思源笔记导入场景预设、校对微调清单置信度一键筛选、思源编辑器原生划选右键出题与双向笔记深度绑定：
> - **试题质量巡检器与置信度评分引擎（0～100 分评分与多维 Lint 巡检）**：
>   - 每道试题从题干有效性、选项充分性、答案越界、判断题格式等维度执行细粒度打分（0～100分），划分为 🎯 高置信度（≥85分，绿色）、⚠️ 待核对（60～84分，黄色）、❓ 存疑（<60分，红色）三档；
>   - 自动化质检并直观展示红色告警勋章：`🚩 缺少参考答案`、`🚩 选项少于2项`、`🚩 参考答案超出选项范围`、`🚩 存在重复选项`、`🚩 判断题答案异常`；
>   - 内置格式自愈修复机（Auto-healing）：单选/多选答案小写自动纠偏大写、压缩题干空白行、判断题答案标准归一化（`正确` / `√` → `对`），且完美保护数学题负数选项（如 `-3`、`-1`）不被误伤；
> - **试卷排版切题器深度进化（多行选项粘连缝合 + 矩阵式答案解码 + OCR 容错自愈）**：
>   - 彻底修复了扫描试卷和长题中“多行长选项的后续换行被误当成新题干”导致选项断裂的顽疾，选项开始后所有延续段落自动缝合至所属选项；
>   - 新增密集型与矩阵式答案卡智能解码器（`decodeCompactAnswerMatrix`），支持 `1-5: A B C D A  6-10: C B A D D`、`1~5 BACDA`、`1.A 2.B 3.C 4.D` 以及判断题紧凑符号 `1-5: √ × √` 自动展开并跨段无缝缝合回对应母题；
>   - 针对扫描件 OCR 容易混淆的字符做自愈容错：将全角标点 `1．` 归一，并将行首误识为小写 `l.` 或大写 `I.` 纠偏为 `1.`；
> - **5 大思源笔记导入场景模式预设（Profiles）**：
>   - 支持在从思源笔记导入时自由切换「🎯 智能全能」、「📄 标准试卷」、「📖 读书笔记」、「⚡ 高光挖空」、「📊 表格矩阵」5 大预设；
>   - 标准试卷模式专精章节大题、题号与 A-D 选项，彻底屏蔽正文概念与列表定义，避免试卷导语和考生须知被误当成题目；读书笔记模式专精名词解释、粗体加粗与问答标题提炼；
> - **待入库校对与微调面板体验升级**：
>   - 引入置信度分级筛选胶囊：「全部 (X)」、「🎯 高置信 (Y)」、「⚠️ 待核验 (Z)」；
>   - 提供「🎯 仅勾选高置信题」按钮，瞬间排斥杂质存疑试题，一键快速入库高品质题目；
>   - 提供「⚡ 一键自愈修偏」按钮，批量修正大小写与多余格式标记；
>   - 入库提交按钮实时响应已勾选题目数量，无勾选安全禁用防空写；
> - **思源原生正文编辑器深度联动（斜杠命令直达录题、划选文字右键出题、块引用直达练习）**：
>   - 升级 `/转为试题` Slash 斜杠命令与块标菜单，从跳转首页升级为**直达出题工坊（Manual Studio），自动绑定 `sourceBlockId` 并智能拆分选项与答案**；
>   - 监听思源原生正文划选右键菜单（`open-menu-content`），新增「转为小驴试题（入库）」与「以划选内容为材料 AI 出题」，阅读笔记时随手划词即可就地出题；
>   - 监听双链块引用右键菜单（`open-menu-blockref`），右键任何 `((id))` 试题引用均可一键直达小驴考试独立刷题；
> - **反向深度绑定思源笔记文档（各种方式创建的试题均可双向绑定回思源）**：
>   - 手工出题工坊新增「🔗 绑定思源笔记文档」检索选择器，支持一键选取笔记挂载 `sourceBlockId`，并支持勾选「保存时同步在原笔记末尾追加折叠题块」；
>   - 题目查看与编辑抽屉（QuestionPeekDrawer）全面上线思源双向溯源卡片：清晰显示来源笔记，支持一键「📖 定位原笔记 ↗」精准高亮原段落，支持任意试题随时「换绑笔记」或「写入原笔记」追加折叠自测块，真正打通笔记与题库的双向互通；
>   - 底层新增 `appendQuestionToSiyuanDoc` 与 `formatQuestionForNoteEmbed`，采用思源原生折叠块（`::: details`）排版，答案默认折叠保护，即使卸载插件笔记内依然永久可读；
> - **导入试题全量校对与修改清单（解决只显示入库数量无法预览和修改的问题）**：
>   - 无论是从思源笔记、标签、Word 还是文件文本导入，导入后全面呈现「待入库试题校对与微调清单」；
>   - 完整展示每一道题目的类型标签与题型切换下拉（单选/多选/判断/填空/简答），题干支持行内随时编辑微调；
>   - 选项支持增删修改并直接点击字母圆圈设为标准答案，判断题支持一键对错切换，参考答案与解析实时可改；
>   - 每道题目均有勾选框，支持选择性导入与剔除，杜绝盲目批量写入脏数据；
> - **纸质试卷整卷扫描 OCR 智能切题与缝合导入**：
>   - 批量导入集成「📄 纸质试卷整卷 OCR 导入」，支持整张纸质卷子照片、手机扫描件（或截图直接 Ctrl+V 粘贴）；
>   - 自动识别各大题型章节并继承题型与分值，智能拆分单行水平多选项，并将文末分散的「参考答案与解析」跨段反向自动缝合回母题，切题后直接载入校对清单；
> - **全新题库来源：思源全库标签与闪卡聚合出题（#考点#、#必考#、#真题# 与原生闪卡包）**：
>   - 在导入工作台新增独立「按思源标签与闪卡提取」子分面，支持跨笔记本一键扫描全库带有 `#考点`、`#必考`、`#真题`、`#错题`、`#重点` 等标签的零散内容块；
>   - 完美兼容思源原生闪卡包（Riff Cards / custom-riff-decks）一键转换为独立考试题库；
>   - 转换出的试题自动与思源原生内容块挂载 `sourceBlockId` 双向链接，支持原件秒级回跳与复习定位；
> - **思源笔记全格式穷尽提取引擎升级（告别单格式早退，10 大策略全并发提取与智能排重）**：
>   - 彻底重构从思源文档提取题目管线，废弃原先只要命中一种格式就提前熔断早退的旧逻辑，升级为**全策略并发扫描池**；
>   - 覆盖单选/多选/一行多选项、各类中英文括号答案、自然判断题 `(√)/(×)/(对)/(错)`、标题段落问答结构 `### 什么是死锁？`、列表概念定义卡 `- 术语：解释`、正文粗体定义句 `**术语**是指...`、高亮挖空 `==重点==` 与闪卡语法；
>   - 自动剥离思源导出的 YAML Frontmatter 元数据头，消除第一道题被文档属性干扰的缺陷；
>   - 当针对日常叙述性日记/散文提取时，若无显式题目，自动浮现友好引导横幅，支持一键无缝将整篇笔记载入 AI 出题工作台；
> - **手工出题工坊（Manual Studio）体验升级（智能粘贴拆单 + 题型示例）**：
>   - 醒目集成「⚡ 智能粘贴拆单」功能：支持用户直接将复制的一整道试题文本（包含题干、A/B/C/D 选项、答案、解析、考点）粘贴进文本框，系统秒级自动智能拆分并一键填入所有字段，大幅减少手动复制粘贴字段的繁琐操作；
>   - 新增单选题、多选题、判断题、填空题、简答题 5 大常用模板一键快速填充；
> - **批量导入全面支持 Word (.docx) 直接提取与快捷模板**：
>   - 文件选择支持直接选择 Word 文档 (.docx)，自动解压提取正文段落并自动解析试题预览；
>   - 文本框上方新增单选、多选、判断、高亮挖空、闪卡 5 大常用格式一键插入示例；
> - **首页备战功能区按钮样式统一（消除部分带框、部分不带框问题）**：
>   - 彻底梳理「专项自测与错题消灭」、「概念背诵与全真模考」、「试题录入与题库维护」三大业务面板，统一全部按钮为标准 `.lv-btn sm` 边框按钮，消除此前部分按钮使用 ghost 导致无边框、与有框按钮混排错乱的视觉体验断层；
> - **思源文档连续提取状态复位修复**：
>   - 修复在「从思源文档导入」成功提取一次题目后，连续提取第二篇文档时残留上一次 `importResult` 与 `trialConfirmed` 导致预览卡片未能及时更新的竞态缺陷；
> - **真机 E2E 隔离宿主流水线全方位增强（15/15 全绿）**：
>   - 在 `pnpm e2e:isolated` 中新增第 6 项真机测试：「从思源笔记直接导入题库（自然试卷一行多选项/题干括号答案/自然判断/概念问答多方位全真机提取与读回确认）」，全链路真实落盘验证；
> - **题库试题详情抽屉优化（解决单选/多选无选项问题）**：
>   - 完美兼容思源原生闪卡包（Riff Cards / custom-riff-decks）一键转换为独立考试题库；
>   - 转换出的试题自动与思源原生内容块挂载 `sourceBlockId` 双向链接，支持原件秒级回跳与复习定位；
> - **思源笔记全格式穷尽提取引擎升级（告别单格式早退，10 大策略全并发提取与智能排重）**：
>   - 彻底重构从思源文档提取题目管线，废弃原先只要命中一种格式就提前熔断早退的旧逻辑，升级为**全策略并发扫描池**；
>   - 覆盖单选/多选/一行多选项、各类中英文括号答案、自然判断题 `(√)/(×)/(对)/(错)`、标题段落问答结构 `### 什么是死锁？`、列表概念定义卡 `- 术语：解释`、正文粗体定义句 `**术语**是指...`、高亮挖空 `==重点==` 与闪卡语法；
>   - 自动剥离思源导出的 YAML Frontmatter 元数据头，消除第一道题被文档属性干扰的缺陷；
>   - 当针对日常叙述性日记/散文提取时，若无显式题目，自动浮现友好引导横幅，支持一键无缝将整篇笔记载入 AI 出题工作台；
> - **手工出题工坊（Manual Studio）体验升级（智能粘贴拆单 + 题型示例）**：
>   - 醒目集成「⚡ 智能粘贴拆单」功能：支持用户直接将复制的一整道试题文本（包含题干、A/B/C/D 选项、答案、解析、考点）粘贴进文本框，系统秒级自动智能拆分并一键填入所有字段，大幅减少手动复制粘贴字段的繁琐操作；
>   - 新增单选题、多选题、判断题、填空题、简答题 5 大常用模板一键快速填充；
> - **批量导入全面支持 Word (.docx) 直接提取与快捷模板**：
>   - 文件选择支持直接选择 Word 文档 (.docx)，自动解压提取正文段落并自动解析试题预览；
>   - 文本框上方新增单选、多选、判断、高亮挖空、闪卡 5 大常用格式一键插入示例；
> - **首页备战功能区按钮样式统一（消除部分带框、部分不带框问题）**：
>   - 彻底梳理「专项自测与错题消灭」、「概念背诵与全真模考」、「试题录入与题库维护」三大业务面板，统一全部按钮为标准 `.lv-btn sm` 边框按钮，消除此前部分按钮使用 ghost 导致无边框、与有框按钮混排错乱的视觉体验断层；
> - **思源文档连续提取状态复位修复**：
>   - 修复在「从思源文档导入」成功提取一次题目后，连续提取第二篇文档时残留上一次 `importResult` 与 `trialConfirmed` 导致预览卡片未能及时更新的竞态缺陷；
> - **真机 E2E 隔离宿主流水线全方位增强（15/15 全绿）**：
>   - 在 `pnpm e2e:isolated` 中新增第 6 项真机测试：「从思源笔记直接导入题库（自然试卷一行多选项/题干括号答案/自然判断/概念问答多方位全真机提取与读回确认）」，全链路真实落盘验证；
> - **题库试题详情抽屉优化（解决单选/多选无选项问题）**：
>   - 只读模式下完整呈现选项列表，A/B/C/D 逐行渲染并高亮标出正确项，彻底解决选项消失的问题；
>   - 参考答案与试题解析卡片置顶醒目呈现，支持「遮挡自测 / 揭晓答案」一键翻看，增强复习质感；
> - **学习资料真实正文提取与工坊桥接（Word .docx / 文本全量带入）**：
>   - 实现基于浏览器/Node 原生 `DecompressionStream` 的零依赖 Word (`.docx`) PKZIP 流文本解析引擎，秒级提取 `word/document.xml` 真实段落；
>   - 资料桥接到手工录题与 AI 出题工作台时，智能提取资料文件前 3500 字真实正文与重点笔记全量带入，告别空洞仅有标题的弊端；
> - **思源笔记免 AI 离线超级容错试题提取引擎（覆盖一行多选项与括号答案）**：
>   - 新增 `extractNaturalPaperQuestions`，支持一行多选项（如 `A. xx  B. yy  C. zz  D. ww`）以及题干内括号答案（如 `下列说法正确的是 ( A )` / `质数只有两个因数 ( √ )`）；
>   - 支持单行题号 `1.` / `1、` / `(1)` / `【例题1】`，结合原题干归一化排重机制与自然位置排序，与标准 Aiken/GIFT 引擎无缝互补，离线提取准确率提升至 98% 以上；
> - **文件上传协议修复（解决资料上传失败问题）**：
>   - 修复 `/api/file/putFile` 误传 JSON 导致思源内核报错 `path must not be empty (fatal)` 的严重协议缺陷，全面按思源官方标准重构为 `multipart/form-data`（`postForm`），直接支持二进制 File/Blob 秒级存入 `data/assets`；
> - **做题退出与自由选择权（告别每次进来自动进入题目）**：
>   - 顶部导航栏增加醒目高亮「结束练习」按钮，右侧辅助操作坞增加快捷退出入口；
>   - 首页顶部的未完成练习提示卡重构，提供醒目的「继续做题」与「放弃该次练习」，用户不想做时点一次即可清空并回到清爽状态；
> - **草稿纸默认面积扩大 3 倍**：
>   - 做题页与全真模考草稿纸默认高度由 3 行提升至 8 行（`min-height: 180px`），全量开启 `resize: both !important`，支持向右、向下拉伸；
> - **思源笔记免 AI 离线多格式智能识别强化**：
>   - 新增支持**句末带对错符号自然判断题**识别（如 `质数只有两个因数 (√)` / `所有的偶数都是合数 (×)`）；
>   - 新增支持**思源标题与段落问答结构**识别（如 `### 什么是死锁？\n解释...`）；
>   - 配合原有的 `==高亮挖空==`、`**术语定义**`、Markdown 表格与单选/多选/判断，全面覆盖 95% 以上自然书写笔记，完全不改动原笔记即可离线一键转题；
> - **错题本列表行重构分层（解决图1题目显示错乱）**：
>   - 彻底重构 `.lv-wrong-row`，改为清晰的上下双层结构（上层：序号 + 宽敞题干 + 考点/错因徽章；下层：独立操作工具栏），彻底根治原先 10 个按钮在同一个 flex 里乱折行导致与题干文字混杂重叠的恶疾；
>   - 题干增加容错回退机制，当遇到已移动或缺失的孤儿题目时显示友好提示，绝不直接将内部时间戳 ID 暴露在页面上；
> - **模考与复盘条件弹窗与明确反馈（解决图2）**：
>   - 侧栏点击「模考」时，若题库题量不足 3 题，自动弹出友好弹窗解释全真模考限时交卷与 CBT 组卷规则，引导先录题或创建示例库；
>   - 侧栏点击「复盘」时，若尚未产生作答记录，自动弹出友好弹窗说明三维学情诊断与雷达演算条件，引导完成今日练习；
>   - 点击切换时一并弹出 Toast 操作反馈，彻底杜绝“点击无反应以为功能不能用”的体验断层；
> - **出题页面重排与空间利用优化（①/②/③/⑤）**：
>   - 压缩顶部冗长标题区，调整左右栅格为 `1.6fr : 1fr`，大幅扩充左侧核心出题工作区横向面积，消除空间浪费；
>   - 独立解耦符号工具条与题干标签，彻底消除数理/拼音/音标工具坞与标签重叠错位的严重视觉 Bug；
>   - **无脑出题与入库向导**：新增「⚡ 填入选择题示例」与「⚡ 填入填空题示例」一键模板；底部新增「出题就绪要求清单（题干已填/标准答案已选）」，单选未选答案时支持「⚡ 设 A 为答案」，点击主按钮自动智能兜底选 A 入库，彻底消除按钮不知为何置灰的困惑，主动作明确命名为「入库并存为思源块」与「存为草稿块」；
>   - **自由拉伸增强（⑤）**：所有题干、答案、解析 textarea 全量开启 `resize: both !important`，默认增大最小高度，支持自由向下拉伸与舒适大段书写；
> - **研学资料库强化与闭环应用（④）**：
>   - 上传 Word (.docx)、PDF 等文件后，自动高亮选中新上传材料并弹出明确 Toast 提示，彻底解决“上传后没有反应”的困惑；
>   - 顶部增加醒目的使用说明向导卡片；详情页增加醒目的「带入手工出题工坊」与「带入 AI 智能出题」核心行动面板，让教材讲义真正成为试题来源；
> - **从思源笔记导入彻底强化（⑥核心亮点）**：
>   - 移除原先空搜索词直接返回空数组的阻断逻辑，未输入关键词时默认加载最近更新的全部真实笔记文档（前 100 篇），自动排除内部衍生文档；
>   - 强化多词空格模糊检索（`LIKE` 分词与 `hpath` 路径联合检索），防抖加速至 150ms 实时响应；
>   - 顶部增加格式支持向导（选择题/表格题/高亮划重点填空/加粗术语/::闪卡语法），并展示提取文档与原笔记段落的双向链接绑定；
> - **全面治理图标体系对接思源原生（彻底根治实心黑坨）**：
>   - 强行覆盖思源全局 `svg { fill: currentColor; stroke-width: 0 }` 引起的死黑畸变，全量采用 `fill: none !important; stroke: currentColor !important; stroke-width: 1.7`，与思源笔记官方 litheness 图标体系保持完全一致的透气细致线框质感；
>   - 将 `iconExam`, `iconMock`, `iconReport`, `iconWrongbook` 顶栏/页签图标全量重绘为 24x24 viewBox 的标准线框 symbol；
> - **今日首页（EntryStudioView）重构收敛**：
>   - 彻底去除“阶段一/阶段二/阶段三”的多层抽象概念包装，确立以「今日练习主行动卡（大号开始练习按钮 + 目标环 + 7 日打卡足迹）」为绝对中心；
>   - 下方整合为三大规整的业务卡片网格（专项自测与错题靶向 / 概念背诵与全真模考 / 试题录入与题库维护），彻底消除单行堆砌 10 个按钮导致的错位折行；
>   - 宽屏侧栏（Rail）恢复为 200px 呼吸感桌面布局，中屏自适应 72px 极窄图标模式，文字与图标水平居中基线对齐；
> - **常驻隔离测试环境（独立临时工作区与专属端口）**：
>   - 支持 `--keep` 模式（`pnpm e2e:keep` / `pnpm rig`），测试工作区部署在独立临时目录，端口自动绑定专属独立的 `43921`（避开其他插件隔离端口），后台保持常驻，提供浏览器直达地址 `http://127.0.0.1:43921/stage/build/desktop/` 供随时在线走查体验；
> - **真机隔离 E2E 全链路自动化验收**：新增 `pnpm e2e:isolated`（14 检查点全绿），涵盖 8 类原生文档真实落盘、38 项原生双链 refs 与 29 项 attributes 同步核验，全程 0 页面未捕获异常。

## 0.13.1 (2026-10-31)

### 用户可读摘要

> 本版本为全量存量盘点、核心链路持久化补齐、跨面板交互修复与无障碍门禁收口发版：
> 1. **新增（Features）**：
>    - **全真模考与纸面背诵图片遮挡题（Image Occlusion）渲染**：补齐模考考场与背诵视图对 SVG 非破坏性遮挡图题的完整呈现（背诵揭晓前遮盖目标区域、揭晓后高亮还原）；
>    - **CBM 高危盲区与脆弱伪掌握一键特训**：错题本新增针对「高危盲区」与「脆弱伪掌握」分栏的一键批量重练入口，模考标旗存疑题交卷自动记入 CBM 猜测流并统计每题真实驻留用时（`timeMs`）；
>    - **图片右键 OCR 识题入库闭环**：右键文档图片识别试题后自动以草稿态（`draft`）写入题库并直达内联编辑表单（无库时自动写入手工录题草稿并跳转录题台）。
> 2. **修复（Fixes）**：
>    - **AI 出题与重生成崩溃修复**：修复 `PracticeTab` 生成配置快照引用未定义变量 `attempts` 导致的 `ReferenceError` 崩溃，以及 AI 用量保存异常时误丢弃已生成候选队列的问题；
>    - **导入与资料文件选择器断链修复**：修复 `ImportStudioView` 与 `MaterialsView` 解耦后缺失 `<input type="file">` 绑定导致点击「选择 Excel/CSV」与「上传本地文件」无响应的阻塞缺陷；
>    - **遮挡题、辅助考点与无序多空持久化读回闭环**：补齐 `blockTemplate.ts` 与 `app.ts` 对 `custom-exam-occlusion`、`custom-exam-secondary-kps`、`custom-exam-family` 及 `multiBlank.orderIndependent` 的双向编解码与手工录题保存接线，彻底解决重载后丢失规格的问题；
>    - **错题本空在册态锁死分栏与报告抢救跳转修复**：修复在册错题清零后隐藏「脆弱伪掌握/高危盲区/已消灭/已归档」分栏的问题，默认排序优先置顶高危盲区；修复报告页「一键抢救临界考点」在练习台已挂载时不触发会话的跨页签通信断层；
>    - **快捷键与弹窗焦点修复**：修复模考快捷答题卡 `Escape` 关闭分支不可达死代码、修复三页签重复监听 `Ctrl/⌘+K` 抵消命令面板及路由切换抢占窄屏菜单与表单焦点的竞态、修复收藏失败未捕获 Promise 拒绝。
> 3. **变更与工程门禁（Changes & Quality Gate）**：
>    - **全套门禁零错误零警告**：修复 `ai/task.ts` 双环/STORM 模板类型契约、6 处 `tablist` 容器 `tabindex="-1"` 无障碍属性及 `.lv-studio-tab` 44px 触控尺寸与焦点环；
>    - **自动化验证全绿**：`pnpm guard` 七检全过（233 个测试文件 / 1842 项单测 100% 通过，Svelte 0 错 0 警，ESLint 0 错 0 警，38 个样式文件 0 裸色值），6 套 Playwright 真实浏览器 UI 流走查全绿。

## 0.13.0 (2026-10-30)

### 用户可读摘要

> 本版本为视觉感知层现代化跃迁、全系统可用性闭环修复与设置页心智重构重大发版：
> 1. **新增（Features）**：
>    - **R54 现代设计系统**：落地同族极淡浅底（#f8f8fc）托纯白卡片、20px 几何嵌套递减大圆角、操作（靛紫）与数据（晴空蓝）双色严密分工体系；
>    - **4 倍悬殊数据字阶与深色重音卡**：主数据强化至 36-46px 加粗（tabular-nums），今日计划卡重构为紫玄墨底深色节奏重音卡；
>    - **错题模考特训直通**：错题本组装特训卷（`assembleWrongbookExam`）支持跨 Tab 直接携带专属蓝图进入考场并无缺题开考；
>    - **排版微体积质感与错峰动效**：高 DPI 屏幕 0.5px 微细边框适配、题目列表 25ms 优雅层叠错峰进场、空状态与周打卡几何光晕点缀。
> 2. **变更（Changes）**：
>    - **设置项心智分类分组**：全量 18 项配置按【考期与目标】、【做题偏好】、【AI智能体】、【语音音效】、【生态联动】分类标注默认值，支持秒级搜索过滤并免重启即时生效；
>    - **字重与动效严格规范化**：归一化字重至常规 400、中黑 600、半粗 700 三档，动效收敛为非对称阻尼曲线（进入 140ms / 退出 100ms），支持无障碍零延迟降级。
> 3. **修复（Fixes）**：
>    - **模考蓝图预设重选**：修复标准化考试蓝图选择器套用后未重置导致无法连续重复选择同一预设的缺陷；
>    - **错因快捷键与草稿复制无反馈**：为按键 1-3 记录错因与演草纸复制增加操作成功 Toast 确认与剪贴板受限降级错误提示；
>    - **TSV / Anki 问答卡解析容错**：支持无 #tags 声明的标准 2-3 列 Anki 卡包导入，防误报格式错误；
>    - **填空题零宽字符误判**：答案折叠算法强制剥离 `\u200B-\u200D\uFEFF`，消除网页复制文本看似相同却判错的幽灵问题；
>    - **极窄视口与公式防撑破**：富文本行间公式注入水平滚动保护，答题卡适配弹性网格，消除 ≤360px 宽度下的横向布局撑破。
> 4. **移除（Removals）**：
>    - 彻底清除答题卡当前题持续弹跳的雷达扩散动画（`lv-radar-pulse`），消除视觉压迫；
>    - 清除蓝图表格、快捷键列表与材料定位中的破损感虚线边框（dashed），统一为纯平实线细分割。
> 5. **全流程门禁全绿**：全套自动化单测套件扩充至 228 个测试文件、1768 项单测 100% 全绿通过，生产构建无任何警告。

## 0.12.3 (2026-10-27)

### 用户可读摘要

> 本版本为深度批量解耦重构第三波发版：抽离题目浏览详情抽屉（QuestionPeekDrawer）、批量操作浮岛栏（BrowseBatchActionBar）与题库治理维护抽屉集（BrowseMaintenanceDrawers），主文件行数再降 700+ 行突破 8300 行区间！
> 1. **深度批量解耦（第三波）：全库浏览视图三大核心抽屉完全解耦，主文件净减 700+ 行**：
>    - 抽离 `QuestionPeekDrawer.svelte`（题目详情与全能操作抽屉，封装多维自测遮挡、CTT 试题质量分析、作答回执下钻与 FSRS 闪卡制卡，解耦 450+ 行）；
>    - 抽离 `BrowseBatchActionBar.svelte`（全库批量浮岛悬浮操作栏，封装批量特训、双栏试卷打印与教案作业单导出，解耦 50+ 行）；
>    - 抽离 `BrowseMaintenanceDrawers.svelte`（大纲树、考点同义治理、纸笔回录、元数据勘误、批量修改、健康诊断与重复题簇合并 6 合 1 治理抽屉集，解耦 410+ 行）；
>    - 累计消减逾 2300 行代码，`PracticeTab.svelte` 从万行巨石全面收敛至 8320 行；
> 2. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.12.2 (2026-10-27)

### 用户可读摘要

> 本版本为深度批量解耦重构持续突破发版：抽离批量导入、纸面背诵与错题本三大巨石子视图，主文件行数再次暴降 600+ 行至 9000 行区间！
> 1. **深度批量解耦（第二波）：主文件再减 600+ 行**：
>    - 抽离 `ImportStudioView.svelte`（批量导入工坊，涵盖 Excel/CSV/Aiken、思源文档批量提取与划重点挖空出题，解耦 360+ 行）；
>    - 抽离 `ReciteStudioView.svelte`（纸面背诵视图，涵盖进度伴读、忘却重练、自评按键与回执，解耦 125+ 行）；
>    - 抽离 `WrongbookStudioView.svelte`（错题本攻坚工作台，涵盖在册/已消灭/已归档、错因多维筛选与导出重测卷，解耦 155+ 行）；
>    - 累计消减逾 1600 行代码，组件模块化率大幅提升；
> 2. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.12.1 (2026-10-27)

### 用户可读摘要

> 本版本为深度批量解耦重构发版：四大核心子视图（手工录题/AI命题/学习资料/工坊导航）彻底模块化，主文件代码大幅瘦身 1000+ 行！
> 1. **深度批量解耦：突破万行大关，主文件降至 9600 行以内**：
>    - 抽离 `ManualStudioView.svelte`（手工录题工坊与实时题面双栏预览组件，解耦 330+ 行）；
>    - 抽离 `AiStudioView.svelte`（AI 智能命题与收件箱审核组件，解耦 200+ 行）；
>    - 抽离 `MaterialsView.svelte`（参考教材资料与个人笔记库组件，解耦 120+ 行）；
>    - 抽离 `StudioSubNav.svelte`（出题工作台统一子导航组件）；
>    - 将工坊与资料库通用布局收敛至 `lv-base.scss`，彻底消除主文件内的冗余样式与状态；
> 2. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.12.0 (2026-10-27)

### 用户可读摘要

> 本版本为里程碑发版：教师教研与备课工作台（TeacherWorkspaceView）组件级物理彻底解耦与教研分层印卷中心重构。
> 1. **教师教研专属工作台组件级物理彻底解耦**：
>    - 抽离出独立的 `TeacherWorkspaceView.svelte` 专属视图组件，彻底分离学员日常刷题看板与教师教研备课工作台；
>    - 封装教研出版与分层印卷中心（A4 双栏印刷/教师讲义教案/课后分层作业单）、命题与知识库工坊、题库归档与协作分发三大核心分区；
>    - `PracticeTab.svelte` 核心代码再降 140+ 行，累计八期解耦重构使万行巨石架构显著优化；
> 2. **试题质量诊断与一键修订闭环**：
>    - 教师工作台无缝直达全库试题区分度与难度系数体检，支持一键导出区分度 CSV 与高危题目修订；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.99 (2026-10-27)

### 用户可读摘要

> 本版本为大题共用材料上下文组件（MaterialGroupContextCard）解耦重构与材料组切题展开状态记忆发版。
> 1. **大题共用材料组切题展开状态记忆实装**：
>    - 彻底根治材料分析大题切题时材料被强制折叠的痛点，在同一材料组的小题之间穿梭跳转时自动保持展开状态与内联平滑滚动，免除反复手动展开；
> 2. **PracticeTab 巨石组件模块化重构解耦（第八期）**：
>    - 抽离出独立的 `MaterialGroupContextCard.svelte` 材料组上下文组件，封装材料标题、大题标识、折叠切换与兄弟小题状态导航条；
>    - 单体组件结构持续清晰精简；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.98 (2026-10-27)

### 用户可读摘要

> 本版本为小组延迟批次复盘小结卡组件（GroupBatchSummaryCard）解耦重构与错题本排序偏好持久化发版。
> 1. **错题本多维排序（最新错题/错次降序/考点聚类）偏好持久化实装**：
>    - 错题队列排序选择器全面对齐本地持久化存储（`lv-exam/wrong-sort`），跨会话与页面重载后无缝记忆并恢复用户的攻坚排序视角；
> 2. **PracticeTab 巨石组件模块化重构解耦（第七期）**：
>    - 抽离出独立的 `GroupBatchSummaryCard.svelte` 小组延迟批次复盘小结卡组件，封装阶段小结、正确率与逐题对错清单；
>    - 持续提升架构清晰度与组件解耦率；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.97 (2026-10-27)

### 用户可读摘要

> 本版本为听说跟读评测反馈胶囊组件（SpeechEvalCapsule）抽离解耦与背诵台发音评测闭环发版。
> 1. **纸面背诵模式语音跟读录音评测反馈闭环实装**：
>    - 背诵台题干下方无缝对齐跟读录音评测反馈胶囊，学生在背诵复习时录音即可即时比对发音匹配度并获得点播建议；
> 2. **PracticeTab 巨石组件模块化重构解耦（第六期）**：
>    - 抽离出独立的 `SpeechEvalCapsule.svelte` 听说发音评测反馈组件，消除做题台与背诵台重复模板；
>    - 持续为单体文件瘦身，提高组件复用度；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.96 (2026-10-27)

### 用户可读摘要

> 本版本为演算草稿纸浮层（ScratchpadDrawer）解耦重构与思源超级块原位定位回跳增强发版。
> 1. **思源笔记超级块原位定位回跳（siyuan://blocks）能力实装**：
>    - 题目详情 Peek 抽屉升级精准原位定位机制，通过思源原生块协议直跳至具体题目超级块，并自动触发高亮闪烁聚焦；
>    - 彻底解决长文档中滚轮寻找特定考题困难的痛点；
> 2. **PracticeTab 巨石组件模块化重构解耦（第五期）**：
>    - 抽离出独立的 `ScratchpadDrawer.svelte` 演算草稿纸浮层组件，封装单题/全卷共享草稿切换、复制、清空与公式速查表；
>    - 主文件复杂度持续下降，代码结构更加清晰健壮；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.95 (2026-10-27)

### 用户可读摘要

> 本版本为做题答题卡进度网格弹窗（SessionSheetModal）解耦重构与变式题母题反链溯源闭环发版。
> 1. **变式题衍生与思源母题双向反链溯源闭环实装**：
>    - 题目详情抽屉一键【衍生变式题】时，自动注入当前考题在思源笔记中的超级块反链 `((blockId '母题原题'))`；
>    - 自动保留母题解析与题干变式标识，形成“母题原理理解 ➔ 变式拓展衍生 ➔ 思源笔记回溯”的拓扑闭环；
> 2. **PracticeTab 巨石组件模块化重构解耦（第四期）**：
>    - 抽离出独立的 `SessionSheetModal.svelte` 会话答题卡进度网格组件，剥离主文件内答题卡弹窗模板与逐题对错状态判定；
>    - 持续提升主页面加载与组件响应速度；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.94 (2026-10-27)

### 用户可读摘要

> 本版本为空态启程中心思源笔记智能提取直通与题库画廊弹窗（BankGalleryModal）解耦重构发版。
> 1. **全场景自主研学启程中心交互升级**：
>    - 空题库页面增设【从思源笔记智能提取试题】一键直通通道，帮助用户零阻碍将个人笔记与日常日记转化为自测题库；
>    - 增设已有题库切换快捷入口，多题库流转更自然；
> 2. **PracticeTab 巨石组件模块化重构解耦（第三期）**：
>    - 抽离出独立的 `BankGalleryModal.svelte` 题库管理与场景画廊弹窗组件，解耦题库过滤、搜索、创建与同步等 100+ 行紧耦合模板与状态；
>    - 持续为单体文件瘦身，改善架构健康度与长期维护体验；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.93 (2026-10-27)

### 用户可读摘要

> 本版本为做题台浮岛悬浮底座（Floating Dock）聚拢跟手微质感升级与快捷键速查弹窗（ShortcutsHelpModal）解耦重构发版。
> 1. **做题台浮岛悬浮底座（Floating Dock）微质感与手感升级**：
>    - 落实快门中枢交互打磨建议，吸收小驴闪卡（siyuan-lv-cards）浮岛悬浮药丸底座设计理念；
>    - 作答动作区重塑为 20px Bento 圆角微浮岛底座，注入深邃毛玻璃与精细内嵌高光描边，按钮升级为饱满药丸键帽并自带 0.97x 触控微弹性回弹，大幅提升长题面下的连续作答手感；
> 2. **PracticeTab 巨石组件模块化重构解耦（第二期）**：
>    - 抽离出独立的 `ShortcutsHelpModal.svelte` 快捷键速查弹窗组件，剥离弹窗模板与配套样式；
>    - 彻底净化主文件状态，持续优化 Svelte 编译与维护性能；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.92 (2026-10-27)

### 用户可读摘要

> 本版本为错题本顽疾错题一键推送到闪卡（Wrongbook to FSRS）高光操作实装与做题结算卡组件（PracticeDoneCard）解耦重构发版。
> 1. **顽疾死角错题（Leech，连错≥2次）一键推送到闪卡（Wrongbook to FSRS）实装**：
>    - 落实快门中枢生态深化建议，对做错 2 次以上的顽疾错题，在错题列表中提供专属高光【推闪卡】动作按钮；
>    - 激活“🔥 顽疾题”筛选时，顶栏推送到闪卡按钮自动高亮为 Primary 强调态（“顽疾推闪卡”），支持单题与批量精准注入小驴闪卡（siyuan-lv-cards）卡包进行 FSRS 间隔攻坚；
> 2. **PracticeTab 巨石组件模块化重构解耦（第一期）**：
>    - 抽离出独立的 `PracticeDoneCard.svelte` 纯净战报结算组件，解除主文件内近 170 行紧耦合模板代码；
>    - 提高组件复用度与可测试性，大幅优化 Svelte 编译性能；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.91 (2026-10-27)

### 用户可读摘要

> 本版本为思源 3.8.9-beta.2 新建示例题库瞬态 metadata not ready 自动自愈修复、思源文档提取“缺少 ANSWER 行”友好化升级、长文划词制卡协议（Extract to Quiz）与学情薄弱考点生态反哺发版。
> 1. **思源 3.8.9-beta.2 瞬态 metadata not ready 自愈重试机制实装**：
>    - 针对思源新内核在新建笔记本与文档异步初始化时可能返回 `document metadata is not ready` 的瞬态问题，在 `HttpTransport` 传输层将其精准识别为 `retryable` 并实施退避重试；
>    - `ensureDoc` 编排层增加 3 次弹性自愈与 SQL 查验重试，新建笔记本后加入 200ms 异步挂载缓冲，彻底根治示例题库创建被阻断的痛点；
> 2. **思源笔记提取题库智能容错与“缺少 ANSWER 行”消除**：
>    - 解决用户从普通日记或无题笔记批量提取时，底层 Aiken 解析器抛出令人困惑的“缺少 ANSWER 行”生硬错误；
>    - 深度接入阅读切片制卡引擎，支持普通笔记中的概念术语定义与列举项自测题提取；无题目时统一转换为清晰温和的领域引导提示；
> 3. **生态长文划词制卡出题提取协议（Extract to Quiz）与服务桥实装**：
>    - `LvExamBridgeApi` 新增 `extractToQuiz` 公开方法，支持小驴拾遗及外部插件直接将精读划词内容注入出题工坊，并自动关联 `((sourceBlockId))` 反链；
> 4. **学情薄弱考点（正确率<60%）生态反哺广播实装**：
>    - 刷题与模考结算时纯函数自动统计正确率不足 60% 的考点列表，并派发 `lv-exam:weakness-alert` 生态广播，驱动闪卡与拾遗动态调整漫游权重；
> 5. **思源暗色模式与纯黑主题选项卡片质感升级**：
>    - 升级暗色模式 `--lv-inset-card` 包含 `0.8px` 精细边框，防止纯黑主题下大选项边缘与背景粘连；
> 6. **全流程门禁全绿**：全套单测 181 个测试文件、1411 项单测全部通过。

## 0.11.90 (2026-10-27)

### 用户可读摘要

> 本版本为全真模考场标准生态事件（lv-exam:session-ended）联邦规范落地、英文文档全景翻新与仓库卫生加固发版。
> 1. **全真模考场（MockTab）小驴生态联邦标准事件广播实装**：
>    - 彻底补齐交卷成功后向全局 `window` 派发 `lv-exam:session-ended` CustomEvent 的生态信封；
>    - 严格遵循中枢安全规范：信封载荷只携带 `sessionId`、`mode`、`total`、`correct`、`wrong` 聚合计数，严禁题干正文泄漏；
>    - 彻底打通与小驴打卡、小驴雷切等兄弟插件在全真模考场景下的联邦联动；
> 2. **英文文档与状态总账全量翻新重构**：
>    - 全面重写 `README.en-US.md`，对齐最新插件名称 `Lv Study (Beta)` 与全场景研学中枢定位；
>    - 消除落后 80+ 个版本的严重信息断层，系统补齐听说录音评测、试卷打印排版、通关地图、双角色工作台等核心能力介绍；
>    - 刷新 `docs/STATUS.md` 与中英文 README 单测通过徽标（1407 passed）；
> 3. **仓库卫生与构建忽略加固**：
>    - 在 `.gitignore` 中补充构建与发版哈希清单 `SHA256SUMS` 忽略规则，彻底消除本地未跟踪文件污染；
> 4. **全流程门禁全绿**：全套单测 181 个测试文件、1407 项单测及架构/样式检查 100% 全部通过。

## 0.11.89 (2026-10-27)

### 用户可读摘要

> 本版本为多语言听说录音跟读评测引擎实装与发音匹配即时反馈版本。
> 1. **多语言发音跟读评测算法引擎（speechEval.ts）实装**：
>    - 接入纯函数编辑距离与字符匹配算法，智能过滤标点与大小写，计算 0-100% 发音匹配得分；
>    - 提供【优秀 / 良好 / 需练习】三级发音精准诊断与改进点拨；
> 2. **做题台与背诵台【🎙️ 录音跟读测评】交互闭环实装**：
>    - 核心操作坞新增麦克风跟读录音按钮，自动对齐语言元数据（`en-US`、`zh-HK`、`zh-CN`）；
>    - 麦克风录制完成后即时在题面下方呈现识别文本与匹配度反馈胶囊；
>    - 达到 80% 优秀分值时自动伴随清脆通关音效；
> 3. **全流程门禁全绿**：全套单测 181 个测试文件、1406 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.88 (2026-10-27)

### 用户可读摘要

> 本版本为 K12 拼音声调智能转换判分与错题清零纯净重测卷实装版本。
> 1. **K12 语文拼音填空声调转换算法（pinyinToNumbered）实装**：
>    - 彻底解决普通键盘无法输入带调字母的痛点，输入数字调（如 `qie4`）与带调拼音（如 `qiè`）自动互通判分；
>    - 全面覆盖汉语拼音 a/o/e/i/u/ü 四声调转换与轻声容错；
> 2. **错题本【错题清零纯净重测卷】（buildWrongbookRetestSheetPro）实装**：
>    - 错题本新增一键导出 A4 双栏纯净重测卷通道；
>    - 包含学生姓名班级填写栏、错题清零目标条、错题重练标识、答题书写区与二次订正反思框（绝无答案泄漏）；
> 3. **全流程门禁全绿**：全套单测 180 个测试文件、1400 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.87 (2026-10-27)

### 用户可读摘要

> 本版本为复盘学情中心阶段通关学习地图（Roadmap）与核心阻断溯源关键链实装版本。
> 1. **学情中心【阶段通关学习地图】（Clearance Roadmap）实装**：
>    - 考点掌握度面板新增第 3 呈现分面【通关地图】；
>    - 接入考点前后拓扑因果关系推演引擎（`app.planClearanceStudy`），自底向上划分攻坚阶段；
>    - 展示各阶段考点掌握度分布状态（已牢固/薄弱/学习中/未练习）与阶段总题量；
>    - 每个阶段提供专属【⚡ 攻坚本阶段】快捷按钮，直接拉起靶向特训；
> 2. **🚨 核心阻断溯源关键链（Critical Bottleneck Chain）直观预警**：
>    - 自动检出导致后续高阶考点受阻的底层源头瓶颈，以箭头拓扑链清晰串联；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.86 (2026-10-27)

### 用户可读摘要

> 本版本为主观题全真稿纸横线背景模式、练习结算全对通关卡片与端到端交互加固版本。
> 1. **模考主观题全真信纸横线背景模式（.lv-textarea--ruled）实装**：
>    - 考场简答与论述题作答框支持一键切换 28px 规范信纸横线背景；
>    - 完美适配公考申论、教资主观分析与高校文理综合大题作答排版；
> 2. **练习结算页（sessionDone）全对通关卡片与下阶段导学闭环**：
>    - 当单次练习 100% 正确无错题时，呈现金色全对通关高光 Bento 卡片；
>    - 提供一键【前往全真模拟考场检验】与【查看学情能力雷达】导学通道；
> 3. **全流程门禁全绿**：全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.85 (2026-10-27)

### 用户可读摘要

> 本版本为全真模考场（MockTab）富文本渲染、考场朗读与手工录题多学段符号坞实装版本。
> 1. **全真模考场（MockTab）题面 Markdown 与 LaTeX 富文本渲染补齐**：
>    - 彻底修复模考做题阶段仅渲染纯文本、导致高等数学微积分公式与粗体无法排版的缺陷；
>    - 接入 `app.renderStem` 完整渲染 LaTeX 公式与高亮 Markdown；
>    - 题目元数据展示区补齐幼小拼音与英语国际音标（IPA）发音胶囊；
> 2. **考场操作栏字号多档微调与外语语音朗读试听**：
>    - 考场顶部操作坞新增字号微调微胶囊（`A` 标准 16px / `A⁺` 大号 19px / `A²⁺` 特大 22px），偏好持久化；
>    - 支持一键朗读题干与选项（带语言自动识别），满足外语听读与自测需求；
> 3. **手工录题工坊多学段符号坞（三合一工具箱）实装**：
>    - 录题工坊题干上方符号坞扩充为三分类切换滑块：
>      - `📐 数理`：上标 $x^2$、根号 $\sqrt{x}$、分式 $\frac{a}{b}$、求和 $\sum$、积分 $\int$、极限 $\lim$、偏导 $\partial$ 等；
>      - `🔤 拼音`：幼小拼音四声调（`ā á ǎ à`、`ō ó ǒ ò`、`ē é ě è`、`ī í ǐ ì`、`ū ú ǔ ù`、`ǖ ǘ ǚ ǜ`）；
>      - `🗣️ 音标`：英语国际音标（`ˈ ˌ ə æ ʌ θ ð ʃ ʒ ŋ ɪ ʊ ɔː`）；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.84 (2026-10-27)

### 用户可读摘要

> 本版本为中级考证与高数全真蓝图预设实装及全线依赖安全升级版本。
> 1. **全真模考蓝图预设库扩充（中级会计职称 & 大学高等数学）**：
>    - 新增《全国会计专业技术资格 · 中级会计实务》全真模拟卷蓝图（单选 10 题 + 多选 10 题 + 判断 10 题，标准 120 分钟）；
>    - 新增《大学高等数学与微积分 · 期末考与考研高数模拟卷》蓝图（单选 10 题 + 填空 8 题 + 综合论述 4 题，覆盖极限、导数、不定积分、微分方程）；
> 2. **核心依赖安全与构建链前沿升级（Dependabot PR 全部归口合入）**：
>    - 升级 Svelte 5.57.2、Playwright Core 1.64.1、Prettier 3.9.10、ESLint Plugin Svelte 3.23.1 与 @types/node 26.6.5；
>    - 彻底保持 GitHub 仓库依赖健康度全绿；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.83 (2026-10-26)

### 用户可读摘要

> 本版本为复盘学情报告（ReportTab）教师教研与备考学员角色专属工作台解耦与试题区分度质量诊断实装版本。
> 1. **学情报告【试题区分度与质量】（Item Discrimination）教研诊断工作台实装**：
>    - 教师模式下新增专属【试题区分度与质量】第 4 分区，完整融合经典测验理论（CTT）；
>    - 展示全库平均区分度 $\bar{D}$、平均通过率 $\bar{P}$、高置信度题目数与异常预警数；
>    - 呈现 Ebel 标准 5 级质量分布胶囊（优良/良好/临界/偏低/负区分度异常）；
>    - 检出负区分度与低效干扰项异常题目列表，支持一键跳转题目排查与修改；
>    - 支持一键导出全库试题难度与区分度诊断 CSV 结构化文件；
> 2. **复盘顶栏工具按钮按学员与教师角色专属解耦分流**：
>    - **教师模式**：提供【区分度 CSV】·【通关导学案】·【全景学情战报 (HTML)】；
>    - **学员模式**：提供【勋章墙】·【完备度体检】·【全景学情战报 (HTML)】；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.82 (2026-10-26)

### 用户可读摘要

> 本版本为学习资料库思源块链接智能解析、做题字号多档微调与抗遗忘背诵抢救通道实装版本。
> 1. **学习资料库（materials）思源块链接（`siyuan://blocks/xxx`）智能解析**：
>    - 登记资料链接时，自动识别思源块链接或块 ID，秒级通过内核 SQL 查询并自动补全所属笔记标题；
>    - 资料与笔记带入手工出题或 AI 出题增加明确的操作反馈 Toast；
> 2. **做题台与背诵台【字号多档微调】（Typography Zoom）**：
>    - 核心学习与背诵操作坞新增字号微调微胶囊（`A` 标准 16px / `A⁺` 大号 19px / `A²⁺` 特大 22px），偏好持久化记忆，全面提升幼小拼音识字与视力敏感群体的阅读舒适度；
> 3. **艾宾浩斯抗遗忘记忆急救【背诵抢救】通道实装**：
>    - 核心考点记忆留存跌破 35% 临界线时，新增一键开启【背诵抢救】，支持不看答案先回忆的主动提取流；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.81 (2026-10-26)

### 用户可读摘要

> 本版本为全场景研学（K12全科、大学硕博、职业考证、多语言）示范题库与蓝图预设分组全面落地发版。
> 1. **K12 基础教育全科题库（k12Sample.ts）实装**：
>    - 涵盖小学语文古诗拼音注音、初中物理欧姆定律、初中化学质量守恒、高中高数导数切线与动能定理；
> 2. **大学与考研硕博高等学术题库（higherSample.ts）实装**：
>    - 涵盖高等数学微积分基本定理与二阶导数极值、线性代数可逆矩阵与线性相关性、考研马哲唯物辩证法核心规律与学术英语连接词；
> 3. **全真模考蓝图预设（EXAM_BLUEPRINT_PRESETS）`<optgroup>` 分组归类**：
>    - 下拉框重构为【📜 职业考证】·【🎓 大学与考研硕博】·【🎒 K12 基础教育】·【🎯 公务员与法考】·【🗣️ 语言与微测验】五组清晰大类；
> 4. **题库画廊与空态直通车 5 大学段全面对齐**：
>    - 支持一键创建 5 大学段原创示范题库并自动绑定场景分类；全套单测 180 个测试文件、1399 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.79 (2026-10-26)

### 用户可读摘要

> 本版本为学员备考与教师教研双角色专属工作台彻底解耦与功能融入版本。
> 1. **【备考学员模式】与【教师教研模式】专属界面彻底解耦**：
>    - 彻底分离学员刷题与教师教研界面，消除单屏信息冲突与认知混乱；
>    - **备考学员模式（Student）**：纯净专注于“输入内化 ➔ 概念背诵 ➔ 碎片自测 ➔ 全真模考 ➔ 错题消灭”五步闭环，屏蔽教研讲义杂音；
>    - **教师教研模式（Teacher）**：打造【教师备课与命题教研中枢】，完整融入：
>      - 模块一【教研出版与分层印卷中心】：A4 双栏卷印刷、教师讲义教案卷、课后作业单、全库区分度诊断；
>      - 模块二【命题与知识库工坊】：手工录题公式坞、试卷批量导入、AI 命题审校收件箱、资料秒级切片；
>      - 模块三【题库归档与分发】：整套题册同步思源原生文档、友谊赛挑战码、题库包导出；全套单测 180 个测试文件、1397 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.78 (2026-10-26)

### 用户可读摘要

> 本版本为学习全生命周期流程（理解背诵/日常自测/实战模考/学情复盘）融入与键盘文件选择器加固版本。
> 1. **学习全生命周期流程（3 大阶段跑道）主屏融入**：
>    - 阶段一【⚡ 日常自测与精练】：快速刷题、每日一练、错题攻坚；
>    - 阶段二【🌱 概念内化与背诵】：纸面背诵、冲刺加练、好题特训、易混排雷；
>    - 阶段三【⏱️ 全真模考与实战】：全真限时模考场、CBT 答题卡、A4 双栏试卷印刷；
>    - 主标题动态关联题库场景标签（`🎯 资格考证` / `🗣️ 多语言` / `🎓 大学学术`），确立“先输入理解，再背诵内化；既有日常自测，亦有全真模考”的完整认知闭环；
> 2. **无障碍键盘选择器原生激活（filechooser）加固**：
>    - 批量导入与资料上传按钮显式增加 Enter/空格键盘激活处理器，无障碍与键盘盲打调用 100% 稳定响应；全套单测 180 个测试文件、1397 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.77 (2026-10-26)

### 用户可读摘要

> 本版本为解决“页面混乱不知所措”系统性重塑主工作区、升维全学段研学启程中心版本。
> 1. **主工作区状态彻底解耦（彻底消灭0题仪表盘乱象）**：
>    - 彻底修复题库无题时下方仍堆叠渲染空任务、0题周节奏、0/10目标与全部灰色禁用模式的逻辑缺陷；
>    - 空题库时升级为优雅、专注的【小驴学习 · 全场景自主研学启程中心】；
> 2. **全学段研学体系顶层融合漏斗（K12基础/大学硕博/职业考证/多语言）**：
>    - 横向四大 Bento 漏斗矩阵：
>      - 🎒 **K12基础教育**：幼小衔接、小学基础学科、初中中考冲刺、高中高考全科；
>      - 🎓 **大学与考研硕博**：高等数学微积分、线性代数、四六级、考研政治专业课；
>      - 📜 **职业资格考证**：教师资格证（教资）、基金从业资格、中级职称（会计/经济师）；
>      - 🗣️ **多语言研学**：英语雅思核心词汇（IPA音标/en-US发音）与粤语实用日常口语；
>    - 下方直接对接思源笔记与 Excel/CSV 批量导入与手工录入；
> 3. **顶栏与侧栏信息架构重构**：
>    - 顶栏精简为三段式经典架构，去除冗余按钮堆叠；全套单测 180 个测试文件、1397 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.76 (2026-10-26)

### 用户可读摘要

> 本版本为 TTS 语音朗读 Markdown/LaTeX 杂音过滤与模态确认弹窗优雅换行修复版本。
> 1. **TTS 语音合成纯文本净化（ttsCleanText）修复**：
>    - 朗读引擎新增过滤逻辑，自动剥离题干与解析中的 Markdown 符号（`#`、`**`、`==`）、HTML 标签、思源 IAL 块属性与 LaTeX `$` 标记，保留数学等号 `=`；
>    - 彻底杜绝 TTS 语音引擎将格式标记念出杂音、怪声或断句不顺；
> 2. **模态确认弹窗（confirmDialog）段落排版加固**：
>    - 弹窗内容容器补全 `white-space: pre-wrap; line-height: 1.6` 样式，模考交卷防漏答题号提醒与破坏性确认弹窗自动保持段落层次分明；全套单测 180 个测试文件、1397 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.75 (2026-10-26)

### 用户可读摘要

> 本版本为多语言研学（英语/粤语双主导）、从业资格认证（教师资格证/基金从业资格）与 K12 升学体系顶层融合实装版本。
> 1. **语言类学习全面升级（英语 + 粤语双主导）**：
>    - 新建并实装英语核心研学题库（`englishSample.ts`），涵盖雅思学术高频词汇、商务职场交际、标准 IPA 国际音标与 en-US 真实发音元数据；
>    - 与经典粤语日常口语库并列，形成双轨语言自测与听读背诵体系；
> 2. **从业资格与 K12 升学体系深度融入**：
>    - 实装教师资格证（NTCE 职业理念/职业道德）与基金从业人员资格考试（法律法规/信义义务/适当性）原创示范题库（`qualificationSample.ts`）；
>    - 试卷蓝图预设库（`examPresets.ts`）新增《教师资格证 · 综合素质》、《基金从业资格 · 基金法规》、《大学英语 CET 突破卷》与《K12 初高中综合摸底卷》四大专业组卷蓝图；
> 3. **顶层场景选择漏斗与题库画廊直通车**：
>    - 题库画廊弹窗与首页空态重塑为顶层场景漏斗：【🎯 资格认证】·【🗣️ 英语研学】·【🇭🇰 粤语研学】·【🧠 综合通识】，一键秒级创建开练；全套单测 180 个测试文件、1396 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.74 (2026-10-26)

### 用户可读摘要

> 本版本为纸面背诵模式自动伴读与结算完成闭环升级版本。
> 1. **背诵模式新增【自动伴读】（Auto-TTS）**：
>    - 顶部操作坞新增自动伴读开关，切题自动朗读题干，揭晓自动朗读正解，双手受限或通勤散步场景沉浸式学习体验大幅跃升；
> 2. **背诵完成页（reciteDone）闭环重塑**：
>    - 存在忘却卡时以 Bento 卡片高亮展示【立即重背忘却卡 (Primary)】与【推送到闪卡】、【加待办重练】次级操作；
>    - 全通关时展示【完美记忆通关】并提供开启下一轮与查看学情报告通道；全套单测 179 个测试文件、1392 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.73 (2026-10-26)

### 用户可读摘要

> 本版本为题目抽屉衍生变式题、模考交卷防漏答题号提醒与学情薄弱考点专项特训闭环版本。
> 1. **题目详情抽屉（peek drawer）新增【衍生变式题】**：支持一键将当前考题载入手工录题台，保留完整题干、选项、答案与考点元数据，并标记为草稿变式题，大幅提升出题与考点发散效率；
> 2. **全真模考场（mock）提前交卷防漏做强提醒**：当考场存在未答题目时，交卷弹窗明确列出具体未答题号（如“第 3、7、14 题”），彻底杜绝考生误触交卷漏题；
> 3. **学情报告（report）薄弱考点榜新增【专项特训】**：薄弱考点排行榜中直接嵌入专项特训一键发起按钮，无需跨页检索，立刻拉起该考点的专属攻坚做题台；全套单测 179 个测试文件、1392 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.72 (2026-10-26)

### 用户可读摘要

> 本版本为思源笔记原生块（表格题表、折叠卡、粗体概念定义）无痛转换引擎全面实装版本。
> 1. **思源 Markdown 表格题表无痛提取**：
>    - 原生支持思源笔记中的 Markdown 题目表格（含 `| 题目 | 选项A-D | 答案 | 解析 | 考点 |` 或 `| 单词 | 释义 |`），自动映射为选择题与填空题；
>    - 兼容含或不含分割行（`|---|`）的各类表格排版；
> 2. **思源折叠问答块与粗体概念定义卡智能转换**：
>    - 完美支持思源折叠块自制问答卡（`<details><summary>问</summary>答</details>`），问题与答案自动解耦；
>    - 兼容读书笔记常见概念卡（`**概念术语**：定义内容`），自动转换为标准简答题与自评题；全套单测 179 个测试文件、1392 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.71 (2026-10-26)

### 用户可读摘要

> 本版本为思源笔记导入题库能力全面进化与候选多选提取体验升级版本。
> 1. **思源原生文档提取引擎（siyuanDocImporter）重大增强**：
>    - 兼容思源超级块（`{{{row` / `{{{col`）与标题行前缀（`### 1.`），彻底杜绝格式干扰；
>    - 任务列表复选框智能识别（`- [x] B. 选项` 自动提取为标准答案 B 并规范化列表）；
>    - 原生高亮挖空（Cloze）兜底：当阅读笔记无标准题号但包含 `==重点==` 时，自动提取为交互填空题；
> 2. **思源文档导入 UI 多选批量提取支持**：
>    - 搜索候选列表高度放宽至 360px，支持复选框勾选特定文档批量提取（`☑ 提取已选 (n)` 与 `☑ 全选`）；
>    - 空搜索时默认展示最近编辑更新的笔记，无感直达；全套单测 179 个测试文件、1390 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.70 (2026-10-26)

### 用户可读摘要

> 本版本为学情复盘呈现形式胶囊坞与 AI 候选审核批量工具栏升级版本。
> 1. **学情报告（report）呈现形式切换滑块坞化**：将考点掌握度的【图表雷达 (Chart)】与【表格清单 (Table)】呈现形式重构为结构化胶囊滑块坞（.lv-session-dock），完全对齐设计规范；
> 2. **AI 出题工作台（ai）候选审核批量清空与采纳工具栏**：候选审核池增加批量清空队列与批量采纳状态栏，消除堆叠与误点；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.69 (2026-10-26)

### 用户可读摘要

> 本版本为错题本多维排序机制与长材料阅读区域最大高度保护落地版本。
> 1. **错题本（wrongbook）多维动态排序落地**：错题队列新增多维排序选择器（最新错题优先 / 犯错频次降序 / 按考点聚类），支持精准聚焦连续失误的高频顽固考点；
> 2. **长材料题（material）卷面高度防护与就地滚动优化**：阅读材料展开后限制最大高度为 280px 并开启平滑内联滚动，彻底杜绝长篇材料将下方题目与选项无限推离视区；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.68 (2026-10-26)

### 用户可读摘要

> 本版本为手工录题理科符号快捷插入条、做题主观题横线纸质感与快捷键四分类滑块坞落地版本。
> 1. **手工出题（manual）常用 LaTeX 与理科符号工具栏落地**：在题干上方新增微型快捷插入坞（x² / √x / a/b / ∑ / ∫ / π / α / β / θ / ± / ≤ / ≥ / ∞），手写数学物理公式一键点选录入；
> 2. **做题台（session）主观题横线稿纸背景（lined paper）切换**：主观题作答框支持一键切换真实信纸横线背景模式，文字与格线精准对齐，沉浸感大幅增强；
> 3. **快捷键速查（hotkeys）四分类滑块坞化**：弹窗重构为【全部 / 做题台 / 纸面背诵 / 全局导航】四组交互 Tab，告别混杂滚动；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.67 (2026-10-26)

### 用户可读摘要

> 本版本为题库中心场景分类过滤坞、题库浏览悬浮批量操作坞与学情四象限可交互下钻落地版本。
> 1. **题库管理中心（bankHub）场景分类过滤坞落地**：题库画廊弹窗顶部增设场景分类胶囊坞（全部/备考/语言/教研/通识），支持根据分类快速筛选题库资产；
> 2. **题库浏览（browse）底部悬浮批量操作坞与学情报告（report）四象限下钻**：
>    - 批量模式下长列表勾选题目的同时，底部悬浮展示高光操作坞（已选 N 题 / 开始特训 / 打印试卷 / 推送闪卡），无需滚动回顶部；
>    - 复盘报告四象限指标卡（盲区/侥幸）支持一键点击下钻靶向题目；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.66 (2026-10-26)

### 用户可读摘要

> 本版本取消了思源启动时【练习台】自动弹出的强制行为，并重构了练习结算闭环与行动层级。
> 1. **思源启动零打扰体验（静默初始化）**：
>    - 取消 `onLayoutReady` 生命周期中强制无差别执行 `this.openPractice()` 的行为；
>    - 思源启动时插件完成静默初始化并挂载服务桥，用户通过顶栏按钮、命令面板或快捷行动主动进入练习台，彻底杜绝开软件直接弹窗打扰；
> 2. **做题完成（sessionDone）闭环交互重塑**：
>    - 有错题时自动以 Bento 卡片高亮展示【🎯 立即重练同考点 (Primary)】与【▸ 展开错题剖析】，将推闪卡、存待办收敛为次级辅助坞；
>    - 全对通关时提供【⚡ 开启下一轮练习】与【📊 查看学情诊断】，主操作逻辑极度清晰连贯；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.65 (2026-10-26)

### 用户可读摘要

> 本版本为题库管理多维筛选分层重构与做题台信心/错因微触感操作坞升级版本。
> 1. **题库浏览（browse）15项筛选重构为双层分界架构**：搜索框与题型/状态/来源/天数归入首行属性筛选，错题/争议/受助/收藏与标签筛选收敛为状态快速过滤坞与标签过滤坞，右侧整齐对齐智能视图管理；
> 2. **做题台（session）作答信心与错因标记胶囊坞化**：作答前信心自评（确定 1 / 模糊 2 / 瞎猜 3）与作答后错因归类（粗心 1 / 不会 2 / 陷阱 3）重构为统一规范的胶囊操作坞（.lv-session-dock），按键触感更加实体温润；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.64 (2026-10-26)

### 用户可读摘要

> 本版本为全场景界面交互打磨版本，覆盖纸面背题模式、题目详情抽屉、全真模考控制台、复盘报告与学习资料库。
> 1. **背诵模式（recite）全面升级**：顶部增加动态自适应进度条与操作坞，答案揭晓按钮增加空格盲打提示（`Space`），自评完成页升级为四档 Bento 成绩卡片；
> 2. **题目浏览抽屉（peek drawer）与资料库（materials）质感重塑**：抽屉背景模糊加深至 14px 毛玻璃，圆角升级至 22px Bento 大圆角并注入高光内阴影；学习资料项选中态增加 1.5px 纯正靛蓝强调环；
> 3. **全真模考（mock）与复盘报告（report）布局整理**：模考配置 10 按钮解耦为起考主操作区与文档导出/高级组卷两层结构；报告中心分区选项卡注入单色矢量微标与胶囊底托；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.63 (2026-10-26)

### 用户可读摘要

> 本版本为全系统颜色体系终极梳理与宿主主题依赖彻底肃清版本。
> 1. **全链路色彩自洽与宿主主题依赖彻底肃清**：
>    - 正式补齐并全局消费 `--lv-on-accent`、`--lv-on-green`、`--lv-on-red`、`--lv-on-amber` 与 `--lv-brand-deep` 语义对比色 Token，杜绝依赖第三方不稳定的 `--b3-theme-on-primary`；
>    - 彻底替换 `mathDiagram` 数学坐标系、数轴区间高亮及统计饼图/柱状图中的残留色值，完全统一为小驴学习的高阶调色盘（Indigo `#4f46e5`、Emerald `#059669`、Amber `#d97706`、Rose `#e11d48`、Prussian `#0284c7`）；
>    - 首页倒计时图标升级为专属学院蓝微质感胶囊（`.lv-streak-flame--clock`），文本选区背景色（`::selection`）完全统一为专属靛蓝软高光；
> 2. **所有页面与组件颜色协调性与对比度走查全绿**：全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.62 (2026-10-26)

### 用户可读摘要

> 本版本为四大研学场景专属色彩体系落地、导入分面胶囊化与 AI 出题参数矩阵结构化升级版本。
> 1. **题库四大研学场景色彩（BankCategory）深度贯通**：在 \`lv-tokens.scss\` 中正式建立四大研学场景专属色调（全真备考 \`#0284c7\` / 多语言研学 \`#8b5cf6\` / 教学教研 \`#059669\` / 综合研学 \`#d97706\`），并在题库中心以独立微质感场景徽章（\`.lv-scene-badge\`）呈现；暗黑模式全面解耦第三方宿主主题；
> 2. **导入分面切换与 AI 出题参数控制区滑块化**：导入页面 3 大子分面（文件导入/思源文档/划重点挖空）升级为结构化胶囊滑块组，AI 出题工作台 4 大参数控制器（数量/难度/领域/质量）完成聚合重构；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.61 (2026-10-26)

### 用户可读摘要

> 本版本为错题本工具栏双栏解耦重构与手工录题题型/状态双胶囊滑块组升级版本。
> 1. **错题本（wrongbook）队列工具栏分栏解耦**：将以往混排的 3 大分类选项卡（活跃/归档/消灭）与 6 大攻坚行动（模考/打印/闪卡/笔记）彻底解耦，左侧采用胶囊导航坞（.lv-session-dock），右侧整齐排列攻坚动作，消除横向铺开与折行拥挤；
> 2. **出题工作台（manual）题型与状态选择滑块组化**：将原本散落的题型与生命周期状态按钮重构为自适应紧凑双胶囊滑块组，OCR 弹窗边框颜色彻底规整为独立品牌主题色；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.60 (2026-10-26)

### 用户可读摘要

> 本版本为题库浏览行（.lv-qrow）Bento 柔和质感与背诵自评按键（.lv-rate）物理微触感优化版本。
> 1. **题库浏览列表行（.lv-qrow）大圆角与内阴影重塑**：题目浏览项升级为 18px Bento 柔和圆角（\`--lv-r-3\`）并注入高光内阴影（\`--lv-inset-card\`），内边距放宽为 15px 18px，悬停微抬升 1.5px；选中态高光外边框加固为 1.5px 纯正靛蓝强调环；
> 2. **背诵四级自评按键（.lv-rate）触感强化**：自评按钮升级为 12px 现代圆角（\`--lv-r-2\`）与专属高光内阴影，按键数字块随等级着色，提供物理微触感交互体验；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.59 (2026-10-26)

### 用户可读摘要

> 本版本为首页区段标题矢量图标引导、Hero 主按钮独立投影与布局节奏优化版本。
> 1. **首页研学模式与快速工具区段结构化升级**：在【专项研学模式】与【快速行动工具】区段标题中加入极简单色线性矢量图标与副标题指引，大幅提升界面呼吸感与功能归类辨识度；
> 2. **Hero 主操作按钮投影独立化与自适应节奏微调**：规整主按钮投影至专属独立靛蓝柔光微阴影（\`var(--lv-btn-primary-shadow)\`），优化计划说明字重与多栏自适应折叠布局；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.58 (2026-10-26)

### 用户可读摘要

> 本版本为结算战报三联 Bento 仪表盘升级、深度解析全圆角卡片与改答错因框质感优化版本。
> 1. **结算战报三联数据看板（.lv-done-stats）Bento 化升级**：做题完成后的三联成绩看板升级为独立次表面底衬卡片，大数字字号加固至 26px 等宽排版，标签对齐居中，强化学习通关成就感；
> 2. **深度解析卡片（.lv-analysis）与改答错因框微质感优化**：解析卡片升级为四边圆角完整、微阴影、带左侧高雅深色强调线的优雅卡片；改答错因框升级为 18px 柔和圆角与高光内阴影；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.57 (2026-10-26)

### 用户可读摘要

> 本版本为做题操作坞（Session Toolbar Dock）双组结构化重构与交互流连贯性优化版本。
> 1. **做题操作栏双组结构化操作坞（.lv-session-dock）重构**：将以往挤压在单行的散乱按钮收敛为【核心学习操作坞（朗读/背题/收藏）】与【辅助工具坞（草稿/极速/盲听/音效/快捷键）】，在窄屏与平板分屏下极大消除拥挤与视觉噪音；
> 2. **提升做题流程连贯性与 Fitts' Law 点击易用性**：统一操作坞胶囊按钮的微触感（hover 浮白底、激活微阴影）、优化做题主卡片下边距与大题流转节奏；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.56 (2026-10-26)

### 用户可读摘要

> 本版本为全局对话框大圆角升级、弹窗毛玻璃背景模糊与错题列表 Bento 质感落地版本。
> 1. **全局模态对话框与弹窗（.lv-hotkeys-card / Bank Hub）大圆角重塑**：弹窗卡片圆角统一规范至 22px 现代大圆角（\`--lv-r-4\`），背景蒙层模糊深度提升至 14px 毛玻璃，弹窗标题栏图标升级为 24px 高级微发光徽标；
> 2. **错题本列表行（.lv-wrong-row）Bento 柔和质感升级**：错题行升级为 18px 现代圆角（\`--lv-r-3\`）并注入高光内阴影（\`--lv-inset-card\`），悬停平滑上浮 1.5px；角色分段控件选中态完全与独立高阶调色盘对齐；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.55 (2026-10-26)

### 用户可读摘要

> 本版本为模考场选项卡、答题卡网格与报告中心四象限指标卡 Bento 质感对齐升级版本。
> 1. **全真模考场（MockTab）做题与答题卡微质感升级**：做题选项卡对齐 18px Bento 柔和圆角与高光内阴影（\`--lv-inset-card\`），题干增加抗锯齿字体平滑渲染，答题卡格子（\`.lv-cell\`）规范为 12px 现代圆角与微漫反射软阴影；
> 2. **复盘报告中心（ReportTab）四象限指标卡与卡片内阴影重塑**：四象限指标卡（\`.lv-quad\`）升级为 18px Bento 圆角并注入高光内阴影，全面提升图表与指标卡的阅读质感；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.54 (2026-10-26)

### 用户可读摘要

> 本版本为做题选项卡 Bento 触感微调、高光内阴影与题干抗锯齿排版质感优化版本。
> 1. **做题选项卡（.lv-opt）触感与视觉反馈重塑**：选项卡圆角规范至 18px Bento 柔和圆角（\`--lv-r-3\`），引入专属高光内阴影（\`--lv-inset-card\`），悬停平滑上浮 1.5px 并泛出柔光微阴影，选中项增加 1.5px 纯正靛蓝强调环与柔和底色；
> 2. **题干（.lv-stem）与即时反馈框排版优化**：题干增加 \`-webkit-font-smoothing: antialiased\` 字体平滑抗锯齿，即时答案反馈框（\`.lv-feedback\`）升级为 18px 柔和圆角与 4px 纯色微边线；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.53 (2026-10-26)

### 用户可读摘要

> 本版本为小驴学习独立现代设计系统（Design System）全面实装与 Hero 微渐变质感落地版本。
> 1. **独立现代研学调色盘与微质感体系正式实装**：彻底解除对第三方思源主题杂乱配色的强制依赖，建立插件专属独立的 Slate 现代高对比度冷灰白底（\`#f8fafc\`）、Bento 纯白高光卡片、普鲁士学院蓝（\`#0284c7\`）与靛蓝紫（\`#4f46e5\`）核心调色盘，兼备 Apple 风格暗黑夜空深邃模式（\`#090d16\`）；
> 2. **Bento Hero 卡片与扩散微阴影全面优化**：首页 Hero 区域升级为现代微发光双层渐变，按压与悬停交互微抬升 1.5px 伴随轻柔漫反射光晕；全套单测 179 个测试文件、1389 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.52 (2026-10-26)

### 用户可读摘要

> 本版本为题库健康体检（bankHealth）全入口空值防御与畸变数据保护加固版本。
> 1. **题库重复与字段缺失审计（duplicateClusters / missingFields）空值防御**：在 \`bankHealth.ts\` 中对题库列表与题目对象全面引入安全数组规整与有效 ID 校验，杜绝 \`qs\` 或 \`q.options\` 未定义引发的空指针崩溃；
> 2. **孤儿诊断与 CSV 导出（detectOrphans / exportHealthReportCsv）健壮性加固**：在材料组关联排查与孤儿队列导出时增加强对象空值拦截与安全链访问；补齐 \`bankHealth.test.ts\` 自动化防御单测；全套单测 179 个测试文件、1389 项单测 100% 全部通过。

## 0.11.51 (2026-10-25)

### 用户可读摘要

> 本版本为手工录题注音支持、思源块属性 studyMeta 双向无损编解码与抽屉发音联动版本。
> 1. **手工录题支持多语言发音与注音/粤拼配置**：在手工录题表单中新增【朗读语言（普通话/粤语/英语/日语）】与【注音 / 粤拼】专属输入区域，用户可自由录入地道粤语词卡、英语生词或古诗注音，提交后自动生成 \`studyMeta\`；
> 2. **思源块 IAL 属性与内存对象双向无损序列化**：在 \`blockTemplate.ts\` 中打通 \`exam-study-meta\` 的 IAL 属性持久化与读回还原，支持在题目编辑（\`updateQuestionContent\`）中完整修改与保存研学元数据；
> 3. **题目详情抽屉（Peek Drawer）注音与听发音联动**：在题目抽屉中全面补齐注音徽章渲染与【▶ 听发音】快捷按钮；全套单测 179 个测试文件、1388 项单测 100% 全部通过。

## 0.11.50 (2026-10-25)

### 用户可读摘要

> 本版本为研学场景分类动态切换（updateBankCategory）与全链路品牌升级深度梳理落地版本。
> 1. **题库研学场景分类自由切换与实时持久化**：在题库管理中心（Bank Hub）支持点击场景分类徽章一键循环切换（全真备考 / 多语言研学 / 教学教研 / 综合研学），在 \`app.ts\` 中新增 \`updateBankCategory\` 与 \`createBank\` 分类参数，并补齐 \`bankCategory.test.ts\` 自动化单测覆盖；
> 2. **全系统品牌文字与导出报告全面升级**：系统清理深层报告、CSV 导出文件与提示文案中的旧版残留，统一切换为【小驴学习（原小驴考试）】全新品牌规范；全套单测扩充至 179 个测试文件、1387 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.49 (2026-10-25)

### 用户可读摘要

> 本版本为【小驴学习】品牌升维更名、课后作业导学单打印与题库研学场景分类落地版本。
> 1. **正式更名升级为【小驴学习（原小驴考试） (Lv Study)】**：品牌全面升维，从单纯考公考研刷题扩展为涵盖语言习得（粤语/英语/日语）、读书制卡、通识研学、学校教研与全真模考的终身研学中枢，原有题库、模考、答卷与作答流水 100% 完整继承；
> 2. **教师作业导学单引擎（buildStudentHomeworkSheetPro）上线**：支持一键导出带学生姓名班级填写栏与课后自我反思订正栏的 A4 双栏印刷作业单，直接交付班级课后练习；
> 3. **四大研学场景分类定义（BankCategory）**：正式建立全真备考、多语言研学、教学教研、综合通识四大场景徽章；全套单测 178 个测试文件、1383 项单测 100% 全部通过。

## 0.11.48 (2026-10-25)

### 用户可读摘要

> 本版本为教师教研模式专属工作台卡片、讲义教案与双栏测试卷一键导出落地版本。
> 1. **教师教研模式专属工作台（Teacher Studio）正式上线**：当顶部角色切换至【教师教研模式】时，练习台首页自动呼出专属“教师教研工具箱”，提供录题、导出讲义、打印双栏卷与试题质量诊断四大核心教学通道；
> 2. **教师授课讲义教案与双栏出版级试卷一键导出**：无缝调用 \`buildTeacherLectureSheetPro\` 与 \`buildCompactQuestionSheetPro\`，在保留学生原卷的基础上，一键生成带解析、考点、难度与采分标准的讲义教案，全面赋能学校老师教学教研；全套单测 178 个测试文件、1382 项单测 100% 全部通过。

## 0.11.47 (2026-10-25)

### 用户可读摘要

> 本版本为粤语研学题库一键创建落地、题库中心直达入口与示范题库构建管道解耦升级版本。
> 1. **粤语日常研学示范题库一键创建完整打通**：在 \`app.ts\` 中，将 \`createSampleBank\` 升级为解耦的类型路由，支持一键创建原汁原味的“【示例】粤语日常实用研学题库”独立笔记本文档，涵盖问候、茶楼、语法、粤拼与俚语全套研学卡；
> 2. **题库管理中心与空状态双向直达**：在空状态卡片与题库管理中心（Bank Hub）弹窗中增设【粤语研学示例】一键开练入口，无缝切换体验方言发音与 Jyutping 注音联动；全套单测 178 个测试文件、1382 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.46 (2026-10-25)

### 用户可读摘要

> 本版本为粤语实用口语示范题库内置上线、题干注音徽章渲染与粤语发音联动版本。
> 1. **内置上线【示例】粤语日常实用研学示范题库（cantoneseSample）**：原创内置涵盖日常问候（“唔该”）、茶楼文化（“埋单”）、倒装语法（“行先”）、标准粤拼（“dim2 gaai2”）与客套俚语（“得闲饮茶”）的五大典型粤语研学卡，带标准 Jyutping 粤拼注音；
> 2. **题干注音徽章（lv-phonetic-badge）与方言发音全联动**：在题目作答与背诵卡片中，对含有 \`studyMeta.phonetic\` 的研学题目自动渲染雅致的注音徽章；点击发音按钮自动按 \`studyMeta.lang\`（如 \`zh-HK\`）调度正宗方言朗读；
> 3. **全流程门禁全绿**：全套单测扩充至 178 个测试文件、1381 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.45 (2026-10-25)

### 用户可读摘要

> 本版本为泛语言学习方言朗读（粤语 zh-HK / 英语 en-US 等）与研学元数据扩展升级版本。
> 1. **TTS 语音朗读引擎支持多语言与方言（普通话/粤语/英语/日语）**：在 \`tts.ts\` 中，\`ttsSpeak\` 升级支持 \`TtsOptions\` 对象入参与 \`STUDY_LANGUAGES\` 列表，原生支持粤语（\`zh-HK\`）、英语（\`en-US\`）等多方言发音，100% 保持原有数字速率入参向后兼容；
> 2. **题目领域模型扩充研学多语言元数据（studyMeta）**：在 \`types.ts\` 的 \`Question\` 模型中正式引入 \`studyMeta\`（涵盖语言代码、音频路径、拼音粤拼音标），为从“狭义考试”自然演进至“广义多语言研学”筑牢数据底层；全套单测 177 个测试文件、1378 项单测 100% 全部通过。

## 0.11.44 (2026-10-25)

### 用户可读摘要

> 本版本为智能筛选视图（applyView / upsertView / exportSmartViewsJson）空值防御与健壮性升级版本。
> 1. **智能视图多维过滤（applyView）全入参安全前置规整**：在 \`smartViews.ts\` 中，对传入的题目列表与视图规格全面引入对象与数组强防御，杜绝 \`view.v\` 或 \`view.search\` 未定义空指针引发的未捕获崩溃；
> 2. **关键词搜索与视图列表合并（upsertView）健壮性加固**：在选项与题干关键词匹配时增加数组与非空规整，防止选项非数组抛错；在视图合并持久化时加入上限夹取与空列表兜底；全套单测 177 个测试文件、1377 项单测 100% 全部通过。

## 0.11.43 (2026-10-25)

### 用户可读摘要

> 本版本为全量数据自检与完整性审计（auditDataIntegrity / exportIntegrityCsv）空值防御升级版本。
> 1. **数据自检审计（auditDataIntegrity）全入参安全守卫**：在 \`dataIntegrity.ts\` 中，对题库题目列表、作答流水列表与错题快照列表全面引入安全数组规整与有效 ID 过滤，杜绝 \`options.questions.map\` 未定义空指针引发的未捕获崩溃；
> 2. **完整性报告 CSV 导出（exportIntegrityCsv）健壮性加固**：增加强对象空值拦截与 \`issues\` 安全数组规整，保障在空报告或异常对象输入下平滑回退；全套单测 177 个测试文件、1376 项单测 100% 全部通过。

## 0.11.42 (2026-10-25)

### 用户可读摘要

> 本版本为试题使用深度分析与干扰项效率评估（analyzeQuestionUsage / exportItemAnalysisCsv）全防御升级版本。
> 1. **题目使用与干扰项分析（analyzeQuestionUsage）全入参安全前置规整**：在 \`itemAnalysis.ts\` 中，对传入的题目对象、题目选项与作答流水全面引入安全数组兜底与有效题目 ID 守卫，杜绝 \`q.id\` 空指针或选项非数组引发的未捕获崩溃；
> 2. **试题分析 CSV 导出（exportItemAnalysisCsv）与全库试卷质量诊断（generateItemQualityAuditReport）健壮性加固**：增加强对象空值拦截与选项安全规整，保障在空报告或异常题目输入下安全平滑回退；全套单测 177 个测试文件、1375 项单测 100% 全部通过。

## 0.11.41 (2026-10-25)

### 用户可读摘要

> 本版本为题目曝光去重（helpFromExposure / exposureNodeCounts / seenIndex）空值防御与健壮性升级版本。
> 1. **受助节点派生（helpFromExposure）空值前置拦截**：在 \`exposure.ts\` 中，对传入的节点可迭代对象增加空值守卫，杜绝 \`undefined\` 传给 \`new Set\` 时抛出不可迭代异常；
> 2. **曝光节点计数与跨模式索引（exposureNodeCounts / seenIndex）安全数组防御**：全面引入安全数组兜底与有效题目 ID 校验，杜绝畸变流水或缺失属性引发的异常；全套单测 177 个测试文件、1374 项单测 100% 全部通过。

## 0.11.40 (2026-10-25)

### 用户可读摘要

> 本版本为艾宾浩斯复习负荷预测与导出（forecastFutureLoad / exportLoadForecastCsv）空值防御与健壮性升级版本。
> 1. **未来复习负荷预测（forecastFutureLoad）空值安全防御**：在 \`loadForecast.ts\` 中，对题库列表与作答流水全面引入安全数组兜底与有效题目 ID 守卫，杜绝 \`questions.length\` 未定义空指针引发的未捕获崩溃；
> 2. **负荷预测 CSV 导出（exportLoadForecastCsv）空对象容错**：在导出负荷预测 CSV 时增加强对象空值拦截与 \`days\` 安全数组规整，保障在空预测或异常对象输入下平滑回退；全套单测 177 个测试文件、1373 项单测 100% 全部通过。

## 0.11.39 (2026-10-25)

### 用户可读摘要

> 本版本为模考百分位排名估算与正态分布曲线导出空值防御升级版本。
> 1. **模考百分位计算（computePercentile / buildPercentileCurve）空模型安全回退**：在 \`percentile.ts\` 中，对传入的模型对象与均值/标准差全面引入 \`Number.isFinite\` 与未定义前置守卫，模型缺失时自动回退至标准通用虚拟模型，彻底杜绝未定义对象访问崩溃；
> 2. **百分位 CSV 导出（exportPercentileCsv）空分数段列表容错**：对输入的分数段列表进行数组强校验，防止空数组或未定义时遍历抛错；全套单测 177 个测试文件、1372 项单测 100% 全部通过。

## 0.11.38 (2026-10-25)

### 用户可读摘要

> 本版本为考前急救冲刺调度（extractCramCandidates / extractVariantQuestions）空值防御与健壮性加固发版。
> 1. **考前冲刺候选提取（extractCramCandidates）空数组与未定义防御**：在 \`cramScheduler.ts\` 中，对题目全量列表、错题快照列表全面引入数组安全规整，彻底杜绝在空题库或异常入参下遍历未定义对象崩溃；
> 2. **变式题提取（extractVariantQuestions）前置安全拦截**：对题目池与种子母题进行非空与有效 ID 前置守卫，确保在无母题或异常题型环境下优雅回退空推荐；全套单测 177 个测试文件、1371 项单测 100% 全部通过。

## 0.11.37 (2026-10-25)

### 用户可读摘要

> 本版本为面包屑分隔符视觉比例校准、侧栏分组标签字距微调与整体 UI 质感打磨版本。
> 1. **顶栏面包屑分隔符（lv-crumb-sep）比例校准**：将原先偏大偏粗的斜杠分隔符字体规范为 12px（\`--lv-font-size-sm\`）并注入 60% 呼吸透明度，与题库名和当前位置文字中轴线与基准线完美对齐；
> 2. **侧边栏工作台分组标签（lv-nav-label）字距与字重微调**：调整为 11px 加粗 600、0.6px 字母呼吸间距，让各功能区导航块更具层次与视觉秩序感；
> 3. **全流程门禁全绿**：全套单测 177 个测试文件、1370 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.36 (2026-10-25)

### 用户可读摘要

> 本版本为阅读切片闪卡导出（exportCardsMarkdown / exportCardsCsv）空值防御与畸变容错升级版本。
> 1. **摘抄闪卡与题目导出空值前置拦截**：在 \`excerptCard.ts\` 中，对导出函数入参进行对象与数组强类型检验，杜绝传入 \`null\`、\`undefined\` 或畸变对象时引发崩溃；
> 2. **选项与标签安全数组规整**：在格式化各题型选项与卡片标签时，加入 \`Array.isArray\` 强校验，防止属性非数组时调用 \`join\` 抛出异常；全套单测 177 个测试文件、1370 项单测 100% 全部通过。

## 0.11.35 (2026-10-25)

### 用户可读摘要

> 本版本为作答时间预算估算空值防御与流水用时非负规整升级版本。
> 1. **每日学习时间预算估算（estimatePlanMinutes / avgMsByType）健壮性加固**：在 \`timeBudget.ts\` 中，对传入的题目队列与作答流水全面引入数组安全规整与非有限数值过滤，杜绝异常外部数据传入时抛出未捕获异常；
> 2. **作答流水用时（timeMs）非负规整**：在 \`attemptLog.ts\` 中，对入库事件的 \`timeMs\` 字段增加 \`Number.isFinite\` 与非负规整，彻底防止因本地设备时钟波动产生负用时或 NaN；全套单测 177 个测试文件、1369 项单测 100% 全部通过。

## 0.11.34 (2026-10-25)

### 用户可读摘要

> 本版本为顶栏角色切换图标矢量化升级、顶栏排版收敛与品牌视觉深化版本。
> 1. **顶栏角色模式切换彻底告别生硬 Emoji**：在备考学员与教师教研模式分段控件中，将原先的 \`👨‍🎓\` 与 \`👨‍🏫\` 升级为高质感现代单色线性矢量图标——学士帽（\`academic\`）与讲台黑板（\`teacher\`），风格与整套图标系统完美统一；
> 2. **顶栏工具条排版去重与呼吸感强化**：收敛合并 SCSS 中重复的工具条规则，采用统一的 44px 紧凑舒适高度与 0 1px 3px 微扩散底阴影，优化眉题（Eyebrow）字重与字间距；
> 3. **全流程门禁全绿**：全套单测 177 个测试文件、1368 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.33 (2026-10-25)

### 用户可读摘要

> 本版本为做题卡片瓷砖微动效、模式卡片悬浮投影与全真交互细节升级版本。
> 1. **主页练习模式卡片（.lv-mode）瓷砖触感与悬浮投影升级**：模式卡片在鼠标悬停时平滑抬升 2px，并触发深度扩散的普鲁士学院蓝柔光阴影（\`0 6px 20px color-mix(...)\`），图标容器采用规范的 12px 圆角与微高光，触感轻盈高级；
> 2. **指标统计小部件（.lv-widget）微质感对齐**：吸收小驴打卡与小驴人脉微质感规范，三个指标小部件统一采用 18px Bento 柔和圆角与高反差 hover 学院蓝微边框反馈；
> 3. **全流程门禁全绿**：全套单测 177 个测试文件、1368 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.32 (2026-10-25)

### 用户可读摘要

> 本版本为考场配时策略沙盘空值防御与复盘 Markdown 表格转义安全升级版本。
> 1. **考场配时策略与沙盘复盘（pacingStrategy）空值防御加固**：在 \`pacingStrategy.ts\` 中，对蓝图配置、分段数组与实际用时字典全面引入空值安全规整，彻底消除未定义入参导致的崩溃隐患；
> 2. **配时沙盘 Markdown 表格排版防撕裂保护**：在导出考场配时沙盘报告时，对分段大题名称与复盘建议中的竖线（\`|\`）和换行进行 HTML 实体转义，防止报告表格结构被意外破坏；全套单测 177 个测试文件、1368 项单测 100% 全部通过。

## 0.11.31 (2026-10-25)

### 用户可读摘要

> 本版本为左上角去除“驴”字更换插件官方矢量Logo、吸收小驴生态微质感规范与首页Bento全景升级版本。
> 1. **左上角去除【驴】字，升级为插件官方高辨识度 Logo 勋章**：将侧栏顶部的生硬文字彻底移除，升级为 34×34px 普鲁士学院蓝质感渐变微发光底衬，内嵌插件官方满分通关双层题卷矢量徽标（\`#iconExam\`），质感大幅飞跃；
> 2. **深度吸收小驴打卡与小驴人脉微质感规范（Micro-surface Elevation）**：重塑卡片微阴影系统（\`--lv-sh-card\` 与 \`--lv-sh-pop\`），卡片具备 18px Bento 大圆角与柔和微悬浮动效；
> 3. **首页仪表盘 Hero 与节奏卡美学升级**：优化今日任务 Hero 卡片为双色柔光线性渐变，节奏周卡片升级为内敛圆角微阴影，彻底消灭生硬粗糙线条；全套单测 177 个测试文件、1367 项单测及 Playwright E2E 走查 100% 全部通过。

## 0.11.30 (2026-10-25)

### 用户可读摘要

> 本版本为左侧栏图标系统全面重绘去重、Logo 质感重塑与首页 Bento 美学升级版本。
> 1. **侧栏全套单色线性矢量图标重构（彻底清除粗黑块，去重笔与书）**：重绘今日日程板（\`home\`）、题库展开卷册（\`book\`）、出题写作工坊（\`create\`）、考场精准秒表（\`clock\`）、复盘增长折线（\`chart\`）、题卡画廊群（\`grid\`）、错题靶心攻坚（\`target\`）、手持录题板（\`clipboard\`）与书签文献手册（\`material\`），彻底消灭“出题/录题皆为铅笔”、“题库/资料皆为书籍”的重复混乱缺陷；
> 2. **左侧品牌 Logo 与当前题库卡片视觉质感重塑**：重构左上角品牌徽标为 32×32px 学院蓝质感渐变圆角勋章与白加粗“驴”字，当前题库卡片增加精致微阴影与学院蓝高反差 hover 反馈；
> 3. **首页空状态卡片 Bento 美化**：移除卡片上方突兀线条，优化圆角阴影留白，重整主次操作按钮与图标背景；全套单测 177 个测试文件、1367 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.29 (2026-10-25)

### 用户可读摘要

> 本版本为主观题采分点对齐防御、Markdown 诊断表格转义与计划欠账算法安全升级版本。
> 1. **主观题智能采分点评估（evaluateStudentAnswerAgainstRubric）入参空值防御**：在 \`rubricEvaluator.ts\` 中，对作答文本与 \`criteria\` 采分点列表增加数组与字符串强类型防御，杜绝异常题型输入引发崩溃；并在导出诊断 Markdown 表格时对竖线（\`|\`）和换行进行实体转义，防止报告表格排版被撕裂；
> 2. **每日计划欠账累计（accumulateDeficit）非有限数值防御**：在 \`dailyPlan.ts\` 中，对计划题数与昨日完成数引入 \`Number.isFinite\` 与非负规整，杜绝异常数值累加导致的计划配额异常；全套单测 177 个测试文件、1367 项单测 100% 全部通过。

## 0.11.28 (2026-10-25)

### 用户可读摘要

> 本版本为全量 Playwright 真实 UI 深度走查、无头渲染优化与 E2E 端口竞态加固发版。
> 1. **全量真实截图与交互走查（shoot-views / shoot-panels / shoot-full）全部打通**：覆盖真实界面浏览、导入、录题、AI、资料、背诵、作答反馈到全量 11 组复杂维护面板（模考成绩单、报告考点下钻、批量编辑、题库健康、勘误回导、纸笔回录、考点管理、更多菜单、逐步提示、退出确认、背诵完成），实现真实无头浏览器端到端零警告零报错执行；
> 2. **自适应作答与战报收卷状态机深度适配**：在复合走查脚本中自适应感知题型（选项/填空/简答）与作答完成态，彻底消除固定等待导致的超时重试；
> 3. **全流程门禁全绿**：全套单测 177 个测试文件、1365 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.27 (2026-10-25)

### 用户可读摘要

> 本版本为错题本已消灭通关错题检阅与重测回册闭环升级版本。
> 1. **错题本已消灭通关视图（tabEliminated）正式上线**：在错题本队列上方新增【已消灭通关 ({n})】独立选项卡，让老用户随时检阅连续做对 2 次成功消灭的错题战果；
> 2. **已消灭题目重练复测与一键重新回册闭环**：在已消灭错题列表中清晰展示消灭时间与历史做错次数，支持一键“重练此题”开启单题防遗忘复测，或一键“重新回册”重置为在册活跃错题重新攻坚，满足老用户定期温故知新的深度诉求；
> 3. **全流程门禁全绿**：全套单测 177 个测试文件、1365 项单测及 Playwright E2E 真实浏览器全流程走查 100% 全部通过。

## 0.11.26 (2026-10-25)

### 用户可读摘要

> 本版本为全量真实浏览器 Playwright 端到端（E2E）验收、老用户时钟漂移保号修复与断点对齐升级版本。
> 1. **全真浏览器 Playwright E2E 流程全量验收通过**：全面通过 5 组跨模块真实浏览器自动化端到端测试（\`smoke-workflows-ux.mjs\`、\`smoke-ui.mjs\`、\`smoke-sample-ui.mjs\`、\`smoke-recite-responsive.mjs\`、\`smoke-report-actions.mjs\`），涵盖建库、出题、改答轨迹、模考快照恢复、纸笔回录、错题处置到全真断点排查；
> 2. **老用户设备时钟漂移错题处置保号修复（Clock Drift Resilience）**：在 \`setWrongStatus\`、\`archiveWrong\` 与 \`snoozeWrong\` 中，将处置覆盖时间戳升级为 \`Math.max(Date.now(), current.lastWrongAt)\`，彻底解决老用户在电脑或手机本地时钟存在轻微漂移（快数秒或数分钟）时，点击“已掌握”被误判为“处置后又答错”导致错题无法消除的隐蔽幽灵缺陷；
> 3. **紧凑侧栏宽度与战报双标签精确对齐**：在 \`lv-base.scss\` 中将紧凑侧栏列宽精确校准为 R54 规范的 74px；在练习完成战报中拆分主副标题 span，既完整保留老用户的标准完成文案，又呈现满分通关战报成就；全套单测 177 个测试文件、1365 项单测 100% 全部通过。

## 0.11.25 (2026-10-24)

### 用户可读摘要

> 本版本为干扰项误概念诊断与勘误 CSV 回导空值防御及深层健壮性升级版本。
> 1. **干扰项误概念诊断（diagnoseMisconceptions）数组防御加固**：在 \`misconception.ts\` 中，对作答事件列表与误概念字典全面引入数组安全规整，彻底杜绝在空流水或未配置误概念选项的题目调用认知诊断时抛出未捕获 TypeError；
> 2. **勘误 CSV 解析（parseErrataCsv）空文本入参防御**：在 \`errata.ts\` 中，对传入的勘误 CSV 文本进行空串与未定义前置拦截，安全返回文件为空错误，彻底消除崩溃；全套单测 177 个测试文件、1362 项单测 100% 全部通过。

## 0.11.24 (2026-10-24)

### 用户可读摘要

> 本版本为考点树遍历与自适应靶向组卷空指针拦截与深层健壮性升级版本。
> 1. **考点树函数（findKpSubtree/flattenKpTree/pruneKpTree）数组空指针全拦截**：在 \`kpTree.ts\` 中，对树查找、扁平化与条件剪枝函数前置加入 \`!Array.isArray(roots) || !roots.length\` 强空值拦截，彻底杜绝在空题库或无考点题目环境下进行考点树递归时抛出 \`roots is not iterable\` 的隐患；
> 2. **自适应靶向组卷（assembleAdaptiveTargetSession）考点树防御加固**：在 \`adaptiveTarget.ts\` 中，对薄弱考点挖掘与靶向组卷引入安全空值规整（\`roots ?? []\`），确保无考点或全掌握良好环境下优雅降级；全套单测 177 个测试文件、1360 项单测 100% 全部通过。

## 0.11.23 (2026-10-24)

### 用户可读摘要

> 本版本为思源原生文档与闪卡制卡空值防御及健壮性加固升级版本。
> 1. **思源原生题库文档生成（siyuanSyncDoc）空指针完全防御**：在 \`siyuanSyncDoc.ts\` 中，对题干、选项数组与试题解析全面引入 \`String(q.stem ?? \"\")\` 与 \`Array.isArray(q.options)\` 安全防护，彻底杜绝在生成思源原生题库或错题手册笔记时因草稿题或空字段抛出 TypeError 异常的隐患；
> 2. **思源列表闪卡转换（questionToFlashCardMarkdown）健壮性加固**：在 \`memory.ts\` 中，对单选、多选、多空填空与判断题的题干、答案与选项数组增加强类型安全规整与空值截断防御，支持任意不完整或残缺试题安全格式化为列表闪卡 Markdown；全套单测 177 个测试文件、1360 项单测 100% 全部通过。

## 0.11.22 (2026-10-24)

### 用户可读摘要

> 本版本为学习打卡自律连胜（streak）保号机制与连续天数算法体验升级版本。
> 1. **自律连胜打卡在途中保号机制（Today In-flight Streak Preservation）**：升级 \`replayer.ts\` 中的 \`streak\` 计算逻辑，当用户在今日尚未作答时，若昨日有作答打卡，自动延续并保留昨日的连续自律天数，彻底解决用户每天午夜过后打开插件看到连胜瞬间归零的体验痛点；只有在连续整整一天未学习时才判定断签归零；全套单测 177 个测试文件、1359 项单测 100% 全部通过。

## 0.11.21 (2026-10-24)

### 用户可读摘要

> 本版本为题目散列计算与导入校验函数空指针深层防御升级版本。
> 1. **题目散列计算（questionHash）只读数组与空选项防御**：在 \`answer.ts\` 中，\`questionHash\` 增加对可选/空值选项（\`options?: readonly string[]\`）的强类型安全规整，杜绝任意未配置 options 的题目对象在计算去重散列值时抛出未捕获 TypeError；
> 2. **通用题目校验函数（validate）空指针完全防御**：在 \`pipeline.ts\` 的 \`validate\` 中，对单选、多选、选项折叠去重及题干泄漏核验全面引入 \`Array.isArray(q.options)\` 与空字符串兜底，让草稿题、残缺题或脏数据在导入和校验时安全返回明确的错误原因，杜绝崩溃；全套单测 177 个测试文件、1359 项单测 100% 全部通过。

## 0.11.20 (2026-10-24)

### 用户可读摘要

> 本版本为区分度分析空 stem 防御与多篇思源笔记批量提取试题重复统计修复升级版本。
> 1. **题目区分度分析空 stem 异常与 CSV 防御加固**：在 \`calculateItemDiscrimination\` 中，对题目 \`stem\` 增加空值安全转换，修复在面对不完整草稿题或空块数据时直接访问 \`.trim()\` 抛出 TypeError 白屏崩溃的隐患，并在 CSV 导出时增加诊断建议安全空值防御；
> 2. **思源文档批量提取试题重复数（duplicates）完整累加**：修复在 \`siyuanDocImporter.ts\` 批量从多篇思源笔记提取试题时，\`duplicates\` 仅统计跨篇冲突、遗漏单篇笔记内部自身重复计数的缺陷；全套单测 177 个测试文件、1359 项单测 100% 全部通过。

## 0.11.19 (2026-10-24)

### 用户可读摘要

> 本版本为 GIFT 判断题解析反馈导入缺陷修复与报告中心顶栏全景学情诊断直达升级版本。
> 1. **GIFT 试题格式判断题带解析反馈（#）导入缺陷修复**：修复在 \`gift.ts\` 解析判断题时，若选项块带有反馈解析（如 \`{TRUE#解析说明}\` 或 \`{FALSE#解析说明}\`）因正则仅匹配纯关键字导致误判为短答题并最终解析为 null 报错的严重缺陷，重构解析正则并提取反馈填入试题解析，完美对齐 Moodle/学习通规范；
> 2. **报告中心顶栏一键直达全景学情诊断 HTML 报告**：在 \`ReportTab.svelte\` 顶栏操作区常驻高对比主按钮【📊 全景学情报告】，支持一键呼出带离线 CSS 与五维雷达的出版级 A4 学情报告，免网直接打印成 PDF；全套单测 177 个测试文件、1359 项单测 100% 全部通过。

## 0.11.18 (2026-10-24)

### 用户可读摘要

> 本版本为模考考场移动端虚拟键盘防遮挡、多平台试题导出防御与语音朗读空值拦截升级版本。
> 1. **全真模考考场移动端软键盘动态避让（visualViewport）**：在 \`MockTab.svelte\` 考场中完整挂载视口动态监听，当考生在手机或平板输入填空与主观题作答时，底部自动抬升安全间距，彻底消除软键盘对下方切题按钮、交卷确认与快捷答题卡的遮挡；
> 2. **多平台试卷题册导出 options 数组安全防御**：修复在 \`formatExporter\` 导出 Markdown 试题精选手册时，对非选择题或无 \`options\` 选项字段题目直接访问 \`.length\` 抛出异常的缺陷；
> 3. **语音朗读（TTS）空值安全拦截**：加固 \`ttsSpeak\`，对空文本或空白字符串进行前置安全拦截，杜绝语音合成未捕获异常；全套单测 177 个测试文件、1358 项单测 100% 全部通过。

## 0.11.17 (2026-10-24)

### 用户可读摘要

> 本版本为错题本考点章节级深度过滤联动与侧栏品牌徽标现代重构升级版本。
> 1. **错题本考点章节级深度过滤与考点联动开练**：在错题攻坚队列中新增考点章节分类下拉筛选，支持点击错题卡片上的考点芯片秒级联动过滤，并支持一键发起该章节所有错题的针对性特训（\`startFilteredWrongDrill\`）；
> 2. **侧栏品牌徽章（lv-brand-mark）现代学院蓝质感重构**：将侧栏顶部的“驴”字从原本无底色的裸字体，升级为普鲁士学院蓝高反差底、白色加粗字形、带圆角与微质感阴影的现代产品 Logo 徽章；全套单测 176 个测试文件、1354 项单测 100% 全部通过。

## 0.11.16 (2026-10-24)

### 用户可读摘要

> 本版本为全真考场主观题实时字数答题纸模拟与题库浏览勾选题一键 A4 打印排版升级版本。
> 1. **全真模考主观题考场 20×20 规范答题纸与字数控制**：在考场作答简答与论述题时，实时展示精准字数统计（汉字/单词/段落），支持一键展开 20×20 规范作文答题纸模拟卡片，精确把控考场申论、论述与计算题答题节奏；
> 2. **题库浏览勾选精选题一键打印 A4 双栏试卷**：在题库管理浏览多选工具栏中，支持将勾选的精选试题一键调用出版级引擎排版生成 A4 双栏试卷，方便教研教师快速出题印卷与线下练习；全套单测 176 个测试文件、1354 项单测 100% 全部通过。

## 0.11.15 (2026-10-23)

### 用户可读摘要

> 本版本为做题与考场悬浮迷你答题卡抽屉（Mobile Mini Sheet Drawer）上线升级版本。
> 1. **练习与考场常驻悬浮迷你答题卡气泡**：在练习台与模考考场右下角常驻微型状态药丸（\`[ 📋 已做/总题数 ]\`），点击即时呼出底部轻量答题卡抽屉，免去长距离上下滚屏翻找；
> 2. **直观对错状态一目了然与一键穿梭跳题**：答题卡内以红绿清晰标注已做对错题，支持直接点击任意题号秒级跳转，考场模式支持一键跳转下一道未做题，彻底拉满移动端与窄屏刷题体验；全套单测 176 个测试文件、1354 项单测 100% 全部通过。

## 0.11.14 (2026-10-23)

### 用户可读摘要

> 本版本为左侧栏文字竖排挤压根治修复、全套现代专业矢量图标重构与顶栏对齐升级版本。
> 1. **左侧栏选项文字竖排挤压缺陷彻底根治**：彻底排查并修复中窄屏与分屏下侧栏被内容区压扁导致“今日/题库/出题/模考”两字被折行竖排的视觉缺陷，在 \`lv-base.scss\` 增加 72px/184px 两档严格防挤压列宽保护，在 \`Rail.svelte\` 中实现紧凑模式下的上下垂直居中堆叠布局与全局 \`white-space: nowrap\` 锁，文字横排不换行，视觉精致利落；
> 2. **侧栏与核心操作图标全面重新设计**：基于现代线性设计规范，重构【今日仪表台（日历打卡板）】、【题库（双页题册）】、【出题（专业绘图笔）】、【模考（考场秒表）】、【复盘报告（趋势折线图）】与【能量闪电】全套矢量图标，告别旧版平淡粗糙感；
> 3. **顶栏中轴线像素级对齐与空状态卡片 Bento 美学重构**：优化顶栏面包屑、搜索快捷键、下拉框与双角色药丸的垂直居中基准线；重构首页无题时的空状态卡片，采用学院蓝柔光圆角徽标与主次分明的操作按钮布局；全套单测 176 个测试文件、1354 项单测 100% 全部通过。

## 0.11.13 (2026-10-23)

### 用户可读摘要

> 本版本为小驴生态中枢统领指令专项全覆盖、preview 图产物规范统一与白名单收窄升级版本。
> 1. **全面对齐小驴生态中枢统领执行手册（ECOSYSTEM-INTEGRATION-DIRECTIVE.md）**：严格保持 256×256 殿堂级头像（\`icon.png\` 54KB）不变；plugin.json 补齐前置品牌关键词（\`[\"小驴\", \"小驴考试\", \"xiaolv\", \"lv\", ...]\`），开启桌面独立设置大窗（\`settingsWindow: true\`）；
> 2. **预览图全工程统一定稿为轻量 PNG**：将 626KB 历史冗余图片清理淘汰，全工程与发布包收窄为标准规范的 \`preview.png\`（315KB，严格低于 350KB 规范要求）；
> 3. **全套生态联邦联动与图标加固**：顶栏与侧栏升级带满分对勾与火漆印特征的单色矢量图标（\`iconExam\`）；完整落实做题自动打卡联动、错题推闪卡 45% 幽灵按钮与 \`lv-exam:session-ended\` 信封事件广播；移动端键盘 \`visualViewport\` 防遮挡；全套单测 176 个测试文件、1354 项单测 100% 全部通过。

## 0.11.12 (2026-10-23)

### 用户可读摘要

> 本版本为考前速记急救小抄导出选项空值防御与多题型健壮性升级版本。
> 1. **考前速记小抄选项空值防御（Null-Safety Guard）**：在 \`generateCramCheatSheetMarkdown\` 中，对题目的 \`stem\`、\`answer\` 与 \`options\` 增加强安全校验，彻底杜绝在非选择题或无选项异常题目导出随身小抄时抛出 \`Cannot read properties of undefined\` 导致导出失败的隐患；全套单测 176 个测试文件、1350 项单测 100% 全部通过。

## 0.11.11 (2026-10-23)

### 用户可读摘要

> 本版本为行内公式跨行误吞防御、多空填空全角分号容错与题库健康防崩溃升级版本。
> 1. **行内公式跨行误吞文本缺陷彻底修复**：重构 \`renderMathInText\` 正则表达式，严格限定行内公式（\`$...$\`）在单行内匹配且两端紧贴非空白字符，彻底杜绝多行题干中因偶发出现两个美元价格符号（如 \`$50\` 与 \`$100\`）而将中间全部正常文字误吞为一个巨大破坏性公式的缺陷；
> 2. **多空填空中文全角分号输入法容错**：多空判分与分空输入框全面支持自动将中文输入法下的连续全角分号（\`；；\`）归一化为标准半角分号（\`;;\`），解决用户在中文输入法下输入多空答案被误判为只有一空的真实痛点；并支持百分号数字（如 \`85%\`）标准判分；
> 3. **题库体检空对象与选项缺失防崩溃防护**：加固 \`duplicateClusters\` 与 \`missingFields\`，当遇到脏数据或选项字段缺失的异常题目对象时安全容错，并在体检报告中如实标出，杜绝体检面板白屏；全套单测 176 个测试文件、1349 项单测 100% 全部通过。

## 0.11.10 (2026-10-23)

### 用户可读摘要

> 本版本为主观题采分点空字符串全匹配漏洞修复与 TSV 尾随制表符自愈容错升级版本。
> 1. **主观题智能采分点空字符串全匹配漏洞排除**：修复采分点说明在空文本或纯标点符号时，提取出空字符串关键词 \`\"\"\` 进而导致任意作答（包括未作答）被 \`includes(\"\")\` 判定为完全命中的隐蔽逻辑 Bug，增加 Unicode 全角标点集过滤与未作答严格阻断；
> 2. **TSV / Anki 问答导入尾随多余制表符自愈**：从 Excel 或剪贴板复制两列问答卡时，自动修剪末尾多余的空白制表符列（如 \`[\"Q\", \"A\", \"\"]\`），避免因个别行带有尾部空白列导致整份问答卡全部被误判为未识别格式；全套单测 176 个测试文件、1348 项单测 100% 全部通过。

## 0.11.9 (2026-10-23)

### 用户可读摘要

> 本版本为移动端滑动手势视图隔离、受限环境本地存储容错与代码块导入保护升级版本。
> 1. **移动端手势切题视图隔离**：在触摸横滑切题逻辑中增加视图状态守卫，严格限定仅在刷题会话界面（\`view === "session"\`）响应滑动切换，彻底杜绝在浏览列表、错题本或录题界面横滑触摸时误触发后台会话切题的缺陷；
> 2. **受限环境与沙箱 Webview 本地存储安全容错**：在模考与报告中心全面替换直接裸访问 \`localStorage.getItem\` 为带 try-catch 保护的 \`readLocalRole\`，消除隐私无痕模式或受限沙箱环境下的 \`SecurityError\` 运行时崩溃隐患；
> 3. **Markdown 试卷代码块切题保护**：切题解析器支持识别三反引号代码块围栏（\`inCodeFence\`），代码块内的注释、大纲与编号不再被误当作题号切断，编程题与数学公式代码块完整保真；全套单测 176 个测试文件、1345 项单测 100% 全部通过。

## 0.11.8 (2026-10-23)

### 用户可读摘要

> 本版本为矢量数学图表安全转义、除零边界防御与思源原生文档 IAL 双引号加固升级版本。
> 1. **SVG 矢量数学图表 XML 实体严格转义防注入**：全面排查并修复柱图、饼图、几何图、数轴及函数图中的字符串拼接注入隐患，统一经过 \`escapeXml\` 实体转义，杜绝特殊字符（如 \`<\`、\`>\`、\`&\`、\`\"\`）导致的 SVG XML 解析崩溃；
> 2. **直角坐标与数轴极值范围防除零保护**：修复数轴与函数图在极值区间相等（如 \`[-1, -1]\`）时产生除以零得到 \`NaN\`/\`Infinity\` 的边界缺陷，增加极小正数保护阈值（\`safeSpan\`）；
> 3. **思源原生文档 IAL 块属性双引号转义**：同步题库与错题手册为原生折叠笔记时，自动对块属性值（考点名称、试题编号）中的双引号进行反斜杠转义，确保 Kramdown IAL 语法结构完整严密；全套单测扩充至 176 个测试文件、1345 项单测 100% 全部通过。

## 0.11.7 (2026-10-23)

### 用户可读摘要

> 本版本为学习报告中心全景诊断战报导出与考场交卷闭环深化升级版本。
> 1. **全景学情诊断分析报告一键导出（Full Diagnostics HTML）**：学习报告中心新增一键导出出版级 A4 完整学情报告，整合总作答、正确率、自律连击天数、艾宾浩斯临界高危考点清障清单、备考完备度五维雷达与失分考点排查，支持免外部网络直接离线打印成 PDF 或永久存档；
> 2. **模考考场成绩单战报美学与错题精练闭环**：考场交卷后呈现普鲁士学院蓝（\`--lv-brand\`）与朱砂红满分火漆印（\`--lv-accent-seal\`）战报成就胶囊矩阵；新增【🖨️ 打印本次错题精练卷】与【📥 存为错题集笔记】，实现模考错题一键纸质打印订正与沉淀消灭；全套单测扩充至 176 个测试文件、1342 项单测 100% 全部通过。

## 0.11.6 (2026-10-23)

### 用户可读摘要

> 本版本为题库管理中心交互深化与出版级考点章节分组排版升级版本。
> 1. **题库画廊管理中心重命名（renameBank）**：在题库管理中心（Bank Hub）支持直接内联重命名题库名称，修改后自动同步持久化题库注册表并平滑刷新视图；
> 2. **A4 双栏试卷与讲义按考点章节分组排版（groupByKp）**：在 A4/Letter 双栏试卷与教师讲义教案卷打印中，自动识别题目考点变更并插入优雅跨栏考点小标题（\`📌 考点章节：... \`），彻底解决大批题目跨章节排版混乱的问题；全套单测扩充至 175 个测试文件、1341 项单测 100% 全部通过。

## 0.11.5 (2026-10-23)

### 用户可读摘要

> 本版本为思源笔记本批量入库、录题即时渲染与艾宾浩斯急救看板深化升级版本。
> 1. **思源笔记本/目录整批文档一键提取导入（importFromSiyuanDocBatch）**：导入工作台支持一键批量提取搜索出的全部思源文档试题，自动按文档父子层级聚合考点（\`kp\`）并全局幂等去重；
> 2. **手工录题“所见即所得即时渲染预览”（Live Studio Preview）**：出题工作台全面接入实时公式渲染与数学图表绘制，支持即时预览 LaTeX 矩阵、分段、化学方程式、函数曲线、几何图形、柱图、饼图与数轴，告别盲打；
> 3. **首页入口看板联动【艾宾浩斯临界考点急救胶囊】**：当检测到考点记忆留存跌破 35% 临界线时，首页直接生成醒目急救卡片，支持一键发起 5-10 题定向唤醒抢救；全套单测扩充至 175 个测试文件、1340 项单测 100% 全部通过。

## 0.11.4 (2026-10-23)

### 用户可读摘要

> 本版本为思源笔记文档转入题库体验深化与离线资产安全保障升级版本。
> 1. **思源文档转入题库深度兼容（siyuanDocImporter）**：强化思源笔记原生 Markdown/Kramdown 预清洗引擎，全面兼容引用块试题（\`> \`）、无序列表选项（\`- A. \`、\`* B. \`）、问答卡（\`Q:\` / \`A:\` 与 \`【问】\` / \`【答】\`），并优雅清洗思源块引用（\`((id "锚文本"))\`）与双链（\`[[文档|别名]]\`），大幅提升直接从笔记导入题目的命中率；
> 2. **原笔记绝对只读安全防护**：从思源文档提取题目全流程采用内核内存只读导出（\`exportDocMarkdown\`），严格承诺绝对不篡改、覆盖或删除用户的任何原有笔记内容；在导入界面提供醒目的只读安全认证背书；
> 3. **题库入库溯源与确定性幂等去重**：从文档提取的试题自动绑定原思源笔记文档的标题与路径为溯源依据，基于内容指纹（\`q.hash\`）实现多次重复导入自动跳过已有题目，杜绝题库重复膨胀；
> 4. **题库画廊与思源文档双向同步**：完善多题库管理中心（Bank Hub）卡片流；一键将题库、全真试卷与错题手册格式化为思源原生可折叠笔记文档，题目带属性标记，卸载插件依然永久保留试题；全套单测扩充至 175 个测试文件、1339 项单测 100% 全部通过。

## 0.11.3 (2026-10-23)

### 用户可读摘要

> 本版本为小驴考试生态中枢统领与集市协同升级版本。
> 1. **小驴生态中枢统领落地（Epoch 6 标准联邦规范）**：主别名升级规范为 \`window.LvExam\` 并保持多别名兼容，暴露 \`whenReady\` 与 \`hasCapability\` 能力协商契约；
> 2. **跨插件联动与幽灵降级**：刷题会话结算自动向小驴打卡安全写入作答事实并广播标准 \`lv-exam:session-ended\` 生态事件；错题本接入小驴闪卡同步按钮，未安装时呈 45% 透明度幽灵态并友好引导，内置错题重练 100% 独立可用；
> 3. **视觉与战报 Bento 美学全面焕新**：顶栏与侧栏升级为 32×32 满分通关双层题卷矢量徽标（\`iconExam\`）；注入普鲁士学院蓝（\`--lv-brand\`）与朱砂红满分火漆印（\`--lv-accent-seal\`）；刷题结算呈现温情鼓励大卡片与 9999px 成就胶囊矩阵；按钮挂载物理微触感，统一 Dialog 标题栏视觉容器；
> 4. **深层工程规范与历史排雷**：补齐集市前置搜索关键词（\`小驴\`、\`小驴考试\` 等），开启独立桌面设置大窗（\`settingsWindow: true\`），预览图统一为高清轻量规范（\`preview.png\` 314KB），保持最新 256×256 殿堂级头像；移动端软键盘动态避让；升级 \`dompurify\` 依赖彻底修补安全漏洞；全套自动化单测扩充至 175 个测试文件、1337 项单测 100% 全部通过。

## 0.11.2 (2026-10-22)

### 用户可读摘要

> 本次更新为小驴考试双角色体验与深度教研评测的重大里程碑升级。全面贯通学生备考模式与教师教研模式双视角切换；实现试卷图片与截图 OCR 识别一键填单、LaTeX 数学公式规范化清洗与 KaTeX 双模语义降级渲染；推出 A4 双栏全真作答卷、机读答题卡、详解答案册与教师专用【A4 双栏授课讲义教案卷】排版打印；上线极速刷题模式（单选/判断即选即跳、错题顿歇）、题目速记标签系统（⭐️好题/⚠️陷阱/❓存疑/💡重点）多维过滤与一键专项特训；新增 Markdown 试卷与文档批量智能解析导入器；实现错题同族考点变式题特训（Drill Variant）、考前 1-3 天急救速记小抄（Cheat Sheet）、考场全真 A/B 卷选项智能洗牌防抄袭、经典考试标准化组卷模板库（行测/考研政治/法考等）与错题本一键组建限时特训卷；接入备考里程碑荣誉成长勋章墙、多平台格式导出（Moodle GIFT / Anki TSV / Markdown 题册）、考纲出题缺口深度体检与移动端左右滑动手势切题。全套单测扩充至 169 个测试文件、1309 项测试 100% 通过。

### 备考完备度体检与考点盲区雷达引擎（63-04 / 63-05 / 45-08）

- **备考完备度五维体检与健康度模型（auditExamReadiness / ReadinessHealthReport）：** 新增 `src/core/readinessRadar.ts` 纯函数领域引擎。
  - **五维备考量化体系：** 从覆盖率（`coverage`）、正确率（`accuracy`）、熟练度（`mastery`）、时间充裕度（`speed`）与近期冲刺热度（`recency`）五个维度（各 0–100 分）多维量化考前准备状态；
  - **综合健康度与考前风险评级：** 综合得分 0–100 分，自动评定优秀（$\ge 85$）、良好（$70-84$）、预警（$55-69$）与高危（$<55$）四级健康度；
  - **考点盲区与失分陷阱智能雷达（BlindspotAnalysis）：** 自动扫描未作答考点、低正确率薄弱考点与久未复习遗忘考点，按红灯（严重短板）、黄灯（潜在风险）、蓝灯（待覆盖）与绿灯（稳固优势）进行四色风险分级；
  - **备考冲刺天数预测与靶向处方：** 基于尚未掌握的薄弱题目数量与预估每日刷题能力，科学预测达到基本合格线所需的备考冲刺天数，并针对覆盖不足、正确率过低或久未做题自动开具靶向备考处方（`actionPrescription`）；
  - **体检报告 Markdown 结构化导出（exportReadinessReportMarkdown）：** 支持导出清晰结构化的备考完备度体检报告，包含五维得分表、风险考点分级清单与冲刺复习方案；
  - **应用编排层接线：** `ExamApp` 增加 `generateReadinessReport` 与 `exportReadinessReportMarkdown` 接口，无缝支持复盘与备考规划；
  - 新增 `tests/readinessRadar.test.ts` 12 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。



- **选项干扰项误概念对照与认知诊断（52-05 / 43-02）：** 新增 `src/core/misconception.ts` 纯函数领域引擎，解决做错选择题无法准确定位干扰项背后的概念混淆与命题陷阱的问题。
  - **选项级混淆概念建模（OptionMisconception）：** 为干扰项结构化建模混淆概念（`concept`）、诱导陷阱（`trapDescription`）与深度辨析准则（`counterRule`）；
  - **重复错误识别与可否认对照建议（diagnoseMisconceptions）：** 仅当学习者多次（$\ge 2$ 次）选错同一干扰项时触发高频认知陷阱警报并提供深度辨析指南，单次选错仅作温和提示并附带可否认免责说明（杜绝标签化认知诊断，严格遵守 52-05 诚实边界）；
  - **题面修订陈旧态检出（isStale）：** 题面 hash 发生变动后自动提示对照建议基于历史题面，避免题面改动后建议失真；
  - **复盘卡片 Markdown 导出（exportMisconceptionMarkdown）：** 输出包含高频错因、混淆概念与避坑准则的排版卡片；
  - **应用编排层接线：** `ExamApp` 增加 `diagnoseQuestionMisconceptions` 与 `exportQuestionMisconceptionMarkdown` 接口。
  - 新增 `tests/misconception.test.ts` 5 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 考纲换版影响评估与命名智能视图强化（51-07 / 43-05 / 65-07）

- **考纲换版差异比对与影响评估引擎（51-07 / 51-01 / 53-03）：** 新增 `src/core/syllabusDiff.ts` 纯函数领域引擎，解决官方大纲或教材考纲换版时，学习者无法感知存量题库与蓝图受波及程度的痛点。
  - **新旧大纲全路径深度比对（diffSyllabusTrees）：** 自动解析并递归对比新旧考纲树，精确分类保留节点（`retained`）、路径迁移节点（`moved`）、新增大纲（`added`）与废除节点（`removed`）；
  - **题库与模考蓝图波及深度评估（assessSyllabusImpact）：** 精准分析当前题库中绑定了被废除考点或被平移考点的题目列表；自动检出引用了失效考点的模考蓝图分段（`affectedBlueprints`），并统计新版大纲中尚未有任何题目覆盖的空白考点清单；
  - **结构化迁移向导计划生成（generateMigrationPlan）：** 支持逐题生成迁移决策（平移至新考点 `remap_to_new`、保留旧版标签 `keep_old` 或标记未映射 `mark_unmapped`）；
  - **换版评估报告 Markdown 导出：** `exportSyllabusDiffMarkdown` 导出格式美观、带节点变动与受波及明细的排版报告。
- **命名智能视图多维条件与跨工作区迁移强化（43-05 / 65-07）：**
  - **多维过滤属性扩展：** `SmartView` 与 `applyView` 新增支持题型多选（`types`）、考点前缀（`kpPrefix`）、试题来源性质（`sourceKind`）、仅错题（`onlyWrong`）、仅争议（`onlyDisputed`）与题目生命周期（`lifecycle`）多维叠加过滤；
  - **跨工作区导出与导入向导（exportSmartViewsJson / importSmartViewsJson）：** 支持将已配置的智能视图导出为标准 JSON 配置文件，并在新题库或新设备上无损导入，自动适配目标题库 ID，损坏数据安全容错。
- **应用编排层接线：** `ExamApp` 增加 `assessSyllabusChange` 与 `exportSyllabusDiffMarkdown` 接口。
- 新增 `tests/syllabusDiff.test.ts`（5 项单测），并在 `tests/smartViews.test.ts` 补充强化测试，在 `tests/appMemory.test.ts` 补充端到端接入测试。

### A4 双栏紧凑打印、可重建练习集与数据自检审计（68-04 / 65-04 / 45-12）

- **A4 双栏紧凑打印与分页防断优化引擎（68-04 / 79-02）：** 新增 `src/core/printPro.ts` 纯函数领域引擎，优化线下打印备考体验。
  - **A4/Letter 双栏流式排版（buildCompactQuestionSheetPro）：** 支持双栏紧凑排版，节省约 40% 纸张；支持页眉标题、动态页码与试卷编号；
  - **材料题组分页防断保护（break-inside: avoid）：** 强制共用材料卡片与其首道小题同页同栏连续呈现，防止跨页割裂题面；
  - **学生作答卷严格脱敏：** 绝不包含题目标准答案与解析字段，并配套 `auditQuestionSheetSafety` 严格审计红线；
  - **详解版答案手册独立生成（buildCompactAnswerSheetPro）：** 包含标准答案、考点、采分点细则与完整解析，材料题不占题号。
- **可重建临时练习集引擎（65-04 / 61-01 / 55-03）：** 新增 `src/core/rebuildableSet.ts` 纯函数领域引擎。
  - **查询声明与种子版本化存储（PracticeSetSpec）：** 只持久化查询条件、题库指纹（bankFingerprint）与随机种子，不重复复制题目实体；
  - **确定性重建与差异追踪（rebuildPracticeSet）：** 同种子完全可复现，题库改动后自动比对保留、新增、删除与修订差异，不静默替换；删除视图绝不删除题库原题；
  - **写回政策隔离：** 支持预览模式（preview 永不写回）与练习模式（practice 正常写流水）。
- **数据自检与完整性审计引擎（45-12 / 72-05）：** 新增 `src/core/dataIntegrity.ts` 纯函数领域引擎。
  - **三层全量审计（auditDataIntegrity）：** 深度审计作答流水（重复 eid、未来时间戳、空 qid、孤儿事件、非法 verdict、设备序号乱序）、错题状态机（错次连对矛盾、负连击、非法错因）与题库内容（重复 qid、缺少答案、答案超出选项范围、空选项）；
  - **分级修复建议与 UTF-8 BOM CSV 导出：** 区分可自动修复与需人工核实项目，绝不静默删除历史；导出完整审计体检清单。
- **应用编排层接线：** `ExamApp` 增加 `buildCompactQuestionSheet`、`buildCompactAnswerSheet`、`savePracticeSetSpec`、`rebuildPracticeSet`、`auditIntegrity`、`exportIntegrityCsv` 等完整接口。
- 新增 `tests/printPro.test.ts`（8 项）、`tests/rebuildableSet.test.ts`（7 项）、`tests/dataIntegrity.test.ts`（7 项）单测，并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 靶向弱项自适应攻坚专题组卷引擎（65-08 / 51-01 / 65-03）

- **靶向弱项自适应攻坚专题组卷（65-08 / 51-01 / 65-03）：** 新增 `src/core/adaptiveTarget.ts` 纯函数领域引擎，解决备考后期盲目全库无序刷题、无法靶向突破薄弱知识点的痛点。
  - **薄弱考点自动甄别（findWeakKnowledgePoints）：** 遍历多级考点大纲树，自动筛选掌握度低于警戒线（`masteryScore < 60`）或完全未练的薄弱知识点，优先选取细分层级深入（level 更深）的聚焦考点；
  - **分层混合配额抽取（assembleAdaptiveTargetSession）：** 按照“40% 高频错题 + 40% 题族变式迁移题 + 20% 未练新题”科学配额组卷（支持 5–30 题动态容量）；
  - **同源防泄露打散联动：** 自动接入 `disperseSiblings`，将抽出的同题族变式题之间相隔至少 `minSpacing`（默认 2）道题，防止前一题答案泄露降低测验效度，同时保护共用材料题组的连续作答；
  - **安全排除守卫：** 组卷严格排除用户已封存归档的题目与未决争议题；
  - **应用编排层接线：** `ExamApp` 增加 `createAdaptiveTargetSession` 统一接口，为后续智能推荐与练习台一键直达提供核心能力地基。
  - 新增 `tests/adaptiveTarget.test.ts` 5 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 主观题机考答题纸与字数实时测算引擎（54-06 / 55-05）

- **主观题机考答题纸与字数实时测算（54-06 / 55-05）：** 新增 `src/core/wordCount.ts` 纯函数领域引擎，对齐国家公务员考试申论、司法考试主观题等机考标准规范。
  - **精准字数度量模型（countWordsAndCharacters）：** 细分统计汉字字符数（CJK 统一汉字）、全角/半角标点符号、英文词数、数字串与段落数；按照“汉字+标点+英文词+数字”统揽规范核算考试标准字数（`examWords`）。
  - **字数达标状态机（evaluateWordCountStatus）：** 支持最低字数（minWords）与最高字数（maxWords）双重约束；智能判定不足（`too_few`）、合格（`fit`）、临界黄色预警（`warning`，达 90% 上限）与超限扣分风险（`exceeded`），实时提供差额字数提醒与进度百分比。
  - **25×N 机考方格答题纸网格模型（generatePaperGrid）：** 生成标准 25 列（支持自定义）机考方格矩阵，自动处理自然段首行空两格缩进，自动标记 100/200/500/800/1000 字里程碑标尺，超限格子高亮标记 `isExceeded`。
  - **应用编排层接线：** `ExamApp` 增加 `measureSubjectiveAnswer` 与 `generateSubjectivePaperGrid` 接口，结合已实现的采分点（Rubric Criteria）自评形成完整主观题作答与阅卷闭环。
  - 新增 `tests/wordCount.test.ts` 12 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 题目实测难度与区分度自动校准引擎（43-08 / 45-08）

- **题目实测难度与区分度自动校准（43-08 / 45-08）：** 新增 `src/core/itemDiscrimination.ts` 纯函数领域引擎，将经典测验理论（CTT）与计算机自适应测验（CAT）量化参数引入题库健康治理。
  - **实测难度 P 值与星级偏差校准：** 计算实际通过率 $P = \text{通过人次} / \text{有效作答人次}$（0–1），并映射为 1–5 星级实测难度（$\ge 85\%$ 为 1 星极易，$25\% - 45\%$ 为 4 星偏难，$ < 25\%$ 为 5 星极难）；对比作者预设星级生成难度偏差（`difficultyBias`），精准识别作者主观低估或高估题目难度的偏差项。
  - **极端组法实测区分度（Kelley 27% 规则）：** 引入留一法（Leave-One-Out）排除当前题自身循环偏倚，按学习者在对应会话中的能力标尺降序排列，取前 27% 高分组与后 27% 低分组计算区分度指数 $D = P_{\text{High}} - P_{\text{Low}}$（$-1.0 \le D \le 1.0$）。
  - **Ebel 标准试题质量评级与负区分度警报：** 评定优良（$D \ge 0.40$）、良好（$0.30 \le D < 0.40$）、临界（$0.20 \le D < 0.30$）与偏低（$0 \le D < 0.20$）；重点拦截**负区分度严重异常题**（$D < 0$，高分组考生答对率反而低于低分组，提示题干歧义或标准答案有误）。
  - **小样本保护与全库 CSV 体检导出：** 有效作答不足 10 人次时标记 `confident: false`，避免小样本误判；`exportDiscriminationCsv` 导出带 UTF-8 BOM 的全库题目质量体检清单（满足 45-08 文本等价物）。
  - **应用编排层接线：** `ExamApp` 增加 `auditBankDiscrimination`、`getItemDiscrimination` 与 `exportBankDiscriminationCsv` 接口，并在 `src/core/itemAnalysis.ts` 联动重导出。
  - 新增 `tests/itemDiscrimination.test.ts` 7 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 错题四要素自诊断短模板与反思备忘引擎（52-04 / 44-07）

- **错题四要素自诊断短模板与反思备忘引擎（52-04 / 44-07）：** 新增 `src/core/selfDiagnosis.ts` 纯函数领域引擎，解决做错题仅看答案解析无法纠偏思维盲区、旧版反思缺乏结构化约束的痛点。
  - **结构化四要素自诊断模型（SelfDiagnosisEntry）：** 规范记录 `thought`（当时解题思路与误判点，“当时怎么想”）、`rootCause`（根因分类：审题粗心/概念混淆/运算失误/时间紧迫/选项陷阱/知识盲区，“错在哪里”）、`rationale`（书本依据或法条条款，“依据出处”）、`checklist`（下次同类题避坑检查点，“下次检查点”）。
  - **避坑检查点预设字典（DEFAULT_CHECKLIST_HINTS）：** 用户未输入检查点时，依据所选错因智能带入经典备考避坑行动指南（如审题粗心带入“圈出否定词并核对两遍设问”）。
  - **独立存储与版本化时间轴追加（appendDiagnosisToDoc / getLatestDiagnosis）：** 与官方解析、标准答案和作答流水物理隔离，改题不覆盖个人诊断，支持多次答错时版本化时间轴记录，复习时始终回显最新一次检查点，并支持上限 10 条保护防存储膨胀。
  - **复盘 Markdown 导出与旧版平滑兼容：** 支持导出规范的自诊断 Markdown Callout 复盘卡片（安全红线：绝不泄露题目标准答案）；内置 `fromLegacyReflection` 兼容迁移旧版单一文本反思。
  - **应用编排层接线：** `ExamApp` 增加 `saveWrongDiagnosis`、`getLatestDiagnosis`、`listDiagnosisHistory` 与 `exportDiagnosisMarkdown`，无缝兼容既有 `saveWrongReflection`。
  - 新增 `tests/selfDiagnosis.test.ts` 9 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 题族同源识别与练习防泄露暂缓引擎（65-03 / 52-07）

- **题族同源识别与练习防泄露暂缓引擎（65-03 / 52-07）：** 新增 `src/core/siblingBury.ts` 纯函数领域引擎，解决题族衍生变式、正反向卡或材料题在练习中紧密相连导致的前题提示后题答案（答案泄露）问题。
  - **多维同源特征识别（areQuestionsSiblings）：** 支持题族父子关联（`family.parentId` 判定）、同族衍生兄弟判定、材料组（`group`）关联判定；变式保持独立 `qid` 与作答流水，不自动凭字面相似度推断同源（严格遵守 65-03 边界）。
  - **防答案泄露暂缓出列（burySiblingsForPractice）：** 借鉴经典 Anki Bury Siblings 机制，练习队列中若出现同族变式，仅保留首发题目出列，后置兄弟题自动暂缓至下次练习或次日，附带透明中文回执；支持一键开启/关闭；模考（Mock）模式触发绝对安全豁免，绝不改写卷面题目与顺序。
  - **材料题组优先保护（preserveMaterialGroups）：** CBT 材料阅读理解题组（一读多题）默认开启保护，材料子题紧凑连续作答不被打散，仅针对变式题与正反向卡执行暂缓。
  - **会话内兄弟题打散（disperseSiblings）：** 支持重排队列使得同一题族兄弟题相隔至少 `minSpacing`（默认 3）道无关题目，消除提示效应；材料题组保持原子块紧凑不被割裂。
  - **应用编排层接线：** `ExamApp` 增加 `burySiblings` 与 `disperseSiblings` 统一接口，且严格遵守 reschedule-off 契约，暂缓不删除题目、不修改底层的 FSRS 调度排期。
  - 新增 `tests/siblingBury.test.ts` 10 项单测并在 `tests/appMemory.test.ts` 补充端到端接入测试。

### 考点层级大纲树与掌握度穿透聚合（51-01 / 39-07）

- **考点层级大纲树与多级穿透聚合引擎（51-01 / 39-07）：** 新增 `src/core/kpTree.ts` 纯函数领域引擎，解决考点只能单层首段聚合、无法呈现真实备考多级章节与知识树深度的核心缺陷。
  - **多级大纲树自底向上构建（buildKpTree）：** 自动解析多层斜杠分隔考点路径（如 `资料分析/比重计算/现期比重`），构建多叉树形结构并完整自平衡维护父子关系。
  - **穿透加权统计与指标聚合：** 将叶子考点的题量、做题总人次、答对数、独立题数（去重 qid）与掌握题数（最近一次作答正确）逐层穿透汇总至父级和祖先大纲节点，计算真实的考点覆盖率（`coverage`）、正确率（`accuracy`）与综合掌握度得分（`masteryScore`，0-100 分）。
  - **快速检索与智能剪枝（findKpSubtree / flattenKpTree / pruneKpTree）：** 支持精准定位任意深度的考点子树；支持将大纲树深度优先前序扁平化展开（支持 `maxDepth` 深度限制与 `includeLeafOnly` 过滤）；支持依掌握度或题量进行智能树形剪枝。
  - **核心重导出与 ExamApp 接线：** 在 `src/core/report.ts` 导出考点树纯函数，并在 `ExamApp` 增加 `getKpTree` 统一领域调用。
  - 新增 `tests/kpTree.test.ts` 9 项单测并在 `tests/appMemory.test.ts` 补充应用层真实题目和流水端到端测试。

### 模考 CBT 键盘盲打与答题卡无障碍导航（40-06 / 45-03）

- **模考 CBT 键盘与答题卡盲打导航引擎（40-06 / 45-03）：** 新增 `src/core/cbtKeyboard.ts` 纯函数领域引擎，将键盘作答意图解析、题型快捷键分流与答题卡二维穿梭从组件中彻底解耦。
  - **快捷键精准分流（resolveCbtKeyAction）：** 支持单选 A-D 快速选中、判断题专享快速键位（T / Y / 1 快速判对、F / N / 2 快速判错）、多选题 Enter 确认提交前进、F 键切换标旗 Flag、Shift+S 秒级唤起/折叠演算草稿纸。
  - **答题卡网格二维键盘穿梭（computeGridNavigation）：** 支持在 5 列答题卡网格中垂直上下（±5）与水平左右（±1）方向键穿梭，并严格遵循 CBT 作答流锁（lockout）人机对话顺序作答守卫，禁止越过未答边界。
  - **跨分段大题快速翻转（computeSectionNavigation）：** 支持 PageUp / PageDown 快速在试卷不同分段大题的首题之间穿梭，Home / End 快速跳转卷首与卷尾。
  - **输入焦点与输入法严格守卫（isTargetEditable）：** 处于 INPUT、TEXTAREA、SELECT、contentEditable 区域或中文输入法（IME）合成选词期绝对不误触发快捷键；Ctrl/Alt/Meta 系统修饰键原样放行。
  - **组件接线：** 重构 `src/ui/mock/MockTab.svelte` 中的 `onExamKey`，将此前内联的零散逻辑收口至纯函数引擎。
  - 新增 `tests/cbtKeyboard.test.ts` 14 项单测，全面覆盖键位分流、输入法隔离、答题卡网格穿梭与分段大题跳转。

### 考前急救冲刺与动态间隔压缩引擎（53-04 / 39-02 / ADR 0003）

- **考前急救冲刺与动态间隔压缩调度（53-04）：** 新增 `src/core/cramScheduler.ts` 纯函数领域引擎，解决临考阶段长周期 FSRS 复习间隔无法在考前及时触达薄弱题目的核心痛点。
  - **考前紧急度自适应分级（computeExamUrgency）：** 自动根据目标考试日期与当前时间测算距考天数，划分为常规备考（`relaxed`，>14天）、阶段冲刺（`sprint`，8-14天）与临考急救（`emergency`，≤7天）三档姿态。
  - **动态间隔压缩算法（compressIntervalDays / computeCompressionFactor）：** 依据临考天数动态计算非线性压缩因子（临考 3 天内压缩比率高达 0.15），强制将考前复习间隔限制在距考天数的一半以内（最少保底 1 天），大幅提高考前盲区暴露频次。
  - **多维加权急救候选提取（extractCramCandidates）：** 综合错次基础分、顽固题攻坚加权（+35分）、错因系数（知识盲区×2.0、题目陷阱×1.6、粗心×1.2）以及全新盲测题补足，同时严格排除已被用户封存归档题与争议题。
  - **防过载容量配额计算（calculateCramBudget）：** 按单题平均耗时与学习者时间预算科学测算可完成量，在急救模式下自动压紧安全上限（最高 40 题），防止临考焦虑导致的任务爆量与心理疲惫。
  - **ADR 0003 契约与队列身份闭环（createCramSessionSpec）：** 冲刺会话严格标记 `queue: "cram"` 与 `writesBack: false`（Anki reschedule-off 契约），出具明确中文回执告知学习者作答流水如实保留、但绝不破坏内核卡包的长期稳定间隔。
  - **应用编排层接线：** `ExamApp` 增加 `emergencyCramDrill` 与 `getExamUrgency` 接口，无缝兼容既有 `cramDrill`。
  - 新增 `tests/cramScheduler.test.ts` 8 项测试，并在 `tests/appMemory.test.ts` 补充应用编排层急救规格闭环测试。

### 模考全真试卷固化与离线导出引擎（55-07 / 68-01）

- **模考全真试卷不可变快照固化（55-07）：** 新增 `src/core/paperSnapshot.ts` 纯函数领域引擎，支持将模考组卷结果物理冻结为不可变试卷快照（`PaperSnapshot`）。
  - **题面与判分元数据全量冻结：** 完整深拷贝并固化每道题目的题干、选项、标准答案、解析、分段、每题分值、考点、出处、共用材料组（group）、主观采分点（rubric）及结构化数值/多空判分规则（answerSpec），使历史考卷不再依赖题库实时状态。
  - **试卷防篡改与完整性校验（verifyPaperIntegrity）：** 生成基于所有题目属性的全局不可变内容指纹（`contentFingerprint`），严格校验题目数量、分值累计与每题 hash 校验和，快速检测试卷是否被外部恶意篡改。
  - **题库漂移检出（detectPaperDrift）：** 精准比对当前在册题库与冻结试卷，检出在题库中已被修改（driftedQids）或被删除（missingQids）的题目，声明历史卷面不可变且成绩防静默篡改。
  - **试卷题目还原（paperSnapshotToQuestions）：** 允许直接将快照题目无损还原为 `Question` 实体数组，支持在断网或原题库被删场景下直接基于固化试卷重现模考。

### 试卷与答案册排版导出（68-01）

- **纯享作答题卷与配套答案手册 Markdown 导出（68-01）：**
  - **纯享作答真题卷（exportPaperMarkdown）：** 规范排版卷头（时长、满分、及格线、注意事项）、分段大题标题、共用材料题组（同组材料卡片仅展示一次，子题紧凑邻接）、选项列表、填空下划线及简答题答题区域；**严格落实安全红线：导出的学生作答卷绝不包含标准答案与试题解析**。
  - **详解版答案手册（exportAnswerKeyMarkdown）：** 按题号完整导出标准答案、考核考点、试题出处、完整解析、数值容差（绝对/相对容差与等价单位换算规则）、多空答案规则及主观采分点自评表格（包含采分要点、权重、判定参考及满分/部分分/未达标等级划分）。
  - **应用编排层接线：** `ExamApp` 增加 `savePaperSnapshot`、`loadPaperSnapshot`、`listPaperSnapshots`、`deletePaperSnapshot` 与 `exportPaper`，并自动维护 `mock/papers/index` 持久化索引（支持上限 50 份安全滚动）。
  - 新增 `tests/paperSnapshot.test.ts` 8 项测试，并在 `tests/appMemory.test.ts` 补充应用层持久化闭环单测。

### 测评与复习规划（每日计划欠账与超额处理，44-05）

- **每日计划欠账与超额补偿引擎（44-05）：** 新增 `src/core/dailyPlan.ts` 纯函数领域引擎，规范连续缺席后的欠账累积、自适应补偿策略分配、爆量防护与重算预览确认。
  - **欠账累积（accumulateDeficit）：** 仅在有计划且昨日实际完成数小于计划数时累加新增欠账，超额完成或全额完成时自动清零，杜绝负值累积。
  - **三档补偿策略（calculateCompensation）：**
    - 恒定日补（`constant`）：将剩余欠题均匀分摊至未来每一天（含今日）。
    - 顺延（`roll-over`）：今天不增加额外补偿量，欠账安全后移至考后，减轻当前备考焦虑。
    - 考前集中加量（`pre-exam`）：距考试天数 $\le 5$ 天时才启动集中补偿冲刺，非临考期保持平稳。
  - **防爆量夹取（Floor/Cap Guard）：** 严格将单日补偿量夹取在 `[minDailyFloor, maxDailyCap]` 区间内，若设定的上限低于保底则以绝对上限为准，彻底消除连续缺席后任务翻倍爆量的心理门槛。
  - **预览与执行严格解耦（generatePlanPreview / executePlanRecount）：** 生成包含明确中文推导说明的结构化预览对象，必须经用户显式确认后才采纳新配额，用户取消或放弃时安全回退保持原配额，不搞静默强加。
  - 新增 `tests/dailyPlan.test.ts` 16 项测试，全面覆盖欠账累计、未启用策略兜底、各策略行为、夹取保护、完整预览生成与确认/取消双分支。

### 测评与复习规划（未来到期负荷预测，39-06）

- **未来到期负荷预测与建议每日量（39-06）：** 新增 `src/core/loadForecast.ts` 纯函数领域引擎，依据作答间隔与艾宾浩斯/FSRS 遗忘衰减模型预测未来 7 / 14 / 30 天每日到期题数与累计待复习负荷。
  - **杜绝未来幽灵数据：** 严格以本地自然日（YYYY-MM-DD）为时区日界，今天 23:59:59 之前已到期的题目全部归入当前积压（`backlogCount`），未来逐日预测仅从明日开始计算，不将过期积压题假装成未来的任务。
  - **双口径统计：** 支持“已练题目”（依据作答流水计算到期）与“内核卡片”（依据 riff 传入的实际到期时刻）双口径，未练题目不参与衰减曲线。
  - **建议每日复习量：** 依据积压量与窗口预测负荷科学平摊计算建议每日量（`recommendedDaily`），支持上限（默认 50 题）与保底（默认 5 题）夹取，防止缺席几天后指数级爆量打消学习积极性。
  - **文本等价物导出：** 提供带 UTF-8 BOM 的未来负荷 CSV 导出（`exportLoadForecastCsv`），并在 `src/core/report.ts` 统一重导出。
  - 新增 `tests/loadForecast.test.ts` 10 项测试，覆盖到期估算、积压归零、双口径隔离、未来偏移窗口、建议量夹取与 CSV 导出完整性。

### 修复（错题状态机与手动处置时效，39-05）

- **手动处置（mastered/removed/snoozed）后再错按约定恢复在册：** `app.wrongItems` 此前仅凭 `w.wrongCount > o.wrongCount` 判定手动处置是否失效；而当错题消灭后再错时，`replayer.ts:102` 将新一轮错次重置为 1（与新轮次测试对齐），导致一旦原处置快照 `o.wrongCount >= 1`，`1 > o.wrongCount` 恒为 false，**手动标记掌握或移除的错题在消灭后再错永远无法回到活跃错题列表**，与 39-05「手动处置后再错按约定恢复」验收直接违背。
  - 新增 `src/core/wrongState.ts`：依据 `types.ts:116` 契约声明（`lastWrongAt: 最近一次答错时间（手动覆盖层时效判断依据）`），实现 `isOverlayEffective` 双保险时效判定（只要 `w.lastWrongAt > o.at` 即最近一次答错晚于处置发生时刻，或 `w.wrongCount > o.wrongCount` 错次递增，覆盖立即失效，题目自动重回在册状态；snoozed 暂缓状态在未到期时若发生再次答错也立即失效回册）；实现 `filterEffectiveActiveWrongs`（纯函数过滤出排除有效覆盖后的真正活跃错题）、`isWrongSuppressed`/`isWrongSnoozed`/`isWrongArchived`（独立状态判断）与 `nextStreakCorrect`（错→对→错→对留在册，错→对→对才消灭的状态转移纯函数）。
  - 接线：`app.ts` 中的 `wrongItems()`、`listArchivedWrongs()`、`isWrongArchived()` 与 `isWrongSnoozed()` 全部收口并委托给 `wrongState.ts` 纯函数。
  - 新增 `tests/wrongState.test.ts` 15 项测试，并在 `tests/replay.test.ts` 补齐「消灭后再手动 mastered，再错按约定恢复在册」的端到端真实回归，全量 139 个测试文件、1045 项单测全部通过。

### 修复（自评语义与客观判分分离，39-04）

- **Hard 档位不再被等同于客观答错：** `app.reciteAnswer` 此前用 `selfRating >= 3` 把 Hard（2，"有点难"）判定为 `verdict: "wrong"`，导致**背诵连击在 Hard 时与 Again（1，"完全不会"）同等清零**——把学习者「费力但成功想起来」的努力等同于「未回忆成功」，既打击学习连续感，又让面向客观判分的 `verdict` 字段与用户自评事实深度混淆，违反 39-04 验收。
  - 新增 `src/core/selfRating.ts`：`selfRatingMeta` 明确四档自评元数据（Again/Hard/Good/Easy，与 39-01 riff.Rating 同序同值），核心区分在于 **Hard 是 `recalled=true` 但 `effortful=true`**（费力但成功回忆），唯有 Again 属于 `recalled=false`；`answerFacts` 把客观判分与自评两套事实**分别保留**（背诵/闪卡场景 `objective: null`，不伪造客观对错）；`reciteStreakEffect` 修正连击规则（Again 清零、Hard 保持不清零但也不递增毕业计数、Good/Easy 顺利回忆才递增，既防止勉强回忆混入已掌握，又保护既有连击不被误杀）；`binaryToSelfRating`/`selfRatingToBinary` 明确二元模式映射（记住=Good(3)而非Easy、忘了=Again(1)；反投影 Hard 归记住了）；`reciteBreakdown`/`reciteBreakdownText` 在组结算中把 Hard 单列为「费力但成功」，不与未回忆成功混淆。
  - 接线：`replayer.ts` 背诵连击改依 `selfRating` 与 `reciteStreakEffect` 直接判定，不再借道 `verdict`；`app.reciteAnswer` 写入自评流水时设置 `verdict: "not_attempted"`，客观判分留空，对错由 `selfRating` 独立承载。
  - 新增 `tests/selfRating.test.ts` 23 项测试，并在 `tests/appMemory.test.ts` 增加「Hard 不清零背诵连击，Again 才清零」的真实端到端回归，全量 138 个测试文件、1028 项单测全部通过。

### 修复（AI 用量记账，41-05）

- **失败的 AI 调用不再被漏记花费：** `CountingChannel` 只在成功路径累加输出量，`AiTaskRunner` 的失败信封恒为 `tokens: 0`——失败与取消的请求虽然已经把输入送出（真实消耗了算力），却完全不计入花费统计，违反 41-05「花费统计不漏失败调用」的验收。
  - 新增 `src/core/usageLedger.ts`：`summarizeUsage`/`recordCall`/`emptyLedger` 按次记账（失败与取消计入 `sent` 与 `charsIn`，只有 `skipped`=未送出才不算消耗）；`usageReceipt` 生成一行回执并明示「失败与取消的调用同样已送出，计入用量」；`cancelOutcome` 定义三阶段取消语义（送出前可声称无消耗、在途**不可**声称已撤回、任何阶段都不得静默继续批准后续分片）；`completedSlices`/`missingSlices`/`partialResult`/`partialResultReceipt` 保证已完成分片保留、缺口如实标注、重试只补缺片、不把部分成果说成完整。
  - 接线：`CountingChannel.chat` 改为逐次入账（成功记 `ok`；超时/中止记 `cancelled`；其余记 `failed`，输入的字符消耗如实计入）；`AiTaskRunner` 失败信封的 `tokens` 按通道累计用量上报（非计数通道按消息字符数保守估算），不再是 0。
  - 新增 `tests/usageLedger.test.ts` 23 项测试，并在 `tests/aiTask.test.ts` 增加 5 项失败用量回归（含「用 CountingChannel 时失败信封 tokens > 0」这一旧实现会失败的用例）。

### 修复（评级结果可恢复，39-03）

- **riff 评级失败不再被静默吞掉：** `reciteAnswer` 此前返回 `void` 并以 `catch {}` 吞掉全部 riff 写回异常，UI 既无法区分「未转卡 / 已记录 / 待确认 / 成功 / 失败」，也不具备防双击能力——背诵自评写回失败时用户看不到任何提示，可能重复点击并重复提交。
  - 新增 `src/core/ratingOutcome.ts` 结果状态机：`ratingOutcome` 区分五种结果（`not-a-card` / `recorded` / `pending-confirm` / `failed` / `skipped-offline`），优先级为 非法自评 > 未转卡 > 离线 > 写回结果；每种结果带中文名、`terminal`/`needsConfirm`/`canRetry` 与如实说明，**不夸大成功、不隐瞒失败**。`classifyWriteError` 把超时与网络中断归类为「结果不明」而非「失败」。
  - 防双击与重复提交：`RatingGuard` + `ratingAttemptKey`（在途占位拒绝并发点击、失败后放行重试、成功后幂等拒绝）。
  - 不盲重放：`pendingConfirmHint` 与 `shouldReplay` 依据内核 `LastReview` 与申请时间判断是否已落库（含时钟偏差容差），结果不明时先核对再决定；`reciteAnswer` 改为返回 `RatingOutcomeView`，并把真实 `deckId`/`cardId`/`rating`/`requestedAt` 存入待确认队列（aux 键 `riff/pending-ratings`），成功或未转卡不记。
  - UI：背诵界面新增评级结果 chip（绿=已写回 / 琥珀=待确认或离线 / 红=失败，hover 显示完整说明），并接入防双击与退出重置。
  - 新增 `tests/ratingOutcome.test.ts` 22 项测试（五态区分与优先级、异常归类、防双击在途/已完成/失败重试、待确认核对与幂等判断、时钟容差）。

### 修复（队列身份，39-02）

- **cram / 每日 / 收藏 / 快练的作答不再伪装成普通练习：** UI 写作答流水时 `queue` 字段只区分 `wrong`，其余模式一律记 `normal`，导致冲刺（cram）、每日一练、收藏练习在流水里**全部丢失队列身份**——「cram 是否写回调度」「这次是不是内核对到期卡的复习」在数据层无从核对，与 `docs/adr/0003-one-scheduler-three-forms.md`「cram 永不写回（Anki reschedule-off）」的定案和 39-02 验收直接冲突。
  - 新增队列身份单一真相源 `src/core/queueIdentity.ts`：`queueKindOf` 把会话模式映射为 `normal`/`wrong`/`cram`（未知模式**保守归 normal**，不猜测成 cram，以免丢失错题/复习身份）；`queueSemantics` 给出三类队列的写回策略与如实说明（cram 明确标注「永不写回 · reschedule-off」）；`allowsSchedulerWriteBack` 把「不写回」固化为可测试的显式契约，而不是靠调用方到处漏掉写回调用；`writeBackReceipt` 生成结算一行回执（明确是否调用 riff）；`countByQueue` 按队列聚合，缺 `queue` 的旧流水事件向后兼容计为 normal。
  - 接线：PracticeTab 作答流水的 `queue` 改由 `queueKindOf` 产出；结算页新增「队列身份 · 不写回内核调度」chip（hover 显示完整回执），使普通练习不会被误读为内核复习。
  - 新增 `tests/queueIdentity.test.ts` 14 项测试，全量 136 个测试文件、1042 项单测全部通过。

### 重构（浏览过滤谓词抽离到 core，Round 5）

- **PracticeTab 浏览过滤谓词抽出到 core 纯函数模块：** `src/core/browseFilter.ts`（89 行）：`matchesBrowseFilter`、`filterBrowseQuestions`、`questionMatchesKeyword`。提取 PracticeTab 内联过滤箭头函数，注入 `wrongCountOf`/`helped`/`recent` 集合参数。净减少 PracticeTab 约 49 行内联逻辑。
  - 新增 `tests/browseFilter.test.ts` 17 项测试，全量 135 个测试文件、1025 项单测全部通过。

### 修复（内核 429 限流恢复，718）

- **718 kernel 429 retry now honors `Retry-After`:** `parseRetryAfterMs` and `computeRetryDelayMs` in `src/kernel/client.ts`. Used by `HttpTransport.post` and `postForm`. +7 tests in `tests/kernelClient.test.ts`.

### 修复（riff rating off-by-one, 39-01）

- **39-01 riff rating off-by-one FIXED (P0 correctness bug)** — upstream `github.com/siyuan-note/riff` defines Again=1/Hard=2/Good=3/Easy=4 (`iota + 1`), not 0-3. Fixed `selfRatingToRiffRating` → 1-4 (null for invalid), narrowed `client.reviewRiffCard` to `1|2|3|4`.

### 修复（虚拟排名与百分位，63-05）

- **63-05 virtual percentile (Round 1)** — `src/core/percentile.ts` (286 lines): erf/normalCdf/normalPdf, `buildPoolModel`, `computePercentile`, `buildPercentileCurve`, `buildScoreBands`, `exportPercentileCsv`. Wired into MockTab score card. Honesty boundary: labeled synthetic model or user's own history (≥5 runs, excluding current run). +32 tests.

### 修复（主观采分点与自评，55-05）

- **55-05 subjective rubric (Round 2)** — `src/core/rubric.ts` (387 lines): 2–5 criteria, normalized weights, 3 levels + unknown, snapshot freeze + `isRubricDrifted`. Wired into PracticeTab manual entry and feedback self-assessment. +33 tests.

### 重构（结构债与可测性）

- **浏览过滤谓词抽出到 core（`src/core/browseFilter.ts`）：** 浏览页的 10 类过滤（章节 / 题型 / 生命周期 / 争议 / 定向 id / 来源 / 错题 / 已求助 / 近期练习 / 关键词）此前以匿名箭头函数内联在约 8400 行的 `PracticeTab.svelte` 中，**没有任何测试覆盖**。
  - 抽出 `matchesBrowseFilter`（单题谓词）、`filterBrowseQuestions`（批量，保持原顺序）与 `questionMatchesKeyword`；错题计数与已求助/近练集合改为显式注入（`wrongCountOf` / `helped` / `recent`），使谓词保持纯函数、无 IO，同时把「过滤语义」与组件渲染解耦。`@@none` 来源语义与「去空白精确匹配」等既有细节原样保留。
  - PracticeTab 只保留把响应式状态装配成纯输入的薄层（`questionInSection` 的组件内引用已随之移除，净减少约 49 行内联逻辑）。
  - 新增 `tests/browseFilter.test.ts` 17 项测试，覆盖关键词大小写与多字段命中、题型/生命周期（缺省视为 published）/争议（resolved 不算）、定向 id、来源 `@@none`、错题计数注入、求助与近练集合缺失时一律排除（不静默放行）、章节 rootId 精确与 hpath 前缀、多条件 AND 短路与批量顺序保持。
  - 边界：跨库命名视图的「显式确认」仍属 UI 层拦截，不在谓词内（保持纯函数语义）。

### 修复（内核限流恢复契约，718）

- **429 退避遵循服务端 `Retry-After`：** 既有实现识别 429 为 retryable，但退避时长完全靠正则猜测固定 1 秒，**忽略了内核实际给出的 `Retry-After` 头**，限流后无法按服务端要求等待。
  - 新增共享纯函数 `parseRetryAfterMs`（支持秒数与 HTTP-date 两种合法形式；非法、负值与缺失返回 `null` 由调用方回退本地退避；超大值夹取到 `RETRY_AFTER_MAX_MS = 60s`，避免异常头导致长时间挂起）与 `computeRetryDelayMs`（服务端头优先于本地退避；`Retry-After: 0` 表示可立即重试且不叠加本地退避；无头时 429 起步 1s、其余 300ms 线性递增）。
  - `HttpTransport.post` 与 `postForm` 均从响应头读取并遵循该契约；`FetchLike` 契约补充可选 `headers.get`。新提取的助手同时消除了两处重复的退避代码分支。
  - 新增 7 项回归（`tests/kernelClient.test.ts`），含「服务端要求 2s 时实际等待 ≥1.8s」的实测用例——固定 1s 退避会在此失败，以及无头回退、`postForm` 路径、非法值与上限夹取。
  - **边界：** 生产实际走 `app-runtime.makeTransport`（宿主 `fetchSyncPost`，无法读取 HTTP 响应头），该路径仅在 body `code===429` 时识别、退避为本地 300ms×n；真机密集调用复测仍待宿主环境。

### 修复（正确性，上游契约对齐）

- **riff 闪卡评级 off-by-one（39-01，P0）：** 从上游源码确证了评级契约并修正既有实现。`github.com/siyuan-note/riff` 的 `store.go` 定义 `const ( Again Rating = iota + 1; Hard; Good; Easy )`，即 **Again=1 / Hard=2 / Good=3 / Easy=4**，与 `go-fsrs` 的 `models.go`（`Again Rating = iota + 1`）同值；`fsrs_store.go` 的 `Review` 以 `schedulingInfo[fsrs.Rating(rating)]` 索引调度表，因此越界值会以不存在的键索引失败（go-fsrs 的 0 是 `Manual`，riff 未使用）。
  - 既有 `selfRatingToRiffRating` 返回 0–3（整体偏移一位，且 0 非法），意味着**背诵自评的 riff 写回评级一直是错的**：选「完全不会」发送 0（无对应调度项），其余档位也各低一档。
  - 修正：`selfRatingToRiffRating` 返回 `1|2|3|4`，非法值返回 `null`；`binaryToRiffRating` 改为 记住=Good(3) / 忘了=Again(1)；`kernel/client.ts` 的 `reviewRiffCard` 参数类型收窄为 `1|2|3|4`（越界值在类型层即被拒绝）；`app.reciteAnswer` 在映射失败时**跳过发送**（非法值不发送，符合 39-01 验收）。
  - 测试同步为上游契约值（不再以旧自洽值验收，正符合 39-01「不以当前映射函数的自洽测试验收」的要求）：`tests/memory.test.ts` 断言 1→Again(1)…4→Easy(4) 并新增非法值门控与合法域共 5 项；`tests/appMemory.test.ts` 断言 2→Hard(2)、4→Easy(4)。文档同步：`docs/02-数据模型设计.md` 与 `docs/adr/0003-one-scheduler-three-forms.md` 更新为上游契约。
  - **仍开放：** 真机逐档请求与 Reps/LastReview/nextDues 实测对照需宿主环境；39-02（队列身份与 cram 写回语义）、39-03（评级结果不确定恢复）继续待做。

### 主观题评分纵深

- **主观采分点与自评（55-05）：** 新增主观采分点与自评引擎（`src/core/rubric.ts`），支持作者为简答/论述题配置 2–5 个采分点（各自权重与满意度等级，可选参考要点），用户交卷后逐项自评。
  - **录题工作台：** 新增「主观采分点设置」折叠区，按每行 `描述 | 权重 | 参考要点` 录入（`#` 开头为注释、权重可省略等权），带实时采分点预览；解析失败如实报错而非静默丢弃作者输入，规格经 `validateRubric`（数量、重复 id、空白描述）拦截后持久化为 `custom-exam-rubric` 块属性。
  - **练习作答：** 简答题反馈区落地逐采分点自评 UI（完全满足 / 部分满足 / 未达标 / 无法判断），实时显示「最终自评分 X / Y」（全部评完）或「已评 X / Y · 尚有 N 项未评」（部分自评），并支持记录与导出明细 CSV。
  - **诚实边界：** 未评项得分为 `null` 且不计入分母，绝不折成 0 分；全部采分点评完前不生成最终自评分；自评是对作答的自我判断而非作答事件，写入独立 aux 存档（`rubric/assessments`）而非 attempt 流水，不污染正确率与错题派生；快照冻结当时 rubric 修订号，作者改 rubric 后 `isRubricDrifted` 检出漂移并显式标注，历史自评分不被静默重算；界面与导出均声明「自评不代表官方阅卷」，不由 AI 决定最终分。
  - 新增 `tests/rubric.test.ts` 33 项测试，覆盖权重归一、宽容解析与往返、等级回退、未评隔离与 0 分区分、历史冻结与漂移检出、CSV/摘要文本等价物。**133 个测试文件 / 910 项测试**全部通过。

### 备考测评与成绩解释力

- **模考虚拟排名与百分位模拟（63-05）：** 新增虚拟排名与百分位模拟引擎（`src/core/percentile.ts`），包含 erf / normalCdf / normalPdf 数值实现、参考池建模、百分位换算、累积分布曲线采样与分数段分布。模考成绩单新增「虚拟排名与百分位模拟」面板，展示 Top N%、百分位、标准分 z（高出参考池均值几个标准差）、10 分档分数段分布柱形与 CDF+PDF 累积曲线，并支持导出模型 CSV（45-08 文本等价物契约）。
  - **诚实边界：** 本项目没有真实考生样本。参考池优先由本人历史模考成绩（≥5 场，且排除当前 run，避免自我抬高池均值）估计均值与标准差；样本不足时自动回退到显式标注的「通用虚拟模型（均值 60 / 标准差 15）」。界面徽标、曲线 `aria-label`、说明文案与 CSV 均声明演算值与真实考生排名无关，并按来源区分「本人历史分布 · N 场」与「通用虚拟模型」两种口径，不使用「击败 xx% 考生」这类暗示真实人群的措辞。标准差异常（历史全员同分）回退虚拟标准差，脏数据（NaN/Infinity）剔除、越界得分夹取，避免除零与无限陡峭分布。
  - 新增 `tests/percentile.test.ts` 32 项测试，覆盖 erf/CDF/PDF 数学正确性（对齐查表值、归一化积分）、参考池回退与诚实边界、百分位单调性与 Top% 互补、分数段概率完整覆盖、CSV 与界面快照一致性。

## 0.11.1 (2026-10-19)

### 用户可读摘要

> 本版本为备考测评与题库生命周期重大里程碑升级。全面实现题目作者生命周期（草稿/待审/发布/废弃）与发布前强校验守卫；历史作答流水与开考试卷严格锁定不可变题版指纹，改题不改历史成绩并可回溯版本漂移；大批量导入支持中断取消与精准断点续传；会话内错题重排精准标记延迟回忆并细分初答正确率；实现争议题处置单与孤儿题诊断，默认净化模考与日常刷题池；共用题干新增材料只读卡片与兄弟题微型导航药丸条；题库 Peek 抽屉支持选项选择率直方分析与 0% 死干扰项检出；支持顽固题阈值诊断、建议处置与错题在册/封存归档双 Tab 切换；模考蓝图引入版本化评分政策（标准/部分分/倒扣分）与 5 题对比样例验算；练习反馈新增三档时机策略（逐题即时/小组延迟批次/会话末复盘）；实现正文挖空出题、演算草稿纸、题库快速去重合并与核心考点能力雷达图。全套单测扩充至 131 个测试文件、845 项测试 100% 通过。

### 核心功能与备考深度升级

- **题目作者生命周期与发布守卫（43-01）：** 落地完整 `draft` ↔ `review` ↔ `published` ↔ `deprecated` 状态机流转；发布前严格执行发布守卫（Publish Guard），阻断缺题干、缺答案、单多选选项少于 2 项或存在空选项、答案越界及孤儿材料组题目的非法发布；手工录题工作台支持保存草稿与正式发布，题库浏览新增生命周期筛选与微徽标，Peek 抽屉支持状态快速流转、回退与阻断提示；题块持久化同步 `custom-exam-status` 属性且平滑向后兼容既有题库。
- **作答事件题版不可变绑定与修订漂移检出（55-07 / 43-01）：** 作答事件（`AttemptEvent`）增加不可变题版快照 `qVersion`（不可变 hash、标准答案、修订时间戳及判分规格种类），日常练习、纸笔回录与全真模考作答时物理锁定当时的题目内容指纹；Peek 抽屉作答回执下钻接入 `isAttemptVersionDrifted` 引擎，题目后续被作者修订时显式标注「✏️ 题面已修订（原答案: A）」，确保历史作答可追溯且真实成绩不被改题静默篡改。
- **批量导入中断取消与部分失败精准断点续传（38-04 / 46-03 / U08）：** 新增导入断点检查点机制（`ImportCheckpoint`），在多文档大批量导入遭遇用户取消、网络中断或部分写入故障时自动持久化断点快照（记录已确认入库 ID 与待写入题目集合）；导入页面顶部常驻未完成导入任务感知条，支持一键「继续写入（N 题）」与「放弃断点」，续传仅追加剩余题目，杜绝重复写入已确认行；导入完成页按 U08 规范清晰分列【已确认入库】、【已写待索引】（`pendingIndex` 提示内核正在构建搜索索引，不把索引滞后误报为写入失败）与【未处理/失败】项，支持精准重试未确认项；全部题目确认读回后自动清除断点。
- **会话延迟回炉错题策略与回忆事件标记（44-04 / U08）：** 在 `PracticeSession` 状态机中落地错题重排的尝试序号跟踪（`attemptIndex`）与延迟重测判定（`isDelayedReview`）；练习界面做题头新增「🔄 错题回炉·延迟回忆」提示芯片，作答事件（`AttemptEvent`）准确记录 `delayedReview: true` 标记，彻底区分独立初答与会话末尾延迟回忆，防止同屏答案提示虚增初答保留率；结算页新增初答正确率与回炉消灭数（`delayedRecovered`）分列指标。
- **争议题状态机与处置单闭环（57-04）：** 新增争议题模型与状态管理（`src/core/dispute.ts`），覆盖答案多解、题干缺条件、标准答案存疑、考点法规过期及其它争议场景；模考组卷引擎（`assemble`）、日常快刷与背诵池默认自动排除未解决的争议题，确保全真模拟卷严肃性与日常训练质量，杜绝有争议题持续污染题库抽卷；题库浏览工具栏新增「⚠️ 仅争议题」快捷筛选开关与列表行争议微徽标；题库 Peek 抽屉增加争议题状态微徽标、争议标记与处置单解决面板，支持详细记录争议事实证据与处置决议（如更正解析、补充前提），并同步记入题目修订时间线；题块持久化写入 `custom-exam-dispute` 属性。
- **材料组上下文模式与兄弟题导航（43-03）：** 实现材料组上下文引擎（`src/core/materialContext.ts`），在做题主视图中将共用材料固定为只读上下文卡片，并自动挂载兄弟题微型导航药丸条（`[小题 1] [小题 2] ...`）；实时展示每道兄弟题的作答状态（✓ 已答对、✕ 已答错、高亮当前题、浅底未答、灰底未排入卷）；`PracticeSession` 扩充 `jumpTo` 与 `jumpToQid` 支持卷面跨题一键跳转；切题、重载与抽题时材料母块正文保持完整，材料正文绝不误当题干或答案输入；长材料保留折叠与展开交互。
- **题目使用深度分析与选项选择率/干扰项效率（43-02）：** 实现题目使用分析与干扰项效率引擎（`src/core/itemAnalysis.ts`），计算有效作答人次、正确率、跳过率与平均作答耗时，样本低于 5 次时自动标注「数据不足」置信提示；选择题逐项统计选项选择率直方图，智能识别正确答案、有效干扰项与零命中死干扰项（Dead Distractor，0% 选项）；Peek 抽屉增加折叠式深度分析面板与直观直方条展示；支持一键导出带 UTF-8 BOM 的单题使用分析与选项明细 CSV。
- **题库生产者质量概览与孤儿题目诊断（43-04）：** 实现孤儿题目与引用完整性诊断队列纯函数（`detectOrphans`）及健康报告结构化 CSV 导出（`exportHealthReportCsv`）；深度覆盖无母块材料子题（`orphan_group_sub`）、空材料母块（`orphan_group_material`）、断链资料引用（`broken_material_ref`）、无有效答案（`defect_no_answer`）与选项不足（`defect_no_options`）；题库健康面板常驻孤儿队列行，支持点击具体缺陷 chip 直达过滤题库浏览列表进行靶向修复与清除过滤；支持一键导出结构化体检清单 CSV。
- **顽固题处理而非无限回流与归档状态机（52-06）：** 实现顽固题诊断与处置建议引擎（`src/core/stubborn.ts`），错次达到门槛（累计做错 ≥3 次且连续正确为 0）或极端耗时（≥120s 且错次 ≥2）自动判定为顽固题；智能提供暂缓复习、封存归档、补前置考点与争议排查建议；新增错题封存归档状态机（`app.archiveWrong` / `unarchiveWrong` / `listArchivedWrongs`），归档错题彻底移出日常刷题与每日计划，避免反复刷题吞噬备考时间，同时历史记录与统计完整保留；若归档题后续再次做错，覆盖层自动失效回册；错题本支持在册错题与已封存归档双 Tab 切换，常驻「🔥 仅顽固题」筛选开关与处置按钮，Peek 抽屉接入顽固题状态诊断与快捷暂缓/归档。
- **版本化评分政策与样例验算模拟器（55-04）：** 实现评分政策引擎与样例验算模拟器（`src/core/scoringPolicy.ts`）；支持标准计分（`standard`）、多选少选部分分（`partial_indefinite`）、多选与多空全额部分分（`partial_all`）、倒扣分惩罚机制（`penalty`，支持答错扣除 `0.5×` 分值且未答不扣分）及四档舍入策略（`raw`、`round`、`floor`、`ceil`）；默认启用 `floorZero` 保证卷面与总分最低为 0 分，避免产生负总分；提供固定 5 题通用标准算例（满分 10 分）进行全政策得分对比演算；模考蓝图配置增加评分政策选择下拉与样例验算折叠卡片，模考成绩单与快照持久化冻结开考时的评分政策，并在成绩卡明确标出计分规则。
- **反馈时机策略三档与小组批次小结（44-01）：** 实现反馈时机策略引擎（`src/core/feedbackTiming.ts`），设置项升级为三档下拉选择器（逐题即时 `immediate`、小组延迟 `group`、会话末集中复盘 `end`，并平滑向后兼容旧版设置）；练习会话在 `group` 模式下每完成 5 题小组边界自动弹出复盘卡片（展示本组题号范围、准确率与逐题对错微徽标），平时提交轻提示已记录并自动前进；三种反馈时机策略在底层产生严格相同的不可篡改作答流水事件（`AttemptEvent`）。
- **思源正文划重点挖空出题引擎（52-09）：** 实现正文挖空出题解析引擎（`src/core/cloze.ts`），智能识别思源原生高亮语法 `==重点词==` 与经典双花括号 `{{重点词}}` / `{{c1::概念::提示语}}`；自动将挖空词替换为规范下划线横线 `____`，单空提取标准答案，多空（≥2空）自动以 `;;` 连接并挂载 `MultiBlankSpec` 结构化多空规则；在批量导入工作台提供专属「正文划重点挖空出题」选项卡与语法切换开关，支持粘贴笔记一键批量识别并入库题库，彻底打通“阅读笔记即出题”的极速制卡工作流。
- **演算草稿纸浮层与单题/全卷草稿隔离（52-08）：** 实现演算草稿纸状态机与纯函数引擎（`src/core/scratchpad.ts`），为复杂计算、理科与行测题目提供专注演练草稿纸；练习台与全真模考场做题头部常驻「📝 演算草稿纸」按钮，并支持快捷键 `Shift+S` 秒级唤起与折叠；支持「单题专属草稿」与「全卷共用草稿」双模式自由切换，切题时草稿自动按题隔离与保存，与正式作答答案严格解耦绝不污染提交；提供一键复制与清空操作，会话结束安全释放。
- **题库全文快速去重合并助手（43-07）：** 实现题目去重合并与历史流水迁移引擎（`src/core/duplicateMerger.ts` / `ExamApp.mergeDuplicateQuestions`）；在题库健康面板点击重复簇即可展开并排对比明细卡片（展示每题的 ID、题型、考点、出处、选项、解析及作答人次）；提供「保留此题并合并」一键操作，智能将重复题中更丰富的考点、解析、年份、难度等字段合入目标题，将所有被合并题目的作答流水（`AttemptEvent`）全部安全重映射迁移至保留题目（`remapQuestionId`），并自动调用思源内核安全删除重复题块，重算派生错题与做题统计。
- **知识点掌握度能力雷达图与 CSV 矩阵导出（63-04）：** 实现核心考点能力雷达图纯函数几何引擎（`src/core/radar.ts`），自动提取 3–8 个顶层核心维度，计算极坐标网格环、同心轴、多边形面积与文字标签锚点坐标；在报告中心考点掌握度板块落地「数据表」与「矢量能力雷达图」双重视图无缝切换，支持深浅主题与高对比度模式自适应，支持一键导出带 UTF-8 BOM 的考点能力矩阵 CSV（严格满足 45-08 文本等价物与 WCAG 无障碍规范）。全套单测扩展至 131 个测试文件、845 项测试全部通过。

### 验证与边界

- `pnpm guard` / `pnpm check` 通过：131 个测试文件 / 845 项测试；Svelte 0 错误 / 0 警告，类型、i18n（1419 键）、架构、样式与 lint 全绿通过。
- `pnpm build` 通过，Vite `index.js` 1,330.91 kB / CSS 113.44 kB；9 文件白名单验证通过，`release:check` 8/8 通过。
- Chrome harness：`smoke-ui` 12/12，`smoke-shared-ux` 9/9，`smoke-recite-responsive` 通过，`smoke-report-actions` 通过，`smoke-workflows-ux` 通过，`smoke-sample-ui` 19/19 项通过，16 个生产断点 0 溢出。

## 0.10.4 (2026-10-17)

### 用户可读摘要

> 修复已观测到的练习台冷启动/异步恢复空值崩溃路径，并保留隔离宿主冒烟验证；顶栏只保留一个小驴考试主入口，点击后进入考试工作台，模考、报告和错题本从工作台内部导航进入。题库中心抽屉支持键盘连续翻题；重构题目转闪卡引擎（正面思考、背面揭晓），并补齐本地笔记持久化与复盘文档导出路径。

### 修复与稳定性

- **练习台启动稳定性：** 为 `ExamApp` 异步生命周期补齐空值安全保护，新增 `app-ready` 总线广播通知机制，覆盖思源重启恢复标签页时的已观测空值路径；修复容器高度坍塌并增加骨架屏过渡。
- **顶栏一级总入口：** 顶栏仅注册一个【小驴考试（内测版）】按钮，左键直接打开考试工作台；模考、报告、错题本和设置由工作台或命令面板进入。
- **页签实例归属：** 新增 `TabAppRegistry` 按实例管理已挂载组件，页签 destroy 只卸载自身，避免同 type 历史页签覆盖引用后误卸载其他页签；新增 4 项回归。
- **真实宿主盒模型：** 为插件内容补齐 `border-box`，修复主内容原有 44px 横向溢出；同步去掉 harness 全局盒模型 reset，避免测试台隐含样式掩盖生产漏项。
- **资料关联反馈：** 资料列表与详情的关联题数改用响应式快照，新增关联、改链、解绑后即时刷新；补充 workflow 回归。Chrome 视图截图脚本改用共享启动器并跟随当前“确认作答”文案。
- **资料深链加载：** 从命令、恢复页签或 `app-ready` 时直接进入学习资料会主动刷新资料与关联快照，避免非响应式存储尚未加载时显示空态。
- **资料笔记缓存：** 返回资料页会同步当前笔记抽屉，资料被移除时自动关闭抽屉并清理旧缓存，避免切换或宿主刷新后展示已删除笔记。
- **启动命令队列：** 插件初始化期间收到的模考/报告命令会在应用就绪后保持目标页签，不再被默认练习台回落覆盖；顶栏入口仍固定进入练习台主页。
- **响应式交互细节：** 修复 760–1119px 紧凑侧栏中快捷行动菜单被 74px Rail 裁切的问题；菜单改为按插件面板边界定位，支持低高度滚动、44px 触达尺寸及完整键盘焦点循环。修复窄屏背诵四级自评被四列样式覆盖导致的横向溢出，并补充 320/390/600px、窄分栏、暗色和大字号回归。

### 备考体验与触感优化（Tactile UI）

- **⚡ 快捷行动枢纽（Quick Launcher）：** 侧栏黄金位升级为复合操作胶囊，弹出半透明毛玻璃微质感菜单，集成即刻速刷（15题）、快速录题、全真模考、错题特训、批量导入、AI出题，适配折叠纯图标栏与键盘 Escape / Tab 交互。
- **题库中心 Peek 抽屉连续翻题：** 抽屉右上角常驻当前题目位置计数（`3 / 48`），提供 `‹` 上一题与 `›` 下一题快捷按钮，支持全局键盘快捷键（`↑/k/←` 与 `↓/j/→`）像翻实体卡片般极速连贯核题。
- **全场景备考第一视角话术与即时反馈：** 做题即时反馈直观对比【我的作答】vs【正确答案】，错因一键打标胶囊支持键盘数字 `1/2/3` 秒级打标；纯键盘回车极速流转下一题；模考倒计时增加 5 分钟琥珀警告与 1 分钟警示红预警；错题本收敛到工作台 Rail，避免宿主出现重复入口。
- **滚动条样式：** 引入 6px 桌面细滚动条样式并适配深浅模式；宿主仍可能保留平台原生滚动行为。

### 闪卡重构与本地笔记持久化镜像

- **题目转闪卡专项重构：** 实现题型到正反面列表项闪卡 Markdown 的转换引擎（`questionToFlashCardMarkdown`），并由题库同步路径写入思源卡包；各题型和历史数据仍需按宿主场景继续核验。
- **本地笔记与复盘导出：** 新增《错题复盘本》导出、《模考战报》Markdown 复制和 `syncBankToLocalDocs` 归档接口；这些路径的持久化范围以实际写入回执和宿主回归为准。
- **本地闪卡读取缓存：** 引入带 TTL 的卡包映射（60s）与到期卡块（15s）内存缓存，并在转卡/自评时主动失效，缓存命中时避免重复读取。
- **题目修订历史与作者生命周期闭环（43-01 / B5）：** 修订时间线记录全字段快照（每题最多保留 10 条），提供 `diffQuestion`、`formatDiffSummary`、`canTransitionLifecycle` 纯函数；`updateQuestionContent` 记录已发生字段变更，Peek 抽屉支持变更字段微徽标和版本回滚。接入完整 `draft` → `review` → `published` → `deprecated` 状态流转与发布守卫（Publish Guard），阻断缺答案、缺选项或孤儿材料的非法发布；手工录题工作台支持保存草稿与发布题目，题库浏览支持生命周期多维筛选，题块持久化同步 `custom-exam-status` 且旧题库平滑向后兼容。
- **作答事件题版不可变绑定与修订漂移检出（43-01 / 55-07）：** 作答事件（`AttemptEvent`）增加不可变题版快照 `qVersion`，日常练习、纸笔回录与模考作答时物理绑定当时的题目内容指纹（`hash`）与标准答案（`answer`）；Peek 抽屉作答回执下钻接入 `isAttemptVersionDrifted` 漂移检出引擎，题目后续修改时显式标注「✏️ 题面已修订（原答案: A）」，确保历史作答可追溯且成绩不被改题静默篡改。
- **批量导入中断取消与部分失败精准断点续传（38-04 / 46-03 / U08）：** 新增导入断点检查点机制（`ImportCheckpoint`），在多文档大批量导入遭遇用户取消、网络中断或部分写入故障时自动持久化断点快照（记录已确认入库 ID 与待写入题目集合）；导入页面顶部常驻未完成导入任务感知条，支持一键「继续写入（N 题）」与「放弃断点」，续传仅追加剩余题目，杜绝重复写入已确认行；导入完成页按 U08 规范清晰分列【已确认入库】、【已写待索引】（`pendingIndex` 提示内核正在构建搜索索引，不把索引滞后误报为写入失败）与【未处理/失败】项，支持精准重试未确认项；全部题目确认读回后自动清除断点。
- **会话延迟回炉错题策略与回忆事件标记（44-04 / U08）：** 在 `PracticeSession` 状态机中落地错题重排的尝试序号跟踪（`attemptIndex`）与延迟重测判定（`isDelayedReview`）；练习界面做题头新增「🔄 错题回炉·延迟回忆」提示芯片，作答事件（`AttemptEvent`）准确记录 `delayedReview: true` 标记，彻底区分独立初答与会话末尾延迟回忆，防止同屏答案提示虚增初答保留率；结算页新增初答正确率与回炉消灭数（`delayedRecovered`）分列指标。
- **争议题状态与处置单闭环（57-04）：** 新增争议题模型与状态管理（`src/core/dispute.ts`），覆盖答案多解、题干缺条件、标准答案存疑、考点法规过期及其它争议场景；模考组卷引擎（`assemble`）、日常快刷与背诵池默认自动排除未解决的争议题，确保全真模拟卷严肃性与日常训练质量，杜绝有争议题持续污染题库抽卷；题库浏览工具栏新增「⚠️ 仅争议题」快捷筛选开关与列表行争议微徽标；题库 Peek 抽屉增加争议题状态微徽标、争议标记与处置单解决面板，支持详细记录争议事实证据与处置决议（如更正解析、补充前提），并同步记入题目修订时间线；题块持久化写入 `custom-exam-dispute` 属性。
- **材料组上下文模式与兄弟题导航（43-03）：** 实现材料组上下文引擎（`src/core/materialContext.ts`），在做题主视图中将共用材料固定为只读上下文卡片，并自动挂载兄弟题微型导航药丸条（`[小题 1] [小题 2] ...`）；实时展示每道兄弟题的作答状态（✓ 已答对、✕ 已答错、高亮当前题、浅底未答、灰底未排入卷）；`PracticeSession` 扩充 `jumpTo` 与 `jumpToQid` 支持卷面跨题一键跳转；切题、重载与抽题时材料母块正文保持完整，材料正文绝不误当题干或答案输入；长材料保留折叠与展开交互。
- **题目使用深度分析与选项选择率/干扰项效率（43-02）：** 实现题目使用分析与干扰项效率引擎（`src/core/itemAnalysis.ts`），计算有效作答人次、正确率、跳过率与平均作答耗时，样本低于 5 次时自动标注「数据不足」置信提示；选择题逐项统计选项选择率直方图，智能识别正确答案、有效干扰项与零命中死干扰项（Dead Distractor，0% 选项）；Peek 抽屉增加折叠式深度分析面板与直观直方条展示；支持一键导出带 UTF-8 BOM 的单题使用分析与选项明细 CSV。
- **顽固题处理与错题封存归档状态机（52-06）：** 实现顽固题诊断与处置建议引擎（`src/core/stubborn.ts`），错次达到门槛（累计做错 ≥3 次且连续正确为 0）或极端耗时（≥120s 且错次 ≥2）自动判定为顽固题；智能提供暂缓复习、封存归档、补前置考点与争议排查建议；新增错题封存归档状态机（`app.archiveWrong` / `unarchiveWrong` / `listArchivedWrongs`），归档错题彻底移出日常刷题与每日计划，避免反复刷题吞噬备考时间，同时历史记录与统计完整保留；若归档题后续再次做错，覆盖层自动失效回册；错题本支持在册错题与已封存归档双 Tab 切换，常驻「🔥 仅顽固题」筛选开关与处置按钮，Peek 抽屉接入顽固题状态诊断与快捷暂缓/归档。
- **版本化评分政策与样例验算（55-04）：** 实现评分政策引擎与样例验算模拟器（`src/core/scoringPolicy.ts`）；支持标准计分（`standard`）、多选少选部分分（`partial_indefinite`）、多选与多空全额部分分（`partial_all`）、倒扣分惩罚机制（`penalty`，支持答错扣除 `0.5×` 分值且未答不扣分）及四档舍入策略（`raw`、`round`、`floor`、`ceil`）；默认启用 `floorZero` 保证卷面与总分最低为 0 分，避免产生负总分；提供固定 5 题通用标准算例（满分 10 分）进行全政策得分对比演算；模考蓝图配置增加评分政策选择下拉与样例验算折叠卡片，模考成绩单与快照持久化冻结开考时的评分政策，并在成绩卡明确标出计分规则。
- **反馈时机策略三档与小组批次小结（44-01）：** 实现反馈时机策略引擎（`src/core/feedbackTiming.ts`），设置项升级为三档下拉选择器（逐题即时 `immediate`、小组延迟 `group`、会话末集中复盘 `end`，并平滑向后兼容旧版设置）；练习会话在 `group` 模式下每完成 5 题小组边界自动弹出复盘卡片（展示本组题号范围、准确率与逐题对错微徽标），平时提交轻提示已记录并自动前进；三种反馈时机策略在底层产生严格相同的不可篡改作答流水事件（`AttemptEvent`）。
- **快速撤销作答与流水安全回滚状态机（44-09）：** 实现作答撤销状态机（`PracticeSession.undoLastSubmit` / `AttemptLog.popLatest` / `ExamApp.undoLastAttempt`）；在做题反馈态下支持通过快捷键（`Ctrl+Z` / `Meta+Z` / `u`）或反馈条右侧「↩️ 撤销作答」小胶囊秒级反悔撤回刚才的提交；撤销时从已答队列安全弹出，若答错曾追加至队尾则同步剔除错题重排，将游标恢复到该题并还原作答前草稿；流水回滚后自动使 `derived()` 派生视图失效重算，彻底消除被撤销的错题记录，解决键盘极速流误触痛点。全套单测扩展至 127 个测试文件、815 项测试通过。全套单测扩展至 124 个测试文件、792 项测试通过。
- **输入安全分层与危险协议防穿透加固（73-01 / 73-02 / B7）：** CSS 属性拦截增强（拦截 `@import`、`image-set()`、`attr()`、`env()`、`--*` 自定义变量注入及 `animation/transition/will-change`）；`<a>` 标签外链强制补齐 `rel="noopener noreferrer"` 并清除 `javascript/vbscript/file/blob/data` 危险伪协议；`<input>` 标签严格限定为 `checkbox`；`<img>` 严格校验 `data:` 图片格式；`redactUrlForDisplay` 深度清洗不可见控制字符。
- **富文本渲染复合缓存与 LRU 容量预算（69-04 / 69-05 / B8）：** `renderStem` 重构为复合指纹键（`qid#sha1like(stem)`），题干修改后缓存自动失效；加入 LRU 访问刷新与 FIFO 淘汰（上限 1000 题防内存膨胀）；提供 `invalidateRenderCache(qid)` 定向清理，并在 `updateQuestionContent` 题干变更时联动清理。
- **交互与使用细节修复：** 修复了工作区未完成的 `MockTab` 全屏动态状态切换、`PracticeTab` Peek 抽屉快捷收藏 (E 键与星标按钮)、文件拖拽导入 (drag & drop 支持 xlsx/csv/txt/md/gift/aiken) 以及相关 ARIA 与 TS/ESLint 规范。

### 验证与边界

- `pnpm guard` / `pnpm check` 通过：124 个测试文件 / 792 项测试；Svelte 0 错误 / 0 警告，类型、i18n、架构、样式与 lint 通过。
- `pnpm build` 通过，Vite `index.js` 1,253.18 kB / CSS 107.03 kB；9 文件白名单、逐文件 hash 部署和 `release:check` 8/8（367 个链接）通过。
- 隔离 SiYuan 3.8.8-alpha.3 / browser-desktop / v0.10.4 的历史布局两轮各完成 5 次点击 + 10 次重载；清理旧恢复页签后，最新单会话以 `--reloads 20 --settle-ms 1500` 通过 5 次点击 + 20 次重载，练习页签保持 `1 → 1`，顶栏 1 / 状态栏 0 / Dock 0、主页面可见、无页面异常/diagnostics、横向溢出 0。最终包笔记回归 `4 → 5`，切换/重载/唯一落盘读回通过。
- 当前 Chrome harness：smoke-ui 12/12，sample-ui 19 项（含 16 个断点无横向溢出、无页面错误），shared-ux 9 项、workflow、背诵响应式回归和报告操作均通过。
- 探索阶段曾出现 `{code:410,msg:'Plugin lifecycle has ended'}` 和重载空白；页签实例归属的确定性缺陷已修。stress 结果只证明当前环境和本轮次数内未复现，不代表全平台白屏已根治。

## 0.10.3 (2026-10-16)

### 用户可读摘要

> 完成 R54 UI 优化后的全方位回归收口：修复题库 Peek 抽屉的键盘焦点与移动端触控细节，补齐存储与 AI 失败时的异步错误处理，并强化浏览器自动化检查的稳定性。

### 修复

- **Peek 抽屉交互：** 增加 `aria-hidden`、`inert`、Tab 焦点循环、Esc 关闭和关闭后的焦点归还，移动端关闭控件达到 44px 触控目标。
- **失败路径可恢复：** 存储写入和 AI 用量记录的后台 Promise 统一消费拒绝结果，避免失败时产生未处理 Promise rejection，同时保留界面可继续操作。
- **回归覆盖：** 新增存储失败与 AI 用量失败测试，修正工作流 mock 快照字段，Chrome 优先用于浏览器巡检，并修复原型材料重试按钮的并发点击竞态。

### 验证与边界

- `pnpm guard` 通过（115 个测试文件、663 项测试；类型、Svelte、i18n、架构、样式与 lint 全绿）。
- `pnpm build`、`pnpm verify:package`（9 文件白名单）和 `pnpm release:check`（8/8）通过；Chrome UI smoke、工作流、原型状态和报告操作检查全部通过。
- 本版未连接实时思源主机，未执行 `SIYUAN_TOKEN` / `SIYUAN_WORKSPACE` 依赖的宿主级验收；AI 端点配置、真实导入导出和 Android WebView 仍按既有边界记录。

## 0.10.2 (2026-10-16)

### 用户可读摘要

> 全面落地 R54 原型高级交互（题库 Peek 抽屉、手工双栏实时题面预览、出题工作台子导航与资料出题闭环），全界面深度重塑微质感与物理动效（专注练习纸面、模考 CBT 答题卡双层雷达脉冲呼吸灯、全局 ⌘K 命令面板、移动端 Bottom Sheet 安全区）。

### 交互与质感（R54 原型高级交互落地）

- **题库浏览 Peek 抽屉：** 题目点击从行内膨胀升级为现代右侧滑入抽屉（桌面端）与底部 Sheet（移动窄屏 <=759px），彻底保护列表滚动位置与筛选条件；列表行增加 `.active-peek` 微发光选中态，支持遮罩点击与 Esc 键退出并精准归还焦点，抽屉内部完整承载编辑、修订历史、思源打开、反链、资料关联、作答回执下钻、AI 错因假设与闪卡生成，并常驻“只练这道题”快捷入口。
- **手工录题工作台双栏所见即所得：** 左侧字段录入、右侧即时渲染真实考场纸感题面（20px、行高 1.75）；支持单选/多选/判断微键帽选中高亮、填空题数值容差与多空逐空（;;）模拟输入框、简答自评要点提示，并增加“换一道新题”草稿一键重置功能。
- **出题工作台 Studio 任务子导航：** 在手工录题、学习资料、批量导入、AI 出题四大页面顶部落地统一微卡片式 Studio 子导航栏，支持出题场景一键平滑穿梭与触控横滑。
- **资料与出题一键闭环：** 资料详情支持“带入录题”与“带入 AI 材料”，每条个人笔记卡片支持“用此笔记出题”，实现从资料阅读到题目生成的无缝串联。
- **微质感与物理动效全面精修：**
  - **模考场 CBT 专注体验：** 答题卡当前题增加双层雷达微脉冲呼吸动画，总分卡片增加微发光与及格线晶体徽章。
  - **专注练习与背诵纸面：** 作答主纸面卡片注入微内高光与温润次表面，选项卡片增加悬浮向右微位移与触压微弹性反馈（`active: scale(0.985)`）。
  - **全局 ⌘K 命令面板：** 重塑为深邃毛玻璃遮罩、微内高光、快捷键微键帽与选中微光条。
  - **移动端触控体验：** 底部 Sheet 增加顶部把手指示条与底部安全区避让（`env(safe-area-inset-bottom)`），出题子导航增加流畅触控横滑。

### 验证与边界

- 生产构建通过，Vite JS 1,212 KB、CSS 100 KB，发行包 package.zip 9 文件白名单验证通过。
- `pnpm guard` 全套门禁通过（115 个测试文件、661 项测试全绿，Svelte 0 错 0 警，i18n 1200 键完全对齐，42 项架构守卫通过，15 个样式文件零裸颜色值全部合规）。
- 自动化 UI smoke 12/12 流程通过，16 个生产断点与 18 个原型断点边缘零溢出。

## 0.10.1 (2026-10-16)

### 用户可读摘要

> 修复创建示例题库时题目已保存却提示失败的问题，并校准宿主数据审计与验收记录。

### 修复

- **示例题库写入确认：** 思源返回的批量写入回执缺项时，回读题库原文核对实际落盘题目；全部确认后完成创建，避免将成功写入误报为失败。
- **只读数据审计：** 使用真实的 `data/storage/petal` 路径，补齐行动和 AI 历史文件扩展名，修正打卡桥接位置；合法的已清空会话不再误判损坏，非法 JSON 与不符 schema 的记录仍报告失败。
- **冒烟报告：** 原生导出未能取得有效 ZIP 时如实报告当前结果，并明确 multipart 导入在本轮未执行。

### 验证与边界

- 新增示例题库空回执回读回归和 4 项只读 CLI fixture 测试；发布门禁包含完整 guard、生产构建、包白名单及 release 检查。
- 隔离 SiYuan 3.8.7 已核对 12 道原创示例题、练习反馈、作答事件与活动会话持久化；只读审计为 3 项通过、19 项待对应旅程、0 项失败。
- 错题重练、完整模考恢复与报告、UI 导入恢复、Android WebView 和真实 AI 旅程仍待验收；headless 原生导出取文件返回 404，未据此宣称导入/导出闭环通过。

## 0.10.0 (2026-10-15)

### 用户可读摘要

> 全面重塑设计系统与微质感，注入现代复合弥散阴影、微内高光与次表面层级；根治核心视图卡片覆盖全局样式的缺陷，升级作答阅读沉浸感、选项键帽悬浮手感、模考 CBT 答题卡与动态保存指示灯。

### 优化

- **微质感设计系统升级**：引入复合弥散阴影（`--lv-sh-card`）、微内高光（`--lv-inset-highlight`）、拟物微键帽阴影与微色调半透明边框，彻底告别单层生硬黑影与死灰色铅笔线。
- **全局卡片与按钮微弹性手感**：全局卡片升级为带顶部 1px 细微内发光与柔和微光晕，按钮与选项点击交互赋予物理微弹性反馈（`active: scale`）。
- **根治核心视图 Scoped 样式覆盖**：修复了练习台、模考场、报告中心局部样式重复硬编码覆盖全局高质量 Token 的缺陷，全界面卡片重获通透厚度感。
- **作答题面与专注体验**：题干字号提升至 20px、行高 1.75，带来书籍纸质般的沉浸阅读感；选项卡片增加悬浮向右微位移与淡紫微浸润，重塑 A/B/C/D 拟物微键帽（等宽字体与按键微投影）。
- **模考 CBT 矩阵与当前题定位**：答题卡格子采用正方形矩阵排列，避免宽屏拉伸变形；当前作答题目增加双层雷达发光外环定位与标旗态高亮。
- **数据复盘与 53 周热力图**：四象限微卡片改用温润浅底与 26px 加粗大字；53 周热力图格子圆角收敛为 3px，新增悬停平滑放大 1.4 倍并提亮微交互。
- **全局保存状态指示器**：顶栏保存状态胶囊增加表面微高光与 hover 抬升，并在保存中（pending）赋予平滑呼吸脉冲灯动画。
- **背诵模式自评与键盘提示**：背诵自评按钮提升高度至 48px，按评分等级（Again/Hard/Good/Easy）分别赋予红/琥珀/绿/紫色温润微光晕。
- **全局次表面与空状态沉淀**：全局沉淀 `.lv-empty`（60px 柔和微图 + 次表面虚线内微光卡片）与 `.lv-detail`，解决报告中心空态无样式裸奔问题；全量输入框落地 3px 现代软光环聚焦。

## 0.9.8 (2026-10-14)

### 用户可读摘要

> 修复点击练习台没有页面反馈的问题，打开失败时会明确提示并允许重试。

### 修复

- **练习台入口失败反馈**：捕获思源宿主创建自定义页签时的同步异常和异步拒绝，避免点击练习台无响应；打开期间锁定重复点击，失败时显示可读提示并允许再次尝试。

## 0.9.7 (2026-10-14)

### 用户可读摘要

> 增加原创示例题库，并梳理建库、导入、作答、续做、模考、报告与设置的完整路径，让操作条件、保存反馈和失败恢复更清楚。

本版同时收拢 R54 原型与生产界面的 UI token，并接入普通笔记块出题入口。

### 新增

- **普通块出题入口**：从块菜单读取完整 kramdown，过滤包装与插件元数据后预填现有 AI 出题/审核页；材料为空、离线、读取失败和超长均有明确提示或重试入口。
- **示例题库**：12 道原创题覆盖单选、多选、判断、普通/数值/多空填空与简答；首页提供创建和打开入口，文档附练习、错题、报告与模考演示步骤。

### 优化

- **UI token 收敛**：统一色彩、间距、字号、行高、字重、圆角、阴影、层级和动效时长；通用按钮、输入框、标签、卡片共用变体，保留暗色主题和窄屏断点。
- **可复核指标**：`pnpm metrics:style` 记录源码样式快照；本轮裸 `px` 约 1318→1028，`lv-*` token 种类约 88→124。
- **作答引导**：按题型提供选择、判断与文字输入的说明；简答题明确参考答案与自评用途。
- **建库反馈**：创建期间禁用重复操作，失败后保留重试入口；固定示例文档和题目身份，重试通过文档原文核对，避免索引延迟造成重复写入；已经完成的示例不覆盖用户编辑或删除。
- **导入校对**：显示目标题库及新增/更新数量，更新式重导可单独提交；试导只处理未确认题目，操作期间锁定目标，失败保留候选供重试。
- **AI 候选**：保留本批材料、题库和命题要求，页面额外要求与设置共同生效；跨库时说明原因并禁用写入，修复题目仍需审核。
- **笔记与设置**：切换资料保留各自笔记草稿，替换未保存草稿先确认；保存成功后才提示完成，失败保留输入并说明下一步。
- **导航与键盘**：完善窄屏抽屉关闭、焦点归还、读屏展开状态、命令面板方向键和输入法兼容，避免后台页签与宿主编辑器误响应作答快捷键。
- **报告下钻**：点击薄弱考点后先进入当前题库并筛选对应题目，用户核对题目后再开始练习。
- **今日学习节奏**：今日页显示近七天本地作答量与明确空态；示例练习、纸笔回录成功后刷新统计。周卡在窄屏改为堆叠显示，原型同步演示合成数据与无记录状态。
- **首次进入引导镜像**：原型首页补齐零作答三步引导、导入/手工/AI/练习/报告入口和跳过状态，与生产的新手路径相呼应。
- **报告范围说明**：R54 原型标注日期、题库和全局指标各自口径，并说明固定示例图表不会随范围筛选；今日战报预览的写入范围也常驻可见。
- **窄屏与可访问性**：首用步骤使用有序列表语义，390×844/640 下第三步和跳过入口可滚动、键盘聚焦并操作；320px 报告 KPI 改为两列，比分值保持单行。
- **生产周对比说明**：报告周对比注明按自然周比较本周与上周，不受上方日期筛选影响。
- **主题显示**：练习模式卡片明确使用主题文字和图标颜色，修复暗色模式下标题与图标对比不足。
- **模考与报告**：可设置考试时长，说明自动判分题型、交卷影响及统计范围；写入成绩提供防连点与失败重试。
- **手工录题保护**：切换题型会先确认清理当前答案；录题草稿快照现在包含数值单位与容差设置，重载后可继续编辑。

### 修复

- **页内导航**：修复模考无题库入口及报告侧栏切换页签无反应。
- **题块读取**：恢复完整题干、选项和解析结构，防止单选题丢失选项、解析提前混入题干。
- **逐题草稿**：切到下一题时显示该题自己的草稿，防止继承上一题的输入。
- **提交交互**：改答原因提示放在操作按钮下方，避免输入失焦时推动按钮、丢失首次点击；清空输入后重新禁用提交。
- **模考联动**：考试及成绩页保留原题库和卷面，回到配置页再读取切换后的题库，防止错题复盘和成绩导出串库。
- **模考及格线**：按百分制得分比例判断是否及格，让低满分的示例试卷也能正确显示成绩。
- **录题答案**：删除选择题选项时同步调整答案字母，空选项不再被静默删除造成错位。
- **续做完整性**：核对题库归属，删除题目后同步修正游标、已答位置和草稿，保留队尾重试位置。
- **报告口径**：日期范围使用本地自然日，作答统计和下钻一致；今日战报只汇总当前题库今天的记录，打开重练不再提前结清行动。
- **文件拖拽**：修复拖入文件时的参数传递，并将文件接收限定在插件内容区。
- **原型同步**：R54 手工录题补齐数值规格演示与多选/重复选项校验，状态 smoke 和结构化答案 smoke 继续覆盖对应交互。

## 0.9.6 (2026-10-10)

### 用户可读摘要

> 完善首次使用引导、空态与错误反馈，并打通练习台、模考场和报告中心的题目交接与数据刷新。

### 新增

- **首次使用引导**：用“建题库 → 带入题目 → 开始练习”说明核心路径，并补充示例题、AI 配置和报告入口提示。
- **题库状态反馈**：题目读取失败可重试，空题库提供导入和手工录题入口，模式按钮会按前置条件禁用并说明原因。

### 优化

- **跨板块联动**：薄弱考点组卷、行动重练和模考错题回炉会携带题库上下文，已打开的练习台可直接接管目标会话。
- **报告与模考反馈**：报告支持完整刷新和自动更新；模考蓝图、交卷保存、恢复、导航和计时状态提供明确的忙碌/错误反馈。
- **导航与多页签**：命令面板按当前可见页签响应快捷键，错题本命令可直接进入错题本视图。

### 修复

- 修复已打开练习台时，报告行动重练或模考错题回炉已创建会话但界面仍停留在旧入口的问题。
- 修复题库切换期间迟到响应覆盖当前题库，以及恢复草稿后提交按钮状态未更新的问题。

### 验证

- `pnpm check`、`pnpm test`（107 个测试文件 / 586 项）、`pnpm lint`、`pnpm build`、`pnpm verify:package`、`pnpm smoke:ui`（7/7）通过。

## 0.9.5 (2026-10-10)

### 用户可读摘要

> 修复思源打开自定义页签时序列化插件实例导致的循环引用错误；顶栏入口和模考/报告页内跳转现已共用安全页签入口。

### 修复

- **自定义页签循环引用**：`custom.data` 不再携带 Plugin / ExamApp 运行时实例；页签工厂通过注册闭包读取实例，避免思源保存布局时沿 `plugin.app.plugins` 形成循环并触发 `Converting circular structure to JSON`。
- **跨页签练习入口**：模考与报告页面改为调用插件统一的练习台入口，保留单例聚焦及 pending practice 流程，避免重复构造带循环引用的页签数据。
- **回归测试**：新增循环引用复现与可序列化页签描述测试。

## 0.9.4 (2026-10-10)

### 用户可读摘要

> 思源集市上架准备补丁：缩小预览图并同步清单和发行包校验，使 GitHub Release 包符合集市图片大小限制；插件功能无变化。

### 优化

- **预览图体积**：将集市预览图缩至 1600×1200 并转换为高质量 JPEG，文件约 217 KiB，保留界面细节与文字可读性。
- **发行包一致性**：插件清单、README、构建产物和白名单检查统一使用 `preview.jpg`。

## 0.9.3 (2026-10-10)

### 用户可读摘要

> 模考记录与界面反馈维护版本：保证快照按序保存、成绩重试不重复建档，并补齐估分校验、忙碌/只读禁用状态和空态错误提示。

### 新增

- **模考交卷恢复**：保存成绩失败时显示可读错误并允许重试；重试沿用已计算结果，不重复提交作答流水。
- **估分输入校验**：按题序估分前统一全半角、空白和大小写，再校验标准答案与作答长度，长度不一致时提示并拒绝生成误导性分数。

### 优化

- **模考快照有序写入**：串行化运行快照保存，避免较慢的旧写入覆盖更新的作答状态。
- **结束快照清理有序化**：交卷或放弃时的清理排在已开始的快照写入之后，防止结束的模考被旧状态复活。
- **交卷记录幂等**：同一 run 重试保存时更新对应成绩记录，避免历史列表出现重复成绩。
- **状态与操作反馈**：完善模考蓝图、延时、批量错因、报告行动和存储检查的忙碌状态、成功/失败提示及按钮禁用条件。
- **空态与只读保护**：报告无题库/无作答时提供清晰引导；资料只读时禁用编辑、删除与导入入口，避免无效操作。

### 验证与边界

- `pnpm guard`：106 个测试文件、585 项测试通过；Svelte 检查零错误、零警告。
- `pnpm smoke:ui`：7/7 条界面流程通过。
- 真实思源宿主环境、Android WebView、移动端完整旅程和超过 5000 题题库仍需按 [真机冒烟清单](docs/archive/17-真机冒烟清单.md) 继续验证；集市上架仍按 TODO 7B 门槛暂缓。

## 0.9.2 (2026-10-09)

### 用户可读摘要

> 真机靶场验证与稳定性版本：在 3.8.6 无头内核隔离靶场完成 55+ 轮真机检查（行为走查/静态审查/数据边界/组合场景/已知问题修复），发现并修复 3 个 P0 + 8 个 P1 缺陷，新增 5 个用户可感知功能。全部修复与新功能均经真机复验，581 单测全绿，内核靶场四件套全绿。

### P0 修复（不影响修复则核心功能不可用）

- **SQL 查询 64 行截断**：3.8.6 内核 `/api/query/sql` 无 LIMIT 默认截断 64 行（请求级 limit 无效），题目列表/章节树/批量回滚在大题库时静默丢失数据——改为分页取全量（`sqlPaged`）
- **题目写入后不可见**：`questionToMarkdown` IAL 行缺右花括号，kramdown 不解析为块属性而是落为纯文本段落——所有导入/手工录入的题目在练习台永远不可见（v0.1 起即坏）
- **自定义页签空白**：`openTab` custom.id 缺少 `plugin.name +` 前缀，宿主匹配不到 models 注册键——练习台/模考场/报告中心三个主页签渲染为空白

### P1 修复

- **插件存储空串归一化**：思源 `loadData` 对缺失文件返回空串而非 undefined，`?? 默认值` 全部失效（错题处置 TypeError）
- **browser/mobile 前端加载崩溃**：多文件 CJS 构建的相对 require 在无 Node 沙箱中不可用——改为单文件 bundle（`inlineDynamicImports`）
- **错题本/驾驶舱响应性**：应用层派生缓存非 Svelte 信号，组件挂载后数据变化不触发重算——用总线事件驱动 `dataRev` 修订号显式失效
- **离线感知**：内核断连后 `kernelOnline` 恒 true，离线横幅永不生效——传输层 retryable 失败/恢复时回调翻转
- **每日战报写回**：`ensureDoc` 与思源日记自动建档竞态 + 索引滞后误抛"日记文档未找到"
- **多库切换入口缺失**：多题库时无切换 UI，重载后静默回落第一库——补齐切换下拉 + localStorage 记忆
- **页签恢复**：宿主布局恢复不带回插件自定义页签——localStorage 记忆并在 `onLayoutReady` 自动还原
- **sqlPaged pageSize 死循环**：调用方传 0/负数时 `rows.length < pageSize` 恒 false

### 新功能

- **错题本「举一反三」**：每道错题旁新增"举一反三"按钮，一键启动同考点变式练习（中公验证功能，PRD §4）
- **做题/背题双模式切换**：会话头部"背题"chip，打开后每题自动展示答案与解析，跳过提交判分，适合考前突击（华图验证功能，PRD §3）；localStorage 持久化跨会话记忆
- **结算页知识点分布**：会话结束后按考点聚合对错分布 chips，薄弱考点即时可见
- **结算页用时统计**：总用时 + 平均每题用时
- **错题本「全部标为已掌握」**：批量一键处置
- **会话侧栏题目历史统计**：作答次数 · 正确率 chip
- **错题本行级「举一反三」**：单题同考点变式入口

### 体验改进

- 双语 i18n 漏网修复（26+ 新键）：模考标签/练习侧栏/结算页/AI 降级/规划模板等
- 工具行按钮 `white-space: nowrap` 防挤压折行
- placeholder 统一降为三级文字色（防误读为已填内容）
- 收藏按钮补语义 `aria-label`
- 窄屏 390px 系统性适配（KPI 单列/widget 纵排/模式卡单列/图表标签截断）
- `MockTab` 答题卡 480px 收 3 列

### 已知非缺陷

- 思源框架 `JSON.stringify` 布局序列化遇插件实例循环引用报 console.error——不影响功能，属宿主限制
- 考点合并"已应用"与内核瞬时分布不一致＝属性索引收敛窗口误读

### 验证

- `pnpm guard`：581 单测 / 106 文件全绿 + guard 七检
- `pnpm smoke`（内核靶场）：preflight 16/16 + 数据 6/6 + CSV 5/5 + perf 500 题
- `pnpm smoke:ui`：7/7
- `pnpm verify:package`：9 文件白名单
- 真机 UI：55+ 轮走查，桌面 + 390px + 双主题 + 双语 + 离线

## 0.9.1 (2026-10-08)

### 用户可读摘要

> 内测品牌与文档维护版本：统一插件名称为「小驴考试（内测版）」，在 README 中补充内测说明与小驴系列插件索引，并同步更新宿主显示名、界面品牌、导出文件名和相关项目文档。GitHub Release 提供手动安装包；集市上架继续暂缓。

- **名称统一**：插件 manifest、中文/英文显示名、侧栏品牌、更新提示、生态组件、示例题库、战报、导出文件和项目说明统一反映 Beta 定位。
- **README 完善**：新增基础功能与持续开发说明、内测参与建议、QQ 交流群 871707735，以及八个小驴系列插件的一句话介绍和 GitHub 链接。
- **兼容边界**：保留 `siyuan-exam` 插件 ID、安装目录、生态协议来源和 `小驴考试/` 卡包命名空间，避免影响既有数据与跨插件契约。

### 验证与边界

- `pnpm guard`、`pnpm build`、`pnpm verify:package`、`pnpm release:check` 和 `pnpm smoke:ui` 在发布前通过；完整测试为 106 个文件 / 577 项。
- 真实思源内核、Android WebView、AI 端点和超过 5000 题题库仍未在本批次重新验证；插件继续按内测版使用，集市上架未执行。

## 0.9.0 (2026-10-08)

### 用户可读摘要

> 界面质感与交互体验版本：在不引入新依赖、不动数据与判分契约的前提下，对齐设计规范 v6 的动效/焦点/主色语言，修复若干图表与布局缺陷，收敛浏览工具条与首页模式层级，并重制品牌预览图。完整门禁（guard / build / verify:package / release:check / smoke:ui）已通过；真机走查与集市上架按既定边界继续暂缓。

- **质感对齐原型 v6**：卡片/按钮动效统一 140/220/320ms 单一缓动并补按压反馈；焦点环升级为「1px 断层 + 4px 主色环」；主按钮 hover 收拢为 deep 纯色、暗色改 flat；KPI 大数字 30px/700；文字选区跟随主题色。
- **布局修复**：报告「近 30 天做题量」趋势图铺满卡片全宽（原仅 420px）并支持逐日悬浮提示；考点掌握度改五列栅格（窄屏末列折行）；信心×结果按题型表铺满；模考答题卡限宽恢复密度、补三态图例与「1/8」位置读数。
- **交互体验**：浏览搜索 180ms 防抖（大题库逐键过滤不再掉帧）；筛选无结果给独立空态与一键「清除全部筛选」；题目行 hover/批量选中态；浏览工具行收敛为「章节树 / 批量编辑 / 更多 ▾」——维护面板与导出打印进卡片菜单（点标提示开启中、Esc/点外关闭、焦点入菜单）；首页练习模式分两级（队列驱动三模式 accent，低频三模式降噪）；错题本「冲刺」改细边按钮；结算「回看错题」补可供养。
- **缺陷修复**：错题本「知识不会」错因条在消灭进度 0% 时恒为空（数据-图形失真）；暗色下 53 周热力图空格子分层反向呈黑洞；模考人机对话模式左箭头「向左却前进」的不可逆跳题陷阱；会话键盘卡 E 键图例改为「收藏本题」文案。
- **键盘与命令**：⌘K 面板补齐错题重练/冲刺/收藏三条模式启动命令；信心与错因 chips 补 `aria-pressed`；背诵四级自评数字键帽常显语义色（红/琥珀/绿/主色，对标 Anki 现代改造共识）。
- **响应式与深色**：widgets/KPI 改 `auto-fit` 自适应（宿主浮层挤压主区时优雅降级）；暗色热力图、成绩单、面板全量重验。
- **品牌与文档**：`preview.png` 从线框占位重制为真实截图合成图；新增 GitHub Social Preview（1280×640）与 5 张分场景截图（`design/screenshots/`）；README 双语接入「界面一览」画廊；设计规范补「更多」菜单组件条目与模式分层记录，原型同步工具条收敛/模式分层/自评键帽/焦点环。
- **事实漂移清理**：README 测试数徽章与正文 571/105 → 577/106（双语）；清除界面内陈旧版本标记——专项练习「路线图 v0.2+ 提供」→「路线图规划中」、模考「选项乱序（v0.4）」→「选项乱序 · 规划中」、空题库引导去掉「（v0.2）」并指向手工录题。
- **回归保护**：全量 106 个测试文件 / 577 项通过；新增 35+ 张全路由截图（亮/暗/窄屏/深层面板/更多菜单）与 `shoot-panels.mjs` 面板走查脚本纳入常规验证；`linkGate` 接线断言随窗口处理器合并同步更新。

### 验证与边界

- `pnpm check`、`pnpm lint`、`pnpm test`（106 文件 / 577 项）、`pnpm build`、`pnpm verify:package`、`pnpm smoke:ui`（7/7）通过；样式 token 审计与 i18n 键一致性通过。
- 本批次全部为展示层与可达性改动，不涉及数据 schema、判分与内核契约；真实思源内核、Android WebView、自装主题对比度仍按 [发版检查清单](docs/archive/23-发版检查清单.md) 待验。

## 0.8.3 (2026-10-07)

### 用户可读摘要

> 安全与链接隐私维护版本：修复资料外链判定，统一富文本外链确认路径，并继续保持 GitHub 与发行包同步；本次不推送思源集市。

- **外链闸门**：资料链接改用 `URL`/origin 判定，修复原有外链正则；题面、材料和导入抽查中的富文本链接统一经过确认闸门，危险协议直接阻断。
- **打开策略**：确认后的外链使用 `noopener,noreferrer` 打开，同源链接保留默认导航；取消外链确认时仍可复制规范化链接。
- **回归保护**：新增 URL policy 与富文本接线测试，完整测试增至 105 个文件 / 571 项。

### 验证与边界

- `pnpm check`、`pnpm lint`、`pnpm test`（105 个测试文件 / 571 项）、`pnpm build`、`pnpm verify:package`、`pnpm release:check`（8/8）和 `pnpm smoke:ui`（7/7）通过。
- CSS 完整白名单、敏感查询参数脱敏、真实思源内核/Android WebView 外链行为仍需后续验证；集市上架未执行。

## 0.8.2 (2026-10-07)

### 用户可读摘要

> 依赖与发布维护版本：同步兼容范围内的最新工具链，保持生产包可复现，并更新 GitHub Release；本次不推送思源集市。

- **依赖更新**：升级 `js-yaml`、`typescript-eslint`、Vite、`npm-run-all2` 和 pnpm；TypeScript 保持 6.x，以满足当前 `typescript-eslint` 与 `svelte-check` 的 peer 约束。Svelte 5.57.2 因刚发布仍处于供应链等待窗口，暂保留已验证的 5.57.1。
- **依赖安全**：刷新 `devalue`、`source-map-js` 和 `brace-expansion` 的安全修复版本；生产依赖审计为 0 漏洞。完整开发依赖审计仅剩 `braces@3.0.3`，上游尚无修复版本，且不进入生产包。
- **发布验证**：重新执行类型、Svelte、i18n、架构、样式、ESLint、单元测试、UI smoke、生产构建、包白名单和发布检查。
- **发布边界**：GitHub 源码、标签和 Release 保持同步；不执行集市上架。

### 验证与边界

- `pnpm test`：102 个测试文件 / 547 项通过；`pnpm check`、`pnpm lint`、`pnpm build`、`pnpm verify:package`、`pnpm release:check` 和 `pnpm smoke:ui` 通过。
- 真实 SiYuan 内核、保存/恢复、Android WebView、大题库性能和真实 AI 取消仍需按 [真机冒烟清单](docs/archive/17-真机冒烟清单.md) 验证。

## 0.8.1 (2026-10-07)

### 用户可读摘要

> 稳定性与维护版本：补齐原生包导入/请求取消链路，收敛窄屏与键盘可达性，并加固 GitHub 发布与依赖治理。

- **内核请求与导入**：原生 `.sy.zip` 导入改用 multipart；JSON 和文件请求统一传递 `AbortSignal`，超时会取消底层请求，重试定时器在成功、失败和退避路径均会清理。
- **练习与 UI 回归**：修复练习键盘返回路径和 UI smoke 对题型的错误假设；命令面板关闭后恢复焦点，Tab 页面补齐键盘导航和 ARIA 关联。
- **窄屏与读屏**：Rail 抽屉增加 modal/inert 背景隔离、焦点循环和 44px 触控区域；图表增加语义标签，长文本可换行，动态确认对话框内容经过净化。
- **仓库治理**：新增状态总览、贡献/安全/行为准则、PR 与 Issue 模板、CODEOWNERS 和 Dependabot；Check/Release 工作流增加并发、超时、发布检查、SHA 固定和自动 Release notes。
- **依赖维护**：升级 GitHub Actions checkout v7.0.1、pnpm/action-setup v6.1.0、setup-node v7.0.0 和 ESLint v10.12.0。

### 验证与边界

- `pnpm test`：102 个测试文件 / 547 项通过；`pnpm check`、`pnpm lint`、`pnpm build`、`pnpm verify:package`、`pnpm release:check`（8/8）和 `pnpm smoke:ui`（7/7）通过。
- 以上证据覆盖离线逻辑和本地 UI harness；真实 SiYuan 内核、保存/恢复、Android WebView、大题库性能和真实 AI 取消仍需按 [真机冒烟清单](docs/archive/17-真机冒烟清单.md) 验证。

## 0.8.0 (2026-10-07)

### 用户可读摘要

> 界面全面落地设计语言 v6：错题本独立成页、⌘K 全局命令面板、首页今日驾驶舱；三个影响日常使用的缺陷修复。建议所有用户升级。

- **错题本独立页**：从"浏览里的筛选器"升级为独立视图——在册/已消灭/消灭进度三指标、错因分布（按你的标注聚合，可复核改判）、紧迫队列（按错次与最近错误排序，逐题重练或标记已掌握）、重练策略卡（错题加权回流/仅错题浏览/冲刺）；侧栏入口带在册数徽标，空题库时给"先去练一组"的引导而非报错
- **⌘K 命令面板**（Ctrl/⌘ K）：三个 Tab 通用——页面直达（错题本/浏览/导入/录题/AI/资料）、模式启动（快速刷题/每日一练/背诵）、跨 Tab 切换、报告动作（刷新/写战报/导出）；中英文关键词过滤、↑↓/Enter/Esc 键盘导航、焦点圈闭与读屏关联
- **今日驾驶舱**：练习台首页新增三联 widgets——目标环（今日完成 ÷ 设置的每日目标，达成转绿）、连胜天数、待消灭错题（点击直达错题本）；数据全部来自本地作答流水
- **作答选项圆点**：单选/判断为圆形、多选为方形；未选空圈、选中主题色实心、答对绿实心、答错红实心——判分结果一眼可辨（读屏语义不变）
- **报告图表升级**：近 30 天趋势叠加渐变面积与末点标记；模考成绩单新增模块正确率雷达图
- **三处缺陷修复**：①背诵模式有题库时误报"题库为空"（首题加载路径遗漏）；②报告中心暗色模式下按钮露浏览器默认白底（按钮样式未随主题切换）；③错题本"错因分布"恒显示"未标注"（读错了字段，现从你的持久化错因标注取数，并有 4 条回归锁）
- **键盘与可达性**：模考作答 A-J/←→ 键盘流纳入自动化走查；判分结果横幅补读屏播报（aria-live）；命令面板焦点圈闭
- 界面质量基线：545 项自动化测试、UI 走查 7 流程（含刷新恢复/过期恢复/键盘作答/离线降级）、35 张截图双闸矩阵（视觉 + 运行时错误扫描，零错误）全部并入 CI 门禁

### 已知边界

- 首页"未来 7 天负载预测"待 riff 到期契约真机验证后交付（现为占位）
- AI 功能需用户自配端点或思源内置模型；未配置不生效
- docs/17 真机走查：27/28/36 恢复·过期·信心与 63-03 改答轨迹已脚本化（`pnpm run smoke:ui`）；37/38 AI 真实记录仍需真机通道
- 真机大库（>5000 题）未实测

## 0.7.8 (2026-10-06)

### 用户可读摘要

> 数值题判分规格的编辑闭环：手录能设、编辑能改、导入能识别、作答按规则判。

- **编辑表单判分规格区（54-02）**：浏览详情编辑既有填空/数值题时，可展开查看并调整判分规格（主单位/绝对容差/相对容差/等价单位）；打开时自动读入现有规格，清空字段 = 清除规格回自动识别；多空规格原样保留
- **优先级语义**：作者显式规格 > 答案变更自动重推断 > 不触碰——手工配置的容差不会被无关编辑误伤

## 0.7.7 (2026-10-06)

### 用户可读摘要

> 数据完整性与可回溯：改错的答案可以一键改回来，看过什么有据可查。

- **外链隐私闸（73-02 lite）**：资料/题目关联打开外部链接前显示完整目的地并确认（默认不自动请求）；取消自动复制链接。本地资产不受闸
- **题目修订时间线（43-01 lite）**：编辑答案自动落修订快照（每题近 10 条）；浏览详情可展开时间线并**一键恢复到旧版答案**（判分规格自动重推断，历史作答不受影响）；规格变更在时间线上如实标注
- **放弃会话的曝光持久化（63-02 前推）**：看过提示/材料但未提交就退出，这些真实暴露不再丢失（以未完成作答事件落库，不冒充已完成）

## 0.7.6 (2026-10-06)

### 用户可读摘要

> 两个打磨项：编辑题目不再弄丢判分规则；报告趋势图能看出「量升对率降」。

- **修复：编辑题目不再产生陈旧判分规格**——此前改了答案后，块内旧的数值/多空判分规格原封不动（单位/空位数对不上新答案 → 之后所有作答全判错）。现在编辑答案自动重推断规格并同步（无法识别的文本答案清空规格回旧口径）；只改题干等不触碰规格
- **正确率趋势（55-04 lite）**：报告「近 30 天做题量」图叠加正确率折线（绿色虚线，0 题日断点）；数据表与 CSV 增正确率列——「量升对率降」一眼可见

## 0.7.5 (2026-10-06)

### 用户可读摘要

> 四个新功能面向重度使用者：练习证据更可解释、刷题不再炒冷饭、卷面可复现。

- **信心 × 结果四象限（63-01）**：报告中心新增象限卡——确定正确/确定错误/猜对/犹豫但答对四色分格，附按题型下钻表与复习策略提示（如「确定但错占比偏高：值得逐题错因复盘」）；置信度缺失如实单列不补猜测，样本 <10 标注低样本
- **改答轨迹（63-03）**：保留首次答案、每次修改与修改原因（不确定/发现证据/误触，可跳过）；报告新增「改答轨迹（首答 vs 终答）」清单。边界：改回首答按未改答计，不以改答次数判定粗心
- **可复现会话（65-05 lite）**：每次练习自动生成随机种子并持久化，快速刷题的抽题与卷序由种子决定——同种子同题库 = 同卷序；结算页展示复现种子
- **快速刷题去重（65-06 lite）**：自动避开近 3 天已见过的题（跨练习/模考；池不足时如实回退全量）；报告中心新增「近期曝光」查询面板（近 7 天逐题的 exposure 事实）
- 基础：63-02 暴露记录（多暴露节点集合保全——提示后再讲解不再丢失提示记录；事件只记布尔事实不记内容）

## 0.7.4 (2026-10-06)

### 用户可读摘要

> 一个影响所有多题练习的严重修复 + 数值/多空题作答面上线。建议所有用户升级。

- **修复：会话题面冻结**——每日一练/错题重练/快速刷题等所有多题会话，答完第一题后题面与进度不再刷新（会话对象为类实例，Svelte 5 不代理其内部变更）。现连答多题题面/进度正确推进
- **修复：填空/简答提交按钮**——输入答案后「提交」按钮禁用态不随输入更新，鼠标用户无法提交（仅键盘 Enter 可用）；现输入即解锁
- **新功能：数值题作答框**——带 answerSpec 的数值题渲染单行作答框 + 单位提示；导入时纯数值±单位的填空答案自动识别为数值题（官方模板已加示例行）
- **新功能：多空题逐空作答框**——多空题按空位数渲染逐空输入框（按位置对应判分）；导入时 `;;` 分隔的填空答案自动识别为多空题；修复多空 spec 块读回被丢弃的问题（54-03 引擎面遗漏）

## 0.7.3 (2026-10-06)

### 用户可读摘要

> UI 质感整体对齐交互原型（连续六批），功能逻辑不变、界面全面翻新。建议所有用户升级后重装体验。

- **全新框架**：三个 Tab（练习台/模考场/报告中心）统一为「品牌位 + 三区导航 + 上下文导航」侧栏，选中项带指示条；窄屏自动收纳为抽屉（遮罩 / Esc / 焦点循环 / 焦点归还完整契约，V04）
- **屏头体系**：浏览、导入、手工录题、AI 出题、学习资料、背诵、报告、模考八屏新增「eyebrow 标签 + 大标语 + 副标」屏头；入口新增「练习模式 / 内容与工具」分区
- **线性图标语言（V03）**：约 45 处 emoji 占位全部替换为与原型同规格的线性 SVG 图标（模式卡/会话工具/模考蓝图/报告指标/保存状态等）
- **作答体验**：会话屏居中纸面 + 可见进度条 + 作答区分隔线 + 右侧「本题 / 键盘」条件卡；背诵模式换 serif 纸面质感
- **细节校准**：辅助文字对比度提升至 ≥4.5:1（V01 口径）；徽章改 7px 贴纸形、按钮/输入对齐原型规格、报告指标 29px 表格数字、视图入场动画（尊重减少动效偏好）
- **修复**：会话首题计时显示为纪元秒（如 1791221230s）的 bug
- **工程**：新增可视化测试台（真实组件 + 种子数据 + 本机 Edge 截图），原型 15 路由基准 × 实际全视图的逐屏对比链路，证据图 16 张入库

## 0.7.2 (2026-10-05)

### 用户可读摘要

> 安全加固与移动端入口（docs/25 P0-07 + P1 移动端）。建议所有用户升级。

- **富文本净化（P0-07）**：题干预览/资料/考纲点位的 HTML 渲染统一过 DOMPurify 白名单——此前题干经内核 md2html 渲染时裸 HTML 会被透传，恶意导入文件（CSV/GIFT/Aiken）中夹带的 `<script>`/`onerror` 等可在插件面板内执行；净化器不可用时降级为纯文本（fail-closed，不放行）
- **对话框边界修复**：5 处确认/提示对话框的动态文本（题库名、AI 闪卡卡面、资料标题/笔记、导入批次号）补齐转义
- **移动端入口**：块图标菜单的兜底项从「仅提示」改为直接打开练习台——移动端无顶栏/Dock/状态栏，这是唯一稳定入口
- **发版链修复**：`pnpm smoke` 编排补回缺失的 perf:bank 脚本（真机冒烟时发现）

## 0.7.1 (2026-10-05)

### 用户可读摘要

> 针对真实安装反馈（v0.7.0 装后找不到入口）的首用可发现性修复，docs/25 P1「首次使用」第一批。

- **入口可见**：桌面端顶栏新增「练习台」按钮（此前仅有 Dock/状态栏/命令面板等隐蔽入口，新装用户找不到进入方式）；移动端入口不变（块菜单+命令）
- **不再空白**：状态栏迷你进度在应用就绪前显示占位；错题 Dock 面板在初始化失败时显示原因，不再是无声空白
- **首用三路入口**：未建库时的引导卡片新增「下载官方模板」直达（Excel 模板含示例行与填写说明）；新建题库后留在练习台（自带 3 道示例题，建完即可练，由首用引导接管）
- **引导可重置**：新增命令「重置首用引导」（跳过后想再看时可用）

## 0.7.0 (2026-10-05)

### 用户可读摘要

> v0.7.0 相对 0.6.0 的主要变化，按使用场景归纳。宣传口径以实测范围为限：AI 功能需自行配置端点或思源内置模型；闪卡卡面与部分界面待真机走查复核。

- **导入更稳**：真 XLSX 文件可直接导入（此前报 Bad compressed size）；表头不规范可手动指派列；重复题可选跳过/并存/更新答案
- **练习与模考**：先回忆模式（藏选项凭记忆作答）、逐层提示（一次一层，不直接给答案）、多选与键盘作答、会话恢复与交卷审计全面可用
- **报告**：保存状态徽标、日期范围筛选、图表数据表+CSV、信心校准、延迟独立回忆、AI 报告解读与下一行动建议
- **学习资料**：登记 PDF/音视频/链接，直接打开查看；逐条笔记（页码/时间点定位）；题目关联回原件
- **错题与复盘**：暂缓处置、自诊断复盘、AI 错因假设（独立保存）、受助答对自我解释、闪卡候选（确认后才建卡）
- **考纲对照**：粘贴考试大纲，按章节看覆盖与缺口（零题/未独立掌握/缺来源），导出补题清单
- **工程**：91 个测试文件、479 项自动化测试、CI 真跑、发版守卫（42 项架构断言）

> **按 docs/19「按已收敛旅程与真实开放入口发布」策略发行，集市上架继续暂缓。** 人工 UI 走查进行中（已知未验项见 docs/23）；AI 功能需自行配置端点或思源内置模型。
>
> guard 八门禁全绿（479 项单测、svelte 0 错 0 警、i18n 键位校验含使用覆盖率、架构断言、样式 token 审计、ESLint 0 告警）+ 生产构建通过；**真机验证（SiYuan 3.8.6）**：preflight 17/17、数据生命周期 6/6、CSV 往返冒烟 5/5、种子数据经真实插件重载存活（37-01 路径语义实测通过）、题目编辑 updateBlock / 章节树 docTree / listQuestions hpath 三项契约实测通过、只读 e2e 走查 6 过/0 败（检查点 22 项）；**CI 首次真跑全绿**（check.yml 修复后 run 37221044264 success）。docs/17 人工 UI 步骤剩 27/28/36-38。

- **来源完整度**（51-03 收口，七二批）：考纲覆盖第三指标 noSource（kp 内缺出处题数）——缺口 CSV 增「缺来源」列，节点 chip 悬停显示缺来源题数；51-03 三面收齐（有题覆盖/已学独立覆盖/来源完整度）

- **勘误回导**（57-05 lite 单人勘误面，七四批）：浏览「📄 勘误回导」——导出勘误模板（qid+当前值）→ 线下修订 → 回导（引号感知 CSV、表头别名、500 行上限、逐行可行动报错）→ dry-run 预览（变更计数/与现值相同行/未定位 qid 单列）→ 批量编辑同一写路径与撤销基线；幂等、不动反思与流水；字段=知识点/难度/来源/年份/分值（答案/解析勘误走导入的「更新已有题」，UI 提示分工）；6 项单测

- **打印视图**（68-01 lite，七五批）：浏览「🖨 打印题册/打印答案册」作用于当前筛选全集——题册=题号/题型/考点/题干/选项/材料框+填空简答答题区（**绝不含答案与解析**，材料题解析按共用材料框口径展示属题面）；答案册与题册同序；A4 友好（题块防跨页、衬线排版、全量转义）；新窗口打开即唤起打印；4 项单测（含红线断言）

- **依赖维护**（七八批）：siyuan 1.2.9（类型收紧——基类 i18n 宽化为 JSONValue，以 declare 收窄回字符串字典一行修）、vite 8.3.2/svelte 5.57.1/sass 1.105.1 等 6 项补丁/小版本；eslint 10 与 typescript 7 两个 major 评估后延后（38-08 纪律）

- **文档链接审计**（七九批）：release:check 增至 8 项——README×2/CHANGELOG/TODO/docs 全量本地链接扫描；首跑揪出并修复 TODO 看板 1 处缺 docs/ 前缀的链接腐坏（278 链接全有效）

- **打印题组连续性**（68-03 lite，八十批）：打印题册中连续同组（共用材料）题的材料框只印一次（组首材料题承载），不再逐题重复印材料；无组材料题保持原样；1 项单测

- **纸笔答题卡与回录**（68-02 lite，八一批）：浏览新增「🖨 打印答题卡」（题号/题型/填写格，不含题干与答案）与「📝 纸笔回录」面板——「题号=作答」粘贴 → 判分预览（对/错/简答不自动判分单列/越界单列）→ append 流水（`mode="paper"` 标记来源，append-only 不覆盖任何线上数据，未录入题不计完成）；8 项单测

- **答案分布与未审校**（67-03 lite，八二批）：题库健康面板质量指标——选择题答案字母分布（样本 ≥10：单一字母 >60% 红牌偏斜、零次字母琥珀提示——公平性：答案可猜测性来自偏斜）+ AI 未审校比例（照常使用但如实提示先审校）；6 项单测

- **模考单次延时**（55-06 lite，八三批）：运行中「⏱+5 分钟」可叠加延时，条件随快照持久化/恢复，计时与分段预算按延时折算；成绩单与历史记录琥珀 chip 明示延时（同卷不同条件不混排比较）；已交卷拒绝延时、原蓝图与冻结卷面不变；4 项单测

- **数值题判分契约**（54-01/02 lite 第一刀，八四批）：`core/structuredAnswer.ts` v1 信封（`Question.answerSpec`，kind=numeric）——宽容数值解析（全角小数点/千分位/负号变体/科学计数法）、绝对/相对容差（浮点 epsilon 兜底）、等价单位换算（作答后缀剥离）、判分可解释（exact/abs/rel/unit-converted/unparseable）；`grade()` 接线：有 spec 走数值判分、无 spec/版本不符完全走旧字符串口径（旧答案可读不误判）；7 项单测（54-02 验收 fixtures 全落）。下一刀：spec 块属性持久化（往返不丢）、多空题、导入模板列

- **spec 块属性持久化**（54-01 第二刀，八五批）：导入对带 answerSpec 的题写 `custom-exam-answer-spec` 块属性（逐题 try/catch，失败不影响入库并按旧口径如实降级）+ `questionFromBlock` 读回宽容解析（损坏/版本不符忽略）——「往返不丢原数据」验收落地；3 项单测

- **多空题判分**（54-03 lite 引擎面，八六批）：`answerSpec` v1 增 kind=multiBlank——逐空独立身份（数组下标）、候选别名、大小写策略逐空可配；作答 ";;" 分段按位置对应空位、缺段=空白 incorrect（部分作答逐空可解释）；grade 接线（版本不符回退旧口径）；4 项单测

- **发版准备**（七一批）：版本漂移修复——package.json 0.5.1 → 0.6.0 对齐 plugin.json（v0.6.0 发布时即漂移，release.yml 的 tag==双文件校验会因此挂）；check-arch 新增版本一致性断言（arch 41→42 项，漂移即门禁拦截）；新增 `docs/23-发版检查清单.md`（内容门槛/发布动作/已知边界/发布后四段，v0.7.0 起适用）
- **发版加固**（七三批）：闪卡候选解析压平 front/back 换行（模型输出多行会破坏单块卡面与块结构，1 项回归单测）；CHANGELOG 增用户可读摘要（按使用场景归纳、宣传以实测范围为限）

- **考点关系契约**（51-04 P3 可行性验证交付，七十批）：`core/kpRelations.ts`——四类关系（包含/先修/相关/等价）+来源与人工确认态、去重/自环拒绝；`detectPrereqCycles`（仅 confirmed 边参与拓扑）、`invalidEndpoints` 失效节点、`diffSyllabusVersions` 跨版本四分类映射；`kp/relations` 信封 v1。7 项单测（小型大纲验证循环/失效/跨版本=验收验证面）。**结论落账**：先修关系以「AI 提案+人工确认」形态试点值得做，全量图谱 UI 暂缓待真实考纲数据源验证；无关系数据零 UI 不阻断刷题

- **已学独立覆盖**（51-03 后半 lite，六九批）：考纲对照升级双指标——每节点显示「题数 / ✓已独立掌握」（learned=存在无受助的答对记录）；第三态 chip（零题=红 / 有题零独立掌握=琥珀）；缺口 CSV 增独立掌握列，"题多但未独立掌握"节点一并暴露；与 39-08 延迟独立回忆同口径（help 为空的答对）

- **考纲对照**（51-01/03 lite，六八批）：`core/syllabus.ts`——粘贴考纲（Markdown 标题/缩进列表，可选「标题 => kp/前缀」映射，子节点层级继承父前缀）解析成树（≤500 节点/跳档回落）；meta 发行方/年份/来源随 `syllabus/tree` 信封 v1 存储；考点治理面板「📜 考纲对照」——覆盖 chips 按**子优先认领**分层归账（父子不重复计数）、零题节点红 chip 明示并点击过滤浏览、缺口 CSV 导出（补题任务种子）；节点身份 lite=路径编码（稳定映射如实留开放）。5 项单测

- **仓库基建对账 + 资料搜索**（0 组收尾/UX，六七批）：gh 实核 GitHub 基建已全部在位（description/topics×8/Discussions/README 徽章）→ 0 组条目勾选收尾（社交预览图无公开 API，注明设置页一键上传）；资料视图新增搜索框（标题/科目/章节/位置，大小写不敏感，无匹配明示）

- **错因假设独立存储**（116-01/U14 收口，六六批）：`core/misdiagnosis.ts` + `ai/misdiagnosis` 信封 v1——AI 假设独立持久化（同题保留最新/200 FIFO/证据快照随存：当时作答/信心/用时/受助），与用户复盘互不覆写；采纳只打 adoptedAt 时间戳；结算与浏览回执生成即落库，回执面板回显上次假设（日期/已并入标记）；存储键入账；3 项存储单测

- **聚合性能回归锁**（六五批，优化向）：`tests/perfAggregate.test.ts`——10k 合成流水（500 题×180 天，判定/信心/受助/先回忆混合）预算断言：replay <1.5s、报告聚合全套（校准/暴露/延迟回忆/时段/掌握度/弱项）<1.5s，含语义抽查防空转；与真机 SQL 基线（perf-bank）互补，聚合退化到秒级即门禁拦截

- **AI 闪卡候选**（116-03 T10 lite，六四批）：`ai/flashCandidates.ts`——最小卡候选（≤5 张/一卡一事实/问答·挖空·对照三型/来源如实标反思·解析·补充/证据不足不凑数）+ 宽容 JSON 解析 + 卡面泄露守卫（front 含 back 拦截）+ 负荷汇总（确认前展示卡数/题型/来源/拆卡理由）；浏览详情「🃏 闪卡候选」→ 确认对话框 → 题库「/AI 闪卡」文档落块并送 riff 卡包（不自动评级、不碰 FSRS 参数）；6 项单测，strictMock 枚举锁自动纳入

- **自我解释**（114-05 lite 收集面，六三批）：结算回看新增「受助答对」区——讲解/提示后答对的题逐题可写/改自我解释（用自己的话说依据，可跳过），与错题复盘同层存储；为「AI 评价用户文本 + 无提示延迟复测候选」备好文本证据面（39-08 延迟统计已按受助单列）

- **AI 下一行动**（117-02 lite，六二批）：`ai/nextAction.ts`——事实=容量（53-01 估算，口径明示「错题重练队列前 10 题」；无队列如实「不排分钟只给顺序」）+开放行动（含搁置天数）+弱项（样本<5 仅线索）+错题在册+近期正确率；2-3 条任务建议各带预计分钟/完成定义/引用统计的理由，总负荷不超容量、不虚构题源、建议非指令；报告中心「🧭 AI 下一行动」；4 项单测，strictMock 枚举锁自动纳入

- **作答回执下钻**（U14 lite，六一批）：浏览详情「🗂 作答回执」——逐题作答历史（近 10 条：时间/判定/我的作答/信心/受助/先回忆/用时）；每条错题回执一键「AI 错因假设」，证据取自该次作答事件本身（当时口径，不再只从结算会话进入），G1 绑定该回执 sessionId

- **题目↔资料关联回链**（120-05 lite，六十批，资料纵切闭环）：`core/materialLinks.ts`——`materials/qrefs` 信封 v1（qid→materialId+revision+locator，一题一主链、改链=替换、换版待重定位与笔记同口径）；浏览详情「🔗 关联资料」选资料+页码/mm:ss → 定位打开原件（`#page/#t`）；资料卡「关联 {n} 题」反查计数；资料移除时孤儿关联一并清理；locator 归一/版本对账抽为 materialNotes 共用导出。5 项单测；存储键入账（盘点/清除/出库），e2e 检查点 +1

- **严格模考 AI 禁用审计锁**（114-02 lite，五九批）：架构断言 4 项入 guard（arch 37→41）——模考场零题目级 AI 发送入口（AiTaskRunner/aiChat/讲解/提示/错因/直连 .chat 全禁）、三个 UI 视图无绕过闸门的直连通道；模板枚举锁单测——helpKindOf 导出，全部模板（hint/socratic/explain/misdiagnosis/report.explain）strictMock 下无论提交状态一律拒绝（新增模板即入锁）

- **AI 陪学模板质量批**（114-03/114-04/119-02 lite，五八批）：T07 依据讲解改三段分层——【答案核验】逐选项因果（与参考解析一致、缺失写「解析缺证据」）【关键步骤】解析原文与模型补充分标『解析』『补充』【下次检查点】；红线=争议不背书、无掌握性断言。T06 苏格拉底改一次一个问题（已问范围随对话史不复述、卡住给三选）。模板 v2（G1 身份随版本推进）。泄露守卫鲁棒性：输入归一（全角字母/宽空格）+ 修 `[:：是]?` 单字符缺陷（「答案是: B」连写漏检）→ 字符类；6 项新单测

- **AI 报告解读**（117-01 T11 lite，五七批）：`ai/reportExplain.ts`——事实包全部来自确定性聚合（作答量/正确率/逐日/校准各档/暴露三口径/延迟回忆/弱项），逐行带分子分母与样本警示（总体 <20 波动提示、校准档 <3 不下结论、弱项 <5 仅作线索；无分母显式说明）；三段式输出，红线=不得重算/引入新数字/预测通过率排名、受助与独立不混谈；报告中心「🧪 AI 解读」按当前日期范围生成；5 项单测

- **AI 错因假设**（116-01 T08 lite，五六批）：`ai/misdiagnosis.ts`——证据整形（作答/信心/用时/受助/用户自述；缺失字段显式列「缺证据」不编造）+ 三段式输出（事实只复述/假设列支持与缺失证据+一个澄清问题/验证行动单步）；验收红线入模板（仅答案不一致不断言粗心/不会、不做心理诊断、采纳由用户决定、受助非独立证据）；结算页错题回看一键生成，假设独立展示，采纳需用户操作并入复盘并标注「AI 参考（未确认）」；揭示闸门同 explain（未提交拒绝、strictMock 拒绝）；5 项单测

- **资料定位与个人笔记**（121-02/03 + 122-02/03 lite，五五批，U28 前半）：`core/materialNotes.ts`——笔记绑定 materialId+revision（`materials/notes` 信封 v1，过版本只读拒绝），locator=页码/mm:ss 时间点/短引文（归一校验：页≥1、秒≥0、引文截 120、标签去重截 8）；换版后按 revision 判「待重定位」提示不自动改绑；资料视图逐资料笔记面板——增/改/删自己的注释与标签（离线可写，与原件零接触，删除注释不动 assets）；定位打开 `#page=N`/`#t=秒`（浏览器原生跳页/seek，幂等去旧片段）；资料移除时孤儿笔记一并清除并明示。9 项单测；存储键入账（盘点/清除/出库），e2e 新增笔记存储检查点

- **学习资料对象与登记入口**（120-01/02/03/06 lite，五四批，S2/Q7 地基）：`core/materials.ts`——MaterialDoc（m-id/revision/locations[]）+ `materials/registry` 信封 v1；登记去重=同位置不重复登记（同文件不产生第二条学习记录，文件名不是身份）、多位置归并、revision 推进；练习台「📚 学习资料」视图——文件显式登记（putFile 拷入 `/assets/lv-exam/`，>30MB 拒绝并提示改用链接——大视频不默认全拷贝）、http(s) 链接登记、科目/章节标注；最低查看：assets → 内核静态 URL 直接看 PDF/播媒体（无需额外插件）、链接原样打开、解析不了如实显示；移除登记明示附件保留；离线拒绝登记不伪造。存储键入账（盘点/体检/清除/出库），e2e 新增注册表 schema 检查点（20 项）

- **CI check.yml 修复**（0 组勘误，五三批）：workflow 文件此前为 JSON 内容，GitHub Actions 无法解析（`.yml` 扩展名 ≠ JSON）——每次 push 0 秒判 "workflow file issue"，远端检查从未真正运行过；重写为 YAML 并与本地 guard 对齐（补 lint 步、去掉 pnpm check 已含的 arch/i18n 重复步）。**连带实锚（38-08 锁定面）**：CI 首次真跑暴露 Install 失败——xlsx CDN tarball 在 lockfile 无 integrity，`--frozen-lockfile` 拒装；tarball 收进仓库 `vendor/xlsx-0.20.3.tgz`（`file:` 引用 + lockfile integrity + `vendor/README.md` 记录来源/Apache-2.0/SHA256），冻结安装可重现且离线可用（全新安装本地模拟全过）
- **手动列映射**（38-02，五三批）：`importer/mapping.ts` 指派契约（8 字段+6 选项槽，-1=不使用；必填/越界/重复指派逐条可行动校验，Excel 式列标）+ 导入页「🔧 手动列映射」编辑器（表头列标预览、逐字段下拉指派、apply 后走同一解析管线，U07 试导失效沿用）——自动映射失败自动展开并预填最优猜测；解析优先级 手动>已保存>自动，换文件重置、切 Sheet 越界守卫回退；非规范表头乱序表端到端单测（自动失败→手动指派→解析成功）

- **文件入口二进制/文本分流**（38-01，五二批）：`.xlsx/.xls` 走 SheetJS 二进制读取（`type:"array"`），仅 `.csv` 做编码（UTF-8→GBK 回退）与分隔符探测——修复真 XLSX 走文本解码必报 "Bad compressed size" 的 P0（官方模板/中文 XLSX 导入失败）；拖拽与文件选择同源同修；`importer/workbookFile.ts` 5 项单测（真 XLSX 二进制构造 round-trip 多 sheet/GBK 回退不误报/不支持类型可行动报错）
- **一次一层提示**（114-01 T05 模板本体，五二批）：`ai/hint.ts`——目标→概念→步骤逐层申请（单层模板 v2，携已展示层原文防复述）；≤2 选项题型第 2 层后结构性转正式揭示（G6：不冒充提示，提交作答由判定揭示）；确定性泄露守卫 `findHintLeaks`（答案字母/正确选项原文/简答答案原文含别名/排除至唯一），提交前命中层隐藏待决——用户明确查看记 `help="reveal"`（受助枚举扩展），不看直接作答不标记；练习台提交前即可申请提示（此前仅提交后，与 helpAllowed 设计对齐）；11 项单测

- **内核 429 限流处理**：HTTP 429 识别为可重试错误分类；perf-bank 真机基线发现 3.8.6 连续请求限流（32 组新待办）
- **GIFT 解析器**（42-04 部分）：Moodle GIFT 单选/多选/判断/简答，`::标题::`→考点、`#反馈`→解析；行内选择式 `{=对~错}` 归一
- **粘贴解析内容分流**：parseText 按内容特征分派 GIFT / TSV / Aiken；**TSV 三模式**（官方表头映射 / Anki front-back 两列问答（#separator/#html 头、HTML 剥除）/ 缺表头可行动报错）；英文表头别名（option a-f）+ 真实 Anki 导出样例 fixture
- **块菜单五项全通**（2.2）：标记考点（预填/清除/SaveGate）、编辑题目（浏览视图内联表单 → updateBlock 整块重写 + exam-id kramdown 读回核验）、在练习台打开（qid 聚焦+跨库切换）；已开 Tab 经 `lv-exam:*` 窗口事件移交（40-05 部分收口）
- **章节树**（2.2）：`client.docTree`（notebook→doc→heading）+ `core/sectionTree` 栈式嵌套纯函数 + 浏览视图章节过滤（文档 rootId/标题 hpath 前缀双模式）；listQuestions 带 hpath
- **导入预览增强**（2.3/U07 全收口）：抽查渲染（随机 3 题 md2html 真实管线）；错误单行修复双路径——Excel 按单元格编辑、文本按 Aiken 题块编辑（`extractAikenBlockAt` 与错误行同口径），单行重验合回预览；**试导失效收口**（重解析清 trialConfirmed，修复旧 qid 残留导致已试导行被整批重导的双导入 bug）
- **新建题库一键流程**（2.2 P0）：笔记本+首页+示例题文档（3 题真实入库），骨架失败不阻断
- **重复合并「并存」开关**（2.3）：导入页 checkbox，粘贴/Excel/单行修复统一；批内去重仍生效
- **commitImport 进度/取消**（46-03）：逐文档 onProgress + 文档间取消；取消只读回已写部分（未处理≠missing）
- **导入写净化**：Alt+Enter 单元格换行专门处理
- **题目编辑**（43-01 lite）：stem/options/answer/analysis/kp/difficulty 内联编辑，SaveGate + 身份读回核验
- **批量编辑 5 维**（43-06）：+出处/年份/分值（BATCH_FIELD_ATTR 共用映射）；**撤销基线持久化**（`batchedit/last`，重载后可撤最近一次）
- **命名智能视图**（43-05 lite）：浏览过滤（搜索/收藏/章节）保存/复用/删除，题库身份绑定、跨库显式确认、未知版本不过滤
- **事件总线雏形**（2.1/47-04 地基）：`core/bus.ts` 信封 v1+事件白名单+幂等 eventId；三移交事件接线
- **39-05 错题状态机修复**：active 期再答错重置连续正确数（此前错→对→错→对被误判消灭）
- **40-01 模考多选作答**：toggle 组合答案（字母序与 grade 同规范），单选/判断互斥
- **40-06 模考键盘作答**：A-J 选择/多选 toggle、←/→ 导航（lockout 一致）、输入框/IME/修饰键守卫
- **45-03 选项语义**：练习台+模考统一 role=group/checkbox（多选）与 radiogroup/radio（单选/判断）
- **43-02 lite**：浏览详情单题作答统计（次数/正确率/累计错次/最近作答日）
- **45-02 报告中心保存状态**：每日写回过 SaveGate + 顶栏 SaveStatus 徽标
- **lint 基建**（0 组）：ESLint 9 flat config + Prettier，guard 第七检，250→0 告警；commitlint 生效（中文 subject-case 豁免）
- **考点治理**（51-02 lite，廿九批）：浏览「🧭 考点治理」面板——distinct 考点盘点（题数降序/误分隔符标记/空考点单列/顶层聚合）、同名合并与改名 dry-run 预览、空考点批量填充；变更走 applyBatchEdit（SaveGate），撤销与批量编辑共用同一基线；考点可检索（浏览搜索含 kp）
- **每日时间预算**（53-01 lite，廿九批）：按题型历史用时中位数（挂机截断/样本<2 不产出/材料读题加权）估计今日计划「~N 分钟（低-高）」，缺历史题型如实标注默认值口径
- **试卷冻结题版**（55-07 lite，廿九批）：模考快照携带开考逐题指纹（hash+answer），改题后成绩单标注「N 题开考后已被修订」，成绩按开考版本记录不静默重算；旧快照兼容
- **存储占用盘点**（69-01 lite，三十批）：报告中心「💾 存储占用」——17 个插件存储键逐个量大小（KB 级明细），无数据键灰色标注；明示思源实际磁盘额度插件不可知
- **数据体检**（69-06 lite 只读，三十批）：报告中心「🔍 数据体检」——重复 eid/字段非法事件/时钟漂移/孤儿事件（删除题的流水属预期，单列不误报）分级检出；只读不改数据
- **数据出库**（58-01 lite，三十批）：报告中心「⬇️ 数据出库（JSON）」——`lv-exam.export/1` 信封打包流水/题库注册表/错题处置/错因/行动项；密钥天然排除、题目内容不入包
- **会话末复盘模式**（44-01 lite，三一批）：设置勾选后练习中不逐题显示对错，结算页「回看错题」统一展开（作答记录与逐题模式完全一致）；顺带修复 K 回退已答位置重复提交的双计隐患（session.submit 位置守卫）
- **确定-错下钻**（44-02 lite，三一批）：报告校准卡新增「确定-错 题目下钻」——自评确定却答错的题清单（去重/时间倒序/上限 50）
- **图表数据表与 CSV**（45-08 lite，三一批）：趋势30/热力图/时段分布新增「📋 数据表」切换与「⬇️ CSV」下载（BOM CSV 与 SVG 同一数据快照）
- **蓝图短缺明示**（40-02 lite，三二批）：实际可出题数不足时开考前确认「要求/实际题数与实际满分」，不阻断但绝不偷偷补齐
- **可访问确认对话框**（45-04 lite，三二批）：7 处原生 confirm 全部迁移思源 Dialog（Esc/键盘可取消）；修复 confirmDialogSync 无法区分确认/取消的既有缺陷（现返回布尔）
- **AI 批量审批汇总**（41-04 lite，三二批）：批量批准抑制逐题 toast，结束统一汇总成功/退回数
- **顽固题暂缓**（52-06 lite，三三批）：Dock 错题卡「⏸ 暂缓 7 天」——暂缓期不进错题重练，到期或期间再错自动回册（历史上 mastered/removed 语义有回归锁把关）
- **考点配额组卷**（55-02 lite，三三批）：蓝图段考点前缀配额（缺口显式短缺不偷偷补齐）+ 配置器实时配额缺口预警 + 开考前实际卷确认衔接
- **报告日期范围**（39-06 lite，三三批）：全部/今日/近7天/近30天选择器，作答量/正确率/时段/校准按范围重算（状态类指标保持全局并明示口径）
- **活动会话协商**（40-05 lite，三四批）：已有进行中会话时确认「放弃当前并新开」（旧会话 checkpoint 可恢复），Dock 直达与各模式入口统一走 negotiateStart
- **材料组交错开关**（44-03 lite，三四批）：设置「材料组交错出题」——交错打散防同材料组连续互提示（默认关闭=连排），策略写入会话状态并在结算页显示
- **录题草稿保护**（45-06 lite，三四批）：手工录题 8 字段防抖自动保存，重载/切视图恢复并提示，提交成功清理
- **结构化筛选**（65-01 lite，三五批）：浏览工具栏新增题型/来源下拉与「仅错题」chip，与搜索词/章节/收藏叠加过滤，命中数实时可见
- **覆盖概览**（43-04 lite，三五批）：题库健康面板新增生产者覆盖行——题型分布/来源数/缺来源/缺考点/短解析，chips 点击直达对应过滤列表
- **受助事件记录**（114-01 lite，三五批）：`AttemptEvent.help` 字段——练习讲解/提示后同题再答时随 attempt 如实标记，受助表现与独立正确可分开统计的地基
- **不确定-对下钻**（44-02 lite 收口，三六批）：校准卡新增「不确定-对 题目下钻」（fuzzy/guess 答对的题清单，与确定-错对偶）
- **五分钟上手引导**（47-02 lite，三六批）：有题库+零作答时显示三步引导卡（导入/手录/AI → 快刷 → 报告），可跳过，产生首个作答后自动消失
- **清除插件数据**（58-03 lite，三六批）：报告中心「🗑 清除插件数据」——双确认（范围预览+不可撤销二次确认）→ 17 个存储键逐键置空 → 逐对象回执；不动思源笔记本/题目块与 AI Key
- **浏览筛选补全**（65-01，三七批）：新增「仅受助」chip（AttemptEvent.help）与作答时间筛选（今日/近7天/近30天），字段契约覆盖考点/来源/题型/状态/错误次数/提示暴露/日期
- **模考成绩数据表+CSV**（45-08 收口，三七批）：成绩单分段明细数据表与分段/历史 CSV（与雷达/折线同一数据快照）
- **CSV 往返真机冒烟**（docs/17 39-40 脚本化，三七批）：`scripts/smoke-csv.mjs`——真机插题→读回→官方模板 CSV 构建（含引号/逗号转义）→整批回滚→重导入→往返一致 5/5；题库包契约发现（importSY 需 multipart 上传、exportNotebookSY headless 不落盘）记录于 38-05
- **原生包导入按真机契约重写**（38-05，三八批）：`importSyUpload` multipart 上传替代 JSON 绝对路径（浏览器/桌面同路径，退役 File.path 依赖与"仅桌面"提示）；**导入后自动登记**（38-06 lite）——扫描笔记本自动登记「题库/」命名空间新库（去重/前缀剥离/持久化），同名覆盖导入如实提示
- **错题自诊断复盘**（52-04 lite，三九批）：结算页错题回看逐题「写复盘/修改复盘」（可跳过、预填现值），上次检查点回显；独立存储与官方解析/流水解耦
- **延迟独立回忆统计**（39-08 lite，三九批）：报告中心新卡——错题隔日≥1天首次作答为延迟复测（同日反复刷不计、复测仍错开新周期、受助作答单列），输出独立回忆率；随报告日期范围联动
- **先回忆模式**（52-02 lite，三九批）：练习会话按题「藏选项」——先凭记忆写关键词草稿（与作答草稿分离）再揭示作答；切题重置，模考不受影响
- **蓝图健康检查**（40-02 lite，四十批）：`validateBlueprint` 逐项检出重名段/零题段/空段名/分值≤0/时长≤0/及格线越界；开考前重名段自动改名（防统计合并）、零题段剔除提示
- **多考期**（53-02 lite，四十批）：设置「多考期」textarea（每行名称:日期），计划锚定最近未来考期；入口页多考期并存 chips
- **校准受助分栏**（44-02/63-02，四十批）：校准卡每档显示受助作答数（🫱 讲解/提示后同题再答），解读正确率时可甄别
- **雷切组件面板接入**（48-05，四一批）：「小驴考试 · 今日练习」组件（protocol v2）——当日作答/今日目标进度/正确率/错题在册四指标（目标读取现有 `dailyGoal` 设置；未提供目标时兼容三指标；derived 缓存重算满足 800ms、不全库扫描）；有界重试注册（宿主未装安静降级）；按协议核对真实契约（`小驴雷切/docs/widget-protocol.md`）
- **window.siyuanExam 公开 API**（47-04/48-06 lite，四一批）：open/practice/wrongbook/mock/report 稳定入口 + `statsRead()` 按需脱敏快照（迟到消费者推荐路径）；随插件卸载自动移除
- **生态契约总表**（48-01，四一批）：`docs/ecosystem-contracts.md`——已实现 5 类契约与拟议表（打卡/闪卡/拾遗/人脉桥均标注前置，不冒充已支持）
- **考试→打卡单向桥**（48-03 lite，四二批）：按打卡 api-v5 稳定契约实装——设置项目 ID/达标题数后，结算达标自动写一条打卡（`source:"api"`，`externalRef=exam:<itemId>:<日期>` 每日幂等）；写入失败原引用持久化待重试（重启/下次结算补写）；未配置=桥完全关闭；结算页状态 chip
- **打卡连续投影**（48-04 lite，四三批）：桥开启时入口页显示「🔥 打卡连续 n 天」（metrics.read 能力协商 + getStreaks，不自算 streak；失败安静不显示）
- **stats 并入事件总线**（48-02 lite，四三批）：`lv-exam:stats` 快照同时以信封 v1（`onExamEvent("stats")`）与 legacy 裸 detail 双发，新旧消费者共存
- **诊断包扩展**（46-06，四三批）：诊断 JSON 新增存储占用合计（KB）与数据体检摘要（重复 eid/非法事件/时钟漂移计数）
- **拾遗稍后读→出题素材**（60-01 lite，四五批）：AI 出题视图「📚 拾遗稍后读」——按拾遗对外桥接 v1（`window.siyuanGlean`）只读拉取稍后读清单注入素材（自带出处核对提示，不写拾遗状态）
- **闪卡协议 spike 结论**（48-07，四五批）：核查闪卡全量文档——无公开跨插件 API（事件留在私有 eventBus），桥接不可实现降级为长期拟议；共存走内核 riff 天然隔离
- **先回忆可追溯**（52-02 收口，四六批）：`AttemptEvent.recall` 字段——揭示选项/未揭示提交均落标记，AttemptLog 白名单同步
- **总线信封 source 字段**（48-02，四六批）：信封增加 `source: "siyuan-exam"`，生态消费者可按来源甄别
- **样式 token 审计入 guard**（45-10 lite，四六批）：`scripts/check-styles.mjs` 扫描全部 svelte/scss 裸色值（白名单=token 定义+思源回退位），guard 升为八检；现存 8 处违规清零（迁移至 on-primary/primary-lighter token 回退）
- **拾遗素材已读闭环**（60-01 写方向，四七批）：出题成功且素材来自拾遗 → 「✓ 标记 {n} 篇已读」逐篇 setClipStatus(done)；拾遗侧协同写入默认关闭，未开启/失败如实计数提示不伪造成功
- **更新式重导**（38-03 lite，四八批）：导入页重复合并策略三选（跳过/并存/**更新已有题**）——update 策略下同指纹行（题干+选项 hash，不含答案）进预览（旧A→新B），提交按指纹定位库内题只覆盖答案/解析/别名（SaveGate 过闸，逐题回执含"库内找不到"）；CSV 导出→改答案→重导→更新闭环成立；批内去重不受策略影响
- **AI 端点变更重新确认**（41-06 lite，四九批）：consent 绑定端点（JSON `{endpoint}`），端点变化或自定义↔内置切换时自动重新弹确认；旧版布尔同意兼容保留
- **恢复默认设置命令**（47-05 lite，四九批）：命令面板「恢复默认设置」逐项写回注册时快照的默认值（aiKey 兜底副本豁免防误清）
- **docs/15 导入样例**（42-04，四九批）：GIFT（含行内式）/TSV 双形态/重复合并策略样例与规则表落文档
- **真机数据层 e2e**（37-01/27/28/36-38 走查自动化，五十批）：`pnpm e2e`（`scripts/smoke-e2e.mjs`，纯磁盘只读）——13 项检查点核验 petal 路径语义/流水信封/模考快照 schema/行动/AI 记录/打卡桥痕迹；安装态部署改目录联接（dist→data/plugins，`pnpm build` 即部署）
- **UI 对照原型审查**（五十批）：对照 design/prototype v5 逐项修复低于原型的落差——交互控件 44px 触控下限入基线、焦点环 2px→3px/offset 3px、forced-colors 高对比支持、checkbox/radio/range accent-color、数据表样式（原裸表）、进度条 6→7px、选项键帽 26→28px、卡片圆角 16→18px、长文本 overflow-wrap anywhere、底部安全区 env()、模考答题卡改原型 5 列网格 44px 格、入口 plan 卡升级 hero 形态（渐变+focus-label+大数字题数，600px 折叠单列）
- **仅判断/填空表导入**（38-02，五十批）：选项列不再是一等必填——无选项列表格可整表导入，选择题行由校验器逐行报错
- **校准样本门槛 UI**（44-02，五十批）：不足 3 题的档位淡化并标注「样本不足」，悬停说明不参与校准差
- **作答口径分栏卡**（52-02/114-01 呈现端，五一批）：报告中心新增独立/受助/先回忆三口径分栏（exposureStats 互不混算，随日期范围联动）
- **会话/错题事件**（48-02 lite 收口，四四批）：`lv-exam:session-ended`（结算计数，无题干）与 `lv-exam:wrongbook-changed`（处置/暂缓）接入总线
- **昨日计划回看**（44-05 lite，四四批）：入口 chip 显示昨日计划完成 x/y；连续缺席 ≥2 天 ⚠ 提醒（配额恒定不爆量，随时从今天继续）

## 0.6.0 (2026-10-03)

> **验证状态**：guard 六门禁全绿（232 项单测、svelte 0 错 0 警、i18n 396 键、架构 37 项）+ 生产构建/打包校验通过；真机套件 `pnpm smoke` 在 SiYuan 3.8.6 实跑全绿（preflight 17/17、数据生命周期 6/6、性能基线入库）。**docs/17 的 UI 旅程人工步骤仍待执行**——本版按 docs/19「按已收敛旅程与真实开放入口发布」策略发行，集市上架继续暂缓。

> 本版为二十一批开发的总收口（151 → 232 项测试；i18n 299 → 396 键；架构断言 28 → 37 项），按 docs/19 的 Q2/Q4/Q5 切片推进，全部沿用既有离线兜底模式，核心逻辑 headless 可测。

- **模考运行快照与恢复**（U19/U20 最小切片）：`runId` 与蓝图 id 分离（同蓝图多次考试互不覆盖）；开考冻结蓝图+卷面顺序，答案/标旗/游标/分段起始可序列化快照（3s 节流落盘）；重载/关页后恢复同一 run，剩余时间按 wall clock 真实流逝计算；已过期仅自动交卷一次，交卷幂等（双击/计时器竞态不重复写流水）；卷面缺失题（题库已删/改）如实剔除并提示，不用其他题顶替；模考作答事件 examId 改用 runId
- **对象级保存确认协调器**（`core/saveGate.ts`，Q2/U06）：每个保存目标独立状态机（pending/confirmed/failed/unknown）；同目标在途写入合并；超时显示"结果未知"而非伪装成功，写入完成后自动升级为 confirmed；`verify` 读回核对供重载后恢复结论；练习会话与模考快照保存已接入
- **AI 任务信封服务**（`ai/task.ts`，Q5/G1/G2/G6）：任务上下文指纹（qid+题面指纹+作答快照+提交状态+模式）——改答/切题/改题后旧响应判定 stale 不应用；strictMock 拒绝一切题目级帮助，未提交拒绝揭示型任务（讲解/提示/苏格拉底三类模板接入）；maxCalls 会话预算闸门；失败/超支/拒绝均返回有类型信封不抛出
- **导入读回确认**（U08 最小切片）：入库后按真实读回的 qid 生成 confirmed/missing/verified 清单，完成页如实显示"读回确认 N 题 / 部分未检索到 / 未能核实"三种回执，离线或索引不可用不再冒充成功
- **答前置信自评**（U12 最小切片）：练习台作答前可选 确定/模糊/蒙（点击或键盘 1-3），随 attempt 落流水且提交后不可改写；报告中心新增信心校准卡（各档实际正确率、未报信心数、确定−蒙差值；样本 <3 不输出差值）
- **题库健康**（TODO 2.2）：空白归一精确重复检测 + 2-gram Jaccard 模糊簇（>3000 题自动退化为仅查精确重复）；缺解析/考点/出处/选项/答案清单；浏览视图"🩺 题库健康"面板一键查看
- **在途写入协调**（37-03）：`attemptLog.flush` 改为快照写入 + 串行化 + 代次检查——慢写期间追加的事件保持待保存标记并自动补写，恰好一次持久化；落盘失败不清标记、`lastFlushError` 留痕可重试；后台节流失败静默等重试
- **模考真实驻留计时**（40-03）：逐题 dwell 替代固定 +500ms——导航结算上一题、返回同题续计、交卷结算当前题、快照携带 dwell 恢复后续计；成绩单分模块用时为真实驻留
- **讲解/追问接入任务信封**：练习台讲解与追问走 `AiTaskRunner`——闸门拒绝/预算超限/通道错误显示有类型摘要而非异常栈；tokens 计入累计 AI 用量；切题后旧响应留草稿不占当前题展示（G2）
- **下一行动**（U15 lite）：结算页错题一键加入"重练"行动（同题去重、actionId 持久）；报告中心"下一步行动"卡支持完成（用户确认）/取消（保留可回看）
- **会话过期草稿**（TODO 2.4）：7 天隐藏不再续做、30 天自动清理存储（流水保留）
- **长材料折叠**（TODO 12 组）：共用材料卡 >500 字默认折叠（显示前 200 字 + 展开按钮），切题重置
- **卸载落盘修复**（兜底审计发现，37-02）：原卸载顺序先 `dispose()` 清 dirty 再 `flush()`，最终落盘沦为空操作、未满 30s 的作答在卸载/禁用时全部丢失；已改为先 flush 后 dispose，并新增离线空卷恢复守卫（题库不可读时不给恢复入口、全缺失时不进入空考试）
- **练习续做完整性**（37-05）：会话快照携带题库归属、已答结果与重排集合——重载后恢复，结算名单/错题转卡名单/进度与原会话一致，答错题不二次重排；跨题库不串恢复；删题后缺题如实剔除并提示，进度分母只含真实可读题
- **审核收件箱幂等修复**（41-04 实锚）：修复 `approveAi` 内 aiSaved++ 重复计数的实锚（写重两遍）；审批改乐观出队 + 防重入（双击恰好入库一次）+ 写入失败退回队列（候选不丢）
- **模考交卷未答审计轨**（40-03）：交卷时未答题落 not_attempted 流水（重算器跳过不计统计分母，模考满分分母照常含未答）
- **导入重试缺失**（38-04/U08）：读回部分缺失时完成页提供「重试缺失 N 题」——同一批次只重提未读回的题，不重导已确认行
- **CSV 分隔符探测**（12 组）：逗号/分号/Tab 自动探测（前 20 行计数），接入 XLSX.read FS 参数
- **30 天趋势**（2.6）：报告中心新增近 30 天逐日做题量 sparkline（本地日界、缺日补零）
- **保存状态顶栏汇总**（37-01/U06）：新增 SaveStatus 组件接入练习台/模考场头部——有保存中/失败/结果未知目标时显示徽标，点击定位具体对象与失败原因
- **模考复盘错题清单**（44-07 lite）：成绩单新增本次错题列表（题干 chips）与「加入下一步行动」（复用去重通道，来源标记 runId）
- **字段映射保存复用**（2.3）：解析成功后可命名保存列映射（上限 20 个），下次导入下拉直接选用；列越界自动回退自动映射并提示
- **块菜单真实化**（2.2）：题目块菜单「加入练习集」「转闪卡」真实可用——按块 ID 跨库定位题目直达会话/FSRS 卡包，离线与非题目块优雅降级
- **日志封装**（0 组）：`core/logger.ts`——`[lv-exam][scope]` 作用域日志器 + classifyError 错误二分类（与内核客户端同口径）
- **批量编辑 dry-run**（43-06 lite）：浏览视图多选 → 考点/难度批量改 → 变更计划预览（from→to 逐题）→ 应用 → 一键撤销（逆向计划）；单批 500 上限、离线拒绝、单题失败不中断批次、逐题回执
- **先导 5 行试导入**（2.3）：解析后可试导前 5 题并读回确认；完整入库自动排除已确认行不重导
- **行动「重练」直达**（82-04）：报告中心行动卡一键开单题错题会话，完成并记录证据 `redo-drill`；题不在当前库降级提示
- **AI 队列切库守卫**（41-04）：待审队列持久化携带归属题库，切换题库后审批被拒绝并提示，杜绝误写目标库（旧队列向后兼容）
- **导入批次回滚**（12 组）：题库健康面板列出导入批次（新→旧），一键撤销整批入库——按 custom-exam-batch 定位题块逐块删除，只动题块不动作答流水；二次确认、离线拒绝、失败块不中断
- **诊断信息导出**（7A/46-06 lite）：报告中心一键复制脱敏诊断 JSON（运行状态/统计口径/保存状态），字段白名单排除题干、key 与本地路径，供 issue 反馈附带
- **背诵组大小可配**（13 组）：新增「背诵组大小」设置（默认 15，范围 5-50）
- **模考错题批量错因**（44-07 lite）：成绩单错题清单支持一键标记三分类错因（可逐题覆盖）
- **题库 CSV 导出**（8 组 lite）：浏览视图一键导出官方模板表头的 CSV（BOM/引号/换行转义），Excel 编辑后可直接重导入
- **每题用时与超时提示**（13 组）：练习作答期实时显示本题用时；新增「单题超时提示」设置（默认关闭），超阈值变红提醒，只提示不强制
- **AI 发送记录**（U23 lite）：讲解/追问的实际发送内容（信封+完整消息）本地留存最近 20 次，AI 视图可展开查看，核验"我发送了什么"
- **数据 schemaVersion 迁移骨架**（0 组）：attempts 落盘升级为 `{v, events}` 信封，读回兼容旧版裸数组与更高版本（告警不丢数据）
- **会话 checkpoint 与恢复位置修复**（37-05 深化，兜底审计发现）：修复"作答中途重载后从开头重复作答、事件双计"的缺陷——作答/切题即时 checkpoint（SaveGate 合并写入），已答快照携带卷面位置，恢复自动跳到首个未答位置（错题重试位仍可答），全部答完直接进结算
- **导入去重回灌**（2.3 收口）：导入解析与题库已有题比对（文本/Excel 双路径），重复行自动跳过并在预览中回灌"行号 + 已有题干"样本
- **AI 重新生成守卫**（41-04）：待审核队列非空时，重新生成需确认（原先静默丢弃未审候选）
- **报告中心题库范围**（39-06/U21 lite）：多题库时出现库选择器，掌握度/薄弱考点/组卷下钻按所选库聚合；KPI/热力图/趋势明确标注"全部题库流水口径"
- **会话启动失败可见化**（47-06 lite）：练习各模式、错题回炉的启动失败（单活动冲突/离线）现在有明确错误提示，不再静默无响应；AI 讲解离线时直接给出降级提示
- **材料上下文富文本**：共用材料卡复用 md2html 渲染管线（按块缓存），Markdown/公式正确呈现；离线回退纯文本，与长材料折叠协同
- **契约与文档收口**：新增 ADR 0009（模考运行快照与幂等交卷）/0010（SaveGate 与流水写入协调）/0011（AI 任务信封与帮助闸门）；docs/03 增补"实际模块清单"小节；check-arch 契约锁定扩充 9 个新模块（误删即门禁失败）
- **性能卫生**：背诵池毕业过滤 O(n²) includes 线性扫描改集合查找
- **挑战码错题隔离**（13 组审计修复）：友谊赛对手题不再进入本人错题本（exam-id 不在库中永无消灭路径，原实现会产生永久 active 的孤儿条目占位 Dock 计数）；活动统计照常记录
- **安全审计收尾**（libs 全量）：错题 Dock 的 innerHTML 插值（qid/按钮 title）补齐 escapeHtml 转义（sanitize 政策纵深防御合规）；dialog/setting-utils/components 审计通过，信任边界记录于 TODO 17 组
- **冒烟清单 v0.6 扩充**：docs/17 从 26 步扩至 40 步，覆盖模考恢复/过期防重/导入读回/先导 5 行/映射复用/批量编辑/批次回滚/保存徽章/信心校准/行动闭环/AI 发送记录/诊断导出/CSV 往返
- **G8 跨入口一致性契约锁定**：新增专项测试——同一流水 fixture 喂重算/报告校准/热力趋势/公开统计/计划五个入口，锁定分母口径与错题事实处处一致（docs/19 §6 唯一未测跨模块约束收口）
- **docs/02 附录 B**：v0.6-dev 实际持久化形态总表（11 个 storage key 的版本/载荷/语义与 G8 已测口径）
- **commitImport 应用层测试补盲**：入库主路径的应用编排层此前零覆盖——补 4 项（在线全确认/离线不冒充成功/部分读回分列/空批次零回执）
- **docs/04 路线图同步**：头部补 v0.6-dev 十三批冲刺事实账与"发版在冒烟之后"口径
- **应用编排层测试收口**：补齐 reciteAnswer（自评映射+riff 同步）、convertToCards（块过滤）、applyBatchEdit（逐题回执+失败不中断）、findQuestionByBlock（跨库定位）四条路径的应用层测试
- **queue 字段审计**：发现 `AttemptEvent.queue` 当前写而不读（零消费者），语义定案挂 TODO 11 组并同步 docs/02
- **仓库基建补课**（0 组/7A 可离线项）：CONTRIBUTING.md（安装/门禁硬约束/stub 测试模式/提交规范/边界）；commitlint 配置 + .githooks/commit-msg（依赖未装静默跳过）；GitHub issue 模板（bug 引导附脱敏诊断 JSON 与冒烟步骤号）；docs/FAQ.md（存储位置/零遥测/AI 数据流/FSRS/掌握度口径五问）并接入 README 文档地图
- **修复 3.8.6 新建题库 P0**（perf-bank 脚本真机实测发现）：思源 3.8.6 的 `createNotebook` 返回 `{ notebook: { id } }` 嵌套对象（3.8.5 为裸 id），插件客户端解析得到 "[object Object]" 导致 3.8.6 上**新建题库功能整体损坏**；已改三形态解析（嵌套对象/嵌套字符串/裸 id）并对取不到 id 显式失败，4 项回归锁。smoke-preflight 此前已按嵌套解析，预检通过掩盖了客户端未同步
- **性能基准脚本入库**（`scripts/perf-bank.mjs`）：临时笔记本写入合成题 → 计时写入/SQL 检索/md2html 渲染 → 自清理；离线 SKIP 语义、索引滞后重试。真机 3.8.6 基线：写入 500 题 ≈8-10s（≈60 题/s）、索引等待 1.5s 后检索 3500 行 156-217ms、渲染 20 题 62-146ms
- **数据生命周期冒烟脚本入库**（`scripts/smoke-data.mjs`）：docs/17 F 段 30/31/33/34 步的 API 级自动化——分批导入读回/已有题回灌/批量改属性/批次回滚，3.8.6 真机 6/6 通过；deleteBlock 删块+属性即时清除、未删批次无损（批次回滚的真机语义验证完成）
- **一键真机套件**：`pnpm smoke` = preflight 17 项 → 数据生命周期 6 步 → 性能基线，一条命令跑完全部可自动化真机验证（3.8.6 实跑全绿）；commitlint 依赖安装完成并验证生效（钩子激活 + `pnpm commit:check`）
- **文档一致性收口**：docs/13 增补"v0.6-dev 实际 UI 增量"对照表（9 组实际组件/控件 ↔ 设计责任项）；README.en-US 文档地图同步（40 步冒烟/pnpm smoke/ADR 11 篇/FAQ/CONTRIBUTING）
- **安全修复：xlsx 0.18.5 → 0.20.3**（首轮依赖审计发现 2 个 HIGH：GHSA-4r6h-8v6p-xvw6 原型污染 + GHSA-5pgg-2g8v-p4x9 ReDoS——xlsx 解析用户导入文件属实际暴露面；补丁版经 SheetJS 官方 CDN tarball 固定，audit 清零，16 项相关测试与构建全过）
- **质量**：二十一批累计新增 81 项单测，总计 232 项；i18n 新增 97 键（zh-CN/en 对齐）；guard 六门禁全绿 + 构建通过。真机冒烟 A-F 中 API 可达部分已脚本化（`pnpm smoke`）

## 0.5.1 (2026-10-02)

- **仓库呈现重构**：README 改为中文主文档（徽章 + 预览图 + 功能矩阵 + 文档地图），英文版迁至 `README.en-US.md`
- 插件元数据 readme 映射同步（default/zh-CN → README.md，en_US → README.en-US.md）；打包白名单更新

## 0.5.0 (待真机冒烟后定版；GitHub 已公开)

### 已实现（离线可验证 + 活内核预检）

- **题库**：守卫建库、题目块契约（custom-exam-* 属性 + 稳定 ID）、导入（Excel 列映射 / Aiken / 医考材料组自动分组 / 官方模板运行时生成与下载 / 拖拽导入 / CSV 编码探测 GBK 回退）、手工录题（含材料组挂靠）、错误清单 CSV 导出
- **练习**：快刷/错题/收藏/每日一练、做题-背题双模式、多选 toggle、材料组上下文卡与相邻排序、键盘流（A-J/Enter/J/K/E/Esc/1-3）+ 键位提示行、渐进提示链、真实进度条、搜索过滤与增量加载
- **每日计划**：考试倒计时、冲刺姿态、**顽固错题加权回流**（错次 × 错因权重：知识不会 2.0 / 陷阱 1.6 / 粗心 1.2，结算后即时刷新）
- **背诵**：盖答案四级自评（含键盘）、TTS 读题、纯听题完整态、组结算自评分布
- **FSRS 记忆层**：错题转卡、**结算页错题一键批量转卡**、评级映射、cram 队列、收藏练习、每日聚合
- **模考**：蓝图配置器（短缺警告 / 不定项部分分 / lockout / 分段计时 / 蓝图持久化）、答题卡、成绩单（雷达 / 历史曲线 / 周对比 / 估分卡含题库真题序列与来源过滤 / 成绩单 MD 导出）、挑战码
- **错题本**：三分类错因（含回显高亮）、连对消灭、手动处置覆盖层（已掌握/移除）、Dock 实时列表与行内处置、Markdown 导出
- **报告中心**：KPI / 周对比 / 53 周热力图 / 掌握度条（FSRS 留存）/ 薄弱组卷 / 时段分布 / 每日文档
- **AI**：双通道（思源内置 / 自定义端点）、出题管线（超量 + Haladyna 干扰项规范 + 质量门槛 + 二遍换角色核验 + 待审核队列 + **拒绝项修复重试**）、材料源支持粘贴与**当前文档**、逐选项讲解 + 苏格拉底 + 多轮追问（历史持久化）、成本计数与累计用量
- **题库包**：.sy.zip 原生导出/导入、diffBank 版本对比
- **平台**：状态栏迷你进度、错题 Dock、lv-exam:stats 公开只读事件、周报通知、版本更新引导、查询圈题（query_embed 圈选练习）
- **质量**：151 项单测；六重门禁（类型 / svelte-check 0 警 / 架构 28 项 / i18n 298 键对齐+覆盖率 / 构建+打包白名单 / **活内核预检 17 项**）；pre-push 本地门禁；CI 工作流

### 真机预检定案（2026-10-02，SiYuan 3.8.5）

`npm run preflight` 实测并修复 4 处内核 API 漂移：insertBlock 需 dataType、createRiffDeck 返回对象、getDueCards 包裹形状、_*IAL/收藏必须写 custom-exam-* 全名_*（attributes 表只索引 custom- 前缀）；IAL 属性入表有 1-3s 异步索引滞后（导入已内置等待）。详见 docs/03 实测表。

### 待真机验证（人工，约 10 分钟）

见 docs/17-真机冒烟清单.md（26 步）——通过后正式定版发布。集市上架（7B）在内测门槛达成后另行推进。
