import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import * as account from "@/app/api/account/route";
import * as responses from "@/app/api/studies/[id]/sessions/route";
import * as oneResponse from "@/app/api/sessions/[id]/route";
import * as sharing from "@/app/api/studies/[id]/sharing/route";
import * as one from "@/app/api/studies/[id]/route";
import * as list from "@/app/api/studies/route";
import * as attempt from "@/app/api/run/session/[id]/route";
import { sql } from "@/lib/db";
import { alreadyTookPart } from "@/lib/server/studies";
import type { Session, Study } from "@/lib/study/types";
import { count, design, factor, q, section, session, study } from "../helpers/study";
import { begin, call, load, openStudy, published, publishStudy, put, researcher, resume, saveStudy, share, stored, takePart, type Researcher } from "../helpers/site";

let owner: Researcher, editor: Researcher, viewer: Researcher, stranger: Researcher;
beforeAll(async () => {
  [owner, editor, viewer, stranger] = [await researcher("owner"), await researcher("editor"), await researcher("viewer"), await researcher("stranger")];
});

const D = factor("D", "disclosure", "between", "none", "ai");
const gender = q("single", "gender");
const simple = (more: Partial<Study> = {}) => study([section("a", [gender, q("short", "why", { required: false })])], { settings: { repeat: "allow", panelParam: "pid", returns: {} }, ...more });
const sessionsOf = async (s: Study): Promise<Session[]> => (await call(owner, responses.GET, s.id)).body.sessions;

it("these tests write to their own temporary database", () => {
  expect(process.env.DATABASE_URL).toBeUndefined();
  expect(existsSync(join(process.env.LOCALAPPDATA!, "asdaa-lab-dev/pglite/PG_VERSION"))).toBe(true);
});

describe("who may do what", () => {
  let s: Study;
  beforeAll(async () => {
    s = await published(owner, simple());
    await share(s, editor, "editor");
    await share(s, viewer, "viewer");
    await takePart(s.id, { gender: "1" });
  });
  const people = () => [owner, editor, viewer, stranger, null];
  const each = async (f: (who: Researcher | null) => Promise<{ status: number }>) => {
    const out: number[] = [];
    for (const who of people()) out.push((await f(who)).status);
    return out;
  };

  it("study and responses are read by the owner and people it is shared with, nobody else", async () => {
    expect(await each((w) => openStudy(w, s.id))).toEqual([200, 200, 200, 404, 401]);
    expect(await each((w) => call(w, responses.GET, s.id))).toEqual([200, 200, 200, 404, 401]);
    expect(await each((w) => load(s.id, w, true))).toEqual([200, 200, 200, 404, 401]);
  });

  it("only the owner and editors change or publish it", async () => {
    expect(await each((w) => saveStudy(w, { ...s, name: "Changed" }))).toEqual([200, 200, 403, 403, 401]);
    expect(await each((w) => publishStudy(w, s.id))).toEqual([200, 200, 404, 404, 401]);
  });

  it("publishing needs a confirmed address, while email works", async () => {
    const newcomer = await researcher("newcomer", false);
    const mine = simple();
    await saveStudy(newcomer, mine);
    expect(await publishStudy(newcomer, mine.id)).toMatchObject({ status: 403, body: { error: "confirmEmail" } });
  });

  it("only the owner shares it, and nobody can give themselves more rights", async () => {
    const promote = (w: Researcher | null) => call(w, sharing.PATCH, s.id, { method: "PATCH", body: { userId: viewer.id, role: "editor" } });
    for (const w of [editor, viewer, stranger, null]) expect((await promote(w)).status).toBeGreaterThanOrEqual(400);
    expect((await openStudy(viewer, s.id)).body.access.role).toBe("viewer");
    expect((await call(viewer, sharing.DELETE, s.id, { method: "DELETE", body: { userId: editor.id } })).status).toBe(404);
  });

  it("only the owner deletes responses or the study", async () => {
    const [response] = await sessionsOf(s);
    for (const w of [editor, viewer, stranger, null]) {
      await call(w, oneResponse.DELETE, response.id, { method: "DELETE" });
      await call(w, responses.DELETE, s.id, { method: "DELETE", query: "?test=1" });
      await call(w, one.DELETE, s.id, { method: "DELETE" });
    }
    expect((await sessionsOf(s)).map((x) => x.id)).toEqual([response.id]);
    await call(owner, oneResponse.DELETE, response.id, { method: "DELETE" });
    expect(await sessionsOf(s)).toEqual([]);
    await call(owner, one.DELETE, s.id, { method: "DELETE" });
    expect((await openStudy(owner, s.id)).status).toBe(404);
  });
});

