// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  extractRowBlockQuestions,
  parseMarkdownTableToQuestions,
  parseQuestionsFromSiyuanDoc,
  parseSingleNaturalQuestion,
} from "../src/core/siyuanDocImporter";
import { questionFromBlock, questionToMarkdown, parseIal, makeQuestion } from "../src/core/blockTemplate";
import { parseOcrQuestionText } from "../src/core/ocr";
import { renderMathInText } from "../src/core/math";
import { sanitizeRichHtml } from "../src/libs/sanitize";
import {
  LV_UI_FOLDS_KEY,
  LV_UI_FOLDS_MAX_ENTRIES,
  getUiFoldPref,
  setUiFoldPref,
  isLongAnalysisText,
  previewLongAnalysisText,
} from "../src/core/uiFoldPrefs";

describe("Pilot 2 王牌核心：出题 6 题型/{{{row/图片公式无损解析 & 做题折叠防滑护栏", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("1. parseQuestionsFromSiyuanDoc 无损提取 {{{row 6 题型（单选/多选/判断/填空/简答/材料），保留图片与公式", async () => {
    const typesToTest = [
      makeQuestion({
        type: "single",
        stem: "已知 $f(x) = x^2 + 1$ 且参考图 ![抛物线](assets/parabola.png)，下列正确的是？",
        options: ["$f(0)=0$", "$f(x)\\ge 1$", "奇函数", "单调递减"],
        answer: "B",
        analysis: "第1行分析\n第2行：$x^2 \\ge 0$",
      }),
      makeQuestion({
        type: "multiple",
        stem: "多选：以下属于奇函数的是？（含图 ![奇函数](assets/odd.png)）",
        options: ["$y=x$", "$y=x^3$", "$y=\\sin x$", "$y=x^2$"],
        answer: "ABC",
        analysis: "满足 $f(-x) = -f(x)$。",
      }),
      makeQuestion({
        type: "judge",
        stem: "判断：函数 $g(x) = |x|$ 在 $x=0$ 处连续但不可导。",
        options: [],
        answer: "对",
      }),
      makeQuestion({
        type: "fill",
        stem: "极限 $\\lim_{x \\to 0} \\frac{\\sin x}{x} =$ ____ 。",
        options: [],
        answer: "1",
      }),
      makeQuestion({
        type: "short",
        stem: "简述拉格朗日中值定理的条件与结论。",
        options: [],
        answer: "闭区间连续、开区间可导，则存在 $\\xi \\in (a,b)$ 使 $f'(\\xi)=\\frac{f(b)-f(a)}{b-a}$。",
      }),
      makeQuestion({
        type: "material",
        stem: "阅读下列材料并回答问题：![实验装置](assets/lab.png)\n实验测得函数关系 $y = 2x + 3$。",
        options: [],
        answer: "",
      }),
    ];

    const markdown = typesToTest.map((q) => questionToMarkdown(q)).join("\n\n");
    const docMeta = { docId: "doc-row-6types", title: "六题型测试文档", hpath: "/数学/六题型" };

    const { questions: extractedRow } = extractRowBlockQuestions(markdown, docMeta);
    expect(extractedRow).toHaveLength(6);
    expect(extractedRow.map((q) => q.type)).toEqual(["single", "multiple", "judge", "fill", "short", "material"]);
    expect(extractedRow[0].stem).toContain("$f(x) = x^2 + 1$");
    expect(extractedRow[0].stem).toContain("![抛物线](assets/parabola.png)");
    expect(extractedRow[0].options).toHaveLength(4);
    expect(extractedRow[1].answer).toBe("ABC");
    expect(extractedRow[5].stem).toContain("![实验装置](assets/lab.png)");

    const report = await parseQuestionsFromSiyuanDoc(markdown, docMeta);
    expect(report.ok.length).toBe(6);
    expect(report.ok.map((q) => q.type)).toEqual(["single", "multiple", "judge", "fill", "short", "material"]);
  });

  it("2. parseSingleNaturalQuestion 不误伤 $f(x)$ 中的 (x) 为判断题答案，且支持图片与 A-J 选项", () => {
    const raw = [
      "1. 已知函数 $f(x) = x^2$ 如图 ![函数图(A)](assets/fx(x).png) 所示，下列选项正确的是（ B ）",
      "A. $f(x)$ 在 $(-\\infty, +\\infty)$ 单调递增",
      "B. $f(x) \\ge 0$ 对任意 $x \\in \\mathbb{R}$ 恒成立",
      "C. $f(1) = 2$",
      "D. $f(-1) = -1$",
      "E. $f(2) = 3$",
      "F. $f(3) = 8$",
      "G. 以上均不对",
      "【解析】平方函数非负，最小值为 $f(0)=0$。",
    ].join("\n");

    const q = parseSingleNaturalQuestion(raw, { docId: "doc-fx", title: "高数函数" });
    expect(q).not.toBeNull();
    expect(q!.type).toBe("single");
    expect(q!.answer).toBe("B");
    expect(q!.stem).toContain("$f(x) = x^2$");
    expect(q!.stem).toContain("![函数图(A)](assets/fx(x).png)");
    expect(q!.options).toHaveLength(7);
    expect(q!.options[6]).toBe("以上均不对");
    expect(q!.analysis).toContain("$f(0)=0$");
  });

  it("3. blockTemplate.questionFromBlock 保留嵌套 {{{row 多行解析且不误解析代码块内 {{{row", () => {
    const q = makeQuestion({
      type: "short",
      stem: "查看代码：\n```math-plot\ny = x^2\n```",
      options: [],
      answer: "开口向上",
      analysis: "第一行推导\n第二行推导",
    });
    const md = questionToMarkdown(q);
    const ialStr = md.slice(md.lastIndexOf("{: ") + 3).replace(/\}\s*$/, "");
    const attrs = parseIal(ialStr);
    delete attrs["custom-exam-analysis"];
    // 模拟嵌套 row 内存在不带 > 前缀的多行解析
    const modifiedMd = md.replace("> 第二行推导", "第二行无前缀延续");
    const restored = questionFromBlock({ attrs, text: modifiedMd });
    expect(restored).not.toBeNull();
    expect(restored!.stem).toContain("```math-plot");
    expect(restored!.analysis).toContain("第一行推导");
    expect(restored!.analysis).toContain("第二行无前缀延续");

    // 验证思源真实 Kramdown 内嵌列表 IAL（* {: id="..."}A. 选项）被剥离且无 ID 残留
    const realKramdown = [
      "{{{row",
      "已知 $f(x)=x^2$，选出正确项：",
      '{: id="20261125-stem"}',
      '* {: id="20261125-optA"}A. $f(0)=0$',
      '* {: id="20261125-optB"}B. $f(1)=1$',
      "{{{row",
      '> {: id="20261125-ana"}解析第一句',
      "}}}",
      "}}}",
      '{: id="20261125-super" custom-exam-type="single" custom-exam-answer="A"}',
    ].join("\n");
    const { questions: kdQuestions } = extractRowBlockQuestions(realKramdown, {
      docId: "doc-kd",
      title: "真实Kramdown",
    });
    expect(kdQuestions).toHaveLength(1);
    expect(kdQuestions[0].options).toEqual(["$f(0)=0$", "$f(1)=1$"]);
    expect(kdQuestions[0].stem).not.toContain("{: id=");
    expect(kdQuestions[0].analysis).toBe("解析第一句");
  });

  it("4. parseOcrQuestionText 保护 Markdown 图片 URL 与公式内字母不被误清洗/误切分", () => {
    const text = [
      "1. 【单选】根据下图 ![曲线](https://example.com/plot.png) 计算 $A. x + B. y$ 的值",
      "A. $x + y$",
      "B. $x - y$",
      "答案：A",
      "解析：参考 ![解析图](assets/ans.png)",
    ].join("\n");
    const parsed = parseOcrQuestionText(text);
    expect(parsed.stem).toContain("![曲线](https://example.com/plot.png)");
    expect(parsed.stem).toContain("$A. x + B. y$");
    expect(parsed.options).toEqual(["$x + y$", "$x - y$"]);
    expect(parsed.analysis).toContain("![解析图](assets/ans.png)");
  });

  it("5. lv_ui_prefs_folds_v1 折叠记忆持久化、500 条 LRU 上限及超长解析 (>8行) 裁切", () => {
    expect(getUiFoldPref("exam:analysis_long_fold", true)).toBe(true);
    setUiFoldPref("exam:analysis_long_fold", false);
    expect(getUiFoldPref("exam:analysis_long_fold", true)).toBe(false);

    // 验证 500 上限 LRU 裁剪
    for (let i = 0; i < LV_UI_FOLDS_MAX_ENTRIES + 25; i++) {
      setUiFoldPref(`exam:k_${i}`, i % 2 === 0);
    }
    const raw = JSON.parse(localStorage.getItem(LV_UI_FOLDS_KEY) || "{}");
    expect(Object.keys(raw).length).toBe(LV_UI_FOLDS_MAX_ENTRIES);
    expect(raw["exam:k_0"]).toBeUndefined();
    expect(raw[`exam:k_${LV_UI_FOLDS_MAX_ENTRIES + 24}`]).toBeDefined();

    const shortText = "第1行\n第2行\n第3行";
    const longText = Array.from({ length: 10 }, (_, i) => `解析第 ${i + 1} 行：详细步骤说明。`).join("\n");
    expect(isLongAnalysisText(shortText)).toBe(false);
    expect(isLongAnalysisText(longText)).toBe(true);
    const preview = previewLongAnalysisText(longText);
    expect(preview).toContain("解析第 1 行");
    expect(preview).toContain("解析第 4 行");
    expect(preview).not.toContain("解析第 9 行");
  });

  it("6. renderMathInText 块级公式带 data-prevent-swipe=true，sanitizeRichHtml 白名单放行且继续拦截其他 data-*", () => {
    const html = renderMathInText("求解 $$\\sum_{i=1}^{n} i^2$$ 并参考表格");
    expect(html).toContain('data-prevent-swipe="true"');
    const sanitized = sanitizeRichHtml(`${html}<div data-type="evil" data-prevent-swipe="true">ok</div>`);
    expect(sanitized).toContain('data-prevent-swipe="true"');
    expect(sanitized).not.toContain("data-type");
  });

  it("7. 核心推导解析区双反斜杠 LaTeX 命令（\\\\in / \\\\mathbb{R} / \\\\ge）洁净渲染，绝不残留 \\∈ 或 \\ℝ", () => {
    const analysis = "由于任意实数 $x \\\\in \\\\mathbb{R}$ 均满足 $x^2 \\\\ge 0$，且函数在 $\\\\mathbb{R}$ 上连续。";
    const rendered = sanitizeRichHtml(renderMathInText(analysis));
    expect(rendered).toContain("∈");
    expect(rendered).toContain("ℝ");
    expect(rendered).toContain("≥");
    expect(rendered).not.toContain("\\∈");
    expect(rendered).not.toContain("\\ℝ");
    expect(rendered).not.toContain("\\≥");
  });

  it("8. 自然格式选择题缺答案时严禁静默伪造 A，保留缺失态并触发 MISSING_ANSWER 巡检", async () => {
    const noAnsRaw = [
      "1. 下列关于操作系统调度的说法，正确的是（   ）",
      "A. 先来先服务总是平均等待时间最短",
      "B. 短作业优先可能导致长作业饥饿",
      "C. 时间片轮转不能用于分时系统",
      "D. 多级反馈队列不允许优先级降级",
    ].join("\n");

    const singleParsed = parseSingleNaturalQuestion(noAnsRaw, { docId: "doc-noans", title: "操作系统" });
    expect(singleParsed).not.toBeNull();
    expect(singleParsed!.type).toBe("single");
    expect(singleParsed!.answer).toBe("");
    expect(singleParsed!.answer).not.toBe("A");
    expect(singleParsed!.status).toBe("draft");

    const report = await parseQuestionsFromSiyuanDoc(noAnsRaw, { docId: "doc-noans", title: "操作系统" });
    expect(report.ok.length).toBeGreaterThanOrEqual(1);
    expect(report.ok[0].answer).toBe("");
    expect(report.ok[0].lintIssues?.some((m) => m.includes("未检测到参考答案"))).toBe(true);
  });

  it("9. parseMarkdownTableToQuestions 完整支持 A-J 10 项选项列（含 E-J 不丢弃）", () => {
    const mdTable = [
      "| 题干 | 选项A | 选项B | 选项C | 选项D | E | F | G | H | I | J | 答案 | 考点 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| 选出第10个字母对应项 | 甲 | 乙 | 丙 | 丁 | 戊 | 己 | 庚 | 辛 | 壬 | 癸 | J | 十天干 |",
    ].join("\n");

    const qs = parseMarkdownTableToQuestions(mdTable, { docId: "doc-tbl", title: "天干测试" });
    expect(qs).toHaveLength(1);
    expect(qs[0].type).toBe("single");
    expect(qs[0].options).toEqual(["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"]);
    expect(qs[0].answer).toBe("J");
    expect(qs[0].kp).toBe("十天干");
  });

  it("10. getUiFoldPref 具备 read-aware LRU：高频读取的旧键不会被 500 上限淘汰", () => {
    setUiFoldPref("exam:hot_old_key", true);
    for (let i = 0; i < LV_UI_FOLDS_MAX_ENTRIES - 10; i++) {
      setUiFoldPref(`exam:fill_${i}`, false);
    }
    // 此时 hot_old_key 位于队列最老位置；读取它应刷新其 LRU 顺序至尾部
    expect(getUiFoldPref("exam:hot_old_key", false)).toBe(true);

    // 再写入 30 个新键触发 500 上限裁剪：最老未读的 exam:fill_0 应被淘汰，而刚读过的 hot_old_key 仍保留
    for (let i = 0; i < 30; i++) {
      setUiFoldPref(`exam:tail_${i}`, true);
    }
    const raw = JSON.parse(localStorage.getItem(LV_UI_FOLDS_KEY) || "{}");
    expect(Object.keys(raw).length).toBe(LV_UI_FOLDS_MAX_ENTRIES);
    expect(raw["exam:fill_0"]).toBeUndefined();
    expect(raw["exam:hot_old_key"]).toBe(true);
  });
});
