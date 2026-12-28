import { describe, expect, it } from "vitest";
import { agreement, cohenKappa, krippendorffNominal, readAlpha } from "@/lib/sentiment/agreement";
import { buildRecords, compare, parseDate, summarise, trend, type Rec } from "@/lib/sentiment/aggregate";
import { guessColumns, readLabel, unreadValues, type Sentiment } from "@/lib/sentiment/normalize";
import { chiSquare, chiSquareP } from "@/lib/sentiment/stats";

const [p, n, u]: Sentiment[] = ["positive", "negative", "neutral"];
const times = (k: number, a: Sentiment, b: Sentiment) => Array.from({ length: k }, () => [a, b] as [Sentiment, Sentiment]);

describe("agreement between coders", () => {
  it("gives Krippendorff's own worked example (binary data, two observers): 0.095", () => {
    const meg = [0, 1, 0, 0, 0, 0, 0, 0, 1, 0];
    const owen = [1, 1, 1, 0, 0, 1, 0, 0, 0, 0];
    expect(krippendorffNominal(meg.map((m, i) => [m ? n : p, owen[i] ? n : p]))).toBeCloseTo(0.095, 3);
  });

  it("gives Cohen's kappa of 0.4 for 20, 5, 10 and 15 out of 50", () => {
    expect(cohenKappa([...times(20, p, p), ...times(5, p, n), ...times(10, n, p), ...times(15, n, n)])).toBeCloseTo(0.4, 10);
  });

  it("is 1 for perfect agreement, below 0 for systematic disagreement, and undefined without variation", () => {
    expect(krippendorffNominal([...times(3, p, p), ...times(3, n, n), ...times(3, u, u)])).toBe(1);
    expect(krippendorffNominal([...times(5, p, n), ...times(5, n, p)])).toBeLessThan(0);
    expect(krippendorffNominal(times(9, p, p))).toBeNull();
    expect(cohenKappa(times(9, p, p))).toBeNull();
    expect(krippendorffNominal([])).toBeNull();
  });

  it("compares only texts that both coders labelled, and lists the disagreements", () => {
    const a = agreement([{ index: 4, a: p, b: p }, { index: 5, a: p, b: null }, { index: 6, a: n, b: p }, { index: 7, a: null, b: n }]);
    expect(a).toMatchObject({ pairs: 2, matches: 1, percent: 50, disagreements: [6] });
  });

  it("reads alpha with the usual cut-offs", () => {
    expect([null, 0.39, 0.4, 0.667, 0.8].map(readAlpha)).toEqual(["none", "poor", "fair", "good", "strong"]);
  });
});

describe("chi-square test", () => {
  it("matches the published critical values", () => {
    for (const [x, df, expected] of [[3.841, 1, 0.05], [5.991, 2, 0.05], [9.488, 4, 0.05], [6.635, 1, 0.01], [18.307, 10, 0.05]]) expect(chiSquareP(x, df)).toBeCloseTo(expected, 4);
  });

  it("matches a table worked out by hand", () => {
    // Every expected count is 15, so chi-square = 4 x 25 / 15 and V = sqrt(chi-square / 60).
    const t = chiSquare([[10, 20], [20, 10]])!;
    expect(t.chi2).toBeCloseTo(6.6667, 4);
    expect(t.cramersV).toBeCloseTo(1 / 3, 6);
    expect([t.df, t.n, t.lowExpected]).toEqual([1, 60, 0]);
  });

  it("drops empty rows and columns, and says nothing when there is nothing to compare", () => {
    expect(chiSquare([[10, 0, 20], [20, 0, 10], [0, 0, 0]])!.df).toBe(1);
    expect(chiSquare([[10, 20]])).toBeNull();
    expect(chiSquare([[10, 0], [20, 0]])).toBeNull();
  });

  it("reports how many cells are too small to trust", () => {
    expect(chiSquare([[1, 9], [2, 8]])!.lowExpected).toBe(0.5);
  });
});

