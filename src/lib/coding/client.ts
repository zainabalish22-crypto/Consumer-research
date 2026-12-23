"use client";

import type { SentimentDataset } from "@/lib/sentiment/session";
import type { L10n, Lang } from "@/lib/study/types";
import { uid } from "@/lib/study/util";
import type { CodeLabel, Coder, CodingSetup, Unit } from "./units";

/** What the researcher's coding screen receives (see lib/server/coding.ts). */
export type OwnerCoding = {
  study: { id: string; name: string; languages: Lang[] };
  role: "owner" | "editor" | "viewer";
  questions: { variable: string; text: L10n }[];
  hasConditions: boolean;
  setup: CodingSetup | null;
  link: string | null;
  units: Unit[];
  labels: Record<Coder, Record<string, CodeLabel>>;
};

/** What the second coder's screen receives. */
export type CoderCoding = {
  study: { name: string; languages: Lang[] };
  questions: { variable: string; text: L10n }[];
  units: { id: string; variable: string; text: string }[];
  labels: Record<string, CodeLabel>;
};

export class CodingError extends Error {}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new CodingError(body.error ?? "failed");
  return body as T;
}

const base = (id: string) => `/api/studies/${encodeURIComponent(id)}/coding`;

export const codingApi = {
  load: (studyId: string) => call<OwnerCoding>(base(studyId)),
  saveSetup: (studyId: string, questions: string[], share: number) => call<{ setup: CodingSetup }>(base(studyId), { method: "PUT", body: JSON.stringify({ questions, share }) }),
  link: (studyId: string, on: boolean) => call<{ link: string | null }>(`${base(studyId)}/link`, { method: "POST", body: JSON.stringify({ on }) }),
  label: (studyId: string, coder: 0 | 1, labels: [string, CodeLabel | null][], replace = false) =>
    call(`${base(studyId)}/labels`, { method: "PUT", body: JSON.stringify({ coder, labels, replace }) }),
  coderLoad: (token: string) => call<CoderCoding>(`/api/code/${encodeURIComponent(token)}`),
  coderLabel: (token: string, labels: [string, CodeLabel | null][]) => call(`/api/code/${encodeURIComponent(token)}`, { method: "PUT", body: JSON.stringify({ labels }) }),
};

/** Column names of the dataset handed to the sentiment tool. */
export const COLS = { id: "answer_id", question: "question", condition: "condition", lang: "lang", text: "text", c1: "coder_1", c2: "coder_2" };

/**
 * The coded answers as a sentiment dataset: one row per answer the researcher has labelled,
 * with the second coder's label where there is one, and saved final labels for disagreements.
 */
export function datasetFromCoding(c: OwnerCoding): SentimentDataset {
  const coded = c.units.filter((u) => c.labels[1][u.id]);
  const header = [COLS.id, COLS.question, COLS.condition, COLS.lang, COLS.text, COLS.c1, COLS.c2];
  const rows = coded.map((u) => [u.id, u.variable, u.condition, u.lang, u.text, c.labels[1][u.id], c.labels[2][u.id] ?? ""]);
  const resolved = coded.flatMap((u, i): [number, CodeLabel][] => (c.labels[0][u.id] ? [[i, c.labels[0][u.id]]] : []));
  const several = (c.setup?.questions.length ?? 0) > 1;
  return {
    id: uid("t"),
    fileName: `${c.study.name || "study"} (coding)`,
    encoding: "utf-8",
    delimiter: ",",
    header,
    rows,
    badRows: [],
    emptyRows: 0,
    mapping: {
      text: COLS.text,
      label: COLS.c1,
      ...(coded.some((u) => c.labels[2][u.id]) ? { label2: COLS.c2 } : {}),
      ...(several ? { category: COLS.question } : c.hasConditions ? { category: COLS.condition } : {}),
      ...(c.study.languages.length > 1 ? { language: COLS.lang } : {}),
    },
    custom: [],
    resolved,
    anonymised: 0,
    study: { id: c.study.id },
  };
}

/** Saves the final labels for disagreements back to the study (all at once). */
export function saveFinalLabels(d: SentimentDataset) {
  if (!d.study) return Promise.resolve();
  const iId = d.header.indexOf(COLS.id);
  const labels = d.resolved.map(([row, label]): [string, CodeLabel] => [d.rows[row][iId], label]);
  return codingApi.label(d.study.id, 0, labels, true);
}
