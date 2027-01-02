import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "path";
import ts from "typescript";
import { defineConfig, type Plugin } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import fg from "fast-glob";

import vitePluginYamlI18n from "./yaml-plugin.js";
import { useLiveReload } from "./scripts/siyuan_live_reload.js";

const env = process.env;
const isSrcmap = env.VITE_SOURCEMAP === "inline";
const isDev = env.NODE_ENV === "development";
const ALLOWED_CHUNKS = [
  "libs",
  "sheetjs",
  "pdfjs",
  "practice",
  "mock",
  "report",
  "print-pro",
  "paper-assemble",
  "pdf-crop",
  "studio-market",
  "studio-ai",
  "studio-materials",
  "studio-import",
  "bank-manager",
  "recite",
  "wrongbook",
  "samples",
  "analysis",
  "diary-footprint",
];
const chunkTarget = ALLOWED_CHUNKS.includes(env.VITE_CHUNK ?? "") ? env.VITE_CHUNK! : "";
const isUiChunk = [
  "practice",
  "mock",
  "report",
  "paper-assemble",
  "pdf-crop",
  "studio-market",
  "studio-ai",
  "studio-materials",
  "studio-import",
  "bank-manager",
  "recite",
  "wrongbook",
].includes(chunkTarget);
const needsAlias = isUiChunk || chunkTarget === "print-pro" || chunkTarget === "samples" || chunkTarget === "analysis" || chunkTarget === "libs" || chunkTarget === "diary-footprint";
// W5-B2 路径 C 第二轮：analysis / print-pro / samples 仅经少量 helper 间接依赖 notice-kit，
 // 与 UI 分包一样外置到主包已经同步暴露的 window.__lvExamNoticeKit，避免每包重复内联整份 notice-kit。
