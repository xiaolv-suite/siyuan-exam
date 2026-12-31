import { describe, it } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function walkSvelteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSvelteFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".svelte")) out.push(full);
  }
  return out.sort();
}

function findUnkeyedEach(source: string): Array<{ line: number; header: string }> {
  const missing: Array<{ line: number; header: string }> = [];
  let i = 0;
  while (i < source.length) {
    const idx = source.indexOf("{#each", i);
    if (idx === -1) break;
    const nextChar = source[idx + 6] ?? "";
    if (nextChar && /[A-Za-z0-9_]/.test(nextChar)) {
      i = idx + 6;
      continue;
    }
    const line = source.slice(0, idx).split("\n").length;
    let j = idx + 6;
    let depth = 1;
    let quote: string | null = null;
    while (j < source.length && depth > 0) {
      const ch = source[j];
      if (quote) {
        if (ch === "\\" && j + 1 < source.length) {
          j += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"' || ch === "`") {
        quote = ch;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
      }
      j += 1;
    }
    const header = source.slice(idx, j).replace(/\s+/g, " ").trim();
    const inner = header.slice(6, -1).trim();
    let hasKey = false;
    if (inner.endsWith(")")) {
      let pd = 0;
      let q: string | null = null;
      let start = -1;
      for (let k = inner.length - 1; k >= 0; k -= 1) {
        const ch = inner[k];
        if (q) {
          if (ch === q && (k === 0 || inner[k - 1] !== "\\")) q = null;
        } else if (ch === "'" || ch === '"' || ch === "`") {
          q = ch;
        } else if (ch === ")") {
          pd += 1;
        } else if (ch === "(") {
          pd -= 1;
          if (pd === 0) {
            start = k;
            break;
          }
        }
      }
      if (start > 0) {
        const before = inner.slice(0, start).trimEnd();
        if (/\bas\b/.test(before) || /\s/.test(inner[start - 1] ?? "")) {
          hasKey = true;
        }
      }
    }
    if (!hasKey) missing.push({ line, header });
    i = j;
  }
  return missing;
}

describe("T-W2-13 keyed {#each} guard", () => {
  it("all Svelte {#each} blocks under src/ define explicit keys", () => {
    const files = walkSvelteFiles(path.join(ROOT, "src"));
    assert.ok(files.length > 0, "expected Svelte files under src/");
    const unkeyed: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      for (const hit of findUnkeyedEach(fs.readFileSync(file, "utf8"))) {
        unkeyed.push(`${rel}:${hit.line} ${hit.header}`);
      }
    }
    assert.deepEqual(unkeyed, [], `found unkeyed {#each} blocks:\n${unkeyed.join("\n")}`);
  });
});
