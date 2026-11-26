import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("prerelease audit: 小驴考试 UI/terminology/i18n/docs hygiene", () => {
  it("renders dynamic question type badges in VariantDrillModal and wraps Wrongbook sprint button cleanly", () => {
    const variantModal = read("src/ui/practice/VariantDrillModal.svelte");
    expect(variantModal).toContain('generatedQuestion.type === "fill" ? "填空题"');
    expect(variantModal).toContain('generatedQuestion.type === "short" ? "简答题"');

    const wrongbook = read("src/ui/practice/WrongbookStudioView.svelte");
    expect(wrongbook).toContain("white-space:normal");
    expect(wrongbook).not.toContain("CBM 信号");
  });

  it("removes duplicated option hint, pinyin typo, and developer jargon from UI views", () => {
    const manual = read("src/ui/practice/ManualStudioView.svelte");
    expect(manual).not.toContain("拼拼 o 三声");
    expect(manual).toContain("拼音 o 三声");
    expect(manual).not.toContain("（点击字母圆圈设为正确答案）");

    const mock = read("src/ui/mock/MockTab.svelte");
    expect(mock).not.toContain("(MathCyclus)");
    expect(mock).not.toContain("(secondaryKps)");
    expect(mock).not.toContain('<Icon name="printer" size={13} /> 🖨️');

    const session = read("src/ui/practice/PracticeSessionView.svelte");
    expect(session).not.toContain("CBM Guess");

    const tab = read("src/ui/practice/PracticeTab.svelte");
    expect(tab).not.toContain("CBT 答题卡");

    const aiStudio = read("src/ui/practice/AiStudioView.svelte");
    expect(aiStudio).not.toContain("DeepTutor");

    const publishModal = read("src/ui/practice/MarketplacePublishModal.svelte");
    expect(publishModal).not.toContain("小驴学习者");

    const settingsSetup = read("src/bootstrap/settingsSetup.ts");
    expect(settingsSetup).not.toContain("settings.json");
  });

  it("keeps i18n files flat (no array values) and free of developer jargon", () => {
    for (const rel of ["public/i18n/zh-CN.json", "public/i18n/zh_CN.json"]) {
      const obj = JSON.parse(read(rel)) as Record<string, unknown>;
      for (const [k, v] of Object.entries(obj)) {
        expect(typeof v, `${rel} key ${k} must be string`).toBe("string");
      }
      const raw = read(rel);
      expect(raw).not.toContain("(MathCyclus)");
      expect(raw).not.toContain("(secondaryKps)");
      expect(raw).not.toContain("(AttemptEvent.help)");
    }

    const enRaw = read("public/i18n/en.json");
    expect(enRaw).not.toContain("Lv Study");
    expect(enRaw).not.toContain('"Cram"');
    expect(enRaw).not.toContain("CBT lockout");
    expect(enRaw).not.toContain("(MathCyclus)");
    expect(enRaw).not.toContain("(secondaryKps)");
    expect(enRaw).not.toContain("(AttemptEvent.help)");
  });

  it("keeps README, README.en-US.md, and CHANGELOG aligned with v0.15.6 upgrades", () => {
    const plugin = JSON.parse(read("plugin.json"));
    expect(read("README.md")).toContain(`v${plugin.version}`);
    expect(read("README.en-US.md")).toContain(`v${plugin.version}`);
    expect(read("CHANGELOG.md")).toContain(`## ${plugin.version}`);
    expect(read("README.md")).toContain(".lv-ai-thinking");
    expect(read("README.md")).toContain("#### 🐴 小驴记录");
    expect(read("README.md")).toContain(":has()");
    expect(read("README.en-US.md")).toContain(".lv-ai-thinking");
    expect(read("README.en-US.md")).toContain(":has()");
  });
});
