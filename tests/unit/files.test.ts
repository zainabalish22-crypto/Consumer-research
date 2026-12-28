import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { graphFromPosts, guessPostMapping, POST_KINDS } from "@/lib/network/posts";
import { samplePostsCsv } from "@/lib/network/sample";
import { anonymiseTable } from "@/lib/tools/anonymise";
import { decodeBytes, parseCsv, toCsv } from "@/lib/tools/csv";
import { readXlsx, sheetToTable, writeXlsx } from "@/lib/tools/xlsx";

describe("CSV files", () => {
  it("reads Arabic saved by Excel in the old Windows encoding", () => {
    // "نص" in Windows-1256.
    expect(decodeBytes(new Uint8Array([0xe4, 0xd5]))).toEqual({ text: "نص", encoding: "windows-1256" });
    expect(decodeBytes(new TextEncoder().encode("نص")).encoding).toBe("utf-8");
  });

  it("finds the separator, and reports damaged rows instead of repairing them", () => {
    const t = parseCsv('a;b\r\n1;"x;y"\r\n\r\n2\r\n3;"two\nlines"\r\n');
    expect(t).toMatchObject({ delimiter: ";", rows: [["1", "x;y"], ["3", "two\nlines"]], badRows: [4], emptyRows: 1 });
    expect(parseCsv("a,a,\n1,2,3").headerProblems).toEqual({ empty: 1, duplicates: ["a"] });
  });

  it("reads back what it writes", () => {
    const rows = [["نص", "n"], ['He said "hi", then left', "1"], ["سطر\nثانٍ", "2"]];
    const back = parseCsv(toCsv(rows));
    expect([back.header, ...back.rows]).toEqual(rows);
  });
});

describe("Excel files", () => {
  it("reads back what it writes, with Arabic, quotes and empty cells", async () => {
    const sheets = await readXlsx(writeXlsx([
      { name: "nodes", rows: [["id", "label", "degree"], ["a", "نور", 3], ["b", 'He said "hi" & <left>', 1.25], ["c", "  spaced  ", null]] },
      { name: "ملاحظة: منهجية/1", rows: [["سطر أول"], ["line two"]], rtl: true },
    ]));
    expect(sheets).toHaveLength(2);
    const t = sheetToTable(sheets[0]);
    expect(t.header).toEqual(["id", "label", "degree"]);
    expect(t.rows.map((r) => r.map((c) => c.trim()))).toEqual([["a", "نور", "3"], ["b", 'He said "hi" & <left>', "1.25"], ["c", "spaced", ""]]);
    expect(sheets[1].rows).toEqual([["سطر أول"], ["line two"]]);
    // Excel refuses these characters in a sheet name.
    expect(sheets[1].name).not.toMatch(/[:/\\?*[\]]/);
  });

  it("reads a compressed workbook the way Excel saves it: shared text, rich text, dates, gaps, cells without an address", async () => {
    const [sheet] = await readXlsx(excelLike);
    expect(sheet.name).toBe("Posts & replies");
    expect(sheet.rows[0]).toEqual(["author", "date", "", "نص غامق"]);
    const filled = sheet.rows.filter((r) => r.some(Boolean));
    expect(filled[1][0]).toBe("acc_1");
    expect(filled[1][1]).toMatch(/^2023-03-15/);
    expect(filled[1][3]).toMatch(/^2023-03-15.12:00/);
    expect(filled[2].slice(0, 2)).toEqual(["TRUE", "3.5"]);
  });
});

