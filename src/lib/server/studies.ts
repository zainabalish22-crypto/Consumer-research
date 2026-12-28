import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { assign, betweenFactors, usageOf } from "@/lib/study/engine";
import { DEFAULT_SETTINGS, SIMULATED, type Answer, type Assignment, type Design, type Session, type Study } from "@/lib/study/types";

/**
 * Studies, published versions and participant sessions, stored in the database. Researcher
 * functions take the signed-in researcher's id and check their access: the owner can do
 * everything; an editor can change, preview and publish; a viewer can read the study and its
 * responses. Only the owner deletes the study or responses and manages sharing.
 */

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const json = (v: unknown) => JSON.stringify(v);

/** Largest study (text only; media are links) and session accepted, in characters of JSON. */
export const MAX_STUDY_CHARS = 2_000_000;
export const MAX_SESSION_CHARS = 1_000_000;

export type Role = "owner" | "editor" | "viewer";
export const canEdit = (r: Role | null): r is "owner" | "editor" => r === "owner" || r === "editor";
export type StudyMeta = { publishedVersion: number | null; publishedAt?: string; changedSincePublish: boolean };
/** The researcher's role, and the owner's email when the study is shared with them. */
export type StudyAccess = { role: Role; owner?: string };
/** rev marks this exact state of the study, for saving without overwriting someone else's change. */
export type StudyRow = { study: Study; meta: StudyMeta; access: StudyAccess; rev: string };

/** The researcher's role on a study, or null when they have none. */
export async function roleOf(userId: string, studyId: string): Promise<Role | null> {
  const rows = await sql<{ role: Role }>`select 'owner' as role from studies where id = ${studyId} and owner_id = ${userId}
    union all select role from study_members where study_id = ${studyId} and user_id = ${userId}`;
  return rows.find((r) => r.role === "owner")?.role ?? rows[0]?.role ?? null;
}

type Row = { id: string; owner_id: string; rev: string; data: Study; published_version: number | null; published_at: unknown; updated_at: unknown; content_updated_at: unknown; created_at: unknown };

function toStudy(r: Row & { role?: Role; owner_email?: string }): StudyRow {
  const updated = iso(r.updated_at)!;
  const published = iso(r.published_at);
  // Content saved more than a second after publishing means the draft differs from the live
  // version. Run settings (repeats, return links, closing) apply at once and do not count.
  const changed = r.published_version ? Date.parse(iso(r.content_updated_at)!) - Date.parse(published!) > 1000 : true;
  return {
    study: { ...r.data, settings: { ...DEFAULT_SETTINGS, ...r.data.settings }, updatedAt: updated, createdAt: iso(r.created_at)! },
    meta: { publishedVersion: r.published_version, publishedAt: published, changedSincePublish: changed },
    access: r.role && r.role !== "owner" ? { role: r.role, owner: r.owner_email } : { role: "owner" },
    rev: r.rev,
  };
}

/* ----------------------------------------------------------------------------- researcher */

/** The researcher's own studies and those shared with them, newest first. */
export async function listStudies(userId: string) {
  const rows = await sql<Row & { completed: number; unfinished: number; role: Role; owner_email: string }>`
    select s.*, s.updated_at::text as rev, a.role, u.email as owner_email,
      (select count(*)::int from sessions_run r where r.study_id = s.id and not r.test and r.status = 'completed') as completed,
      (select count(*)::int from sessions_run r where r.study_id = s.id and not r.test and r.status = 'active') as unfinished
    from (select id as study_id, 'owner' as role from studies where owner_id = ${userId}
          union all select study_id, role from study_members where user_id = ${userId}) a
    join studies s on s.id = a.study_id join users u on u.id = s.owner_id
    order by s.updated_at desc`;
  return rows.map((r) => ({ ...toStudy(r), completed: r.completed, unfinished: r.unfinished }));
}

