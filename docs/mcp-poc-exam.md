# 内核只读 MCP：小驴考试 `lv_exam`（正式化）

> 当前分支：`chore/release-2026.12.49`（基于 `origin/main@00c832d0`，v2026.12.49 发版态）。
> 范围：只读能力；不注册任何写 action，不修改用户 Markdown，不碰真实工作区。

## 做了什么

1. `src/kernel.ts`：内核插件入口（goja），复用共享 `src/libs/lv-kernel-mcp.ts` 运行时
   `registerKernelMcpCapability` / `unregisterKernelMcpCapability` 与 `McpToolError`
   （协议握手、JSON Schema、参数校验、错误脱敏与工具注册均不再自建样板）；
   `onload` 注册能力 `lv_exam`，`onunload` 反注册。
2. `plugin.json` 增加 `kernels: ["windows", "linux", "darwin"]`；`kernel.js` 位于包根，
   **不写入 `publish.resources`**；`minAppVersion` 保持 `3.8.4`。
3. `vite.config.ts` 增加 `VITE_BUILD_TARGET=kernel` 分支（IIFE 产出 `kernel.js`，生产构建后重打 `package.zip`）；
   `package.json` 增加 `build:kernel` / `dev:kernel`，`build` 串行在 `build:app` 后执行 `build:kernel`。
4. `scripts/verify-package.mjs` 白名单加入 `kernel.js` 并要求包内存在；`scripts/check-arch.mjs` 由“无 kernel”断言改为内核入口与平台断言。
5. `scripts/mcp-poc-e2e.mjs`：隔离 3.9.1 内核 + 临时工作区的 `/mcp` 端到端验证脚本（复用 `scripts/lib/hermetic-sandbox-runner.mjs` / 共享 hermetic-sandbox）。
6. `tests/lv-exam-mcp.test.ts`：5 个只读 action、未知 action、参数校验、错误脱敏/不泄露凭据、onunload 反注册单测。

## 注册结果（v3.9.1 实测）

- 工具名：`plugin__siyuan_exam__lv_exam__5d34a5a691fe`
  （`pluginCapabilityModelName` 会把插件名 `siyuan-exam` 的 `-` 清洗为 `_`，尾部为稳定 sha256 摘要后缀）。
- capabilityId：`plugin/backend/siyuan-exam/lv_exam`。
- `source=plugin`、`runtime=plugin-worker`；仅插件 `running` 时可调用，卸载/禁用自动摘除。
- 工具无 MCP `ReadOnlyHint` 注解（上游暂未映射 `effects` → 注解），故描述中以 `[read]` 标注且全部 action 在 `actionEffects` 声明 `{ localRead: true }`。
- 入参 schema：`additionalProperties:false`，`required:["action"]`（另按 action 校验 `bankId/query/type/kp/qid/limit/offset`）；统一返回
  `{ ok:true, action, data }` 或 `{ ok:false, action, error:{ code, message } }`。内部异常返回通用 `INTERNAL_ERROR`，详情经共享 `redactSensitiveText` 脱敏后写内核日志。
- 笔记本准入与作用域：全部 action 先经 `/api/notebook/lsNotebooks` 过滤，`closed===true` / `encrypted===true` / `unlocked===true` / 加密状态或未出现在清单的笔记本一律 fail-closed 剔除对应题库；`stats` / `get_question` 严格限定到 `banks.json` 登记且准入的 notebookId 范围，`wrong_summary` 仅聚合允许题库的作答流水。

### 只读 actions

| action | 说明 | 数据来源 |
|---|---|---|
| `list_banks` | 列出题库登记（id/name/notebookId/rootHPath/category…） | `siyuan.storage.get("banks.json")` |
| `stats` | 题库数、题目块数（custom-exam-* 属性块）、作答汇总/错题数 | `banks.json` + `/api/query/sql` + `attempts/log.json` 及月分片 |
| `search_questions` | 按 `bankId`（可选）/`query`/`type`/`kp`/`limit`/`offset` 检索题目摘要 | `/api/query/sql`（blocks + attributes） |
| `get_question` | 按 `qid` 返回完整题面/选项/答案/解析/考点/标签 | `/api/query/sql` + 纯函数 `questionFromBlock` |
| `wrong_summary` | 按作答流水聚合错题（wrongQuestions/topWrong） | `attempts/log.json` 及 `attempts/shards/*.json` |

