import { describe, expect, it } from "vitest";
import { cleanPeople, cleanReview } from "@/lib/agent/pilot";
import { checkLogic, checkRun, unread } from "@/lib/agent/pilotChecks";
import * as P from "@/lib/agent/pilotPeople";
import { starterShop } from "@/lib/study/defaults";
import type { Answer, Question, Study } from "@/lib/study/types";
import { count, design, factor, L, opt, q, section as sec, study, when } from "../helpers/study";

const NOW = "2026-01-01T10:00:00.000Z";
const D = factor("D", "Disclosure", "between", "none", "ai");
const W = factor("W", "Brand", "within", "p", "k", "r");
const full = study(
  [
    sec("scr", [q("single", "age", { endIf: ["1"] }), q("dropdown", "gender", { options: opt("m", "f") })]),
    { id: "ad", type: "media", title: L("Ad"), body: L("Look"), items: [], minSeconds: 30, showFor: [{ factor: "D", levels: ["Dai"] }] },
    sec("rep", [q("likert", "trust", { text: L("About {Brand}") }), q("single", "know"), q("short", "why", when("know", "2"))], { repeatFor: "W" }),
    sec("m", [q("multiple", "used"), q("matrix", "mx", { rows: opt("a", "b"), options: opt(1, 2, 3) }), q("single", "att", { attention: "2" }), q("long", "opt", { required: false }), q("short", "used3", when("used", "3"))]),
  ],
  { design: design([D, W], [{ id: "q", variable: "gender", value: "f", target: 5 }]) },
);
const take = (s: Study, id = "p1", given?: Map<string, string>) => P.planPeople(s, id, 20).map((p) => ({ p, ...P.takeStudy(s, id, p, given, NOW) }));
const outcomes = (s: Study, id?: string) => count(take(s, id).map((x) => x.outcome.status));
const completed = (s: Study, id?: string) => take(s, id).filter((x) => x.outcome.status === "completed");
/** Which languages each question was read in. */
function readBy(s: Study, id: string) {
  const seen: Record<string, Set<string>> = {};
  for (const x of take(s, id, new Map()))
    for (const r of x.read) {
      const [lang, qid] = r.split(" ");
      const variable = s.blocks.flatMap((b) => (b.type === "questions" ? b.questions : [])).find((y) => y.id === qid)!.variable;
      (seen[variable] ??= new Set()).add(lang);
    }
  return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v].sort().join()]));
}
const PILOTS = Array.from({ length: 25 }, (_, i) => `pilot${i}`);
const yesNo = (variable: string, more: Partial<Question> = {}) => q("single", variable, { options: opt("yes", "no"), ...more });

