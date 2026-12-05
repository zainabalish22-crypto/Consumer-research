import { decodeBytes, parseCsv, type Encoding, type ParsedCsv } from "./csv";
import { readXlsx, sheetToTable, type SheetOut } from "./xlsx";

/**
 * Reads a table the researcher uploads: CSV, TSV or TXT (encoding and separator detected), or
 * an Excel workbook (.xlsx). For a workbook the first sheet with a table is used, and the other
 * sheets are returned so the researcher can switch.
 */
export type TableFile = {
  parsed: ParsedCsv;
  encoding: Encoding;
  /** Excel only: the sheet in use and every sheet in the file. */
  sheet?: string;
  sheets?: SheetOut[];
};

export const isExcelName = (name: string) => /\.xlsx$/i.test(name);
export const isTableName = (name: string) => /\.(csv|tsv|txt|xlsx)$/i.test(name);

export async function readTableFile(file: File): Promise<TableFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isExcelName(file.name)) {
    const sheets = await readXlsx(bytes);
    // The first sheet with a header and at least one row; a cover or notes sheet is skipped.
    const first = sheets.find((s) => s.rows.length > 1 && (s.rows[0]?.length ?? 0) > 1) ?? sheets.find((s) => s.rows.length > 0) ?? sheets[0];
    if (!first) throw new Error("no sheets");
    return { parsed: sheetToTable(first), encoding: "utf-8", sheet: first.name, sheets };
  }
  const { text, encoding } = decodeBytes(bytes);
  return { parsed: parseCsv(text), encoding };
}

/** The same workbook, read from another sheet. */
export function withSheet(file: TableFile, name: string): TableFile {
  const s = file.sheets?.find((x) => x.name === name);
  return s ? { ...file, parsed: sheetToTable(s), sheet: s.name } : file;
}
