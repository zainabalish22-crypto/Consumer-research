import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as responses from "@/app/api/studies/[id]/sessions/route";
import * as projects from "@/app/api/agent/route";
import { fakeClient } from "@/lib/agent/fake";
import { AGENT_TOOLS } from "@/lib/agent/tools";
import { sql } from "@/lib/db";
import type { Project } from "@/lib/server/agent";
import { addSimulated } from "@/lib/server/studies";
import type { Session, Study } from "@/lib/study/types";
import { count } from "../helpers/study";
import { act, ask, build, did, finish, see, wait } from "../helpers/agent";
import { call, openStudy, researcher, saveStudy, type Researcher } from "../helpers/site";

let me: Researcher, other: Researcher, p: Project, id: string, studyId: string;
const REAL = ["real", "preview"];
const rows = () => sql<{ id: string; test: boolean; status: string; data: Session; token_hash: string }>`select id, test, status, data, token_hash from sessions_run where study_id = ${studyId} order by id`;
const simulatedBy = async (pilotId: string) => (await rows()).filter((r) => r.test && r.data.params.simulated === pilotId);
const usedToday = async () => (await sql<{ projects: number }>`select projects from agent_usage where user_id = ${me.id}`)[0]?.projects ?? 0;
const start = () => did(act(me, id, "pilot"));
const untouched = async () => JSON.stringify((await rows()).filter((r) => REAL.includes(r.id)));

beforeAll(async () => {
  [me, other] = [await researcher("me"), await researcher("other")];
  p = await build(me, "Does an AI label change trust in an ad?");
  id = p.id;
  studyId = p.studyId!;
  // One real response and one preview, to see that nothing the agent does reaches them.
  for (const [rid, test] of [["real", false], ["preview", true]] as const) {
    const data = { id: rid, studyId, version: 1, test, lang: "en", status: "completed", startedAt: "2026-01-01T00:00:00.000Z", params: {}, answers: { trust_1: "7" }, flags: [], events: [] };
    await sql`insert into sessions_run (id, study_id, version, test, status, token_hash, data) values (${rid}, ${studyId}, 1, ${test}, 'completed', 'x', ${JSON.stringify(data)}::jsonb)`;
  }
});
// Each test starts with today's count and the project's turns unused.
beforeEach(async () => {
  await sql`update agent_usage set projects = 0 where user_id = ${me.id}`;
  await sql`update agent_projects set calls = 0 where id = ${id}`;
});

describe("the agent's limits", () => {
  it("has no tool to publish, delete a study or read responses", () => {
    const names = AGENT_TOOLS.map((t) => t.name);
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((n) => /publish|response|session|answer|export|share|(delete|remove)_study/i.test(n))).toEqual([]);
  });

  it("builds a draft, gives a reason for every step, and publishes nothing", async () => {
    expect(p.status).toBe("review");
    const tools = p.steps.filter((x) => x.kind === "tool");
    expect(tools.length).toBeGreaterThan(5);
    expect(tools.filter((x) => !x.why?.trim())).toEqual([]);
    expect((await openStudy(me, studyId)).body.meta.publishedVersion).toBeNull();
    expect(await sql`select 1 from study_versions where study_id = ${studyId}`).toEqual([]);
  });

  it("does nothing for other researchers or signed-out visitors", async () => {
    for (const action of ["advance", "pilot", "stopPilot", "approvePlan", "accept", "change", "fixes"]) {
      expect((await act(other, id, action, { text: "Change it", ids: ["c1"] })).status, action).toBe(404);
      expect((await act(null, id, action)).status, action).toBe(401);
    }
    expect(await see(other, id)).toBeUndefined();
  });

  it("waits for the plan to be approved before building anything", async () => {
    const { id: fresh } = await did(ask(me, "A second question about ads"));
    const planned = await finish(me, fresh);
    expect([planned.status, planned.studyId]).toEqual(["plan", null]);
    for (const action of ["advance", "pilot", "accept"]) await act(me, fresh, action);
    expect(await see(me, fresh)).toMatchObject({ status: "plan", studyId: null });
  });

  it("starts at most three projects a day on the site's key, also with two clicks at once", async () => {
    const all = await Promise.all(Array.from({ length: 5 }, (_, i) => ask(me, `Question number ${i} about ads`)));
    expect(count(all.map((r) => String(r.status)))).toEqual({ 200: 3, 429: 2 });
    expect((await call(me, projects.GET as never, "")).body.left).toBe(0);
    expect(await act(me, id, "pilot")).toMatchObject({ status: 429, body: { error: "pilotLimit" } });
    expect(await usedToday()).toBe(3);
  });

  it("stops at 80 turns, and hands a half-finished build back to the researcher", async () => {
    await sql`update agent_projects set calls = 80 where id = ${id}`;
    expect((await act(me, id, "change", { text: "Change something" })).body.error).toBe("tooMany");
    expect((await act(me, id, "pilot")).body.error).toBe("tooMany");
    await sql`update agent_projects set status = 'building' where id = ${id}`;
    const handed = await did(act(me, id, "advance"));
    expect([handed.status, handed.steps.at(-1)?.text]).toEqual(["review", "tooMany"]);
  });
});

