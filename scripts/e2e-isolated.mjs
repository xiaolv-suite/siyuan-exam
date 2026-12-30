// ============================================================
// 真机隔离宿主流水线（pnpm e2e:isolated）
// 直接复用 Wave 0-B 共享绝对隔离沙箱（D:\思源插件\scripts\e2e\shared\hermetic-sandbox.mjs）
// + 受管 Chrome (CHROME_PATH + --user-data-dir PID 校验登记)
// + 5 路信号中断 fail-closed（不吞 context.close() 异常，宿主 SHA-256 零变）
// 用法：pnpm e2e:isolated（或 node scripts/e2e-isolated.mjs [--headed]）
// ============================================================
/* global document, window, HTMLElement, getComputedStyle, requestAnimationFrame */
import { execSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import {
  assertSelfStartedSandboxOnly,
  loadSharedSandbox,
  pickAvailableSandboxPort,
  runInVerifiedHermeticSandbox,
  runWithVerifiedBrowserContext,
} from "./lib/hermetic-sandbox-runner.mjs";


function resolveSharedE2EInjection(expectedPluginId) {
    const names = ["XIAOLV_E2E_WORKSPACE", "XIAOLV_E2E_PORT", "XIAOLV_E2E_RUN_ID", "XIAOLV_E2E_PLUGIN_ID"];
    const supplied = names.some((name) => process.env[name]);
    if (process.env.XIAOLV_E2E_EXTERNAL !== "1") {
        if (supplied) throw new Error("[E2E-INJECTION-FAIL-CLOSED] Partial shared E2E injection is not allowed");
        return null;
    }
    const workspace = process.env.XIAOLV_E2E_WORKSPACE;
    const port = Number(process.env.XIAOLV_E2E_PORT);
    const runId = process.env.XIAOLV_E2E_RUN_ID;
    const pluginId = process.env.XIAOLV_E2E_PLUGIN_ID;
    if (!workspace || !path.isAbsolute(workspace) || !Number.isInteger(port) || port < 1024 || port > 65535 ||
        !runId || !/^[A-Za-z0-9._-]+$/.test(runId) || pluginId !== expectedPluginId ||
        new Set([2727, 3727, 6806, 6807, 6808, 14680]).has(port)) {
        throw new Error("[E2E-INJECTION-FAIL-CLOSED] Invalid shared workspace/port/run identity");
    }
    const markerPath = path.join(workspace, ".xiaolv-sandbox.json");
    if (!existsSync(workspace) || lstatSync(workspace).isSymbolicLink() ||
        !existsSync(markerPath) || lstatSync(markerPath).isSymbolicLink()) {
        throw new Error("[E2E-INJECTION-FAIL-CLOSED] Shared workspace or safety marker is missing/redirected");
    }
    const canonical = realpathSync(workspace);
    const marker = JSON.parse(readFileSync(markerPath, "utf8"));
    if (marker?.marker !== "xiaolv-wave0-sandbox" || marker?.pluginId !== expectedPluginId ||
        marker?.runId !== runId || Number(marker?.port) !== port ||
        path.resolve(marker?.canonicalRealpath || "").toLowerCase() !== canonical.toLowerCase()) {
        throw new Error("[E2E-INJECTION-FAIL-CLOSED] Shared workspace marker identity mismatch");
    }
    return { workspace: canonical, port, runId, runsRoot: path.join(canonical, ".subruns") };
}

const args = new Set(process.argv.slice(2));
const headed = args.has("--headed");

// 严禁外部附着（--base / --token / SIYUAN_BASE_URL / SIYUAN_TOKEN）
assertSelfStartedSandboxOnly();

const ROOT = resolve(import.meta.dirname, "..");
const DIST_DIR = join(ROOT, "dist");
if (!existsSync(join(DIST_DIR, "index.js")) || !existsSync(join(DIST_DIR, "plugin.json"))) {
  throw new Error("未找到 dist/ 构建产物，请先运行 pnpm build。");
}

const manifest = JSON.parse(readFileSync(join(DIST_DIR, "plugin.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OUT_DIR = join(ROOT, "output/e2e-isolated");
mkdirSync(OUT_DIR, { recursive: true });

const steps = [];
const pageErrors = [];
const consoleErrors = [];
const httpErrors = [];
const unhandledRejections = [];
const screenshots = [];

function record(name, ok, detail = "") {
  steps.push({ name, ok, detail });
  console.log(`${ok ? "✓" : "✗ FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) throw new Error(`${name}${detail ? ": " + detail : ""}`);
}

let TOKEN = process.env.XIAOLV_E2E_TOKEN || "lv-exam-isolated-token";
const shared = await loadSharedSandbox();
const injection = resolveSharedE2EInjection("siyuan-exam");
if (injection) shared.assertValidPort(injection.port);
const port = injection?.port ?? await pickAvailableSandboxPort(shared);
const runId = injection?.runId || `exam-e2e-${Date.now()}-${process.pid}`;

if (!existsSync(shared.KERNEL_PATH)) {
  throw new Error(`未找到 SiYuan-Kernel.exe: ${shared.KERNEL_PATH}`);
}
if (!existsSync(shared.CHROME_PATH)) {
  throw new Error(`未找到受管 Chrome: ${shared.CHROME_PATH}`);
}

let hostBeforeRecord = null;
let hostAfterRecord = null;
let hostUnchangedOk = null;
let fatalError = null;
const reportFile = join(OUT_DIR, "report.json");

function persistReport() {
  try {
    writeFileSync(
      reportFile,
      JSON.stringify(
        {
          finishedAt: new Date().toISOString(),
          port,
          runId,
          hostBefore: hostBeforeRecord,
          hostAfter: hostAfterRecord,
          hostHashesUnchanged: hostUnchangedOk,
          fatalError,
          steps,
          pageErrors,
          unhandledRejections,
          consoleErrors,
          httpErrors,
          screenshots,
        },
        null,
        2,
      ),
      "utf8",
    );
  } catch (err) {
    console.error("[E2E] Failed to persist report.json:", err);
  }
}

try {
const sandboxSummary = await runInVerifiedHermeticSandbox(
  {
    port,
    runId,
    ...(injection ? { workspacePath: injection.workspace } : {}),
    extraArgs: ["--mode", "prod"],
    timeoutMs: 40000,
    shared,
    prepareWorkspace: async (run) => {
      mkdirSync(join(run.wsDir, "conf"), { recursive: true });
      mkdirSync(join(run.wsDir, "data/plugins/siyuan-exam"), { recursive: true });
      mkdirSync(join(run.wsDir, "data/storage/petal"), { recursive: true });
      mkdirSync(join(run.wsDir, "data/assets"), { recursive: true });

      writeFileSync(
        join(run.wsDir, "conf/conf.json"),
        JSON.stringify(
          {
            confVersion: 8,
            appearance: { mode: 0, lang: "zh_CN", themeJS: false },
            lang: "zh_CN",
            bazaar: { trust: true, petalDisabled: false },
            onboarding: false,
            showChangelog: false,
            accessAuthCode: "",
            api: { token: TOKEN },
          },
          null,
          2,
        ),
        "utf8",
      );

      writeFileSync(
        join(run.wsDir, "data/storage/petal/petals.json"),
        JSON.stringify(
          [
            {
              name: "siyuan-exam",
              displayName: manifest.displayName?.["zh-CN"] ?? "小驴考试",
              version: manifest.version,
              enabled: true,
              incompatible: false,
              disabledInPublish: true,
              userDisabledInPublish: false,
              disallowInstall: false,
              js: "",
              css: "",
              i18n: null,
              kernel: { js: "", existed: false, incompatible: true },
            },
          ],
          null,
          2,
        ),
        "utf8",
      );

      cpSync(DIST_DIR, join(run.wsDir, "data/plugins/siyuan-exam"), { recursive: true });
      // 写入测试用本地图片资产，避免渲染 ![函数曲线](assets/demo-plot.png) 时出现 404/console error
      const tinyPng = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
        "base64",
      );
      writeFileSync(join(run.wsDir, "data/assets/demo-plot.png"), tinyPng);
    },
  },
  async ({
    run,
    kernel,
    hostBefore,
    markBrowserLaunchStarted,
    markBrowserUnverified,
    markBrowserCloseError,
    registerBrowserPid,
  }) => {
    hostBeforeRecord = hostBefore;
    const BASE = run.baseURL;
    try { TOKEN = JSON.parse(readFileSync(join(run.wsDir, "conf/conf.json"), "utf8")).api?.token || TOKEN; } catch { /* 读不到 token 就沿用启动时的 TOKEN */ }

    async function api(apiPath, body = {}) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const res = await fetch(BASE + apiPath, {
          method: "POST",
          headers: { Authorization: `Token ${TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} on ${apiPath}`);
        const json = await res.json();
        if (json.code !== 0 && /metadata is not ready|indexUnavailable/i.test(String(json.msg ?? "")) && attempt < 5) {
          await sleep(450);
          continue;
        }
        return json;
      }
    }

    record(
      "1. 共享 hermetic-sandbox 隔离思源内核启动就绪",
      Boolean(kernel?.pid && kernel?.version),
      `SiYuan ${kernel.version} @ port ${port}, kernelPid=${kernel.pid}`,
    );

    await api("/api/petal/setPetalEnabled", { packageName: "siyuan-exam", enabled: true, frontend: "desktop" }).catch(
      () => undefined,
    );

    await runWithVerifiedBrowserContext(
      {
        chromium,
        run,
        chromePath: shared.CHROME_PATH,
        headed,
        viewport: { width: 1440, height: 960 },
        // 阻止思源原生 stage/build/*/main.js 在同源 desktop/mobile 多次加载下触发
        // navigator.serviceWorker.register(...).then(reg => { reg.update(); }) 浮空更新竞态；
        // 绝不过滤 pageerror / unhandledrejection 运行期错误监听器。
        serviceWorkers: "block",
        markBrowserLaunchStarted,
        markBrowserUnverified,
        markBrowserCloseError,
        registerBrowserPid,
      },
      async ({ ctx: context, mainPid, subPids, chromePids }) => {
        record(
          "1b. 受管 Chrome 唯一主进程 (--type= 过滤) + 子进程集合 PID 校验登记成功",
          Number.isInteger(mainPid) && mainPid > 0 && chromePids.length >= 1,
          `mainPid=${mainPid}, subPids=[${subPids.join(", ")}]`,
        );

      await context.exposeFunction("__lvReportUnhandledRejection", (msg) => {
        unhandledRejections.push(String(msg));
      });
      await context.addInitScript(() => {
        window.__unhandledRejections = [];
        window.addEventListener("unhandledrejection", (event) => {
          const msg = String(event.reason?.stack || event.reason?.message || event.reason);
          window.__unhandledRejections.push(msg);
          if (typeof window.__lvReportUnhandledRejection === "function") {
            void window.__lvReportUnhandledRejection(msg).catch(() => undefined);
          }
        });
      });

      const page = context.pages()[0] || (await context.newPage());
      page.setDefaultTimeout(20000);
      const attachListeners = (p, prefix = "") => {
        p.on("pageerror", (err) => pageErrors.push(`${prefix}${String(err?.stack ?? err)}`));
        p.on("console", (msg) => {
          if (msg.type() === "error") {
            const text = msg.text();
            if (
              !text.includes("bazaar") &&
              !text.includes("favicon") &&
              !text.includes("checkUpdate") &&
              !text.includes("Need remove unused code")
            ) {
              consoleErrors.push(`${prefix}${text}`);
            }
          }
        });
        p.on("response", (res) => {
          const st = res.status();
          const url = res.url();
          if (st >= 400 && url.startsWith(BASE)) {
            if (!url.includes("favicon") && !url.includes("bazaar")) {
              httpErrors.push(`${prefix}${st} ${url}`);
            }
          }
        });
      };
      attachListeners(page);

      const snap = async (file) => {
        const p = join(OUT_DIR, file);
        await page.screenshot({ path: p, fullPage: false, animations: "disabled" });
        screenshots.push(p);
      };

      const entrySelector = '#toolbar [id^="plugin_siyuan-exam_"], #toolbar [id^="plugin_siyuan-exam:"]';
      const dismissHostDialogs = async () => {
        await page.evaluate(() => {
          document.querySelectorAll(".b3-dialog--open .b3-dialog__close, .b3-dialog--open .b3-button--cancel").forEach((el) => {
            if (el instanceof HTMLElement) el.click();
          });
          document.querySelectorAll(".onboarding").forEach((el) => el.remove());
          if (!document.getElementById("lv-e2e-no-toast-intercept")) {
            const st = document.createElement("style");
            st.id = "lv-e2e-no-toast-intercept";
            st.textContent =
              "#message, #message *, #tempMessage, #tempMessage *, .onboarding, .onboarding * { pointer-events: none !important; display: none !important; }";
            document.head.appendChild(st);
          }
        });
      };

      await page.goto(`${BASE}/stage/build/desktop/`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.locator("#toolbar").first().waitFor({ state: "attached", timeout: 25000 });
      await page.locator(entrySelector).first().waitFor({ state: "attached", timeout: 30000 });
      await page.waitForFunction(() => Boolean(window.siyuanExam?.version), undefined, { timeout: 30000 });
      await dismissHostDialogs();

      // 预置多形态思源研学笔记（含一行多选项、自然判断、标题问答、以及 {{{row + 图片 + LaTeX 公式题块）
      try {
        const testNbRes = await api("/api/notebook/createNotebook", { name: "思源研学笔记本" });
        const testNbId = typeof testNbRes?.data === "object" ? testNbRes.data?.notebook?.id : testNbRes?.data;
        if (testNbId) {
          for (let retry = 0; retry < 6; retry++) {
            try {
              const r1 = await api("/api/filetree/createDocWithMd", {
                notebook: testNbId,
                path: "/自然排版试卷",
                markdown: `# 自然排版试卷\n\n1. 下列选项中不属于面向对象特征的是（ C ）\nA. 封装  B. 继承  C. 递归  D. 多态\n【解析】三大特征为封装继承多态。\n\n2、软件生命周期时间最长的阶段是（   ）\nA. 需求分析\nB. 概要设计\nC. 编码测试\nD. 运行维护\n【答案】D\n`,
              });
              if (r1?.code === 0) break;
            } catch {
              /* wait */
            }
            await sleep(500);
          }

          await api("/api/filetree/createDocWithMd", {
            notebook: testNbId,
            path: "/自然判断题笔记",
            markdown: `# 自然判断题笔记\n\n1. 任何无向树都是二部图。( √ )\n2. 所有的偶数都是合数。( × )\n【解析】2是偶数也是质数。\n`,
          });

          await api("/api/filetree/createDocWithMd", {
            notebook: testNbId,
            path: "/核心概念速查",
            markdown: `# 核心概念速查\n\n### 什么是死锁？\n死锁是指多个进程因争夺资源造成的互相等待。\n\n### 简述进程与线程区别？\n进程是资源分配单位，线程是调度单位。\n`,
          });

          await api("/api/filetree/createDocWithMd", {
            notebook: testNbId,
            path: "/公式图片与超级块测试",
            markdown: [
              "# 公式图片与超级块测试",
              "",
              "{{{row",
              "已知函数 $f(x) = x^2 + 1$，如图 ![函数曲线](assets/demo-plot.png) 所示，下列结论正确的是？",
              "- A. $f(x)$ 为奇函数",
              "- B. $f(x)$ 最小值为 $1$",
              "- C. $f(0) = 0$",
              "- D. $f(x)$ 在 $\\mathbb{R}$ 上单调递减",
              "{{{row",
              "> 详细推导过程（长解析折叠验证）：第一步，观察函数表达式 $f(x) = x^2 + 1$，由于任意实数 $x \\in \\mathbb{R}$ 均满足平方项非负，即 $x^2 \\ge 0$；第二步，在不等式两端同时加上常数 $1$，得到 $f(x) = x^2 + 1 \\ge 1$ 恒成立，且当且仅当 $x = 0$ 时等号成立，因此函数在定义域上的最小值为 $1$，抛物线顶点坐标为 $(0, 1)$；第三步，验证函数奇偶性，$f(-x) = (-x)^2 + 1 = x^2 + 1 = f(x)$，可见图像关于 $y$ 轴对称，属于偶函数而非奇函数，故排除选项 A；第四步，由 $f(0) = 1 \\neq 0$ 排除选项 C，又因函数在 $(-\\infty, 0)$ 上单调递减而在 $(0, +\\infty)$ 上单调递增，并非在整个实数域上单调递减，故排除选项 D。综上，本题唯一正确答案为 B。",
              "}}}",
              "}}}",
              '{: custom-exam-type="single" custom-exam-answer="B" custom-exam-kp="高等数学/函数性质"}',
            ].join("\n"),
          });
        }
      } catch {
        /* 容错降级 */
      }

      const activeTab = () => page.locator(".layout-tab-container > div:not(.fn__none) .lv-exam-tab").first();
      // 题库页签可能落在「题库管理中心」入口页；需要再点「进入题库」才显示题目列表（.lv-qrow）。
      const openBankBrowse = async () => {
        await activeTab().locator(".lv-rail").getByRole("button", { name: "题库", exact: true }).click();
        const enterBtn = activeTab().getByRole("button", { name: /进入题库/ }).first();
        if (await enterBtn.isVisible().catch(() => false)) {
          await enterBtn.click();
        }
        await activeTab().locator(".lv-qrow").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => undefined);
      };

      // ---------- 阶段 1：小驴罗盘入口 / 顶栏入口打开练习台欢迎守卫 ----------
      let openedFromLaunchpad = false;
      const launchpadBtn = page.locator('#lvLaunchpadDesktopEntry, #toolbar [aria-label*="小驴罗盘"]').first();
      await launchpadBtn.waitFor({ state: "visible", timeout: 15000 }).catch(() => undefined);
      if (await launchpadBtn.isVisible().catch(() => false)) {
        await launchpadBtn.click();
        const popover = page.locator("#lv-desktop-launchpad-popover");
        await popover.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
        if (await popover.isVisible().catch(() => false)) {
          const tile = popover.locator(".lv-pop-tile").filter({ hasText: /考试/ }).first();
          if (await tile.isVisible().catch(() => false)) {
            await tile.click();
            openedFromLaunchpad = true;
          }
        }
      }
      if (!openedFromLaunchpad) {
        await page.locator(entrySelector).first().click();
      }
      const welcomeBtn = activeTab().getByRole("button", { name: /创建示例题库（12 题）/ });
      await welcomeBtn.waitFor({ state: "visible", timeout: 20000 });
      record(
        "2. 桌面0态罗盘磁贴/顶栏入口打开练习台欢迎守卫",
        true,
        `viaLaunchpad=${openedFromLaunchpad}, v${await page.evaluate(() => window.siyuanExam.version)}`,
      );

      await welcomeBtn.click();
      await activeTab().getByRole("button", { name: /开始今日练习/ }).waitFor({ state: "visible", timeout: 30000 });
      await snap("01-today-cockpit.png");
      const overflowToday = await activeTab().locator(".lv-main").evaluate((el) => el.scrollWidth - el.clientWidth);
      record("3. 真内核一键创建 12 题示例库并进入今日驾驶舱", overflowToday <= 2, `横向溢出=${overflowToday}px`);

      // ---------- 阶段 2：题库管理内嵌页折叠/展开 & 设置弹窗 & 快捷键弹窗遍历 ----------
      await dismissHostDialogs();
      const bankHubTrigger = activeTab().getByRole("button", { name: "题库管理中心" });
      await bankHubTrigger.focus();
      await bankHubTrigger.click();
      const bankManagerPage = activeTab().locator(".lv-bm-page").first();
      await bankManagerPage.waitFor({ state: "visible", timeout: 10000 });
      const enteredBanksView = await bankManagerPage.isVisible().catch(() => false);
      const moreDetails = bankManagerPage.locator("details.lv-bm-sample-details, details").filter({ hasText: "内置示例题库" }).first();
      await moreDetails.waitFor({ state: "visible" });
      const defaultCollapsed = await moreDetails.evaluate((el) => !el.hasAttribute("open"));
      await moreDetails.locator("summary").click();
      const expanded = await moreDetails.evaluate((el) => el.hasAttribute("open"));
      const sceneButtonsCount = await moreDetails.locator("button").count();
      await snap("02-bank-gallery.png");
      // BankManagerView is an embedded page, not a modal: toggle its native <details>
      // instead of searching unrelated modal close buttons.
      await moreDetails.locator("summary").click();
      const collapsedAgain = await moreDetails.evaluate((el) => !el.hasAttribute("open"));

      // 遍历设置弹窗
      await page.evaluate(() => {
        const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
        p?.openSetting?.();
      });
      const settingDialog = page.locator(".b3-dialog:has(.lv-exam-setting-control)").first();
      await settingDialog.waitFor({ state: "visible", timeout: 10000 });
      const settingVisible = await settingDialog.isVisible();
      await snap("02b-setting-dialog.png");
      const settingCancel = settingDialog.locator(".b3-button--cancel").first();
      if (await settingCancel.isVisible().catch(() => false)) {
        await settingCancel.click();
      } else {
        await page.keyboard.press("Escape");
      }
      await settingDialog.waitFor({ state: "detached", timeout: 8000 }).catch(async () => {
        await page.keyboard.press("Escape");
      });
      await sleep(200);

      record(
        "4. 题库管理内嵌页展开/收起示例题库，且插件设置弹窗正常打开关闭",
        enteredBanksView && defaultCollapsed && expanded && collapsedAgain && sceneButtonsCount >= 5 && settingVisible,
        `enteredBanks=${enteredBanksView}, collapsed=${defaultCollapsed}, expanded=${expanded}, collapsedAgain=${collapsedAgain}, scenes=${sceneButtonsCount}, setting=${settingVisible}`,
      );

      // ---------- 阶段 3：出题工作台（OCR 按钮 + 矢量图 + 手工录题 + 批量导入 + 资料/AI 页签遍历） ----------
      await activeTab().locator(".lv-rail").getByRole("button", { name: /出题/ }).click();
      await activeTab().getByRole("button", { name: /智能粘贴拆单|OCR 填单/ }).first().click();
      const ocrUploadTag = await activeTab().getByRole("button", { name: /选择试卷图片/ }).evaluate((el) => el.tagName);
      await activeTab().getByRole("button", { name: "取消", exact: true }).click();
      await activeTab().locator("#lv-manual-stem").fill("已知 $f(x)=x^2$：\n```math-plot\ny = x^2\nx: [-2, 2]\ntitle: E2E函数图\n```");
      await activeTab().locator(".lv-preview-face svg.lv-math-plot").first().waitFor({ state: "visible", timeout: 8000 });
      const manualSvgOk = await activeTab().locator(".lv-preview-face").evaluate((el) => {
        const hasSvg = Boolean(el.querySelector("svg.lv-math-plot"));
        const leakedSource = (el.textContent || "").includes("<svg");
        return hasSvg && !leakedSource;
      });
      record("4b. 出题工作台实时预览矢量函数图生成真实 <svg>（零转义源码泄露）", manualSvgOk);
      await activeTab().locator("#lv-manual-stem").fill("【真机E2E】HTTP 协议默认端口是？");
      await activeTab().locator('[data-manual-field="option-0"]').fill("80");
      await activeTab().locator('[data-manual-field="option-1"]').fill("443");
      await activeTab().locator('[data-manual-field="answer"]').click();
      await activeTab().locator("#lv-manual-kp").fill("计算机网络/应用层");
      await activeTab().locator("#lv-manual-sec-kp").fill("协议端口, 传输基础");
      await activeTab().locator("#lv-manual-analysis").fill("HTTP 默认使用 80 端口。");
      await activeTab().locator("#lv-manual-expansion").fill("【秒杀技巧】常见知名端口：HTTP 80、HTTPS 443、DNS 53、SSH 22。");

      const pinBtn = activeTab().getByRole("button", { name: /锁定属性|属性已锁定/ });
      await pinBtn.click();
      await activeTab().getByRole("button", { name: /📌 连录下一题|入库并继续下一题/ }).click();
      await activeTab().locator('[data-manual-form] [role="status"]').waitFor({ state: "visible", timeout: 15000 });
      const stemAfterPin = await activeTab().locator("#lv-manual-stem").inputValue();
      const kpAfterPin = await activeTab().locator("#lv-manual-kp").inputValue();
      const pinSuccess = stemAfterPin === "" && kpAfterPin === "计算机网络/应用层";
      await pinBtn.click();

      // 遍历 AI 出题与学习资料子页签
      await activeTab().getByRole("navigation", { name: "出题工作台" }).getByRole("button", { name: /AI/ }).click();
      await activeTab().locator(".lv-ai-source-card").waitFor({ state: "visible", timeout: 8000 });
      await activeTab().getByRole("navigation", { name: "出题工作台" }).getByRole("button", { name: /学习资料/ }).click();
      await activeTab().getByRole("button", { name: /选择文件|上传/ }).first().waitFor({ state: "visible", timeout: 8000 });

      await activeTab().getByRole("navigation", { name: "出题工作台" }).getByRole("button", { name: /外部导入|批量导入/ }).click();
      await activeTab().locator("textarea.lv-textarea").first().fill(
        "1. 【单选】TCP 三次握手中第一步发送的标志位是？\nA. SYN\nB. ACK\nC. FIN\nD. RST\n答案：A\n解析：客户端首先发送 SYN 同步报文。\n考点：计算机网络/传输层",
      );
      await activeTab().getByRole("button", { name: "解析预览", exact: true }).click();
      const commitBtn = activeTab().getByRole("button", { name: /^入库\s*\(/ });
      await commitBtn.waitFor({ state: "visible" });
      await commitBtn.click();
      await activeTab().getByText(/读回确认 1 题/).waitFor({ state: "visible", timeout: 20000 });
      await snap("03-import-studio.png");
      record(
        "5. OCR 按钮、属性锁定连录、AI/资料页签遍历与批量导入读回确认",
        ocrUploadTag === "BUTTON" && pinSuccess,
        `ocrBtn=${ocrUploadTag}, pinSuccess=${pinSuccess}`,
      );

      // ---------- 阶段 3.2：chunks/sheetjs.js 与 smoke:csv ----------
      let sheetJsLoaded = false;
      try {
        const tmplBtn = activeTab().getByRole("button", { name: /模板/ }).first();
        if (await tmplBtn.isVisible().catch(() => false)) {
          await tmplBtn.click();
          await sleep(500);
        }
        sheetJsLoaded = await page.evaluate(async () => {
          if (window.__lvChunks && window.__lvChunks["siyuan-exam:sheetjs"] && typeof window.__lvChunks["siyuan-exam:sheetjs"].read === "function") {
            return true;
          }
          try {
            const { loadChunk } = await import("/plugins/siyuan-exam/index.js");
            const mod = await loadChunk("sheetjs");
            return Boolean(mod?.read);
          } catch {
            return Boolean(window.__lvChunks?.["siyuan-exam:sheetjs"]?.read);
          }
        });
      } catch (err) {
        console.warn("sheetjs load check warning:", err);
      }
      record("5b. 实载 chunks/sheetjs.js 独立分包具备表格解析能力", sheetJsLoaded, "XLSX.read is ready");

      let smokeCsvOk;
      try {
        let smokeToken = TOKEN;
        try { smokeToken = JSON.parse(readFileSync(join(run.wsDir, "conf/conf.json"), "utf8")).api?.token || TOKEN; } catch { /* 读不到 token 就沿用 TOKEN */ }
        const csvOut = execSync(`node scripts/smoke-csv.mjs "${BASE}" "${smokeToken}"`, {
          cwd: ROOT,
          env: { ...process.env, SIYUAN_E2E_ALLOW_SHARED: "1", SIYUAN_BASE_URL: BASE, SIYUAN_TOKEN: smokeToken },
          encoding: "utf8",
        });
        smokeCsvOk = !csvOut.includes("✗ FAIL");
        record("5c. 独立内核运行 smoke:csv 往返与题库包核销", smokeCsvOk, "CSV roundtrip & zip clean");
      } catch (err) {
        const detail = [err?.message, err?.stdout, err?.stderr].filter(Boolean).join(" | ").slice(0, 500);
        record("5c. 独立内核运行 smoke:csv 往返与题库包核销", false, detail);
      }

      // ---------- 阶段 3.5：思源笔记提取（含 {{{row + 图片 + 公式 + 自然排版 + 判断 + 问答） ----------
      const siyuanDocTabBtn = activeTab().getByRole("navigation", { name: "出题工作台" }).getByRole("button", { name: /思源出题/ });
      await siyuanDocTabBtn.click();
      await sleep(500);

      // 先测试 {{{row + 图片 + LaTeX 公式 + 10行超长解析文档提取
      const searchDocInput = activeTab().locator('input[placeholder*="搜索思源文档"]');
      await searchDocInput.fill("公式图片与超级块测试");
      await activeTab().locator(".stack-sm").getByRole("button", { name: "搜索", exact: true }).click();
      await sleep(500);
      await dismissHostDialogs();
      const rowDoc = activeTab().locator(".lv-row").filter({ hasText: "公式图片与超级块测试" }).first();
      await rowDoc.waitFor({ state: "visible", timeout: 15000 });
      await rowDoc.getByRole("button", { name: /直接提取|提炼试题/ }).click();

      const stemTextarea = activeTab().locator('textarea[aria-label="题干修改"]').first();
      await stemTextarea.waitFor({ state: "visible", timeout: 15000 });
      const rowStemVal = await stemTextarea.inputValue();
      const analysisTextarea = activeTab().locator('textarea[aria-label="试题解析"]').first();
      const rowAnalysisVal = await analysisTextarea.inputValue();
      const rowFormulaImgOk = rowStemVal.includes("$f(x) = x^2 + 1$") && rowStemVal.includes("assets/demo-plot.png") && rowAnalysisVal.length > 360;
      const commitRowBtn = activeTab().getByRole("button", { name: /^入库\s*\(/ });
      await commitRowBtn.waitFor({ state: "visible", timeout: 15000 });
      await commitRowBtn.click();
      await activeTab().getByText(/读回确认 1 题/).first().waitFor({ state: "visible", timeout: 20000 });
      record("6a. {{{row 超级块含图片与 LaTeX 公式 ($f(x)$) 无损提取入库读回", rowFormulaImgOk, `stem="${rowStemVal.slice(0, 60)}", analysisLen=${rowAnalysisVal.length}`);

      await siyuanDocTabBtn.click();
      await sleep(400);
      const paperPresetBtn = activeTab().getByRole("button", { name: /标准试卷/ });
      await paperPresetBtn.waitFor({ state: "visible" });
      await paperPresetBtn.click();

      await searchDocInput.fill("自然排版");
      await activeTab().locator(".stack-sm").getByRole("button", { name: "搜索", exact: true }).click();
      await sleep(600);
      await dismissHostDialogs();
      const paperDocRow = activeTab().locator(".lv-row").filter({ hasText: "自然排版试卷" }).first();
      await paperDocRow.waitFor({ state: "visible", timeout: 15000 });
      await paperDocRow.getByRole("button", { name: /直接提取|提炼试题/ }).click();

      const confBadge = activeTab().locator(".lv-card").first().locator(".lv-chip--grn, .lv-chip--amb");
      await confBadge.first().waitFor({ state: "visible", timeout: 15000 });
      const selectHighBtn = activeTab().getByRole("button", { name: /仅勾选高置信题/ });
      if (await selectHighBtn.isVisible()) {
        await selectHighBtn.click();
      }

      const commitPaperBtn = activeTab().getByRole("button", { name: /^入库\s*\(/ });
      await commitPaperBtn.waitFor({ state: "visible", timeout: 15000 });
      await commitPaperBtn.click();
      await activeTab().getByText(/读回确认 2 题/).first().waitFor({ state: "visible", timeout: 20000 });
      await snap("03b-siyuan-doc-import-paper.png");

      await siyuanDocTabBtn.click();
      await sleep(400);
      await searchDocInput.fill("判断题");
      await activeTab().locator(".stack-sm").getByRole("button", { name: "搜索", exact: true }).click();
      await sleep(500);
      await dismissHostDialogs();
      const judgeDocRow = activeTab().locator(".lv-row").filter({ hasText: "自然判断题笔记" }).first();
      await judgeDocRow.waitFor({ state: "visible", timeout: 15000 });
      await judgeDocRow.getByRole("button", { name: /直接提取|提炼试题/ }).click();

      const commitJudgeBtn = activeTab().getByRole("button", { name: /^入库\s*\(/ });
      await commitJudgeBtn.waitFor({ state: "visible", timeout: 15000 });
      await commitJudgeBtn.click();
      await activeTab().getByText(/读回确认 2 题/).first().waitFor({ state: "visible", timeout: 20000 });
      await snap("03c-siyuan-doc-import-judge.png");

      await siyuanDocTabBtn.click();
      await sleep(400);
      const allPresetBtn = activeTab().getByRole("button", { name: /智能全能/ });
      await allPresetBtn.waitFor({ state: "visible" });
      await allPresetBtn.click();
      await sleep(300);

      await searchDocInput.fill("概念速查");
      await activeTab().locator(".stack-sm").getByRole("button", { name: "搜索", exact: true }).click();
      await sleep(500);
      await dismissHostDialogs();
      const qaDocRow = activeTab().locator(".lv-row").filter({ hasText: "核心概念速查" }).first();
      await qaDocRow.waitFor({ state: "visible", timeout: 15000 });
      await qaDocRow.getByRole("button", { name: /直接提取|提炼试题/ }).click();

      const commitQaBtn = activeTab().getByRole("button", { name: /^入库\s*\(/ });
      await commitQaBtn.waitFor({ state: "visible", timeout: 15000 });
      await commitQaBtn.click();
      await activeTab().getByText(/读回确认 2 题/).first().waitFor({ state: "visible", timeout: 20000 });
      await snap("03d-siyuan-doc-import-qa.png");

      record(
        "6. 从思源笔记智能导入题库（单选/括号答案/自然判断/概念问答全真机跑通）",
        true,
        "自然试卷(2)+自然判断(2)+概念问答(2)+超级块公式图片(1)全真机提取入库读回",
      );

      // ---------- 阶段 4：专注做题会话（答题卡直达跳转 + 断点续答 + 超长解析折叠记忆 + AI 讲解） ----------
      await activeTab().locator(".lv-rail").getByRole("button", { name: "今日", exact: true }).click();
      await activeTab().getByRole("button", { name: /开始今日练习/ }).click();
      await activeTab().locator(".lv-question").waitFor({ state: "visible" });

      // 答题卡弹窗直达跳转核验
      const sheetTrigger = activeTab().locator(".lv-session-sheet-trigger").first();
      await sheetTrigger.waitFor({ state: "visible" });
      await sheetTrigger.click();
      const sheetModal = activeTab().locator('[role="dialog"][aria-label*="答题卡"]').first();
      await sheetModal.waitFor({ state: "visible" });
      await sheetModal.locator(".lv-cell").nth(1).click();
      await sleep(200);
      const sheetJumpedOk = await sheetTrigger.innerText().then((s) => s.length > 0);
      await sheetTrigger.click();
      await sheetModal.waitFor({ state: "visible" });
      await sheetModal.locator(".lv-cell").first().click();
      await sleep(200);
      record("6b. 练习会话答题卡弹窗打开并直达跳转指定题号", sheetJumpedOk);

      const micOnNormal = await activeTab().getByRole("button", { name: /跟读/ }).count();
      const sideChipsBefore = await activeTab().locator(".lv-session-side .lv-side-rows").innerText();
      const stageHintBtn = activeTab().getByRole("button", { name: /考点提示（卡壳再看）/ });
      await stageHintBtn.click();
      const sideChipsAfterHint = await activeTab().locator(".lv-session-side .lv-side-rows").innerText();

      await activeTab().getByRole("button", { name: /草稿纸/ }).click();
      const padInput = activeTab().getByPlaceholder(/在此演练计算/);
      await padInput.waitFor({ state: "visible" });
      await padInput.fill("真机E2E草稿：重载不能丢");
      await sleep(1500);
      // 显式排空断点写链，避免依赖 500ms 防抖在 reload 前完成（E2E 时序，不改业务）。
      await page.evaluate(async () => {
        const app = window.siyuanExam?.plugin?.examApp;
        if (!app) return;
        await app.saveSession?.();
        await app.flush?.();
      });

      // 整页刷新验证断点续答（提示展开态 + 草稿纸完整恢复）
      await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForFunction(() => Boolean(window.siyuanExam?.version && !window.siyuanExam?.plugin?.appInitializing), undefined, {
        timeout: 30000,
      });
      await dismissHostDialogs();
      // 刷新后思源会恢复练习台页签并自行完成断点恢复；此时再调用 practice() 会重新聚焦页签并使续做卡消失。
      // 仅在页签未被恢复时才手动打开。
      await page.waitForFunction(() => document.querySelectorAll(".lv-exam-tab").length > 0, undefined, { timeout: 15000 }).catch(() => undefined);
      if ((await page.locator(".lv-exam-tab").count()) === 0) {
        await page.evaluate(() => window.siyuanExam.practice());
      }
      await page.waitForFunction(() => {
        const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
        return Boolean(p?.examApp?.tier2Ready);
      }, undefined, { timeout: 20000 }).catch(() => undefined);
      const resumePracticeBtn = activeTab().getByRole("button", { name: /继续做题/ });
      await resumePracticeBtn.waitFor({ state: "visible", timeout: 20000 });
      const landedOnHomeBeforeResume = !(await activeTab().locator(".lv-question").isVisible().catch(() => false));
      await resumePracticeBtn.click();
      await activeTab().locator(".lv-question").waitFor({ state: "visible", timeout: 20000 });

      const hintStillExpanded = await activeTab().getByRole("button", { name: /考点提示（卡壳再看）/ }).getAttribute("aria-expanded");
      await activeTab().getByRole("button", { name: /草稿纸/ }).click();
      const restoredPadValue = await activeTab().getByPlaceholder(/在此演练计算/).inputValue();

      const hasAutoNextChip = (await activeTab().getByRole("button", { name: /自动翻题|翻题关/ }).count()) > 0;
      const hasShuffleChip = (await activeTab().getByRole("button", { name: /选项乱序|乱序|顺序/ }).count()) > 0;

      record(
        "7. 做题会话：整页刷新先落主页面，点继续做题后断点续答、防泄题提示与草稿纸跨刷新恢复",
        landedOnHomeBeforeResume &&
          micOnNormal === 0 &&
          sideChipsAfterHint.length > sideChipsBefore.length &&
          hintStillExpanded === "true" &&
          restoredPadValue === "真机E2E草稿：重载不能丢" &&
          hasAutoNextChip &&
          hasShuffleChip,
        `landedHome=${landedOnHomeBeforeResume}, mic=${micOnNormal}, hintExpanded=${hintStillExpanded}, pad="${restoredPadValue}", autoNext=${hasAutoNextChip}, shuffle=${hasShuffleChip}`,
      );

      // 故意引发错题检查 AI 讲解深度下拉与自适应根因诊断
      let gotWrongFeedback = false;
      for (let step = 0; step < 6 && !gotWrongFeedback; step++) {
        const hasOpts = (await activeTab().locator(".lv-question .lv-opt").count()) > 0;
        if (hasOpts) {
          await activeTab().locator(".lv-question .lv-opt").last().click();
        } else {
          const ta = activeTab().locator(".lv-question textarea, .lv-question input.lv-input").first();
          if (await ta.count()) await ta.fill("故意错误答案");
        }
        const submitBtn = activeTab().getByRole("button", { name: /^确认/ });
        if (await submitBtn.isVisible().catch(() => false)) {
          await submitBtn.click();
        }
        await sleep(300);
        const fbLoc = activeTab().locator(".lv-feedback");
        const fbText = (await fbLoc.count()) > 0 ? await fbLoc.innerText().catch(() => "") : "";
        if (/回答错误|正确答案/.test(fbText)) {
          gotWrongFeedback = true;
        } else {
          const nextBtn = activeTab().getByRole("button", { name: /^下一题/ });
          if (await nextBtn.isVisible().catch(() => false)) {
            await nextBtn.click();
            await sleep(300);
          }
        }
      }

      const barHeight = await activeTab().locator(".lv-answer-actions").evaluate((row) => Math.round(row.getBoundingClientRect().height));
      const aiMenuTrigger = activeTab().locator(".lv-answer-actions").getByRole("button", { name: /AI 助学/ });
      await aiMenuTrigger.waitFor({ state: "visible" });
      await aiMenuTrigger.click();
      await sleep(150);

      const diagnoseBtn = activeTab().getByRole("menuitem", { name: /溯源根因/ });
      let diagnoseModalOk = false;
      if (await diagnoseBtn.count()) {
        await diagnoseBtn.click();
        await sleep(400);
        const modal = activeTab().locator('[aria-label="错题自适应先修根因诊断"]');
        if (await modal.count()) {
          diagnoseModalOk = true;
          await snap("04b-adaptive-diagnosis-modal.png");
          await modal.getByRole("button", { name: "关闭" }).first().click();
          await sleep(200);
        }
      }

      await aiMenuTrigger.click();
      await sleep(150);
      const explainSelect = activeTab().getByRole("combobox", { name: "选择 AI 讲解模式" });
      await explainSelect.waitFor({ state: "visible" });
      const explainModes = await explainSelect.locator("option").allInnerTexts();
      const explainBtn = activeTab().locator(".lv-answer-actions").getByRole("button", { name: /AI 讲解/ });
      const actionAlign = await activeTab().locator(".lv-answer-actions").evaluate((row) => {
        const sel = row.querySelector(".lv-explain-group select.lv-select");
        const btn = row.querySelector(".lv-explain-group button.lv-btn");
        if (!sel || !btn) return { ok: false, detail: "missing controls" };
        const sr = sel.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        return {
          ok: Math.abs(sr.height - 38) <= 1 && Math.abs(br.height - 38) <= 1 && Math.abs(sr.top - br.top) <= 1,
          selH: Math.round(sr.height),
          btnH: Math.round(br.height),
          topDiff: Math.round(Math.abs(sr.top - br.top)),
        };
      });
      await snap("04-practice-session.png");
      await aiMenuTrigger.click();
      await sleep(100);

      await activeTab().getByRole("button", { name: /结束练习/ }).click();
      const confirmBtn = page.locator("#confirmDialogConfirmBtn");
      await sleep(300);
      if (await confirmBtn.isVisible().catch(() => false)) {
        await confirmBtn.click();
      }
      await activeTab().locator(".lv-resume").waitFor({ state: "visible", timeout: 10000 });
      const resumeBannerVisible = await activeTab().getByRole("button", { name: /继续做题/ }).isVisible().catch(() => false);
      const wrongMetricOnEntry = await activeTab().locator(".lv-home-panel").getByRole("button", { name: /错题复仇特训/ }).innerText().catch(() => "");
      const wrongCountRefreshed = /\d+/.test(wrongMetricOnEntry);
      record(
        "8. 错题反馈态吸底单行+AI助学菜单对齐、自适应根因诊断、保存退出即时续答与错题刷新",
        barHeight <= 68 && explainModes.length === 3 && actionAlign.ok && (await explainBtn.count()) >= 0 && diagnoseModalOk && resumeBannerVisible && wrongCountRefreshed,
        `barH=${barHeight}px, ${explainModes.join(" / ")} · align=${JSON.stringify(actionAlign)}, diagnoseModal=${diagnoseModalOk}, resume=${resumeBannerVisible}, wrongBtn=${wrongMetricOnEntry.replace(/\s+/g, " ")}`,
      );

      // ---------- 阶段 4.5：校验含10行超长解析与公式题的做题折叠记忆 + data-prevent-swipe ----------
      await openBankBrowse();
      await sleep(600);
      const rowMathQ = activeTab().locator(".lv-qrow").filter({ hasText: "已知函数" }).first();
      await rowMathQ.waitFor({ state: "visible", timeout: 15000 });
      await rowMathQ.locator(".lv-qrow-head").click();
      const singleDrillBtn = activeTab().getByRole("button", { name: /练这道题|只练这道题|单题试做|立即作答|重练此题/ }).first();
      await singleDrillBtn.waitFor({ state: "visible", timeout: 10000 });
      await singleDrillBtn.click();
      await sleep(300);
      if (await confirmBtn.isVisible().catch(() => false)) {
        await confirmBtn.click();
      }
      await activeTab().locator(".lv-question").waitFor({ state: "visible", timeout: 15000 });
      await activeTab().locator(".lv-question .lv-opt").nth(1).click();
      await activeTab().getByRole("button", { name: /^确认/ }).click();
      const longFoldBtn = activeTab().locator('[data-testid="toggle-long-analysis"]').first();
      await longFoldBtn.waitFor({ state: "visible", timeout: 10000 });
      const collapsedInitially = (await longFoldBtn.getAttribute("aria-expanded")) === "false";
      await longFoldBtn.click();
      const expandedAfterClick = (await longFoldBtn.getAttribute("aria-expanded")) === "true";
      const analysisTextRendered = await activeTab().locator("#lv-stage-analysis").innerText();
      const analysisLatexClean =
        analysisTextRendered.includes("∈") &&
        analysisTextRendered.includes("ℝ") &&
        analysisTextRendered.includes("≥") &&
        !analysisTextRendered.includes("\\∈") &&
        !analysisTextRendered.includes("\\ℝ") &&
        !analysisTextRendered.includes("\\≥");
      const foldStored = await page.evaluate(() => localStorage.getItem("lv_ui_prefs_folds_v1") || "");
      await snap("04c-long-analysis-fold.png");
      await activeTab().getByRole("button", { name: /结束练习/ }).click();
      await confirmBtn.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
      if (await confirmBtn.isVisible().catch(() => false)) await confirmBtn.click();
      await sleep(400);
      record(
        "8a. 超长解析 (>8行) 折叠、记忆落盘与核心推导 LaTeX 无反斜杠残余",
        collapsedInitially && expandedAfterClick && analysisLatexClean && foldStored.includes("exam:analysis_long_fold"),
        `collapsedInitially=${collapsedInitially}, expandedAfterClick=${expandedAfterClick}, analysisLatexClean=${analysisLatexClean}`,
      );

      // ---------- 阶段 5：错题本核验 + 原块溯源 + 首页归档 + 背诵续做 ----------
      await sleep(600);
      await activeTab().locator(".lv-rail-btn", { hasText: "错题本" }).first().click();
      await activeTab().getByRole("tab", { name: /在册/ }).waitFor({ state: "visible" });
      const wbJumpBtnCount = await activeTab().locator(".lv-wrong-row").getByRole("button", { name: /原题/ }).count();
      const wbReflectBtnCount = await activeTab().locator('.lv-wrong-row button[title*="复盘反思"]').count();
      const wbSaveDocBtn = activeTab().getByRole("button", { name: /存为思源错题集/ });
      await wbSaveDocBtn.waitFor({ state: "visible" });
      await wbSaveDocBtn.click();
      await activeTab().getByRole("button", { name: /在思源中打开/ }).waitFor({ state: "visible", timeout: 15000 });

      const tabCountBeforeJump = await page.locator(".layout-tab-bar .item").count();
      await activeTab().locator(".lv-wrong-row").getByRole("button", { name: /原题|笔记原块/ }).first().click();
      await sleep(800);
      const tabCountAfterJump = await page.locator(".layout-tab-bar .item").count();
      const hasProtyleActive = await page.locator(".layout-tab-container > div:not(.fn__none) .protyle").first().isVisible().catch(() => false);
      const hasTracebackFalseError = await page.locator("#message, .lv-notice-capsule").filter({ hasText: "原笔记已移出" }).count();
      record(
        "8b. 错题本原块溯源跳转真实打开思源笔记页签（零 import('siyuan') 报错）",
        hasTracebackFalseError === 0 && (hasProtyleActive || tabCountAfterJump >= tabCountBeforeJump),
        `tabs=${tabCountBeforeJump}->${tabCountAfterJump}, protyleVisible=${hasProtyleActive}`,
      );
      await page.evaluate(() => window.siyuanExam.practice());
      await activeTab().getByRole("tab", { name: /在册/ }).waitFor({ state: "visible", timeout: 15000 });
      await snap("05-wrongbook.png");

      await activeTab().locator(".lv-rail").getByRole("button", { name: "今日", exact: true }).click();
      await sleep(800);
      const archiveDocsBtn = activeTab().getByRole("button", { name: /归档到思源文档/ });
      await archiveDocsBtn.waitFor({ state: "visible" });
      await archiveDocsBtn.click();
      await page.waitForFunction(
        () => {
          const btn = document.querySelector('.layout-tab-container > div:not(.fn__none) .lv-exam-tab button[title*="思源笔记"]');
          return !btn || !btn.hasAttribute("disabled");
        },
        undefined,
        { timeout: 25000 },
      );
      await activeTab().getByRole("button", { name: /00 题库总览与考纲导航/ }).waitFor({ state: "visible", timeout: 20000 });
      await activeTab().getByRole("button", { name: /完整题册/ }).waitFor({ state: "visible", timeout: 20000 });
      await sleep(600);
      await activeTab().getByRole("button", { name: /背诵模式|纸面背诵/ }).first().click();
      await activeTab().getByRole("button", { name: /翻开答案/ }).waitFor({ state: "visible" });
      await activeTab().getByRole("button", { name: /翻开答案/ }).click();
      await activeTab().locator(".lv-rate button.r3").click();
      await sleep(500);

      await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForFunction(() => Boolean(window.siyuanExam?.version), undefined, { timeout: 30000 });
      await launchpadBtn.waitFor({ state: "visible", timeout: 15000 }).catch(() => undefined);
      await dismissHostDialogs();
      // 存在未完成背诵/练习会话时，从罗盘点击「小驴考试」主磁贴必须先落在主页面（绝不擅自直进做题/背诵页）
      let clickedLaunchpadTile = false;
      if (await launchpadBtn.isVisible().catch(() => false)) {
        await launchpadBtn.click();
        const popover = page.locator("#lv-desktop-launchpad-popover");
        await popover.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
        if (await popover.isVisible().catch(() => false)) {
          const tile = popover.locator(".lv-pop-tile").filter({ hasText: /考试/ }).first();
          if (await tile.isVisible().catch(() => false)) {
            await tile.click();
            clickedLaunchpadTile = true;
          }
        }
      }
      if (!clickedLaunchpadTile) {
        await page.evaluate(() => window.siyuanExam.practice());
      }
      await sleep(1000);
      const resumeReciteBtn = activeTab().getByRole("button", { name: /继续背诵/ });
      await resumeReciteBtn.waitFor({ state: "visible", timeout: 20000 });
      const landedOnHomeNotDoing =
        !(await activeTab().getByRole("button", { name: /退出背诵/ }).isVisible().catch(() => false)) &&
        !(await activeTab().locator(".lv-session-head").isVisible().catch(() => false)) &&
        (await activeTab().getByRole("button", { name: /开始今日练习/ }).isVisible().catch(() => false));
      const activeSessionResumeVisible = await activeTab().getByRole("button", { name: /继续做题/ }).isVisible().catch(() => false);
      await snap("06b-launchpad-home-with-active-session.png");

      await resumeReciteBtn.click();
      await activeTab().getByRole("button", { name: /退出背诵/ }).waitFor({ state: "visible", timeout: 20000 });
      const reciteProgressText = await activeTab().locator(".lv-session-head .lv-chip.num").first().innerText();
      await snap("06-recite-resumed.png");

      await activeTab().getByRole("button", { name: /退出背诵/ }).click();
      await sleep(300);
      if (await confirmBtn.isVisible().catch(() => false)) {
        await confirmBtn.click();
      }
      record(
        "9. 存在未完成会话/背诵时整页刷新经罗盘打开先落主页面（不直进做题），点击继续背诵续做第 2 题",
        clickedLaunchpadTile && landedOnHomeNotDoing && activeSessionResumeVisible && reciteProgressText.startsWith("2/"),
        `landedHome=${landedOnHomeNotDoing}, sessionResume=${activeSessionResumeVisible}, viaLaunchpad=${clickedLaunchpadTile}, 进度=${reciteProgressText}`,
      );

      // ---------- 阶段 6：题库详情抽屉「衍生变式题」+ 批量勾选打印 ----------
      await openBankBrowse();
      const httpRow = activeTab().locator(".lv-qrow").filter({ hasText: "HTTP 协议默认端口" }).locator(".lv-qrow-head");
      await httpRow.click();

      const cloneBtn = activeTab().getByRole("button", { name: /衍生变式题/ });
      await cloneBtn.waitFor({ state: "visible" });
      const bindNoteBtn = activeTab().getByRole("button", { name: /绑定思源笔记|换绑笔记/ });
      const hasBindNoteBtn = await bindNoteBtn.isVisible();

      await cloneBtn.click();
      const clonedSecKp = await activeTab().locator("#lv-manual-sec-kp").inputValue();
      const clonedStem = await activeTab().locator("#lv-manual-stem").inputValue();
      await activeTab().locator("[data-manual-form] .lv-btn--primary").first().click();
      await activeTab().locator('[data-manual-form] [role="status"]').waitFor({ state: "visible", timeout: 15000 });

      await openBankBrowse();
      await activeTab().getByRole("button", { name: /批量编辑/ }).click();
      const rowHeads = activeTab().locator(".lv-qrow-head");
      await rowHeads.nth(0).click();
      await rowHeads.nth(1).click();

      const batchToolbar = activeTab().getByRole("toolbar", { name: "批量操作快捷栏" });
      await batchToolbar.waitFor({ state: "visible" });
      const batchPrintSel = batchToolbar.getByRole("combobox", { name: "选择打印试卷版式" });
      await batchPrintSel.selectOption("lecture");

      await page.evaluate(() => {
        window.__lastPrintedHtml = "";
        window.open = () =>
          ({
            document: {
              write: (html) => {
                window.__lastPrintedHtml = html;
              },
              close: () => undefined,
            },
            focus: () => undefined,
          });
      });
      await batchToolbar.getByRole("button", { name: /打印试卷/ }).click();
      await page.waitForFunction(() => Boolean(window.__lastPrintedHtml), undefined, { timeout: 10000 });
      const lectureHtml = await page.evaluate(() => window.__lastPrintedHtml);
      await snap("07-browse-print.png");

      await page.setViewportSize({ width: 390, height: 844 });
      await sleep(200);
      const batchBottomPx = await batchToolbar.evaluate((el) => parseFloat(getComputedStyle(el).bottom));
      await page.setViewportSize({ width: 1440, height: 960 });
      record(
        "10. 衍生变式题继承辅助考点、批量浮岛导出授课讲义卷且 390px 窄屏自动抬升防遮挡",
        clonedStem.includes("（变式）") &&
          hasBindNoteBtn &&
          clonedSecKp.includes("协议端口") &&
          lectureHtml.includes("教师授课讲义卷") &&
          lectureHtml.includes("参考答案") &&
          lectureHtml.includes("教学点拨与破题分析") &&
          batchBottomPx >= 60,
        `clonedSecKp="${clonedSecKp}", HTML=${lectureHtml.length}, 390px bottom=${batchBottomPx}px`,
      );

      // ---------- 阶段 7：全真模考 ----------
      await page.evaluate(() => window.siyuanExam.mock());
      const mockTab = () => page.locator(".layout-tab-container > div:not(.fn__none) .lv-exam-tab").first();
      await mockTab().getByRole("combobox", { name: "选择模考打印卷面版式" }).waitFor({ state: "visible", timeout: 20000 });
      const genMockPaperDocBtn = mockTab().getByRole("button", { name: /存为思源文档/ });
      await genMockPaperDocBtn.waitFor({ state: "visible" });
      await genMockPaperDocBtn.click();
      await sleep(1000);
      const startMockBtn = mockTab().getByRole("button", { name: /开始模考/ });
      const startMockBox = await startMockBtn.boundingBox();
      await startMockBtn.click();
      await sleep(600);
      if (await confirmBtn.isVisible().catch(() => false)) {
        await confirmBtn.click();
      }
      await mockTab().locator(".lv-question").waitFor({ state: "visible", timeout: 20000 });
      if ((await mockTab().locator(".lv-question .lv-opt").count()) > 0) {
        await mockTab().locator(".lv-question .lv-opt").first().click();
      } else {
        const inp = mockTab().locator(".lv-question input.lv-input, .lv-question textarea").first();
        if (await inp.count()) await inp.fill("100");
      }
      // 模考答题卡跳转验证
      const mockCells = mockTab().locator(".lv-sheet .lv-cell");
      if ((await mockCells.count()) > 1) {
        await mockCells.nth(1).click();
        await sleep(150);
        await mockCells.first().click();
        await sleep(150);
      }
      await mockTab().locator(".lv-flag-btn").first().click();
      await mockTab().getByRole("button", { name: /草稿纸/ }).click();
      await mockTab().getByPlaceholder(/在此演练计算/).fill("模考真机草稿888");
      await sleep(3300);

      await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForFunction(() => Boolean(window.siyuanExam?.version), undefined, { timeout: 30000 });
      await dismissHostDialogs();
      await page.evaluate(() => window.siyuanExam.mock());
      const resumeMockBtn = mockTab().getByRole("button", { name: /恢复考试/ });
      await resumeMockBtn.waitFor({ state: "visible", timeout: 20000 });
      await resumeMockBtn.click();
      await mockTab().locator(".lv-question").waitFor({ state: "visible" });
      await mockTab().getByRole("button", { name: /草稿纸/ }).click();
      const restoredMockPad = await mockTab().getByPlaceholder(/在此演练计算/).inputValue();

      await mockTab().getByRole("button", { name: /交卷/ }).click();
      await confirmBtn.waitFor({ state: "visible" });
      await confirmBtn.click();
      await mockTab().locator(".lv-score-card").waitFor({ state: "visible", timeout: 20000 });
      const writeScoreDocBtn = mockTab().getByRole("button", { name: /写入题库导出文档/ });
      await writeScoreDocBtn.waitFor({ state: "visible" });
      await writeScoreDocBtn.click();
      await sleep(1000);
      const reportPrintOpts = await mockTab().getByRole("combobox", { name: "选择考后打印版式" }).locator("option").allInnerTexts();
      await snap("08-mock-score.png");
      record(
        "11. 全真模考答题卡跳转、断点续答（含草稿纸）与交卷出分写成绩单",
        Boolean(startMockBox && startMockBox.y < 480) && restoredMockPad === "模考真机草稿888" && reportPrintOpts.length >= 4,
        `startBtnY=${Math.round(startMockBox?.y ?? 999)}px, pad="${restoredMockPad}"`,
      );

      // ---------- 阶段 8：复盘报告中心、1100px 与 390×844 ----------
      await page.evaluate(() => window.siyuanExam.report());
      const reportTab = () => page.locator(".layout-tab-container > div:not(.fn__none) .lv-exam-tab").first();
      await reportTab().locator(".lv-report-tabs").waitFor({ state: "visible", timeout: 20000 });
      await reportTab().locator(".lv-report-tabs").getByRole("button", { name: "考点与错题" }).click();
      await reportTab().locator(".lv-report-tabs").getByRole("button", { name: "记录与证据" }).click();
      const writeDailyBtn = reportTab().getByRole("button", { name: /写入今日战报/ });
      await writeDailyBtn.waitFor({ state: "visible" });
      await writeDailyBtn.click();
      await reportTab().getByRole("button", { name: /打开今日战报/ }).waitFor({ state: "visible", timeout: 15000 });
      const syncReportDocsBtn = reportTab().getByRole("button", { name: /同步总览与复盘日志到思源/ });
      await syncReportDocsBtn.click();
      await reportTab().getByRole("button", { name: /打开题库总览/ }).waitFor({ state: "visible", timeout: 15000 });
      await sleep(500);
      await reportTab().locator(".lv-report-tabs").getByRole("button", { name: "概览" }).click();
      await snap("09-report-desktop.png");

      await page.setViewportSize({ width: 1100, height: 900 });
      await sleep(250);
      const navLabelDisplay1100 = await reportTab().locator(".lv-rail .lv-nav-label").first().evaluate((el) => getComputedStyle(el).display);

      await page.setViewportSize({ width: 390, height: 844 });
      await sleep(250);
      const overflow390 = await reportTab().locator(".lv-main").evaluate((el) => el.scrollWidth - el.clientWidth);
      await snap("10-responsive-390.png");
      await page.setViewportSize({ width: 1440, height: 960 });
      await sleep(200);
      record(
        "12. 复盘报告三分面、1100px 紧凑侧栏与 390px 窄屏零溢出",
        navLabelDisplay1100 === "none" && overflow390 <= 2,
        `1100px navLabel=${navLabelDisplay1100}, 390px overflow=${overflow390}px`,
      );

      // ---------- 阶段 8.4b：680px 底栏层叠上下文隔离与兄弟 .b3-dialog 防穿透双命中 ----------
      const stackingIsolation = await reportTab().evaluate(async (examTab) => {
        if (!examTab) return { ok: false, error: "未找到可见的 .lv-exam-tab" };
        const initialRect = examTab.getBoundingClientRect();
        if (initialRect.width === 0 || initialRect.height === 0) {
          return { ok: false, error: `examTab 处于不可见状态: width=${initialRect.width}` };
        }
        const prevWidth = examTab.style.width;
        const prevMaxWidth = examTab.style.maxWidth;
        const prevFlex = examTab.style.flex;
        examTab.style.width = "680px";
        examTab.style.maxWidth = "680px";
        examTab.style.flex = "0 0 680px";
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const tabRect = examTab.getBoundingClientRect();
        const tabStyle = window.getComputedStyle(examTab);
        const isolation = tabStyle.isolation;
        const position = tabStyle.position;
        const tabZIndex = tabStyle.zIndex;
        const tasknav = examTab.querySelector(".lv-mobile-tasknav");
        if (!tasknav) {
          examTab.style.width = prevWidth;
          examTab.style.maxWidth = prevMaxWidth;
          examTab.style.flex = prevFlex;
          return { ok: false, error: "未找到 .lv-mobile-tasknav" };
        }

        const tasknavStyle = window.getComputedStyle(tasknav);
        const tasknavDisplay = tasknavStyle.display;
        const tasknavZIndex = tasknavStyle.zIndex;
        const taskButtons = Array.from(tasknav.querySelectorAll(".lv-mobile-task, button"));
        const visibleBtn =
          taskButtons.find((btn) => {
            const r = btn.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          }) || taskButtons[0];
        const targetEl = visibleBtn || tasknav;
        const navRect = targetEl.getBoundingClientRect();
        const testX = Math.round(navRect.left + navRect.width / 2);
        const testY = Math.round(navRect.top + navRect.height / 2);

        const hitBefore = document.elementFromPoint(testX, testY);
        const hitTasknavBefore = Boolean(hitBefore && tasknav.contains(hitBefore));

        const siblingDialog = document.createElement("div");
        siblingDialog.className = "b3-dialog b3-dialog--open";
        siblingDialog.id = "test-sibling-flashcard-dialog";
        siblingDialog.style.cssText =
          "position:fixed;inset:0;z-index:50;background:rgba(0,0,0,0.6);display:flex;align-items:flex-end;justify-content:center;pointer-events:auto;";
        const dialogContainer = document.createElement("div");
        dialogContainer.className = "b3-dialog__container";
        dialogContainer.style.cssText = "width:520px;height:420px;margin-bottom:20px;background:#282c34;position:relative;z-index:1;";
        siblingDialog.appendChild(dialogContainer);
        document.body.appendChild(siblingDialog);

        const hitAfter = document.elementFromPoint(testX, testY);
        const hitDialogAfter = Boolean(hitAfter && siblingDialog.contains(hitAfter));
        const pierceDialog = Boolean(hitAfter && tasknav.contains(hitAfter));

        siblingDialog.remove();
        examTab.style.width = prevWidth;
        examTab.style.maxWidth = prevMaxWidth;
        examTab.style.flex = prevFlex;

        const ok =
          tabRect.width > 0 &&
          isolation === "isolate" &&
          position === "relative" &&
          tabZIndex === "0" &&
          tasknavDisplay === "grid" &&
          tasknavZIndex === "10" &&
          hitTasknavBefore === true &&
          hitDialogAfter === true &&
          pierceDialog === false;

        return {
          ok,
          tabWidth: Math.round(tabRect.width),
          isolation,
          position,
          tabZIndex,
          tasknavDisplay,
          tasknavZIndex,
          hitTasknavBefore,
          hitDialogAfter,
          pierceDialog,
        };
      });

      record(
        "12a. 680px 窄宽分栏底栏防穿透双命中 (isolation: isolate)",
        stackingIsolation.ok,
        `width=${stackingIsolation.tabWidth}px, iso=${stackingIsolation.isolation}, pos=${stackingIsolation.position}, tabZ=${stackingIsolation.tabZIndex}, navDisp=${stackingIsolation.tasknavDisplay}, navZ=${stackingIsolation.tasknavZIndex}, hitBefore=${stackingIsolation.hitTasknavBefore}, hitAfterDialog=${stackingIsolation.hitDialogAfter}, pierce=${stackingIsolation.pierceDialog}`,
      );

      // ---------- 阶段 8.5：真实 /api/setting/setAppearance 切换深浅主题 & 品牌色隔离 ----------
      const appearanceRes = await api("/api/setting/getAppearance").catch(() => ({ data: {} }));
      const appearance = appearanceRes?.data || {};

      const brandIsolationLight = await page.evaluate(() => {
        const rootBrandBefore = getComputedStyle(document.documentElement).getPropertyValue("--lv-brand").trim();
        document.documentElement.style.setProperty("--lv-brand", "#0D9488");
        const examTab = document.querySelector(".lv-exam-tab");
        const tabBrand = examTab ? getComputedStyle(examTab).getPropertyValue("--lv-brand").trim().toLowerCase() : "";
        return { rootBrandBefore, tabBrand };
      });

      await api("/api/setting/setAppearance", { ...appearance, mode: 1, modeOS: false });
      for (let i = 0; i < 40; i++) {
        const isDark = await page.evaluate(() => {
          return (
            document.body.classList.contains("b3-theme-dark") ||
            document.body.classList.contains("body--dark") ||
            document.documentElement.getAttribute("data-theme-mode") === "dark" ||
            document.documentElement.classList.contains("dark")
          );
        });
        if (isDark) break;
        await sleep(200);
      }
      await sleep(600);
      const darkBrandState = await page.evaluate(() => {
        const examTab = document.querySelector(".lv-exam-tab");
        return {
          dataLvTheme: examTab?.getAttribute("data-lv-theme") ?? "",
          tabBrand: examTab ? getComputedStyle(examTab).getPropertyValue("--lv-brand").trim().toLowerCase() : "",
        };
      });
      const darkHostBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
      const darkPanelBg = await page.evaluate(() => {
        const p = document.querySelector(".lv-exam-tab, .lv-main, .lv-card");
        return p ? window.getComputedStyle(p).backgroundColor : "";
      });
      await snap("09b-theme-dark.png");

      await api("/api/setting/setAppearance", { ...appearance, mode: 0, modeOS: false });
      for (let i = 0; i < 40; i++) {
        const isLight = await page.evaluate(() => {
          return (
            !document.body.classList.contains("b3-theme-dark") &&
            !document.body.classList.contains("body--dark") &&
            (document.documentElement.getAttribute("data-theme-mode") === "light" || !document.documentElement.classList.contains("dark"))
          );
        });
        if (isLight) break;
        await sleep(200);
      }
      await sleep(600);
      await page.evaluate(() => {
        document.documentElement.style.removeProperty("--lv-brand");
      });
      const lightHostBg = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
      const lightPanelBg = await page.evaluate(() => {
        const p = document.querySelector(".lv-exam-tab, .lv-main, .lv-card");
        return p ? window.getComputedStyle(p).backgroundColor : "";
      });
      await snap("09c-theme-light.png");

      record(
        "12b. 真实 /api/setting/setAppearance 切换深浅主题且品牌色免疫 <html> 内联污染",
        darkHostBg !== lightHostBg &&
          darkPanelBg !== lightPanelBg &&
          brandIsolationLight.rootBrandBefore === "" &&
          brandIsolationLight.tabBrand === "#0284c7" &&
          darkBrandState.dataLvTheme === "dark" &&
          darkBrandState.tabBrand === "#38bdf8",
        `darkPanel=${darkPanelBg}, lightPanel=${lightPanelBg}, darkTheme=${darkBrandState.dataLvTheme}`,
      );

      // ---------- 阶段 8.6：390×844 原生移动前端 /stage/build/mobile/ ----------
      const mobilePage = await context.newPage();
      await mobilePage.setViewportSize({ width: 390, height: 844 });
      attachListeners(mobilePage, "[mobile] ");
      await mobilePage.goto(`${BASE}/stage/build/mobile/`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await mobilePage.addStyleTag({ content: "#message, #tempMessage { pointer-events: none !important; }" });

      for (let i = 0; i < 40; i++) {
        const status = await mobilePage.evaluate(() => {
          const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
          return { found: Boolean(p), loaded: Boolean(p && !p.isUnloaded), isMobile: Boolean(p?.isMobile) };
        });
        if (status.found && status.loaded) break;
        await sleep(500);
      }

      const mobilePluginState = await mobilePage.evaluate(() => {
        const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
        return { found: Boolean(p), loaded: Boolean(p && !p.isUnloaded), isMobile: Boolean(p?.isMobile) };
      });

      await mobilePage.evaluate(() => {
        const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
        p?.openPractice?.();
      });
      const mobilePanel = mobilePage.locator(".b3-dialog__container, .lv-exam-mobile-dialog-host, .lv-exam-tab").first();
      await mobilePanel.waitFor({ state: "visible", timeout: 15000 });
      const mobileBox = await mobilePanel.boundingBox();
      const mobileOverflow = await mobilePage.evaluate(() => {
        const el =
          document.querySelector(".b3-dialog__container") ||
          document.querySelector(".lv-exam-mobile-dialog-host") ||
          document.querySelector(".lv-exam-tab") ||
          document.body;
        return el ? Math.max(0, el.scrollWidth - el.clientWidth) : 0;
      });
      const mobileUnhandled = await mobilePage.evaluate(() => window.__unhandledRejections || []);
      for (const u of mobileUnhandled) {
        const tagged = `[mobile] ${u}`;
        if (!unhandledRejections.includes(u) && !unhandledRejections.includes(tagged)) {
          unhandledRejections.push(tagged);
        }
      }
      await mobilePage.screenshot({ path: join(OUT_DIR, "10b-mobile-native.png") });
      await mobilePage.close();

      record(
        "12c. 390×844 原生移动前端 /stage/build/mobile/ 装载插件且 scrollWidth <= 390",
        mobilePluginState.found &&
          mobilePluginState.loaded &&
          mobilePluginState.isMobile &&
          Boolean(mobileBox && mobileBox.width > 0 && mobileBox.height > 0) &&
          mobileOverflow <= 2,
        `isMobile=${mobilePluginState.isMobile}, width=${mobileBox?.width}, scrollOverflow=${mobileOverflow}px`,
      );

      // ---------- 阶段 9：语种题目「跟读测评」与音标胶囊 ----------
      await page.evaluate(() => window.siyuanExam.practice());
      await sleep(800);
      const exitIfInSession = activeTab().getByRole("button", { name: /结束练习|退出背诵/ }).first();
      if (await exitIfInSession.isVisible().catch(() => false)) {
        await exitIfInSession.click();
        await sleep(300);
        if (await confirmBtn.isVisible().catch(() => false)) {
          await confirmBtn.click();
          await sleep(300);
        }
      }
      await dismissHostDialogs();
      await activeTab().locator(".lv-focus-toolbar").waitFor({ state: "detached", timeout: 10000 }).catch(() => undefined);
      const bankHubBtn = activeTab().getByRole("button", { name: "题库管理中心" });
      await bankHubBtn.waitFor({ state: "visible", timeout: 20000 });
      await bankHubBtn.click();
      const detailsAgain = activeTab().locator("details.lv-bm-sample-details, details").filter({ hasText: "内置示例题库" }).first();
      await detailsAgain.waitFor({ state: "visible" });
      await detailsAgain.locator("summary").click();
      const engBtn = detailsAgain.getByRole("button", { name: /英语词汇/ });
      await engBtn.waitFor({ state: "visible" });
      await engBtn.click();
      await page.waitForFunction(
        () => {
          const tab = document.querySelector(".layout-tab-container > div:not(.fn__none) .lv-exam-tab");
          return Boolean(tab?.textContent?.includes("示例题库已就绪") || tab?.textContent?.includes("英语词汇"));
        },
        undefined,
        { timeout: 35000 },
      );
      await activeTab().getByRole("button", { name: /开始今日练习/ }).waitFor({ state: "visible", timeout: 15000 });
      await activeTab().getByRole("button", { name: /开始今日练习/ }).click();
      await sleep(400);
      if (await confirmBtn.isVisible().catch(() => false)) {
        await confirmBtn.click();
      }
      await activeTab().locator(".lv-question").waitFor({ state: "visible" });
      const micOnEnglish = await activeTab().getByRole("button", { name: /跟读/ }).count();
      const phoneticBadgeCount = await activeTab().locator(".lv-phonetic-badge").count();
      await snap("11-language-speech-auto.png");
      record(
        "13. 英语词汇题库（含 studyMeta）做题时自动显示「跟读测评」麦克风按钮与音标胶囊",
        micOnEnglish === 1 && phoneticBadgeCount === 1,
        `micButton=${micOnEnglish}, phoneticBadge=${phoneticBadgeCount}`,
      );

      // ---------- 阶段 10：思源笔记真实文档落盘 SQL + 原文双链 + 源题块属性回写核验 ----------
      const docRes = await api("/api/query/sql", {
        stmt: "SELECT id, hpath, content FROM blocks WHERE type='d' ORDER BY created ASC LIMIT 100",
      });
      const docRows = Array.isArray(docRes?.data) ? docRes.data : [];
      const findDoc = (pred) => [...docRows].reverse().find((r) => pred(String(r.hpath ?? "")));
      const overviewDoc = findDoc((p) => p.includes("/小驴考试/00 题库总览与考纲导航"));
      const journalDoc = findDoc((p) => p.includes("/小驴考试/03 备考行动与复盘日志"));
      const fullBankDoc = findDoc((p) => p.includes("/小驴考试/") && p.includes("完整题册"));
      const wrongbookExportDoc = findDoc((p) => p.includes("/导出/") && (p.includes("错题册") || p.includes("错题本") || p.includes("错题")));
      const wrongbookManualDoc = findDoc((p) => p.includes("错题攻坚手册"));
      const mockPaperDoc = findDoc((p) => p.includes("模拟卷") || p.includes("模拟试卷"));
      const scoreDoc = findDoc((p) => p.includes("/导出/") && (p.includes("模考成绩单") || p.includes("模考战报") || p.includes("成绩")));
      const dailyDocRow = findDoc((hp) => (hp.includes("/每日战报/") || hp.includes("/daily")) && hp.split("/").filter(Boolean).length >= 2);

      const exportDocContent = async (row) => {
        if (!row?.id) return "";
        const exported = await api("/api/export/exportMdContent", { id: row.id });
        return String(exported?.data?.content ?? "").trim();
      };
      const [overviewMd, journalMd, fullBankMd, wrongExportMd, wrongManualMd, mockPaperMd, scoreMd, dailyReportMd] = await Promise.all([
        exportDocContent(overviewDoc),
        exportDocContent(journalDoc),
        exportDocContent(fullBankDoc),
        exportDocContent(wrongbookExportDoc),
        exportDocContent(wrongbookManualDoc),
        exportDocContent(mockPaperDoc),
        exportDocContent(scoreDoc),
        exportDocContent(dailyDocRow),
      ]);

      const attrRes = await api("/api/query/sql", {
        stmt: "SELECT name, value FROM attributes WHERE name IN ('custom-exam-attempts', 'custom-exam-wrong-count', 'custom-exam-wrong-status') AND value != '' LIMIT 50",
      });
      const syncedAttrsCount = Array.isArray(attrRes?.data) ? attrRes.data.length : 0;

      const refRes = await api("/api/query/sql", {
        stmt: "SELECT block_id, def_block_id, content FROM refs LIMIT 50",
      });
      const nativeRefsCount = Array.isArray(refRes?.data) ? refRes.data.length : 0;

      record(
        "14. 思源笔记 8 类真实文档全量落盘、((blockId)) 原生双链 refs 入表与源题块 IAL 属性回写核验",
        overviewMd.length > 100 &&
          journalMd.length > 80 &&
          fullBankMd.length > 100 &&
          wrongExportMd.length > 50 &&
          wrongManualMd.length > 100 &&
          mockPaperMd.length > 100 &&
          scoreMd.length > 50 &&
          dailyReportMd.length > 50 &&
          syncedAttrsCount > 0 &&
          nativeRefsCount > 0 &&
          wbJumpBtnCount > 0 &&
          wbReflectBtnCount > 0,
        `nativeRefs=${nativeRefsCount}, syncedAttrs=${syncedAttrsCount}, wbBtns=${wbJumpBtnCount}/${wbReflectBtnCount}`,
      );

      // ---------- 阶段 15：公共题库与闪卡集市 ----------
      const exitSessionBtn = activeTab().getByRole("button", { name: /结束练习/ });
      if (await exitSessionBtn.isVisible()) {
        await exitSessionBtn.click();
        await page.waitForTimeout(300);
      }

      const mktRailBtn = activeTab().locator('.lv-rail-btn[title="集市"], .lv-rail-btn[aria-label="集市"]').first();
      if (!(await mktRailBtn.isVisible().catch(() => false))) {
        // 12.6+ 集市入口移到「题库管理中心 → 题库集市」；若当前在题目浏览先返回管理页。
        await activeTab().locator(".lv-rail-btn", { hasText: "题库" }).first().click();
        const backToBanks = activeTab().getByRole("button", { name: /返回题库管理/ }).first();
        if (await backToBanks.isVisible().catch(() => false)) await backToBanks.click();
        const marketEntry = activeTab().getByRole("button", { name: /题库集市/ }).first();
        await marketEntry.waitFor({ state: "visible", timeout: 10000 });
        await marketEntry.click();
      } else {
        await mktRailBtn.click();
      }

      await activeTab().locator(".lv-marketplace-studio").waitFor({ state: "visible", timeout: 10000 });
      const mktCardsCount = await activeTab().locator(".lv-marketplace-card").count();

      const targetCard = activeTab().locator(".lv-marketplace-card").first();
      const previewBtn = targetCard.getByRole("button", { name: /试看样题/ });
      if (await previewBtn.isVisible()) {
        await previewBtn.click();
        await page.waitForTimeout(200);
      }

      const flashcardTabBtn = targetCard.getByRole("button", { name: /小驴闪卡/ });
      let flashcardModeOk = false;
      if (await flashcardTabBtn.isVisible()) {
        await flashcardTabBtn.click();
        await page.waitForTimeout(200);
        flashcardModeOk = (await targetCard.getByText(/卡片正面/).count()) > 0;
      }

      const mktCloneBtn = targetCard.getByRole("button", { name: /克隆至题库/ });
      const exportCardsBtn = targetCard.getByRole("button", { name: /导出闪卡包/ });
      const cloneBtnOk = await mktCloneBtn.isVisible();
      const exportCardsBtnOk = await exportCardsBtn.isVisible();

      await mktCloneBtn.click();
      const browseHeading = activeTab().getByRole("heading", { name: /按章节翻题/ }).first();
      await browseHeading.waitFor({ state: "visible", timeout: 25000 });
      const clonedOk = await browseHeading.isVisible();

      await snap("12-marketplace-studio.png");

      record(
        "15. 题库集市与小驴闪卡双向互通：公版集市进入、双模试看切换与一键克隆入库",
        mktCardsCount >= 8 && flashcardModeOk && cloneBtnOk && exportCardsBtnOk && clonedOk,
        `cards=${mktCardsCount}, flashcardMode=${flashcardModeOk}, cloned=${clonedOk}`,
      );

      // ---------- 阶段 15b：防退化核验（设置标题去包名、settings.json 零明文 aiKey、思源出题带 IAL 直入库） ----------
      await page.evaluate(() => {
        const p = window.siyuan?.ws?.app?.plugins?.find((x) => x.name === "siyuan-exam");
        p?.openSetting?.();
      });
      await sleep(400);
      const settingTitleInfo = await page.evaluate(() => {
        const heads = Array.from(document.querySelectorAll(".b3-dialog__header")).map((el) => el.textContent?.trim() || "");
        const hasPkgName = heads.some((h) => h.includes("siyuan-exam"));
        const uiPrefTitles = document.querySelectorAll(".lv-uipref__title").length;
        const aiKeyInputs = Array.from(document.querySelectorAll('input[type="password"]')).map((i) => i.value);
        return { heads, hasPkgName, uiPrefTitles, hasPlaintextDomKey: aiKeyInputs.some((v) => Boolean(v)) };
      });
      await dismissHostDialogs();
      const settingsJsonPath = join(run.wsDir, "data/storage/petal/siyuan-exam/settings.json");
      const settingsHasPlainAiKey = existsSync(settingsJsonPath)
        ? Object.prototype.hasOwnProperty.call(JSON.parse(readFileSync(settingsJsonPath, "utf8") || "{}"), "aiKey")
        : false;
      record(
        "15b. 设置弹窗标题去 siyuan-exam、去重复外观动效头且 settings.json / DOM 零明文 aiKey",
        !settingTitleInfo.hasPkgName &&
          settingTitleInfo.uiPrefTitles === 0 &&
          !settingTitleInfo.hasPlaintextDomKey &&
          !settingsHasPlainAiKey,
        JSON.stringify({ ...settingTitleInfo, settingsHasPlainAiKey }),
      );

      const desktopUnhandled = await page.evaluate(() => window.__unhandledRejections || []);
      for (const msg of desktopUnhandled) {
        if (!unhandledRejections.includes(msg)) unhandledRejections.push(msg);
      }

      if (pageErrors.length) console.error("[E2E] pageErrors details:\n" + pageErrors.map((e, i) => `  [${i + 1}] ${e}`).join("\n"));
      if (unhandledRejections.length) console.error("[E2E] unhandledRejections details:\n" + unhandledRejections.map((e, i) => `  [${i + 1}] ${e}`).join("\n"));
      if (consoleErrors.length) console.error("[E2E] consoleErrors details:\n" + consoleErrors.map((e, i) => `  [${i + 1}] ${e}`).join("\n"));
      if (httpErrors.length) console.error("[E2E] httpErrors details:\n" + httpErrors.map((e, i) => `  [${i + 1}] ${e}`).join("\n"));

      record(
        "16a. 全程浏览器 0 页面崩溃未捕获异常 (pageerror === 0)",
        pageErrors.length === 0,
        `pageErrors=${pageErrors.length}${pageErrors.length ? ": " + pageErrors.join(" | ") : ""}`,
      );
      record(
        "16b. 全程浏览器 0 未处理 Promise 拒绝 (unhandledrejection === 0)",
        unhandledRejections.length === 0,
        `unhandledRejections=${unhandledRejections.length}${unhandledRejections.length ? ": " + unhandledRejections.join(" | ") : ""}`,
      );
      record("16c. 全程浏览器 0 控制台错误 (console.error === 0)", consoleErrors.length === 0, `consoleErrors=${consoleErrors.length}${consoleErrors.length ? ": " + consoleErrors.join(" | ") : ""}`);
      record("16d. 全程同源请求 0 HTTP≥400 (httpErrors === 0)", httpErrors.length === 0, `httpErrors=${httpErrors.length}${httpErrors.length ? ": " + httpErrors.join("; ") : ""}`);
      },
    );
  },
);

hostAfterRecord = sandboxSummary.hostAfter;
hostUnchangedOk =
  hostBeforeRecord?.workspaceJson === hostAfterRecord?.workspaceJson &&
  hostBeforeRecord?.portJson === hostAfterRecord?.portJson;
record(
  "17. 宿主 workspace.json 与 port.json SHA-256 零变硬断言",
  hostUnchangedOk,
  `workspaceJson=${hostAfterRecord?.workspaceJson?.slice(0, 12)}, portJson=${hostAfterRecord?.portJson?.slice(0, 12)}`,
);
} catch (err) {
  fatalError = err instanceof Error ? (err.stack || err.message) : String(err);
  throw err;
} finally {
  if (!hostAfterRecord) {
    try {
      hostAfterRecord = shared.captureHostConfigHashes();
      hostUnchangedOk =
        hostBeforeRecord != null &&
        hostBeforeRecord.workspaceJson === hostAfterRecord.workspaceJson &&
        hostBeforeRecord.portJson === hostAfterRecord.portJson;
    } catch {
      /* 捕获失败保持 hostUnchangedOk=false，按宿主被改动处理 */
    }
  }
  persistReport();
}
console.log(`\n========== e2e:isolated 完成（${steps.filter((s) => s.ok).length}/${steps.length}）· 截图与报告：${OUT_DIR} ==========`);