describe("saving and publishing", () => {
  it("refuses to save or publish over somebody else's change, and keeps their work", async () => {
    const s = simple();
    await saveStudy(owner, s);
    await share(s, editor, "editor");
    const seen = (await openStudy(owner, s.id)).body.rev as string;
    await saveStudy(editor, { ...s, name: "The editor's name" }, { "x-study-rev": seen, "x-study-by": "editorPage" });
    const stale = { "x-study-rev": seen, "x-study-by": "ownerPage" };
    expect(await saveStudy(owner, { ...s, name: "The owner's name" }, stale)).toMatchObject({ status: 409, body: { error: "changed" } });
    expect((await publishStudy(owner, s.id, stale)).status).toBe(409);
    expect((await openStudy(owner, s.id)).body.study.name).toBe("The editor's name");
    // The page that saved last may go on saving without reading again.
    expect((await saveStudy(editor, { ...s, name: "Again" }, { "x-study-rev": seen, "x-study-by": "editorPage" })).status).toBe(200);
  });

  it("gives participants the published version, never the draft, and settings at once", async () => {
    const s = await published(owner, simple({ name: "First" }));
    await saveStudy(owner, { ...s, name: "Draft only", settings: { ...s.settings!, closed: true } });
    const { body } = await load(s.id);
    expect([body.study.name, body.state]).toEqual(["First", "closed"]);
    expect((await begin(s.id)).body.error).toBe("closed");
    expect((await openStudy(owner, s.id)).body.meta.publishedVersion).toBe(1);
  });

  it("keeps each response with the version it answered", async () => {
    const s = await published(owner, simple());
    const first = await takePart(s.id, { gender: "1" });
    await publishStudy(owner, s.id);
    const second = await takePart(s.id, { gender: "1" });
    expect([first.session.version, second.session.version]).toEqual([1, 2]);
  });

  it("somebody who comes back gets the version they started, with today's settings", async () => {
    const s = await published(owner, simple({ name: "First" }));
    const a = await takePart(s.id, { gender: "1" }, "active");
    await published(owner, { ...s, name: "Second", settings: { ...s.settings!, returns: { completed: "https://panel.example/ok" } } });
    expect((await load(s.id)).body.study.name).toBe("Second");
    const { body } = await resume(a.session.id, a.token);
    expect([body.session.version, body.study.name, body.study.version, body.study.settings.returns]).toEqual([1, "First", 1, { completed: "https://panel.example/ok" }]);
  });

  it("a draft is given to nobody but its researchers, not even with a preview's token", async () => {
    const s = simple({ name: "Secret draft" });
    await saveStudy(owner, s);
    expect((await load(s.id)).body).toEqual({ study: null, state: "notPublished" });
    const preview = await takePart(s.id, {}, "active", { test: true }, owner);
    expect(JSON.stringify((await resume(preview.session.id, preview.token)).body)).not.toContain("Secret draft");
  });

  it("lets people who already started finish after the study is closed", async () => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, {}, "active");
    await saveStudy(owner, { ...s, settings: { ...s.settings!, closed: true } });
    expect((await put({ ...a.session, answers: { gender: "1" }, status: "completed" }, a.token)).status).toBe(200);
    expect(await stored(a.session.id)).toMatchObject({ status: "completed", data: { answers: { gender: "1" } } });
  });

  it("does not run a study that is not published, or past its closing time", async () => {
    const draft = simple();
    await saveStudy(owner, draft);
    expect((await begin(draft.id)).body.error).toBe("notPublished");
    const over = await published(owner, simple({ settings: { repeat: "allow", panelParam: "pid", returns: {}, closesAt: "2020-01-01T00:00:00.000Z" } }));
    expect((await begin(over.id)).body.error).toBe("closed");
  });
});

