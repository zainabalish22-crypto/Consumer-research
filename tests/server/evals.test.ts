import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLogic } from "@/lib/agent/pilotChecks";
import type { Study } from "@/lib/study/types";
import { build } from "../helpers/agent";
import { openStudy, researcher } from "../helpers/site";

/**
 * The agent's reference studies (evals/), with the scripted stand-in for Claude. The stand-in
 * builds the same small study for every question, so this checks that a question goes through
 * the plan, the approval, the tools and finish_build, and the rules that hold for any study.
 * Whether Claude's plan meets a case's "expect" needs the real API: see evals/README.md.
 */
const dir = join(process.cwd(), "evals/cases");
const cases = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ file: f, ...JSON.parse(readFileSync(join(dir, f), "utf8")) }));

describe("the agent's reference studies", () => {
  it("are there, each with a question, a language and what to expect", () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      expect(`${c.id}.json`).toBe(c.file);
      expect(["en", "ar"]).toContain(c.language);
      expect(c.question.length).toBeGreaterThan(10);
      expect(c.expect.steps.length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("$id: is planned, built and finished", async (c) => {
    const me = await researcher("evals");
    const p = await build(me, c.question);
    expect([p.status, p.steps.some((s) => s.kind === "finished")]).toEqual(["review", true]);
    expect(p.steps.filter((s) => s.ok === false)).toEqual([]);
    expect(p.result!.toDo.length).toBeGreaterThan(0);

    const { study, meta } = (await openStudy(me, p.studyId!)).body as unknown as { study: Study; meta: { publishedVersion: number | null } };
    expect(meta.publishedVersion).toBeNull();
    const types = study.blocks.map((b) => b.type);
    expect([types[0], types.at(-1)]).toEqual(["welcome", "end"]);
    expect(types.indexOf("consent")).toBeLessThan(types.indexOf("questions"));
    // The consent text is left for the researcher's approved wording, and says so.
    const consent = study.blocks.find((b) => b.type === "consent")!;
    expect(consent.body!.en).toMatch(/^\[/);
    // Every text the participant reads exists in each of the study's languages.
    expect(checkLogic(study).filter((x) => x.kind === "text_missing" || x.kind === "text_empty")).toEqual([]);
  });
});
