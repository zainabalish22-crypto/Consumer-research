import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { cleanPlan, PLAN_SCHEMA, planText, type Plan } from "@/lib/agent/plan";
import { cleanPeople, cleanReview, PEOPLE, PEOPLE_SCHEMA, REVIEW_SCHEMA, type Check, type Outcome, type Person, type Pilot, type PilotReport, type PilotWork, type Review } from "@/lib/agent/pilot";
import { checkLogic, checkRun, unread } from "@/lib/agent/pilotChecks";
import { groupsOf, groupText, planPeople, takeStudy } from "@/lib/agent/pilotPeople";
import { BUILD_SYSTEM, PEOPLE_SYSTEM, PLAN_SYSTEM, REVIEW_SYSTEM } from "@/lib/agent/prompts";
import { fakeClient, fakeEnabled } from "@/lib/agent/fake";
import { AGENT_TOOLS, agentOutline, runTool, stepDetail } from "@/lib/agent/tools";
import { newStudy } from "@/lib/study/defaults";
import { betweenFactors, cells } from "@/lib/study/engine";
import type { Lang, Question, Study } from "@/lib/study/types";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { addSimulated, canEdit, dropPilot, getStudy, saveStudy } from "./studies";

/**
 * The Asdaa Research Agent's projects. A project goes: drafting (the agent writes the plan) →
 * plan (waiting for approval 1; the researcher edits it or asks for changes) → building (the
 * agent calls studio tools, one model turn per request) → review (waiting for approval 2) →
 * approved. From review or approved the researcher can run a pilot (piloting), which goes back
 * to where it started. The page drives the work one request at a time ("advance"), so no request
 * runs longer than one model turn, and the researcher sees each step as it happens.
 */

const MODEL = "claude-opus-5-5";
/** New projects per researcher per day on the host's key. A researcher's own key has no cap here. */
/** Whether the agent can run on the host's side (a key in Vercel, or the local stand-in). */
export const agentReady = () => !!process.env.ANTHROPIC_API_KEY || fakeEnabled();
export const DAILY_PROJECTS = () => Number(process.env.AGENT_DAILY_PROJECTS || 3);
/** Model turns per project (plan, revisions, build and changes together), to bound the cost. */
const MAX_CALLS = () => Number(process.env.AGENT_MAX_CALLS || 80);
/** Turns without a tool call before the build stops and asks the researcher. */
const MAX_NUDGES = 2;

export type ProjectStatus = "drafting" | "plan" | "building" | "review" | "approved" | "piloting";
export type AgentStep = {
  at: string;
  kind: "request" | "plan" | "revised" | "edited" | "approved" | "tool" | "finished" | "accepted" | "pilot" | "pilotGroup" | "pilotDone" | "error";
  tool?: string;
  detail?: string;
  why?: string;
  ok?: boolean;
  text?: string;
};
export type BuildResult = { summary: string; toDo: string[] };
export type Project = {
  id: string;
  title: string;
  request: string;
  status: ProjectStatus;
  plan: Plan | null;
  result: BuildResult | null;
  pilot: Pilot | null;
  /** The study was changed or published since the pilot. */
  pilotOld: boolean;
  steps: AgentStep[];
  studyId: string | null;
  /** Waiting work for the agent: the researcher's request (plan revision or build change). */
  pending: string | null;
  ownKey: boolean;
  calls: number;
  createdAt: string;
  updatedAt: string;
};
export type ProjectSummary = Pick<Project, "id" | "title" | "status" | "studyId" | "createdAt" | "updatedAt">;

type Row = {
  id: string;
  owner_id: string;
  study_id: string | null;
  title: string;
  request: string;
  status: ProjectStatus;
  plan: Plan | null;
  result: BuildResult | null;
  pilot: Pilot | null;
  pilot_work: PilotWork | null;
  /** When the study's content last changed; null when it was deleted. */
  study_rev: string | null;
  steps: AgentStep[];
  messages: Anthropic.Beta.BetaMessageParam[];
  pending: string | null;
  own_key: boolean;
  calls: number;
  created_at: unknown;
  updated_at: unknown;
};

const iso = (v: unknown) => new Date(v as string).toISOString();
const now = () => new Date().toISOString();
const json = (v: unknown) => JSON.stringify(v);