describe("the 20 simulated participants", () => {
  it("are the same for the same pilot, and mixed in attention and language", () => {
    const people = P.planPeople(full, "p1", 20);
    expect(people).toEqual(P.planPeople(full, "p1", 20));
    expect(people).not.toEqual(P.planPeople(full, "p2", 20));
    expect(count(people.map((p) => p.attention))).toEqual({ careful: 10, hurried: 6, distracted: 4 });
    for (const id of PILOTS) {
      const langs = count(P.planPeople(full, id, 20).map((p) => p.lang));
      expect(Math.abs(langs.en - langs.ar), id).toBeLessThanOrEqual(2);
    }
  });

  it.each(["p1", "p2", "p3", "zz9"])("leave early or finish, with balanced conditions and orders (%s)", (id) => {
    expect(outcomes(full, id)).toEqual({ completed: 18, screened: 1, declined: 1 });
    const done = completed(full, id);
    const groups = count(done.map((x) => x.p.assignment.between.D));
    expect(Math.abs(groups.Dnone - groups.Dai)).toBeLessThanOrEqual(1);
    const first = Object.values(count(done.map((x) => x.p.assignment.orders.W[0])));
    expect(Math.max(...first) - Math.min(...first)).toBeLessThanOrEqual(1);
  });

  it("follow the skip rules exactly as the participant page does", () => {
    const answers = completed(full).map((x) => x.session.answers);
    expect(Object.keys(count(answers.map((a) => String(a.know_p)))).sort()).toEqual(["1", "2", "3"]);
    for (const a of answers) {
      for (const level of ["p", "k", "r"]) expect(a[`why_${level}`] !== undefined).toBe(a[`know_${level}`] === "2");
      expect(a.used3 !== undefined).toBe((a.used as string[]).includes("3"));
    }
    expect(answers.some((a) => a.used3 !== undefined)).toBe(true);
  });

  it("are always test responses, marked as simulated, with no finishing time", () => {
    for (const { session: s } of take(full)) {
      expect(s).toMatchObject({ test: true, params: { simulated: "p1" } });
      expect(s.finishedAt).toBeUndefined();
      expect(s.events[0].type).toBe("session_start");
    }
  });

  it("give no answers when they decline", () => {
    const { session } = take(full).find((x) => x.outcome.status === "declined")!;
    expect(session.answers).toEqual({});
    expect(session.events.at(-1)?.type).toBe("consent_declined");
  });

  it("see only their own condition's steps, and repeated sections in their own order", () => {
    for (const x of completed(full)) {
      const steps = x.session.events.filter((e) => e.type === "block_enter").map((e) => e.block!);
      expect(steps.includes("ad")).toBe(x.p.assignment.between.D === "Dai");
      expect(steps.filter((b) => b.startsWith("rep"))).toEqual(x.p.assignment.orders.W.map((l) => `rep:${l}`));
    }
  });

  it("get stuck on a question nobody can answer, all leave when everybody is screened out, and at most three leave otherwise", () => {
    expect(outcomes(study([sec("a", [q("single", "x", { options: [] })])]))).toEqual({ stuck: 19, declined: 1 });
    expect(outcomes(study([sec("a", [q("single", "x", { endIf: ["1", "2", "3"] })])]))).toEqual({ screened: 19, declined: 1 });
    expect(outcomes(study([sec("a", [q("single", "x", { endIf: ["1", "2"] }), q("single", "y", { endIf: ["1", "2"] })])]))).toEqual({ completed: 16, screened: 3, declined: 1 });
  });

  it("buy at the price of their condition", () => {
    const shop = starterShop();
    shop.products[0].variants = [{ when: { factor: "D", level: "Dai" }, price: 1.5 }];
    const s = study([{ id: "s", type: "shop", title: L("Shop"), body: L("Buy") }], { shop, design: design([D]) });
    for (const p of P.planPeople(s, "p1", 20).filter((x) => !x.declines)) {
      const { session } = P.takeStudy(s, "p1", p, new Map([["shop!", shop.products[0].id]]), NOW);
      expect(session.basket![0].price).toBe(p.assignment.between.D === "Dai" ? 1.5 : shop.products[0].price);
      expect(session.answers["shop!"]).toBeUndefined();
    }
  });
});

describe("what gets read", () => {
  it("every branch is read in both languages, also nested ones and one answer among 50", () => {
    const branches = study([sec("a", [yesNo("q1")]), sec("b", [yesNo("q2", when("q1", "yes")), q("short", "ifno", when("q1", "no"))]), sec("c", [q("short", "q3", when("q2", "no")), q("short", "q4", when("q2", "yes"))])]);
    const rare = study([sec("a", [q("dropdown", "c", { options: opt(...Array.from({ length: 50 }, (_, i) => i)) })]), sec("b", [q("short", "x", when("c", "37"))])]);
    for (const id of PILOTS) {
      expect(readBy(branches, id), id).toEqual({ q1: "ar,en", q2: "ar,en", ifno: "ar,en", q3: "ar,en", q4: "ar,en" });
      expect(readBy(rare, id).x, id).toBe("ar,en");
    }
  });

  it("a branch inside one condition is read too", () => {
    const s = study([sec("a", [yesNo("q1")]), sec("b", [q("short", "x", when("q1", "yes")), q("short", "y", when("q1", "no"))], { showFor: [{ factor: "D", levels: ["Dai"] }] })], { design: design([D]) });
    for (const id of PILOTS) expect(readBy(s, id), id).toMatchObject({ x: "ar,en", y: "ar,en" });
  });

  it("questions nobody read are listed, without those that can't be reached", () => {
    const s = study([sec("a", [yesNo("q1")]), sec("b", [q("short", "ok1"), q("short", "never", when("q1", "9"))])]);
    const read = new Set(take(s, "p1", new Map()).flatMap((x) => x.read));
    expect(unread(s, checkLogic(s), read)).toEqual([]);
    const noArabic = new Set([...read].filter((k) => k !== "ar q-ok1"));
    expect(unread(s, checkLogic(s), noArabic).map((x) => [x.variable, x.langs])).toEqual([["ok1", ["ar"]]]);
    expect(take(full).every((x) => !x.read.length)).toBe(true);
  });
});

