import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MAIN_FONTS } from "@/app/fonts";

vi.mock("@/app/fonts.css", () => ({}));

/** The fonts are files of the project, so that a build never depends on Google. */
const root = process.cwd();
const all = (dir: string): string[] => readdirSync(join(root, dir), { recursive: true, withFileTypes: true }).flatMap((f) => (f.isFile() ? [join(f.parentPath, f.name).slice(root.length).replaceAll("\\", "/")] : []));
const css = readFileSync(join(root, "src/app/fonts.css"), "utf8");
const used = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
const files = all("public/fonts").map((f) => f.replace("/public", "")).filter((f) => f.endsWith(".woff2"));

describe("the site's fonts", () => {
  it("are all there, and all used", () => {
    expect([...new Set(used)].sort()).toEqual(files.sort());
    for (const f of files) expect(readFileSync(join(root, "public", f)).subarray(0, 4).toString(), f).toBe("wOF2");
  });

  it("the ones asked for early are the main script of each font", () => {
    expect(MAIN_FONTS.filter((f) => !used.includes(f))).toEqual([]);
    expect(MAIN_FONTS.map((f) => f.split("/")[2]).filter((d, i, a) => a.indexOf(d) === i).sort()).toEqual(readdirSync(join(root, "public/fonts")).filter((d) => !d.startsWith(".")).sort());
  });

  it("come with their licence", () => {
    for (const dir of new Set(files.map((f) => f.split("/")[2]))) expect(readFileSync(join(root, "public/fonts", dir, "OFL.txt"), "utf8"), dir).toMatch(/^Copyright[\s\S]*SIL Open Font License, Version 1\.1/);
  });

  it("have not changed under the same address: browsers keep them for a year, so a new version needs a new folder", () => {
    const sums: Record<string, string> = {};
    for (const dir of [...new Set(files.map((f) => f.split("/")[2]))].sort()) {
      const h = createHash("sha256");
      for (const f of readdirSync(join(root, "public/fonts", dir)).filter((x) => x.endsWith(".woff2")).sort()) h.update(f).update(readFileSync(join(root, "public/fonts", dir, f)));
      sums[dir] = h.digest("hex").slice(0, 16);
    }
    expect(sums).toEqual({
      "ibm-plex-sans-arabic-v15": "aeaa0ffb93549e22",
      "jetbrains-mono-v24": "a90ebff09c6ca489",
      "manrope-v23": "1976015a7659fe0e",
      "noto-kufi-arabic-v27": "3809a02c0087a632",
      "sora-v17": "755a5e19976768c0",
    });
  });

  it("are never loaded from Google", () => {
    const code = [...all("src").filter((f) => /\.(tsx?|css)$/.test(f)), "/next.config.ts"];
    expect(code.length).toBeGreaterThan(100);
    expect(code.filter((f) => /next\/font\/google|fonts\.(googleapis|gstatic)\.com/.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
  });
});
