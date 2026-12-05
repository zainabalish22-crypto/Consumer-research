/**
 * Communities by the Louvain method (Blondel et al., 2008), resolution 1.
 *
 * Ties are treated as undirected (a directed tie A→B and B→A add their weights), weights are
 * used, and ties with weight 0 or less are left out. Nodes are visited in a seeded random
 * order, so the same file always gives the same communities. Communities are numbered by size,
 * 1 being the largest.
 */
import type { Graph } from "./graph";
import { rng } from "./measures.ts";

type WGraph = { n: number; nbrs: Map<number, number>[]; self: number[] };

function fromGraph(g: Graph, index: Map<string, number>): WGraph {
  const n = g.nodes.length;
  const nbrs = Array.from({ length: n }, () => new Map<number, number>());
  const self = new Array<number>(n).fill(0);
  for (const e of g.edges) {
    if (!(e.weight > 0)) continue;
    const a = index.get(e.source)!;
    const b = index.get(e.target)!;
    if (a === b) self[a] += e.weight;
    else {
      nbrs[a].set(b, (nbrs[a].get(b) ?? 0) + e.weight);
      nbrs[b].set(a, (nbrs[b].get(a) ?? 0) + e.weight);
    }
  }
  return { n, nbrs, self };
}

/** Degree of each node: neighbour weights plus twice the self-loop. */
const degreesOf = (g: WGraph) => g.nbrs.map((m, i) => [...m.values()].reduce((s, w) => s + w, 0) + 2 * g.self[i]);

function oneLevel(g: WGraph, random: () => number): { comm: number[]; moved: boolean } {
  const k = degreesOf(g);
  const m2 = k.reduce((s, x) => s + x, 0);
  const comm = [...Array(g.n).keys()];
  const tot = [...k];
  if (m2 === 0) return { comm, moved: false };
  const order = [...Array(g.n).keys()];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let movedAny = false;
  let improved = true;
  for (let pass = 0; improved && pass < 100; pass++) {
    improved = false;
    for (const v of order) {
      const own = comm[v];
      // Weight from v to each neighbouring community.
      const links = new Map<number, number>();
      for (const [w, wt] of g.nbrs[v]) links.set(comm[w], (links.get(comm[w]) ?? 0) + wt);
      tot[own] -= k[v];
      let best = own;
      let bestGain = (links.get(own) ?? 0) - (tot[own] * k[v]) / m2;
      for (const [c, wt] of links) {
        const gain = wt - (tot[c] * k[v]) / m2;
        if (gain > bestGain + 1e-12) {
          bestGain = gain;
          best = c;
        }
      }
      tot[best] += k[v];
      if (best !== own) {
        comm[v] = best;
        improved = true;
        movedAny = true;
      }
    }
  }
  return { comm, moved: movedAny };
}

function aggregate(g: WGraph, comm: number[]): { graph: WGraph; map: number[] } {
  const ids = new Map<number, number>();
  const map = comm.map((c) => {
    if (!ids.has(c)) ids.set(c, ids.size);
    return ids.get(c)!;
  });
  const n = ids.size;
  const nbrs = Array.from({ length: n }, () => new Map<number, number>());
  const self = new Array<number>(n).fill(0);
  for (let v = 0; v < g.n; v++) {
    const a = map[v];
    self[a] += g.self[v];
    for (const [w, wt] of g.nbrs[v]) {
      const b = map[w];
      if (a === b) self[a] += wt / 2; // each inside tie is seen from both ends
      else nbrs[a].set(b, (nbrs[a].get(b) ?? 0) + wt);
    }
  }
  return { graph: { n, nbrs, self }, map };
}

/** Modularity of a partition on the undirected, weighted network. */
function modularity(g: WGraph, comm: number[]) {
  const k = degreesOf(g);
  const m2 = k.reduce((s, x) => s + x, 0);
  if (m2 === 0) return 0;
  const inside = new Map<number, number>();
  const tot = new Map<number, number>();
  for (let v = 0; v < g.n; v++) {
    const c = comm[v];
    tot.set(c, (tot.get(c) ?? 0) + k[v]);
    let w = 2 * g.self[v];
    for (const [u, wt] of g.nbrs[v]) if (comm[u] === c) w += wt;
    inside.set(c, (inside.get(c) ?? 0) + w);
  }
  let q = 0;
  for (const [c, t] of tot) q += (inside.get(c) ?? 0) / m2 - (t / m2) ** 2;
  return q;
}

export type Communities = {
  /** Community number per node (1 = largest), in the order of graph.nodes. */
  of: number[];
  sizes: number[];
  modularity: number;
};

export function louvain(g: Graph, seed = 1): Communities {
  const index = new Map(g.nodes.map((v, i) => [v.id, i] as const));
  const base = fromGraph(g, index);
  const random = rng(seed);
  let current = base;
  let membership = [...Array(base.n).keys()];
  for (let level = 0; level < 50; level++) {
    const { comm, moved } = oneLevel(current, random);
    if (!moved) break;
    const { graph, map } = aggregate(current, comm);
    membership = membership.map((c) => map[c]);
    if (graph.n === current.n) break;
    current = graph;
  }
  // Number communities by size, largest first; ties broken by first appearance.
  const counts = new Map<number, number>();
  for (const c of membership) counts.set(c, (counts.get(c) ?? 0) + 1);
  const firstSeen = new Map<number, number>();
  membership.forEach((c, i) => {
    if (!firstSeen.has(c)) firstSeen.set(c, i);
  });
  const ranked = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || firstSeen.get(a)! - firstSeen.get(b)!);
  const rank = new Map(ranked.map((c, i) => [c, i + 1] as const));
  const of = membership.map((c) => rank.get(c)!);
  return { of, sizes: ranked.map((c) => counts.get(c)!), modularity: modularity(base, membership) };
}