describe("a participant's attempt", () => {
  it("can be read and changed only with its own token", async () => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, { gender: "1" }, "active");
    const b = await takePart(s.id, { gender: "2" }, "active");
    expect((await resume(a.session.id, a.token)).body.session.answers).toEqual({ gender: "1" });
    for (const token of [b.token, "", "x"]) {
      expect((await resume(a.session.id, token)).status).toBe(404);
      expect((await put({ ...a.session, answers: { gender: "3" } }, token)).status).toBe(404);
    }
    expect((await stored(a.session.id)).data.answers).toEqual({ gender: "1" });
  });

  it("never sends the token or its hash with the responses", async () => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, { gender: "1" });
    expect(JSON.stringify(await sessionsOf(s))).not.toContain(a.token);
    expect(JSON.stringify(await sessionsOf(s))).not.toMatch(/token/i);
  });

  it.each(["completed", "screened", "declined"] as const)("can't be changed once it is %s", async (status) => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, { gender: "1" }, status);
    expect(await put({ ...a.session, answers: { gender: "2" } }, a.token)).toMatchObject({ status: 409, body: { error: "finished" } });
    expect((await stored(a.session.id)).data.answers).toEqual(status === "declined" ? {} : { gender: "1" });
  });

  it("stays finished when an older save arrives in the same moment", async () => {
    const s = await published(owner, simple());
    for (let i = 0; i < 5; i++) {
      const a = await takePart(s.id, { gender: "1" }, "active");
      const last: Session = { ...a.session, answers: { gender: "1", why: "last" }, status: "completed" };
      const replies = await Promise.all([put(last, a.token), put({ ...a.session, answers: { gender: "1" } }, a.token)]);
      expect(replies[0].status).toBe(200);
      expect(await stored(a.session.id)).toMatchObject({ status: "completed", data: { status: "completed", answers: { why: "last" } } });
    }
  });

  it("open in two tabs: the older one takes no answers away, and cannot finish it again", async () => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, { gender: "1" }, "active");
    await put({ ...a.session, answers: { gender: "1", why: "newer" }, flags: ["att"] }, a.token);
    await put({ ...a.session, answers: { gender: "1" } }, a.token);
    expect((await stored(a.session.id)).data).toMatchObject({ answers: { gender: "1", why: "newer" }, flags: ["att"] });
    await put({ ...a.session, answers: { gender: "1" }, status: "completed" }, a.token);
    expect((await put({ ...a.session, answers: {}, status: "screened" }, a.token)).body.error).toBe("finished");
    expect((await stored(a.session.id)).status).toBe("completed");
  });

  it("a save that is not an attempt gets an answer, not a crash, and changes nothing", async () => {
    const s = await published(owner, simple());
    const a = await takePart(s.id, { gender: "1" }, "active");
    for (const body of [{}, [], 5, null, { answers: [], events: [], flags: [] }, { answers: {}, events: {}, flags: [] }, { answers: {}, events: [], flags: [], basket: 1 }])
      expect(await call(null, attempt.PUT, a.session.id, { method: "PUT", body, headers: { "x-session-token": a.token } }), JSON.stringify(body)).toMatchObject({ status: 400, body: { error: "bad" } });
    expect((await stored(a.session.id)).data.answers).toEqual({ gender: "1" });
  });

  it("can't change its condition, version, start time or whether it is a test", async () => {
    const s = await published(owner, simple({ design: design([D]) }));
    const a = await takePart(s.id, {}, "active");
    const other = a.session.assignment!.between.D === "Dai" ? "Dnone" : "Dai";
    await put({ ...a.session, id: a.session.id, studyId: "other", version: 9, test: true, startedAt: "2020-01-01T00:00:00.000Z", params: { simulated: "x" }, assignment: { between: { D: other }, orders: {} } }, a.token);
    expect((await stored(a.session.id)).data).toMatchObject({ studyId: s.id, version: 1, test: false, startedAt: a.session.startedAt, params: {}, assignment: a.session.assignment });
  });

  it("can't mark itself as simulated through the link", async () => {
    const s = await published(owner, simple());
    const { session } = await takePart(s.id, {}, "active", { params: { simulated: "x", test: "1", source: "email" } });
    expect(session.params).toEqual({ source: "email" });
    expect(session.test).toBe(false);
  });

  it("takes part once per device and once per panel ID, and previews don't count", async () => {
    const s = await published(owner, simple({ settings: { repeat: "both", panelParam: "PROLIFIC_PID", returns: {} } }));
    const me = { deviceKey: "device-1", params: { PROLIFIC_PID: "p1" } };
    await takePart(s.id, {}, "completed", { ...me, test: true }, owner);
    await takePart(s.id, {}, "completed", me);
    expect((await begin(s.id, me)).body.error).toBe("repeat");
    expect((await begin(s.id, { deviceKey: "device-1" })).body.error).toBe("repeat");
    expect((await begin(s.id, { deviceKey: "device-2", params: { PROLIFIC_PID: "p1" } })).body.error).toBe("repeat");
    expect((await begin(s.id, { deviceKey: "device-2", params: { PROLIFIC_PID: "p2" } })).status).toBe(200);
  });

  it("previews need a researcher with access, and stay marked as tests", async () => {
    const s = await published(owner, simple({ design: design([D]) }));
    for (const w of [null, stranger]) expect((await begin(s.id, { test: true }, w)).status).toBeGreaterThanOrEqual(400);
    const { body } = await begin(s.id, { test: true, preview: { D: "Dai" } }, owner);
    expect(body.session).toMatchObject({ test: true, assignment: { between: { D: "Dai" } } });
  });
});

