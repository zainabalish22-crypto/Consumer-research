import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Case } from "./check";
import { report, runCase } from "./run";

/** The agent's reference studies with the real Claude. Costs money: see evals/README.md. */
const dir = join(process.cwd(), "evals");
const cases: Case[] = readdirSync(join(dir, "cases")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, "cases", f), "utf8")));

it.each(cases)("$id", async (c) => {
  const r = await runCase(c);
  mkdirSync(join(dir, "results"), { recursive: true });
  writeFileSync(join(dir, "results", `${c.id}.md`), report(r));
  expect({ error: r.error, notMet: r.checks.filter((x) => !x.ok) }).toEqual({ error: null, notMet: [] });
});
