import { defineConfig } from "vitest/config";
import tests from "./vitest.config.mts";

// A name of its own, so that a key set for something else is never used and paid for by accident.
const key = process.env.EVALS_ANTHROPIC_API_KEY?.trim();
if (!key) throw new Error("The tests with the real Claude cost money and need their own key in EVALS_ANTHROPIC_API_KEY. See evals/README.md.");

/** npm run evals. `npm test` uses vitest.config.mts and never finds these. */
export default defineConfig({
  resolve: tests.resolve,
  test: {
    include: ["evals/**/*.eval.ts"],
    setupFiles: ["tests/setup.ts", "evals/setup.ts"],
    provide: { evalsKey: key },
    // A model turn can take minutes, and a study needs many.
    testTimeout: 50 * 60_000,
    hookTimeout: 60_000,
  },
});
