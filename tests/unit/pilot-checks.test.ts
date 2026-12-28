import { describe, expect, it } from "vitest";
import { checkLogic } from "@/lib/agent/pilotChecks";
import { starterShop, starterVillage } from "@/lib/study/defaults";
import type { Study } from "@/lib/study/types";
import { design, factor, L, opt, q, section as sec, study, when } from "../helpers/study";

/** What the pilot's checks find: the kind, and the question or step it is about. */
const kinds = (s: Study) => checkLogic(s).map((c) => c.kind + (c.where?.variable ? `:${c.where.variable}` : c.where?.block ? `:${c.where.block}` : ""));
const D = factor("D", "Disclosure", "between", "none", "ai");
const B = factor("B", "Brand", "within", "p", "k", "r");
const experiment = { design: design([D]) };
const repeated = { design: design([B]) };
const x = q("single", "x");
const ifX = (value: string) => q("short", "y", when("x", value));
const unlessX = (value: string) => q("short", "y", { showIf: { variable: "x", op: "is_not", value } });

const CASES: [string, Study, string[]][] = [
  ["a sound study", study([sec("a", [q("single", "age", { endIf: ["1"] }), q("likert", "t1"), q("single", "att", { attention: "2" }), q("short", "why", { required: false, ...when("age", "2") })])]), []],

  ["a follow-up to an answer that is not offered", study([sec("a", [x]), sec("b", [ifX("9")])]), ["skip_never:y"]],
  ["a follow-up to a question that is gone", study([sec("b", [q("short", "y", when("gone", "1"))])]), ["skip_never:y"]],
  ["a follow-up placed before its question", study([sec("a", [ifX("1")]), sec("b", [x])]), ["skip_never:y"]],
  ["a follow-up above its question on the same page", study([sec("a", [ifX("1"), x])]), []],
  ["a follow-up for people who were screened out", study([sec("a", [q("single", "x", { endIf: ["1"] })]), sec("b", [ifX("1")])]), ["skip_never:y"]],
  ["a chain of follow-ups that breaks at the first", study([sec("a", [x]), sec("b", [q("single", "y", when("x", "9")), q("short", "z", when("y", "1"))])]), ["skip_never:y", "skip_never:z"]],
  ["a rule that hides nothing", study([sec("a", [x]), sec("b", [unlessX("9")])]), ["skip_always:y"]],
  ["a rule that hides for one answer", study([sec("a", [x]), sec("b", [unlessX("1")])]), []],
  [
    "follow-ups to multiple, scale and number answers",
    study([
      sec("a", [q("multiple", "m"), q("likert", "l"), q("numeric", "nn", { limits: { min: 1, max: 9 } })]),
      sec("b", [q("short", "y1", when("m", "3")), q("short", "y2", when("l", "7")), q("short", "y3", when("nn", "9")), q("short", "y4", when("nn", "10")), q("short", "y5", when("l", "8"))]),
    ]),
    ["skip_never:y4", "skip_never:y5"],
  ],
  ["a follow-up whose question may come later", study([sec("a", [x], { shuffleWith: true }), sec("b", [ifX("1")], { shuffleWith: true })]), ["skip_order:y"]],
  ["a follow-up only ever seen by another group", study([sec("a", [x], { showFor: [{ factor: "D", levels: ["Dai"] }] }), sec("b", [ifX("1")], { showFor: [{ factor: "D", levels: ["Dnone"] }] })], experiment), ["skip_never:y"]],

  ["a question that screens everybody out", study([sec("a", [q("single", "x", { endIf: ["1", "2", "3"] })])]), ["screen_all:x"]],
  ["screening on an answer that is gone", study([sec("a", [q("single", "x", { endIf: ["7"] })])]), ["screen_never:x"]],
  ["screening that can be skipped", study([sec("a", [q("single", "x", { endIf: ["1"], required: false })])]), ["screen_optional:x"]],
  [
    "quotas on a screened-out answer, a missing answer and a missing question",
    study([sec("a", [q("single", "x", { endIf: ["1"] })])], { design: design([], [["x", "1"], ["x", "8"], ["zz", "1"], ["x", "2"]].map(([variable, value], i) => ({ id: `${i}`, variable, value, target: 5 }))) }),
    ["quota_never:x", "quota_never:x", "quota_never:zz"],
  ],
  ["an attention check nobody can pass", study([sec("a", [q("likert", "l", { attention: "8" })])]), ["attention_never:l"]],
  ["an attention check on a ranking", study([sec("a", [q("ranking", "r", { attention: "1" })])]), ["attention_never:r"]],

  ["questions without options or rows", study([sec("a", [q("single", "x", { options: [] }), q("matrix", "m", { rows: [], options: opt(1) })])]), ["no_options:x", "no_options:m"]],
  ["scales and grids too wide for a phone", study([sec("a", [q("likert", "x", { scale: { points: 11, left: L("a"), right: L("b") } }), q("likert", "seven"), q("matrix", "m", { rows: opt(1), options: opt(1, 2, 3, 4, 5, 6) }), q("matrix", "m2", { rows: opt(1), options: opt(1, 2, 3, 4, 5) })])]), ["phone_narrow:x", "phone_narrow:m"]],
  ["two questions with the same variable", study([sec("a", [x]), sec("b", [x])]), ["same_variable:x"]],
  ["no text at all", study([sec("a", [q("single", "x", { text: { en: "", ar: " " } })])]), ["text_empty:x"]],
  ["empty media, shop and village steps", study([{ id: "m", type: "media", title: L("Ad"), body: L("Look"), items: [] }, { id: "s", type: "shop", title: L("Shop"), body: L("Buy") }, { id: "v", type: "village", title: L("V"), body: L("Walk") }]), ["media_empty:m", "shop_empty:s", "village_empty:v"]],

  ["a step for nobody", study([sec("a", [x], { showFor: [{ factor: "D", levels: [] }] }), sec("b", [q("single", "y", { variants: [{ when: { factor: "D", level: "Dai" }, text: L("AI") }] })])], experiment), ["step_never:a"]],
  ["a factor that changes nothing", study([sec("a", [x])], experiment), ["factor_same"]],
  ["a factor named in a text", study([sec("a", [q("single", "x", { text: L("About {Disclosure}") })])], experiment), []],
  ["a name in braces with no such factor", study([sec("a", [q("single", "x", { text: L("About {Brand}") })])]), ["placeholder:x"]],
  ["two levels with the same value", study([sec("a", [q("single", "x", { text: L("About {Brand}") })])], { design: design([{ ...factor("F", "Brand", "between"), levels: [{ id: "1", value: "a", label: L("A") }, { id: "2", value: "a", label: L("B") }] }]) }), ["level_same"]],
  ["a repeated section with its own follow-up", study([sec("a", [q("single", "x", { text: L("About {Brand}") }), ifX("1")], { repeatFor: "B" })], repeated), []],
  ["a rule and a quota that forget the section is repeated", study([sec("a", [q("single", "x", { text: L("About {Brand}") })], { repeatFor: "B" }), sec("b", [ifX("1")])], { design: design([B], [{ id: "1", variable: "x", value: "1", target: 3 }]) }), ["skip_never:y", "quota_never:x"]],
  ["a within-subjects factor that is never repeated", study([sec("a", [x])], repeated), ["factor_same"]],
];

