# 小驴考试 v2026.12.75 发版说明

> 状态：已发布 GitHub Release（release id `506319869`，published `2027-01-01T09:35:39Z`）。完整更新日志见 [`CHANGELOG.md`](../../CHANGELOG.md)，跨仓总览见 [`docs/v2026.12.75-change-log.md`](../v2026.12.75-change-log.md)。

## 本版亮点

### 1. B2 SQL 分页与属性分块水合（PR #162）
- `src/kernel.ts` 的 `sqlRows` 对未自带 LIMIT 的只读 SELECT 统一追加 `LIMIT 1000 OFFSET ...` 翻页取全量（上限 1,000,000 行），已带 LIMIT 的语句保持单次执行，避开内核 `/api/query/sql` 默认 64 行截断。
- `hydrateQuestions` 的 `attributes` 查询按 64 个 blockId 分块，绕过 64 行截断并避免 IN 列表过长；合并 `sqlRows` 单一 SQL 调用点满足红线基线。
- `tests/lv-exam-mcp.test.ts` 增加翻页/分块回归。

### 2. B4 AI 密钥写入迁移 `lv-secret-host`（PR #162）
- `src/ai/secrets.ts` 的 `saveAiSecretToHost` 改为通过 `getLvSecretHostService().installSession("siyuan-exam", [AI_SECRET_NAME])` 的 `saveSlots` 写入，由 kit 负责共享锁串行、新鲜回读合并、仅合并目标槽位与回读校验。
- 空值删除槽位，失败抛错且不更新运行时缓存；保留 `postApi` 注入缝的 fetch 桥接兼容。
- 新增 `tests/lv-exam-secret-host-b4.test.ts`，并同步 `tests/aiWaitUiRegression.test.ts` / `tests/deepfixP1P2Regression.test.ts` 回归。

### 3. 共享 kit 投影同步
- `lv-sync-safe-persist.ts`：新增 `DEFAULT_MAX_SYNCING_MS = 60s` 看门狗、`disposeAsync()` / `{ flush: true }` 与 `closing` 期间拒写。
- `lv-batch-write.ts`：复用 `stableHash`，支持 `labels` i18n 注入，执行前校验撤销文案、撤销失败缺省 `console.warn`。
- `lv-http.ts`：`throwOnHttpError` 错误体读取纳入同一超时/取消 signal 窗口。
- 同步 `.lv-kit.lock.json` 与对应投影文件；不改 lv-kit 托管文件、pins、sidecar、tag 与预算阈值。

## 实际发行资产（2027-01-01，GitHub Release v2026.12.75）

- Release：id `506319869`，published `2027-01-01T09:35:39Z`，tag `v2026.12.75`
- `package.zip` 3,411,771 B / SHA-256 `501535744c0e426f12db305b3ace169a76aea94abd52f24f3c9f2ee24df6926a`（已按实际资产回写 tracked `package.zip.sha256`）
- `package.zip.sha256` 78 B / asset digest `7f7af179c908f05e5f66992354c5212b9245d5543f4dc5b71f05d671be7a0ddc`
- `release-provenance.json` 14,686 B / SHA-256 `936202c873c95fe35fd53c640a2f136263c3856429ae5f3f2e370b6163b1e600`
- `index.css` 216,800 B / digest `919c28570ec6cbd2479b73f4ec394c52e862736b17a0db394dd7da3b963423bc`
- `index.js` 814,625 B / digest `70ee5ab48a28e3222a20be91c87a560c3e9c81ced06e5703fac9819d6f819bc0`
- `plugin.json` 3,974 B / digest `e324cd6ace493929a49a40741cdfbd2d43b3d2750de36d66807a8d476dcaf6bf`

## 本地验证快照（2027-01-01，Windows，非最终发行资产）

- `dist/index.js` 814,625 B（gzip 271,109 B；ratchet 上限 335,979 B / hard 336,000 B）
- `dist/index.css` 216,800 B
- `dist/kernel.js` 39,123 B
- `dist/plugin.json` 3,974 B（`version: 2026.12.75`）
- `package.zip` 3,410,730 B / SHA-256 `1c157c41bf49a953a1986407bd459a81fa6ef17009566776c36add594f7cdecf`（本地 Windows 快照，与 Release 资产字节数差 1,041 B、散列不同，以 Release 为准；tracked `package.zip.sha256` 已按 Release 实际资产回写）

## 验证口径

- 本地执行：`pnpm lint`、`pnpm check`（metadata 2026.12.75）、全量 `pnpm test`、`pnpm build`、`pnpm run check:bundle`、`pnpm run verify:package`、`pnpm run release:check`、`pnpm run test:ecosystem:reliability`。
- CI：`check.yml` / PR 检查与 `v2026.12.75` tag CI Release；结果以实际 PR 检查与 tag Release 为准。

## 兼容与边界

- 不改用户题库数据、数据模型、FSRS 状态、桌面布局、预算阈值与既有配置。
- 本次发版不改 lv-kit 托管文件、根仓 pins、tag 或预算阈值；tracked `package.zip.sha256` 已按 Release 实际资产回写。
- 升级覆盖安装即可；`package.zip` 包布局与 v2026.12.73 一致（`verify-archive-layout: false`，含 `asset/pinyin-dict.json`）。