const externalizesNoticeKit = isUiChunk || ["analysis", "print-pro", "samples"].includes(chunkTarget) || chunkTarget === "diary-footprint";
// W5-B2 路径 C 第三轮：共享 kit 库去重（主包 index.js 启动时写入 canonical sharedSlots；
// UI chunk / libs 构建期以虚拟代理读取同槽，不新增 window 字符串全局键）。
const EXAM_SHARED_UI_LIBS = [
  { name: "lv-ai-gate", target: "src/libs/lv-ai-gate.ts", slot: "plugin.siyuan-exam.lv-ai-gate", exports: ["LvAiPolicyBlockedError", "assertLvAiChannelAllowed", "resolveLvAiDestinationLabel"] },
  { name: "ecosystem-bridge-kit", target: "src/libs/ecosystem-bridge-kit.ts", slot: "plugin.siyuan-exam.ecosystem-bridge-kit", exports: ["callBridgeOutcome", "createBridgeCallerProofSession", "getBridgeSafely", "logCheckinEventOutcome"] },
  { name: "lv-ui-prefs", target: "src/libs/lv-ui-prefs.ts", slot: "plugin.siyuan-exam.lv-ui-prefs", exports: ["resolveEffectiveMotion"] },
];
const EXAM_SHARED_LIBS_CHUNK = [
  { name: "lv-secret-host", target: "src/libs/lv-secret-host.ts", slot: "plugin.siyuan-exam.lv-secret-host", exports: ["getLvSecretHostService"], chunks: ["libs"] },
];
// 共享 kit 外置到 window.__lvLibs（chunks/libs.js 单份提供），避免每个分包各打一份 lv-ai-router。
const SHARED_LIB_GLOBALS: Record<string, string> = {
  "lv-ai-router": "__lvLibs.lvAiRouter",
};
function resolveSharedLibGlobal(id: string): string | undefined {
  const normalized = String(id).replace(/\\/g, "/").replace(/\.ts$/, "");
  if (!/(?:^|\/)(?:libs|ai)\//.test(normalized)) return undefined;
  const base = normalized.split("/").pop() ?? "";
  return SHARED_LIB_GLOBALS[base];
}
// 内核只读 MCP（lv_exam）：VITE_BUILD_TARGET=kernel 产出根目录 kernel.js；前端 app/chunks 构建路径不变。
const buildTarget = env.VITE_BUILD_TARGET === "kernel" ? "kernel" : "app";

const outputDir = isDev ? "dev" : "dist";
const pluginManifest = JSON.parse(readFileSync(resolve(import.meta.dirname, "plugin.json"), "utf8"));
const packageImageTargets = [
    ["icon", "icon.png"],
    ["preview", "preview.png"],
].flatMap(([field, legacyName]) => {
    const fileName = pluginManifest[field] || (existsSync(legacyName) ? legacyName : "");
    return fileName ? [{ src: `./${fileName}`, dest: "./" }] : [];
});
console.log("isDev=>", isDev);
console.log("outputDir=>", outputDir);

function resolveReleaseZipMtime(): Date {
    const envEpoch = Number.parseInt(process.env.SOURCE_DATE_EPOCH || "", 10);
    if (Number.isFinite(envEpoch) && envEpoch > 0) return new Date(envEpoch * 1000);
    const calver = /^(\d{4})\.(\d{1,2})\.(\d{1,3})(?:$|[.-])/.exec(String(pluginManifest.version || ""));
    if (calver) {
        // CalVer third segment is a release sequence, not a day-of-month.
        // Anchor to the release month's last day 12:00 UTC and step monotonically
        // at DOS 2-second precision when the sequence exceeds days in month.
        // 2026.12.31 -> 2026-12-31T12:00:00Z; 2026.12.61 -> 2026-12-31T12:01:00Z.
        const year = Number(calver[1]);
        const month = Number(calver[2]);
        const patch = Number(calver[3]);
        if (year >= 2000 && month >= 1 && month <= 12 && patch >= 0) {
            const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
            if (patch <= lastDay) {
                return new Date(Date.UTC(year, month - 1, Math.max(1, patch), 12, 0, 0));
            }
            const extraSeconds = (patch - lastDay) * 2;
            return new Date(Date.UTC(year, month - 1, lastDay, 12, 0, 0) + extraSeconds * 1000);
        }
    }
    return new Date(Date.UTC(2026, 0, 1, 12, 0, 0));
}
const RELEASE_ZIP_MTIME = resolveReleaseZipMtime();
function deterministicZipPack(options: { inDir: string; outDir: string; outFileName: string }): Plugin {
    return {
        name: "deterministic-zip-pack",
        apply: "build",
        enforce: "post",
        closeBundle: {
            sequential: true,
            async handler() {
                const req = createRequire(import.meta.url);
                const jszipPath = req.resolve("jszip", { paths: [req.resolve("vite-plugin-zip-pack")] });
                const JSZip = req(jszipPath);
                const zip = new JSZip();
                function addDir(dir: string, zipFolder: any) {
                    const entries = readdirSync(dir).sort();
                    for (const entry of entries) {
                        const fullPath = resolve(dir, entry);
                        const stat = statSync(fullPath);
                        if (stat.isDirectory()) {
                            zipFolder.file(entry, null, { dir: true, date: RELEASE_ZIP_MTIME });
                            addDir(fullPath, zipFolder.folder(entry));
                        } else {
                            zipFolder.file(entry, readFileSync(fullPath), { date: RELEASE_ZIP_MTIME });
                        }
                    }
                }
                addDir(resolve(options.inDir), zip);
                const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
                writeFileSync(resolve(options.outDir, options.outFileName), buffer);
                const digest = createHash("sha256").update(buffer).digest("hex");
                console.log(`  - Deterministic package.zip generated (${buffer.length} bytes, SHA-256: ${digest})`);
            },
        },
    };
}

export default defineConfig(buildTarget === "kernel" ? {
    build: {
        outDir: outputDir,
        emptyOutDir: false,
        minify: true,
        sourcemap: isSrcmap ? "inline" : false,
        lib: {
            entry: resolve(import.meta.dirname, "src/kernel.ts"),
            name: "LvExamKernel",
            fileName: () => "kernel.js",
            formats: ["iife"],
        },
        rollupOptions: {
            plugins: [
                // W5-B2 路径 C 第二轮：kernel 依赖图只用到 notice-kit 两个纯 helper；把静态导入重定向到
                // 轻量本地替身，避免整份 lv-notice-kit 被打进 goja 独立运行的 kernel.js。
                kernelNoticeKitFallback(),
                ...(isDev ? [
                    watchExternalFiles(["src/kernel.ts", "src/libs/lv-kernel-mcp.ts"])
                ] : [
                    cleanupDistFiles({
                        patterns: ["i18n/*.yaml", "i18n/*.md"],
                        distDir: outputDir
                    }),
                    deterministicZipPack({
                        inDir: "./dist",
                        outDir: "./",
                        outFileName: "package.zip"
                    })
                ]),
            ],
            external: [],
            output: {
                entryFileNames: "kernel.js",
            },
        },
    }
} : chunkTarget ? {
    resolve: needsAlias ? {
        alias: {
            "@": resolve(import.meta.dirname, "src"),
        },
    } : undefined,
    plugins: [
        ...(externalizesNoticeKit ? [...(isUiChunk ? [svelte()] : []), externalizeExamNoticeKit()] : []),
        ...externalizeExamSharedLibsForChunk(),
    ],
    define: {
        "process.env.DEV_MODE": JSON.stringify(isDev),
        "process.env.NODE_ENV": JSON.stringify(env.NODE_ENV),
        "__LV_EXAM_DEV__": JSON.stringify(isDev),
        "__LV_VERSION__": JSON.stringify(pluginManifest.version),
    },
    build: {
        outDir: outputDir,
        emptyOutDir: false,
        minify: true,
        sourcemap: isSrcmap ? "inline" : false,
        lib: {
            entry: resolve(import.meta.dirname, `src/chunks/${chunkTarget}.ts`),
            name: `lvChunk_${chunkTarget.replace(/[^a-zA-Z0-9_]/g, "_")}`,
            fileName: () => `chunks/${chunkTarget}.js`,
            formats: ["iife"],
            ...(isUiChunk ? { cssFileName: chunkTarget } : {}),
        },
        rollupOptions: {
            external: (id: string) => {
                if (chunkTarget !== "libs" && resolveSharedLibGlobal(id)) return true;
                return isUiChunk && [
                    "siyuan",
                    "process",
                    "xlsx",
                    "pdfjs-dist",
                    "pdfjs-dist/build/pdf.mjs",
                    "pdfjs-dist/build/pdf.worker.mjs",
                ].includes(id);
            },
            output: {
                entryFileNames: `chunks/${chunkTarget}.js`,
                ...(isUiChunk ? {
                    assetFileNames: (assetInfo) => assetInfo.name?.endsWith(".css") ? `chunks/${chunkTarget}[extname]` : (assetInfo.name ?? "asset"),
                } : {}),
                globals: (id: string) => id === "siyuan"
                    ? "__lvSiyuan"
                    : id === "process"
                        ? "process"
                        : (resolveSharedLibGlobal(id) ?? "__lvExternal"),
            },
        },
    },
} : {
    resolve: {
        alias: {
            "@": resolve(import.meta.dirname, "src"),
        }
    },

    plugins: [
        svelte(),

        vitePluginYamlI18n({
            inDir: "public/i18n",
            outDir: `${outputDir}/i18n`
        }),

        viteStaticCopy({
            targets: [
                ...packageImageTargets,
                { src: "./README*.md", dest: "./" },
                { src: "./plugin.json", dest: "./" },
            ],
        }),

        // 生产构建后打包 package.zip（26.3：单一发布命令；失败构建不留伪产物）
        ...(isDev ? [] : [deterministicZipPack({
            inDir: "./dist",
            outDir: "./",
            outFileName: "package.zip"
        })]),
    ],

    define: {
        "process.env.DEV_MODE": JSON.stringify(isDev),
        "process.env.NODE_ENV": JSON.stringify(env.NODE_ENV),
        // 日志门禁：生产构建 info/debug 折叠清除（对齐 core/logger.ts 头部契约）
        "__LV_EXAM_DEV__": JSON.stringify(isDev),
        "__LV_VERSION__": JSON.stringify(pluginManifest.version),
    },

    build: {
        outDir: outputDir,
        emptyOutDir: false,
        minify: true,
        sourcemap: isSrcmap ? "inline" : false,

        lib: {
            entry: resolve(import.meta.dirname, "src/index.ts"),
            fileName: () => "index.js",
            cssFileName: "index",
            formats: ["cjs"],
        },
        rollupOptions: {
            plugins: isDev ? [
                useLiveReload({ outputDir }),
                watchExternalFiles([
                    "public/i18n/**",
                    "./README*.md",
                    "./plugin.json"
                ])
            ] : [
                cleanupDistFiles({
                    patterns: ["i18n/*.yaml", "i18n/*.md"],
                    distDir: outputDir
                }),
            ],

            external: [
                "siyuan",
                "process",
                "xlsx",
                "pdfjs-dist",
                "pdfjs-dist/build/pdf.mjs",
                "pdfjs-dist/build/pdf.worker.mjs",
            ],

            output: {
                entryFileNames: "[name].js",
                assetFileNames: (assetInfo) => assetInfo.name ?? "asset",
                // 思源 browser/mobile 前端的插件沙箱没有 window.require（Node），
                // 动态 import 产出的相对 chunk 在真机 browser-desktop 曾加载失败；
                // 保持单文件发行，同时允许入口按需求值。
                codeSplitting: false,
            },
        },
    }
});

function kernelNoticeKitFallback(): Plugin {
    const targetAbs = resolve(import.meta.dirname, "src/libs/lv-notice-kit.ts").replace(/\\/g, "/");
    const fallback = resolve(import.meta.dirname, "src/kernel/notice-kit-fallback.ts").replace(/\\/g, "/");
    const isNoticeKit = (source: string, importer?: string): boolean => {
        if (source === "@/libs/lv-notice-kit" || source === "@/libs/lv-notice-kit.ts") return true;
        if (!importer) return false;
        if (!source.endsWith("lv-notice-kit") && !source.endsWith("lv-notice-kit.ts")) return false;
        const resolved = resolve(dirname(importer), source).replace(/\\/g, "/");
        return resolved === targetAbs || `${resolved}.ts` === targetAbs;
    };
    return {
        name: "kernel-notice-kit-fallback",
        enforce: "pre",
        resolveId(source, importer) {
            return isNoticeKit(source, importer) ? fallback : null;
        },
    };
}

function externalizeExamNoticeKit(): Plugin {
    const targetAbs = resolve(import.meta.dirname, "src/libs/lv-notice-kit.ts").replace(/\\/g, "/");
    const VIRTUAL_ID = "\0virtual:lv-exam-notice-kit";
    const collectValueExports = (): string[] => {
        const src = readFileSync(targetAbs, "utf8");
        const sf = ts.createSourceFile(targetAbs, src, ts.ScriptTarget.Latest, true);
        const names = new Set<string>();
        for (const st of sf.statements) {
            const mods = ts.canHaveModifiers(st) ? (ts.getModifiers(st) ?? []) : [];
            const isExported = mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
            if (!isExported) {
                if (ts.isExportDeclaration(st) && !st.isTypeOnly && st.exportClause && ts.isNamedExports(st.exportClause)) {
                    for (const el of st.exportClause.elements) {
                        if (!el.isTypeOnly) names.add(el.name.text);
                    }
                }
                continue;
            }
            if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) {
                if (st.name) names.add(st.name.text);
            } else if (ts.isVariableStatement(st)) {
                for (const decl of st.declarationList.declarations) {
                    if (ts.isIdentifier(decl.name)) names.add(decl.name.text);
                }
            }
        }
        return [...names];
    };
    return {
        name: "externalize-exam-notice-kit",
        enforce: "pre",
        resolveId(source, importer) {
            if (source === "@/libs/lv-notice-kit") {
                return VIRTUAL_ID;
            }
            if (importer && (source.endsWith("/lv-notice-kit") || source.endsWith("/lv-notice-kit.ts"))) {
                const resolved = resolve(dirname(importer), source).replace(/\\/g, "/");
                if (resolved === targetAbs || `${resolved}.ts` === targetAbs) {
                    return VIRTUAL_ID;
                }
            }
            return null;
        },
        load(id) {
            if (id !== VIRTUAL_ID) return null;
            this.addWatchFile(targetAbs);
            const exports = collectValueExports();
            const lines = [
                "const __kit = (typeof globalThis !== 'undefined' && globalThis.__lvExamNoticeKit) || (typeof window !== 'undefined' && window.__lvExamNoticeKit) || {};",
                ...exports.map((name) => `export const ${name} = __kit.${name};`),
            ];
            return lines.join("\n");
        },
    };
}