function toProject(r: Row): Project {
  return {
    id: r.id,
    title: r.title,
    request: r.request,
    status: r.status,
    plan: r.plan,
    result: r.result,
    pilot: r.pilot,
    pilotOld: !!r.pilot?.report && r.pilot.rev !== (r.study_rev ?? ""),
    steps: r.steps ?? [],
    studyId: r.study_id,
    pending: r.pending,
    ownKey: r.own_key,
    calls: r.calls,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

async function row(userId: string, id: string): Promise<Row | null> {
  const rows = await sql<Row>`select p.*, s.content_updated_at::text as study_rev from agent_projects p left join studies s on s.id = p.study_id where p.id = ${id} and p.owner_id = ${userId}`;
  return rows[0] ?? null;
}

export async function listProjects(userId: string): Promise<ProjectSummary[]> {
  const rows = await sql<Row>`select id, title, status, study_id, created_at, updated_at from agent_projects where owner_id = ${userId} order by updated_at desc`;
  return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, studyId: r.study_id, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) }));
}

export async function getProject(userId: string, id: string) {
  const r = await row(userId, id);
  return r ? toProject(r) : null;
}

export async function deleteProject(userId: string, id: string) {
  // The built study stays: it is a normal draft in the studio.
  await sql`delete from agent_projects where id = ${id} and owner_id = ${userId}`;
}

/** How many projects and pilots the researcher may still start today on the host's key. */
export async function projectsLeft(userId: string) {
  const rows = await sql<{ projects: number }>`select projects from agent_usage where user_id = ${userId} and day = current_date`;
  return Math.max(0, DAILY_PROJECTS() - (rows[0]?.projects ?? 0));
}

/** Counts one project or pilot for today. False when today's are used up. */
async function countToday(userId: string): Promise<boolean> {
  // Counted first, atomically, so two quick requests can't both pass the cap.
  const rows = await sql<{ projects: number }>`insert into agent_usage (user_id, day, projects) values (${userId}, current_date, 1)
    on conflict (user_id, day) do update set projects = agent_usage.projects + 1 returning projects`;
  if ((rows[0]?.projects ?? 1) <= DAILY_PROJECTS()) return true;
  await uncountToday(userId);
  return false;
}
const uncountToday = (userId: string) => sql`update agent_usage set projects = projects - 1 where user_id = ${userId} and day = current_date and projects > 0`;

