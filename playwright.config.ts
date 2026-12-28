import { defineConfig, devices } from "@playwright/test";
import { dataFolder } from "./tests/browser/data";
import { BLANK } from "./tests/browser/settings";

/**
 * A participant's visit in a real browser, on the production build (run `npm run build` first).
 * The site runs on its own port with an empty database in a temporary folder.
 */
const PORT = 3107;
export default defineConfig({
  testDir: "tests/browser",
  globalTeardown: "./tests/browser/teardown.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Pixel 7"], baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/en/sign-up`,
    // Never test against a server somebody else started: it could hold real data.
    reuseExistingServer: false,
    timeout: 60_000,
    env: { ...Object.fromEntries(BLANK.map((name) => [name, ""])), LOCALAPPDATA: dataFolder(), SITE_URL: `http://localhost:${PORT}`, NEXT_TELEMETRY_DISABLED: "1" },
  },
});
