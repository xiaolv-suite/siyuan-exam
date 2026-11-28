/**
 * 零依赖 ZIP 解压与多媒体解析器（下沉至 chunks/sheetjs.js，主包 dist/index.js +0 KiB）
 * 覆盖：
 * 1. 通用 ZIP 读取（Central Directory + Bit-3 Data Descriptor 容错 + DecompressionStream("deflate-raw")）；
 * 2. Excel (.xlsx) 传统浮动图（xl/drawings/drawing*.xml + xl/media/* 锚定行列）；
 * 3. Excel / WPS (.xlsx) 单元格内嵌图（=DISPIMG("ID_xxx", ...) + xl/cellimages.xml）；
 * 4. 标准 .zip 图文题库包（Excel/CSV/TSV/MD + images/ 媒体目录匹配）。
 */

export interface ZipRawEntry {
  fileName: string;
  compression: number;
  compressedSize: number;
  dataOffset: number;
}

export interface ExtractedMediaFile {
  name: string;
  path: string;
  mime: string;
  bytes: Uint8Array;
}

export interface XlsxExtractedImages {
  /** sheetName -> Map<`${row0}:${col0}`, ExtractedMediaFile[]> */
  bySheet: Map<string, Map<string, ExtractedMediaFile[]>>;
  totalImages: number;
}

export interface ZipQuestionBundle {
  isSyNativePackage: boolean;
  /** 主导入文件（优先 xlsx > xls > csv/tsv > md/txt/gift/aiken） */
  primaryFile?: {
    name: string;
    kind: "xlsx" | "csv" | "text";
    bytes: Uint8Array;
  };
  /** 全部可匹配图片资源（已按归一化相对路径与 basename 索引） */
  images: ExtractedMediaFile[];
  imageLookup: Map<string, ExtractedMediaFile>;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

export function guessMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "application/octet-stream";
}

export async function decompressZipPayload(compression: number, payload: Uint8Array): Promise<Uint8Array | null> {
  if (compression === 0) return payload;
  if (compression !== 8) return null;
  if (typeof DecompressionStream !== "undefined") {
    try {
      const ds = new DecompressionStream("deflate-raw");
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(payload.byteLength);
      copy.set(payload);
      const writePromise = writer.write(copy).then(() => writer.close());
      const resPromise = new Response(ds.readable).arrayBuffer();
      const [, ab] = await Promise.all([writePromise, resPromise]);
      return new Uint8Array(ab);
    } catch {
      /* ignore and try fallback */
    }
  }
  return null;
}

function findZipEntriesFromCentralDirectory(bytes: Uint8Array): Map<string, ZipRawEntry> | null {
  const minPos = Math.max(0, bytes.length - 65558);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;
  const cdOffset = readU32LE(bytes, eocdOffset + 16);
  const totalEntries = readU16LE(bytes, eocdOffset + 10);
  if (cdOffset >= bytes.length) return null;

  const entries = new Map<string, ZipRawEntry>();
  const decoder = new TextDecoder();
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries && pos + 46 <= bytes.length; idx++) {
    if (bytes[pos] !== 0x50 || bytes[pos + 1] !== 0x4b || bytes[pos + 2] !== 0x01 || bytes[pos + 3] !== 0x02) break;
    const compression = readU16LE(bytes, pos + 10);
    const compressedSize = readU32LE(bytes, pos + 20);
    const fnLen = readU16LE(bytes, pos + 28);
    const extraLen = readU16LE(bytes, pos + 30);
    const commentLen = readU16LE(bytes, pos + 32);
    const localHeaderOffset = readU32LE(bytes, pos + 42);
    const fileName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + fnLen)).replace(/\\/g, "/");
    if (
      localHeaderOffset + 30 <= bytes.length &&
      bytes[localHeaderOffset] === 0x50 &&
      bytes[localHeaderOffset + 1] === 0x4b &&
      bytes[localHeaderOffset + 2] === 0x03 &&
      bytes[localHeaderOffset + 3] === 0x04
    ) {
      const lfhFnLen = readU16LE(bytes, localHeaderOffset + 26);
      const lfhExtraLen = readU16LE(bytes, localHeaderOffset + 28);
      const dataOffset = localHeaderOffset + 30 + lfhFnLen + lfhExtraLen;
      entries.set(fileName, { fileName, compression, compressedSize, dataOffset });
    }
    pos += 46 + fnLen + extraLen + commentLen;
  }
  return entries.size > 0 ? entries : null;
}

