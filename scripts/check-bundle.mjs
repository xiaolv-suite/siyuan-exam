import { existsSync, statSync } from "node:fs";

if (!existsSync("dist/index.js")) {
  console.error("✗ dist/index.js 不存在，请先执行 pnpm run build");
  process.exit(1);
}

const size = statSync("dist/index.js").size;
const budget = 3500 * 1024;
const kb = (size / 1024).toFixed(1);

if (size > budget) {
  console.error(`✗ dist/index.js 超出体积预算: ${kb} KB > 3,500 KB`);
  process.exit(1);
}

console.log(`✓ dist/index.js 体积合规: ${kb} KB ≤ 3,500 KB`);
