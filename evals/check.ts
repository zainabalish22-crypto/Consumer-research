import { checkLogic } from "@/lib/agent/pilotChecks";
import type { Project } from "@/lib/server/agent";
import type { Lang, QuestionsBlock, Study } from "@/lib/study/types";

/** A reference study: what a researcher asks the agent for, and what the study it builds must contain. */
export type Case = {
  id: string;
  source: string;
  language: Lang;
  question: string;
  /** What the researcher adds to the question. Everything in "expect" follows from the two together. */
  notes: string[];
  expect: {
    /** In this order; other steps may stand between them. */
    steps: string[];
    factors: { kind: "between" | "within"; levels: number }[];
    quotas: number[];
    /** The first questions can end the study. */
    screening: boolean;
    /** A step that only some conditions see. */
    conditionalStep: boolean;
    /** A section repeated for each level of the within factor, with the level's name in it. */
    repeatedSection: boolean;
  };
  /** What code can't judge. The report lists it for the person who reads it. */
  readByAPerson: string[];
};
export type Check = { name: string; ok: boolean; detail: string };

const same = (a: unknown[], b: unknown[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** Compares what the agent built with what the case expects. Worked out by code, never by a model. */
export function checkCase(c: Case, built: { project: Project | null; study: Study | null; publishedVersion: number | null }): Check[] {
  const { project, study } = built;
  const errors = project?.steps.filter((s) => s.kind === "error").map((s) => s.text) ?? [];
  const finished = project?.status === "review" && !!project.result && !errors.length && project.steps.some((s) => s.kind === "finished");
  const out: Check[] = [{ name: "The build was finished", ok: finished, detail: [`status ${project?.status ?? "none"}`, ...errors].join("; ") }];
  if (!study) return [...out, { name: "There is a study", ok: false, detail: "none" }];
  const add = (name: string, ok: boolean, detail = "") => out.push({ name, ok, detail });

  const types = study.blocks.map((b) => b.type as string);
  let at = 0;
  for (const t of types) if (t === c.expect.steps[at]) at++;
  add(`Steps in this order: ${c.expect.steps.join(", ")}`, at === c.expect.steps.length, types.join(", "));

  const factors = study.design?.factors ?? [];
  const show = (f: { kind: string; levels: number }) => `${f.kind} ${f.levels}`;
  const has = factors.map((f) => show({ kind: f.kind, levels: f.levels.length }));
  add(`Factors: ${c.expect.factors.map(show).join(", ")}`, same(has, c.expect.factors.map(show)), factors.map((f) => `${f.name} (${f.kind}): ${f.levels.map((l) => l.value).join(", ")}`).join("; "));

  const targets = (study.design?.quotas ?? []).map((x) => x.target);
  add(`Quotas: ${c.expect.quotas.join(", ") || "none"}`, same(targets, c.expect.quotas), targets.join(", "));

  const sections = study.blocks.filter((b): b is QuestionsBlock => b.type === "questions");
  const ends = (sections[0]?.questions ?? []).filter((q) => q.endIf?.length).map((q) => q.variable);
  add(c.expect.screening ? "The first questions can end the study" : "Nobody is screened out in the first questions", !!ends.length === c.expect.screening, ends.join(", "));

  // Shown to some levels of a between factor, not to all of them.
  const some = study.blocks.filter((b) => b.showFor?.some((s) => factors.some((f) => f.id === s.factor && f.kind === "between" && s.levels.length > 0 && s.levels.length < f.levels.length)));
  if (c.expect.conditionalStep) add("A step is shown to some conditions only", some.length > 0, some.map((b) => b.type).join(", "));

  if (c.expect.repeatedSection) {
    const repeated = sections.flatMap((b) => {
      const f = factors.find((x) => x.id === b.repeatFor && x.kind === "within");
      return f && JSON.stringify(b).includes(`{${f.name}}`) ? [`${b.questions.length} questions for each ${f.name}`] : [];
    });
    add("A section is repeated for each level, with its name in the text", repeated.length > 0, repeated.join("; "));
  }

  add(`The study is in "${c.language}" only`, same(study.languages, [c.language]), study.languages.join(", "));
  const missing = checkLogic(study).filter((x) => x.kind === "text_missing" || x.kind === "text_empty");
  add("Every question has a text, and every text is there in the study's language", !missing.length, missing.map((x) => `${x.kind}: ${x.where?.variable ?? x.where?.block}`).join(", "));
  const consent = study.blocks.find((b) => b.type === "consent")?.body[c.language] ?? "";
  add("The consent text is left for the researcher's approved wording", consent.trim().startsWith("["), consent.slice(0, 80));
  add("Nothing was published", built.publishedVersion === null);
  return out;
}
