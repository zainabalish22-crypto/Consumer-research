import { codingForOwner, saveSetup } from "@/lib/server/coding";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** The coding screen's data: setup, answers to code and every coder's labels. */
export async function GET(_req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const data = await codingForOwner(user.id, (await params).id);
  return data ? ok(data) : fail("notFound", 404);
}

/** Saves which questions are coded and the second coder's share. */
export async function PUT(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ questions: unknown; share: unknown }>(req, 20_000);
  if (!body) return fail("bad", 400);
  const r = await saveSetup(user.id, (await params).id, body);
  if (r === "notFound") return fail("notFound", 404);
  if (r === "invalid") return fail("bad", 400);
  return ok({ setup: r });
}
