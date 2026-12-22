import { agentReady, createProject, listProjects, projectsLeft, DAILY_PROJECTS } from "@/lib/server/agent";
import { fail, ok, readJson, researcher } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** The researcher's agent projects, and how many they may still start today on the host's key. */
export async function GET() {
  const user = await researcher();
  if (user instanceof Response) return user;
  return ok({ projects: await listProjects(user.id), left: await projectsLeft(user.id), perDay: DAILY_PROJECTS(), ready: agentReady() });
}

/** Starts a project from the researcher's question. The agent drafts the plan on the next "advance". */
export async function POST(req: Request) {
  const user = await researcher();
  if (user instanceof Response) return user;
  const ownKey = req.headers.get("x-anthropic-key")?.trim() ?? "";
  if (ownKey && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(ownKey)) return fail("badKey", 400);
  if (!ownKey && !agentReady()) return fail("notSetUp", 503);
  const body = await readJson<{ request?: string }>(req, 10_000);
  const request = body?.request?.trim().slice(0, 4000) ?? "";
  if (request.length < 10) return fail("tooShort", 400);
  const p = await createProject(user.id, request, !!ownKey);
  if (p === "limit") return fail("limit", 429);
  return ok({ project: p });
}
