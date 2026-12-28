import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

/**
 * The temporary folder with the site's database during the browser tests. Playwright's workers
 * and its teardown are separate processes, so its name travels in an environment variable. Only
 * a folder made here is ever used or deleted, whatever that variable says.
 */
const PREFIX = "asdaa-browser-";
const ours = (dir: string | undefined): dir is string => !!dir && dirname(dir) === tmpdir() && basename(dir).startsWith(PREFIX);

export function dataFolder(): string {
  const given = process.env.ASDAA_TEST_DATA;
  return ours(given) ? given : (process.env.ASDAA_TEST_DATA = mkdtempSync(join(tmpdir(), PREFIX)));
}

export function deleteDataFolder() {
  const given = process.env.ASDAA_TEST_DATA;
  if (ours(given)) rmSync(given, { recursive: true, force: true });
}