describe("networks from posts", () => {
  const p = parseCsv(samplePostsCsv);
  const table = (rows: string[][], kind: (typeof POST_KINDS)[number]) => graphFromPosts(["author", "text", "reply_to"], rows, { author: "author", text: "text", replyTo: "reply_to" }, kind);
  const ties = (g: ReturnType<typeof table>) => g.graph.edges.map((e) => `${e.source}>${e.target}:${e.weight}`).sort();

  it("finds the columns, and builds all four kinds from the sample posts", () => {
    const mapping = guessPostMapping(p.header);
    expect(mapping).toEqual({ author: "author", text: "text", replyTo: "reply_to" });
    for (const kind of POST_KINDS) {
      const { graph, report } = graphFromPosts(p.header, p.rows, mapping, kind);
      const ids = new Set(graph.nodes.map((n) => n.id));
      expect(report.posts, kind).toBe(p.rows.length);
      expect(graph.edges.length, kind).toBeGreaterThan(0);
      expect(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target)), kind).toBe(true);
    }
  });

  it("counts mentions in both scripts, treats @Noor and noor as one account, and ignores emails", () => {
    const g = table([["Noor", "@Sara شكرا @سعود", ""], ["@noor", "again @sara, write to me@site.com", ""], ["sara", "no ties", ""], ["", "lost @x", ""]], "mentions");
    expect(ties(g)).toEqual(["noor>sara:2", "noor>سعود:1"]);
    expect([g.graph.directed, g.report.noAuthor, g.report.withTies]).toEqual([true, 1, 2]);
  });

  it("ties accounts by shared hashtags, and leaves out numbers such as #1", () => {
    const g = table([["a", "#قهوة #Ads #1", ""], ["b", "#قهوة #ads", ""], ["c", "#1", ""]], "sharedHashtags");
    expect(ties(g)).toEqual(["a>b:2"]);
    expect([g.graph.directed, g.report.isolated, g.report.hashtags]).toEqual([false, 1, 2]);
  });

  it("follows replies from the account that replied", () => {
    expect(ties(table([["a", "", "@B"], ["b", "", ""]], "replies"))).toEqual(["a>b:1"]);
  });
});

describe("removing names", () => {
  it("gives one code per account everywhere, and removes emails and phone numbers but not dates", () => {
    const r = anonymiseTable(["user", "text"], [["@Noor", "ask @sara or a.b@site.com on 2026-12-22"], ["sara", "call +973 3312 3456 or ٣٣١٢٣٤٥٦, thanks @NOOR!"]], ["user"], ["text"]);
    expect(r.rows).toEqual([["A001", "ask @A002 or [email] on 2026-12-22"], ["A002", "call [phone] or [phone], thanks @A001!"]]);
    expect(r.key).toEqual([["A001", "Noor"], ["A002", "sara"]]);
    expect(JSON.stringify(r.rows)).not.toMatch(/noor|sara|3312|٣٣١٢/i);
  });

  it("keeps the end of a sentence when the name before it is replaced", () => {
    expect(anonymiseTable(["text"], [["thanks @noor."], ["wait @noor... @sara.a!"], ["just @... dots"]], [], ["text"]).rows).toEqual([["thanks @A001."], ["wait @A001... @A002!"], ["just @... dots"]]);
  });
});

/** A small compressed .xlsx, laid out like Excel's own. */
const excelLike = zip({
  "xl/workbook.xml": `<workbook xmlns:r="r"><sheets><sheet name="Posts &amp; replies" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="ws" Target="/xl/worksheets/sheet1.xml"/></Relationships>`,
  "xl/sharedStrings.xml": `<sst><si><t>author</t></si><si><t>date</t></si><si><r><t>نص </t></r><r><rPr><b/></rPr><t xml:space="preserve">غامق</t></r><rPh><t>x</t></rPh></si><si><t>acc_1</t></si></sst>`,
  "xl/styles.xml": `<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" s="1"><v>45000</v></c><c r="D3" s="2"><v>45000.5</v></c></row><row r="4"><c t="b"><v>1</v></c><c><v>3.5</v></c></row></sheetData></worksheet>`,
});

function zip(files: Record<string, string>) {
  const enc = new TextEncoder();
  const table = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  /** Little-endian numbers: [offset, bytes, value]. */
  const head = (size: number, fields: [number, 2 | 4, number][]) => {
    const v = new DataView(new ArrayBuffer(size));
    for (const [at, bytes, value] of fields) if (bytes === 2) v.setUint16(at, value, true); else v.setUint32(at, value, true);
    return new Uint8Array(v.buffer);
  };
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const data = new Uint8Array(deflateRawSync(raw));
    const id = enc.encode(name);
    const l = [head(30, [[0, 4, 0x04034b50], [4, 2, 20], [8, 2, 8], [14, 4, crc(raw)], [18, 4, data.length], [22, 4, raw.length], [26, 2, id.length]]), id, data];
    local.push(...l);
    central.push(head(46, [[0, 4, 0x02014b50], [10, 2, 8], [16, 4, crc(raw)], [20, 4, data.length], [24, 4, raw.length], [28, 2, id.length], [42, 4, offset]]), id);
    offset += l.reduce((n, b) => n + b.length, 0);
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const n = Object.keys(files).length;
  return new Uint8Array(Buffer.concat([...local, ...central, head(22, [[0, 4, 0x06054b50], [8, 2, n], [10, 2, n], [12, 4, size], [16, 4, offset]])]));
}
