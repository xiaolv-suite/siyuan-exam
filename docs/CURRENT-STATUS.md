# 小驴考试当前状态

更新：2026-12-25（已发布 `v2026.12.35`、`v2026.12.36`、`v2026.12.37`、`v2026.12.38`、`v2026.12.39`、`v2026.12.40`、`v2026.12.41` GitHub Release；v2026.12.41 release id 496459445，published 2026-12-24T18:12:14Z，sidecar 已按 Release 实际资产回写，待后续 live 同步，旧 `v2026.12.34` tag 保留为失败 CI 历史；本地候选已升版 `v2026.12.42` 进入 12.42 维护补丁发版准备：构建、门禁与回填进行中，未 push、未打 tag）。本文件是当前状态入口；旧 STATUS/HANDOFF 与路线文档保留历史，不作为当前测试或发布结论。
- Release 实际构建（2026-12-24，v2026.12.41 tag CI Linux，Release id 496459445，published 2026-12-24T18:12:14Z）：`package.zip` 3302644 B / SHA-256 `f6a9f07336bdb3c79828109a69ac8df9c78b2fc5ff6c287b49a1e44cc2348cea`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `64a59a8e87cfd393b8bd70558f6542e1199426f94740823b8c291639393ee448`，以 Release 资产实测为准；本地 Windows 快照 3302648 B、SHA-256 `727a309332aee384effa8b6982e1842e9b3baff5c2337bffd52299a610a8bb3b`，差 4 B、散列不同、内容等价）。
- Release 实际构建（2026-12-24，v2026.12.40 tag CI Linux，Release id 496087432，published 2026-12-24T12:29:51Z）：`package.zip` 3299853 B / SHA-256 `10eda06cab4e3fd0e5822425fb3005f97124323dde5c4f35c5db178441bd592c`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `b8748bb9bfa7b2bbb401e7afed62205b6a7baa63087474e0d9e0b41e586e85ce`，以 Release 资产实测为准；本地 Windows 快照同为 3299853 B、SHA-256 `515df66bc6f917c9e5330c6a55a3f533f74d1c11d72f5f92ca46cc1a8688a6e7`，字节数相同、散列不同、内容等价）。
- 本地候选构建（2026-12-24，Windows 本地，v2026.12.40 发版准备）：`dist/index.js` 998786 B（gzip 335758 B，棘轮 335,979 B 余 221 B，hard 336,000 B 余 242 B）、`dist/index.css` 208482 B、`package.zip` 3299853 B / SHA-256 `515df66bc6f917c9e5330c6a55a3f533f74d1c11d72f5f92ca46cc1a8688a6e7`（本地快照留档；Release 实际资产见上行，字节数相同、散列不同、内容等价）；仅作本地记录，发行校验以 Release 实际资产为准。
- 本地候选构建（2026-12-25，Windows 本地，v2026.12.41 发版准备）：`dist/index.js` 975420 B（gzip 324961 B，棘轮 335,979 B 余 11,018 B，hard 336,000 B 余 11,039 B）、`dist/index.css` 208482 B、`dist/chunks/samples.js` 28939 B（gzip 13603 B）、`package.zip` 3302648 B / SHA-256 `727a309332aee384effa8b6982e1842e9b3baff5c2337bffd52299a610a8bb3b`（本地快照留档；Release 实际资产见上行，差 4 B、散列不同、内容等价）；仅作本地记录，发行校验以 Release 实际资产为准。
- 本地候选构建（2026-12-25，Windows 本地，待发布 v2026.12.42）：构建/回填进行中，完成后更新本行。
- Release 实际构建（2026-12-24，v2026.12.39 tag CI Linux，Release id 495811674）：`package.zip` 3292605 B / SHA-256 `142426c583792181a9ef23d58acac8ab84519f0ddc62097e1ce7c2022c2e843c`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `01f015d3cd15167861a3be6e9c7a9946dce8419234fdda22770ee1d4dd4709dc`，以 Release 资产实测为准；本地 Windows 快照同为 3292605 B、SHA-256 `f7f3d522810cdc34c69c3b772325bf4cf4acab7585ca20f45eee9b9cf5b90681`，字节不同、内容等价）。
- 本地候选构建（2026-12-24，Windows 本地，v2026.12.39 发版准备）：`dist/index.js` 998045 B（gzip 335534 B，棘轮 335,979 B 余 445 B，hard 336,000 B 余 466 B）、`dist/index.css` 207240 B、`package.zip` 3292605 B / SHA-256 `f7f3d522810cdc34c69c3b772325bf4cf4acab7585ca20f45eee9b9cf5b90681`（本地快照留档）；仅作本地记录，发行校验以 Release 实际资产为准；
- Release 实际构建（2026-12-24，v2026.12.38 tag CI Linux，Release id 495471268）：`package.zip` 3288634 B / SHA-256 `38516fa54574c4e45925e70b9248b279206b808f19358c5323a6eb4788a000e3`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `f4158db66ab21f5304e07bb9a78f16b5b0baa98592be411038d10036288172ed`，以 Release 资产实测为准；本地 Windows 快照同为 3288634 B、SHA-256 `6fd05001a808dc08be85a26d711374226fcf7dcef0c7a3c8f262744d18387478`，字节不同、内容等价）。
- 本地候选构建（2026-12-24，Windows 本地，v2026.12.38 发版准备）：`dist/index.js` 999281 B（gzip 335812 B，棘轮 335,979 B 余 167 B，hard 336,000 B 余 188 B）、`dist/index.css` 206555 B、`package.zip` 3288634 B / SHA-256 `6fd05001a808dc08be85a26d711374226fcf7dcef0c7a3c8f262744d18387478`（本地快照留档）；仅作本地记录，发行校验以 Release 实际资产为准；
- Release 实际构建（2026-12-23，v2026.12.37 tag CI Linux，Release id 494522050）：`package.zip` 3288002 B / SHA-256 `848bd5e20791740d79a36835939cc5c78c0e8cf86861dad3bb9ebe1f16f2edf5`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `40f99cac53f8e79ed37b60fe8976ea2536a0db26af63b8a63623bf4607672674`，以 Release 资产实测为准；本地 Windows 快照同为 3288002 B、SHA-256 `e655a9573de02f771fbf829f6a04260be4a2568d761ab094bdff6f9d2b08a401`，字节不同、内容等价）。
- 本地候选构建（2026-12-23，Windows 本地，v2026.12.37 发版准备）：`dist/index.js` 999281 B（gzip 335812 B，棘轮 335,979 B 余 167 B，hard 336,000 B 余 188 B）、`dist/index.css` 206555 B、`package.zip` 3288002 B / SHA-256 `e655a9573de02f771fbf829f6a04260be4a2568d761ab094bdff6f9d2b08a401`（本地快照留档）；仅作本地记录，发行校验以上行 Release 实际资产为准；
- Release 实际构建（2026-12-22，v2026.12.36 tag CI Linux，Release id 493094515）：`package.zip` 3287659 B / SHA-256 `043d94bcbfc8281df3ab4caca33a59c0a59db2c6c13e086f21270646e79b5aca`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `19445cb639a0668de671d122fa90185f45d01cd67298056c2ec9210ef959eb2f`，以 Release 资产实测为准；本地 Windows 快照同为 3287659 B、SHA-256 `b0166d581c1ee9a6174372518f37e9f3a365a171bd13126bf26200dff0038b7e`，字节不同、内容等价）。
- 本地 Windows 构建（2026-12-22，v2026.12.36 发布前）：`dist/index.js` 1000636 B（gzip 335962 B，棘轮 335,979 B，hard 336,000 B）、`dist/index.css` 206555 B、`package.zip` 3287659 B / SHA-256 `b0166d581c1ee9a6174372518f37e9f3a365a171bd13126bf26200dff0038b7e`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- Release 实际构建（2026-12-22，v2026.12.35 tag CI Linux，Release id 492120402）：`package.zip` 3295302 B / SHA-256 `3b24a09eeaffae7caf8c72a993f4ceb13b97aaaf65614eeabf17267dd5971ffd`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产 78 B / digest `eda3ae5aa3021efbb1b4385e47a8779d2eaba39226555ea776d34190a080d15c`，以 Release 资产实测为准；本地 Windows 快照同为 3295302 B、SHA-256 `08fc2b20169c284bea421c926f6c2f7af56b882e77d877ab466a5fb9f6141887`，字节不同、内容等价）。
- 本地 Windows 构建（2026-12-22，v2026.12.35 发布前）：`dist/index.js` 1002910 B（gzip 335739 B，棘轮 335,979 B，hard 336,000 B）、`dist/index.css` 206555 B、`package.zip` 3295302 B / SHA-256 `08fc2b20169c284bea421c926f6c2f7af56b882e77d877ab466a5fb9f6141887`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- 本地候选构建（2026-12-21，Windows 本地，待发布 v2026.12.34）：`dist/index.js` 1002915 B（gzip 335741 B，棘轮 335,979 B，hard 336,000 B）、`dist/index.css` 206555 B、`package.zip` 3294571 B / SHA-256 `3d7f491a45d2c926099555fa02d04993facb86dc578555b34309e005206bbeb5`；`package.zip.sha256` 已按本地实算回填；正式发行校验以 tag 后 CI Release 实际资产为准（本地 Windows 快照字节与 Linux CI 可能不同，内容等价）。
- Release 实际构建（2026-12-21，v2026.12.33 tag CI Linux，Release id 490178892）：`package.zip` 3291130 B / SHA-256 `fb2d5e8ed832120b141ebea24e4c3c41c244cfc51b26e4418bca4764a8604932`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（Release 另附 `SHA256SUMS` 校验资产，以 Release 资产实测为准；本地 Windows 快照同为 3291130 B、SHA-256 `1c9f729d3179832eabd7c24fef10fa46cce21e393e139eca5bf6f1b4e3a05562`，字节不同、内容等价）。
- 本地 Windows 构建（2026-12-21，v2026.12.33 发布前）：`dist/index.js` 1001877 B（gzip 335468 B，棘轮 335,979 B，hard 336,000 B）、`dist/index.css` 202892 B、`package.zip` 3291130 B / SHA-256 `1c9f729d3179832eabd7c24fef10fa46cce21e393e139eca5bf6f1b4e3a05562`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- 上一版 Release 实际构建（2026-12-20，v2026.12.32 tag CI Linux）：`package.zip` 3288580 B / SHA-256 `4604e4ab97fa900ebc94c273503c8d8d821e17fcdd5495c94c3e39335ab09446`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（本地 Windows 快照同为 3288580 B、SHA-256 `73cf5f83a51f802bb021299ac29adba2b777d73f3ef027d79c75dd579cca91dd`，字节不同、内容等价）。
- 本地 Windows 构建（2026-12-20，v2026.12.32 发布前）：`dist/index.js` 1001877 B（gzip 335468 B，棘轮 335,979 B，hard 336,000 B）、`dist/index.css` 202892 B、`package.zip` 3288580 B / SHA-256 `73cf5f83a51f802bb021299ac29adba2b777d73f3ef027d79c75dd579cca91dd`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- 上一版 Release 实际构建（2026-12-20，v2026.12.31 tag CI Linux）：`package.zip` 3239326 B / SHA-256 `e07083e8c4a8147cf3d812b73c815573c485773fce61544ba74aadfa427b06ee`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（本地 Windows 快照同为 3239326 B、SHA-256 `748bf182fd0c77b9218371ac2859e9fa70106320dd3725b304b9a4a85270d031`，字节不同、内容等价）。
- 本地 Windows 构建（2026-12-20，v2026.12.31 发布前）：`dist/index.js` 883013 B（gzip 298988 B，棘轮 303,844 B）、`dist/index.css` 202892 B、`package.zip` 3239326 B / SHA-256 `748bf182fd0c77b9218371ac2859e9fa70106320dd3725b304b9a4a85270d031`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- 本地 Windows 构建（2026-12-20，v2026.12.30 发布前）：`dist/index.js` 883247 B（gzip 299126 B，棘轮 303,844 B）、`dist/index.css` 202892 B、`package.zip` 3238123 B / SHA-256 `88eca2d8d8f0cbe1c9a4c331237d7f78b370079caac97c1ba2e14b729d49a505`；仅作本地记录，发行校验以上行 Release 实际资产为准。
- 上一版 Release 实际构建（2026-12-20，v2026.12.30 tag CI Linux）：`package.zip` 3238123 B / SHA-256 `a21ca0e913f06538fa877b6865c9f47ad8c21f93e876f617410749a2fa0ef4d4`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（本地 Windows 快照同为 3238123 B、SHA-256 `88eca2d8d8f0cbe1c9a4c331237d7f78b370079caac97c1ba2e14b729d49a505`，字节不同、内容等价）。
- 上一版 Release 实际构建（2026-12-19，v2026.12.29 tag CI Linux）：`package.zip` 3231940 B / SHA-256 `ac4eebf2d225a5b4899c3ee74735ff4368858169c972f7108c888d45d74a0a70`；`package.zip.sha256` 已按 Release 实际资产回写，发行校验以 GitHub Release 实际资产为准（本地 Windows 快照字节不同，内容等价）。

