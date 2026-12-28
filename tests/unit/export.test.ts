import { describe, expect, it } from "vitest";
import { codebookCsv, columnsOf, eventsCsv, participantsCsv, participantsTable, questionsOf } from "@/lib/study/export";
import { spssSyntax } from "@/lib/study/spss";
import { QUESTION_TYPES, newQuestion, starterVillage } from "@/lib/study/defaults";
import { parseCsv } from "@/lib/tools/csv";
import { design, factor, L, opt, q, section, session, study } from "../helpers/study";

const D = factor("D", "disclosure", "between", "none", "ai");
const B = factor("B", "brand", "within", "a", "b");
const s = study(
  [
    section("one", [
      q("single", "age"),
      q("multiple", "used"),
      q("ranking", "rank"),
      q("matrix", "grid", { rows: opt("x", "y"), options: opt(1, 2) }),
      q("long", "why", { required: false }),
      q("info", "note"),
    ]),
    section("two", [q("likert", "trust")], { repeatFor: "B" }),
  ],
  { design: design([D, B]) },
);
const person = session(s, {
  answers: { age: "2", used: ["1", "3"], rank: ["3", "1", "2"], grid: { ox: "1", oy: "2" }, why: 'قال: "ممتاز"، نعم\nسطر ثانٍ, with a comma', trust_a: "7", trust_b: "1" },
  assignment: { between: { D: "Dai" }, orders: { B: ["Bb", "Ba"] } },
  params: { PROLIFIC_PID: "p-77" },
  flags: ["att"],
  basket: [{ product: "p1", qty: 2, price: 1.25 }],
});

/** The file read back the way a statistics program reads it. */
const read = (csv: string) => {
  const { header, rows } = parseCsv(csv);
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
};

describe("participants file", () => {
  it("puts every answer in its own column, coded as the codebook says", () => {
    const [row] = read(participantsCsv(s, [person]));
    expect(row).toMatchObject({
      session_id: person.id,
      test: "0",
      status: "completed",
      cond_disclosure: "ai",
      order_brand: "b>a",
      duration_s: "300",
      param_PROLIFIC_PID: "p-77",
      age: "2",
      used_1: "1",
      used_2: "0",
      used_3: "1",
      rank_rank_1: "2",
      rank_rank_2: "3",
      rank_rank_3: "1",
      grid_1: "1",
      grid_2: "2",
      trust_a: "7",
      trust_b: "1",
      attention_failed: "att",
      basket_items: "2",
      basket_value: "2.500",
    });
    expect(row).not.toHaveProperty("note");
  });

  it("keeps Arabic, quotes, commas and line breaks exactly as typed, and opens as Arabic in Excel", () => {
    const csv = participantsCsv(s, [person]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(read(csv)[0].why).toBe(person.answers.why);
  });

  it("leaves unanswered questions empty instead of writing 'not selected'", () => {
    const [row] = read(participantsCsv(s, [session(s, { answers: { age: "1" } })]));
    expect([row.used_1, row.rank_rank_1, row.grid_1, row.trust_a, row.cond_disclosure]).toEqual(["", "", "", "", ""]);
  });

  it("marks test responses and has one row per attempt, whatever its outcome", () => {
    const all = [person, session(s, { test: true }), session(s, { status: "screened" }), session(s, { status: "declined" }), session(s, { status: "active", finishedAt: undefined })];
    const rows = read(participantsCsv(s, all));
    expect(rows.map((r) => [r.test, r.status])).toEqual([["0", "completed"], ["1", "completed"], ["0", "screened"], ["0", "declined"], ["0", "active"]]);
    expect(rows[4].duration_s).toBe("");
  });

  it("has as many cells in each row as in the header, for every question type", () => {
    const every = study([section("all", QUESTION_TYPES.map((t, i) => ({ ...newQuestion(t, i), variable: `v_${t}` })))]);
    const { header, rows } = participantsTable(every, [session(every)]);
    expect(rows[0]).toHaveLength(header.length);
    expect(new Set(header).size).toBe(header.length);
    for (const t of QUESTION_TYPES) expect(header.some((h) => h.startsWith(`v_${t}`)), t).toBe(true);
  });

  it("counts what was bought in each village store", () => {
    const v = study([{ id: "v", type: "village", title: L("V"), body: L("Walk") }], { village: starterVillage() });
    const [st1, st2] = v.village!.stores;
    const [row] = read(participantsCsv(v, [session(v, { basket: [{ product: `${st2.id}/x`, qty: 3, price: 1 }], events: [{ t: 1, type: "enter_store", data: { store: st1.id } }, { t: 2, type: "leave_store", data: { store: st1.id, ms: 4200 } }] })]));
    expect([row.v1_entered, row.v1_inside_s, row.v1_items, row.v2_entered, row.v2_items]).toEqual(["1", "4.2", "0", "0", "3"]);
  });
});

describe("codebook, events and SPSS file", () => {
  it("describes exactly the question and condition columns of the participants file, in the same order", () => {
    const { header } = participantsTable(s, [person]);
    const described = read(codebookCsv(s)).map((r) => r.variable);
    expect(described).toEqual(header.filter((h) => described.includes(h)));
    expect(described).toEqual(["cond_disclosure", "order_brand", ...questionsOf(s).flatMap(columnsOf)]);
  });

  it("labels each column in English and Arabic, with its values", () => {
    const row = read(codebookCsv(s)).find((r) => r.variable === "age")!;
    expect(row).toMatchObject({ label_en: "Question age", label_ar: "Question age ع", type: "single", values: "1=opt 1; 2=opt 2; 3=opt 3" });
  });

  it("names only columns that exist in the SPSS file, and doubles apostrophes", () => {
    const tricky = study([section("a", [q("likert", "x", { text: L("It's 'fine'") })])]);
    expect(spssSyntax(tricky, "en")).toContain("x 'It''s ''fine'''");
    const { header } = participantsTable(s, [person]);
    const labelled = [...spssSyntax(s, "ar").split("VALUE LABELS")[0].matchAll(/^ {2}(\S+) '/gm)].map((m) => m[1]);
    expect(labelled.length).toBeGreaterThan(8);
    expect(labelled.filter((v) => !header.includes(v))).toEqual([]);
  });

  it("writes one row per event and says which are tests", () => {
    const rows = read(eventsCsv([session(s, { events: [{ t: 0, type: "session_start", data: { lang: "ar" } }, { t: 5, type: "search", block: "shop", data: { query: "قهوة، باردة" } }] }), session(s, { test: true, events: [{ t: 1, type: "x" }] })]));
    expect(rows.map((r) => [r.event, r.test, r.query])).toEqual([["session_start", "0", ""], ["search", "0", "قهوة، باردة"], ["x", "1", ""]]);
  });
});
