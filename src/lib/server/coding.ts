import "server-only";

import { randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import { betweenFactors, exportQuestions } from "@/lib/study/engine";
import type { L10n, Session, Study } from "@/lib/study/types";
import { canEdit, getStudy, listSessions } from "./studies";
import { inSample, isCodeLabel, openQuestions, parseUnit, SHARES, unitsOf, type CodeLabel, type Coder, type CodingSetup, type Unit } from "@/lib/coding/units";

/**
 * Coding a study's open-ended answers: the researcher's setup, the second coder's private link
 * and every label, stored with the study. The second coder reaches only the answers drawn for
 * them, through the link, and never sees the researcher's labels.
 */

type Row = { study_id: string; data: CodingSetup; link_token: string | null; link_active: boolean };
export type QuestionInfo = { variable: string; text: L10n };
export type Labels = Record<Coder, Record<string, CodeLabel>>;

const conditionOf = (study: Study) => {
  const fs = betweenFactors(study.design);
  return (s: Session) => fs.map((f) => f.levels.find((l) => l.id === s.assignment?.between[f.id])?.value ?? "").join(" / ");
};

const questionInfo = (study: Study): QuestionInfo[] => openQuestions(study, exportQuestions(study)).map((q) => ({ variable: q.variable, text: q.text }));

async function setupRow(studyId: string): Promise<Row | null> {
  const rows = await sql<Row>`select study_id, data, link_token, link_active from coding where study_id = ${studyId}`;
  return rows[0] ?? null;
}

async function labelsOf(studyId: string, coders: Coder[]): Promise<Labels> {
  const out: Labels = { 0: {}, 1: {}, 2: {} };
  const rows = await sql<{ coder: number; unit: string; label: string }>`select coder, unit, label from coding_labels where study_id = ${studyId}`;
  for (const r of rows) if (coders.includes(r.coder as Coder) && isCodeLabel(r.label)) out[r.coder as Coder][r.unit] = r.label;
  return out;
}

/** Everything the researcher's coding screen needs. Null when the study is not theirs. */
export async function codingForOwner(ownerId: string, studyId: string) {
  const owned = await getStudy(ownerId, studyId);
  if (!owned) return null;
  const study = owned.study;
  const row = await setupRow(studyId);
  const sessions = (await listSessions(ownerId, studyId)) ?? [];
  const units = row ? unitsOf(sessions, row.data, conditionOf(study)) : [];
  return {
    study: { id: study.id, name: study.name, languages: study.languages },
    role: owned.access.role,
    questions: questionInfo(study),
    hasConditions: betweenFactors(study.design).length > 0,
    setup: row?.data ?? null,
    link: row?.link_active && row.link_token ? row.link_token : null,
    units,
    labels: row ? await labelsOf(studyId, [0, 1, 2]) : { 0: {}, 1: {}, 2: {} },
  };
}

/** Saves which questions are coded and the second coder's share. */
export async function saveSetup(ownerId: string, studyId: string, input: { questions: unknown; share: unknown }): Promise<CodingSetup | "notFound" | "invalid"> {
  const owned = await getStudy(ownerId, studyId);
  if (!owned || !canEdit(owned.access.role)) return "notFound";
  const allowed = new Set(questionInfo(owned.study).map((q) => q.variable));
  if (!Array.isArray(input.questions) || !SHARES.includes(Number(input.share))) return "invalid";
  const questions = [...new Set(input.questions.filter((v): v is string => typeof v === "string" && allowed.has(v)))];
  const prev = await setupRow(studyId);
  const setup: CodingSetup = { questions, share: Number(input.share), seed: prev?.data.seed ?? randomBytes(8).toString("hex") };
  await sql`insert into coding (study_id, data) values (${studyId}, ${JSON.stringify(setup)}::jsonb)
    on conflict (study_id) do update set data = excluded.data, updated_at = now()`;
  return setup;
}

/** Makes a new private link (the old one stops working) or turns the link off. */
export async function setLink(ownerId: string, studyId: string, on: boolean): Promise<string | null | "notFound"> {
  if (!canEdit((await getStudy(ownerId, studyId))?.access.role ?? null) || !(await setupRow(studyId))) return "notFound";
  const token = on ? randomBytes(24).toString("base64url") : null;
  await sql`update coding set link_token = ${token}, link_active = ${on}, updated_at = now() where study_id = ${studyId}`;
  return token;
}

async function setLabels(studyId: string, coder: Coder, labels: [string, CodeLabel | null][]) {
  for (const [unit, label] of labels) {
    if (label) await sql`insert into coding_labels (study_id, coder, unit, label) values (${studyId}, ${coder}, ${unit}, ${label})
      on conflict (study_id, coder, unit) do update set label = excluded.label, at = now()`;
    else await sql`delete from coding_labels where study_id = ${studyId} and coder = ${coder} and unit = ${unit}`;
  }
}

/** Reads [unit, label|null] pairs, at most `max`, with well-formed unit ids. */
export function readLabelPairs(v: unknown, max = 500): [string, CodeLabel | null][] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: [string, CodeLabel | null][] = [];
  for (const p of v) {
    if (!Array.isArray(p) || typeof p[0] !== "string" || p[0].length > 200 || !parseUnit(p[0])) return null;
    if (p[1] !== null && !isCodeLabel(p[1])) return null;
    out.push([p[0], p[1]]);
  }
  return out;
}

