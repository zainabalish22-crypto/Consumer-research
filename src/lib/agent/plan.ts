import type { Lang } from "@/lib/study/types";

/**
 * The research plan the Asdaa Research Agent drafts and the researcher approves (approval 1).
 * Written in the researcher's language; the study's own languages are part of the plan.
 */
export type Plan = {
  /** The language the plan is written in (the language the researcher wrote in). */
  lang: Lang;
  title: string;
  question: string;
  hypotheses: { id: string; text: string }[];
  independent: { name: string; levels: string[]; kind: "between" | "within" }[];
  dependent: { name: string; measure: string }[];
  controls: string[];
  design: string;
  /** Whether the study needs a shopping task, and which one. */
  environment: "none" | "shop" | "village";
  studyLanguages: Lang[];
  /** The participant's steps, in order, one line each. */
  flow: string[];
  measures: { name: string; items: string; scale: string }[];
  attentionChecks: string[];
  manipulationChecks: string[];
  sample: string;
  ethics: string[];
  /** Points the researcher should decide or confirm. */
  openPoints: string[];
};

const str = { type: "string" };
const strs = { type: "array", items: str };
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

/** JSON schema for structured output (every field required, no extra fields). */
export const PLAN_SCHEMA = obj({
  lang: { type: "string", enum: ["en", "ar"] },
  title: str,
  question: str,
  hypotheses: { type: "array", items: obj({ id: str, text: str }) },
  independent: { type: "array", items: obj({ name: str, levels: strs, kind: { type: "string", enum: ["between", "within"] } }) },
  dependent: { type: "array", items: obj({ name: str, measure: str }) },
  controls: strs,
  design: str,
  environment: { type: "string", enum: ["none", "shop", "village"] },
  studyLanguages: { type: "array", items: { type: "string", enum: ["en", "ar"] } },
  flow: strs,
  measures: { type: "array", items: obj({ name: str, items: str, scale: str }) },
  attentionChecks: strs,
  manipulationChecks: strs,
  sample: str,
  ethics: strs,
  openPoints: strs,
});

const s = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");
const list = <T,>(v: unknown, f: (x: unknown) => T | null, max = 40): T[] => (Array.isArray(v) ? v.slice(0, max).map(f).filter((x): x is T => x !== null) : []);
const lines = (v: unknown) => list(v, (x) => (typeof x === "string" && x.trim() ? x.slice(0, 2000) : null));
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** A plan from untrusted JSON (the model's output or the researcher's edit), cleaned to the shape above. */
export function cleanPlan(v: unknown): Plan | null {
  if (!isObj(v)) return null;
  const langs = list(v.studyLanguages, (x) => (x === "en" || x === "ar" ? (x as Lang) : null), 2);
  return {
    lang: v.lang === "ar" ? "ar" : "en",
    title: s(v.title, 200),
    question: s(v.question),
    hypotheses: list(v.hypotheses, (h) => (isObj(h) && s(h.text) ? { id: s(h.id, 20) || "H", text: s(h.text) } : null)),
    independent: list(v.independent, (x) => (isObj(x) && s(x.name) ? { name: s(x.name, 200), levels: lines(x.levels).slice(0, 12), kind: x.kind === "within" ? "within" : "between" } : null), 6),
    dependent: list(v.dependent, (x) => (isObj(x) && s(x.name) ? { name: s(x.name, 200), measure: s(x.measure) } : null)),
    controls: lines(v.controls),
    design: s(v.design),
    environment: v.environment === "shop" || v.environment === "village" ? v.environment : "none",
    studyLanguages: [...new Set(langs)].length ? [...new Set(langs)] : ["en"],
    flow: lines(v.flow),
    measures: list(v.measures, (x) => (isObj(x) && s(x.name) ? { name: s(x.name, 200), items: s(x.items), scale: s(x.scale, 500) } : null)),
    attentionChecks: lines(v.attentionChecks),
    manipulationChecks: lines(v.manipulationChecks),
    sample: s(v.sample),
    ethics: lines(v.ethics),
    openPoints: lines(v.openPoints),
  };
}

/** The plan as plain text, for the agent's instructions when building or revising. */
export function planText(p: Plan): string {
  const out = [
    `Title: ${p.title}`,
    `Research question: ${p.question}`,
    "Hypotheses:",
    ...p.hypotheses.map((h) => `  ${h.id}: ${h.text}`),
    "Independent variables:",
    ...p.independent.map((x) => `  ${x.name} (${x.kind}-subjects): ${x.levels.join(" / ")}`),
    "Dependent variables:",
    ...p.dependent.map((x) => `  ${x.name}: ${x.measure}`),
    `Controls: ${p.controls.join("; ")}`,
    `Design: ${p.design}`,
    `Shopping task: ${p.environment === "none" ? "none" : p.environment === "shop" ? "e-commerce simulator (shop step)" : "3D shopping village (village step)"}`,
    `Study languages: ${p.studyLanguages.join(", ")}`,
    "Participant flow:",
    ...p.flow.map((f, i) => `  ${i + 1}. ${f}`),
    "Measures:",
    ...p.measures.map((m) => `  ${m.name}: ${m.items} (${m.scale})`),
    `Attention checks: ${p.attentionChecks.join("; ")}`,
    `Manipulation checks: ${p.manipulationChecks.join("; ")}`,
    `Sample size: ${p.sample}`,
    `Ethics: ${p.ethics.join("; ")}`,
    `Open points: ${p.openPoints.join("; ")}`,
  ];
  return out.join("\n");
}
