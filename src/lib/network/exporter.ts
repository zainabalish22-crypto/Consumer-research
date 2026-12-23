/**
 * The network tool's exports, built as plain data so they can be tested without a browser:
 * tables for Excel and CSV (column names in English, to match analysis software), a GEXF file
 * for Gephi, and the graph drawn as SVG. Colours follow the platform's chart palette: eight
 * community colours in a fixed order, and grey for every smaller community.
 */
import type { NetworkDataset, NetworkResult } from "./session";
import { hashtagsIn, normAccount } from "./posts";
import { rowsInPeriod } from "./time";
import type { Cell } from "@/lib/tools/xlsx";

/** Community colours, light surface (exports) and dark surface (the page). */
export const COMMUNITY_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const COMMUNITY_DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
export const OTHER_LIGHT = "#9a9a9a";
export const OTHER_DARK = "#6b6b6b";
export const colourOf = (community: number, dark: boolean) =>
  community >= 1 && community <= 8 ? (dark ? COMMUNITY_DARK : COMMUNITY_LIGHT)[community - 1] : dark ? OTHER_DARK : OTHER_LIGHT;

export const SIZE_BY = ["degree", "betweenness", "closeness", "pagerank"] as const;
export type SizeBy = (typeof SIZE_BY)[number];

const r6 = (x: number | null) => (x === null ? "" : Math.round(x * 1e6) / 1e6);

export function nodeRows(res: NetworkResult): Cell[][] {
  const g = res.graph;
  const hasKind = g.nodes.some((n) => n.kind === "hashtag");
  const header = ["id", "label", ...(hasKind ? ["type"] : []), "community", "component", "degree", ...(g.directed ? ["in_degree", "out_degree"] : []), "weighted_degree", "betweenness", "closeness", "pagerank", "clustering"];
  const rows: Cell[][] = [header];
  g.nodes.forEach((n, i) => {
    const m = res.measures[i];
    rows.push([
      n.id,
      n.label,
      ...(hasKind ? [n.kind ?? "account"] : []),
      res.communities.of[i],
      res.comp[i] + 1,
      m.degree,
      ...(g.directed ? [m.inDegree, m.outDegree] : []),
      r6(m.strength),
      r6(m.betweenness),
      r6(m.closeness),
      r6(m.pagerank),
      r6(m.clustering),
    ]);
  });
  return rows;
}

export function edgeRows(res: NetworkResult): Cell[][] {
  const idx = res.adj.index;
  const c = res.communities.of;
  const rows: Cell[][] = [["source", "target", "weight", "source_community", "target_community", "same_community"]];
  for (const e of res.graph.edges) {
    const a = c[idx.get(e.source)!];
    const b = c[idx.get(e.target)!];
    rows.push([e.source, e.target, e.weight, a, b, a === b ? "yes" : "no"]);
  }
  return rows;
}

export type CommunityInfo = { id: number; size: number; share: number; inside: number; outside: number; top: string[] };

/** Each community with its size, ties inside and to other communities, and its best-connected nodes. */
export function communityInfo(res: NetworkResult, topN = 5): CommunityInfo[] {
  const { of, sizes } = res.communities;
  const idx = res.adj.index;
  const info = sizes.map((size, i) => ({ id: i + 1, size, share: size / Math.max(1, res.graph.nodes.length), inside: 0, outside: 0, top: [] as string[] }));
  for (const e of res.graph.edges) {
    const a = of[idx.get(e.source)!];
    const b = of[idx.get(e.target)!];
    if (a === b) info[a - 1].inside++;
    else {
      info[a - 1].outside++;
      info[b - 1].outside++;
    }
  }
  const byComm = new Map<number, number[]>();
  of.forEach((c, i) => {
    if (!byComm.has(c)) byComm.set(c, []);
    byComm.get(c)!.push(i);
  });
  for (const [c, members] of byComm) {
    members.sort((x, y) => res.measures[y].degree - res.measures[x].degree);
    info[c - 1].top = members.slice(0, topN).map((i) => res.graph.nodes[i].label);
  }
  return info;
}

/**
 * The hashtags each community's accounts use most, from the posts the network was built from:
 * each post counts towards its author's community. Only for posts tables with a text column.
 */
