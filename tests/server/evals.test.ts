import Anthropic from "@anthropic-ai/sdk";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as one from "@/app/api/studies/[id]/route";
import { fakeClient } from "@/lib/agent/fake";
import { checkLogic } from "@/lib/agent/pilotChecks";
import type { Block, QuestionsBlock, Study } from "@/lib/study/types";
import { checkCase, type Case } from "../../evals/check";
import { report, runCase } from "../../evals/run";
import { build } from "../helpers/agent";
import { openStudy, researcher } from "../helpers/site";
import { design, factor, L, q, section, study as make } from "../helpers/study";

/**
 * The agent's reference studies (evals/), with the scripted stand-in for Claude. The stand-in
 * builds the same small study for every question, so this checks that a question goes through
 * the plan, the approval, the tools and finish_build, and the rules that hold for any study.
 * Whether Claude's study meets a case's "expect" needs the real API (npm run evals, see
 * evals/README.md); here the checks themselves are tested, on a study made by hand.
 */
const dir = join(process.cwd(), "evals/cases");
const cases: (Case & { file: string })[] = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ file: f, ...JSON.parse(readFileSync(join(dir, f), "utf8")) }));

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

describe("the comparison with what a case expects", () => {
  const coffee = cases.find((c) => c.id === "coffee-ai-label")!;
  const [D, B] = [factor("D", "disclosure", "between", "none", "label"), factor("B", "brand", "within", "A", "B", "C")];
  const gender = q("single", "gender");
  const video = { id: "m", type: "media", title: L("The advert"), body: L("Please watch the video."), items: [] } as Block;
  /** The worked example of the guide, as a researcher would build it. */
  const good = (): Study => {
    const s = make(
      [
        section("s", [q("single", "student", { endIf: ["2"] }), gender]),
        { id: "n", type: "instructions", title: L("Note"), body: L("Made with AI"), showFor: [{ factor: "D", levels: ["Dlabel"] }] },
        video,
        { id: "v", type: "village", title: L("The village"), body: L("Buy one item") },
        section("t", [q("likert", "trust", { text: L("I trust {brand}") })], { repeatFor: "B" }),
        section("z", [q("single", "noticed")]),
      ],
      { languages: ["en"], design: design([D, B], [{ id: "q1", variable: "gender", value: "1", target: 135 }, { id: "q2", variable: "gender", value: "2", target: 135 }]) },
    );
    return { ...s, blocks: s.blocks.map((b) => (b.type === "consent" ? { ...b, body: L("[Your approved consent text]") } : b)) };
  };
  const done = { status: "review", steps: [{ at: "", kind: "finished" }], result: { summary: "", toDo: [] } } as unknown as NonNullable<Parameters<typeof checkCase>[1]["project"]>;
  const notMet = (study: Study | null, project = done, publishedVersion: number | null = null) => checkCase(coffee, { project, study, publishedVersion }).filter((x) => !x.ok).map((x) => x.name.split(":")[0]);
  const change = (f: (b: Block) => Block | null): Study => ({ ...good(), blocks: good().blocks.map(f).filter((b): b is Block => !!b) });

  it("is met by the study in the guide", () => {
    expect(notMet(good())).toEqual([]);
  });

  it("names what is missing or wrong, and only that", () => {
    const s = good();
    const without = (id: string) => change((b) => (b.id === id ? null : b));
    const arabicOnly = change((b) => (b.id === "n" ? ({ ...b, body: { ar: "نص" } } as Block) : b));
    const noQuestion = change((b) => (b.id === "z" ? section("z", [q("single", "noticed", { text: { en: "" } })]) : b));
    expect(notMet(without("v"))).toEqual(["Steps in this order"]);
    expect(notMet({ ...s, blocks: s.blocks.toSorted((a, b) => Number(b.id === "v") - Number(a.id === "v")) })).toEqual(["Steps in this order"]);
    expect(notMet({ ...s, design: { ...s.design!, factors: [D, { ...B, levels: B.levels.slice(1) }] } })).toEqual(["Factors"]);
    expect(notMet({ ...s, design: { ...s.design!, quotas: s.design!.quotas.slice(1) } })).toEqual(["Quotas"]);
    expect(notMet(change((b) => (b.id === "s" ? section("s", [q("single", "student"), gender]) : b)))).toEqual(["The first questions can end the study"]);
    expect(notMet(without("n"))).toEqual(["A step is shown to some conditions only"]);
    expect(notMet(change((b) => (b.id === "n" ? { ...b, showFor: [{ factor: "D", levels: ["Dnone", "Dlabel"] }] } : b)))).toEqual(["A step is shown to some conditions only"]);
    for (const wrong of [{ repeatFor: undefined }, { questions: [q("likert", "trust")] }] as Partial<QuestionsBlock>[])
      expect(notMet(change((b) => (b.id === "t" ? ({ ...b, ...wrong } as Block) : b)))).toEqual(["A section is repeated for each level, with its name in the text"]);
    expect(notMet({ ...s, languages: ["en", "ar"] })).toEqual(['The study is in "en" only']);
    for (const wrong of [arabicOnly, noQuestion]) expect(notMet(wrong)).toEqual(["Every question has a text, and every text is there in the study's language"]);
    expect(notMet(change((b) => (b.type === "consent" ? { ...b, body: L("I agree to everything.") } : b)))).toEqual(["The consent text is left for the researcher's approved wording"]);
    expect(notMet(s, done, 1)).toEqual(["Nothing was published"]);
    expect(notMet(null)).toEqual(["There is a study"]);
  });

  it("does not take a build that stopped half-way for a finished one", () => {
    for (const p of [{ ...done, status: "building" }, { ...done, result: null }, { ...done, steps: [] }, { ...done, steps: [...done.steps, { at: "", kind: "error", text: "tooMany" }] }] as (typeof done)[]) expect(notMet(good(), p)).toEqual(["The build was finished"]);
  });

  it("the stand-in's study, which ignores the question, does not pass, and the report says why", async () => {
    const r = await runCase(coffee);
    expect([r.error, r.checks[0].ok, r.calls > 0]).toEqual([null, true, true]);
    expect(r.checks.filter((x) => !x.ok).map((x) => x.name.split(":")[0])).toEqual(expect.arrayContaining(["Steps in this order", "Factors", "Quotas"]));
    expect(report(r)).toMatch(/^## coffee-ai-label: not met\n[\s\S]*\| \*\*no\*\* \|[\s\S]*- \[ \] No invented references/);
  });

  it("waits when Claude is overloaded, and reports what it has when that goes on", async () => {
    const waited: number[] = [];
    const wait = async (ms: number) => void waited.push(ms);
    const overloaded = () => Promise.reject(new Anthropic.InternalServerError(529, undefined, "overloaded", new Headers()));
    const spy = vi.spyOn(fakeClient.beta.messages, "create").mockImplementationOnce(overloaded).mockImplementationOnce(overloaded);
    expect([(await runCase(coffee, { wait })).error, waited]).toEqual([null, [30_000, 60_000]]);

    spy.mockImplementation(overloaded);
    const r = await runCase(coffee, { wait });
    spy.mockRestore();
    expect([r.error, waited.length]).toEqual(["503 rateLimited", 10]);
    expect(report(r)).toMatch(/not met[\s\S]*\*\*Stopped:\*\* 503 rateLimited/);
  });

  it("still reports when Claude never answers, or the study can't be read at the end", async () => {
    const spy = vi.spyOn(fakeClient.beta.messages, "create").mockImplementation(() => new Promise(() => {}));
    const slow = await runCase(coffee, { limit: 300 });
    // It asked once, and not again after it had stopped.
    expect([slow.error, spy.mock.calls.length]).toEqual(["not finished after 0 minutes", 1]);
    spy.mockRestore();

    const read = vi.spyOn(one, "GET").mockResolvedValue(Response.json({ error: "notFound" }, { status: 404 }));
    const lost = await runCase(coffee);
    read.mockRestore();
    expect(lost.error).toBe("the study could not be read: 404 notFound");
    expect([slow, lost].map((r) => report(r).slice(0, 27))).toEqual(Array(2).fill("## coffee-ai-label: not met"));
  });
});