describe("Claude's replies", () => {
  const single = q("single", "x");
  const READ: [Question, string, Answer | undefined][] = [
    [single, " 2 ", "2"],
    [single, "opt 3", "3"],
    [single, "opt 3 ع", "3"],
    [single, "9", undefined],
    [q("single", "x", { extra: "prefer_not" }), "prefer_not", "prefer_not"],
    [q("multiple", "x"), "1|3|3|8", ["1", "3"]],
    [q("multiple", "x", { extra: "none" }), "1|none", ["none"]],
    [q("ranking", "x"), "3|1", ["3", "1", "2"]],
    [q("likert", "x"), "7", "7"],
    [q("likert", "x"), "8", undefined],
    [q("slider", "x", { range: { min: 0, max: 100, step: 10, left: {}, right: {} } }), "57", 60],
    [q("numeric", "x", { limits: { min: 18, max: 99 } }), "12", undefined],
    [q("numeric", "x", { limits: { min: 18, max: 99 } }), "30", 30],
    [q("date", "x"), "soon", undefined],
  ];
  it.each(READ)("are read as an answer the question allows, or not at all (%#)", (question, given, expected) => expect(P.parseAnswer(question, new Map([["x", given]]))).toEqual(expected));

  it("fill a grid only when every row has an answer", () => {
    const grid = q("matrix", "x", { rows: opt("a", "b"), options: opt(1, 2) });
    expect(P.parseAnswer(grid, new Map([["x/1", "1"], ["x/2", "opt 2"]]))).toEqual({ oa: "1", ob: "2" });
    expect(P.parseAnswer(grid, new Map([["x/1", "1"]]))).toBeUndefined();
  });

  it("are used for opinions, but never change who is screened out or which path is taken", () => {
    const p = completed(full)[0].p;
    const { asks, text } = P.viewOf(full, p, P.sessionIdOf("p1", p.n));
    expect(asks).toEqual(expect.arrayContaining(["trust_p", "mx/1"]));
    expect(asks).not.toContain("age");
    expect(asks).not.toContain("know_p");
    expect(text).toContain("already answered");
    const given = new Map(asks.map((k) => [k, k.startsWith("trust") ? "6" : k.startsWith("mx") ? "3" : k === "att" ? "1" : "words"]));
    given.set("age", "1");
    given.delete("opt");
    const { session, outcome } = P.takeStudy(full, "p1", p, given, NOW);
    expect(outcome).toMatchObject({ status: "completed", filled: 0 });
    expect(session.answers).toMatchObject({ trust_p: "6", mx: { oa: "3", ob: "3" } });
    expect(session.answers.opt).toBeUndefined();
    expect(session.answers.age).not.toBe("1");
    expect(session.flags).toEqual(["att"]);
  });

  it("are asked for in at most 8 calls of at most 5 people, without those who leave early", () => {
    const people = P.planPeople(full, "p1", 20);
    const groups = P.groupsOf(full, "p1", people);
    expect(groups.every((g) => g.length <= 5)).toBe(true);
    expect(new Set(groups.flat()).size).toBe(groups.flat().length);
    expect(groups.flat()).not.toContain(people.find((p) => p.declines)!.n);
    const long = study([sec("a", Array.from({ length: 130 }, (_, i) => q("likert", `v${i}`)))]);
    expect(P.groupsOf(long, "p1", P.planPeople(long, "p1", 20))).toHaveLength(8);
  });

  it("that are nonsense are ignored, never stored", () => {
    for (const bad of ["", "nope", "null", "[]", '{"people":5}', '{"people":[{"n":"x"},null,4]}']) expect(cleanPeople(bad, [1, 2]).answers.size, bad).toBe(0);
    const r = cleanPeople(JSON.stringify({ people: [{ n: 1, answers: [{ q: "a", a: "1" }, { q: 5 }], notes: [{ q: "a", problem: "unclear" }, { q: "b", problem: "" }] }, { n: 1, answers: [] }, { n: 9, answers: [] }] }), [1, 2]);
    expect([[...r.answers.keys()], r.answers.get(1)!.get("a"), r.notes.length]).toEqual([[1], "1", 1]);
    expect(cleanReview("x", [], [])).toBeNull();
    const review = cleanReview(JSON.stringify({ summary: "s", changes: [{ id: "c1", change: "do" }, { id: "c9", change: "no" }], wording: [{ q: "a", problem: "p", change: "", people: [1, 1, 2, 77, "x"], important: true }, { q: "a", problem: "" }] }), ["c1"], [1, 2, 3])!;
    expect([review.changes, review.wording.length, review.wording[0].people]).toEqual([{ c1: "do" }, 1, [1, 2]]);
  });

  it("that fail careful people on an attention check point at the check, not at the people", () => {
    const s = study([sec("a", [q("single", "att", { attention: "2" })])]);
    const people = P.planPeople(s, "p1", 20);
    const wrong = people.map((p) => P.takeStudy(s, "p1", p, new Map([["att", "1"]]), NOW).outcome);
    expect(checkRun(s, people, wrong, 3).map((c) => c.kind)).toEqual(["attention_careful"]);
    expect(checkRun(s, people, people.map((p) => P.takeStudy(s, "p1", p, undefined, NOW).outcome), 3)).toEqual([]);
  });
});