/** Starts a project from the researcher's question. "limit" when today's projects are used up. */
export async function createProject(userId: string, request: string, ownKey: boolean): Promise<Project | "limit"> {
  if (!ownKey && !(await countToday(userId))) return "limit";
  const id = `ap${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const steps: AgentStep[] = [{ at: now(), kind: "request", text: request }];
  await sql`insert into agent_projects (id, owner_id, title, request, status, steps, pending, own_key)
    values (${id}, ${userId}, ${request.slice(0, 120)}, ${request}, 'drafting', ${json(steps)}::jsonb, ${request}, ${ownKey})`;
  return (await getProject(userId, id))!;
}

/** Saves the given fields. With "was", only while the project is still in that state. */
async function save(id: string, p: Partial<{ status: ProjectStatus; plan: Plan | null; result: BuildResult | null; pilot: Pilot | null; steps: AgentStep[]; messages: unknown[]; pending: string | null; title: string; studyId: string }>, was?: ProjectStatus) {
  const r = (await sql<Row>`select * from agent_projects where id = ${id}`)[0];
  await sql`update agent_projects set
      status = ${p.status ?? r.status},
      plan = ${json(p.plan === undefined ? r.plan : p.plan)}::jsonb,
      result = ${json(p.result === undefined ? r.result : p.result)}::jsonb,
      pilot = ${json(p.pilot === undefined ? r.pilot : p.pilot)}::jsonb,
      steps = ${json(p.steps ?? r.steps)}::jsonb,
      messages = ${json(p.messages ?? r.messages)}::jsonb,
      pending = ${p.pending === undefined ? r.pending : p.pending},
      title = ${p.title ?? r.title},
      study_id = ${p.studyId ?? r.study_id},
      updated_at = now()
    where id = ${id} and (${was ?? null}::text is null or status = ${was ?? null})`;
}

/* ------------------------------------------------------------------ researcher actions */

export type ActionError = "notFound" | "state" | "bad";

/** The researcher's own edit of the plan (approval 1 not given yet). */
export async function editPlan(userId: string, id: string, plan: unknown): Promise<Project | ActionError> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  if (r.status !== "plan") return "state";
  const clean = cleanPlan(plan);
  if (!clean) return "bad";
  await save(id, { plan: clean, title: clean.title || r.title, steps: [...r.steps, { at: now(), kind: "edited" }] });
  return (await getProject(userId, id))!;
}

/** Asks the agent for a change: to the plan before approval, or to the study after the build. */
export async function requestChange(userId: string, id: string, text: string): Promise<Project | ActionError | "tooMany"> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  const request = text.trim().slice(0, 4000);
  if (!request) return "bad";
  if (r.calls >= MAX_CALLS()) return "tooMany";
  const steps = [...r.steps, { at: now(), kind: "request" as const, text: request }];
  if (r.status === "plan") await save(id, { status: "drafting", pending: request, steps }, r.status);
  else if (r.status === "review" || r.status === "approved") {
    const messages = [...r.messages, { role: "user", content: `The researcher asks for these changes to the study:\n${request}\n\nMake them with the tools, then call finish_build again.` }];
    await save(id, { status: "building", pending: null, messages, steps, result: null }, r.status);
  } else return "state";
  return (await getProject(userId, id))!;
}

/** Approval 1: the plan is approved; a draft study is created and the build starts. */
export async function approvePlan(userId: string, id: string, locale: "en" | "ar"): Promise<Project | ActionError> {
  const r = await row(userId, id);
  if (!r || !r.plan) return r ? "state" : "notFound";
  if (r.status !== "plan") return "state";
  const plan = r.plan;
  const lang = plan.studyLanguages[0] ?? locale;
  const base = newStudy(plan.environment === "shop" ? "shop" : "form", plan.title || r.title, lang, plan.studyLanguages);
  const study: Study = { ...base, agentProject: id };
  // newStudy's own starter shop step and products are replaced by the agent's set_shop.
  if (plan.environment === "shop") study.blocks = study.blocks.filter((b) => b.type !== "shop");
  study.shop = undefined;
  if (study.kind === "shop") study.kind = "form";
  if ((await saveStudy(userId, study)) !== "saved") return "state";
  const messages = [{ role: "user", content: `Approved plan:\n\n${planText(plan)}\n\nThe draft study now looks like this:\n${agentOutline(study)}\n\nBuild the plan.` }];
  await save(id, { status: "building", studyId: study.id, messages, steps: [...r.steps, { at: now(), kind: "approved" }] });
  return (await getProject(userId, id))!;
}

/** Approval 2: the researcher accepts the built study. */
export async function acceptBuild(userId: string, id: string): Promise<Project | ActionError> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  if (r.status !== "review") return "state";
  await save(id, { status: "approved", steps: [...r.steps, { at: now(), kind: "accepted" }] }, "review");
  return (await getProject(userId, id))!;
}

/* ------------------------------------------------------------------ the agent's work */

export type AdvanceError = ActionError | "busy" | "ownKey" | "tooMany" | "notSetUp" | "badKey" | "failed" | "declined" | "rateLimited";

const textOf = (content: Anthropic.Beta.BetaContentBlock[]) =>
  content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

const working = (r: Row) => r.status === "drafting" || r.status === "building" || r.status === "piloting";

/** Times a turn's tools are applied again because someone saved the study in between. */
const SAVE_TRIES = 3;

/**
 * Does the next piece of the agent's work, if there is one: writes or revises the plan, or runs
 * one build turn (one model call and the tools it asks for). One request at a time per project.
 */
export async function advance(userId: string, id: string, ownKey: string): Promise<Project | AdvanceError> {
  const before = await row(userId, id);
  if (!before) return "notFound";
  if (!working(before)) return (await getProject(userId, id))!;
  if ((before.own_key || (before.status === "piloting" && before.pilot?.ownKey)) && !ownKey) return "ownKey";
  if (before.calls >= MAX_CALLS() && before.status !== "building") return "tooMany";
  const apiKey = ownKey || process.env.ANTHROPIC_API_KEY || "";
  if (!apiKey && !fakeEnabled()) return "notSetUp";

  const lock = await sql`update agent_projects set busy_until = now() + interval '5 minutes'
    where id = ${id} and (busy_until is null or busy_until < now()) returning id`;
  if (!lock.length) return "busy";

  // On the developer's computer without a key, a scripted stand-in (see lib/agent/fake.ts).
  const client = !apiKey && fakeEnabled() ? (fakeClient as unknown as Anthropic) : new Anthropic({ apiKey });
  try {
    // Read again under the lock: another tab may have finished this turn a moment ago.
    const r = await row(userId, id);
    if (!r) return "notFound";
    if (!working(r)) return (await getProject(userId, id))!;
    if (r.calls >= MAX_CALLS()) {
      if (r.status !== "building") return "tooMany";
      // No turns left in the middle of a build: hand it back rather than leave it waiting for ever.
      await save(id, { status: "review", steps: [...r.steps, { at: now(), kind: "error", text: "tooMany" }] });
      return (await getProject(userId, id))!;
    }
    if (r.status === "drafting") return await draftPlan(client, userId, r);
    if (r.status === "piloting") return await pilotTurn(client, userId, r);
    return await buildTurn(client, userId, r);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return ownKey ? "badKey" : "notSetUp";
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) return "rateLimited";
    console.error("agent failed", e instanceof Error ? e.message : e);
    return "failed";
  } finally {
    await sql`update agent_projects set busy_until = null where id = ${id}`;
  }
}

async function count(id: string, usage: Anthropic.Beta.BetaUsage) {
  const input = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  await sql`update agent_projects set calls = calls + 1, input_tokens = input_tokens + ${input}, output_tokens = output_tokens + ${usage.output_tokens ?? 0} where id = ${id}`;
}

async function draftPlan(client: Anthropic, userId: string, r: Row): Promise<Project | AdvanceError> {
  const revising = !!r.plan;
  const content = revising
    ? `The researcher's question:\n${r.request}\n\nThe current plan (JSON):\n${json(r.plan)}\n\nThe researcher asks for this change:\n${r.pending ?? ""}\n\nReturn the whole revised plan.`
    : `The researcher's question and notes:\n${r.request}`;
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: { type: "json_schema", schema: PLAN_SCHEMA } },
    system: [{ type: "text", text: PLAN_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
  });
  await count(r.id, res.usage);
  if (res.stop_reason === "refusal") {
    await save(r.id, { status: revising ? "plan" : "drafting", pending: revising ? null : r.pending, steps: [...r.steps, { at: now(), kind: "error", text: "declined" }] });
    return "declined";
  }
  let plan: Plan | null = null;
  try {
    plan = cleanPlan(JSON.parse(textOf(res.content)));
  } catch {
    plan = null;
  }
  if (!plan || res.stop_reason === "max_tokens") return "failed";
  await save(r.id, { status: "plan", plan, title: plan.title || r.title, pending: null, steps: [...r.steps, { at: now(), kind: revising ? "revised" : "plan" }] });
  return (await getProject(userId, r.id))!;
}