> **发布状态口径（2026-12-25）**：已发布的是 `v2026.12.41`（GitHub Release，release id 496459445；资产 `package.zip` + `SHA256SUMS`；tag CI Linux 实测 package.zip 3302644 B / SHA-256 `f6a9f07336bdb3c79828109a69ac8df9c78b2fc5ff6c287b49a1e44cc2348cea`）。当前本地 HEAD 已在 `v2026.12.41` 基础上纳入 12.42 维护补丁并升版 `v2026.12.42` 进入发版准备（构建、门禁与回填进行中，未 push、未打 tag；未同步 live）；`package.json` / `plugin.json` 与 src 版本常量、README/CHANGELOG 版本均为 `2026.12.42`（发版准备中）。`v2026.12.34` tag（CI lint 失败、无 Release）与旧版本本地收口记录保留为历史口径；本版为 2026.12.42 维护补丁（8 仓统一，维护性版本同步，无功能改动；修正发版后 CI 兼容/文档门禁；考试仓无功能改动）；下文各条（历史本版内容、Release 实际构建、已知边界）保留历史口径。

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

## 下一版本本地候选（未发布，版本号仍 2026.12.28）

- tag `v2026.12.28` 之后的本地提交：Release sidecar 回写与 Linux zip preflight CI；Wave1 kit 同步（共享 K-03~K-06 与 sponsor-card 无损重压）；阶段 1 E-01/E-02/E-03（评分回流等待题库就绪/事件重放 + 去重键提前占位、9–11px 清零与 PDF 框选画布键盘路径、`marketplace.test.ts` stub fetch 离线通过）；Q-01 模态/菜单/确认框层级收敛到 `--lv-z-*` 令牌（含装饰性豁免）。
- 以上仅为本地提交与本地验证记录，不代表已发布或已同步 live；发版仍需门禁、构建与验收复核。

