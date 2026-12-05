import { cancelInvite, removeMember, setRole, share, sharing } from "@/lib/server/sharing";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Who the study is shared with (and, for the owner, open invitations). */
export async function GET(_req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const data = await sharing(user.id, (await params).id);
  return data ? ok(data) : fail("notFound", 404);
}

/** Shares the study: { email, role: "viewer" | "editor", lang }. Owner only. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ email?: unknown; role?: unknown; lang?: unknown }>(req, 2000);
  if (!body) return fail("bad", 400);
  const r = await share(user, (await params).id, body.email, body.role, body.lang === "ar" ? "ar" : "en");
  if ("error" in r) return fail(r.error, r.error === "notFound" ? 404 : r.error === "confirmEmail" ? 403 : 400);
  return ok(r);
}

/** { userId, role } changes a member's role (owner only). */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ userId?: unknown; role?: unknown }>(req, 1000);
  if (typeof body?.userId !== "string") return fail("bad", 400);
  return (await setRole(user, (await params).id, body.userId, body.role)) ? ok({ saved: true }) : fail("notFound", 404);
}

/** { userId } removes a member (or leaves the study); { inviteId } cancels an invitation. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = await readJson<{ userId?: unknown; inviteId?: unknown }>(req, 1000);
  const done =
    typeof body?.userId === "string" ? await removeMember(user, id, body.userId) : typeof body?.inviteId === "string" ? await cancelInvite(user, id, body.inviteId) : false;
  return done ? ok({ removed: true }) : fail("notFound", 404);
}
