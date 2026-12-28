import { describe, expect, it } from "vitest";
import { inSample, openQuestions, parseUnit, unitId, unitsOf } from "@/lib/coding/units";
import { exportQuestions } from "@/lib/study/engine";
import { q, section, session, study } from "../helpers/study";

const s = study([section("a", [q("short", "why"), q("long", "more"), q("single", "age")])]);
const setup = { questions: ["why", "more"], share: 30, seed: "seed-1" };

describe("coding open answers", () => {
  it("offers only questions with free text", () => {
    expect(openQuestions(s, exportQuestions(s)).map((x) => x.variable)).toEqual(["why", "more"]);
  });

  it("takes only finished, real answers that have some text", () => {
    const people = [
      session(s, { id: "real", answers: { why: " نعم ", more: "" } }),
      session(s, { id: "preview", test: true, answers: { why: "x" } }),
      session(s, { id: "left", status: "active", answers: { why: "x" } }),
      session(s, { id: "screened", status: "screened", answers: { why: "x" } }),
      session(s, { id: "number", answers: { why: 5 } }),
    ];
    expect(unitsOf(people, setup, () => "c").map((u) => [u.id, u.text])).toEqual([["real:why", "نعم"]]);
  });

  it("draws about the chosen share for the second coder", () => {
    for (const share of [10, 20, 30, 50]) {
      const drawn = Array.from({ length: 5000 }, (_, i) => inSample(`person-${i}:why`, { share, seed: "x" })).filter(Boolean).length;
      expect(Math.abs(drawn / 50 - share), `${share}%`).toBeLessThan(2.5);
    }
    expect(inSample("any", { share: 100, seed: "x" })).toBe(true);
  });

  it("keeps the draw when more answers arrive or another question is added", () => {
    const people = Array.from({ length: 60 }, (_, i) => session(s, { id: `p${i}`, answers: { why: "x", more: "y" } }));
    const pick = (list: typeof people, questions: string[]) => unitsOf(list, { ...setup, questions }, () => "").filter((u) => u.double && u.variable === "why").map((u) => u.id);
    const early = pick(people.slice(0, 20), ["why"]);
    expect(early.length).toBeGreaterThan(0);
    expect(pick(people, ["why", "more"]).slice(0, early.length)).toEqual(early);
  });

  it("finds an answer again from its id", () => {
    expect(parseUnit(unitId("3f-a:b", "why_a"))).toEqual({ session: "3f-a:b", variable: "why_a" });
    expect(parseUnit("nothing")).toBeNull();
  });
});
