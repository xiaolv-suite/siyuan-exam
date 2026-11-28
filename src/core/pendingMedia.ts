/**
 * 预览阶段待上传媒体内存暂存池 (Deferred Media Upload Store)
 * 原则：Excel / Word / ZIP / PDF 框选在解析预览阶段仅以 Blob + ObjectURL 在内存中渲染；
 * 只有当用户点击「确认入库」或「试导前 5 题」真正写入思源题块时，才调用 /api/asset/upload 落盘思源 assets/，
 * 彻底杜绝取消导入或反复预览产生海量孤儿图片附件。
 */

import type { Question } from "./types";
import { questionHash } from "./answer";

export interface PendingMediaAsset {
  previewUrl: string;
  blob: Blob;
  filename: string;
  mime: string;
  /** 可选原始字节（无 DOM/Blob.arrayBuffer 兼容兜底） */
  bytes?: Uint8Array;
  uploadedPath?: string;
}

export class PendingMediaRegistry {
  private entries = new Map<string, PendingMediaAsset>();
  private counter = 0;

  registerBytes(bytes: Uint8Array, filename: string, mime = "image/png"): string {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = typeof Blob !== "undefined" ? new Blob([copy], { type: mime }) : ({ size: copy.byteLength, type: mime } as unknown as Blob);
    return this.registerBlob(blob, filename, mime, copy);
  }

  registerBlob(blob: Blob, filename: string, mime?: string, bytes?: Uint8Array): string {
    const resolvedMime = mime || blob.type || "image/png";
    let previewUrl: string;
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      try {
        previewUrl = URL.createObjectURL(blob);
      } catch {
        previewUrl = `blob:lv-pending/${++this.counter}/${encodeURIComponent(filename)}`;
      }
    } else {
      previewUrl = `blob:lv-pending/${++this.counter}/${encodeURIComponent(filename)}`;
    }
    this.entries.set(previewUrl, {
      previewUrl,
      blob,
      filename: filename || `media-${this.counter}.png`,
      mime: resolvedMime,
      bytes,
    });
    return previewUrl;
  }

  registerExplicitUrl(previewUrl: string, blob: Blob, filename: string, mime?: string): string {
    this.entries.set(previewUrl, {
      previewUrl,
      blob,
      filename,
      mime: mime || blob.type || "image/png",
    });
    return previewUrl;
  }

  get(previewUrl: string): PendingMediaAsset | undefined {
    return this.entries.get(previewUrl);
  }

  has(previewUrl: string): boolean {
    return this.entries.has(previewUrl);
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      for (const url of this.entries.keys()) {
        if (url.startsWith("blob:") && !url.startsWith("blob:lv-pending/")) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            /* ignore */
          }
        }
      }
    }
    this.entries.clear();
  }
}

/**
 * 扫描待正式入库的试题文本（stem / options / analysis / expansion），
 * 仅对其实际引用的暂存预览 URL 调 uploadAsset 上传思源 assets/，并替换为真实路径。
 */
export async function resolvePendingMediaForCommit(
  questions: readonly Question[],
  registry: PendingMediaRegistry,
  uploadAsset: (file: Blob, filename: string) => Promise<string>,
): Promise<{ questions: Question[]; uploadedCount: number; failedCount: number }> {
  if (!questions.length || registry.size === 0) {
    return { questions: [...questions], uploadedCount: 0, failedCount: 0 };
  }

  // 收集本次真正要入库的题目中引用的所有 pending previewUrl
  const neededUrls = new Set<string>();
  const urlRe = /!\[[^\]]*\]\(([^)\s]+)\)/g;
  const collect = (text?: string) => {
    if (!text) return;
    for (const m of text.matchAll(urlRe)) {
      const url = m[1]?.trim();
      if (url && registry.has(url)) {
        neededUrls.add(url);
      }
    }
  };
  for (const q of questions) {
    collect(q.stem);
    collect(q.analysis);
    collect(q.expansion);
    for (const opt of q.options ?? []) collect(opt);
  }

  if (neededUrls.size === 0) {
    return { questions: [...questions], uploadedCount: 0, failedCount: 0 };
  }

  let uploadedCount = 0;
  let failedCount = 0;
  const resolvedMap = new Map<string, string>();

  for (const url of neededUrls) {
    const asset = registry.get(url);
    if (!asset) continue;
    if (asset.uploadedPath) {
      resolvedMap.set(url, asset.uploadedPath);
      continue;
    }
    try {
      const uploaded = await uploadAsset(asset.blob, asset.filename);
      if (uploaded && uploaded.trim()) {
        const cleanPath = uploaded.trim();
        asset.uploadedPath = cleanPath;
        resolvedMap.set(url, cleanPath);
        uploadedCount++;
      } else {
        failedCount++;
      }
    } catch {
      failedCount++;
    }
  }

  if (resolvedMap.size === 0) {
    return { questions: [...questions], uploadedCount, failedCount };
  }

  const replaceUrls = (text: string): string => {
    let out = text;
    for (const [fromUrl, toPath] of resolvedMap) {
      if (out.includes(fromUrl)) {
        out = out.split(fromUrl).join(toPath);
      }
    }
    return out;
  };

  const resolvedQuestions = questions.map((q) => {
    const nextStem = replaceUrls(q.stem ?? "");
    const nextOpts = (q.options ?? []).map((o) => replaceUrls(o));
    const nextAna = q.analysis != null ? replaceUrls(q.analysis) : undefined;
    const nextExp = q.expansion != null ? replaceUrls(q.expansion) : undefined;
    const changed =
      nextStem !== q.stem ||
      nextAna !== q.analysis ||
      nextExp !== q.expansion ||
      nextOpts.some((o, i) => o !== q.options[i]);
    if (!changed) return q;
    return {
      ...q,
      stem: nextStem,
      options: nextOpts,
      analysis: nextAna,
      expansion: nextExp,
      hash: questionHash(nextStem, nextOpts),
    };
  });

  return { questions: resolvedQuestions, uploadedCount, failedCount };
}
