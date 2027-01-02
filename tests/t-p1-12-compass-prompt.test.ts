import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("T-P1-12 顶栏 ≥4 图标自动提示收拢到小驴罗盘", () => {
  it("考试注册 launchpad 入口，共享 lv-kit 在 ≥3 项/≥2 活跃项时自动提示", () => {
    const registrar = read("src/bootstrap/commandRegistrars.ts");
    expect(registrar).toMatch(/lvLaunchpad\.register\(\{[\s\S]*?id:\s*"siyuan-exam"/);

    const kit = read("src/libs/lv-notice-kit.ts");
    expect(kit).toMatch(
      /register\(item: LvLaunchpadItem\)[\s\S]*?maybeShowOnboardingCard\(\)[\s\S]*?scheduleTopBarConvergence\(/
    );
    expect(kit).toMatch(
      /function maybeShowOnboardingCard\(\): void \{[\s\S]*?loadLvKitChunk\(CK_CMP\)\.then\(\(c\) => c\.maybeShowOnboardingCard\?\.\(\)\)/
    );
    expect(kit).toMatch(
      /activeItems\.length >= 2[\s\S]{0,220}maybeShowDesktopConvergenceOnboarding\(activeItems\.length\)/
    );
  });

  it("compass 分包导出 onboarding 与 desktop convergence 自动提示函数", () => {
    const compassChunk = read("public/lv-kit-compass.js");
    expect(compassChunk).toMatch(/maybeShowOnboardingCard:La/);
    expect(compassChunk).toMatch(/maybeShowDesktopConvergenceOnboarding:Ta/);
    expect(compassChunk).toMatch(/e\.length<3\|\|/);
  });
});