async function buildTurn(client: Anthropic, userId: string, r: Row): Promise<Project | AdvanceError> {
  const read = () => (r.study_id ? getStudy(userId, r.study_id) : null);
  const gone = async () => {
    await save(r.id, { status: "review", result: null, steps: [...r.steps, { at: now(), kind: "error", text: "studyGone" }] });
    return (await getProject(userId, r.id))!;
  };
  if (!(await read())) return gone();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium" },
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: BUILD_SYSTEM }],
    tools: AGENT_TOOLS,
    messages: r.messages,
  });
  await count(r.id, res.usage);
  const steps = [...r.steps];
  // The reply is kept whole (thinking blocks included), as the API needs it on the next turn.
  const messages: Anthropic.Beta.BetaMessageParam[] = [...r.messages, { role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] }];

  if (res.stop_reason === "refusal") {
    steps.push({ at: now(), kind: "error", text: "declined" });
    await save(r.id, { status: "review", steps, messages: r.messages });
    return "declined";
  }

  const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
  if (!uses.length) {
    // The agent stopped without finishing. Nudge it a few times, then hand back to the researcher.
    const nudges = r.messages.filter((m) => m.role === "user" && typeof m.content === "string" && m.content.startsWith("[continue]")).length;
    if (nudges >= MAX_NUDGES || res.stop_reason === "max_tokens") {
      steps.push({ at: now(), kind: "error", text: textOf(res.content).slice(0, 1000) || "stopped" });
      await save(r.id, { status: "review", steps, messages });
    } else {
      messages.push({ role: "user", content: "[continue] Keep building with the tools, and call finish_build when the study matches the plan." });
      await save(r.id, { steps, messages });
    }
    return (await getProject(userId, r.id))!;
  }

  // The tools run on the study as it is now, not as it was before the model's reply: the
  // researcher may have edited or published it meanwhile. If someone saves while they run, they
  // run again on the newer study, so neither side's work is overwritten.
  let turn: ReturnType<typeof runTools> | null = null;
  for (let i = 0; i < SAVE_TRIES && !turn; i++) {
    const current = await read();
    if (!current) return gone();
    const t = runTools(uses, current.study, current.meta.publishedVersion !== null);
    const saved = t.study === current.study || (await saveStudy(userId, { ...t.study, agentProject: r.id, updatedAt: now() }, { rev: current.rev })) === "saved";
    if (saved) turn = t;
  }
  if (!turn) return "failed";
  steps.push(...turn.steps);
  messages.push({ role: "user", content: turn.results });
  if (turn.done) {
    steps.push({ at: now(), kind: "finished" });
    await save(r.id, { status: "review", result: turn.done, steps, messages });
  } else await save(r.id, { steps, messages });
  return (await getProject(userId, r.id))!;
}

