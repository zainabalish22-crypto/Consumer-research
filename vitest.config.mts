import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": at("./src"),
      // Next.js refuses this package outside a server; the tests are the server here.
      "server-only": at("./tests/helpers/empty.ts"),
    },
  },
  test: {
    // The browser tests (tests/browser) are Playwright's.
    include: ["tests/unit/**/*.test.ts", "tests/server/**/*.test.ts"],
    // For every file, so no test can ever open a developer's own database. Each file runs in its
    // own process (Vitest's default), so each gets its own empty one.
    setupFiles: ["tests/setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