describe("the pilot's checks", () => {
  it.each(CASES)("%s", (_name, s, expected) => expect(kinds(s)).toEqual(expected));

  it("misses consent, or finds it too late", () => {
    const [w, c, a, e] = study([sec("a", [x])]).blocks;
    expect(kinds(study([], { blocks: [w, a, e] }))).toEqual(["consent_missing"]);
    expect(kinds(study([], { blocks: [w, a, c, e] }))).toEqual(["consent_late"]);
  });

  it("finds a step after the end page", () => {
    const s = study([sec("a", [x])]);
    expect(kinds({ ...s, blocks: [...s.blocks, sec("z", [q("single", "zz")])] })).toEqual(["after_end:z"]);
  });

  it("finds a missing translation, and leaves it to the researcher", () => {
    const [found, ...more] = checkLogic(study([sec("a", [q("single", "x", { text: { en: "Only English" } })])]));
    expect(more).toEqual([]);
    expect(found).toMatchObject({ kind: "text_missing", values: { lang: "ar", n: 1 }, where: { variable: "x" }, yours: true });
  });

  it("accepts the starter shop and village", () => {
    const s = study([{ id: "s", type: "shop", title: L("Shop"), body: L("Buy") }, { id: "v", type: "village", title: L("V"), body: L("Walk") }], { shop: starterShop(), village: starterVillage() });
    expect(kinds(s).filter((k) => !k.startsWith("text_missing"))).toEqual([]);
  });

  it("finds the order problem in shuffled sections whichever is written first", () => {
    const two = [sec("a", [x], { shuffleWith: true }), sec("b", [ifX("1")], { shuffleWith: true })];
    expect(kinds(study(two))).toEqual(["skip_order:y"]);
    expect(kinds(study([...two].reverse()))).toEqual(["skip_order:y"]);
  });
});
