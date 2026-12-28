import { randomUUID } from "node:crypto";
import * as run from "@/app/api/run/[id]/route";
import * as start from "@/app/api/run/[id]/start/route";
import * as attempt from "@/app/api/run/session/[id]/route";
import * as one from "@/app/api/studies/[id]/route";
import * as publish from "@/app/api/studies/[id]/publish/route";
import { startSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Answer, Session, Study } from "@/lib/study/types";

/** The site as researchers and participants reach it: through its own routes, with a cookie or a link. */

const jar = (globalThis as { testCookies?: Map<string, string> }).testCookies!;
const COOKIE = "tess_session";

export type Researcher = { id: string; email: string; cookie: string };
/** A signed-in researcher with a confirmed address, or not. */
export async function researcher(name: string, confirmed = true): Promise<Researcher> {
  const id = randomUUID();
  const email = `${name}-${id.slice(0, 6)}@example.test`;
  await sql`insert into users (id, email, password_hash, email_confirmed_at) values (${id}, ${email}, 'none', ${confirmed ? new Date().toISOString() : null})`;
  await startSession(id);
  return { id, email, cookie: jar.get(COOKIE)! };
}

type Ask = { method?: string; body?: unknown; headers?: Record<string, string>; query?: string };
// Next.js gives each route its own parameter names; here every route gets all of them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: Request, ctx: any) => Promise<Response>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Reply = { status: number; body: any };

/** Calls a route as this researcher, or as somebody signed out. */
export async function call(who: Researcher | null, handler: Handler, id: string, ask: Ask = {}): Promise<Reply> {
  if (who) jar.set(COOKIE, who.cookie);
  else jar.delete(COOKIE);
  const method = ask.method ?? "GET";
  const req = new Request(`http://localhost/${ask.query ?? ""}`, { method, headers: ask.headers, body: ask.body === undefined ? undefined : JSON.stringify(ask.body) });
  const res = await handler(req, { params: Promise.resolve({ id, token: id }) });
  return { status: res.status, body: await res.json() };
}

export const saveStudy = (who: Researcher | null, s: Study, headers?: Record<string, string>) => call(who, one.PUT, s.id, { method: "PUT", body: s, headers });
export const openStudy = (who: Researcher | null, id: string) => call(who, one.GET, id);
export const publishStudy = (who: Researcher | null, id: string, headers?: Record<string, string>) => call(who, publish.POST, id, { method: "POST", headers });
export async function published(who: Researcher, s: Study) {
  await saveStudy(who, s);
  const r = await publishStudy(who, s.id);
  if (r.status !== 200) throw new Error(`not published: ${r.status}`);
  return s;
}
export const share = (s: Study, who: Researcher, role: "viewer" | "editor") => sql`insert into study_members (study_id, user_id, role) values (${s.id}, ${who.id}, ${role})`;

type StartBody = { id?: string; token?: string; lang?: string; params?: Record<string, string>; deviceKey?: string; test?: boolean; preview?: Record<string, string> };
export const load = (id: string, who: Researcher | null = null, test = false) => call(who, run.GET, id, { query: test ? "?test=1" : "" });
export const begin = (id: string, body: StartBody = {}, who: Researcher | null = null) => call(who, start.POST, id, { method: "POST", body: { deviceKey: randomUUID(), ...body } });
export const put = (session: Session, token: string) => call(null, attempt.PUT, session.id, { method: "PUT", body: session, headers: { "x-session-token": token } });
export const resume = (id: string, token: string) => call(null, attempt.GET, id, { headers: { "x-session-token": token } });

/** Starts an attempt and sends these answers, with the given outcome. */
export async function takePart(id: string, answers: Record<string, Answer>, status: Session["status"] = "completed", body: StartBody = {}, who: Researcher | null = null) {
  const started = await begin(id, body, who);
  if (started.status !== 200) throw new Error(`not started: ${started.body.error}`);
  const { session, token } = started.body as unknown as { session: Session; token: string };
  const saved = await put({ ...session, answers, status, finishedAt: status === "active" ? undefined : new Date().toISOString() }, token);
  return { session, token, saved };
}
export const stored = async (id: string) => (await sql<{ data: Session; status: string }>`select data, status from sessions_run where id = ${id}`)[0];
