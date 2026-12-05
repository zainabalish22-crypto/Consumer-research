/**
 * Network measures, computed in the browser. The definitions follow NetworkX, so a researcher
 * can check any figure in Python:
 *
 * - degree: number of tie ends at the node (a self-loop counts twice); in- and out-degree for
 *   directed networks; strength is the same with weights added.
 * - betweenness: share of shortest paths between other nodes that pass through the node
 *   (Brandes' algorithm, ties unweighted, normalised by (n-1)(n-2)).
 * - closeness: (r-1)/(sum of distances) x (r-1)/(n-1), where r is the number of nodes that can
 *   reach the node (the Wasserman–Faust correction for unconnected networks). Directed networks
 *   use distances to the node.
 * - PageRank: damping 0.85, ties weighted, dead ends spread evenly.
 * - clustering: share of a node's neighbour pairs that are tied (ties treated as undirected and
 *   unweighted).
 *
 * Over EXACT_LIMIT nodes betweenness is estimated from a random sample of starting nodes, as
 * NetworkX does with k, closeness is not calculated, and diameter and average path length come
 * from the sample. The result says which figures are estimates.
 */
import type { Graph } from "./graph";

export const EXACT_LIMIT = 5000;
const SAMPLE = 1000;

export type NodeMeasures = {
  degree: number;
  inDegree: number;
  outDegree: number;
  strength: number;
  betweenness: number;
  closeness: number | null;
  pagerank: number;
  clustering: number;
};

export type NetworkSummary = {
  nodes: number;
  ties: number;
  selfLoops: number;
  density: number;
  components: number;
  largestComponent: number;
  strongComponents: number | null;
  avgClustering: number;
  transitivity: number;
  reciprocity: number | null;
  diameter: number | null;
  avgPath: number | null;
  avgDegree: number;
  /** True when betweenness, diameter and average path length are estimates. */
  estimated: boolean;
  isolates: number;
};

export type Adjacency = {
  n: number;
  index: Map<string, number>;
  /** Directed out-neighbours (for undirected graphs, all neighbours). Self-loops left out. */
  out: number[][];
  /** Directed in-neighbours (undirected: same as out). */
  inn: number[][];
  /** Undirected view: unique neighbours, self-loops left out. */
  und: number[][];
};

export function adjacency(g: Graph): Adjacency {
  const n = g.nodes.length;
  const index = new Map(g.nodes.map((v, i) => [v.id, i] as const));
  const outS = Array.from({ length: n }, () => new Set<number>());
  const inS = Array.from({ length: n }, () => new Set<number>());
  const undS = Array.from({ length: n }, () => new Set<number>());
  for (const e of g.edges) {
    const a = index.get(e.source)!;
    const b = index.get(e.target)!;
    if (a === b) continue;
    outS[a].add(b);
    inS[b].add(a);
    undS[a].add(b);
    undS[b].add(a);
    if (!g.directed) {
      outS[b].add(a);
      inS[a].add(b);
    }
  }
  return { n, index, out: outS.map((s) => [...s]), inn: inS.map((s) => [...s]), und: undS.map((s) => [...s]) };
}

/** A small seeded random number generator, so sampled estimates are the same each time. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Neighbour lists packed into two flat arrays, for fast repeated searches. */
type Csr = { start: Int32Array; to: Int32Array };
function csr(lists: number[][]): Csr {
  const start = new Int32Array(lists.length + 1);
  for (let i = 0; i < lists.length; i++) start[i + 1] = start[i] + lists[i].length;
  const to = new Int32Array(start[lists.length]);
  for (let i = 0; i < lists.length; i++) to.set(lists[i], start[i]);
  return { start, to };
}

/** Breadth-first search; fills dist and order, returns how many nodes were reached. */
function bfs(g: Csr, s: number, dist: Int32Array, order: Int32Array) {
  dist.fill(-1);
  dist[s] = 0;
  order[0] = s;
  let tail = 1;
  for (let h = 0; h < tail; h++) {
    const v = order[h];
    const dv = dist[v] + 1;
    for (let p = g.start[v], e = g.start[v + 1]; p < e; p++) {
      const w = g.to[p];
      if (dist[w] < 0) {
        dist[w] = dv;
        order[tail++] = w;
      }
    }
  }
  return tail;
}

