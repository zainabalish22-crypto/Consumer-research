// Round-trips an Excel workbook through the writer and reader, and builds the four posts networks
// from the sample posts. Run: node scripts/check-xlsx-posts.ts
import { readXlsx, sheetToTable, writeXlsx } from "../src/lib/tools/xlsx.ts";
import { graphFromPosts, POST_KINDS } from "../src/lib/network/posts.ts";
import { parseCsv } from "../src/lib/tools/csv.ts";
import { samplePostsCsv } from "../src/lib/network/sample.ts";

const bytes = writeXlsx([
  { name: "nodes", rows: [["id", "label", "degree"], ["a", "نور", 3], ["b", 'He said "hi" & <left>', 1.25], ["c", "  spaced  ", null]] },
  { name: "ملاحظة: منهجية/1", rows: [["سطر أول"], ["line two"]], rtl: true },
]);
const sheets = await readXlsx(bytes);
console.log(JSON.stringify(sheets));
console.log(JSON.stringify(sheetToTable(sheets[0])));

const p = parseCsv(samplePostsCsv);
for (const k of POST_KINDS) {
  const { graph, report } = graphFromPosts(p.header, p.rows, { author: "author", text: "text", replyTo: "reply_to" }, k);
  console.log(k, graph.nodes.length, "nodes", graph.edges.length, "ties", JSON.stringify(report), graph.edges.slice(0, 3).map((e) => `${e.source}>${e.target}:${e.weight}`).join(" "));
}

// A compressed workbook laid out the way Excel saves it: shared strings, a date-formatted cell,
// rich text, an empty cell gap, and a cell without a row reference.
import { deflateRawSync } from "node:zlib";
function zipDeflate(files: Record<string, string>) {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const data = new Uint8Array(deflateRawSync(raw));
    const n = enc.encode(name);
    const l = new Uint8Array(30 + n.length); const lv = new DataView(l.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 8, true); lv.setUint32(14, crc(raw), true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, n.length, true); l.set(n, 30);
    const c = new Uint8Array(46 + n.length); const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 8, true); cv.setUint32(16, crc(raw), true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, offset, true); c.set(n, 46);
    parts.push(l, data); central.push(c); offset += l.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const e = new Uint8Array(22); const ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, e]; const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0)); let p = 0; for (const a of all) { out.set(a, p); p += a.length; } return out;
}
const excelLike = zipDeflate({
  "xl/workbook.xml": `<workbook xmlns:r="r"><sheets><sheet name="Posts &amp; replies" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="ws" Target="/xl/worksheets/sheet1.xml"/></Relationships>`,
  "xl/sharedStrings.xml": `<sst><si><t>author</t></si><si><t>date</t></si><si><r><t>نص </t></r><r><rPr><b/></rPr><t xml:space="preserve">غامق</t></r><rPh><t>x</t></rPh></si><si><t>acc_1</t></si></sst>`,
  "xl/styles.xml": `<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\ hh:mm"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" s="1"><v>45000</v></c><c r="D3" s="2"><v>45000.5</v></c></row><row r="4"><c t="b"><v>1</v></c><c><v>3.5</v></c></row></sheetData></worksheet>`,
});
console.log("excel-like", JSON.stringify(await readXlsx(excelLike)));
