import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { PLUGIN_ICONS } from "../src/bootstrap/icons";
import { parentKpOfDoc } from "../src/core/siyuanDocImporter";
import { escapeSqlLike } from "../src/core/sqlEscape";
import { buildMockScoresResult } from "../src/core/examBridge";
import { MockSession, type Blueprint } from "../src/core/mock";
import { localDateKeyOf } from "../src/core/checkinBridge";
import { buildMockPaperHtml } from "../src/ui/mock/printMockPaper";
import { appendQuestionMirrorToSourceNote } from "../src/ui/practice/services/manualStudioService";
import { AppSyncExportService } from "../src/domain/appSyncExportService";
import type { Question } from "../src/core/types";
import type { MockRecord } from "../src/domain/mockService";

const adaptSpy = vi.hoisted(() => vi.fn((k: string) => `ADAPTED:${k}`));

vi.mock("siyuan", () => ({
  adaptHotkey: adaptSpy,
  openTab: vi.fn(),
  openMobileFileById: vi.fn(),
}));

function question(id: string, stem: string): Question {
  return {
    id,
    type: "single",
    stem,
    options: ["选项甲", "选项乙"],
    answer: "A",
    analysis: "",
    kp: "测试",
    score: 1,
    hash: `hash-${id}`,
  } as Question;
}

function mockRecord(partial: Partial<MockRecord> & Pick<MockRecord, "id" | "startedAt" | "total" | "full">): MockRecord {
  return {
    name: "模考",
    percent: 0,
    ...partial,
  };
}

