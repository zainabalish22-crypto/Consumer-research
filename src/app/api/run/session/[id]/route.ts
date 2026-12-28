import { MAX_SESSION_CHARS, saveSession, sessionByToken, studyOf } from "@/lib/server/studies";
import { fail, ok, readJson } from "@/lib/server/http";
import type { Session } from "@/lib/study/types";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const tokenOf = (req: Request) => req.headers.get("x-session-token") ?? "";

const isObject = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
/** Only the parts are checked: an odd answer must never cost a participant their data. */
const isProgress = (s: Session | null): s is Session => isObject(s) && isObject(s!.answers) && Array.isArray(s!.events) && Array.isArray(s!.flags) && Array.isArray(s!.basket ?? []);

/** Resumes an attempt in the browser that started it, with the version of the study it started. */
export async function GET(req: Request, { params }: Ctx) {
  const session = await sessionByToken((await params).id, tokenOf(req));
  return session ? ok({ session, study: await studyOf(session) }) : fail("notFound", 404);
}

/** Saves the participant's progress: answers, events and status. */
export async function PUT(req: Request, { params }: Ctx) {
  const next = await readJson<Session>(req, MAX_SESSION_CHARS);
  if (!isProgress(next)) return fail("bad", 400);
  const result = await saveSession((await params).id, tokenOf(req), next);
  if (result === "notFound") return fail("notFound", 404);
  if (result === "finished") return fail("finished", 409);
  return ok({ saved: true, quotaFull: result === "quotaFull" });
}