/** Connected components of the undirected view; returns a component id per node and sizes. */
export function components(adj: Adjacency) {
  const comp = new Int32Array(adj.n).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < adj.n; s++) {
    if (comp[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    comp[s] = id;
    stack.push(s);
    while (stack.length) {
      const v = stack.pop()!;
      size++;
      for (const w of adj.und[v])
        if (comp[w] < 0) {
          comp[w] = id;
          stack.push(w);
        }
    }
    sizes.push(size);
  }
  return { comp, sizes };
}

/** Number of strongly connected components (Tarjan, without recursion). */
function strongComponents(adj: Adjacency) {
  const n = adj.n;
  const idx = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const stack: number[] = [];
  let counter = 0;
  let count = 0;
  for (let s = 0; s < n; s++) {
    if (idx[s] >= 0) continue;
    const work: [number, number][] = [[s, 0]];
    idx[s] = low[s] = counter++;
    stack.push(s);
    onStack[s] = 1;
    while (work.length) {
      const top = work[work.length - 1];
      const [v, i] = top;
      if (i < adj.out[v].length) {
        top[1]++;
        const w = adj.out[v][i];
        if (idx[w] < 0) {
          idx[w] = low[w] = counter++;
          stack.push(w);
          onStack[w] = 1;
          work.push([w, 0]);
        } else if (onStack[w]) low[v] = Math.min(low[v], idx[w]);
      } else {
        work.pop();
        if (work.length) {
          const u = work[work.length - 1][0];
          low[u] = Math.min(low[u], low[v]);
        }
        if (low[v] === idx[v]) {
          count++;
          let w: number;
          do {
            w = stack.pop()!;
            onStack[w] = 0;
          } while (w !== v);
        }
      }
    }
  }
  return count;
}

function pagerank(g: Graph, adj: Adjacency, alpha = 0.85, maxIter = 100) {
  const n = adj.n;
  if (n === 0) return [];
  // Weighted out-ties; undirected ties go both ways. Ties with weight 0 or less are left out.
  const outW: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (const e of g.edges) {
    if (!(e.weight > 0)) continue;
    const a = adj.index.get(e.source)!;
    const b = adj.index.get(e.target)!;
    outW[a].set(b, (outW[a].get(b) ?? 0) + e.weight);
    if (!g.directed && a !== b) outW[b].set(a, (outW[b].get(a) ?? 0) + e.weight);
  }
  const totals = outW.map((m) => [...m.values()].reduce((s, w) => s + w, 0));
  let x = new Float64Array(n).fill(1 / n);
  for (let it = 0; it < maxIter; it++) {
    const next = new Float64Array(n);
    let dangling = 0;
    for (let v = 0; v < n; v++) {
      if (totals[v] === 0) dangling += x[v];
      else for (const [w, wt] of outW[v]) next[w] += (alpha * x[v] * wt) / totals[v];
    }
    const add = (alpha * dangling) / n + (1 - alpha) / n;
    let err = 0;
    for (let v = 0; v < n; v++) {
      next[v] += add;
      err += Math.abs(next[v] - x[v]);
    }
    x = next;
    if (err < n * 1e-6) break;
  }
  return [...x];
}

function clustering(adj: Adjacency) {
  const n = adj.n;
  const sets = adj.und.map((a) => new Set(a));
  const local = new Array<number>(n).fill(0);
  let triangles = 0;
  let triples = 0;
  for (let v = 0; v < n; v++) {
    const nb = adj.und[v];
    const k = nb.length;
    if (k < 2) continue;
    let links = 0;
    for (let i = 0; i < k; i++) {
      const si = sets[nb[i]];
      for (let j = i + 1; j < k; j++) if (si.has(nb[j])) links++;
    }
    local[v] = (2 * links) / (k * (k - 1));
    triangles += links;
    triples += (k * (k - 1)) / 2;
  }
  return { local, transitivity: triples ? triangles / triples : 0 };
}

export type Analysis = { measures: NodeMeasures[]; summary: NetworkSummary; adj: Adjacency; comp: Int32Array };

export function analyse(g: Graph): Analysis {
  const adj = adjacency(g);
  const n = adj.n;
  const exact = n <= EXACT_LIMIT;

  const degree = new Array<number>(n).fill(0);
  const inDegree = new Array<number>(n).fill(0);
  const outDegree = new Array<number>(n).fill(0);
  const strength = new Array<number>(n).fill(0);
  let selfLoops = 0;
  for (const e of g.edges) {
    const a = adj.index.get(e.source)!;
    const b = adj.index.get(e.target)!;
    if (a === b) selfLoops++;
    degree[a]++;
    degree[b]++;
    outDegree[a]++;
    inDegree[b]++;
    strength[a] += e.weight;
    strength[b] += e.weight;
  }

  // Betweenness (Brandes) on the directed or undirected network.
  const bc = new Float64Array(n);
  const dist = new Int32Array(n);
  const sigma = new Float64Array(n);
  const delta = new Float64Array(n);
  const order = new Int32Array(n);
  const out = csr(adj.out);
  const inn = csr(adj.inn);
  const und = csr(adj.und);
  let sources = [...Array(n).keys()];
  if (!exact) {
    const r = rng(42);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [sources[i], sources[j]] = [sources[j], sources[i]];
    }
    sources = sources.slice(0, SAMPLE);
  }
  for (const s of sources) {
    dist.fill(-1);
    sigma.fill(0);
    delta.fill(0);
    dist[s] = 0;
    sigma[s] = 1;
    order[0] = s;
    let tail = 1;
    for (let h = 0; h < tail; h++) {
      const v = order[h];
      const dv = dist[v] + 1;
      for (let p = out.start[v], e = out.start[v + 1]; p < e; p++) {
        const w = out.to[p];
        if (dist[w] < 0) {
          dist[w] = dv;
          order[tail++] = w;
        }
        if (dist[w] === dv) sigma[w] += sigma[v];
      }
    }
    // Predecessors are the in-neighbours one step closer to the source.
    for (let i = tail - 1; i > 0; i--) {
      const w = order[i];
      const dw = dist[w] - 1;
      const coeff = (1 + delta[w]) / sigma[w];
      for (let p = inn.start[w], e = inn.start[w + 1]; p < e; p++) {
        const v = inn.to[p];
        if (dist[v] === dw) delta[v] += sigma[v] * coeff;
      }
      bc[w] += delta[w];
    }
  }
  const scale = (n > 2 ? 1 / ((n - 1) * (n - 2)) : 1) * (exact ? 1 : n / sources.length);

  // Closeness (exact networks only) on distances to each node; diameter and average path length
  // on the undirected view, within components.
  const closeness: (number | null)[] = new Array(n).fill(null);
  let diameter = 0;
  let pathSum = 0;
  let pathCount = 0;
  const pathSources = exact ? [...Array(n).keys()] : sources;
  const closenessOf = (total: number, r: number) => (total > 0 && n > 1 ? ((r - 1) / total) * ((r - 1) / (n - 1)) : 0);
  for (const s of pathSources) {
    const r = bfs(und, s, dist, order);
    let total = 0;
    for (let i = 1; i < r; i++) {
      const d = dist[order[i]];
      if (d > diameter) diameter = d;
      total += d;
    }
    pathSum += total;
    pathCount += r - 1;
    if (exact && !g.directed) closeness[s] = closenessOf(total, r);
  }
  if (exact && g.directed) {
    for (let v = 0; v < n; v++) {
      const r = bfs(inn, v, dist, order);
      let total = 0;
      for (let i = 1; i < r; i++) total += dist[order[i]];
      closeness[v] = closenessOf(total, r);
    }
  }

  const pr = pagerank(g, adj);
  const cl = clustering(adj);
  const { comp, sizes } = components(adj);

  // Density and reciprocity count distinct ties between two different nodes.
  let pairs = 0;
  let mutual = 0;
  for (let v = 0; v < n; v++) {
    pairs += g.directed ? adj.out[v].length : adj.und[v].length;
    if (g.directed) {
      const outs = new Set(adj.out[v]);
      for (const w of adj.inn[v]) if (outs.has(w)) mutual++;
    }
  }
  const tiesNoLoops = g.directed ? pairs : pairs / 2;
  const possible = n > 1 ? (g.directed ? n * (n - 1) : (n * (n - 1)) / 2) : 0;

  const measures: NodeMeasures[] = Array.from({ length: n }, (_, v) => ({
    degree: degree[v],
    inDegree: inDegree[v],
    outDegree: outDegree[v],
    strength: strength[v],
    betweenness: bc[v] * scale,
    closeness: closeness[v],
    pagerank: pr[v] ?? 0,
    clustering: cl.local[v],
  }));
  const summary: NetworkSummary = {
    nodes: n,
    ties: g.edges.length,
    selfLoops,
    density: possible ? tiesNoLoops / possible : 0,
    components: sizes.length,
    largestComponent: sizes.reduce((a, b) => Math.max(a, b), 0),
    strongComponents: g.directed ? strongComponents(adj) : null,
    avgClustering: n ? cl.local.reduce((s, c) => s + c, 0) / n : 0,
    transitivity: cl.transitivity,
    reciprocity: g.directed ? (pairs ? mutual / pairs : 0) : null,
    diameter: pathCount ? diameter : null,
    avgPath: pathCount ? pathSum / pathCount : null,
    avgDegree: n ? degree.reduce((s, d) => s + d, 0) / n : 0,
    estimated: !exact,
    isolates: adj.und.filter((a, v) => a.length === 0 && degree[v] === 0).length,
  };
  return { measures, summary, adj, comp };
}
