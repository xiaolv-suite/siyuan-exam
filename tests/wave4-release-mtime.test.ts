import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");

function loadResolver() {
    const match = source.match(/function resolveReleaseZipMtime\(\): Date \{[\s\S]*?\n\}/);
    if (!match) throw new Error("resolveReleaseZipMtime not found");
    const js = match[0].replace(/\): Date \{/, ") {");
    const context: any = {
        Date,
        process: { env: {} as Record<string, string | undefined> },
        pluginManifest: { version: "2026.12.61" },
    };
    vm.createContext(context);
    const resolver = vm.runInContext(`${js}\nresolveReleaseZipMtime`, context);
    return { resolver, context };
}

describe("Wave 4 exam deterministic package.zip mtime (CalVer monotonic formula)", () => {
    it("locks lastDay + (patch - lastDay)*2s for 31/32/60/61/100+ and short months", () => {
        const { resolver, context } = loadResolver();
        const at = (version: string) => {
            context.pluginManifest.version = version;
            context.process.env.SOURCE_DATE_EPOCH = undefined;
            return resolver().toISOString();
        };
        expect(at("2026.12.31")).toBe("2026-12-31T12:00:00.000Z");
        expect(at("2026.12.32")).toBe("2026-12-31T12:00:02.000Z");
        expect(at("2026.12.60")).toBe("2026-12-31T12:00:58.000Z");
        expect(at("2026.12.61")).toBe("2026-12-31T12:01:00.000Z");
        expect(at("2026.12.100")).toBe("2026-12-31T12:02:18.000Z");
        expect(at("2026.11.61")).toBe("2026-11-30T12:01:02.000Z");
        expect(at("2026.2.100")).toBe("2026-02-28T12:02:24.000Z");
        expect(at("2027.1.1")).toBe("2027-01-01T12:00:00.000Z");
        context.pluginManifest.version = "2026.12.61";
        context.process.env.SOURCE_DATE_EPOCH = "1700000000";
        expect(resolver().toISOString()).toBe("2023-11-14T22:13:20.000Z");
    });

    it("uses three-digit CalVer patch pattern and keeps source free of the old min(30,lastDay) overflow clamp", () => {
        expect(source).toContain("const extraSeconds = (patch - lastDay) * 2;");
        expect(source).toContain("Date.UTC(year, month - 1, lastDay, 12, 0, 0) + extraSeconds * 1000");
        expect(source).toMatch(/\\d\{1,3\}/);
        expect(source).not.toContain("Math.min(30, lastDay)");
    });
});
