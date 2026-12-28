import type { Assignment, Answer, L10n, Lang, Study } from "@/lib/study/types";

/**
 * The agent's pilot: simulated participants take the draft before real ones do. Code plans the
 * participants, walks them through the study and finds every problem in its logic; Claude only
 * answers as each person would, notes unclear wording, and words the proposed changes.
 * This file holds what is stored and shown, and cleans Claude's replies.
 */

export const PEOPLE = 20;
/** Model calls for the participants in one pilot; anyone left over is answered by the program. */
export const MAX_GROUPS = 8;

export type Attention = "careful" | "hurried" | "distracted";
export type Person = {
  n: number;
  lang: Lang;
  attention: Attention;
  assignment: Assignment;
  /** Answers that decide the path (screening, quotas, skip logic), chosen by code. */
  fixed: Record<string, Answer>;
  /** Says no at the consent step. */
  declines: boolean;
};

export type Outcome = {
  n: number;
  /** "stuck": the participant could not go on. */
  status: "completed" | "screened" | "declined" | "stuck";
  /** Estimated from the texts and questions this person met. */
  minutes: number;
  /** Attention checks failed (variable names). */
  failed: string[];
  /** Answers written by the program because Claude gave none that could be used. */
  filled: number;
};

export type CheckKind =
  | "step_never"
  | "after_end"
  | "skip_never"
  | "skip_always"
  | "skip_order"
  | "screen_all"
  | "screen_never"
  | "screen_optional"
  | "quota_never"
  | "attention_never"
  | "attention_careful"
  | "consent_missing"
  | "consent_late"
  | "no_options"
  | "shop_empty"
  | "village_empty"
  | "factor_same"
  | "media_empty"
  | "text_missing"
  | "text_empty"
  | "phone_narrow"
  | "same_variable"
  | "level_same"
  | "placeholder"
  | "long";

/** A problem found by code. The page words it from its kind, in the page's language. */
export type Check = {
  id: string;
  kind: CheckKind;
  level: "must" | "should";
  /** The build tools can't fix it, so it is for the researcher (e.g. upload the ad). */
  yours?: boolean;
  /** The question or step it is about. */
  where?: { variable?: string; block?: string; label: L10n };
  values?: Record<string, string | number>;
};

/** Unclear wording, noted by simulated participants and summed up by Claude in the study's language. */
export type Wording = { id: string; where?: Check["where"]; problem: string; change: string; people: number; level: "must" | "should" };

export type Note = { n: number; q: string; problem: string };

export type PilotReport = {
  summary: string;
  done: { completed: number; screened: number; declined: number; stuck: number };
  failedAttention: number;
  hasAttention: boolean;
  /** Estimated minutes to complete (the middle of those who did). */
  minutes: number | null;
  conditions: { label: L10n; completed: number }[];
  /** Questions nobody read, by language, so their wording was not tried. */
  unread: { variable: string; label: L10n; langs: Lang[] }[];
  checks: Check[];
  /** Claude's proposed change for a check, by its id. */
  changes: Record<string, string>;
  wording: Wording[];
  filled: number;
  /** Claude gave no usable review, so the participants' notes are shown as written. */
  noReview: boolean;
  village: boolean;
};

export type Pilot = {
  id: string;
  startedAt: string;
  finishedAt?: string;
  /** Where the project returns to when the pilot ends. */
  from: "review" | "approved";
  ownKey: boolean;
  /** The language the report is written in. */
  lang: Lang;
  total: number;
  /** How many have taken the study so far. */
  done: number;
  /** The state of the study it was run on, to tell when it has changed since. */
  rev: string;
  report: PilotReport | null;
  /** Findings already sent to the agent. */
  sent: string[];
};

/** Kept only while the pilot runs, and never sent to the page: a copy of the draft, who takes part, Claude's answers, and the pilot before this one (put back when this one is stopped). */
export type PilotWork = { study: Study; people: Person[]; groups: number[][]; next: number; answers: Record<number, [string, string][]>; notes: Note[]; previous: Pilot | null };

/* ------------------------------------------------------------------ Claude's replies */

const str = { type: "string" };
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const list = (items: unknown) => ({ type: "array", items });

export const PEOPLE_SCHEMA = obj({ people: list(obj({ n: { type: "integer" }, answers: list(obj({ q: str, a: str })), notes: list(obj({ q: str, problem: str })) })) });
export const REVIEW_SCHEMA = obj({
  summary: str,
  changes: list(obj({ id: str, change: str })),
  wording: list(obj({ q: str, problem: str, change: str, people: list({ type: "integer" }), important: { type: "boolean" } })),
});

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const arr = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(isObj) : []);
const text = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const parse = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** Each person's answers (by question key) and notes; people who were not asked for are left out. */
export function cleanPeople(raw: string, asked: number[]): { answers: Map<number, Map<string, string>>; notes: Note[] } {
  const answers = new Map<number, Map<string, string>>();
  const notes: Note[] = [];
  const v = parse(raw);
  for (const p of arr(isObj(v) ? v.people : null)) {
    const n = Number(p.n);
    if (!asked.includes(n) || answers.has(n)) continue;
    answers.set(n, new Map(arr(p.answers).filter((a) => typeof a.q === "string" && typeof a.a === "string").map((a) => [String(a.q).trim(), String(a.a).slice(0, 2000)])));
    for (const x of arr(p.notes).slice(0, 10)) if (text(x.problem, 400)) notes.push({ n, q: text(x.q, 80), problem: text(x.problem, 400) });
  }
  return { answers, notes };
}

export type Review = { summary: string; changes: Record<string, string>; wording: { q: string; problem: string; change: string; people: number[]; important: boolean }[] };

/** Claude's review of the notes, or null when it can't be used. */
export function cleanReview(raw: string, checkIds: string[], people: number[]): Review | null {
  const v = parse(raw);
  if (!isObj(v)) return null;
  const changes: Record<string, string> = {};
  for (const c of arr(v.changes)) if (checkIds.includes(String(c.id)) && text(c.change, 2000)) changes[String(c.id)] = text(c.change, 2000);
  const wording = arr(v.wording)
    .slice(0, 12)
    .map((w) => ({
      q: text(w.q, 80),
      problem: text(w.problem, 1000),
      change: text(w.change, 2000),
      // Counted here, from people who really took part, never from a number Claude wrote.
      people: [...new Set((Array.isArray(w.people) ? w.people : []).map(Number).filter((n) => people.includes(n)))],
      important: w.important === true,
    }))
    .filter((w) => w.problem);
  return { summary: text(v.summary, 2000), changes, wording };
}
