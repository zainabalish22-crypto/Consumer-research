import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { BLANK, HARMLESS } from "../browser/settings";

it("every setting the app reads is blanked in the browser tests, or known to be harmless", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => join("src", f));
  const code = [...files, "next.config.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
  const read = [
    ...[...code.matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]),
    // const { A: a, B: b } = process.env
    ...[...code.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b(?!\.)/g)].flatMap((m) => m[1].match(/\b[A-Z][A-Z_]+\b/g) ?? []),
  ];
  expect(read).toContain("MS_CLIENT_SECRET");
  expect([...new Set(read)].filter((name) => !BLANK.includes(name) && !HARMLESS.includes(name))).toEqual([]);
  // Any other way of reading them would escape this test.
  expect(code.match(/process\.env(?!\.[A-Z_]+|;)/g)).toBeNull();
});
