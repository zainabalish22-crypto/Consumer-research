import { sendConfirmation } from "@/lib/auth/email";
import { ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Sends the confirmation email again: { lang }. */
export async function POST(req: Request) {
  const user = await researcher();
  if (user instanceof Response) return user;
  if (user.confirmed) return ok({ result: "confirmed" });
  const body = await readJson<{ lang?: unknown }>(req, 200);
  return ok({ result: await sendConfirmation(user, body?.lang === "ar" ? "ar" : "en") });
}
