import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { cleanPlan, PLAN_SCHEMA, planText, type Plan } from "@/lib/agent/plan";
import { BUILD_SYSTEM, PLAN_SYSTEM } from "@/lib/agent/prompts";
import { fakeClient, fakeEnabled } from "@/lib/agent/fake";
import { AGENT_TOOLS, agentOutline, runTool, stepDetail } from "@/lib/agent/tools";
import { newStudy } from "@/lib/study/defaults";
import type { Study } from "@/lib/study/types";
import { getStudy, saveStudy } from "./studies";

/**
 * The Asdaa Research Agent's projects. A project goes: drafting (the agent writes the plan) →
 * plan (waiting for approval 1; the researcher edits it or asks for changes) → building (the
 * agent calls studio tools, one model turn per request) → review (waiting for approval 2) →
 * approved. The page drives the work one request at a time ("advance"), so no request runs
 * longer than one model turn, and the researcher sees each step as it happens.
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

export type ProjectStatus = "drafting" | "plan" | "building" | "review" | "approved";
export type AgentStep = {
  at: string;
  kind: "request" | "plan" | "revised" | "edited" | "approved" | "tool" | "finished" | "accepted" | "error";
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
  const rows = await sql<Row>`select * from agent_projects where id = ${id} and owner_id = ${userId}`;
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

/** How many projects the researcher may still start today on the host's key. */
export async function projectsLeft(userId: string) {
  const rows = await sql<{ projects: number }>`select projects from agent_usage where user_id = ${userId} and day = current_date`;
  return Math.max(0, DAILY_PROJECTS() - (rows[0]?.projects ?? 0));
}

/** Starts a project from the researcher's question. "limit" when today's projects are used up. */
export async function createProject(userId: string, request: string, ownKey: boolean): Promise<Project | "limit"> {
  if (!ownKey) {
    // Counted first, atomically, so two quick requests can't both pass the cap.
    const rows = await sql<{ projects: number }>`insert into agent_usage (user_id, day, projects) values (${userId}, current_date, 1)
      on conflict (user_id, day) do update set projects = agent_usage.projects + 1 returning projects`;
    if ((rows[0]?.projects ?? 1) > DAILY_PROJECTS()) {
      await sql`update agent_usage set projects = projects - 1 where user_id = ${userId} and day = current_date`;
      return "limit";
    }
  }
  const id = `ap${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const steps: AgentStep[] = [{ at: now(), kind: "request", text: request }];
  await sql`insert into agent_projects (id, owner_id, title, request, status, steps, pending, own_key)
    values (${id}, ${userId}, ${request.slice(0, 120)}, ${request}, 'drafting', ${json(steps)}::jsonb, ${request}, ${ownKey})`;
  return (await getProject(userId, id))!;
}

async function save(id: string, p: Partial<{ status: ProjectStatus; plan: Plan | null; result: BuildResult | null; steps: AgentStep[]; messages: unknown[]; pending: string | null; title: string; studyId: string }>) {
  const r = (await sql<Row>`select * from agent_projects where id = ${id}`)[0];
  await sql`update agent_projects set
      status = ${p.status ?? r.status},
      plan = ${json(p.plan === undefined ? r.plan : p.plan)}::jsonb,
      result = ${json(p.result === undefined ? r.result : p.result)}::jsonb,
      steps = ${json(p.steps ?? r.steps)}::jsonb,
      messages = ${json(p.messages ?? r.messages)}::jsonb,
      pending = ${p.pending === undefined ? r.pending : p.pending},
      title = ${p.title ?? r.title},
      study_id = ${p.studyId ?? r.study_id},
      updated_at = now()
    where id = ${id}`;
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
export async function requestChange(userId: string, id: string, text: string): Promise<Project | ActionError> {
  const r = await row(userId, id);
  if (!r) return "notFound";
  const request = text.trim().slice(0, 4000);
  if (!request) return "bad";
  const steps = [...r.steps, { at: now(), kind: "request" as const, text: request }];
  if (r.status === "plan") await save(id, { status: "drafting", pending: request, steps });
  else if (r.status === "review" || r.status === "approved") {
    const messages = [...r.messages, { role: "user", content: `The researcher asks for these changes to the study:\n${request}\n\nMake them with the tools, then call finish_build again.` }];
    await save(id, { status: "building", pending: null, messages, steps, result: null });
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
  await save(id, { status: "approved", steps: [...r.steps, { at: now(), kind: "accepted" }] });
  return (await getProject(userId, id))!;
}

/* ------------------------------------------------------------------ the agent's work */

export type AdvanceError = ActionError | "busy" | "ownKey" | "tooMany" | "notSetUp" | "badKey" | "failed" | "declined" | "rateLimited";

const textOf = (content: Anthropic.Beta.BetaContentBlock[]) =>
  content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

const working = (r: Row) => r.status === "drafting" || r.status === "building";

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
  if (before.own_key && !ownKey) return "ownKey";
  if (before.calls >= MAX_CALLS()) return "tooMany";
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
    if (r.calls >= MAX_CALLS()) return "tooMany";
    if (r.status === "drafting") return await draftPlan(client, userId, r);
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
