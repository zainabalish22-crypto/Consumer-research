import type { Answer, Option, Question } from "./types";
import { shuffle } from "./util";

/**
 * The rules of a page of questions: what is shown, what counts as answered, who is screened out
 * and which attention checks failed. Shared by the participant page and the agent's pilot, so a
 * simulated participant meets exactly the study a real one does.
 */

/** The stored value of the extra, separate answer ("Not sure", "Prefer not to say"). */
export const EXTRA_VALUE = { none: "none", not_sure: "not_sure", prefer_not: "prefer_not" } as const;

export const isEmpty = (q: Question, a: Answer | undefined) => {
  if (a === undefined || a === "") return true;
  if (Array.isArray(a)) return q.type === "multiple" ? a.length === 0 : false;
  if (typeof a === "object") return (q.rows ?? []).some((r) => !(a as Record<string, string>)[r.id]);
  return false;
};

/** Skip logic: is this question shown, given the answers so far? */
export function visible(q: Question, answers: Record<string, Answer>) {
  if (!q.showIf) return true;
  const a = answers[q.showIf.variable];
  const hit = Array.isArray(a) ? a.includes(q.showIf.value) : a !== undefined && String(a) === q.showIf.value;
  return q.showIf.op === "is" ? hit : !hit;
}

/** The options in the order this participant sees them. */
export function shuffledOptions(q: Question, seed: string): Option[] {
  const opts = q.options ?? [];
  return q.randomize ? shuffle(opts, `${seed}-${q.id}`) : opts;
}

/** Whether one of these answers is marked "end the study". */
export const screensOut = (asked: Question[], answers: Record<string, Answer>) => asked.some((q) => q.endIf?.includes(String(answers[q.variable] ?? "")));

/** The attention checks answered wrongly (variable names). */
export const failedChecks = (asked: Question[], answers: Record<string, Answer>) =>
  asked.filter((q) => q.attention && String(answers[q.variable] ?? "") !== q.attention).map((q) => q.variable);