## 遗留编号速查（本仓相关）

- 已发布 `v2026.12.28`：`K-01` 通知套件零行为瘦身、`K-02` 罗盘拆 `lv-kit-capture.js` 懒分包（备份/恢复归 `lv-kit-vault.js`）。
- 本地候选（未发布）：`E-01` 评分回流等待题库就绪/事件重放 + 去重键提前占位（B-P2-02）；`E-02` 9–11px 清零 + PDF 框选画布键盘路径；`E-03` `marketplace.test.ts` stub fetch 离线通过；`Q-01` 层级令牌统一。
- 后移/候补：`E-06` 跨天阶梯/顽固错题本仓后移项（文档旧记 `A-E-06` 错题行/设置分区同属未纳入本版）；`A-E-04` restore 事务化、`OBS-03` 为候补未纳入；`P-08`（人脉）、`F-07`（闪卡）、`X-04`（常用）为其他仓后移项；完整清单见根仓方案 §六《12.22 遗留与验证债（逐项验收清单）》。

## 12.22 NOT_TESTED 与已知验证边界

以下均为验证债，**不得写成 PASS**：
- 12.22 走查 NOT_TESTED 清单（闪卡移动复习空态、管家引导横滑、桌面 3 子项）无考试专属夹具项；`E-03` 的离线 `marketplace` 测试不等同真实网络/真实宿主验收。
- 真机/Android 模拟器：软键盘、返回键、旋转/安全区、`(hover:none)`、真实触摸惯性未验收（AVD `coolapk` 可用，Chrome 访问评审内核待试）。
- 真实服务与多端：真实 AI provider/额度、真实高德 Key（按既有裁定暂缓）、跨设备同步冲突、双物理设备验证未验收；本地测试不替代真实宿主验收。