function findNextZipRecordOffset(bytes: Uint8Array, start: number): number {
  for (let i = start; i <= bytes.length - 4; i++) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b) {
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];
      if ((b2 === 0x07 && b3 === 0x08) || (b2 === 0x03 && b3 === 0x04) || (b2 === 0x01 && b3 === 0x02)) return i;
    }
  }
  return bytes.length;
}

function findZipEntriesFromLocalHeaders(bytes: Uint8Array): Map<string, ZipRawEntry> {
  const entries = new Map<string, ZipRawEntry>();
  const decoder = new TextDecoder();
  let offset = 0;
  while (offset <= bytes.length - 30) {
    if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x03 && bytes[offset + 3] === 0x04) {
      const flags = readU16LE(bytes, offset + 6);
      const compression = readU16LE(bytes, offset + 8);
      let compressedSize = readU32LE(bytes, offset + 18);
      const fnLen = readU16LE(bytes, offset + 26);
      const extraLen = readU16LE(bytes, offset + 28);
      const fileName = decoder.decode(bytes.subarray(offset + 30, offset + 30 + fnLen)).replace(/\\/g, "/");
      const dataOffset = offset + 30 + fnLen + extraLen;
      if ((flags & 0x08) !== 0 && compressedSize === 0) {
        compressedSize = Math.max(0, findNextZipRecordOffset(bytes, dataOffset) - dataOffset);
      }
      entries.set(fileName, { fileName, compression, compressedSize, dataOffset });
      offset = dataOffset + compressedSize;
      if (
        offset + 16 <= bytes.length &&
        bytes[offset] === 0x50 &&
        bytes[offset + 1] === 0x4b &&
        bytes[offset + 2] === 0x07 &&
        bytes[offset + 3] === 0x08
      ) {
        offset += 16;
      }
    } else {
      offset++;
    }
  }
  return entries;
}

export function listZipEntryMetas(bytes: Uint8Array): Map<string, ZipRawEntry> {
  return findZipEntriesFromCentralDirectory(bytes) ?? findZipEntriesFromLocalHeaders(bytes);
}

export async function readZipEntryBytes(bytes: Uint8Array, meta: ZipRawEntry): Promise<Uint8Array | null> {
  if (meta.compressedSize === 0 && meta.compression === 0) return new Uint8Array(0);
  const end = Math.min(bytes.length, meta.dataOffset + meta.compressedSize);
  const payload = bytes.subarray(meta.dataOffset, end);
  return decompressZipPayload(meta.compression, payload);
}

export async function readZipEntryText(bytes: Uint8Array, entries: Map<string, ZipRawEntry>, path: string): Promise<string> {
  const meta = entries.get(path);
  if (!meta) return "";
  const raw = await readZipEntryBytes(bytes, meta);
  return raw ? new TextDecoder().decode(raw) : "";
}

function resolveZipRelativePath(baseFilePath: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, "/").trim();
  if (cleanTarget.startsWith("/")) return cleanTarget.replace(/^\/+/, "");
  const baseDirParts = baseFilePath.replace(/\\/g, "/").split("/").slice(0, -1);
  const parts = [...baseDirParts, ...cleanTarget.split("/")];
  const resolved: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") resolved.pop();
    else resolved.push(p);
  }
  return resolved.join("/");
}

function parseRelsMap(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
    const tag = m[0];
    const id = tag.match(/\bId="([^"]+)"/i)?.[1];
    const target = tag.match(/\bTarget="([^"]+)"/i)?.[1];
    if (id && target) map.set(id, target);
  }
  return map;
}

