import { inject } from "vitest";

declare module "vitest" {
  interface ProvidedContext {
    evalsKey: string;
  }
}

/**
 * Runs after tests/setup.ts, which has removed every key and switched the stand-in on: the
 * database stays a temporary one, and only the key for the evals comes back.
 */
delete process.env.AGENT_FAKE;
process.env.ANTHROPIC_API_KEY = inject("evalsKey");
// Model turns per study, to bound the cost. The site allows 80.
process.env.AGENT_MAX_CALLS = "40";
