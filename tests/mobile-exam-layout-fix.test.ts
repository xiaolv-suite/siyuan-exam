import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

describe("手机端走查 B 修复 · 考试 P1×3 + P2（EX-01/02/03/04/05/06）", () => {
  const mock = read("src/ui/mock/MockTab.svelte");
  const practice = read("src/ui/practice/PracticeSessionView.svelte");
  const report = read("src/ui/report/ReportTab.svelte");
  const indexScss = read("src/index.scss");
  const baseScss = read("src/scss/lv-base.scss");
  const entry = read("src/ui/practice/EntryStudioView.svelte");
  const assemble = read("src/ui/practice/PaperAssembleModal.svelte");

  describe("EX-01 模考悬浮胶囊改为底部安全区 dock，不遮挡分卷表头/题面", () => {
    it("全真模考正文包进独立滚动容器，胶囊移出滚动区作为底部 dock", () => {
      expect(mock).toContain("class:lv-main--mock-exam={view === \"exam\"}");
      expect(mock).toContain('<div class="lv-mock-room">');
      expect(mock).toContain('<div class="lv-mock-room-scroll">');
      const roomStart = mock.indexOf('<div class="lv-mock-room">');
      const scrollEnd = mock.indexOf('<div class="lv-mock-floating-pills"');
      expect(roomStart).toBeGreaterThan(-1);
      expect(scrollEnd).toBeGreaterThan(roomStart);
      // 胶囊必须位于滚动正文结束之后（不再随题面滚入 fixed 叠层）
      expect(mock.slice(roomStart, scrollEnd)).toContain("分卷大题导航");
      expect(mock.slice(roomStart, scrollEnd)).toContain("lv-sheet-sec-header");
    });

    it("移动端胶囊覆盖内联 fixed，改为 static 底部安全区 + 44px 触控", () => {
      const media = mock.slice(mock.indexOf("@media (max-width: 759px)"));
      expect(media).toMatch(/\.lv-mock-floating-pills\s*\{[^}]*position:\s*static\s*!important;/s);
      expect(media).toMatch(/\.lv-mock-floating-pills\s*\{[^}]*padding:\s*8px 12px calc\(8px \+ env\(safe-area-inset-bottom, 0px\)\);/s);
      expect(media).toMatch(/\.lv-mock-floating-pills > button\s*\{[^}]*min-height:\s*44px;/s);
      expect(media).toMatch(/\.lv-mock-room-scroll\s*\{[^}]*overflow-y:\s*auto;/s);
      expect(mock).not.toContain("padding-bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important;");
    });
  });

  describe("EX-02 答题页工具条不再挤成纯图标", () => {
    it("展开面板按组竖排，次级胶囊视觉紧凑（32px）且借透明伪元素保留 44px 纵向热区并保留可读标签（孙堃 msg#23143）", () => {
      expect(practice).toMatch(/\.lv-session-tools-collapse\.open\s*\{[^}]*flex-direction:\s*column;[^}]*align-items:\s*stretch;/s);
      expect(practice).toMatch(/\.lv-session-tools-collapse\.open \.lv-session-dock \.lv-chip\s*\{[^}]*flex:\s*0 0 auto;[^}]*min-width:\s*40px;[^}]*min-height:\s*32px;[^}]*overflow:\s*visible;[^}]*text-overflow:\s*clip;/s);
      expect(practice).toMatch(/\.lv-session-tools-collapse\.open \.lv-session-dock \.lv-chip::after\s*\{[^}]*height:\s*44px;/s);
      expect(practice).toMatch(/\.lv-session-tools-collapse\.open \.lv-session-tag-group \.lv-session-tag-btn\s*\{[^}]*min-width:\s*64px;[^}]*min-height:\s*32px\s*!important;/s);
      expect(practice).toMatch(/\.lv-session-tools-collapse\.open \.lv-session-tag-group \.lv-session-tag-btn::after\s*\{[^}]*height:\s*44px;/s);
    });

    it("所有原纯图标工具提供移动端可见标签（aria/title 之外可见文字）", () => {
      expect(practice).toContain('<span class="lv-dock-label lv-dock-label--mobile">{t("tts.read")}</span>');
      for (const label of ["语速", "字号", "收藏", "草稿纸", "纯听", "音效开", "音效关", "快捷键", "结束"]) {
        expect(practice).toContain(label);
      }
      expect(practice).toContain("lv-dock-label--mobile");
      expect(practice).toContain("lv-session-tag-btn");
      // 每个速记标记按钮带本地化标签去掉前导 emoji
      expect((practice.match(/session-tag-btn/g) || []).length).toBeGreaterThanOrEqual(4);
      expect(practice).toContain('t("session.tagStar").replace(');
      expect(practice).toContain('t("session.tagTrap").replace(');
      expect(practice).toContain('t("session.tagDoubt").replace(');
      expect(practice).toContain('t("session.tagKey").replace(');
    });

    it("移动端不再隐藏工具坞标签，桌面仍隐藏移动专用标签", () => {
      expect(baseScss).toContain(".lv-dock-label--mobile {\n    display: none;");
      expect(baseScss).not.toMatch(/\.lv-dock-label\s*\{\s*display:\s*none;/);
      expect(baseScss).toMatch(/\.lv-dock-label,\s*\n\s*\.lv-dock-label--mobile\s*\{\s*display:\s*inline;/);
    });
  });

  describe("EX-03 成绩页百分位图移动端可读（≥12px、无重叠、信息不丢）", () => {
    it("移动端容器改为横向条带，标签/占比/图例全部 12px", () => {
      expect(mock).toContain('class="lv-percentile-chart"');
      expect(mock).toContain("lv-pband-label");
      expect(mock).toContain("lv-pband-share");
      expect(mock).toContain('class="lv-muted lv-percentile-curve-legend"');
      expect(mock).not.toContain('style="font-size:9px"');
      const container = mock.slice(mock.indexOf("@container lv-exam (max-width: 680px)", mock.indexOf(".lv-percentile-chart")));
      expect(container).toMatch(/\.lv-percentile-chart\s*\{[^}]*flex-direction:\s*column;/s);
      expect(container).toMatch(/\.lv-pband\s*\{[^}]*grid-template-columns:\s*46px minmax\(0, 1fr\) 52px;/s);
      expect(container).toMatch(/\.lv-pband-label\s*\{[^}]*font-size:\s*12px;/s);
      expect(container).toMatch(/\.lv-pband-share\s*\{[^}]*font-size:\s*12px;/s);
      expect(container).toMatch(/\.lv-percentile-curve-legend\s*\{[^}]*font-size:\s*12px\s*!important;/s);
      // 仍保留 10 档数据与本次所在段标注
      expect(mock).toContain("data-band={band.label} data-share={band.share}");
      expect(mock).toContain("class:mine={band.mine}");
    });
  });

  describe("EX-04 复盘顶栏移动端两行布局，两个下拉均完整可读", () => {
    it("容器 ≤680 时 picker 独占一行，时间范围最小 112px，题库下拉撑满剩余宽度", () => {
      const block = report.slice(report.indexOf("@container lv-exam (max-width: 680px)", report.indexOf(".lv-report-topbar")));
      expect(block).toMatch(/\.lv-report-topbar\s*\{[^}]*flex-wrap:\s*wrap\s*!important;/s);
      expect(block).toMatch(/\.lv-report-picker-group\s*\{[^}]*order:\s*5;[^}]*flex:\s*1 1 100%\s*!important;/s);
      expect(block).toMatch(/\.lv-report-picker-group \.lv-select\s*\{[^}]*max-width:\s*none\s*!important;[^}]*height:\s*44px;/s);
      expect(block).toMatch(/\.lv-range-select\s*\{[^}]*min-width:\s*112px;/s);
    });
  });

  describe("EX-05/06 关键触控 ≥44px 与移动端小字抬到 12px", () => {
    it("移动端 token 标签/说明不再 11/11.5px（默认 16px 下 0.75 = 12px）", () => {
      expect(indexScss).toMatch(
        /--lv-font-size-xs:\s*calc\(var\(--lvf\)\s*\*\s*0?\.75\);\s*\n\s*--lv-font-size-label:\s*calc\(var\(--lvf\)\s*\*\s*0?\.75\);\s*\n\s*--lv-font-size-caption:\s*calc\(var\(--lvf\)\s*\*\s*0?\.75\);/
      );
    });
    it("首页、工坊、答题页主动作维持 44px；考点提示/置信度次级胶囊视觉收紧并借伪元素保 44px 热区（孙堃 msg#23143）", () => {
      expect(entry).toMatch(/\.lv-home-btn-group \.lv-btn \{[^}]*min-height:\s*44px;/);
      expect(assemble).toMatch(/\.lv-assemble-actions \.lv-btn \{[^}]*min-height:\s*44px;/);
      expect(practice).toMatch(/\.lv-session-exit-btn\s*\{[^}]*min-height:\s*44px\s*!important;/s);
      expect(practice).toMatch(/\.lv-session-tools-toggle\s*\{[^}]*min-height:\s*44px\s*!important;/s);
      expect(practice).toMatch(/\.lv-stage-hint-box \.lv-btn\.sm\s*\{[^}]*min-height:\s*32px\s*!important;/s);
      expect(practice).toMatch(/\.lv-stage-hint-box \.lv-btn\.sm::after\s*\{[^}]*height:\s*44px;/s);
      expect(practice).toMatch(/\.lv-confidence-timer-row \.lv-session-dock \.lv-chip\s*\{[^}]*min-height:\s*30px;/s);
      expect(practice).toMatch(/\.lv-confidence-timer-row \.lv-session-dock \.lv-chip::after\s*\{[^}]*height:\s*44px;/s);
      expect(practice).toContain("键盘弹起/低视口（≤620px）时让出竖向空间");
      expect(practice).toMatch(/@media \(max-width: 759px\) and \(max-height: 620px\)\s*\{[^}]*\.lv-stage-hint-box\s*\{\s*display:\s*none\s*!important;/s);
    });
    it("模考房间头部主按钮/答题卡题号/分卷表头保 44px；筛选与折叠次级胶囊视觉 30–32px + 44px 伪元素热区（孙堃 msg#23143）", () => {
      expect(mock).toMatch(/\.lv-mock-exam-head \.lv-btn\.sm\s*\{[^}]*min-height:\s*44px;[^}]*min-width:\s*44px;/s);
      expect(mock).toMatch(/\.lv-sheet-sec-header\s*\{[^}]*min-height:\s*44px;/s);
      expect(mock).toMatch(/\.lv-sheet-nav-head \.lv-chip\s*\{[^}]*min-height:\s*30px;/s);
      expect(mock).toMatch(/\.lv-sheet-nav-head \.lv-chip::after\s*\{[^}]*height:\s*44px;/s);
      expect(mock).toContain('class="lv-row lv-sheet-nav-head"');
      expect(mock).toMatch(/\.lv-sheet\s*\{[^}]*minmax\(44px, 1fr\)\);/s);
      expect(mock).toMatch(/\.lv-exam-tab > \.block__icons > \.lv-btn\s*\{\s*min-height:\s*44px;/);
      expect(mock).toMatch(/\.lv-exam-tab > \.block__icons > button\.lv-chip\s*\{[^}]*min-height:\s*32px;/s);
      expect(mock).toMatch(/\.lv-exam-tab > \.block__icons > button\.lv-chip::after\s*\{[^}]*height:\s*44px;/s);
      expect(indexScss).toMatch(/\.lv-exam-tab > \.block__icons \.lv-palette-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
    });
  });
});
