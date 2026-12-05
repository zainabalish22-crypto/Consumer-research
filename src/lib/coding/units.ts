/**
 * Coding a study's open-ended answers. One "unit" is one participant's answer to one chosen
 * question; its id is "<session id>:<variable>", so labels stay attached to the same answer when
 * the researcher changes which questions are coded or new responses arrive.
 */
import type { Lang, Question, Session, Study } from "../study/types.ts";

export type CodeLabel = "positive" | "neutral" | "negative";
export const CODE_LABELS: CodeLabel[] = ["positive", "neutral", "negative"];
export const isCodeLabel = (v: unknown): v is CodeLabel => v === "positive" || v === "neutral" || v === "negative";

/** 0 is the researcher's final label for a disagreement; 1 the researcher; 2 the second coder. */
export type Coder = 0 | 1 | 2;

/** The researcher's choices. `share` is the percentage of answers the second coder codes. */
export type CodingSetup = { questions: string[]; share: number; seed: string };
export const SHARES = [100, 50, 30, 20, 10];

export type Unit = { id: string; session: string; variable: string; text: string; lang: Lang; condition: string; double: boolean };

/** Questions whose answers are free text. */
export const openQuestions = (study: Study, all: Question[]): Question[] => all.filter((q) => q.type === "short" || q.type === "long");

/** FNV-1a, for a stable draw that does not change as responses arrive. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Whether the second coder codes this answer: a fixed random draw with probability share/100. */
export const inSample = (unit: string, setup: Pick<CodingSetup, "share" | "seed">) => setup.share >= 100 || hash(`${setup.seed}|${unit}`) / 2 ** 32 < setup.share / 100;

export const unitId = (session: string, variable: string) => `${session}:${variable}`;
export function parseUnit(id: string): { session: string; variable: string } | null {
  const i = id.lastIndexOf(":");
  if (i <= 0 || i === id.length - 1) return null;
  return { session: id.slice(0, i), variable: id.slice(i + 1) };
}

/** The answers to code: finished, real responses with some text, in the order they arrived. */
export function unitsOf(sessions: Session[], setup: CodingSetup, conditionOf: (s: Session) => string): Unit[] {
  const out: Unit[] = [];
  for (const s of sessions) {
    if (s.test || s.status !== "completed") continue;
    for (const v of setup.questions) {
      const a = s.answers[v];
      const text = typeof a === "string" ? a.trim() : "";
      if (!text) continue;
      const id = unitId(s.id, v);
      out.push({ id, session: s.id, variable: v, text, lang: s.lang, condition: conditionOf(s), double: inSample(id, setup) });
    }
  }
  return out;
}
