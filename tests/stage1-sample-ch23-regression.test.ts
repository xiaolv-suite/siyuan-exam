import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  extractNaturalPaperQuestions,
  parseQuestionsFromSiyuanDoc,
} from "../src/core/siyuanDocImporter";
import { segmentExamPaper } from "../src/importer/examSegmenter";
import { parseMarkdownExam } from "../src/importer/markdownExam";
import { hasBlankPlaceholder } from "../src/core/questionLinter";
import { parseSingleClozeSentence } from "../src/core/cloze";

interface SyAstNode {
  ID?: string;
  Type: string;
  Data?: string;
  HeadingLevel?: number;
  TextMarkType?: string;
  TextMarkTextContent?: string;
  TextMarkInlineMathContent?: string;
  Properties?: { title?: string };
  Children?: SyAstNode[];
}

function renderSyNodeToMarkdown(node: SyAstNode): string {
  if (!node) return "";
  if (node.Type === "NodeText") return node.Data ?? "";
  if (node.Type === "NodeSoftBreak" || node.Type === "NodeHardBreak") return "\n";
  if (node.Type === "NodeTextMark") {
    const t = node.TextMarkType ?? "";
    if (t === "inline-math") return `$${node.TextMarkInlineMathContent ?? ""}$`;
    if (t === "strong") return `**${node.TextMarkTextContent ?? ""}**`;
    if (t === "em") return `*${node.TextMarkTextContent ?? ""}*`;
    if (t === "code") return `\`${node.TextMarkTextContent ?? ""}\``;
    return node.TextMarkTextContent ?? "";
  }
  if (node.Type === "NodeImage") {
    const dest = (node.Children ?? []).find((c) => c.Type === "NodeLinkDest")?.Data ?? "";
    const alt = (node.Children ?? []).find((c) => c.Type === "NodeLinkText")?.Data ?? "";
    return `![${alt}](${dest})`;
  }
  if (node.Type === "NodeMathBlock") {
    const content = (node.Children ?? []).find((c) => c.Type === "NodeMathBlockContent")?.Data ?? "";
    return `$$\n${content}\n$$`;
  }
  if (node.Type === "NodeTable") {
    const rows: string[] = [];
    for (const part of node.Children ?? []) {
      for (const row of part.Children ?? []) {
        if (row.Type === "NodeTableRow") {
          const cells = (row.Children ?? []).map((c) => (c.Children ?? []).map(renderSyNodeToMarkdown).join("").trim());
          rows.push(`| ${cells.join(" | ")} |`);
          if (part.Type === "NodeTableHead") {
            rows.push(`| ${cells.map(() => "---").join(" | ")} |`);
          }
        }
      }
    }
    return rows.join("\n");
  }
  if (node.Type === "NodeHeading") {
    return `${"#".repeat(node.HeadingLevel || 1)} ${(node.Children ?? []).map(renderSyNodeToMarkdown).join("")}`;
  }
  return (node.Children ?? []).map(renderSyNodeToMarkdown).join("");
}

const REAL_SAMPLE_CH23_DIR =
  "C:\\Users\\Admin\\.towery\\agents\\ag_1k80pfdd1bpr5bne6\\topics\\32\\scratch\\sample-ch23\\第二十三章 数据分析与统计估计\\20260801173646-95l05w8";