/** One study the researcher owns or that is shared with them. */
export async function getStudy(userId: string, id: string): Promise<StudyRow | null> {
  const role = await roleOf(userId, id);
  if (!role) return null;
  const rows = await sql<Row & { owner_email: string }>`select s.*, s.updated_at::text as rev, u.email as owner_email from studies s join users u on u.id = s.owner_id where s.id = ${id}`;
  return rows[0] ? toStudy({ ...rows[0], role }) : null;
}

/** What a save is based on: the state that was read, and the open editor saving it, if any. */
export type SaveFrom = { rev: string; by?: string };

/**
 * Creates a draft (as its owner) or saves one the researcher may edit. "forbidden" when the id
 * belongs to someone else or the researcher may only view it. With "from", the save goes
 * through only if nobody else has saved since; otherwise "changed", and nothing is written.
 */
export async function saveStudy(userId: string, study: Study, from?: SaveFrom): Promise<"saved" | "changed" | "forbidden"> {
  const role = await roleOf(userId, study.id);
  if (role === "viewer" || (!role && from)) return "forbidden";
  if (!role) {
    const rows = await sql<{ id: string }>`insert into studies (id, owner_id, data) values (${study.id}, ${userId}, ${json(study)}::jsonb) on conflict (id) do nothing returning id`;
    return rows.length > 0 ? "saved" : "forbidden";
  }
  const rev = from?.rev ?? null;
  const by = from?.by ?? null;
  const rows = await sql`update studies set data = ${json(study)}::jsonb, updated_at = now(), saved_by = ${by},
      content_updated_at = case when (data - 'settings' - 'updatedAt' - 'status' - 'version') is distinct from (${json(study)}::jsonb - 'settings' - 'updatedAt' - 'status' - 'version')
        then now() else content_updated_at end
    where id = ${study.id} and (${rev}::timestamptz is null or updated_at = ${rev}::timestamptz or saved_by = ${by})
    returning id`;
  return rows.length > 0 ? "saved" : "changed";
}

export async function deleteStudy(ownerId: string, id: string) {
  await sql`delete from studies where id = ${id} and owner_id = ${ownerId}`;
}

/**
 * Freezes the current draft as the next version; participants receive the newest version. One
 * statement, so a change saved at the same moment is neither lost nor published unseen: with
 * "from", "changed" when someone else has saved since the researcher last saw the study.
 */
export async function publishStudy(userId: string, id: string, from?: SaveFrom): Promise<StudyRow | "changed" | null> {
  if (!canEdit(await roleOf(userId, id))) return null;
  const rev = from?.rev ?? null;
  const by = from?.by ?? null;
  const rows = await sql`with s as (
      update studies set published_version = coalesce(published_version, 0) + 1, published_at = now(), updated_at = now(), content_updated_at = now(), saved_by = ${by},
        data = data || jsonb_build_object('status', 'published', 'version', coalesce(published_version, 0) + 1)
      where id = ${id} and (${rev}::timestamptz is null or updated_at = ${rev}::timestamptz or saved_by = ${by})
      returning id, published_version, data)
    insert into study_versions (study_id, version, data) select id, published_version, data from s returning version`;
  if (!rows.length) return "changed";
  return getStudy(userId, id);
}

export async function listSessions(userId: string, studyId: string): Promise<Session[] | null> {
  if (!(await roleOf(userId, studyId))) return null;
  const rows = await sql<{ data: Session }>`select data from sessions_run where study_id = ${studyId} order by started_at`;
  return rows.map((r) => r.data);
}

export async function deleteSession(ownerId: string, sessionId: string) {
  // Coding labels for this response go with it.
  await sql`delete from coding_labels l using studies s where s.id = l.study_id and s.owner_id = ${ownerId} and starts_with(l.unit, ${sessionId + ":"})`;
  await sql`delete from sessions_run r using studies s where r.id = ${sessionId} and s.id = r.study_id and s.owner_id = ${ownerId}`;
}

