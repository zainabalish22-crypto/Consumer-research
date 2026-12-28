import * as project from "@/app/api/agent/[id]/route";
import * as projects from "@/app/api/agent/route";
import type { Project } from "@/lib/server/agent";
import { call, type Reply, type Researcher } from "./site";

/** The agent's page: it asks the server for one piece of work at a time. */

// The stand-in for Claude waits 0.6 s per reply so the page can be watched; the tests don't need that.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void, ms?: number, ...more: unknown[]) => realTimeout(f, ms === 600 ? 30 : ms, ...more)) as typeof setTimeout;
export const wait = (ms: number) => new Promise((r) => realTimeout(r, ms));

export const act = (who: Researcher | null, id: string, action: string, more: object = {}, headers?: Record<string, string>) => call(who, project.POST, id, { method: "POST", body: { action, ...more }, headers });
export const ask = (who: Researcher | null, request: string) => call(who, projects.POST as never, "", { method: "POST", body: { request } });
export const see = async (who: Researcher | null, id: string) => (await call(who, project.GET, id)).body.project as Project;

const project_ = (r: Reply): Project => {
  if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
  return r.body.project;
};
/** Does this action, or fails the test with the server's reply. */
export const did = async (reply: Promise<Reply>) => project_(await reply);

/** Lets the agent work until it needs the researcher. */
export async function finish(who: Researcher, id: string): Promise<Project> {
  for (let i = 0; i < 80; i++) {
    const p = await did(act(who, id, "advance"));
    if (!["drafting", "building", "piloting"].includes(p.status)) return p;
  }
  throw new Error("the agent never finished");
}
/** From a question to a built draft study: plan, approval 1, build. */
export async function build(who: Researcher, request: string): Promise<Project> {
  const { id } = await did(ask(who, request));
  await finish(who, id);
  await did(act(who, id, "approvePlan", { locale: "en" }));
  return finish(who, id);
}
