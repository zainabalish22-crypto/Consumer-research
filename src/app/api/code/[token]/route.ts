import { codingForCoder, readLabelPairs, saveCoderLabels } from "@/lib/server/coding";
import { fail, ok, readJson } from "@/lib/server/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ token: string }> };

/** The second coder's answers and their own labels. No account: the private link is the key. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const data = await codingForCoder((await params).token);
    return data ? ok(data) : fail("notFound", 404);
  } catch {
    return fail("unavailable", 503);
  }
}

/** Saves the second coder's labels: { labels: [[unit, label|null], ...] }. */
export async function PUT(req: Request, { params }: Ctx) {
  const body = await readJson<{ labels: unknown }>(req, 100_000);
  const labels = readLabelPairs(body?.labels, 200);
  if (!labels) return fail("bad", 400);
  try {
    return (await saveCoderLabels((await params).token, labels)) ? ok({ saved: labels.length }) : fail("notFound", 404);
  } catch {
    return fail("unavailable", 503);
  }
}