/**
 * W5-B2 路径 C 第三轮：把 UI chunk / libs 对共享 kit 库的导入重定向到虚拟代理模块，
 * 运行时直接读取 canonical Symbol.for("xiaolv.runtime.v2").sharedSlots 中主包启动时写入的槽位
 * （inline 读取避免每个 chunk 都打入 lv-shared-slots 依赖），不新增任何 window 字符串全局键。
 */
function externalizeExamSharedLib(name: string, targetRel: string, slot: string, valueExports: readonly string[]): Plugin {
    const targetAbs = resolve(import.meta.dirname, targetRel).replace(/\\/g, "/");
    const basename = targetRel.split("/").pop()!.replace(/\.ts$/, "");
    const VIRTUAL_ID = `\0virtual:exam-shared-${name}`;
    const isTargetImport = (source: string, importer?: string): boolean => {
        const normalizedSource = String(source).replace(/\\/g, "/");
        if (normalizedSource === targetAbs || normalizedSource === targetAbs.replace(/\.ts$/, "")) return true;
        if (normalizedSource === `@/libs/${basename}` || normalizedSource === `@/libs/${basename}.ts`) return true;
        if (importer && (source.startsWith("./") || source.startsWith("../"))) {
            const resolved = resolve(dirname(importer), source).replace(/\\/g, "/");
            return resolved === targetAbs || `${resolved}.ts` === targetAbs;
        }
        return false;
    };
    return {
        name: `externalize-exam-shared-${name}`,
        enforce: "pre",
        resolveId(source, importer) {
            return isTargetImport(source, importer) ? VIRTUAL_ID : null;
        },
        load(id) {
            if (id !== VIRTUAL_ID) return null;
            this.addWatchFile(targetAbs);
            const lines = [
                `const __state = (typeof globalThis !== "undefined" ? globalThis : window)[Symbol.for("xiaolv.runtime.v2")];`,
                `const __slots = __state && __state.sharedSlots;`,
                `const __rec = __slots && typeof __slots.get === "function" ? __slots.get(${JSON.stringify(slot)}) : null;`,
                `const __kit = (__rec && __rec.value) || {};`,
                // 只导出主包共享注册表实际提供的值导出，避免生成大量未用 export 造成 Rollup 保留属性读取。
                ...valueExports.map((exp) => `export const ${exp} = __kit.${exp};`),
            ];
            return lines.join("\n");
        },
    };
}

