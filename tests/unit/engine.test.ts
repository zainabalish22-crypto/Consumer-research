import { describe, expect, it } from "vitest";
import { assign, cellKey, cells, conditionColumns, exportQuestions, NO_ASSIGNMENT, planSteps, resolveShop, resolveVillage, seenBySomeone, usageOf } from "@/lib/study/engine";
import { starterShop, starterVillage } from "@/lib/study/defaults";
import type { Assignment, Design } from "@/lib/study/types";
import { count, design, factor, L, q, section, study, when } from "../helpers/study";

const D = factor("D", "disclosure", "between", "none", "ai");
const P = factor("P", "price", "between", "low", "mid", "high");
const B = factor("B", "brand", "within", "a", "b", "c", "d");

/** Assigns n people one after another, as the server does. */
function recruit(d: Design, n: number) {
  const got: Assignment[] = [];
  for (let i = 0; i < n; i++) got.push(assign(d, usageOf(d, got)));
  return got;
}

describe("assignment", () => {
  it("fills every combination of conditions evenly, at every point of recruitment", () => {
    const d = design([D, P]);
    expect(cells(d)).toHaveLength(6);
    const people = recruit(d, 100);
    for (let n = 1; n <= people.length; n++) {
      const used = count(people.slice(0, n).map((a) => cellKey(a.between)));
      const all = cells(d).map((c) => used[cellKey(c)] ?? 0);
      expect(Math.max(...all) - Math.min(...all), `after ${n} people`).toBeLessThanOrEqual(1);
    }
  });

  it("sends new people to the group that fell behind", () => {
    const d = design([D]);
    const usage = { cells: { [cellKey({ D: "Dnone" })]: 12, [cellKey({ D: "Dai" })]: 9 }, rows: {} };
    for (let i = 0; i < 20; i++) expect(assign(d, usage).between.D).toBe("Dai");
  });

  it("breaks ties at random, so the next group can't be predicted", () => {
    const d = design([D]);
    expect(assign(d, usageOf(d, []), () => 0).between.D).toBe("Dnone");
    expect(assign(d, usageOf(d, []), () => 0.99).between.D).toBe("Dai");
  });

  it("uses each order of a repeated factor equally, with every level in every position", () => {
    const people = recruit(design([B]), 40);
    for (let position = 0; position < 4; position++) expect(count(people.map((a) => a.orders.B[position]))).toEqual({ Ba: 10, Bb: 10, Bc: 10, Bd: 10 });
    for (const a of people) expect(new Set(a.orders.B).size).toBe(4);
  });

  it("gives an empty condition to a study without an experiment", () => {
    expect(assign(undefined, usageOf(undefined, []))).toEqual({ between: {}, orders: {} });
  });

  it("leaves out factors that have no levels yet", () => {
    expect(cells(design([D, factor("X", "empty", "between")]))).toHaveLength(2);
  });
});