export function communityHashtags(d: NetworkDataset, res: NetworkResult, topN = 5): Map<number, string[]> {
  const out = new Map<number, string[]>();
  if (d.kind !== "table" || d.preset !== "posts" || !d.posts?.mapping.author || !d.posts.mapping.text) return out;
  const iA = d.header.indexOf(d.posts.mapping.author);
  const iT = d.header.indexOf(d.posts.mapping.text);
  const rows = d.time ? rowsInPeriod(d.header, d.rows, d.time.column, d.time.from, d.time.to) : d.rows;
  const counts = new Map<number, Map<string, { label: string; n: number }>>();
  for (const r of rows) {
    const i = res.adj.index.get(normAccount(r[iA] ?? ""));
    if (i === undefined) continue;
    const c = res.communities.of[i];
    if (!counts.has(c)) counts.set(c, new Map());
    const m = counts.get(c)!;
    for (const h of hashtagsIn(r[iT] ?? "")) {
      const k = h.toLowerCase();
      const prev = m.get(k);
      if (prev) prev.n++;
      else m.set(k, { label: h, n: 1 });
    }
  }
  for (const [c, m] of counts) out.set(c, [...m.values()].sort((a, b) => b.n - a.n).slice(0, topN).map((x) => `#${x.label}`));
  return out;
}

export function communityRows(res: NetworkResult, d?: NetworkDataset): Cell[][] {
  const tags = d ? communityHashtags(d, res) : new Map<number, string[]>();
  return [
    ["community", "name", "nodes", "share_of_nodes", "ties_inside", "ties_to_other_communities", "best_connected_nodes", "top_hashtags"],
    ...communityInfo(res).map((c) => [c.id, d?.names?.[c.id]?.trim() ?? "", c.size, r6(c.share), c.inside, c.outside, c.top.join(", "), (tags.get(c.id) ?? []).join(", ")]),
  ];
}

export function summaryRows(res: NetworkResult): Cell[][] {
  const s = res.summary;
  const rows: Cell[][] = [["measure", "value"]];
  rows.push(["directed", res.graph.directed ? "yes" : "no"], ["nodes", s.nodes], ["ties", s.ties], ["self_loops", s.selfLoops], ["isolated_nodes", s.isolates]);
  rows.push(["density", r6(s.density)], ["average_degree", r6(s.avgDegree)], ["components", s.components], ["largest_component_nodes", s.largestComponent]);
  if (s.strongComponents !== null) rows.push(["strongly_connected_components", s.strongComponents]);
  if (s.reciprocity !== null) rows.push(["reciprocity", r6(s.reciprocity)]);
  rows.push(["average_clustering", r6(s.avgClustering)], ["transitivity", r6(s.transitivity)]);
  rows.push(["diameter", s.diameter ?? ""], ["average_path_length", r6(s.avgPath)]);
  rows.push(["communities", res.communities.sizes.length], ["modularity", r6(res.communities.modularity)]);
  rows.push(["estimated", s.estimated ? "yes: betweenness, diameter and average path length from 1,000 sampled nodes; closeness not calculated" : "no"]);
  return rows;
}

/* ------------------------------------------------------------------ drawing */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function sizeValues(res: NetworkResult, by: SizeBy): number[] {
  return res.measures.map((m) => (by === "degree" ? m.degree : by === "betweenness" ? m.betweenness : by === "closeness" ? (m.closeness ?? 0) : m.pagerank));
}

/** Radius per node: 3 to 16 px by the square root of the chosen measure. */
export function radii(res: NetworkResult, by: SizeBy, min = 3, max = 16): number[] {
  const v = sizeValues(res, by);
  const top = v.reduce((a, b) => Math.max(a, b), 0);
  return v.map((x) => (top > 0 ? min + (max - min) * Math.sqrt(Math.max(0, x) / top) : min));
}

export type Drawing = { x: ArrayLike<number>; y: ArrayLike<number>; sizeBy: SizeBy; labels: number; visible?: (i: number) => boolean };

/**
 * The graph as a standalone SVG on a white background, for theses and slides. Labels are shown
 * for the `labels` largest nodes. Arabic labels are drawn right to left by the viewer.
 */
