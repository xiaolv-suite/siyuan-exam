// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("siyuan", () => ({
  Setting: class {
    addItem() {}
    open() {}
  },
  showMessage: vi.fn(),
  getFrontend: () => "desktop",
}));

import { questionFromBlock, ialOf } from "../src/core/blockTemplate";
import { renderInlineText } from "../src/libs/sanitize";
import { PendingMediaRegistry, resolvePendingMediaForCommit } from "../src/core/pendingMedia";

describe("Neon 单仓走查 4P1 + 5P2 修复回归护栏", () => {
  it("P1-1: questionFromBlock 从 SQL attributes 读回多行 exam-analysis/exam-expansion 时正确反转义 \\n 并保护 LaTeX \\neq", () => {
    const restoredFromSql = questionFromBlock({
      attrs: {
        "custom-exam-id": "q-sql-1",
        "custom-exam-type": "single",
        "custom-exam-answer": "A",
        "custom-exam-analysis": "如图极小值在原点，且 $x \\\\neq 0$。\\n![配图](assets/q1.png)\\n🔴 解析第二行",
        "custom-exam-expansion": "口诀第一行\\n秒杀第二行 &quot;重点&quot;",
      },
      text: "如图所示，求极小值点。\n- A. x=0\n- B. x=1",
      unescapeTextAttrs: true,
    });

    expect(restoredFromSql).not.toBeNull();
    expect(restoredFromSql!.analysis).toBe("如图极小值在原点，且 $x \\neq 0$。\n![配图](assets/q1.png)\n🔴 解析第二行");
    expect(restoredFromSql!.analysis).not.toContain("\\n![配图]");
    expect(restoredFromSql!.expansion).toBe('口诀第一行\n秒杀第二行 "重点"');

    // 未传 unescapeTextAttrs 时 fallback 亦还原非 LaTeX 换行并保护 \\neq
    const fallbackRestored = questionFromBlock({
      attrs: {
        "custom-exam-id": "q-sql-2",
        "custom-exam-type": "single",
        "custom-exam-answer": "A",
        "custom-exam-analysis": "如图极小值在原点，且 $x \\neq 0$。\\n![配图](assets/q1.png)",
      },
      text: "题干内容\n- A. 1\n- B. 2",
    });
    expect(fallbackRestored!.analysis).toContain("\n![配图](assets/q1.png)");
    expect(fallbackRestored!.analysis).toContain("\\neq 0");

    // 确认 ialOf 生成的转义经 SQL 存储模式往返一致
    const ial = ialOf({
      id: "q-rt",
      type: "single",
      stem: "S",
      options: ["1", "2"],
      answer: "A",
      analysis: "第一行\n![图](assets/a.png)",
      score: 1,
      origin: "manual",
      hash: "h",
    });
    expect(ial).toContain('custom-exam-analysis="第一行\\n![图](assets/a.png)"');
  });

  it("P1-2: renderInlineText 安全渲染选项中的 Markdown 图片并拦截 javascript: 链接", () => {
    const html = renderInlineText("选项图 ![图A](assets/opt-a.png) 与公式 $x^2$");
    expect(html).toContain("<img");
    expect(html).toContain('src="assets/opt-a.png"');
    expect(html).toContain("lv-math-expr");

    const xss = renderInlineText("恶意 ![x](javascript:alert(1))");
    expect(xss.toLowerCase()).not.toContain("javascript:");
  });

  it("P1-2 / P1-3 / P2-3 / P2-4 / P2-5: 组件与脚本静态契约回归核验", () => {
    const root = resolve(__dirname, "..");
    const peekSrc = readFileSync(resolve(root, "src/ui/practice/QuestionPeekDrawer.svelte"), "utf8");
    const browseSrc = readFileSync(resolve(root, "src/ui/practice/BrowseStudioView.svelte"), "utf8");
    const sessionSrc = readFileSync(resolve(root, "src/ui/practice/PracticeSessionView.svelte"), "utf8");
    const reportSrc = readFileSync(resolve(root, "src/ui/report/ReportTab.svelte"), "utf8");
    const settingUtilsSrc = readFileSync(resolve(root, "src/libs/setting-utils.ts"), "utf8");
    const bankMgrSrc = readFileSync(resolve(root, "src/ui/practice/BankManagerView.svelte"), "utf8");
    const wrongbookSrc = readFileSync(resolve(root, "src/ui/practice/WrongbookStudioView.svelte"), "utf8");
    const tabRegSrc = readFileSync(resolve(root, "src/bootstrap/tabRegistrars.ts"), "utf8");
    const siyuanStudioSrc = readFileSync(resolve(root, "src/ui/practice/SiyuanStudioView.svelte"), "utf8");
    const variantModalSrc = readFileSync(resolve(root, "src/ui/practice/VariantDrillModal.svelte"), "utf8");
    const e2eSrc = readFileSync(resolve(root, "scripts/e2e-isolated.mjs"), "utf8");

    // P1-2: 详情抽屉与浏览列表及盲练解析全部走富文本渲染
    expect(peekSrc).toContain("sanitizeRichHtml(renderMathAndDiagramsInText(q.stem))");
    expect(peekSrc).toContain("sanitizeRichHtml(renderMathAndDiagramsInText(q.analysis))");
    expect(peekSrc).toContain("renderInlineText(opt)");
    expect(browseSrc).toContain("sanitizeRichHtml(renderMathAndDiagramsInText(q.stem))");
    expect(sessionSrc).toContain("sanitizeRichHtml(renderMathAndDiagramsInText(q.analysis))");

    // P1-3: ReportTab 顶栏解除未限宽压缩，隐藏标签且保持窄屏防撞
    expect(reportSrc).toContain("lv-topbar-btn-label");
    expect(reportSrc).toContain("overflow: hidden");

    // P1-4: setting-utils 兼容 SiYuan 3.8.12 .config-name
    expect(settingUtilsSrc).toContain(".config-name");

    // P2-1: e2e-isolated 更新为新示例库抽屉文案
    expect(e2eSrc).toContain("内置示例题库");
    expect(e2eSrc).not.toContain("更多场景示例题库");

    // P2-3: 材料母题不显示遮挡自测答案与单题刷题按钮；BankManager 展开提示动态切换；Wrongbook 所有非空桶均提供盲练
    expect(peekSrc).toContain('q.type !== "material"');
    expect(bankMgrSrc).toContain('sampleDetailsOpen ? "收起 ▴" : "展开 ▾"');
    expect(wrongbookSrc).toContain("{#if b.items.length > 0}");

    // P2-4: 零 transition: all
    expect(siyuanStudioSrc).not.toMatch(/transition\s*:\s*all\b/);
    expect(variantModalSrc).not.toMatch(/transition\s*:\s*all\b/);

    // P2-5: tabRegistrars init/update 捕获异步异常
    expect(tabRegSrc).toContain("mountTabDom(custom || this).catch");
    expect(tabRegSrc).toContain("mountTabDom(this).catch");
  });

  it("P2-2: resolvePendingMediaForCommit 在上传失败时上报 failedCount > 0，供调用方阻断写入死链", async () => {
    const reg = new PendingMediaRegistry();
    const url = reg.registerBytes(new Uint8Array([1, 2, 3]), "fail.png", "image/png");
    const q = {
      id: "q-fail",
      type: "judge" as const,
      stem: `如图 ![fail](${url})`,
      options: [],
      answer: "对",
      score: 1,
      origin: "imported" as const,
      hash: "hf",
    };
    const res = await resolvePendingMediaForCommit([q], reg, async () => {
      throw new Error("upload failed");
    });
    expect(res.failedCount).toBe(1);
    expect(res.uploadedCount).toBe(0);
  });

  it("P1-4 DOM 实测: setting-utils 分组装饰器在 .config-name 结构下生成 .lv-exam-setting-group 胶囊", async () => {
    const { SettingUtils } = await import("../src/libs/setting-utils");

    // 直接构造 SiYuan 3.8.12 设置行 DOM 并调用 decorateSettingGroup
    const label = document.createElement("label");
    label.className = "b3-label";
    label.innerHTML = `<div class="fn__block"><div class="config-name">[考期与目标] 考试日期</div><div class="b3-label__text">YYYY-MM-DD</div><input class="b3-text-field" /></div>`;
    document.body.appendChild(label);
    const inputEl = label.querySelector("input")!;

    const utils = new SettingUtils({
      plugin: { name: "siyuan-exam", loadData: async () => ({}), saveData: async () => {} } as any,
    });
    (utils as any).decorateSettingGroup(inputEl, { title: "[考期与目标] 考试日期", key: "examDate" });

    await new Promise((r) => setTimeout(r, 30));
    const badge = label.querySelector(".lv-exam-setting-group");
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe("考期与目标");
    expect(label.querySelector(".config-name")?.textContent).not.toContain("[考期与目标]");
  });
});
