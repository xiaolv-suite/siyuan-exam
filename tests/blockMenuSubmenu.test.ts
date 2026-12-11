/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";
import {
  addPluginBlockSubmenu,
  handleBlockIconClick,
  stripPluginMenuPrefix,
} from "@/bootstrap/blockMenuHandler";

/**
 * 块菜单三级化回归：宿主「插件」二级 → 「小驴考试」→ 具体动作。
 * 要求：每个插件只出现一个子菜单入口、只展开一层、空列表不注入。
 */
function createMenu() {
  const added: any[] = [];
  return { added, menu: { addItem: (item: any) => added.push(item) } as any };
}

function createPlugin(overrides: Record<string, unknown> = {}) {
  return {
    i18n: {
      "blockMenu.submenu": "小驴考试",
      "blockMenu.addToPractice": "小驴考试：加入练习集",
      "blockMenu.convertToQuestion": "小驴考试：转为小驴试题（录入题库）",
      "blockMenu.generateFromBlock": "小驴考试：用此内容生成题目",
      "blockMenu.edit": "小驴考试：编辑题目",
      "blockMenu.openInBrowse": "小驴考试：在练习台打开",
      "blockMenu.markKp": "小驴考试：标记考点",
      "blockMenu.queryPractice": "小驴考试：用此查询开始练习",
      "blockMenu.toCard": "小驴考试：转为闪卡",
    },
    openPractice: vi.fn(),
    examApp: {},
    ...overrides,
  } as any;
}

describe("小驴考试块菜单三级化", () => {
  it("stripPluginMenuPrefix 去掉重复的插件名前缀，保留动作本身", () => {
    expect(stripPluginMenuPrefix("小驴考试：加入练习集")).toBe("加入练习集");
    expect(stripPluginMenuPrefix("XiaoLv Exam: Add to practice set")).toBe("Add to practice set");
    expect(stripPluginMenuPrefix("加入练习集")).toBe("加入练习集");
    expect(stripPluginMenuPrefix(undefined)).toBe("");
  });

  it("空动作列表不注入菜单项（不出现空子菜单）", () => {
    const { added, menu } = createMenu();
    addPluginBlockSubmenu(menu, [], "小驴考试");
    addPluginBlockSubmenu(menu, [{ icon: "iconExam" }], "小驴考试");
    expect(added).toHaveLength(0);
  });

  it("单块场景：9 条动作全部收进一个「小驴考试」子菜单，不再平铺", async () => {
    const { added, menu } = createMenu();
    const el = document.createElement("div");
    el.setAttribute("data-node-id", "blk-1");
    el.setAttribute("data-type", "p");
    el.textContent = "题干内容";
    await handleBlockIconClick(createPlugin(), { menu, blockElements: [el] });

    expect(added).toHaveLength(1);
    const [entry] = added;
    expect(entry.type).toBe("submenu");
    expect(entry.label).toBe("小驴考试");
    expect(entry.icon).toBe("iconExam");
    expect(entry.submenu).toHaveLength(9);
    for (const child of entry.submenu) {
      expect(child.submenu).toBeUndefined();
      expect(child.label.startsWith("小驴考试")).toBe(false);
    }
    expect(entry.submenu.map((c: any) => c.label)).toContain("转为小驴试题（录入题库）");
    expect(entry.submenu.map((c: any) => c.label)).toContain("加入练习集");
  });

  it("查询嵌入块：只有一个「小驴考试」入口，内含圈题动作", async () => {
    const { added, menu } = createMenu();
    const el = document.createElement("div");
    el.setAttribute("data-type", "query_embed");
    el.setAttribute("data-node-id", "blk-q");
    el.textContent = "SELECT * FROM blocks";
    await handleBlockIconClick(createPlugin(), { menu, blockElements: [el] });

    expect(added).toHaveLength(1);
    expect(added[0].label).toBe("小驴考试");
    expect(added[0].submenu).toHaveLength(1);
    expect(added[0].submenu[0].label).toBe("用此查询开始练习");
  });

  it("兜底入口（无块信息 / 移动端）：同样只有一个子菜单，点击仍能打开练习台", async () => {
    const { added, menu } = createMenu();
    const plugin = createPlugin();
    await handleBlockIconClick(plugin, { menu });

    expect(added).toHaveLength(1);
    expect(added[0].label).toBe("小驴考试");
    expect(added[0].submenu).toHaveLength(1);
    added[0].submenu[0].click();
    expect(plugin.openPractice).toHaveBeenCalled();
  });

  it("只读块不注入任何菜单项", async () => {
    const { added, menu } = createMenu();
    const el = document.createElement("div");
    el.setAttribute("data-node-id", "blk-ro");
    el.setAttribute("data-readonly", "true");
    await handleBlockIconClick(createPlugin(), { menu, blockElements: [el] });
    expect(added).toHaveLength(0);
  });
});
