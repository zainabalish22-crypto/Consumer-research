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

describe("answers from an earlier version of the study", () => {
  const before = study([section("a", [q("short", "why"), q("multiple", "used"), q("matrix", "grid", { rows: opt("x", "y"), options: opt(1, 2) }), q("numeric", "age")])]);
  const after = study([section("a", [q("short", "reason"), q("multiple", "used", { options: opt(1, 2), extra: "none" }), q("matrix", "grid", { rows: opt("y"), options: opt(1, 2) }), q("multiple", "age")])], { id: before.id });
  const old = session(before, { answers: { consent_version: "3", why: "my answer", used: ["1", "3"], grid: { ox: "2", oy: "1" }, age: 34 } });
  const now = session(after, { version: 2, answers: { consent_version: "4", reason: "new answer", used: ["none"], grid: { oy: "2" }, age: ["1"] } });
  const rows = read(participantsCsv(after, [old, now]));

  it("are all in the participants file, next to today's", () => {
    expect(rows[0]).toMatchObject({ consent_version: "3", why: "my answer", reason: "", used_1: "1", used_2: "0", used_3: "1", used_none: "0", grid_1: "1", grid_ox: "2", age: "34", age_1: "" });
    expect(rows[1]).toMatchObject({ consent_version: "4", why: "", reason: "new answer", used_1: "0", used_3: "0", used_none: "1", grid_1: "2", grid_ox: "", age: "", age_1: "1" });
  });

  it("are named in the codebook, and not in the SPSS file", () => {
    const { header } = participantsTable(after, [old, now]);
    const codebook = read(codebookCsv(after, [old, now]));
    expect(codebook.map((r) => r.variable).filter((v) => !header.includes(v))).toEqual([]);
    expect(codebook.map((r) => r.variable)).toEqual(expect.arrayContaining(["consent_version", "why", "used_3", "used_none", "grid_ox", "age"]));
    expect(codebook.find((r) => r.variable === "why")).toMatchObject({ type: "earlier version", label_ar: "إجابات من نسخة سابقة من الدراسة" });
    expect(spssSyntax(after, "en")).not.toMatch(/ why /);
  });

  it("get their own column when the name is taken today", () => {
    const row = read(participantsCsv(after, [session(before, { answers: { used_1: "typed", used: ["2"] } })]))[0];
    expect([row.used_1, row.used_1_earlier]).toEqual(["0", "typed"]);
  });

  it("never give the file two columns of one name, and the codebook names each of them", () => {
    const one = study([section("a", [q("short", "q1"), q("multiple", "used", { options: opt(1) }), q("matrix", "grid", { rows: opt("x", "y"), options: opt(1, 2) })])], { design: design([D]) });
    const answers = { status: "s", lang: "l", param_pid: "p", cond_disclosure: "c", searches: "n", q1_earlier: "e", grid_1: "g", used_1: "u", used_1_earlier: "v", q1: "now", used: ["1", "1_earlier"], grid: { ox: "1", "2": "2" } };
    const people = [session(one, { answers, params: { pid: "7" }, assignment: { between: { D: "Dai" }, orders: {} } })];
    const { header, rows } = participantsTable(one, people);
    expect(header.filter((h, i) => header.indexOf(h) !== i)).toEqual([]);
    const row = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    // Today's columns keep their names and values; nothing of the rest is lost.
    expect(row).toMatchObject({ status: "completed", lang: "en", param_pid: "7", cond_disclosure: "ai", searches: 0, q1: "now", used_1: 1, grid_1: "1", grid_2: "" });
    expect(row).toMatchObject({ status_earlier: "s", lang_earlier: "l", param_pid_earlier: "p", cond_disclosure_earlier: "c", searches_earlier: "n", grid_1_earlier: "g", grid_2_earlier: "2" });
    for (const v of ["e", "u", "v"]) expect(rows[0]).toContain(v);
    const codebook = read(codebookCsv(one, people)).map((r) => r.variable);
    expect(codebook).toEqual(header.filter((h) => codebook.includes(h)));
    expect(header.filter((h) => h.includes("_earlier")).filter((h) => !codebook.includes(h))).toEqual([]);
  });

  it("cannot be flooded with made-up names: what most people answered stays", () => {
    const made = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`a${i}`, "x"]));
    const { header } = participantsTable(after, [old, session(before, { answers: { why: "second", ...made, used: Object.keys(made) } })]);
    expect(header).toContain("why");
    expect(header.length).toBeLessThan(320);
  });
});

describe("text that a spreadsheet would run", () => {
  const cellOf = (why: unknown) => read(participantsCsv(study([section("a", [q("short", "why")])]), [session(s, { answers: { why: why as string } })]))[0].why;
  it.each(["=1+1", "+1+1", "-1+1", "@SUM(1)", "- not good", "\t=1+1", "=cmd|'/c calc'!A0", "@SUM (1)", "@A1 cmd|'/c calc'!A0", "@A1 'http://x'!name", "+973-3300"])("%j is not a live formula", (text) => {
    expect(cellOf(text)).toBe(`'${text}`);
  });
  it.each(["-5", "+97333000000", "-3.5e-7", "-5%", "+966 5555 1234", "@noor", "@نور_1", "@noor شكرا جزيلا!", "@noor-ali", "@noor@mastodon.social, thanks", "-", "1+1", "a=b", -5, 0])("%j stays as it is", (text) => {
    expect(cellOf(text)).toBe(String(text));
  });
  it("neither in a column's name nor in a link's parameter", () => {
    const csv = participantsCsv(study([]), [session(s, { params: { pid: "=1+1" }, answers: { "=2+2": "x" } })]);
    expect(csv).toContain("'=2+2");
    expect(csv).toContain(",'=1+1,");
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

  it("the codebook and the SPSS file name only columns that are in the data", () => {
    const one = study([section("a", [q("single", "x")])], { design: design([factor("B", "brand", "within", "only"), factor("E", "empty", "between")]) });
    const { header } = participantsTable(one, []);
    const labelled = [...spssSyntax(one, "en").split("VALUE LABELS")[0].matchAll(/^ {2}(\S+) '/gm)].map((m) => m[1]);
    expect([...read(codebookCsv(one)).map((r) => r.variable), ...labelled].filter((name) => !header.includes(name))).toEqual([]);
  });

  it("writes one row per event and says which are tests", () => {
    const rows = read(eventsCsv([session(s, { events: [{ t: 0, type: "session_start", data: { lang: "ar" } }, { t: 5, type: "search", block: "shop", data: { query: "قهوة، باردة" } }] }), session(s, { test: true, events: [{ t: 1, type: "x" }] })]));
    expect(rows.map((r) => [r.event, r.test, r.query])).toEqual([["session_start", "0", ""], ["search", "0", "قهوة، باردة"], ["x", "1", ""]]);
  });
});
