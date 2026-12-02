import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripSiYuanInlineMarkup } from "../src/core/blockTemplate";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { AppSyncExportService } from "../src/domain/appSyncExportService";

const ROOT = resolve(__dirname, "..");

describe("batch2 UI audit fixes", () => {
  it("stripSiYuanInlineMarkup strips HTML tags & IAL while preserving literal comparison operators", () => {
    const raw = `<span data-type="strong">情况介绍 &amp; 背景</span>{: id="20261202000000-abc1234"} — if (a < b && c > d && x < 10) — ${"x".repeat(130)}<span data-type="em">尾部</span>`;
    const cleaned = stripSiYuanInlineMarkup(raw);
    expect(cleaned).not.toContain("<span");
    expect(cleaned).not.toContain("</span>");
    expect(cleaned).not.toContain("{:");
    expect(cleaned).toContain("情况介绍 & 背景");
    expect(cleaned).toContain("if (a < b && c > d && x < 10)");
    expect(cleaned).toContain("尾部");
  });

  it("KernelApiClient.docTree and backlinks strip inline HTML/IAL/entities before slicing to 120 chars", async () => {
    const longHtml = `<span data-type="strong">${"A".repeat(115)}</span><span data-type="em">末尾内容</span>{: id="2026-1"}`;
    const transport: KernelTransport = {
      async post(_ep, payload: unknown) {
        const stmt = String((payload as { stmt?: string })?.stmt ?? "");
        if (stmt.includes("type='d'")) {
          return {
            code: 0,
            msg: "",
            data: [{ id: "d1", content: `<span data-type="strong">文档标题</span> &amp; &#39;Test&#39;{: id="d1"}`, hpath: "/文档" }],
          };
        }
        if (stmt.includes("type='h'")) {
          return {
            code: 0,
            msg: "",
            data: [{ id: "h1", content: `<span data-type="code">章节</span>{: style="color:red"}`, hpath: "/文档", subtype: "h2" }],
          };
        }
        if (stmt.includes("FROM refs r")) {
          return {
            code: 0,
            msg: "",
            data: [{ docId: "d1", title: `<span data-type="strong">引用文档</span>`, content: longHtml }],
          };
        }
        return { code: 0, msg: "", data: [] };
      },
    };
    const client = new KernelApiClient(transport);
    const tree = await client.docTree("nb1");
    expect(tree.docs[0]?.title).toBe("文档标题 & 'Test'");
    expect(tree.headings[0]?.text).toBe("章节");

    const links = await client.backlinks("b1");
    expect(links[0]?.title).toBe("引用文档");
    expect(links[0]?.content.length).toBeLessThanOrEqual(120);
    expect(links[0]?.content).not.toContain("<span");
    expect(links[0]?.content).not.toContain("{:");
    expect(links[0]?.content).toBe(`${"A".repeat(115)}末尾内容`.slice(0, 120));
  });

  it("AppSyncExportService preserves raw content for importFromTaggedBlocks while providing cleaned displayContent", async () => {
    const rawCodeContent = "#考点#\n1. 判断条件：a < b && c > d 且 x < 10 时返回什么？\nA. 真\nB. 假\n答案：A";
    const rawMarkupBlock = `<span data-type="strong">重点</span> {: id="2026-x"} &amp; 总结 (a < b && c > d)`;
    const fakeApp = {
      kernelOnline: true,
      bridge: {
        async sql(stmt: string) {
          if (stmt.includes("WHERE type='d'")) {
            return [{ id: "d1", content: rawMarkupBlock, hpath: "/笔记", box: "nb1" }];
          }
          if (stmt.includes("custom-riff-decks")) {
            return [{ id: "r1", content: rawMarkupBlock, root_id: "d1", hpath: "/闪卡" }];
          }
          return [{ id: "b1", content: rawCodeContent, root_id: "d1", hpath: "/代码题" }];
        },
      },
    } as unknown as ConstructorParameters<typeof AppSyncExportService>[0];

    const svc = new AppSyncExportService(fakeApp);
    const docs = await svc.searchSiyuanDocs("重点");
    expect(docs[0]?.title).toBe("重点 & 总结 (a < b && c > d)");

    const tagged = await svc.searchBlocksByTag("考点");
    expect(tagged[0]?.content).toBe(rawCodeContent);
    expect(tagged[0]?.displayContent).toContain("a < b && c > d");

    const riffs = await svc.searchRiffCardBlocks();
    expect(riffs[0]?.content).toBe(rawMarkupBlock);
    expect(riffs[0]?.displayContent).toBe("重点 & 总结 (a < b && c > d)");

    const report = await svc.importFromTaggedBlocks("考点");
    expect(report.ok.length).toBe(1);
    expect(report.ok[0]?.stem).toContain("a < b && c > d");
    expect(report.ok[0]?.stem).toContain("x < 10");
  });

  it("390px narrow topbar allows wrapping without fixed 46px nowrap clipping close button", () => {
    const indexScss = readFileSync(resolve(ROOT, "src/index.scss"), "utf8");
    const block = indexScss.slice(indexScss.indexOf("@container lv-exam (max-width: 680px)"));
    expect(block).toContain("flex-wrap: wrap;");
    expect(block).toContain("min-height: 46px;");
    expect(block).toContain("height: auto;");
    expect(block).toContain("flex-shrink: 0;");
  });

  it("PaperAssembleModal preview container uses touch-action:pan-x pan-y so single-finger scroll works", () => {
    const assembleSrc = readFileSync(resolve(ROOT, "src/ui/practice/PaperAssembleModal.svelte"), "utf8");
    expect(assembleSrc).toContain("touch-action:pan-x pan-y");
    expect(assembleSrc).not.toContain("touch-action:none");
  });
});