/**
 * The researcher's own labels (coder 1) or final labels (coder 0). With `replace`, the coder's
 * other labels are removed first (used for the final labels, which are sent all at once).
 */
export async function saveOwnerLabels(ownerId: string, studyId: string, coder: 0 | 1, labels: [string, CodeLabel | null][], replace: boolean) {
  if (!canEdit((await getStudy(ownerId, studyId))?.access.role ?? null) || !(await setupRow(studyId))) return false;
  if (replace) await sql`delete from coding_labels where study_id = ${studyId} and coder = ${coder}`;
  await setLabels(studyId, coder, labels);
  return true;
}

/* ----------------------------------------------------------------------------- second coder */

async function byToken(token: string): Promise<{ row: Row; study: Study } | null> {
  if (!token || token.length > 100) return null;
  const rows = await sql<Row & { sdata: Study }>`select c.study_id, c.data, c.link_token, c.link_active, s.data as sdata
    from coding c join studies s on s.id = c.study_id where c.link_token = ${token} and c.link_active`;
  const r = rows[0];
  return r ? { row: r, study: r.sdata } : null;
}

/** The second coder's view: only the answers drawn for them, and only their own labels. */
export async function codingForCoder(token: string) {
  const found = await byToken(token);
  if (!found) return null;
  const { row, study } = found;
  const sessions = await sql<{ data: Session }>`select data from sessions_run where study_id = ${row.study_id} and not test and status = 'completed' order by started_at`;
  // Condition and language are left out so the second coder codes the text alone.
  const units = unitsOf(sessions.map((s) => s.data), row.data, () => "")
    .filter((u) => u.double)
    .map((u: Unit) => ({ id: u.id, variable: u.variable, text: u.text }));
  const labels = await labelsOf(row.study_id, [2]);
  return {
    study: { name: study.name, languages: study.languages },
    questions: questionInfo(study).filter((q) => row.data.questions.includes(q.variable)),
    units,
    labels: labels[2],
  };
}

/** Saves the second coder's labels, only for answers drawn for them. */
export async function saveCoderLabels(token: string, labels: [string, CodeLabel | null][]): Promise<boolean> {
  const found = await byToken(token);
  if (!found) return false;
  const { row } = found;
  const ok = labels.filter(([u]) => row.data.questions.includes(parseUnit(u)!.variable) && inSample(u, row.data));
  await setLabels(row.study_id, 2, ok);
  return true;
}