/* ------------------------------------------------------------------ the pilot */

/** Conditions a pilot can look through; more would be too many to try with 20 people anyway. */
const MAX_CONDITIONS = 100;

export type PilotError = "pilotLimit" | "ownKey" | "tooMany" | "notSetUp" | "conditions";

/**
 * Starts a pilot of the built study: plans the simulated participants and keeps a copy of the
 * draft, so an edit made meanwhile can't mix two versions. Counts as one of today's projects.
 */
export async function startPilot(userId: string, id: string, ownKey: boolean): Promise<Project | ActionError | PilotError> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  if (r.status !== "review" && r.status !== "approved") return "state";
  const found = r.study_id ? await getStudy(userId, r.study_id) : null;
  if (!found || !canEdit(found.access.role)) return "state";
  if (r.own_key && !ownKey) return "ownKey";
  if (!ownKey && !agentReady()) return "notSetUp";
  const study = found.study;
  if (betweenFactors(study.design).reduce((n, f) => n * f.levels.length, 1) > MAX_CONDITIONS) return "conditions";
  const pilotId = randomUUID().replace(/-/g, "").slice(0, 12);
  const people = planPeople(study, pilotId, PEOPLE);
  const groups = groupsOf(study, pilotId, people);
  if (r.calls + groups.length + 1 > MAX_CALLS()) return "tooMany";
  if (!ownKey && !(await countToday(userId))) return "pilotLimit";
  const pilot: Pilot = {
    id: pilotId,
    startedAt: now(),
    from: r.status,
    ownKey,
    lang: r.plan && study.languages.includes(r.plan.lang) ? r.plan.lang : study.languages[0],
    total: people.length,
    done: people.length - groups.flat().length,
    rev: r.study_rev ?? "",
    report: null,
    sent: [],
  };
  const work: PilotWork = { study, people, groups, next: 0, answers: {}, notes: [], previous: r.pilot };
  // Two clicks at once start one pilot; the other is not counted.
  const started = await sql`update agent_projects set status = 'piloting', pilot = ${json(pilot)}::jsonb, pilot_work = ${json(work)}::jsonb, steps = ${json([...r.steps, { at: now(), kind: "pilot" }])}::jsonb, updated_at = now()
    where id = ${id} and status = ${r.status} returning id`;
  if (!started.length) {
    if (!ownKey) await uncountToday(userId);
    return "state";
  }
  return (await getProject(userId, id))!;
}

