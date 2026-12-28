import { newStudy } from "@/lib/study/defaults";
import type { Block, Design, Factor, L10n, Lang, Option, Question, QuestionsBlock, QuestionType, Session, Study } from "@/lib/study/types";

/** Small builders for studies and sessions, so each test shows only what it is about. */

export const L = (en: string, ar = `${en} ع`): L10n => ({ en, ar });
export const opt = (...values: (string | number)[]): Option[] => values.map((v) => ({ id: `o${v}`, value: String(v), label: L(`opt ${v}`) }));

const WITH_OPTIONS: QuestionType[] = ["single", "multiple", "dropdown", "ranking"];
export const q = (type: QuestionType, variable: string, more: Partial<Question> = {}): Question => ({
  id: `q-${variable}`,
  type,
  variable,
  text: L(`Question ${variable}`),
  required: true,
  ...(WITH_OPTIONS.includes(type) ? { options: opt(1, 2, 3) } : {}),
  ...(type === "likert" ? { scale: { points: 7, left: L("low"), right: L("high") } } : {}),
  ...more,
});
/** A question shown only when another has this answer. */
export const when = (variable: string, value: string): Partial<Question> => ({ showIf: { variable, op: "is", value } });

export const section = (id: string, questions: Question[], more: Partial<QuestionsBlock> = {}): QuestionsBlock => ({ id, type: "questions", title: L(`Section ${id}`), questions, ...more });
/** Level ids are the factor's id followed by the value: factor D, value "ai" → "Dai". */
export const factor = (id: string, name: string, kind: Factor["kind"], ...values: string[]): Factor => ({ id, name, kind, levels: values.map((v) => ({ id: id + v, value: v, label: L(v) })) });
export const design = (factors: Factor[], quotas: Design["quotas"] = []): Design => ({ factors, quotas });

/** Welcome and consent, the given steps, and the end page, in both languages. */
export const study = (blocks: Block[], more: Partial<Study> = {}): Study => ({
  ...newStudy("form", "Test study", "en", ["en", "ar"]),
  blocks: [
    { id: "w", type: "welcome", title: L("Hello"), body: L("Welcome text") },
    { id: "c", type: "consent", title: L("Consent"), body: L("Consent text"), agree: L("I agree"), decline: L("I do not agree"), version: "3" },
    ...blocks,
    { id: "e", type: "end", title: L("The end"), body: L("Thank you") },
  ],
  ...more,
});

let n = 0;
export const session = (s: Study, more: Partial<Session> = {}): Session => ({
  id: `session-${++n}`,
  studyId: s.id,
  version: 1,
  test: false,
  lang: "en" as Lang,
  status: "completed",
  startedAt: "2026-01-01T10:00:00.000Z",
  finishedAt: "2026-01-01T10:05:00.000Z",
  params: {},
  answers: {},
  flags: [],
  events: [],
  ...more,
});

export const count = <T extends string>(values: T[]) => values.reduce<Record<string, number>>((m, v) => ((m[v] = (m[v] ?? 0) + 1), m), {});
