import { setLink } from "@/lib/server/coding";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** { on: true } makes a new private link for the second coder; { on: false } turns it off. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ on: unknown }>(req, 200);
  if (!body || typeof body.on !== "boolean") return fail("bad", 400);
  const r = await setLink(user.id, (await params).id, body.on);
  return r === "notFound" ? fail("notFound", 404) : ok({ link: r });
}