/** Saves a pilot's progress. False when it was stopped or another one was started meanwhile. */
async function savePilot(id: string, p: { status: ProjectStatus; pilot: Pilot; work: PilotWork | null; steps: AgentStep[] }) {
  const saved = await sql`update agent_projects set status = ${p.status}, pilot = ${json(p.pilot)}::jsonb, pilot_work = ${p.work && json(p.work)}::jsonb, steps = ${json(p.steps)}::jsonb, updated_at = now()
    where id = ${id} and status = 'piloting' and pilot->>'id' = ${p.pilot.id} returning id`;
  return saved.length > 0;
}

/** Ends a running pilot without a report; the one before it is shown again. Needs no key and no turns. */
export async function stopPilot(userId: string, id: string): Promise<Project | ActionError> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  if (r.status !== "piloting") return "state";
  await endPilot(r, "pilotStopped");
  return (await getProject(userId, id))!;
}

async function endPilot(r: Row, text: string) {
  const ended = await sql`update agent_projects set status = ${r.pilot?.from ?? "review"}, pilot = ${json(r.pilot_work?.previous ?? null)}::jsonb, pilot_work = null, steps = ${json([...r.steps, { at: now(), kind: "error", text }])}::jsonb, updated_at = now()
    where id = ${r.id} and status = 'piloting' and coalesce(pilot->>'id', '') = ${r.pilot?.id ?? ""} returning id`;
  // Only when it was really stopped: one that finished a moment before keeps its sessions.
  if (ended.length && r.study_id && r.pilot) await dropPilot(r.study_id, r.pilot.id);
}

/** One piece of the pilot: Claude answers for one group of participants, or, at the end, the report. */
async function pilotTurn(client: Anthropic, userId: string, r: Row): Promise<Project | AdvanceError> {
  const pilot = r.pilot;
  const work = r.pilot_work;
  if (!pilot || !work || !r.study_id) {
    await endPilot(r, "studyGone");
    return (await getProject(userId, r.id))!;
  }
  const group = work.groups[work.next];
  if (!group) return finishPilot(client, userId, r, pilot, work);

  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: PEOPLE_SCHEMA } },
    system: [{ type: "text", text: PEOPLE_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: groupText(work.study, pilot.id, work.people.filter((p) => group.includes(p.n))) }],
  });
  await count(r.id, res.usage);
  // Declined or cut short: the program answers for them, and the report says how often it did.
  const reply = cleanPeople(res.stop_reason === "refusal" ? "" : textOf(res.content), group);
  const done = pilot.done + group.length;
  await savePilot(r.id, {
    status: "piloting",
    pilot: { ...pilot, done },
    work: { ...work, next: work.next + 1, answers: { ...work.answers, ...Object.fromEntries([...reply.answers].map(([n, a]) => [n, [...a]])) }, notes: [...work.notes, ...reply.notes] },
    steps: [...r.steps, { at: now(), kind: "pilotGroup", detail: `${done} / ${pilot.total}` }],
  });
  return (await getProject(userId, r.id))!;
}