/** Deletes every response of a study (test responses too when asked). */
export async function deleteSessions(ownerId: string, studyId: string, includeTest: boolean) {
  // Only real, finished responses are coded, so their labels go with them.
  await sql`delete from coding_labels l using studies s where l.study_id = ${studyId} and s.id = l.study_id and s.owner_id = ${ownerId}`;
  await sql`delete from sessions_run r using studies s where r.study_id = ${studyId} and s.id = r.study_id and s.owner_id = ${ownerId} and (${includeTest} or not r.test)`;
}

/** Takes back the test sessions of one pilot that was stopped while they were being saved. */
export async function dropPilot(studyId: string, pilotId: string) {
  await sql`delete from sessions_run where study_id = ${studyId} and test and data->'params'->>${SIMULATED}::text = ${pilotId}`;
}

/** Deletes only the simulated participants' test responses; real ones and previews stay. */
export async function deleteSimulated(ownerId: string, studyId: string) {
  await sql`delete from sessions_run r using studies s where r.study_id = ${studyId} and s.id = r.study_id and s.owner_id = ${ownerId} and r.test and r.data->'params'->>${SIMULATED}::text is not null`;
}

/* ----------------------------------------------------------------------------- participants */

export type RunState = "open" | "closed" | "notPublished";

/** The newest published version, and whether it is accepting participants. A draft stays with its researchers. */
export async function publishedStudy(id: string): Promise<{ study: Study | null; state: RunState } | null> {
  const rows = await sql<{ data: Study; published_version: number | null }>`select data, published_version from studies where id = ${id}`;
  const row = rows[0];
  if (!row) return null;
  if (!row.published_version) return { study: null, state: "notPublished" };
  const v = await sql<{ data: Study }>`select data from study_versions where study_id = ${id} and version = ${row.published_version}`;
  // Run settings are live: read from the draft, so they apply without republishing.
  const live = { ...DEFAULT_SETTINGS, ...row.data.settings };
  const study: Study = { ...v[0].data, settings: live };
  const closed = !!live.closed || (!!live.closesAt && Date.parse(live.closesAt) < Date.now());
  return { study, state: closed ? "closed" : "open" };
}

/** The study as this attempt started it, with today's run settings. Not for a preview: a draft needs its researcher. */
export async function studyOf(session: Session): Promise<Study | undefined> {
  if (session.test) return undefined;
  const rows = await sql<{ data: Study; settings: Study["settings"] | null }>`select v.data, s.data->'settings' as settings from study_versions v join studies s on s.id = v.study_id where v.study_id = ${session.studyId} and v.version = ${session.version}`;
  return rows[0] && { ...rows[0].data, settings: { ...DEFAULT_SETTINGS, ...rows[0].settings } };
}

/** The draft, for a preview by the owner or a researcher it is shared with. */
export async function draftForOwner(userId: string, id: string) {
  const r = await getStudy(userId, id);
  return r ? r.study : null;
}

/** A link's parameters as they are stored: at most 20, shortened, without the names the site itself uses. */
export function linkParams(given: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(given ?? {}).slice(0, 20)) if (k !== "test" && k !== SIMULATED) out[k.slice(0, 60)] = String(v).slice(0, 200);
  return out;
}

/**
 * What is kept of a panel ID for the once-per-panel-ID rule: a one-way code for this study, so
 * that the ID itself need not be stored before consent. Still a pseudonym; never shown or exported.
 */
const panelCode = (studyId: string, panelId: string) => sha(`${studyId}:${panelId}`);

/**
 * Whether this device or panel ID has already taken part, under the study's repeat rule.
 * Test sessions never count, nor does the attempt being started (its ID can't be used twice).
 */
export async function alreadyTookPart(study: Study, deviceKey: string | null, panelId: string | null, startingId: string) {
  const rule = study.settings?.repeat ?? DEFAULT_SETTINGS.repeat;
  if (rule === "allow") return false;
  const byDevice = (rule === "device" || rule === "both") && !!deviceKey;
  const byPanel = (rule === "panel" || rule === "both") && !!panelId;
  if (!byDevice && !byPanel) return false;
  // Older attempts hold the panel ID itself, not its code.
  const code = panelId && panelCode(study.id, panelId);
  const rows = await sql`select 1 from sessions_run where study_id = ${study.id} and not test and id <> ${startingId}
    and ((${byDevice} and device_key = ${deviceKey}) or (${byPanel} and panel_id in (${code}, ${panelId}))) limit 1`;
  return rows.length > 0;
}

