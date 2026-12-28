import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, vi } from "vitest";

/**
 * Runs before any server code is loaded. The tests never see a real database, key or mailbox:
 * every setting is removed, and the embedded database gets a new temporary folder (chosen from
 * LOCALAPPDATA in src/lib/db/index.ts), deleted when the file is done.
 */
const KEEP = new Set(["PATH", "HOME", "TMPDIR", "TEMP", "TMP", "SystemRoot", "NODE_ENV", "NODE_OPTIONS", "CI", "TZ", "LANG"]);
for (const name of Object.keys(process.env)) if (!KEEP.has(name) && !name.startsWith("VITEST")) delete process.env[name];

const dir = mkdtempSync(join(tmpdir(), "asdaa-test-"));
process.env.LOCALAPPDATA = dir;
process.env.AGENT_FAKE = "1";
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The browser's cookies, which Next.js would read from the request. tests/helpers/site.ts signs in with it. */
const jar = new Map<string, string>();
(globalThis as { testCookies?: Map<string, string> }).testCookies = jar;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));
