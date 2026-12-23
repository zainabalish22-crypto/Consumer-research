/**
 * A small Word (.docx) writer for the analysis tools' write-ups, built on the same zip code as
 * the Excel export, so no extra library is needed. It knows only what an APA-style methods and
 * results draft needs: headings, paragraphs (with italic statistics symbols), numbered tables
 * with horizontal rules only, and numbered figures from PNG pictures. Arabic documents are
 * right to left throughout.
 */
import { zipStore } from "./xlsx";

/** A run of text; `i` for italic (statistics symbols such as N, p, M), `b` for bold. */
export type Run = { text: string; i?: boolean; b?: boolean };
export type Para = string | Run[];

export type Block =
  | { kind: "title"; text: string }
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "p"; text: Para; indent?: boolean }
  | { kind: "small"; text: Para }
  | { kind: "table"; label: string; title: string; head: string[]; rows: (string | number)[][]; note?: Para; noteLabel?: string }
  | { kind: "figure"; label: string; title: string; png: Uint8Array; width: number; height: number; note?: Para; noteLabel?: string };

export type DocxInput = { rtl: boolean; lang: string; blocks: Block[] };

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Control characters other than tab and newline are not allowed in XML.
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

export function writeDocx(doc: DocxInput): Uint8Array {
  const { rtl } = doc;
  const runs = (p: Para, extra = ""): string => {
    const list = typeof p === "string" ? [{ text: p }] : p;
    return list
      .map((r) => {
        const pr = `${r.b ? "<w:b/><w:bCs/>" : ""}${r.i ? "<w:i/><w:iCs/>" : ""}${rtl ? "<w:rtl/>" : ""}${extra}`;
        return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(clean(r.text))}</w:t></w:r>`;
      })
      .join("");
  };
  const para = (content: string, ppr = "") => `<w:p><w:pPr>${ppr}${rtl ? "<w:bidi/>" : ""}</w:pPr>${content}</w:p>`;
  // In a right-to-left paragraph Word reads "right" as the line's end, the left side. Without an
  // alignment such a paragraph starts at the right, as Arabic should.
  const align = (a: "center" | "start") => (a === "center" ? `<w:jc w:val="center"/>` : rtl ? "" : `<w:jc w:val="left"/>`);
  const single = `<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>`;

  const media: { name: string; data: Uint8Array }[] = [];
  const rels: string[] = [`<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`];
  const body: string[] = [];
  const noteP = (label: string, note: Para) => para(runs([{ text: `${label} `, i: true }]) + runs(note), `${single}<w:spacing w:before="120" w:after="240"/>${align("start")}`);

  for (const b of doc.blocks) {
    if (b.kind === "title") body.push(para(runs([{ text: b.text, b: true }]), `<w:pStyle w:val="Title"/>${align("center")}`));
    else if (b.kind === "h1") body.push(para(runs([{ text: b.text, b: true }]), `<w:pStyle w:val="Heading1"/>${align("center")}<w:keepNext/>`));
    else if (b.kind === "h2") body.push(para(runs([{ text: b.text, b: true }]), `<w:pStyle w:val="Heading2"/>${align("start")}<w:keepNext/>`));
    else if (b.kind === "p") body.push(para(runs(b.text), `${align("start")}${b.indent === false ? "" : `<w:ind w:firstLine="720"/>`}`));
    else if (b.kind === "small") body.push(para(runs(b.text, `<w:sz w:val="20"/><w:szCs w:val="20"/>`), `${single}${align("start")}`));
    else if (b.kind === "table") {
      body.push(para(runs([{ text: b.label, b: true }]), `${single}<w:spacing w:before="240" w:after="0"/>${align("start")}<w:keepNext/>`));
      body.push(para(runs([{ text: b.title, i: true }]), `${single}<w:spacing w:before="240" w:after="120"/>${align("start")}<w:keepNext/>`));
      const cols = b.head.length;
      const line = `w:val="single" w:sz="6" w:space="0" w:color="000000"`;
      const cell = (v: string | number, j: number, head: boolean, lastRow: boolean) => {
        const borders = head ? `<w:tcBorders><w:top ${line}/><w:bottom ${line}/></w:tcBorders>` : lastRow ? `<w:tcBorders><w:bottom ${line}/></w:tcBorders>` : "";
        const jc = j === 0 ? align("start") : `<w:jc w:val="center"/>`;
        return `<w:tc><w:tcPr>${borders}</w:tcPr>${para(runs(String(v)), `${single}${jc}`)}</w:tc>`;
      };
      const rowsXml = [
        `<w:tr><w:trPr><w:tblHeader/></w:trPr>${b.head.map((h, j) => cell(h, j, true, false)).join("")}</w:tr>`,
        ...b.rows.map((r, i) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: cols }, (_, j) => cell(r[j] ?? "", j, false, i === b.rows.length - 1)).join("")}</w:tr>`),
      ];
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${rtl ? "<w:bidiVisual/>" : ""}<w:tblLayout w:type="autofit"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>${rowsXml.join("")}</w:tbl>`);
      if (b.note) body.push(noteP(b.noteLabel ?? "Note.", b.note));
      else body.push(para("", single));
    } else if (b.kind === "figure") {
      const n = media.length + 1;
      media.push({ name: `word/media/figure${n}.png`, data: b.png });
      rels.push(`<Relationship Id="rIdImg${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure${n}.png"/>`);
      // 6 inches wide at most (page width less margins), keeping the picture's proportions.
      const cx = Math.round(6 * 914400);
      const cy = Math.round((cx * b.height) / Math.max(1, b.width));
      body.push(para(runs([{ text: b.label, b: true }]), `${single}<w:spacing w:before="240" w:after="0"/>${align("start")}<w:keepNext/>`));
      body.push(para(runs([{ text: b.title, i: true }]), `${single}<w:spacing w:before="240" w:after="120"/>${align("start")}<w:keepNext/>`));
      body.push(
        para(
          `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Figure ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="figure${n}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
          `${single}<w:jc w:val="center"/>`,
        ),
      );
      if (b.note) body.push(noteP(b.noteLabel ?? "Note.", b.note));
    }
  }

  const ns = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>${rtl ? "<w:bidi/>" : ""}</w:sectPr></w:body></w:document>`;
  const font = `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>`;
  const lang = `<w:lang w:val="${rtl ? "ar-SA" : "en-US"}" w:bidi="ar-SA"/>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/>${lang}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="480" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="240"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style></w:styles>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
  const enc = new TextEncoder();
  return zipStore([
    { name: "[Content_Types].xml", data: enc.encode(contentTypes) },
    { name: "_rels/.rels", data: enc.encode(rootRels) },
    { name: "word/document.xml", data: enc.encode(document) },
    { name: "word/styles.xml", data: enc.encode(styles) },
    { name: "word/_rels/document.xml.rels", data: enc.encode(docRels) },
    ...media,
  ]);
}

/* ------------------------------------------------------------------ APA number formats */

/** A statistic that cannot exceed 1 (p, alpha, kappa, V, density): no leading zero, as APA asks. */
export const bounded = (x: number, d = 2) => {
  const s = x.toFixed(d);
  return s.replace(/^(-?)0\./, "$1.");
};
/** p as APA reports it: exact to three decimals, or "< .001". */
export const pValue = (p: number) => (p < 0.001 ? "< .001" : `= ${bounded(p, 3)}`);
export const pct = (x: number) => `${x.toFixed(1)}%`;
export const num = (x: number, d = 2) => x.toFixed(d);
