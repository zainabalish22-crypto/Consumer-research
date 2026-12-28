import { describe, expect, it } from "vitest";
import { failedChecks, isEmpty, screensOut, shuffledOptions, visible } from "@/lib/study/answers";
import { opt, q, when } from "../helpers/study";

describe("answers on a page", () => {
  it("treats a half-filled grid and an empty multiple choice as unanswered, and zero as an answer", () => {
    const grid = q("matrix", "m", { rows: opt("a", "b"), options: opt(1, 2) });
    expect(isEmpty(grid, { oa: "1" })).toBe(true);
    expect(isEmpty(grid, { oa: "1", ob: "2" })).toBe(false);
    expect(isEmpty(q("multiple", "x"), [])).toBe(true);
    expect(isEmpty(q("short", "x"), "")).toBe(true);
    expect(isEmpty(q("numeric", "x"), undefined)).toBe(true);
    expect(isEmpty(q("numeric", "x"), 0)).toBe(false);
  });

  it("shows a follow-up only after the matching answer, for text, number and multiple answers", () => {
    const follow = q("short", "y", when("x", "2"));
    expect(visible(follow, {})).toBe(false);
    expect(visible(follow, { x: "1" })).toBe(false);
    expect(visible(follow, { x: "2" })).toBe(true);
    expect(visible(follow, { x: 2 })).toBe(true);
    expect(visible(follow, { x: ["1", "2"] })).toBe(true);
    const not = q("short", "y", { showIf: { variable: "x", op: "is_not", value: "2" } });
    expect(visible(not, { x: "2" })).toBe(false);
    expect(visible(not, { x: "1" })).toBe(true);
  });

  it("screens out only on the marked answers", () => {
    const age = q("single", "age", { endIf: ["1", "3"] });
    expect(screensOut([age], { age: "1" })).toBe(true);
    expect(screensOut([age], { age: "2" })).toBe(false);
    expect(screensOut([age], {})).toBe(false);
  });

  it("flags a wrong or missing attention check, and nothing else", () => {
    const asked = [q("single", "att", { attention: "2" }), q("single", "x")];
    expect(failedChecks(asked, { att: "2", x: "1" })).toEqual([]);
    expect(failedChecks(asked, { att: "1", x: "1" })).toEqual(["att"]);
    expect(failedChecks(asked, { x: "1" })).toEqual(["att"]);
  });

  it("shuffles options only when asked, and the same way for the same person", () => {
    const plain = q("single", "x", { options: opt(1, 2, 3, 4, 5, 6) });
    expect(shuffledOptions(plain, "p1").map((o) => o.value)).toEqual(["1", "2", "3", "4", "5", "6"]);
    const mixed = { ...plain, randomize: true };
    expect(shuffledOptions(mixed, "p1")).toEqual(shuffledOptions(mixed, "p1"));
    expect(shuffledOptions(mixed, "p1").map((o) => o.value).sort()).toEqual(["1", "2", "3", "4", "5", "6"]);
    const first = new Set(Array.from({ length: 60 }, (_, i) => shuffledOptions(mixed, `p${i}`)[0].value));
    expect(first.size).toBe(6);
  });
});
