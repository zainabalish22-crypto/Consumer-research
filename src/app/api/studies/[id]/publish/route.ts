import { mustConfirm } from "@/lib/auth/email";
import { publishStudy } from "@/lib/server/studies";
import { fail, ok, researcher, savedFrom } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Publishes the current draft as the next locked version. Needs a confirmed email once email works. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await researcher();
  if (user instanceof Response) return user;
  if (mustConfirm(user)) return fail("confirmEmail", 403);
  const from = savedFrom(req);
  if (from === null) return fail("bad", 400);
  const row = await publishStudy(user.id, (await params).id, from);
  if (row === "changed") return fail("changed", 409);
  return row ? ok(row) : fail("notFound", 404);
}