describe("Stage 1 · 思源出题零破坏识别与样卷《第二十三章》回归验收", () => {
  it("1. hasBlankPlaceholder 识别 LaTeX \\underline / \\rule 与中英文空白括号", () => {
    expect(hasBlankPlaceholder("平均数是 $\\underline{\\qquad\\qquad}$。")).toBe(true);
    expect(hasBlankPlaceholder("填入 \\underline{\\quad} 即可")).toBe(true);
    expect(hasBlankPlaceholder("长度为 \\rule{2cm}{0.4pt} 厘米")).toBe(true);
    expect(hasBlankPlaceholder("结果为（　）")).toBe(true);
    expect(hasBlankPlaceholder("结果为 (   )")).toBe(true);
    expect(hasBlankPlaceholder("已知 $f(x)=x^2+1$，求值。")).toBe(false);
  });

  it("2. cloze.ts bracket 模式保护 $...$ 与 $$...$$ LaTeX 公式不被误挖空", () => {
    const res1 = parseSingleClozeSentence("已知函数 $f(x)=(x+1)^2$ 的顶点坐标是（-1, 0）。", {
      modes: ["bracket"],
    });
    expect(res1).not.toBeNull();
    expect(res1?.stem).toContain("$f(x)=(x+1)^2$");
    expect(res1?.stem).toContain("____");
    expect(res1?.answers).toEqual(["-1, 0"]);

    const res2 = parseSingleClozeSentence("公式 $$g(t)=(t-1)(t+2)$$ 中核心参数是（t）。", {
      modes: ["bracket"],
    });
    expect(res2?.stem).toContain("$$g(t)=(t-1)(t+2)$$");
    expect(res2?.answers).toEqual(["t"]);
  });

  it("3. parseMarkdownExam 对无内联答案的完整单选/多选/填空题不再因缺少正确答案拒收", () => {
    const studentPaper = `
**1.** [宜宾中考]一组数据：$4$, $5$, $5$, $6$, $a$ 的平均数为 $6$, 则 $a$ 的值是( )
A. $7$     B. $8$     C. $9$     D. $10$

**2、** 【多选题】下列统计量中能反映数据波动情况的是（ ）
A. 方差     B. 标准差     C. 平均数     D. 极差

**(3)** 某同学在求 $30$ 个数据的平均数时，错将 $105$ 看成 $15$，差值是 $\\underline{\\qquad\\qquad}$。
    `.trim();

    const report = parseMarkdownExam(studentPaper);
    expect(report.errors).toHaveLength(0);
    expect(report.ok).toHaveLength(3);
    expect(report.ok[0].type).toBe("single");
    expect(report.ok[0].options).toEqual(["$7$", "$8$", "$9$", "$10$"]);
    expect(report.ok[0].stem).not.toMatch(/^\*\*1\.\*\*/);
    expect(report.ok[0].status).toBe("draft");
    expect(report.ok[0].lintIssues?.some((m) => m.includes("待补答案"))).toBe(true);

    expect(report.ok[1].type).toBe("multiple");
    expect(report.ok[1].options).toHaveLength(4);
    expect(report.ok[1].stem).not.toMatch(/^\*\*2、\*\*/);

    expect(report.ok[2].type).toBe("fill");
    expect(report.ok[2].stem).not.toMatch(/^\*\*\(3\)\*\*/);
  });

  it("4. extractNaturalPaperQuestions 与 segmentExamPaper 兼容加粗/变体题号及跨空行表格/插图/子问聚合", () => {
    const ch23Fixture = `
###### 基础提优题
**知识点 1 算术平均数**

**1.** [保定期末]某次检测中，一个 $10$ 人小组的平均成绩是 ( )
A $.83$ 分     B $.84$ 分     C $.85$ 分     D $.86$ 分

**2、** 母题教材 P4 练习 T2 某小组 $6$ 名学生的身高与平均身高的差值情况记录如下表：

| 学生序号 | $1$ | $2$ | $3$ |
| --- | --- | --- | --- |
| 身高差值/cm | $+3$ | $-2$ | $+5$ |

据此判断，$2$ 号学生的身高为 $\\underline{\\qquad\\qquad}\\mathrm{cm}$。

**3)** [邯郸模拟] 某校组织九年级(1)(2)两班学生进行了心理健康常识测试，绘制了如图所示的统计图。
(1)请确定下表中 $a$ 的值：

| 班级 | 平均数/分 | 众数/分 |
| --- | --- | --- |
| (1)班 | $85$ | $80$ |

(2)根据表中各种统计量，说明哪个班的成绩更突出。
(1) 班学生成绩条形统计图 (2) 班学生成绩扇形统计图
\u200b![](assets/fig1.png) ![](assets/fig2.png)\u200b

【例4】 某班测评结果如下：
![](assets/fig3.png)
(1) 计算平均分；
(2) 确定推荐人选。

##### 第 2 课时 加权平均数
**1.** 如图是某射击选手 $10$ 次成绩统计图，平均数为 $a$ 环，则 $a=\\underline{\\qquad\\qquad}$。
![](assets/fig4.png)
    `.trim();

    const meta = { docId: "doc-ch23-fixture", title: "23.1 平均数与加权平均数" };
    const naturalQs = extractNaturalPaperQuestions(ch23Fixture, meta);
    expect(naturalQs).toHaveLength(5);
    for (const q of naturalQs) {
      expect(q.stem).not.toMatch(/^\*\*\d+[.、)）]\*\*/);
      expect(q.stem).not.toMatch(/^【例4】/);
    }
    expect(naturalQs[0].type).toBe("single");
    expect(naturalQs[0].options).toHaveLength(4);
    expect(naturalQs[1].type).toBe("fill");
    expect(naturalQs[1].stem).toContain("| 学生序号 |");
    expect(naturalQs[2].type).toBe("short");
    expect(naturalQs[2].stem).toContain("| 班级 |");
    expect(naturalQs[2].stem).toContain("assets/fig1.png");
    expect(naturalQs[2].stem).toContain("assets/fig2.png");
    expect(naturalQs[3].type).toBe("short");
    expect(naturalQs[3].stem).toContain("assets/fig3.png");
    expect(naturalQs[4].type).toBe("fill");
    expect(naturalQs[4].stem).toContain("assets/fig4.png");

    const segmented = segmentExamPaper(ch23Fixture, { source: meta.title, defaultKp: meta.title });
    expect(segmented.questions).toHaveLength(5);
    expect(segmented.questions[0].type).toBe("single");
    expect(segmented.questions[0].options).toHaveLength(4);
    expect(segmented.questions[1].type).toBe("fill");
    expect(segmented.questions[2].stem).toContain("assets/fig1.png");
    expect(segmented.questions[2].stem).toContain("assets/fig2.png");
    expect(segmented.questions[4].stem).toContain("assets/fig4.png");
  });

  it("5. 真实用户样卷《第二十三章》(sample-ch23) 81题/31图/26表全量零破坏回归验收", async () => {
    if (!existsSync(REAL_SAMPLE_CH23_DIR)) {
      return;
    }
    const syFiles = readdirSync(REAL_SAMPLE_CH23_DIR).filter((f) => f.endsWith(".sy"));
    expect(syFiles.length).toBeGreaterThanOrEqual(8);

    let totalQuestions = 0;
    let totalImages = 0;
    let totalTables = 0;
    let totalSingle = 0;
    let totalFill = 0;
    let totalShort = 0;
    const residueStems: string[] = [];

    for (const file of syFiles) {
      const fullPath = join(REAL_SAMPLE_CH23_DIR, file);
      const mtimeBefore = statSync(fullPath).mtimeMs;
      const doc = JSON.parse(readFileSync(fullPath, "utf8")) as {
        ID: string;
        Properties: { title: string };
        Children?: SyAstNode[];
      };
      const children = doc.Children ?? [];
      if (children.length === 0) continue;

      const md = children.map(renderSyNodeToMarkdown).join("\n\n");
      const report = await parseQuestionsFromSiyuanDoc(md, {
        docId: doc.ID,
        title: doc.Properties.title,
        hpath: `/第二十三章 数据分析与统计估计/${doc.Properties.title}`,
      });

      totalQuestions += report.ok.length;
      for (const q of report.ok) {
        if (/^\*\*\s*\d+[.、)）]/.test(q.stem.trim())) {
          residueStems.push(`${doc.Properties.title}: ${q.stem.slice(0, 40)}`);
        }
        const imgs = q.stem.match(/!\[[^\]]*\]\(assets\/[^)]+\)/g) ?? [];
        totalImages += imgs.length;
        const tblHeaders = q.stem.match(/^\|[^\n]+\|\s*\n\|\s*---/gm) ?? [];
        totalTables += tblHeaders.length;
        if (q.type === "single") totalSingle++;
        else if (q.type === "fill") totalFill++;
        else if (q.type === "short") totalShort++;
      }
      // 严守零破坏红线：样卷原文件修改时间丝毫不变
      expect(statSync(fullPath).mtimeMs).toBe(mtimeBefore);
    }

    expect(residueStems).toEqual([]);
    expect(totalQuestions).toBe(81);
    expect(totalImages).toBe(31);
    expect(totalTables).toBe(26);
    expect(totalSingle).toBeGreaterThanOrEqual(12);
    expect(totalFill).toBeGreaterThanOrEqual(25);
    expect(totalShort).toBeGreaterThanOrEqual(15);
  });
});
