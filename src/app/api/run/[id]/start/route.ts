import { currentUser } from "@/lib/auth";
import { alreadyTookPart, assignmentFor, attemptKeys, createSession, draftForOwner, linkParams, publishedStudy, sessionByToken, studyOf } from "@/lib/server/studies";
import { fail, ok, readJson } from "@/lib/server/http";
import { planSteps } from "@/lib/study/engine";
import { DEFAULT_SETTINGS, type Lang, type Study } from "@/lib/study/types";

export const dynamic = "force-dynamic";

type Body = { id?: string; token?: string; lang?: Lang; params?: Record<string, string>; deviceKey?: string; test?: boolean; preview?: Record<string, string> };

/**
 * Starts a participant's attempt. Checks that the study is open and applies its repeat rule.
 * Returns the session and a private token; only a browser holding the token can save to it.
 * The page chooses both, so asking again after a lost reply gives the same attempt.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson<Body>(req, 20_000);
  if (!body) return fail("bad", 400);
  const test = body.test === true;
  // Link parameters are kept as given (shortened), e.g. a panel's participant ID.
  const given = linkParams(body.params);
  const keys = attemptKeys(body.id, body.token);
  const before = await sessionByToken(keys.id, keys.token);
  if (before) {
    if (before.studyId !== id || before.test !== test) return fail("bad", 400);
    return ok({ session: { ...before, params: { ...given, ...before.params } }, token: keys.token, study: await studyOf(before) });
  }

  let study: Study | null;
  if (test) {
    const user = await currentUser().catch(() => null);
    if (!user) return fail("signIn", 401);
    study = await draftForOwner(user.id, id);
  } else {
    const found = await publishedStudy(id);
    if (found && found.state !== "open") return fail(found.state, 409);
    study = found?.study ?? null;
  }
  if (!study) return fail("notFound", 404);

  const panelParam = study.settings?.panelParam || DEFAULT_SETTINGS.panelParam;
  const panelId = given[panelParam] || null;
  const deviceKey = typeof body.deviceKey === "string" ? body.deviceKey.slice(0, 80) : null;
  if (!test && (await alreadyTookPart(study, deviceKey, panelId, keys.id))) return fail("repeat", 409);

  const lang: Lang = body.lang && study.languages.includes(body.lang) ? body.lang : study.languages[0];
  // The condition: balanced on the server; a preview may choose one.
  const preview = test && body.preview && typeof body.preview === "object" ? body.preview : test ? {} : undefined;
  const assignment = await assignmentFor(study, preview);
  // Somebody who will be asked to agree first has none of them stored until then; their page keeps them.
  const asks = planSteps(study, assignment, "").some((s) => s.block.type === "consent");
  const startedAt = new Date().toISOString();
  const session = await createSession(
    { studyId: study.id, version: study.version, test, lang, status: "active", startedAt, params: asks ? {} : given, answers: {}, flags: [], events: [{ t: 0, type: "session_start", data: { lang } }], assignment },
    test ? null : deviceKey,
    test ? null : panelId,
    keys,
  );
  if (!session) return fail("bad", 400);
  return ok({ session: { ...session, params: { ...given, ...session.params } }, token: keys.token });
}