describe("OPT-04 小驴考试稳定版回归", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("4 个默认快捷键保持思源原生符号格式且不再二次 adaptHotkey（Win/Linux 可触发），openMock 避撞备注键", async () => {
    const { registerCommands } = await import("../src/bootstrap/commandRegistrars");
    const commands: Array<{ langKey: string; hotkey?: string }> = [];
    registerCommands({ addCommand: (cmd: { langKey: string; hotkey?: string }) => commands.push(cmd) } as never);
    const byKey = new Map(commands.map((c) => [c.langKey, c.hotkey]));
    expect(byKey.get("command.openPractice")).toBe("⌥⌘P");
    expect(byKey.get("command.openMock")).toBe("⌥⇧⌘M");
    expect(byKey.get("command.openReport")).toBe("⌥⇧⌘R");
    expect(byKey.get("command.openWrongbook")).toBe("⌥⌘E");
    expect(adaptSpy).not.toHaveBeenCalled();
  });

  it("图标 symbol 均声明 fill=none（防宿主 fill:currentColor 变实心黑圆）", () => {
    const symbols = PLUGIN_ICONS.match(/<symbol\b[^>]*>/g) ?? [];
    expect(symbols.length).toBeGreaterThanOrEqual(5);
    for (const symbol of symbols) {
      expect(symbol).toContain('fill="none"');
    }
  });

  it("凌晨 0–8 点按本地自然日归属，不再被 UTC 标成昨天", () => {
    const oldTZ = process.env.TZ;
    try {
      process.env.TZ = "Asia/Shanghai";
      const ts = Date.parse("2026-12-12T16:30:00.000Z"); // 北京时间 2026-12-13 00:30
      expect(localDateKeyOf(ts)).toBe("2026-12-13");
    } finally {
      if (oldTZ === undefined) delete process.env.TZ;
      else process.env.TZ = oldTZ;
    }
  });

  it("业务源码不再使用 toISOString().slice(0,10) 生成日期", () => {
    const srcRoot = resolve(import.meta.dirname, "..", "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        if (entry === "libs" || entry === "types") continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|svelte)$/.test(entry)) continue;
        const text = readFileSync(full, "utf8");
        if (/toISOString\(\)\.slice\(0,\s*10\)/.test(text)) offenders.push(full);
      }
    };
    walk(srcRoot);
    expect(offenders).toEqual([]);
  });

  it("标题含 / 时按完整标题后缀剥离父路径，而不是硬切最后一段", () => {
    expect(parentKpOfDoc({ title: "C/D", hpath: "/A/B/C/D" })).toBe("A/B");
    expect(parentKpOfDoc({ title: "文档", hpath: "/父级/文档" })).toBe("父级");
    expect(parentKpOfDoc({ title: "根文档", hpath: "/根文档" })).toBe("根文档");
  });

  it("LIKE 通配符转义覆盖 %/_/\\ 与单引号", () => {
    expect(escapeSqlLike("a%b_c\\d'e")).toBe("a\\%b\\_c\\\\d''e");
    const clientSrc = readFileSync(resolve(import.meta.dirname, "..", "src/kernel/client.ts"), "utf8");
    const likeCount = (clientSrc.match(/LIKE /g) ?? []).length;
    const escapeCount = (clientSrc.match(/ESCAPE '\\\\'/g) ?? []).length;
    expect(likeCount).toBeGreaterThanOrEqual(6);
    expect(escapeCount).toBeGreaterThanOrEqual(likeCount);
  });

  it("getMockScores 由 total/full 重算百分比防伪 0 分，0 满分记录被过滤，subjectHint/sections 透传", () => {
    const result = buildMockScoresResult([
      mockRecord({ id: "a", startedAt: 1, total: 80, full: 100, percent: 0, subjectHint: "数学", sections: [{ name: "一、单选", score: 40, full: 50, correct: 4, total: 5 }] }),
      mockRecord({ id: "zero", startedAt: 2, total: 0, full: 0 }),
    ], {}, 10);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].percent).toBe(80);
    expect(result.items[0].subjectHint).toBe("数学");
    expect(result.items[0].sections?.[0]).toEqual({ name: "一、单选", score: 40, full: 50, correct: 4, total: 5 });
    expect(result.items[0]).not.toHaveProperty("stem");
    expect(result.items[0]).not.toHaveProperty("answer");
  });

  it("模考 0 题不产生 NaN：总分/满分/百分比均为 0", () => {
    const bp: Blueprint = {
      id: "empty",
      name: "0 题模考",
      durationS: 3600,
      passLine: 60,
      shuffleOptions: false,
      sectionTimed: false,
      sections: [],
    };
    const session = new MockSession(bp, [], { sectionOf: new Map(), scoreOf: new Map() }, Date.now());
    const score = session.score();
    expect(score.full).toBe(0);
    expect(score.total).toBe(0);
    expect(score.percent).toBe(0);
    expect(score.pass).toBe(false);
    expect(Number.isNaN(score.percent)).toBe(false);
  });

  it("模考打印只使用本次所选题目（所选=所印），不回退题库全量", async () => {
    const selected = [question("q1", "本次选中的第一题"), question("q2", "本次选中的第二题")];
    const { html, suffix } = await buildMockPaperHtml("exam", "全真模拟卷", selected);
    expect(html).toContain("本次选中的第一题");
    expect(html).toContain("本次选中的第二题");
    expect(html).not.toContain("题库里未被选中的题");
    expect(suffix).toBe("标准测试卷");
  });

  it("写任意既有笔记前补加密本守卫：镜像题与追加题都拒绝写入", async () => {
    const appendBlock = vi.fn().mockResolvedValue(["x"]);
    const app = {
      bridge: { appendBlock, sql: vi.fn().mockResolvedValue([{ root_id: "doc-enc" }]) },
      checkEncryptedBlocks: vi.fn().mockResolvedValue({ ok: false, names: ["私密笔记本"] }),
      encryptedNotebookBlockedText: () => "「私密笔记本」是加密笔记本，暂不支持写入。",
      kernelOnline: true,
    };
    await expect(appendQuestionMirrorToSourceNote(app as never, "block-1", question("q1", "镜像题"))).rejects.toThrow("加密笔记本");
    expect(appendBlock).not.toHaveBeenCalled();

    const svc = new AppSyncExportService(app as never);
    await expect(svc.appendQuestionToSiyuanDoc("doc-enc", question("q2", "追加题"))).rejects.toThrow("加密笔记本");
    expect(appendBlock).not.toHaveBeenCalled();
  });
});
