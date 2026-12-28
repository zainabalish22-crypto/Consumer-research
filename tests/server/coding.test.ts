import { beforeAll, describe, expect, it } from "vitest";
import * as coder from "@/app/api/code/[token]/route";
import * as setup from "@/app/api/studies/[id]/coding/route";
import * as link from "@/app/api/studies/[id]/coding/link/route";
import * as oneResponse from "@/app/api/sessions/[id]/route";
import { sql } from "@/lib/db";
import type { Study } from "@/lib/study/types";
import { design, factor, q, section, study } from "../helpers/study";
import { call, published, researcher, share, takePart, type Researcher } from "../helpers/site";

let owner: Researcher, viewer: Researcher, s: Study, token: string;
const responses: string[] = [];
const newLink = async (on: boolean) => (await call(owner, link.POST, s.id, { method: "POST", body: { on } })).body.link as string;
const labelled = () => sql<{ coder: number; unit: string; label: string }>`select coder, unit, label from coding_labels where study_id = ${s.id} order by unit, coder`;

beforeAll(async () => {
  [owner, viewer] = [await researcher("owner"), await researcher("viewer")];
  s = await published(owner, study([section("a", [q("short", "why"), q("short", "secret"), q("single", "age")])], { settings: { repeat: "allow", panelParam: "pid", returns: {} }, design: design([factor("D", "disclosure", "between", "none", "ai")]) }));
  await share(s, viewer, "viewer");
  for (let i = 0; i < 30; i++) responses.push((await takePart(s.id, { why: `reason ${i}`, secret: `private ${i}`, age: "1" }, "completed", { params: { pid: `panel-${i}` } })).session.id);
  await takePart(s.id, { why: "from a preview" }, "completed", { test: true }, owner);
  await takePart(s.id, { why: "not finished" }, "active");
  for (const status of ["screened", "declined"] as const) for (let i = 0; i < 5; i++) await takePart(s.id, { why: `was ${status}` }, status);
  await call(owner, setup.PUT, s.id, { method: "PUT", body: { questions: ["why", "age", "made_up"], share: 50 } });
  token = await newLink(true);
});

describe("the second coder's private link", () => {
  it("shows only the drawn answers to the chosen questions, with nothing about the person", async () => {
    const { body } = await call(null, coder.GET, token);
    expect(body.units.length).toBeGreaterThan(2);
    expect(body.units.length).toBeLessThan(28);
    for (const u of body.units) {
      expect(Object.keys(u).sort()).toEqual(["id", "text", "variable"]);
      expect(u.variable).toBe("why");
    }
    expect(JSON.stringify(body)).not.toMatch(/private|panel-|preview|not finished|was screened|was declined|"ai"|"none"/);
  });

  it("saves labels only for drawn answers, and never as the researcher", async () => {
    const drawn = new Set((await call(null, coder.GET, token)).body.units.map((u: { id: string }) => u.id));
    const all = responses.map((id) => `${id}:why`);
    const pairs = [...all, `${responses[0]}:secret`].map((u) => [u, "positive"]);
    expect((await call(null, coder.PUT, token, { method: "PUT", body: { labels: pairs } })).status).toBe(200);
    const rows = await labelled();
    expect(rows.map((r) => r.unit).sort()).toEqual([...drawn].sort());
    expect(rows.every((r) => r.coder === 2)).toBe(true);
  });

  it("does not see the researcher's labels", async () => {
    const [unit] = (await labelled()).map((r) => r.unit);
    await sql`insert into coding_labels (study_id, coder, unit, label) values (${s.id}, 1, ${unit}, 'negative')`;
    expect((await call(null, coder.GET, token)).body.labels[unit]).toBe("positive");
    expect(JSON.stringify((await call(null, coder.GET, token)).body)).not.toContain("negative");
  });

  it("refuses labels that are not labels", async () => {
    for (const labels of [[["x:why", "great"]], [["no unit", "positive"]], "all", Array(201).fill(["x:why", null])]) expect((await call(null, coder.PUT, token, { method: "PUT", body: { labels } })).status).toBe(400);
  });

  it("can't be made by a viewer, and stops working when replaced or turned off", async () => {
    expect((await call(viewer, link.POST, s.id, { method: "POST", body: { on: true } })).status).toBe(404);
    const next = await newLink(true);
    expect((await call(null, coder.GET, token)).status).toBe(404);
    expect((await call(null, coder.GET, next)).status).toBe(200);
    await newLink(false);
    expect((await call(null, coder.GET, next)).status).toBe(404);
    expect((await call(null, coder.PUT, next, { method: "PUT", body: { labels: [] } })).status).toBe(404);
  });

  it("loses a response's labels when the response is deleted", async () => {
    const [unit] = (await labelled()).map((r) => r.unit);
    await call(owner, oneResponse.DELETE, unit.split(":")[0], { method: "DELETE" });
    expect((await labelled()).filter((r) => r.unit === unit)).toEqual([]);
  });
});