/** An attempt's ID and private token. */
export type AttemptKeys = { id: string; token: string };

/**
 * The keys a participant's page chose, so that it can ask again when the reply to its first
 * request is lost. Pages that send none (or something else) get new ones.
 */
export function attemptKeys(id: unknown, token: unknown): AttemptKeys {
  const given = typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) && typeof token === "string" && /^[\w-]{32,100}$/.test(token);
  return given ? { id, token } : { id: randomUUID(), token: randomBytes(24).toString("base64url") };
}

/** Creates the attempt, or returns it when the same page has just created it. Null when the ID is somebody else's. */
export async function createSession(session: Omit<Session, "id">, deviceKey: string | null, panelId: string | null, { id, token }: AttemptKeys): Promise<Session | null> {
  const full: Session = { ...session, id };
  const made = await sql`insert into sessions_run (id, study_id, version, test, status, device_key, panel_id, token_hash, data)
    values (${id}, ${session.studyId}, ${session.version}, ${session.test}, ${session.status}, ${deviceKey}, ${panelId && panelCode(session.studyId, panelId)}, ${sha(token)}, ${json(full)}::jsonb)
    on conflict (id) do nothing returning id`;
  if (made.length) return full;
  const before = await sessionByToken(id, token);
  return before?.studyId === session.studyId && before.test === session.test ? before : null;
}

/**
 * Saves simulated participants' attempts on a draft. They are always test sessions, marked as
 * simulated, so quotas, balancing, counts and coding leave them out. Saving one again changes
 * nothing. False when the researcher may not edit the study (or it was deleted).
 */
export async function addSimulated(userId: string, studyId: string, sessions: Session[]): Promise<boolean> {
  if (!canEdit(await roleOf(userId, studyId))) return false;
  for (const s of sessions) {
    const data: Session = { ...s, studyId, test: true, params: { [SIMULATED]: "1", ...s.params } };
    // Nobody holds this token, so the attempt can't be continued from a browser.
    const token = sha(randomBytes(24).toString("base64url"));
    await sql`insert into sessions_run (id, study_id, version, test, status, token_hash, data, started_at)
      select ${s.id}, id, ${s.version}, true, ${s.status}, ${token}, ${json(data)}::jsonb, ${s.startedAt}::timestamptz from studies where id = ${studyId}
      on conflict (id) do nothing`;
  }
  return true;
}

export async function sessionByToken(id: string, token: string): Promise<Session | null> {
  const rows = await sql<{ data: Session }>`select data from sessions_run where id = ${id} and token_hash = ${sha(token)}`;
  return rows[0]?.data ?? null;
}

// Balancing counts completed sessions and ones started in the last 30 minutes. Quotas count
// completed sessions and ones still being answered (saved in the last 30 minutes).

/**
 * The condition for a new participant: the least-used combination of levels, counting
 * completed and recently started sessions. A preview may ask for a particular combination.
 */
export async function assignmentFor(study: Study, preview?: Record<string, string>): Promise<Assignment> {
  const design = study.design;
  if (preview) {
    const a = assign(design, usageOf(design, []));
    for (const f of betweenFactors(design)) if (preview[f.id] && f.levels.some((l) => l.id === preview[f.id])) a.between[f.id] = preview[f.id];
    return a;
  }
  if (!design?.factors.length) return { between: {}, orders: {} };
  const rows = await sql<{ a: Assignment | null }>`select data->'assignment' as a from sessions_run where study_id = ${study.id} and not test and (status = 'completed' or (status = 'active' and started_at > now() - interval '30 minutes'))`;
  return assign(design, usageOf(design, rows.map((r) => r.a).filter((x): x is Assignment => !!x)));
}

