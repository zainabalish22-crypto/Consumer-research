import type { Delimiter, Encoding } from "@/lib/tools/csv";
import type { SheetOut } from "@/lib/tools/xlsx";
import type { AnonCounts } from "@/lib/tools/anonymise";
import type { Sentiment } from "./normalize";

/**
 * The dataset being analysed. It lives only in this page's memory: it is never sent to a
 * server and is gone when the page is reloaded or closed. That is what "not kept after the
 * session" means here. Saving, when it comes, will be an explicit choice.
 */
export type ColumnRole = "text" | "label" | "label2" | "account" | "category" | "language" | "dialect" | "date";
export const COLUMN_ROLES: ColumnRole[] = ["text", "label", "label2", "account", "category", "language", "dialect", "date"];

export type SentimentDataset = {
  /** A new id for every table loaded (another file or another sheet). */
  id: string;
  fileName: string;
  encoding: Encoding;
  delimiter: Delimiter;
  header: string[];
  rows: string[][];
  badRows: number[];
  emptyRows: number;
  /** Which column plays each role. */
  mapping: Partial<Record<ColumnRole, string>>;
  /** The researcher's own meanings for label spellings the tool did not recognise (folded value → sentiment). */
  custom: [string, Sentiment][];
  /** The researcher's final label for disputed rows: row index → label. Used by results and export. */
  resolved: [number, Sentiment][];
  /** Number of accounts replaced with codes, when anonymising was used. */
  anonymised: number;
  /** What anonymising replaced (accounts, mentions, emails, phone numbers). */
  anon?: AnonCounts;
  /**
   * Labels suggested by Claude (the claude_label column): the models that answered, the texts
   * labelled, over the limit (skipped) and without a usable label, and the rows the researcher
   * checks blind.
   */
  auto?: { models: string[]; labelled: number; skipped: number; unlabelled: number; at: string; sample?: number[] };
  /** Excel files: the sheet in use, and all sheets so the researcher can switch. */
  sheet?: string;
  sheets?: SheetOut[];
  /** Answers coded in a study: final labels for disagreements are saved back to it. */
  study?: { id: string };
};

/** Columns the tool adds: Claude's label and the researcher's blind check. */
export const CLAUDE_COL = "claude_label";
export const CHECK_COL = "your_label";

/** How much of the blind check is done, or null before it starts. */
export function checkProgress(d: SentimentDataset): { done: number; total: number } | null {
  const sample = d.auto?.sample;
  if (!sample) return null;
  const col = d.header.indexOf(CHECK_COL);
  return { done: col < 0 ? 0 : sample.filter((i) => d.rows[i][col]).length, total: sample.length };
}

let current: SentimentDataset | null = null;

export const getDataset = () => current;
export function setDataset(d: SentimentDataset | null) {
  current = d;
}