function externalizeExamSharedLibsForChunk(): Plugin[] {
    const active = [
        ...(isUiChunk ? EXAM_SHARED_UI_LIBS : []),
        ...EXAM_SHARED_LIBS_CHUNK.filter((lib) => lib.chunks.includes(chunkTarget)),
    ];
    return active.map(({ name, target, slot, exports }) => externalizeExamSharedLib(name, target, slot, exports));
}

function watchExternalFiles(patterns: string[]): Plugin {
    return {
        name: "watch-external",
        async buildStart() {
            const files = await fg(patterns);
            for (const file of files) {
                this.addWatchFile(file);
            }
        }
    };
}

/**
 * Clean up some dist files after compiled
 * @author frostime
 */
function cleanupDistFiles(options: { patterns: string[]; distDir: string }): Plugin {
    const {
        patterns,
        distDir
    } = options;

    return {
        name: "rollup-plugin-cleanup",
        enforce: "post",
        writeBundle: {
            sequential: true,
            order: "post" as const,
            async handler() {
                const fg = await import("fast-glob");
                const fs = await import("fs");
                const distPatterns = patterns.map(pat => `${distDir}/${pat}`);
                const files = await fg.default(distPatterns, {
                    dot: true,
                    absolute: true,
                    onlyFiles: false
                });
                for (const file of files) {
                    try {
                        if (fs.default.existsSync(file)) {
                            const stat = fs.default.statSync(file);
                            if (stat.isDirectory()) {
                                fs.default.rmSync(file, { recursive: true });
                            } else {
                                fs.default.unlinkSync(file);
                            }
                        }
                    } catch (error) {
                        console.error("Failed to clean up:", file, error);
                    }
                }
            }
        }
    };
}
