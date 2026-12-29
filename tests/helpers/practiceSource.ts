/* Combined source for PracticeTab static contract tests after T-W3-04 controller split.
   Keeps source-level assertions anchored on the controller files too. */
import fs from "node:fs";
import path from "node:path";

export function readPracticeSource(root = process.cwd()): string {
  const dir = path.join(root, "src/ui/practice");
  const controllerDir = path.join(dir, "controllers");
  const controllers = fs.existsSync(controllerDir)
    ? fs.readdirSync(controllerDir).filter((f) => f.endsWith(".svelte.ts")).sort().map((f) => path.join(controllerDir, f))
    : [];
  const files = [path.join(dir, "PracticeTab.svelte"), path.join(dir, "practiceTypes.ts"), ...controllers];
  // Controller bodies reference the component's reactive scope through `host.`;
  // normalize back to the original bare identifiers so source-contract assertions
  // keep expressing the same behavior regardless of physical file location.
  return files
    .filter((f) => fs.existsSync(f))
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n")
    .replace(/\bhost\./g, "");
}
