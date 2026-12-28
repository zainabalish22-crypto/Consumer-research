import { acceptBuild, advance, applyFixes, approvePlan, deleteProject, editPlan, getProject, requestChange, startPilot, stopPilot } from "@/lib/server/agent";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";
// One model turn per request; a long plan or build turn can take a few minutes.
export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

const STATUS: Record<string, number> = { notFound: 404, state: 409, bad: 400, busy: 409, ownKey: 400, badKey: 400, tooMany: 429, pilotLimit: 429, conditions: 422, rateLimited: 503, notSetUp: 503, failed: 502, declined: 422 };
const reply = (r: unknown) => (typeof r === "string" ? fail(r, STATUS[r] ?? 400) : ok({ project: r }));

export async function GET(_req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const p = await getProject(user.id, (await params).id);
  return p ? ok({ project: p }) : fail("notFound", 404);
}

/** The researcher's own edit of the plan. */
export async function PUT(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ plan?: unknown }>(req, 200_000);
  if (!body?.plan) return fail("bad", 400);
  return reply(await editPlan(user.id, (await params).id, body.plan));
}

/** Deletes the project. A study it built stays in the studio. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  await deleteProject(user.id, (await params).id);
  return ok({ deleted: true });
}

/**
 * Actions: "advance" (the agent's next piece of work), "change" (ask the agent for a change),
 * "approvePlan" (approval 1, starts the build), "accept" (approval 2), "pilot" (simulated
 * participants take the draft), "stopPilot" and "fixes" (the pilot's changes the researcher ticked).
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = await readJson<{ action?: string; text?: string; locale?: string; ids?: unknown }>(req, 20_000);
  const locale = body?.locale === "ar" ? "ar" : "en";
  switch (body?.action) {
    case "advance":
    case "pilot": {
      const key = req.headers.get("x-anthropic-key")?.trim() ?? "";
      if (key && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return fail("badKey", 400);
      return reply(body.action === "pilot" ? await startPilot(user.id, id, !!key) : await advance(user.id, id, key));
    }
    case "stopPilot":
      return reply(await stopPilot(user.id, id));
    case "fixes":
      return reply(await applyFixes(user.id, id, body.ids, locale));
    case "change":
      return reply(await requestChange(user.id, id, String(body.text ?? "")));
    case "approvePlan":
      return reply(await approvePlan(user.id, id, locale));
    case "accept":
      return reply(await acceptBuild(user.id, id));
    default:
      return fail("bad", 400);
  }
}