describe("what a participant sees", () => {
  const s = study(
    [
      section("ad", [q("info", "label", { text: L("Made with AI") })], { showFor: [{ factor: "D", levels: ["Dai"] }] }),
      section("trust", [q("likert", "trust", { text: L("I trust {brand}", "أثق في {brand}") }), q("short", "why", when("trust", "1"))], { repeatFor: "B" }),
      section("last", [q("single", "age")]),
    ],
    { design: design([D, B]) },
  );
  const person: Assignment = { between: { D: "Dnone" }, orders: { B: ["Bc", "Bd", "Ba", "Bb"] } };

  it("leaves out steps meant for another condition", () => {
    expect(planSteps(s, person, "x").map((x) => x.key)).not.toContain("ad");
    expect(planSteps(s, { ...person, between: { D: "Dai" } }, "x").map((x) => x.key)).toContain("ad");
  });

  it("repeats a section once per level, in this person's order", () => {
    expect(planSteps(s, person, "x").map((x) => x.key)).toEqual(["w", "c", "trust:Bc", "trust:Bd", "trust:Ba", "trust:Bb", "last", "e"]);
  });

  it("names each copy's variables after the level, including the skip rule inside it", () => {
    const block = planSteps(s, person, "x").find((x) => x.key === "trust:Bd")!.block;
    if (block.type !== "questions") throw new Error("not questions");
    expect(block.questions.map((x) => x.variable)).toEqual(["trust_d", "why_d"]);
    expect(block.questions[1].showIf?.variable).toBe("trust_d");
    expect(block.questions[0].text).toEqual({ en: "I trust d", ar: "أثق في d ع" });
  });

  it("shows the wording of the person's condition and falls back to the usual wording", () => {
    const v = study([section("a", [q("single", "x", { variants: [{ when: { factor: "D", level: "Dai" }, text: L("With AI") }, { when: { factor: "D", level: "Dnone" }, text: { en: "", ar: "" } }] })])], { design: design([D]) });
    const text = (level: string) => {
      const b = planSteps(v, { between: { D: level }, orders: {} }, "x").find((x) => x.key === "a")!.block;
      return b.type === "questions" ? b.questions[0].text.en : "";
    };
    expect(text("Dai")).toBe("With AI");
    expect(text("Dnone")).toBe("Question x");
  });

  it("gives the same person the same shuffled order every time, and different people different orders", () => {
    const many = Array.from({ length: 6 }, (_, i) => section(`s${i}`, [q("single", `v${i}`), q("single", `w${i}`), q("single", `x${i}`)], { shuffleWith: true, shuffleQuestions: true }));
    const shuffled = study(many);
    const order = (seed: string) => JSON.stringify(planSteps(shuffled, NO_ASSIGNMENT, seed).map((x) => [x.key, x.block.type === "questions" ? x.block.questions.map((y) => y.variable) : []]));
    expect(order("person-1")).toBe(order("person-1"));
    expect(new Set(Array.from({ length: 30 }, (_, i) => order(`person-${i}`))).size).toBeGreaterThan(25);
    const keys = planSteps(shuffled, NO_ASSIGNMENT, "person-1").map((x) => x.key);
    expect(keys.slice(0, 2)).toEqual(["w", "c"]);
    expect(keys.at(-1)).toBe("e");
    expect([...keys].sort()).toEqual(["c", "e", "s0", "s1", "s2", "s3", "s4", "s5", "w"]);
  });

  it("does not change the study it was given", () => {
    const before = JSON.stringify(s);
    planSteps(s, person, "x");
    expect(JSON.stringify(s)).toBe(before);
  });

  it("knows when a step is shown to nobody", () => {
    expect(seenBySomeone(section("a", [], { showFor: [{ factor: "D", levels: [] }] }), s.design)).toBe(false);
    expect(seenBySomeone(section("a", [], { showFor: [{ factor: "D", levels: ["Dai"] }] }), s.design)).toBe(true);
  });

  it("changes shop and village prices only for the condition they belong to", () => {
    const shop = starterShop();
    shop.products[0].variants = [{ when: { factor: "D", level: "Dai" }, price: 9 }];
    expect(resolveShop(shop, { between: { D: "Dai" }, orders: {} }).products[0].price).toBe(9);
    expect(resolveShop(shop, { between: { D: "Dnone" }, orders: {} }).products[0].price).toBe(1.8);
    const village = starterVillage();
    village.stores[0].variants = [{ when: { factor: "D", level: "Dai" }, offer: L("Half price") }];
    expect(resolveVillage(village, { between: { D: "Dai" }, orders: {} }).stores[0].offer?.en).toBe("Half price");
    expect(resolveVillage(village, { between: { D: "Dnone" }, orders: {} }).stores[0].offer?.en).toBe("Buy one, get one free");
  });
});

describe("data columns", () => {
  it("has one variable per level for a repeated section, named exactly as the answers are saved", () => {
    const s = study([section("r", [q("likert", "trust"), q("info", "note")], { repeatFor: "B" })], { design: design([B]) });
    const person = assign(s.design, usageOf(s.design, []));
    const answered = planSteps(s, person, "x").flatMap((x) => (x.block.type === "questions" ? x.block.questions.filter((y) => y.type !== "info").map((y) => y.variable) : []));
    expect(exportQuestions(s).map((x) => x.variable).sort()).toEqual(answered.sort());
  });

  it("writes each person's condition and order as the values the researcher chose", () => {
    const cols = conditionColumns(design([D, B]));
    expect(cols.map((c) => c.name)).toEqual(["cond_disclosure", "order_brand"]);
    const a: Assignment = { between: { D: "Dai" }, orders: { B: ["Bb", "Bc", "Bd", "Ba"] } };
    expect(cols.map((c) => c.get(a))).toEqual(["ai", "b>c>d>a"]);
    expect(cols.map((c) => c.get(undefined))).toEqual(["", ""]);
  });
});