/** The design of the version a session answers (the draft's for a preview). */
async function designOf(session: Session): Promise<Design | undefined> {
  const rows = session.test
    ? await sql<{ d: Design | null }>`select data->'design' as d from studies where id = ${session.studyId}`
    : await sql<{ d: Design | null }>`select data->'design' as d from study_versions where study_id = ${session.studyId} and version = ${session.version}`;
  return rows[0]?.d ?? undefined;
}

/**
 * Whether a new screening answer falls in a quota that is already full. A group that a
 * participant was let into with an earlier save is not checked again.
 */
async function quotaFull(session: Session, before: Session): Promise<boolean> {
  const quotas = (await designOf(session))?.quotas ?? [];
  for (const q of quotas) {
    const hit = (answer?: Answer) => (Array.isArray(answer) ? answer.includes(q.value) : answer !== undefined && String(answer) === q.value);
    if (!hit(session.answers[q.variable]) || hit(before.answers[q.variable])) continue;
    const rows = await sql<{ n: number }>`select count(*)::int as n from sessions_run
      where study_id = ${session.studyId} and not test and id <> ${session.id} and (status = 'completed' or (status = 'active' and updated_at > now() - interval '30 minutes'))
      and (data->'answers'->>${q.variable} = ${q.value} or (jsonb_typeof(data->'answers'->${q.variable}) = 'array' and data->'answers'->${q.variable} ? ${q.value}))`;
    if ((rows[0]?.n ?? 0) >= q.target) return true;
  }
  return false;
}

const FINAL = new Set(["completed", "screened", "declined"]);

/** The answer that says a participant agreed to take part. */
const AGREED = "consent_version";

/**
 * Saves progress. Only an attempt that is still active changes, however many saves arrive at
 * once. A participant whose screening answer falls in a full quota is screened out ("quotaFull").
 */
export async function saveSession(id: string, token: string, next: Session): Promise<"ok" | "notFound" | "finished" | "quotaFull"> {
  const rows = await sql<{ data: Session; panel_id: string | null }>`select data, panel_id from sessions_run where id = ${id} and token_hash = ${sha(token)}`;
  if (!rows.length) return "notFound";
  const { data: current, panel_id } = rows[0];
  if (FINAL.has(current.status)) return "finished";
  // Identity fields stay as they were created; only progress changes. Answers and flags are added
  // to the stored ones, so an old tab cannot take newer ones away.
  const answers = { ...current.answers, ...next.answers };
  let merged: Session = { ...next, id: current.id, studyId: current.studyId, version: current.version, test: current.test, startedAt: current.startedAt, params: current.params, assignment: current.assignment, answers, flags: [...new Set([...current.flags, ...next.flags])] };
  let status = ["active", ...FINAL].includes(merged.status) ? merged.status : "active";
  // The link's parameters are stored once the participant agrees, if they hold the panel ID they started with.
  if (AGREED in answers && !(AGREED in current.answers) && !Object.keys(current.params).length) {
    const given = linkParams(next.params);
    if (!panel_id || Object.values(given).some((v) => panelCode(current.studyId, v) === panel_id)) merged.params = given;
  }
  // Nothing is kept of somebody who never agreed, but that they declined.
  const nothing = status === "declined" && !(AGREED in answers);
  if (nothing) merged = { ...merged, params: {}, answers: {}, flags: [], events: [], basket: undefined };
  let full = false;
  if (status !== "declined" && Object.keys(answers).length && (await quotaFull(merged, current))) {
    full = true;
    status = "screened";
    merged.flags = [...new Set([...merged.flags, "quota_full"])];
    merged.finishedAt ??= new Date().toISOString();
  }
  const saved = await sql`update sessions_run set data = ${json({ ...merged, status })}::jsonb, status = ${status}, updated_at = now(),
    panel_id = case when ${nothing} then null else panel_id end where id = ${id} and status = 'active' returning id`;
  if (!saved.length) return "finished";
  return full ? "quotaFull" : "ok";
}
