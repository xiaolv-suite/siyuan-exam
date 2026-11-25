/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("siyuan", () => {
  class MockDialog {
    element = document.createElement("div");
    constructor() {
      document.body.appendChild(this.element);
    }
    destroy() {
      this.element.remove();
    }
  }
  class MockPlugin {
    name = "siyuan-exam";
    data: any = {};
    eventBus = { on: vi.fn(), off: vi.fn() };
    protyleSlash: any[] = [];
    addIcons = vi.fn();
    addTopBar = vi.fn().mockReturnValue(document.createElement("div"));
    addCommand = vi.fn();
    addTab = vi.fn();
    getOpenedTab = vi.fn().mockReturnValue({});
    loadData = vi.fn().mockResolvedValue({});
    saveData = vi.fn().mockResolvedValue(null);
  }
  class MockSetting {
    items: any[] = [];
    addItem(item: any) {
      this.items.push(item);
    }
    open = vi.fn();
  }
  return {
    Plugin: MockPlugin,
    Dialog: MockDialog,
    Setting: MockSetting,
    getFrontend: () => "desktop",
    adaptHotkey: (h: string) => h,
    openTab: vi.fn(),
    showMessage: vi.fn(),
    fetchSyncPost: vi.fn().mockResolvedValue({ code: 0 }),
  };
});

import LvExamPlugin from "../src/index";
import { ExamApp } from "../src/app";
import { MemoryStorage } from "../src/core/attemptLog";
import { KernelApiClient, type KernelTransport } from "../src/kernel/client";
import { makeQuestion } from "../src/core/blockTemplate";
import { PracticeSession } from "../src/core/session";
import { SESSION_KEY } from "../src/constants";
import { RECITE_ACTIVE_KEY } from "../src/ui/practice/services/reciteStudioService";
import * as sessionLifecycleService from "../src/ui/practice/services/sessionLifecycleService";
import { registerCommands, registerLaunchpad, registerTopBar } from "../src/bootstrap/commandRegistrars";
import { searchOmni } from "../src/bootstrap/quickActions";
import { lvLaunchpad } from "../src/libs/lv-notice-kit";
import { onExamEvent } from "../src/core/bus";

const ROOT = path.resolve(__dirname, "..");

function makeTestEnv(options: { seedActiveSession?: boolean; seedAllAnsweredSession?: boolean; seedRecite?: boolean } = {}) {
  const storage = new MemoryStorage();
  const q1 = { ...makeQuestion({ type: "single", stem: "回归测试题1：1+1=?", options: ["2", "3"], answer: "A", kp: "算术" }), blockId: "blk-1", rootId: "doc-1" };
  const q2 = { ...makeQuestion({ type: "single", stem: "回归测试题2：2+2=?", options: ["3", "4"], answer: "B", kp: "算术" }), blockId: "blk-2", rootId: "doc-1" };

  const transport: KernelTransport = {
    async post(endpoint) {
      if (endpoint === "/api/system/version") return { code: 0, msg: "", data: { version: "3.8.12" } };
      return { code: 0, msg: "", data: {} };
    },
  };
  const client = new KernelApiClient(transport);
  const app = new ExamApp({ client, storage });

  const bank = { id: "bank-1", name: "测试主库", category: "general" as const, createdAt: 1000 };
  vi.spyOn(app, "listBanks").mockReturnValue([bank]);
  vi.spyOn(app, "listQuestions").mockResolvedValue([q1, q2] as any);
  vi.spyOn(app, "dueQuestions").mockResolvedValue([]);
  vi.spyOn(app, "loadAux").mockImplementation(async (key: string) => {
    if (key === RECITE_ACTIVE_KEY && options.seedRecite) {
      return {
        bankId: "bank-1",
        qids: [q1.id, q2.id],
        cursor: 1,
        revealed: false,
        done: false,
        hint: 0,
        ratings: [3],
        sessionId: "recite-1",
        updatedAt: Date.now() + 5000,
      };
    }
    return await storage.load(key);
  });

  if (options.seedActiveSession || options.seedAllAnsweredSession) {
    const s = new PracticeSession([q1, q2], "quick");
    s.state.bankId = "bank-1";
    s.submit("A", 1200);
    if (options.seedAllAnsweredSession) {
      s.next();
      s.submit("B", 1300);
    }
    void storage.save(SESSION_KEY, s.state);
  }

  return { storage, app, q1, q2, bank };
}

