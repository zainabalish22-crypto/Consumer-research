import type { Delimiter, Encoding } from "@/lib/tools/csv";
import type { SheetOut } from "@/lib/tools/xlsx";
import type { AnonCounts } from "@/lib/tools/anonymise";
import type { PresetId } from "./presets";
import { graphFromTable, type BuildReport, type Graph } from "./graph";
import { graphFromPosts, type PostKind, type PostMapping, type PostsReport } from "./posts";
import type { Analysis } from "./measures";
import type { Communities } from "./louvain";
import { rowsInPeriod } from "./time";

/**
 * The network being analysed. Like the sentiment dataset it lives only in this page's memory;
 * it is never sent to a server and is gone when the page is reloaded or closed.
 */
export type NetworkDataset = {
  fileName: string;
  preset: PresetId;
  kind: "table" | "xml";
  /** Table files: how the text was read, and the cells. */
  encoding?: Encoding;
  delimiter?: Delimiter;
  /** Excel files: the sheet in use, and all sheets so the researcher can switch. */
  sheet?: string;
  sheets?: SheetOut[];
  header: string[];
  rows: string[][];
  badRows: number[];
  emptyRows: number;
  /** Table files: which column is the source, target and weight. */
  mapping: { source?: string; target?: string; weight?: string };
  /** Table files: whether each tie has a direction. */
  directed: boolean;
  /** Posts tables: the columns, and which network to build. */
  posts?: { mapping: PostMapping; kind: PostKind };
  /** GEXF and GraphML files: the graph read from the file, with its own report. */
  xml?: { graph: Graph; report: BuildReport };
  /** Table files: a date column, and the period to look at (days, inclusive). */
  time?: { column: string; from?: string; to?: string };
  /** The researcher's own names for communities (community number → name). */
  names?: Record<number, string>;
  /** What anonymising replaced, when it was used (table files). */
  anon?: AnonCounts;
};

export type Built = { graph: Graph; report?: BuildReport; posts?: PostsReport };

/** The graph the current choices give, or null when the columns are not set yet. */
export function buildGraph(d: NetworkDataset): Built | null {
  if (d.kind === "xml") return d.xml ? { graph: d.xml.graph, report: d.xml.report } : null;
  const rows = d.time ? rowsInPeriod(d.header, d.rows, d.time.column, d.time.from, d.time.to) : d.rows;
  if (d.preset === "posts") {
    if (!d.posts?.mapping.author) return null;
    if (d.posts.kind === "replies" ? !d.posts.mapping.replyTo : !d.posts.mapping.text) return null;
    const r = graphFromPosts(d.header, rows, d.posts.mapping, d.posts.kind);
    return { graph: r.graph, posts: r.report };
  }
  const { source, target } = d.mapping;
  if (!source || !target || source === target) return null;
  const r = graphFromTable(d.header, rows, d.mapping, d.directed);
  return { graph: r.graph, report: r.report };
}

export type NetworkResult = Analysis & { communities: Communities; graph: Graph };

let current: NetworkDataset | null = null;
let result: { for: NetworkDataset; value: NetworkResult } | null = null;
let positions: { for: NetworkDataset; x: Float64Array; y: Float64Array } | null = null;

export const getNetwork = () => current;
export function setNetwork(d: NetworkDataset | null) {
  current = d;
  result = null;
  positions = null;
}

/** A change that leaves the graph as it is (such as community names): keeps the measures and layout. */
export function updateKeeping(d: NetworkDataset) {
  const prev = current;
  current = d;
  if (result && result.for === prev) result = { for: d, value: result.value };
  if (positions && positions.for === prev) positions = { ...positions, for: d };
}

/** The measures and communities for the current network, once worked out. */
export const getResult = (d: NetworkDataset) => (result?.for === d ? result.value : null);
export function setResult(d: NetworkDataset, value: NetworkResult) {
  result = { for: d, value };
}

/** Node positions from the graph on the results page, reused for the exported pictures. */
export const getPositions = (d: NetworkDataset) => (positions?.for === d ? positions : null);
export function setPositions(d: NetworkDataset, x: Float64Array, y: Float64Array) {
  positions = { for: d, x, y };
}