/** The end of a pilot: everyone takes the study, everything is counted, and Claude reviews the notes. */
async function finishPilot(client: Anthropic, userId: string, r: Row, pilot: Pilot, work: PilotWork): Promise<Project | AdvanceError> {
  const { study, people, notes } = work;
  const at = now();
  const taken = people.map((p) => takeStudy(study, pilot.id, p, work.answers[p.n] && new Map(work.answers[p.n]), at));
  const outcomes = taken.map((t) => t.outcome);
  const minutes = middleOf(outcomes.filter((o) => o.status === "completed").map((o) => o.minutes));
  const checks: Check[] = [...checkLogic(study), ...checkRun(study, people, outcomes, minutes)].map((c, i) => ({ id: `c${i + 1}`, ...c }));

  const who = (n: number) => people.find((p) => p.n === n)!;
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: REVIEW_SCHEMA } },
    system: [{ type: "text", text: REVIEW_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          `Report language: ${pilot.lang === "ar" ? "Arabic" : "English"}`,
          `# Approved plan\n${r.plan ? planText(r.plan) : ""}`,
          `# The study\n${agentOutline(study)}`,
          `# Problems found by the program\n${checks.map((c) => `${c.id}${c.yours ? " (for the researcher)" : ""}: ${checkText(c, "en")}`).join("\n") || "None."}`,
          `# Notes from the participants\n${notes.map((x) => `Person ${x.n} (${who(x.n).lang}, ${who(x.n).attention}) on ${x.q}: ${x.problem}`).join("\n") || "None."}`,
        ].join("\n\n"),
      },
    ],
  });
  await count(r.id, res.usage);
  // Without a usable review the notes are shown as they were written, rather than paying again.
  const review = res.stop_reason === "refusal" ? null : cleanReview(textOf(res.content), checks.filter((c) => !c.yours).map((c) => c.id), people.map((p) => p.n));

  // Stopped while Claude was reading: nothing is saved.
  if (!(await sql`select 1 from agent_projects where id = ${r.id} and status = 'piloting' and pilot->>'id' = ${pilot.id}`).length) return (await getProject(userId, r.id))!;
  if (!(await addSimulated(userId, study.id, taken.map((t) => t.session)))) {
    await endPilot(r, "studyGone");
    return (await getProject(userId, r.id))!;
  }
  const number = (s: Outcome["status"]) => outcomes.filter((o) => o.status === s).length;
  const report: PilotReport = {
    summary: review?.summary ?? "",
    done: { completed: number("completed"), screened: number("screened"), declined: number("declined"), stuck: number("stuck") },
    failedAttention: outcomes.filter((o) => o.failed.length).length,
    hasAttention: study.blocks.some((b) => b.type === "questions" && b.questions.some((q) => q.attention)),
    minutes: minutes === null ? null : Math.max(1, Math.round(minutes)),
    conditions: conditionsOf(study, people.filter((_, i) => outcomes[i].status === "completed")),
    unread: unread(study, checks, new Set(taken.flatMap((t) => t.read))),
    checks,
    changes: review?.changes ?? {},
    wording: (review?.wording ?? rawNotes(notes)).map((w, i) => ({ id: `w${i + 1}`, where: whereOf(study, w.q), problem: w.problem, change: w.change, people: w.people.length, level: w.important ? "must" : "should" })),
    filled: outcomes.reduce((n, o) => n + o.filled, 0),
    noReview: !review,
    village: study.blocks.some((b) => b.type === "village"),
  };
  const saved = await savePilot(r.id, { status: pilot.from, pilot: { ...pilot, done: pilot.total, finishedAt: now(), report }, work: null, steps: [...r.steps, { at: now(), kind: "pilotDone" }] });
  // Stopped while the sessions were being saved: take them back.
  if (!saved) await dropPilot(study.id, pilot.id);
  return (await getProject(userId, r.id))!;
}

const middleOf = (list: number[]) => {
  const a = [...list].sort((x, y) => x - y);
  return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.ceil((a.length - 1) / 2)]) / 2 : null;
};

/** A check in words: the same text the page shows, for the agent and its list of steps. */
function checkText(c: Check, locale: Lang): string {
  const m = (locale === "ar" ? ar : en).agent;
  const values: Record<string, string | number> = { ...c.values };
  if (c.kind === "text_missing") values.lang = m.plan.lang[values.lang as Lang];
  const text = m.pilot.checks[c.kind].replace(/\{(\w+)\}/g, (all, k: string) => String(values[k] ?? all));
  const label = c.where && (c.where.label[locale] || c.where.label.en || c.where.label.ar);
  return `${[c.where?.variable ?? c.where?.block, label && `“${label}”`].filter(Boolean).join(" ")}${c.where ? ": " : ""}${text}`;
}

/** The participants' notes, one entry per question, for when Claude gave no review. */
function rawNotes(notes: PilotWork["notes"]): Review["wording"] {
  const by = new Map<string, PilotWork["notes"]>();
  for (const x of notes) by.set(x.q, [...(by.get(x.q) ?? []), x]);
  return [...by].slice(0, 12).map(([q, list]) => ({ q, problem: [...new Set(list.map((x) => x.problem))].slice(0, 3).join("\n"), change: "", people: [...new Set(list.map((x) => x.n))], important: false }));
}

/** The question or step a note is about. A matrix row or a repeated section adds an ending to the variable. */
function whereOf(study: Study, q: string): Check["where"] {
  const questions = study.blocks.flatMap((b) => (b.type === "questions" ? b.questions : []));
  const question = questions.find((x) => x.variable === q) ?? questions.find((x) => q.startsWith(`${x.variable}/`)) ?? questions.find((x) => exportNames(study, x).includes(q));
  if (question) return { variable: question.variable, label: question.text };
  const block = study.blocks.find((b) => b.id === q || Object.values(b.title).includes(q));
  return block && { block: block.id, label: block.title };
}
const exportNames = (study: Study, q: Question) => (study.design?.factors ?? []).flatMap((f) => f.levels.map((l) => `${q.variable}_${l.value}`));

