import { describe, it, expect, vi } from "vitest";
import { AppSyncExportService } from "../src/domain/appSyncExportService";
import { CardBridgeService } from "../src/domain/cardBridgeService";

/**
 * 12.9 E2E 暴露：思源进驾驶舱时 dueQuestions 只读路径调用 ensureDeck ->
 * /api/flashcard/saveEntity 在 SiYuan 3.9 返回 200 空包，JSON 解析失败被传输层
 * 判为 retryable 并把 kernelOnline 误置 false；随后 searchSiyuanDocs 直接返回 []
 * 导致「思源出题」永远搜不到文档。
 *
 * 回归要求：
 * 1) 只读搜索不得依赖缓存的内核在线标志；
 * 2) 只读 dueQuestions 不得创建卡组（创建只发生在转闪卡/建卡路径）。
 */
describe("exam offline flag regressions", () => {
  it("searchSiyuanDocs 在 kernelOnline=false 时仍会查询内核（避免误判离线静默空结果）", async () => {
    const sql = vi.fn(async () => [
      { id: "d1", content: "公式图片与超级块测试", hpath: "/公式图片与超级块测试", box: "nb1" },
    ]);
    const fakeApp = {
      kernelOnline: false,
      bridge: { sql },
    } as unknown as ConstructorParameters<typeof AppSyncExportService>[0];

    const svc = new AppSyncExportService(fakeApp);
    const docs = await svc.searchSiyuanDocs("公式图片与超级块测试");

    expect(docs).toHaveLength(1);
    expect(docs[0]?.title).toBe("公式图片与超级块测试");
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("dueQuestions 在卡组不存在时返回空且不创建卡组", async () => {
    const getRiffDecks = vi.fn(async () => []);
    const createRiffDeck = vi.fn(async () => "created");
    const fakeApp = {
      kernelOnline: true,
      bridge: { getRiffDecks, createRiffDeck },
    } as unknown as ConstructorParameters<typeof CardBridgeService>[0];

    const svc = new CardBridgeService(fakeApp);
    await expect(svc.dueQuestions("示例题库", [])).resolves.toEqual([]);
    expect(getRiffDecks).toHaveBeenCalledTimes(1);
    expect(createRiffDeck).not.toHaveBeenCalled();
  });
});
