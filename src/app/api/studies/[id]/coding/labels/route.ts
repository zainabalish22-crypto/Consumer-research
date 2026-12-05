import { readLabelPairs, saveOwnerLabels } from "@/lib/server/coding";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * The researcher's labels: { coder: 1, labels: [[unit, label|null], ...] }, or the final labels
 * for disagreements: { coder: 0, labels, replace: true }.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const body = await readJson<{ coder: unknown; labels: unknown; replace?: unknown }>(req, 2_000_000);
  const coder = body?.coder;
  const labels = readLabelPairs(body?.labels, 20_000);
  if ((coder !== 0 && coder !== 1) || !labels) return fail("bad", 400);
  const done = await saveOwnerLabels(user.id, (await params).id, coder, labels, body?.replace === true);
  return done ? ok({ saved: labels.length }) : fail("notFound", 404);
}
