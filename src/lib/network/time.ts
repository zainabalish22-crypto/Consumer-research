/**
 * Dates on rows, for looking at a network over a period. A date cell is read as a day
 * (YYYY-MM-DD) from the forms export tools write: year-first dates with or without a time, and
 * Unix timestamps in seconds or milliseconds (4CAT's "timestamp" column). As in the sentiment
 * tool, 03/04/2026 is not read: it means different days in different countries.
 */
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function readDay(raw: string | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]|$)/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  if (/^\d{10}(\.\d+)?$/.test(s)) return iso(new Date(Number(s) * 1000));
  if (/^\d{13}$/.test(s)) return iso(new Date(Number(s)));
  return null;
}

function valid(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** The distinct days in a column, in order, and how many rows had no readable date. */
export function daysIn(header: string[], rows: string[][], column: string) {
  const i = header.indexOf(column);
  const set = new Set<string>();
  let unread = 0;
  for (const r of rows) {
    const d = readDay(r[i]);
    if (d) set.add(d);
    else unread++;
  }
  return { days: [...set].sort(), unread };
}

/** Rows within the period (inclusive); rows without a readable date are left out when a period is set. */
export function rowsInPeriod(header: string[], rows: string[][], column: string, from?: string, to?: string) {
  if (!from && !to) return rows;
  const i = header.indexOf(column);
  return rows.filter((r) => {
    const d = readDay(r[i]);
    return !!d && (!from || d >= from) && (!to || d <= to);
  });
}

export const DATE_NAMES = ["date", "time", "timestamp", "created_at", "created", "published", "posted", "datetime", "التاريخ", "الوقت"];