/** Every combination of between-subjects levels, named, with how many completed it. */
function conditionsOf(study: Study, completed: Person[]): PilotReport["conditions"] {
  const factors = betweenFactors(study.design);
  if (!factors.length) return [];
  return cells(study.design).map((cell) => {
    const name = (lang: Lang) =>
      factors
        .map((f) => f.levels.find((l) => l.id === cell[f.id])!)
        .map((l) => l.label[lang] || l.label.en || l.label.ar || l.value)
        .join(" × ");
    return { label: { en: name("en"), ar: name("ar") }, completed: completed.filter((p) => factors.every((f) => p.assignment.between[f.id] === cell[f.id])).length };
  });
}

/** Sends the findings the researcher ticked to the agent, which changes the study with its tools. */
export async function applyFixes(userId: string, id: string, ids: unknown, locale: Lang): Promise<Project | ActionError | "tooMany"> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  const pilot = r.pilot;
  if (!pilot?.report || !Array.isArray(ids)) return "bad";
  if (r.status !== "review" && r.status !== "approved") return "state";
  if (r.calls >= MAX_CALLS()) return "tooMany";
  const { checks, changes, wording } = pilot.report;
  const wanted = (x: { id: string }) => ids.includes(x.id) && !pilot.sent.includes(x.id);
  // Built from the stored report, never from text sent by the page.
  const items = [
    ...checks.filter((c) => wanted(c) && !c.yours).map((c) => ({ id: c.id, problem: checkText(c, "en"), change: changes[c.id] ?? "", shown: changes[c.id] || checkText(c, locale) })),
    ...wording.filter((w) => wanted(w) && w.change).map((w) => ({ id: w.id, problem: [w.where?.variable ?? w.where?.block, w.problem].filter(Boolean).join(": "), change: w.change, shown: w.change })),
  ];
  if (!items.length) return "bad";
  const text = items.map((x, i) => `${i + 1}. Problem: ${x.problem}${x.change ? `\n   Change: ${x.change}` : ""}`).join("\n");
  const messages = [
    ...r.messages,
    {
      role: "user",
      content: `The researcher ran a pilot with simulated participants and chose these changes to the study:\n${text}\n\nMake these changes and no others with the tools, then call finish_build again. set_design replaces the whole design, so give every factor and quota that should stay. Put anything the tools can't do on the to_do list.`,
    },
  ];
  const steps: AgentStep[] = [...r.steps, { at: now(), kind: "request", text: items.map((x, i) => `${i + 1}. ${x.shown}`).join("\n").slice(0, 8000) }];
  await save(id, { status: "building", pending: null, messages, steps, result: null, pilot: { ...pilot, sent: [...pilot.sent, ...items.map((x) => x.id)] } }, r.status);
  return (await getProject(userId, id))!;
}

/** Runs one reply's tool calls in order on the study, and notes each step for the researcher. */
function runTools(uses: Anthropic.Beta.BetaToolUseBlock[], start: Study, published: boolean) {
  let study = start;
  const steps: AgentStep[] = [];
  const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
  let done: BuildResult | null = null;
  for (const use of uses) {
    const before = study;
    const out = runTool(study, use.name, use.input, published);
    study = out.study;
    results.push({ type: "tool_result", tool_use_id: use.id, content: out.result.slice(0, 20000), ...(out.error ? { is_error: true } : {}) });
    const input = (use.input ?? {}) as { why?: unknown };
    if (use.name !== "view_study")
      steps.push({ at: now(), kind: "tool", tool: use.name, detail: stepDetail(use.name, use.input, use.name === "remove_block" ? before : out.study).slice(0, 300), why: typeof input.why === "string" ? input.why.slice(0, 500) : undefined, ok: !out.error, text: out.error ? out.result.slice(0, 500) : undefined });
    if (out.done) done = out.done;
  }
  return { study, steps, results, done };
}
