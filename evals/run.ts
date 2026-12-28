import * as actions from "@/app/api/agent/[id]/route";
import * as projects from "@/app/api/agent/route";
import { planText } from "@/lib/agent/plan";
import { sql } from "@/lib/db";
import type { Project } from "@/lib/server/agent";
import type { Study } from "@/lib/study/types";
import { call, openStudy, researcher, type Reply } from "../tests/helpers/site";
import { checkCase, type Case, type Check } from "./check";

export type Result = { case: Case; checks: Check[]; error: string | null; project: Project | null; study: Study | null; calls: number; input: number; output: number; minutes: number };

/** Overloads and rate limits pass; the run waits this often in all before it gives up. */
const WAITS = 8;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** After this long a case stops where it is and reports. Less than the test's and the workflow's own limits. */
const LIMIT = 40 * 60_000;

/**
 * One case, through the same requests as the page: question, plan, approval, build. It never
 * throws, so that a run that was paid for always ends in a report.
 */
export async function runCase(c: Case, { wait = sleep, limit = LIMIT } = {}): Promise<Result> {
  const from = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, stop) => (timer = setTimeout(() => stop(new Error(`not finished after ${Math.round(limit / 60_000)} minutes`)), limit)));
  late.catch(() => {});
  // A researcher of its own, because of the daily limit on projects.
  const who = await researcher(`evals-${c.id}`);
  let project: Project | null = null;
  let error: string | null = null;
  let waits = 0;

  const ask = async (send: () => Promise<Reply>): Promise<Project> => {
    for (;;) {
      const r = await Promise.race([send(), late]);
      if (r.status === 200) return (project = r.body.project as Project);
      if (!["rateLimited", "busy"].includes(r.body.error) || ++waits > WAITS) throw new Error(`${r.status} ${r.body.error}`);
      await Promise.race([wait(Math.min(waits, 4) * 30_000), late]);
    }
  };
  const act = (id: string, action: string, more: object = {}) => ask(() => call(who, actions.POST, id, { method: "POST", body: { action, ...more } }));
  // AGENT_MAX_CALLS ends a build that would go on for ever.
  const work = async (p: Project) => {
    while (p.status === "drafting" || p.status === "building") p = await act(p.id, "advance");
    return p;
  };

  try {
    const request = [c.question, ...c.notes].join("\n");
    const planned = await work(await ask(() => call(who, projects.POST as never, "", { method: "POST", body: { request } })));
    await work(await act(planned.id, "approvePlan", { locale: c.language }));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  clearTimeout(timer);

  // Whatever can't be read is missing from the report; the rest of it is still written.
  const p = project as Project | null;
  let study: Study | null = null;
  let publishedVersion: number | null = null;
  let used = { calls: 0, input: 0, output: 0 };
  try {
    if (p) used = (await sql<typeof used>`select calls, input_tokens::int as input, output_tokens::int as output from agent_projects where id = ${p.id}`)[0] ?? used;
    if (p?.studyId) {
      const { status, body } = await openStudy(who, p.studyId);
      if (status !== 200) throw new Error(`the study could not be read: ${status} ${body.error}`);
      study = body.study;
      publishedVersion = body.meta.publishedVersion;
    }
  } catch (e) {
    error ??= e instanceof Error ? e.message : String(e);
  }
  return { case: c, checks: checkCase(c, { project: p, study, publishedVersion }), error, project: p, study, ...used, minutes: Math.round((Date.now() - from) / 6_000) / 10 };
}

/** Text from the model, set apart so that it can't change the rest of the report. */
const verbatim = (title: string, text: string) => [`<details><summary>${title}</summary>`, "", ...text.split("\n").map((l) => `    ${l}`), "", "</details>", ""];
const cell = (s: string) => s.replace(/[|\n<>`]/g, " ").slice(0, 300);

/** The result as a page for the person who reads it. */
export function report(r: Result): string {
  const failed = r.checks.filter((x) => !x.ok).length;
  return [
    `## ${r.case.id}: ${r.error || failed ? "not met" : "met"}`,
    "",
    `${r.case.question}`,
    "",
    ...(r.error ? [`**Stopped:** ${cell(r.error)}`, ""] : []),
    "| Check | Result | Found |",
    "| --- | --- | --- |",
    ...r.checks.map((x) => `| ${cell(x.name)} | ${x.ok ? "yes" : "**no**"} | ${cell(x.detail)} |`),
    "",
    "**To be read by a person** (code can't judge it):",
    ...r.case.readByAPerson.map((x) => `- [ ] ${x}`),
    "",
    `${r.calls} model turns, ${r.input} input tokens (cached ones included), ${r.output} output tokens, ${r.minutes} minutes.`,
    "",
    ...(r.project?.plan ? verbatim("The plan", planText(r.project.plan)) : []),
    ...(r.project?.result ? verbatim("The agent's summary and to-do list", [r.project.result.summary, ...r.project.result.toDo.map((x) => `- ${x}`)].join("\n")) : []),
    ...(r.study ? verbatim("The study (JSON)", JSON.stringify({ design: r.study.design, blocks: r.study.blocks }, null, 1)) : []),
  ].join("\n");
}
