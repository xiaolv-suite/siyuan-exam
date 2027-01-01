import { describe, it, expect, beforeEach } from "vitest";
import { AI_SECRET_NAME, saveAiSecretToHost, resolveAiKey, clearRuntimeAiSecret } from "@/ai/secrets";
import { getLvSecretHostService } from "@/libs/lv-secret-host";

type SecretItem = { name: string; value: string; [key: string]: unknown };

function createStatefulBackend(initial: SecretItem[]) {
    let items: SecretItem[] = initial.map((it) => ({ ...it }));
    const calls: Array<{ url: string; body: any }> = [];
    const handle = async (url: string, body: any) => {
        await new Promise((r) => setTimeout(r, 6));
        calls.push({ url, body });
        if (url === "/api/system/getConf") {
            await new Promise((r) => setTimeout(r, 6));
            return {
                code: 0,
                data: { conf: { secrets: { items: items.map((it) => ({ ...it })) } } },
            };
        }
        if (url === "/api/setting/setSecrets") {
            items = Array.isArray(body?.items) ? body.items.map((it: any) => ({ ...it })) : [];
            return {
                code: 0,
                data: { items: items.map((it) => ({ ...it })) },
            };
        }
        return { code: 0, data: null };
    };
    const postApi = async (url: string, data?: unknown) => handle(url, data);
    const fetchImpl = (async (url: string, init?: any) => {
        let body: any;
        try {
            body = init?.body ? JSON.parse(String(init.body)) : {};
        } catch {
            body = {};
        }
        const res = await handle(String(url), body);
        return {
            ok: true,
            status: 200,
            json: async () => res,
        };
    }) as unknown as typeof fetch;
    return {
        calls,
        postApi,
        fetchImpl,
        getItems: () => items.map((it) => ({ ...it })),
    };
}

describe("B4 exam 密钥写入迁移 lv-secret-host 加锁入口回归", () => {
    beforeEach(() => {
        clearRuntimeAiSecret();
    });

    it("合并保留其他插件槽位，空值删除本插件槽位且不破坏其他槽位", async () => {
        const backend = createStatefulBackend([{ name: "other-plugin-key", value: "keep-me" }]);

        await saveAiSecretToHost("sk-host-key-1", backend.postApi);
        expect(backend.getItems()).toEqual([
            { name: "other-plugin-key", value: "keep-me" },
            { name: AI_SECRET_NAME, value: "sk-host-key-1" },
        ]);
        expect(resolveAiKey({})).toBe("sk-host-key-1");

        await saveAiSecretToHost("   ", backend.postApi);
        expect(backend.getItems()).toEqual([{ name: "other-plugin-key", value: "keep-me" }]);
        expect(resolveAiKey({})).toBe("");
    });

    it("getConf 失败时拒绝写入并抛错，不调用 setSecrets、不清空既有运行时语义", async () => {
        const calls: string[] = [];
        const failingPost = async (url: string) => {
            calls.push(url);
            return { code: 1, msg: "offline" };
        };
        await expect(saveAiSecretToHost("sk-should-not-write", failingPost)).rejects.toThrow();
        expect(calls).toEqual(["/api/system/getConf"]);
        expect(resolveAiKey({})).toBe("");
    });

    it("setSecrets 返回非零 code 时抛错且不更新运行时缓存", async () => {
        const calls: string[] = [];
        const failingSetPost = async (url: string) => {
            calls.push(url);
            if (url === "/api/system/getConf") {
                return { code: 0, data: { conf: { secrets: { items: [{ name: "other-plugin-key", value: "keep-me" }] } } } };
            }
            return { code: 500, msg: "boom" };
        };
        await expect(saveAiSecretToHost("sk-fail", failingSetPost)).rejects.toThrow();
        expect(calls).toEqual(["/api/system/getConf", "/api/setting/setSecrets"]);
        expect(resolveAiKey({})).toBe("");
    });

    it("并发交错写入 exam 槽位与其他插件槽位时两槽位都保留（不丢更新）", async () => {
        const backend = createStatefulBackend([{ name: "base-key", value: "keep-base" }]);
        const service = getLvSecretHostService();
        const otherSession = service.installSession("other-plugin", ["other_slot"]);
        try {
            const examWrite = saveAiSecretToHost("sk-interleaved", backend.postApi);
            const otherWrite = otherSession.saveSlots(
                { other_slot: "other-interleaved" },
                { fetch: backend.fetchImpl, source: "concurrency-test" },
            );
            const [examRes, otherRes] = await Promise.allSettled([examWrite, otherWrite]);
            expect(examRes.status).toBe("fulfilled");
            expect(otherRes.status).toBe("fulfilled");
            if (otherRes.status === "fulfilled") expect(otherRes.value.ok).toBe(true);

            const items = backend.getItems();
            expect(items).toEqual(expect.arrayContaining([
                { name: "base-key", value: "keep-base" },
                { name: AI_SECRET_NAME, value: "sk-interleaved" },
            ]));
            expect(items.find((it) => it.name === "other_slot")?.value).toBe("other-interleaved");
            expect(items.filter((it) => it.name === AI_SECRET_NAME)).toHaveLength(1);
            expect(items.filter((it) => it.name === "other_slot")).toHaveLength(1);
            expect(resolveAiKey({})).toBe("sk-interleaved");
        } finally {
            otherSession.dispose();
        }
    });

    it("连续两个并发 exam 密码写入保持串行且最终仅保留一个槽位（无重复）", async () => {
        const backend = createStatefulBackend([{ name: "other-plugin-key", value: "keep-me" }]);
        const results = await Promise.allSettled([
            saveAiSecretToHost("sk-writer-a", backend.postApi),
            saveAiSecretToHost("sk-writer-b", backend.postApi),
        ]);
        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
        const items = backend.getItems();
        expect(items.filter((it) => it.name === AI_SECRET_NAME)).toHaveLength(1);
        expect(items.find((it) => it.name === "other-plugin-key")?.value).toBe("keep-me");
    });
});