describe("小驴考试默认落地主页面（绝不擅自直进做题界面）", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("1. 存在未完成练习会话（session/active）时，boot 仅恢复 session 供主页卡片展示且默认视图必须为 entry", async () => {
    const { app, q1, q2 } = makeTestEnv({ seedActiveSession: true });
    await app.init("test");

    const hydrateFn = (sessionLifecycleService as any).hydratePracticeBootResumables;
    expect(typeof hydrateFn).toBe("function");

    const res = await hydrateFn({
      app,
      activeBankId: "bank-1",
      questions: [q1, q2],
      loadQuestions: async () => [q1, q2],
      externalStartBusy: false,
      hasExplicitInitialTarget: false,
      pendingResumeSession: false,
    });

    expect(res.session).not.toBeNull();
    expect(res.session.phase).toBe("running");
    expect(res.resumeTargetView).toBe("entry");
  });

  it("2. 存在全题已答未结算会话时，boot 不提前 finish 或直进做题页，仍停留在 entry 等待点击继续做题", async () => {
    const { app, q1, q2 } = makeTestEnv({ seedAllAnsweredSession: true });
    await app.init("test");

    const hydrateFn = (sessionLifecycleService as any).hydratePracticeBootResumables;
    expect(typeof hydrateFn).toBe("function");

    const res = await hydrateFn({
      app,
      activeBankId: "bank-1",
      questions: [q1, q2],
      loadQuestions: async () => [q1, q2],
      externalStartBusy: false,
      hasExplicitInitialTarget: false,
      pendingResumeSession: false,
    });

    expect(res.session).not.toBeNull();
    expect(res.session.phase).toBe("running");
    expect(res.session.allAnswered()).toBe(true);
    expect(res.resumeTargetView).toBe("entry");
  });

  it("3. 存在未完成背诵快照（recite/active）时，boot 恢复背诵状态供主页展示且默认视图必须为 entry", async () => {
    const { app, q1, q2 } = makeTestEnv({ seedRecite: true });
    await app.init("test");

    const hydrateFn = (sessionLifecycleService as any).hydratePracticeBootResumables;
    expect(typeof hydrateFn).toBe("function");

    const res = await hydrateFn({
      app,
      activeBankId: "bank-1",
      questions: [q1, q2],
      loadQuestions: async () => [q1, q2],
      externalStartBusy: false,
      hasExplicitInitialTarget: false,
      pendingResumeSession: false,
    });

    expect(res.reciteSnapshot).not.toBeNull();
    expect(res.reciteSnapshot.cursor).toBe(1);
    expect(res.reciteIsNewer).toBe(true);
    expect(res.resumeTargetView).toBe("entry");
  });

  it("4. 仅当罗盘二级行动显式请求继续上次练习（pendingResumeSession=true）且无其他显式视图时才进入做题/背诵视图", async () => {
    const { app, q1, q2 } = makeTestEnv({ seedActiveSession: true });
    await app.init("test");

    const hydrateFn = (sessionLifecycleService as any).hydratePracticeBootResumables;
    expect(typeof hydrateFn).toBe("function");

    const explicitResume = await hydrateFn({
      app,
      activeBankId: "bank-1",
      questions: [q1, q2],
      loadQuestions: async () => [q1, q2],
      externalStartBusy: false,
      hasExplicitInitialTarget: false,
      pendingResumeSession: true,
    });
    expect(explicitResume.resumeTargetView).toBe("session");

    const overriddenByExplicitView = await hydrateFn({
      app,
      activeBankId: "bank-1",
      questions: [q1, q2],
      loadQuestions: async () => [q1, q2],
      externalStartBusy: false,
      hasExplicitInitialTarget: true,
      pendingResumeSession: true,
    });
    expect(overriddenByExplicitView.resumeTargetView).toBe("entry");
  });

  it("5. 顶栏图标、罗盘磁贴主入口、命令面板、全生态搜题库打开均指向主页面 entry（即使 Tab 已开在其它视图）", async () => {
    const { app } = makeTestEnv();
    const plugin = new LvExamPlugin({ app: {}, displayName: "小驴考试", id: "siyuan-exam" } as any);
    plugin.i18n = { "tab.practice": "小驴考试" };
    (plugin as any).appInitializing = false;
    (plugin as any).examApp = app;
    (plugin as any).settingUtils = { load: vi.fn().mockResolvedValue({}), get: () => undefined, set: vi.fn() };

    const viewsEmitted: string[] = [];
    const off = onExamEvent<{ view: string }>("open-view", (env) => {
      viewsEmitted.push(env.payload.view);
    });

    try {
      plugin.openPractice = vi.fn(() => true);

      let topBarCb: (() => void) | undefined;
      (plugin as any).addTopBar = vi.fn((opts: any) => {
        topBarCb = opts.callback;
        return document.createElement("div");
      });
      const commands: Record<string, () => void> = {};
      (plugin as any).addCommand = vi.fn((cmd: any) => {
        commands[cmd.langKey] = cmd.callback;
      });

      registerTopBar(plugin);
      registerLaunchpad(plugin);
      registerCommands(plugin);

      const tile = lvLaunchpad.getItems().find((i) => i.id === "siyuan-exam");
      expect(tile).toBeDefined();

      tile!.onClick();
      topBarCb?.();
      commands["command.openPractice"]?.();

      const omniItems = await searchOmni(plugin as any, "测试主库");
      expect(omniItems.length).toBeGreaterThan(0);
      omniItems[0].onClick?.();

      expect(viewsEmitted).toEqual(["entry", "entry", "entry", "entry"]);
    } finally {
      off();
    }
  });

  it("6. PracticeTab.svelte 启动恢复逻辑不再无条件跳转 session/recite，且订阅 resume-session 与传入背诵续做回调", () => {
    const practiceTabSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/PracticeTab.svelte"), "utf8");
    const entryViewSrc = fs.readFileSync(path.join(ROOT, "src/ui/practice/EntryStudioView.svelte"), "utf8");

    const bootStart = practiceTabSrc.indexOf("const boot = async () =>");
    const bootEnd = practiceTabSrc.indexOf("void boot();", bootStart);
    const bootBody = practiceTabSrc.slice(bootStart, bootEnd);

    expect(bootBody).toContain("hydratePracticeBootResumables");
    expect(bootBody).not.toMatch(/\bview\s*=\s*"session"/);
    expect(bootBody).not.toMatch(/\bview\s*=\s*"recite"/);
    expect(practiceTabSrc).toContain('onExamEvent("resume-session"');
    expect(entryViewSrc).toContain("继续背诵");
  });
});