function colLettersToZeroIndex(letters: string): number {
  let n = 0;
  const up = letters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    n = n * 26 + (up.charCodeAt(i) - 64);
  }
  return n - 1;
}

function parseCellCoord(ref: string): { row0: number; col0: number } | null {
  const m = ref.trim().match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  return {
    col0: colLettersToZeroIndex(m[1]),
    row0: Math.max(0, parseInt(m[2], 10) - 1),
  };
}

/**
 * 从 .xlsx 二进制流中无损提取：
 * 1) 传统浮动图片（xl/drawings/drawing*.xml 中 oneCellAnchor / twoCellAnchor 锚定的行列）；
 * 2) WPS / Excel 365 单元格内嵌图（=DISPIMG("ID_xxx", 1) + xl/cellimages.xml）。
 */
export async function extractXlsxImagesFromBytes(bytes: Uint8Array): Promise<XlsxExtractedImages> {
  const bySheet = new Map<string, Map<string, ExtractedMediaFile[]>>();
  let totalImages = 0;

  const entries = listZipEntryMetas(bytes);
  if (entries.size === 0) return { bySheet, totalImages };

  const wbXml = await readZipEntryText(bytes, entries, "xl/workbook.xml");
  const wbRelsXml = await readZipEntryText(bytes, entries, "xl/_rels/workbook.xml.rels");
  if (!wbXml) return { bySheet, totalImages };

  const wbRels = parseRelsMap(wbRelsXml);
  const sheetInfos: Array<{ name: string; path: string }> = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]+)>/gi)) {
    const attrs = m[1];
    const name = attrs.match(/\bname="([^"]+)"/i)?.[1];
    const rId = attrs.match(/\br:id="([^"]+)"/i)?.[1] ?? attrs.match(/\bid="([^"]+)"/i)?.[1];
    if (name && rId) {
      const rawTarget = wbRels.get(rId);
      if (rawTarget) {
        const sheetPath = resolveZipRelativePath("xl/workbook.xml", rawTarget);
        sheetInfos.push({ name, path: sheetPath });
      }
    }
  }

  // 解析 WPS/Office 365 cellimages.xml（ID -> xl/media/*）
  const dispimgMediaMap = new Map<string, string>();
  const cellImagesXml = await readZipEntryText(bytes, entries, "xl/cellimages.xml");
  if (cellImagesXml) {
    const cellImagesRelsXml =
      (await readZipEntryText(bytes, entries, "xl/_rels/cellimages.xml.rels")) ||
      (await readZipEntryText(bytes, entries, "xl/cellimages/_rels/cellimages.xml.rels"));
    const cellImgRels = parseRelsMap(cellImagesRelsXml);
    for (const blockM of cellImagesXml.matchAll(/<(?:\w+:)?cellImage\b[\s\S]*?<\/(?:\w+:)?cellImage>/gi)) {
      const block = blockM[0];
      const imgId = block.match(/<(?:\w+:)?cNvPr\b[^>]*\bname="([^"]+)"/i)?.[1];
      const rId = block.match(/<(?:\w+:)?blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
      if (imgId && rId) {
        const target = cellImgRels.get(rId);
        if (target) {
          dispimgMediaMap.set(imgId, resolveZipRelativePath("xl/cellimages.xml", target));
        }
      }
    }
  }

  // 缓存解压后的媒体字节
  const mediaCache = new Map<string, ExtractedMediaFile>();
  const loadMedia = async (zipPath: string): Promise<ExtractedMediaFile | null> => {
    const norm = zipPath.replace(/^\/+/, "");
    if (mediaCache.has(norm)) return mediaCache.get(norm)!;
    const meta = entries.get(norm);
    if (!meta) return null;
    const raw = await readZipEntryBytes(bytes, meta);
    if (!raw || raw.byteLength === 0) return null;
    const name = norm.split("/").pop() || "image.png";
    const file: ExtractedMediaFile = {
      name,
      path: norm,
      mime: guessMimeFromName(name),
      bytes: raw,
    };
    mediaCache.set(norm, file);
    return file;
  };

  const pushAnchor = (sheetMap: Map<string, ExtractedMediaFile[]>, row0: number, col0: number, file: ExtractedMediaFile) => {
    const key = `${row0}:${col0}`;
    const list = sheetMap.get(key) ?? [];
    list.push(file);
    sheetMap.set(key, list);
    totalImages++;
  };

  for (const sheet of sheetInfos) {
    const sheetXml = await readZipEntryText(bytes, entries, sheet.path);
    if (!sheetXml) continue;

    const sheetMap = new Map<string, ExtractedMediaFile[]>();
    const sheetFileName = sheet.path.split("/").pop()!;
    const sheetDir = sheet.path.slice(0, sheet.path.length - sheetFileName.length);
    const sheetRelsPath = `${sheetDir}_rels/${sheetFileName}.rels`;
    const sheetRels = parseRelsMap(await readZipEntryText(bytes, entries, sheetRelsPath));

    // Path A: 传统浮动图 drawing*.xml
    for (const dm of sheetXml.matchAll(/<(?:\w+:)?drawing\b[^>]*\br:id="([^"]+)"/gi)) {
      const rId = dm[1];
      const drawingTarget = sheetRels.get(rId);
      if (!drawingTarget) continue;
      const drawingPath = resolveZipRelativePath(sheet.path, drawingTarget);
      const drawingXml = await readZipEntryText(bytes, entries, drawingPath);
      if (!drawingXml) continue;

      const drawingFileName = drawingPath.split("/").pop()!;
      const drawingDir = drawingPath.slice(0, drawingPath.length - drawingFileName.length);
      const drawingRels = parseRelsMap(await readZipEntryText(bytes, entries, `${drawingDir}_rels/${drawingFileName}.rels`));

      for (const anchorM of drawingXml.matchAll(/<(?:\w+:)?(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:\w+:)?(?:twoCellAnchor|oneCellAnchor)>/gi)) {
        const anchor = anchorM[0];
        const fromBlock = anchor.match(/<(?:\w+:)?from\b[\s\S]*?<\/(?:\w+:)?from>/i)?.[0] ?? "";
        const colStr = fromBlock.match(/<(?:\w+:)?col\b[^>]*>(\d+)<\/(?:\w+:)?col>/i)?.[1];
        const rowStr = fromBlock.match(/<(?:\w+:)?row\b[^>]*>(\d+)<\/(?:\w+:)?row>/i)?.[1];
        const blipRId = anchor.match(/<(?:\w+:)?blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
        if (colStr == null || rowStr == null || !blipRId) continue;
        const target = drawingRels.get(blipRId);
        if (!target) continue;
        const mediaPath = resolveZipRelativePath(drawingPath, target);
        const mediaFile = await loadMedia(mediaPath);
        if (mediaFile) {
          pushAnchor(sheetMap, parseInt(rowStr, 10), parseInt(colStr, 10), mediaFile);
        }
      }
    }

    // Path B: WPS / Office 365 单元格内嵌图 =DISPIMG("ID_xxx", 1)
    if (dispimgMediaMap.size > 0 && sheetXml.includes("DISPIMG")) {
      for (const cellM of sheetXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
        const cAttrs = cellM[1];
        const cBody = cellM[2];
        if (!cBody.includes("DISPIMG")) continue;
        const coordRef = cAttrs.match(/\br="([A-Za-z]+\d+)"/i)?.[1];
        const dispM = cBody.match(/DISPIMG\(\s*(?:&quot;|")([^"&]+)(?:&quot;|")/i);
        if (!coordRef || !dispM) continue;
        const coord = parseCellCoord(coordRef);
        const mediaPath = dispimgMediaMap.get(dispM[1]);
        if (!coord || !mediaPath) continue;
        const mediaFile = await loadMedia(mediaPath);
        if (mediaFile) {
          pushAnchor(sheetMap, coord.row0, coord.col0, mediaFile);
        }
      }
    }

    if (sheetMap.size > 0) {
      bySheet.set(sheet.name, sheetMap);
    }
  }

  return { bySheet, totalImages };
}

/**
 * 解析标准 .zip 压缩包：区分 SiYuan 原生 .sy.zip 题库包 vs 通用图文题库包（Excel/CSV/MD + images/）
 */
export async function extractZipQuestionBundleFromBytes(bytes: Uint8Array): Promise<ZipQuestionBundle> {
  const entries = listZipEntryMetas(bytes);
  const names = [...entries.keys()];

  const hasSyNativeMarker = names.some((n) => {
    const base = n.split("/").pop()?.toLowerCase() ?? "";
    return base === "bank.json" || n.toLowerCase().startsWith("questions/") || base.endsWith(".sy");
  });
  const hasQuestionTabularOrText = names.some((n) => {
    const clean = n.trim();
    if (!clean || clean.endsWith("/") || clean.startsWith("__MACOSX/")) return false;
    return /\.(xlsx|xls|csv|tsv|md|txt|gift|aiken)$/i.test(clean);
  });

  if (hasSyNativeMarker && !hasQuestionTabularOrText) {
    return {
      isSyNativePackage: true,
      images: [],
      imageLookup: new Map(),
    };
  }

  const images: ExtractedMediaFile[] = [];
  const imageLookup = new Map<string, ExtractedMediaFile>();
  const basenameCounts = new Map<string, number>();

  for (const [path, meta] of entries) {
    if (path.endsWith("/") || path.startsWith("__MACOSX/")) continue;
    if (!/\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(path)) continue;
    const raw = await readZipEntryBytes(bytes, meta);
    if (!raw || raw.byteLength === 0) continue;
    const normPath = path.replace(/^\/+/, "");
    const baseName = normPath.split("/").pop() || normPath;
    const file: ExtractedMediaFile = {
      name: baseName,
      path: normPath,
      mime: guessMimeFromName(baseName),
      bytes: raw,
    };
    images.push(file);
    imageLookup.set(normPath, file);
    imageLookup.set(normPath.toLowerCase(), file);
    basenameCounts.set(baseName.toLowerCase(), (basenameCounts.get(baseName.toLowerCase()) ?? 0) + 1);
  }
  for (const img of images) {
    const baseLower = img.name.toLowerCase();
    if ((basenameCounts.get(baseLower) ?? 0) === 1) {
      if (!imageLookup.has(img.name)) imageLookup.set(img.name, img);
      if (!imageLookup.has(baseLower)) imageLookup.set(baseLower, img);
    }
  }

  // 选择优先级最高的题目文件
  const candidates = names
    .filter((n) => !n.endsWith("/") && !n.startsWith("__MACOSX/") && /\.(xlsx|xls|csv|tsv|md|txt|gift|aiken)$/i.test(n))
    .sort((a, b) => {
      const rank = (s: string) =>
        /\.xlsx$/i.test(s) ? 1 : /\.xls$/i.test(s) ? 2 : /\.(csv|tsv)$/i.test(s) ? 3 : 4;
      return rank(a) - rank(b) || a.length - b.length;
    });

  let primaryFile: ZipQuestionBundle["primaryFile"];
  if (candidates.length > 0) {
    const pick = candidates[0];
    const meta = entries.get(pick)!;
    const raw = await readZipEntryBytes(bytes, meta);
    if (raw) {
      const kind = /\.(xlsx|xls)$/i.test(pick)
        ? "xlsx"
        : /\.(csv|tsv)$/i.test(pick)
          ? "csv"
          : "text";
      primaryFile = { name: pick, kind, bytes: raw };
    }
  }

  return {
    isSyNativePackage: false,
    primaryFile,
    images,
    imageLookup,
  };
}
