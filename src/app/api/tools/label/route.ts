import { BATCH, labelBatch, startRun } from "@/lib/server/labels";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const STATUS: Record<string, number> = { notFound: 404, used: 409, ownKey: 400, badKey: 400, notSetUp: 503, rateLimited: 503, declined: 422, unusable: 502, failed: 502, limit: 429 };

/** Sentiment labels from Claude: "start" a run, then send "batch"es of answers. */
export async function POST(req: Request) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const key = req.headers.get("x-anthropic-key")?.trim() ?? "";
  if (key && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return fail("badKey", 400);
  const body = await readJson<{ action?: string; rows?: number; run?: string; texts?: unknown[] }>(req, 200_000);
  if (body?.action === "start") {
    const rows = Math.floor(Number(body.rows));
    if (!(rows > 0)) return fail("bad", 400);
    const r = await startRun(user.id, rows, !!key);
    return typeof r === "string" ? fail(r, STATUS[r]) : ok(r);
  }
  if (body?.action === "batch") {
    const texts = Array.isArray(body.texts) ? body.texts.map((t) => String(t ?? "")) : [];
    if (!body.run || !texts.length || texts.length > BATCH) return fail("bad", 400);
    const r = await labelBatch(user.id, body.run, texts, key);
    return typeof r === "string" ? fail(r, STATUS[r]) : ok(r);
  }
  return fail("bad", 400);
}
