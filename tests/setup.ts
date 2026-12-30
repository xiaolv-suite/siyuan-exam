import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Vitest ESM 测试环境兼容：为 lv-notice-kit 等共享模块注入 require 并预注册 public/lv-kit-*.js 分包
const req = createRequire(import.meta.url);
if (typeof (globalThis as Record<string, unknown>).require !== "function") {
  (globalThis as Record<string, unknown>).require = req;
}

const isValidChunkEntry = (entry: unknown): boolean =>
  Boolean(
    entry &&
      typeof entry === "object" &&
      (typeof (entry as { init?: unknown }).init === "function" ||
        (typeof (entry as { protocol?: unknown }).protocol === "number" &&
          (entry as { protocol: number }).protocol >= 200)),
  );

const publicDir = resolve(import.meta.dirname, "..", "public");
if (existsSync(publicDir)) {
  const g = globalThis as Record<string, any>;
  g.__LV_KIT_CHUNKS__ = g.__LV_KIT_CHUNKS__ || {};
  const w = typeof window !== "undefined" ? (window as any) : null;
  if (w) {
    w.__LV_KIT_CHUNKS__ = w.__LV_KIT_CHUNKS__ || {};
  }
  for (const file of readdirSync(publicDir)) {
    // T-W4-01：lv-kit-runtime.js 是浏览器按需注入的外置 runtime IIFE，不是 __LV_KIT_CHUNKS__ 分包；
    // 排除在预注册循环外，避免在 vitest 全局安装 runtime 协议状态。
    if (/^lv-kit-(?!runtime).*\.js$/.test(file)) {
      const chunkName = file.replace(/\.js$/, "");
      const mod = req(resolve(publicDir, file));
      const modEntry = mod && mod.default ? mod.default : mod;
      const resolvedEntry = isValidChunkEntry(modEntry)
        ? modEntry
        : isValidChunkEntry(w?.__LV_KIT_CHUNKS__?.[chunkName])
          ? w.__LV_KIT_CHUNKS__[chunkName]
          : isValidChunkEntry(g.__LV_KIT_CHUNKS__[chunkName])
            ? g.__LV_KIT_CHUNKS__[chunkName]
            : null;
      if (resolvedEntry) {
        g.__LV_KIT_CHUNKS__[chunkName] = resolvedEntry;
        if (w) {
          w.__LV_KIT_CHUNKS__[chunkName] = resolvedEntry;
        }
      }
    }
  }
}