describe("starting again when the first reply was lost", () => {
  const strict = (more: Partial<Study> = {}) => simple({ settings: { repeat: "both", panelParam: "pid", returns: {} }, design: design([D]), ...more });
  /** What the participant's page keeps before it asks, and sends again. */
  const visit = () => ({ id: randomUUID(), token: randomUUID() + randomUUID(), deviceKey: randomUUID(), params: { pid: `P-${randomUUID()}` } });
  const rows = async (s: Study) => (await sql<{ n: number }>`select count(*)::int as n from sessions_run where study_id = ${s.id}`)[0].n;

  it("gives the same attempt, with the same condition, however often it is asked", async () => {
    const s = await published(owner, strict());
    const me = visit();
    const [first, again] = [await begin(s.id, me), await begin(s.id, me)];
    expect([first.status, again.status]).toEqual([200, 200]);
    expect(first.body.session.id).toBe(me.id);
    expect(again.body.session).toEqual(first.body.session);
    expect(again.body.token).toBe(me.token);
    expect(await rows(s)).toBe(1);
    expect((await put({ ...again.body.session, answers: { gender: "1" }, status: "completed" }, me.token)).status).toBe(200);
  });

  it("also when both requests arrive in the same moment", async () => {
    const s = await published(owner, strict());
    for (let i = 0; i < 5; i++) {
      const me = visit();
      const all = await Promise.all([begin(s.id, me), begin(s.id, me), begin(s.id, me)]);
      expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
      const mine = await sql<{ data: Session }>`select data from sessions_run where id = ${me.id}`;
      expect(all.map((r) => r.body.session.assignment)).toEqual(Array(3).fill(mine[0].data.assignment));
    }
    expect(await rows(s)).toBe(5);
    // Had the other request been stored just before the repeat rule is checked, it would not count against this one.
    const me = visit();
    await begin(s.id, me);
    const asks = (id: string) => alreadyTookPart(s, me.deviceKey, me.params.pid, id);
    expect([await asks(me.id), await asks(randomUUID())]).toEqual([false, true]);
  });

  it("also when the study was closed or published again in between", async () => {
    const s = await published(owner, strict({ name: "First" }));
    const me = visit();
    await begin(s.id, me);
    await published(owner, { ...s, name: "Second", settings: { ...s.settings!, closed: true } });
    expect((await begin(s.id, visit())).body.error).toBe("closed");
    const again = await begin(s.id, me);
    expect([again.body.session.id, again.body.session.version, again.body.study.name]).toEqual([me.id, 1, "First"]);
  });

  it("is no way to take part twice", async () => {
    const s = await published(owner, strict());
    const me = visit();
    const first = await begin(s.id, me);
    await put({ ...first.body.session, answers: { consent_version: "3", gender: "1" }, status: "completed" }, me.token);
    const again = await begin(s.id, me);
    expect(again.body.session).toMatchObject({ status: "completed", answers: { gender: "1" } });
    expect((await put({ ...again.body.session, answers: { gender: "2" }, status: "active" }, me.token)).body.error).toBe("finished");
    expect((await begin(s.id, { ...me, token: visit().token })).status).toBe(400);
    // With new keys, the device and the panel ID are still known.
    expect((await begin(s.id, { ...visit(), deviceKey: me.deviceKey })).body.error).toBe("repeat");
    expect((await begin(s.id, { ...visit(), params: me.params })).body.error).toBe("repeat");
    expect(await rows(s)).toBe(1);
  });

  it("gives nobody another person's attempt, in this study or another", async () => {
    const [s, other] = [await published(owner, strict()), await published(owner, strict())];
    const me = visit();
    await begin(s.id, me);
    const before = await stored(me.id);
    for (const [study, body] of [[s, { ...visit(), id: me.id }], [other, { ...visit(), id: me.id }], [other, me]] as const) {
      const r = await begin(study.id, body);
      expect([r.status, r.body.session]).toEqual([400, undefined]);
    }
    expect(await stored(me.id)).toEqual(before);
    expect([await rows(s), await rows(other)]).toEqual([1, 0]);
    // The same keys for two studies at once: one gets them, the other is refused.
    const both = visit();
    expect((await Promise.all([begin(s.id, both), begin(other.id, both)])).map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("an id or token that is not one is replaced, as for pages that send none", async () => {
    const s = await published(owner, simple());
    for (const keys of [{}, { id: "%", token: randomUUID() }, { id: `${randomUUID()}:x`, token: randomUUID() }, { id: randomUUID(), token: "short" }, { id: randomUUID() }, { id: 5, token: {} } as never]) {
      const r = await begin(s.id, keys);
      expect(r.status).toBe(200);
      expect(r.body.session.id).toMatch(/^[0-9a-f-]{36}$/);
      expect([r.body.session.id, r.body.token]).not.toContain((keys as { id?: string }).id);
      expect((await resume(r.body.session.id, r.body.token)).status).toBe(200);
    }
  });

  it("keeps the panel ID out of the database until they agree, and gives it back to their page", async () => {
    const s = await published(owner, strict());
    const me = visit();
    await begin(s.id, me);
    const again = await begin(s.id, me);
    expect(again.body.session.params).toEqual(me.params);
    expect(JSON.stringify(await sql`select * from sessions_run where id = ${me.id}`)).not.toContain(me.params.pid);
    await put({ ...again.body.session, answers: { consent_version: "3" } }, me.token);
    expect((await stored(me.id)).data.params).toEqual(me.params);
  });
});

describe("a panel ID and the link's other parameters", () => {
  const panel = (more: Partial<Study> = {}) => simple({ settings: { repeat: "panel", panelParam: "pid", returns: {} }, ...more });
  const link = { params: { pid: "PANEL-7", source: "email" } };
  const row = async (id: string) => (await sql<{ all: string; panel_id: string | null }>`select row_to_json(r)::text as all, panel_id from sessions_run r where id = ${id}`)[0];

  it("are not stored before the participant agrees, and are from then on", async () => {
    const s = await published(owner, panel());
    const a = await takePart(s.id, {}, "active", link);
    // The participant's page needs them, for the panel's return links.
    expect(a.session.params).toEqual(link.params);
    expect((await row(a.session.id)).all).not.toMatch(/PANEL-7|email/);
    expect((await resume(a.session.id, a.token)).body.session.params).toEqual({});
    await put({ ...a.session, answers: { consent_version: "3" } }, a.token);
    expect((await stored(a.session.id)).data.params).toEqual(link.params);
    await put({ ...a.session, params: { pid: "OTHER" }, answers: { consent_version: "3", gender: "1" }, status: "completed" }, a.token);
    expect((await stored(a.session.id)).data.params).toEqual(link.params);
  });

  it("leave nothing behind when the participant declines", async () => {
    const s = await published(owner, panel({ design: design([D]) }));
    const a = await takePart(s.id, { gender: "1" }, "active", link);
    await put({ ...a.session, answers: { gender: "1" }, flags: ["x"], events: [{ t: 1, type: "consent_declined" }], status: "declined" }, a.token);
    const { all, panel_id } = await row(a.session.id);
    expect(all).not.toMatch(/PANEL-7|email/);
    expect(panel_id).toBeNull();
    const { data } = await stored(a.session.id);
    expect(data).toMatchObject({ status: "declined", params: {}, answers: {}, flags: [], events: [], assignment: a.session.assignment, lang: "en" });
  });

  it("somebody who agreed and declines a second consent step keeps their answers, marked as declined", async () => {
    const s = await published(owner, panel());
    const a = await takePart(s.id, { consent_version: "3", gender: "1" }, "active", link);
    await put({ ...a.session, answers: {}, status: "declined" }, a.token);
    expect(await stored(a.session.id)).toMatchObject({ status: "declined", data: { params: link.params, answers: { consent_version: "3", gender: "1" } } });
  });

  it("can't be swapped for another panel ID when agreeing", async () => {
    const s = await published(owner, panel());
    const a = await takePart(s.id, {}, "active", link);
    await put({ ...a.session, params: { pid: "SOMEBODY-ELSE" }, answers: { consent_version: "3" } }, a.token);
    expect((await stored(a.session.id)).data.params).toEqual({});
  });

  it("are stored at the start for those who are not asked to agree", async () => {
    const s = panel({ design: design([D]) });
    const only = { ...s, blocks: s.blocks.map((b) => (b.type === "consent" ? { ...b, showFor: [{ factor: "D", levels: ["Dai"] }] } : b)) };
    await published(owner, only);
    const seen: Record<string, number> = {};
    for (let i = 0; i < 6; i++) {
      const a = await takePart(s.id, {}, "active", { params: { pid: `P${i}` } });
      const level = a.session.assignment!.between.D;
      seen[level] = (seen[level] ?? 0) + 1;
      expect((await stored(a.session.id)).data.params, level).toEqual(level === "Dai" ? {} : { pid: `P${i}` });
    }
    expect(seen).toEqual({ Dai: 3, Dnone: 3 });
  });

  it("still let nobody take part twice, before and after agreeing, also against responses from before 2026-12-28", async () => {
    const s = await published(owner, panel());
    const a = await takePart(s.id, {}, "active", link);
    expect((await begin(s.id, link)).body.error).toBe("repeat");
    await put({ ...a.session, answers: { consent_version: "3" }, status: "completed" }, a.token);
    expect((await begin(s.id, link)).body.error).toBe("repeat");
    await sql`update sessions_run set panel_id = 'OLD-1' where id = ${a.session.id}`;
    expect((await begin(s.id, { params: { pid: "OLD-1" } })).body.error).toBe("repeat");
    expect((await begin(s.id, { params: { pid: "NEW-1" } })).status).toBe(200);
  });
});

describe("removing the panel IDs stored earlier for people who declined (scripts/declined-panel-ids-*.sql)", () => {
  /** Runs a file as it is, as somebody would who pastes it into the database's console. */
  const run = (file: string) => sql<{ study: string; responses: number }>([readFileSync(join(process.cwd(), "scripts", file), "utf8")] as never);
  const COUNT = "declined-panel-ids-1-count.sql";
  const REMOVE = "declined-panel-ids-2-remove.sql";
  const rows = (s: Study) => sql<{ id: string; panel_id: string | null; data: Session; updated_at: Date }>`select id, panel_id, data, updated_at from sessions_run where study_id = ${s.id} order by id`;

  it("empties them for those who never agreed, and touches nothing else", async () => {
    const [s, other] = [await published(owner, simple()), await published(owner, simple())];
    const params = { pid: "PANEL-7", SESSION_ID: "abc" };
    /** A response as the version before stored it: the panel ID itself, whatever the outcome. */
    const old = async (id: string, status: Session["status"], more: Partial<Session> = {}, to = s, test = false) => {
      const data = session(to, { id, status, params, test, answers: {}, ...more });
      await sql`insert into sessions_run (id, study_id, version, test, status, device_key, panel_id, token_hash, data)
        values (${id}, ${to.id}, 1, ${test}, ${status}, ${`device-${id}`}, 'PANEL-7', 'x', ${JSON.stringify(data)}::jsonb)`;
    };
    await old("a-declined", "declined", { events: [{ t: 1, type: "consent_declined" }] });
    await old("b-declined-after-questions", "declined", { answers: { gender: "1" } });
    await old("c-other-study", "declined", {}, other);
    await old("a-nothing-but-id", "declined", { answers: undefined, events: undefined, params: undefined });
    const gone = ["a-declined", "a-nothing-but-id", "b-declined-after-questions", "c-other-study"];
    await old("d-agreed-first", "declined", { answers: { consent_version: "3" } });
    await old("e-agreed-without-version", "declined", { events: [{ t: 1, type: "consent_given" }, { t: 2, type: "consent_declined" }] });
    await old("e-agreed-to-empty-version", "declined", { answers: { consent_version: "" } });
    await old("f-completed", "completed", { answers: { consent_version: "3" } });
    await old("g-left", "active");
    await old("h-screened", "screened");
    await old("i-preview", "declined", {}, s, true);
    const before = [...(await rows(s)), ...(await rows(other))];

    const all = (await sql<{ n: number }>`select count(*)::int as n from sessions_run`)[0].n;
    const perStudy = [{ study: s.id, responses: 3 }, { study: other.id, responses: 1 }].sort((x, y) => (x.study < y.study ? -1 : 1));
    const counted = await run(COUNT);
    expect(counted).toEqual([...perStudy, { study: "all studies", responses: 4 }].map((x) => ({ ...x, database: expect.any(String), all_responses: all })));
    expect([...(await rows(s)), ...(await rows(other))]).toEqual(before);

    expect(await run(REMOVE)).toEqual([...perStudy, { study: "all studies", responses: 4 }]);
    expect([...(await rows(s)), ...(await rows(other))]).toEqual(before.map((r) => (gone.includes(r.id) ? { ...r, panel_id: null, data: { ...r.data, params: {} } } : r)));
    // Nothing is left to do, and doing it again does nothing.
    expect([(await run(COUNT)).map((x) => x.responses), await run(REMOVE)]).toEqual([[0], [{ study: "all studies", responses: 0 }]]);
  });
});

describe("balance and quotas", () => {
  it("fills conditions evenly by completed responses, whoever leaves early and however many previews there are", async () => {
    const s = await published(owner, simple({ design: design([D]) }));
    for (let i = 0; i < 5; i++) await takePart(s.id, {}, "completed", { test: true, preview: { D: "Dai" } }, owner);
    for (let i = 0; i < 30; i++) {
      const started = await begin(s.id);
      const session = started.body.session as Session;
      // People shown the AI label leave twice as often.
      const leaves = session.assignment!.between.D === "Dai" ? i % 2 === 0 : i % 4 === 0;
      await put({ ...session, status: leaves ? "declined" : "completed" }, started.body.token);
      const groups = count((await sessionsOf(s)).filter((x) => !x.test && x.status === "completed").map((x) => x.assignment!.between.D));
      expect(Math.abs((groups.Dai ?? 0) - (groups.Dnone ?? 0)), `after ${i + 1} people`).toBeLessThanOrEqual(1);
    }
  });

  it("stops at the quota, counting only real people who finished or are still taking part", async () => {
    const s = await published(owner, simple({ design: design([], [{ id: "1", variable: "gender", value: "1", target: 2 }]) }));
    await takePart(s.id, { gender: "1" }, "completed", { test: true }, owner);
    await takePart(s.id, { gender: "1" }, "screened");
    await takePart(s.id, { gender: "1" }, "declined");
    const gone = await takePart(s.id, { gender: "1" }, "active");
    await sql`update sessions_run set updated_at = now() - interval '31 minutes' where id = ${gone.session.id}`;
    expect((await takePart(s.id, { gender: "1" })).saved.body.quotaFull).toBe(false);
    expect((await takePart(s.id, { gender: "1" }, "active")).saved.body.quotaFull).toBe(false);
    const third = await takePart(s.id, { gender: "1" }, "active");
    expect(third.saved.body.quotaFull).toBe(true);
    expect(await stored(third.session.id)).toMatchObject({ status: "screened", data: { status: "screened", flags: ["quota_full"] } });
    expect((await takePart(s.id, { gender: "2" })).saved.body.quotaFull).toBe(false);
  });

  it("a long study keeps to its quota, and never turns away somebody it let in", async () => {
    const s = await published(owner, simple({ design: design([], [{ id: "1", variable: "gender", value: "1", target: 1 }]) }));
    const slow = await takePart(s.id, { gender: "1" }, "active");
    // Forty minutes in, and still answering: the place is taken.
    await sql`update sessions_run set started_at = now() - interval '40 minutes' where id = ${slow.session.id}`;
    expect((await takePart(s.id, { gender: "1" })).saved.body.quotaFull).toBe(true);
    // Away for half an hour: the place goes to somebody else, and they may still finish.
    await sql`update sessions_run set updated_at = now() - interval '31 minutes' where id = ${slow.session.id}`;
    expect((await takePart(s.id, { gender: "1" })).saved.body.quotaFull).toBe(false);
    expect((await put({ ...slow.session, answers: { gender: "1", why: "slow" }, status: "completed" }, slow.token)).body.quotaFull).toBe(false);
    expect(await stored(slow.session.id)).toMatchObject({ status: "completed", data: { answers: { why: "slow" }, flags: [] } });
  });

  it("somebody asked again after a lost reply can't slip into a full group", async () => {
    const s = await published(owner, simple({ design: design([], [{ id: "1", variable: "gender", value: "1", target: 1 }]) }));
    await takePart(s.id, { gender: "1" });
    const b = await takePart(s.id, { gender: "2" }, "active");
    expect((await put({ ...b.session, answers: { gender: "1" } }, b.token)).body.quotaFull).toBe(true);
    expect((await stored(b.session.id)).status).toBe("screened");
  });

  it("counts a multiple-choice answer in each quota it belongs to", async () => {
    const s = await published(owner, study([section("a", [q("multiple", "uses")])], { settings: { repeat: "allow", panelParam: "pid", returns: {} }, design: design([], [{ id: "1", variable: "uses", value: "3", target: 1 }]) }));
    expect((await takePart(s.id, { uses: ["1", "3"] })).saved.body.quotaFull).toBe(false);
    expect((await takePart(s.id, { uses: ["1", "2"] })).saved.body.quotaFull).toBe(false);
    expect((await takePart(s.id, { uses: ["3"] })).saved.body.quotaFull).toBe(true);
  });

  it("counts only real, finished responses in the list of studies", async () => {
    const s = await published(owner, simple());
    await takePart(s.id, {}, "completed", { test: true }, owner);
    await takePart(s.id, {});
    await takePart(s.id, {}, "active");
    const { studies } = (await call(owner, list.GET as never, "")).body;
    expect(studies.find((x: { study: Study }) => x.study.id === s.id)).toMatchObject({ completed: 1, unfinished: 1 });
  });
});

describe("deleting", () => {
  it("responses: previews stay unless asked for, and other studies are untouched", async () => {
    const [s, other] = [await published(owner, simple()), await published(owner, simple())];
    for (const x of [s, other]) {
      await takePart(x.id, {}, "completed", { test: true }, owner);
      await takePart(x.id, {});
    }
    await call(owner, responses.DELETE, s.id, { method: "DELETE" });
    expect((await sessionsOf(s)).map((x) => x.test)).toEqual([true]);
    await call(owner, responses.DELETE, s.id, { method: "DELETE", query: "?test=1" });
    expect([(await sessionsOf(s)).length, (await sessionsOf(other)).length]).toEqual([0, 2]);
  });

  it("one response: its own coding labels go with it, whatever id is asked for", async () => {
    const s = await published(owner, simple());
    const [a, b] = [await takePart(s.id, { why: "x" }), await takePart(s.id, { why: "y" })];
    for (const x of [a, b]) await sql`insert into coding_labels (study_id, coder, unit, label) values (${s.id}, 1, ${`${x.session.id}:why`}, 'positive')`;
    const units = async () => (await sql<{ unit: string }>`select unit from coding_labels where study_id = ${s.id}`).map((r) => r.unit);
    for (const id of ["%", "_".repeat(36), ""]) await call(owner, oneResponse.DELETE, id, { method: "DELETE" });
    expect(await units()).toHaveLength(2);
    await call(owner, oneResponse.DELETE, a.session.id, { method: "DELETE" });
    expect(await units()).toEqual([`${b.session.id}:why`]);
  });

  it("an account: everything of that researcher goes, and nothing of anybody else", async () => {
    const leaver = await researcher("leaver");
    const mine = await published(leaver, simple());
    await share(mine, owner, "viewer");
    const theirs = await published(owner, simple());
    await share(theirs, leaver, "editor");
    const answer = await takePart(mine.id, { gender: "1" });
    expect((await call(leaver, account.DELETE as never, "", { method: "DELETE", body: { email: "wrong@example.test" } })).status).toBe(400);
    expect((await call(leaver, account.DELETE as never, "", { method: "DELETE", body: { email: leaver.email } })).status).toBe(200);
    expect(await stored(answer.session.id)).toBeUndefined();
    expect((await openStudy(owner, mine.id)).status).toBe(404);
    expect((await openStudy(leaver, theirs.id)).status).toBe(401);
    expect((await openStudy(owner, theirs.id)).status).toBe(200);
    for (const [table, n] of Object.entries({ users: await sql`select 1 from users where id = ${leaver.id}`, sessions: await sql`select 1 from sessions where user_id = ${leaver.id}`, members: await sql`select 1 from study_members where user_id = ${leaver.id}`, versions: await sql`select 1 from study_versions where study_id = ${mine.id}` })) expect(n, table).toEqual([]);
  });
});