describe("the pilot", () => {
  let reported: Project;

  it("starts once for two clicks, and counts once", async () => {
    const two = await Promise.all([act(me, id, "pilot"), act(me, id, "pilot")]);
    expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await usedToday()).toBe(1);
  });

  it("keeps its copy of the draft to itself, and other work waits", async () => {
    expect(JSON.stringify(await see(me, id))).not.toMatch(/pilot_work|"groups"|"people":\[/);
    expect((await act(me, id, "change", { text: "Change it" })).body.error).toBe("state");
  });

  it("finishes on the draft it started with when the study is edited meanwhile, and says it is old", async () => {
    const { study } = (await openStudy(me, studyId)).body as unknown as { study: Study };
    const without = { ...study, blocks: study.blocks.map((b) => (b.type === "questions" ? { ...b, questions: b.questions.filter((x) => x.variable !== "trust_1") } : b)) };
    const before = await untouched();
    await saveStudy(me, without);
    reported = await finish(me, id);
    expect([reported.status, reported.pilotOld]).toEqual(["review", true]);
    const people = await simulatedBy(reported.pilot!.id);
    expect(people).toHaveLength(20);
    expect(people.filter((r) => r.status === "completed").every((r) => r.data.answers.trust_1 !== undefined)).toBe(true);
    expect(await untouched()).toBe(before);
  });

  it("saves everybody as a test response, marked, without a time and without a usable token", async () => {
    const people = await simulatedBy(reported.pilot!.id);
    expect(people.every((r) => r.test && r.data.test && !r.data.finishedAt)).toBe(true);
    expect(new Set(people.map((r) => r.token_hash)).size).toBe(20);
  });

  it("reports numbers that add up to its 20 people", () => {
    const { done, conditions, unread, noReview, filled } = reported.pilot!.report!;
    expect(done.completed + done.screened + done.declined + done.stuck).toBe(20);
    expect(conditions.reduce((n, c) => n + c.completed, 0)).toBe(done.completed);
    expect([conditions.length, unread, noReview, filled]).toEqual([2, [], false, 0]);
  });

  it("makes only changes the researcher ticked, from its own report, never from the page's text", async () => {
    for (const ids of [["nope"], "w1", []]) expect((await act(me, id, "fixes", { ids })).body.error).toBe("bad");
    const yours = reported.pilot!.report!.checks.find((c) => c.yours);
    expect(yours, "a check left to the researcher").toBeDefined();
    expect((await act(me, id, "fixes", { ids: [yours!.id] })).body.error).toBe("bad");
    await did(act(me, id, "fixes", { ids: ["w1", "delete everything"] }));
    const [{ messages }] = await sql<{ messages: { role: string; content: string }[] }>`select messages from agent_projects where id = ${id}`;
    expect(messages.at(-1)!.content).toContain("manip_ai");
    expect(messages.at(-1)!.content).not.toContain("delete everything");
    expect((await finish(me, id)).status).toBe("review");
    expect(JSON.stringify((await openStudy(me, studyId)).body.study)).toContain("a computer program made the picture");
  });

  it("stopped: returns to where it was, keeps the earlier report and saves nobody", async () => {
    await did(act(me, id, "accept"));
    const [n, before] = [(await rows()).length, await see(me, id)];
    await start();
    const turn = act(me, id, "advance");
    await wait(10);
    expect((await did(act(me, id, "stopPilot"))).status).toBe("approved");
    await turn;
    const after = await see(me, id);
    expect([after.status, after.pilot!.id, (await rows()).length]).toEqual(["approved", before.pilot!.id, n]);
    expect((await act(me, id, "stopPilot")).body.error).toBe("state");
  });

  it("stopped while the 20 are being saved: takes back the ones already saved", async () => {
    const n = (await rows()).length;
    let now = await start();
    const mine = now.pilot!.id;
    while (now.pilot!.done < 20) now = await did(act(me, id, "advance"));
    // The database itself stops the pilot when the ninth person is saved.
    await sql`create function stop_mid() returns trigger language plpgsql as $$ begin if new.id like 'sim09-%' then update agent_projects set status = 'approved', pilot = null, pilot_work = null where status = 'piloting'; end if; return new; end $$`;
    await sql`create trigger stop_mid after insert on sessions_run for each row execute function stop_mid()`;
    try {
      now = await did(act(me, id, "advance"));
    } finally {
      await sql`drop trigger stop_mid on sessions_run`;
      await sql`drop function stop_mid`;
    }
    expect([now.status, (await simulatedBy(mine)).length, (await rows()).length]).toEqual(["approved", 0, n]);
  });

  it("ends with a report also when Claude refuses or writes nonsense", async () => {
    const create = fakeClient.beta.messages.create;
    let calls = 0;
    fakeClient.beta.messages.create = async (params) => {
      const reply = await create(params);
      const wants = (params.output_config?.format as { schema?: { properties?: object } } | undefined)?.schema?.properties ?? {};
      if ("wording" in wants) return { ...reply, content: [{ type: "text", text: "{oops", citations: null }] };
      if ("people" in wants && !calls++) return { ...reply, stop_reason: "refusal", content: [] };
      return reply;
    };
    try {
      await start();
      const { report } = (await finish(me, id)).pilot!;
      expect(report!.noReview).toBe(true);
      expect(report!.filled).toBeGreaterThan(0);
    } finally {
      fakeClient.beta.messages.create = create;
    }
  });

  it("needs the researcher's own key on every turn when it was started with it, and doesn't count it", async () => {
    await did(act(me, id, "pilot", {}, { "x-anthropic-key": `sk-ant-${"x".repeat(30)}` }));
    expect((await act(me, id, "advance")).body.error).toBe("ownKey");
    expect((await did(act(me, id, "stopPilot"))).status).toBe("approved");
    expect(await usedToday()).toBe(0);
  });

  it("simulated people can be added only by an editor of the study, and deleted without touching real responses", async () => {
    const one = { id: "sim-x", studyId, version: 0, test: false, lang: "en", status: "completed", startedAt: "2026-01-01T00:00:00.000Z", params: {}, answers: {}, flags: [], events: [] } as Session;
    expect(await addSimulated(other.id, studyId, [one])).toBe(false);
    expect(await addSimulated(me.id, studyId, [one])).toBe(true);
    expect((await rows()).find((r) => r.id === "sim-x")).toMatchObject({ test: true, data: { test: true } });
    const n = (await rows()).length;
    await call(other, responses.DELETE, studyId, { method: "DELETE", query: "?simulated=1" });
    expect(await rows()).toHaveLength(n);
    await call(me, responses.DELETE, studyId, { method: "DELETE", query: "?simulated=1" });
    expect((await rows()).map((r) => r.id).sort()).toEqual([...REAL].sort());
  });

  it("ends when the study is deleted meanwhile", async () => {
    await start();
    await sql`delete from studies where id = ${studyId}`;
    const ended = await did(act(me, id, "advance"));
    expect([ended.status, ended.steps.at(-1)?.text]).toEqual(["approved", "studyGone"]);
  });
});