export function graphSvg(res: NetworkResult, d: Drawing, width = 1600, height = 1200, legend: { title: string; other: string; community: (n: number) => string }): string {
  const n = res.graph.nodes.length;
  const show = d.visible ?? (() => true);
  const rad = radii(res, d.sizeBy);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!show(i)) continue;
    minX = Math.min(minX, d.x[i]);
    maxX = Math.max(maxX, d.x[i]);
    minY = Math.min(minY, d.y[i]);
    maxY = Math.max(maxY, d.y[i]);
  }
  const pad = 60;
  const legendW = 220;
  const w = width - legendW - 2 * pad;
  const h = height - 2 * pad;
  const k = Math.min(w / Math.max(1, maxX - minX), h / Math.max(1, maxY - minY));
  const px = (i: number) => pad + (d.x[i] - minX) * k + (w - (maxX - minX) * k) / 2;
  const py = (i: number) => pad + (d.y[i] - minY) * k + (h - (maxY - minY) * k) / 2;
  const idx = res.adj.index;
  const comm = res.communities.of;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, 'Noto Sans Arabic', 'Segoe UI', sans-serif">`);
  out.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  out.push(`<g stroke="#b9bcc2" stroke-opacity="0.55" fill="none">`);
  const maxW = res.graph.edges.reduce((a, e) => Math.max(a, e.weight), 1);
  for (const e of res.graph.edges) {
    const a = idx.get(e.source)!;
    const b = idx.get(e.target)!;
    if (a === b || !show(a) || !show(b)) continue;
    const sw = 0.6 + 1.6 * Math.sqrt(Math.max(0, e.weight) / maxW);
    out.push(`<line x1="${px(a).toFixed(1)}" y1="${py(a).toFixed(1)}" x2="${px(b).toFixed(1)}" y2="${py(b).toFixed(1)}" stroke-width="${sw.toFixed(2)}"/>`);
  }
  out.push(`</g><g stroke="#ffffff" stroke-width="1.5">`);
  const order = [...Array(n).keys()].filter(show).sort((p, q) => rad[p] - rad[q]);
  for (const i of order) out.push(`<circle cx="${px(i).toFixed(1)}" cy="${py(i).toFixed(1)}" r="${rad[i].toFixed(1)}" fill="${colourOf(comm[i], false)}"><title>${esc(res.graph.nodes[i].label)}</title></circle>`);
  out.push(`</g><g font-size="13" fill="#1f2328" stroke="#ffffff" stroke-width="3" paint-order="stroke">`);
  for (const i of order.slice(-d.labels)) out.push(`<text x="${(px(i) + rad[i] + 3).toFixed(1)}" y="${(py(i) + 4).toFixed(1)}">${esc(res.graph.nodes[i].label)}</text>`);
  out.push(`</g>`);
  // Legend.
  const lx = width - legendW;
  out.push(`<g font-size="14" fill="#1f2328"><text x="${lx}" y="${pad}" font-weight="bold">${esc(legend.title)}</text>`);
  const count = res.communities.sizes.length;
  for (let c = 1; c <= Math.min(8, count); c++) {
    const y = pad + 12 + c * 24;
    out.push(`<circle cx="${lx + 7}" cy="${y - 5}" r="7" fill="${colourOf(c, false)}"/><text x="${lx + 22}" y="${y}">${esc(legend.community(c))}</text>`);
  }
  if (count > 8) {
    const y = pad + 12 + 9 * 24;
    out.push(`<circle cx="${lx + 7}" cy="${y - 5}" r="7" fill="${OTHER_LIGHT}"/><text x="${lx + 22}" y="${y}">${esc(legend.other)}</text>`);
  }
  out.push(`</g></svg>`);
  return out.join("");
}

/** GEXF 1.3 with measures, community and the layout's positions and colours, for Gephi. */
export function gexf(res: NetworkResult, x: ArrayLike<number> | null, y: ArrayLike<number> | null): string {
  const g = res.graph;
  const rad = radii(res, "degree", 4, 24);
  const attrs: [string, string][] = [
    ["community", "integer"],
    ["degree", "integer"],
    ["weighted_degree", "double"],
    ["betweenness", "double"],
    ["closeness", "double"],
    ["pagerank", "double"],
    ["clustering", "double"],
    ["type", "string"],
  ];
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<gexf xmlns="http://gexf.net/1.3" xmlns:viz="http://gexf.net/1.3/viz" version="1.3">');
  out.push(`<meta><creator>Asdaa Lab</creator></meta>`);
  out.push(`<graph defaultedgetype="${g.directed ? "directed" : "undirected"}">`);
  out.push(`<attributes class="node">${attrs.map(([t, ty], i) => `<attribute id="${i}" title="${t}" type="${ty}"/>`).join("")}</attributes>`);
  out.push("<nodes>");
  g.nodes.forEach((n, i) => {
    const m = res.measures[i];
    const vals = [res.communities.of[i], m.degree, m.strength, m.betweenness, m.closeness ?? "", m.pagerank, m.clustering, n.kind ?? "account"];
    const hex = colourOf(res.communities.of[i], false);
    const [rr, gg, bb] = [1, 3, 5].map((p) => parseInt(hex.slice(p, p + 2), 16));
    const pos = x && y ? `<viz:position x="${x[i].toFixed(2)}" y="${(-y[i]).toFixed(2)}" z="0"/>` : "";
    out.push(
      `<node id="${esc(n.id)}" label="${esc(n.label)}"><attvalues>${vals.map((v, j) => (v === "" ? "" : `<attvalue for="${j}" value="${esc(String(v))}"/>`)).join("")}</attvalues><viz:color r="${rr}" g="${gg}" b="${bb}"/>${pos}<viz:size value="${rad[i].toFixed(1)}"/></node>`,
    );
  });
  out.push("</nodes><edges>");
  g.edges.forEach((e, i) => out.push(`<edge id="${i}" source="${esc(e.source)}" target="${esc(e.target)}" weight="${e.weight}"/>`));
  out.push("</edges></graph></gexf>");
  return out.join("\n");
}