## 隔离 E2E（不碰 `D:\SIYUAN` / `workspace-demo`）

```powershell
pnpm install --frozen-lockfile
pnpm build          # 生成完整 dist + package.zip（含 kernel.js）
node scripts/mcp-poc-e2e.mjs
```

脚本自起隔离内核（`--workspace`/`--home-dir`/`--fixed-port=false`，重定向 USERPROFILE/HOME/APPDATA/TEMP），
在临时工作区种子：
- 1 个测试笔记本 + 1 篇文档 + 2 道合成题块（`custom-exam-*` 属性，经 `/api/block/insertBlock` 写入）；
- `data/storage/petal/siyuan-exam/banks.json`、`attempts/log.json` + 一个 `attempts/shards/*.json` 分片。

验证项全部通过（报告输出到 `output/mcp-poc-exam/e2e-report.json`）：
- `initialize` 成功（协商协议 `2025-11-25`）；`tools/list` 出现 `plugin__siyuan_exam__lv_exam__*`；
- 5 个只读 action 返回正确（题库 1 / 题目 2 / 作答 3：correct=1、wrong=2；wrong_summary 命中 `q-poc-001` wrongCount=2）；
- 未知 `bankId` → `ok:false BANK_NOT_FOUND`；缺 `qid` → `MISSING_ARGUMENT`；未知参数 `bogus` 被 `additionalProperties:false` 校验拒绝；
- 无 token / 错误 token 的 `POST /mcp` → HTTP 401（隔离工作区设置非空 `accessAuthCode`，否则本机匿名请求会被视为 localhost 管理员）；
- `--readonly true` 启动后 `POST /mcp` 返回 HTTP 200 `{code:-1,msg:"只读模式下不支持该操作"}`（`CheckReadonly` 的业务拒绝包）；
- `conf.json` 写 `ai.mcp.exposurePolicy.default="deny"` 后 `tools/list` 不出现任何工具（插件工具被隐藏）；
- `petals.json` 将 `siyuan-exam.enabled=false` 后 `tools/list` 不再出现插件工具（38 个原生工具仍正常）；
- 宿主 `C:\Users\Admin\.config\siyuan` 前后哈希不变、临时沙箱目录已删除、内核进程已退出。

## 协议兼容（3.9.1 实测）

- 传统 Streamable HTTP（无 `MCP-Protocol-Version` 现代头）：`initialize` 协商 `2025-11-25` 并返回 `Mcp-Session-Id`，`notifications/initialized` + `tools/list`/`tools/call` 全流程通过。
- legacy `2025-03-26` 回退：客户端显式请求 `protocolVersion: "2025-03-26"`，服务端协商回退成功并返回会话，`tools/list` 仍可见 `plugin__siyuan_exam__lv_exam__*`。
- 现代 2026-07-28 无状态协议：携带 `MCP-Protocol-Version: 2026-07-28` + `Mcp-Method: <method>`（`initialize`/`tools/list`/`tools/call`）+ `Mcp-Name: <tool>`（`tools/call`），且 params 含 `_meta: {"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}`：`tools/list`（39 工具，`resultType=complete`）与 `tools/call(list_banks)` 均 HTTP 200 成功，无会话 ID；`initialize` 在该模式下返回 JSON-RPC `-32601 method not found`（现代无状态协议不提供 initialize）；缺少 `Mcp-Method` 返回 HTTP 400 + JSON-RPC `-32020 missing required Mcp-Method header`。

## 已知限制 / 下一步

- 仅只读；写 action（创建/批量导入/删除题目）需复用答案门禁、近似重复检查、备份回滚，并默认关闭 + 显式开启 + dryRun/confirm，留待下一阶段。
- `questionFromBlock` 解析依赖现有纯函数；旧块缺 markdown 时未实现 `getBlockKramdown` 回读（搜索以 SQL markdown/content 为准）。
- 工具名尾部 hash 随插件名/能力名固定；客户端应通过 `tools/list` 发现而非硬编码。
- `mcp.exposurePolicy` 默认 `allow`：生产接入前需由用户/设置引导 `default=deny` + 按 `plugin/backend/<plugin>/<cap>` 白名单放行，且写 handler 必须自带保护。