describe("reading the researcher's labels", () => {
  it("knows the common spellings in both languages, with or without diacritics", () => {
    for (const w of ["Positive", " pos ", "إيجابي", "إِيجابيّ", "ايجابية", "موجب"]) expect(readLabel(w)?.sentiment, w).toBe("positive");
    for (const w of ["NEGATIVE", "سلبي", "سلبية", "سالب"]) expect(readLabel(w)?.sentiment, w).toBe("negative");
    for (const w of ["neutral", "محايد", "محايدة"]) expect(readLabel(w)?.sentiment, w).toBe("neutral");
  });

  it("reads scores from -1 to 1, also in Arabic digits, and refuses other scales", () => {
    expect(readLabel("0.8")).toEqual({ sentiment: "positive", score: 0.8 });
    expect(readLabel("-٠٫٥")).toEqual({ sentiment: "negative", score: -0.5 });
    expect(readLabel("0.05")?.sentiment).toBe("neutral");
    expect(readLabel("4")).toBeNull();
  });

  it("never guesses a label it does not know: it reports it", () => {
    expect(readLabel("mixed")).toBeNull();
    expect(unreadValues(["mixed", "positive", "mixed", "", "sarcastic"])).toEqual([{ value: "mixed", count: 2 }, { value: "sarcastic", count: 1 }]);
    const built = buildRecords({ header: ["text", "label"], rows: [["a", "mixed"], ["b", "positive"], ["c", ""]], mapping: { text: "text", label: "label" }, custom: [] });
    expect([built.records.length, built.unread, built.blank]).toEqual([1, 1, 1]);
  });

  it("finds the columns by their names in English and Arabic", () => {
    expect(guessColumns(["time", "text", "sentiment", "coder 2"])).toMatchObject({ text: "text", label: "sentiment", label2: "coder 2", date: "time" });
    expect(guessColumns(["النص", "التصنيف", "الحساب", "التاريخ"])).toMatchObject({ text: "النص", label: "التصنيف", account: "الحساب", date: "التاريخ" });
  });
});

describe("counts, groups and time", () => {
  const rec = (sentiment: Sentiment, group: string, date = ""): Rec => ({ row: 0, text: "", sentiment, primary: sentiment, score: null, label2: null, date, groups: { account: "", category: group, language: "", dialect: "" } });

  it("averages labels from -1 to 1", () => {
    expect(summarise([rec(p, "a"), rec(p, "a"), rec(n, "a"), rec(u, "a")], false)).toEqual({ n: 4, counts: { positive: 2, negative: 1, neutral: 1 }, mean: 0.25 });
  });

  it("leaves groups under 10 texts out of the test, and says how many were tested", () => {
    const many = (k: number, s: Sentiment, g: string) => Array.from({ length: k }, () => rec(s, g));
    const c = compare([...many(10, p, "x"), ...many(10, n, "x"), ...many(5, p, "y"), ...many(15, n, "y"), ...many(9, p, "small"), rec(p, "")], "category", false);
    expect([c.tested, c.missing, c.test?.n]).toEqual([2, 1, 40]);
    expect(c.groups.find((g) => g.name === "small")?.small).toBe(true);
  });

  it("reads only dates that mean one thing, and reports the others", () => {
    expect(parseDate("2026-03-14")?.toISOString()).toBe("2026-03-14T00:00:00.000Z");
    expect(parseDate("2026/3/4 10:00")?.toISOString()).toBe("2026-03-04T00:00:00.000Z");
    for (const bad of ["03/04/2026", "2026-02-30", "yesterday"]) expect(parseDate(bad), bad).toBeNull();
    const t = trend([rec(p, "", "2026-03-02"), rec(n, "", "2026-03-02"), rec(p, "", "2026-03-04"), rec(p, "", "04/03/2026")], false)!;
    expect([t.unit, t.unreadDates, t.points.map((x) => [x.start, x.n])]).toEqual(["day", 1, [["2026-03-02", 2], ["2026-03-04", 1]]]);
  });
});
