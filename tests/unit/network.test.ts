import { describe, expect, it } from "vitest";
import { analyse, EXACT_LIMIT } from "@/lib/network/measures";
import { louvain } from "@/lib/network/louvain";
import { ForceLayout } from "@/lib/network/layout";
import type { Graph } from "@/lib/network/graph";

// Zachary's karate club; the expected figures are NetworkX's for the same ties, unweighted.
const TIES = "0-1 0-2 0-3 0-4 0-5 0-6 0-7 0-8 0-10 0-11 0-12 0-13 0-17 0-19 0-21 0-31 1-2 1-3 1-7 1-13 1-17 1-19 1-21 1-30 2-3 2-7 2-8 2-9 2-13 2-27 2-28 2-32 3-7 3-12 3-13 4-6 4-10 5-6 5-10 5-16 6-16 8-30 8-32 8-33 9-33 13-33 14-32 14-33 15-32 15-33 18-32 18-33 19-33 20-32 20-33 22-32 22-33 23-25 23-27 23-29 23-32 23-33 24-25 24-27 24-31 25-31 26-29 26-33 27-33 28-31 28-33 29-32 29-33 30-32 30-33 31-32 31-33 32-33".split(" ").map((t) => t.split("-"));
const graph = (ids: string[], ties: string[][], directed = false): Graph => ({ directed, nodes: ids.map((id) => ({ id, label: id })), edges: ties.map(([source, target]) => ({ source, target, weight: 1 })) });
const karate = graph(Array.from({ length: 34 }, (_, i) => String(i)), TIES);

describe("network measures", () => {
  it("agree with NetworkX on the karate club", () => {
    const { measures: m, summary: s } = analyse(karate);
    expect(TIES).toHaveLength(78);
    expect(m[0].betweenness).toBeCloseTo(0.4376, 4);
    expect(m[0].closeness!).toBeCloseTo(0.569, 4);
    expect(m[0].pagerank).toBeCloseTo(0.097, 4);
    expect(m[33].pagerank).toBeCloseTo(0.1009, 4);
    expect([m[0].degree, m[33].degree]).toEqual([16, 17]);
    expect(s.density).toBeCloseTo(0.139, 4);
    expect(s.avgClustering).toBeCloseTo(0.5706, 4);
    expect(s.transitivity).toBeCloseTo(0.2557, 4);
    expect(s.avgPath!).toBeCloseTo(2.4082, 4);
    expect([s.diameter, s.components, s.estimated]).toEqual([5, 1, false]);
  });

  it("follow the direction of ties", () => {
    // a → b → c → a, and c → d. By hand: c lies between b-a, b-d and a-d, so 3 of 6 pairs.
    const { measures: m, summary: s } = analyse(graph(["a", "b", "c", "d"], [["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"]], true));
    expect(m.map((x) => [x.inDegree, x.outDegree])).toEqual([[1, 1], [1, 1], [1, 2], [1, 0]]);
    [1 / 6, 2 / 6, 3 / 6, 0].forEach((expected, i) => expect(m[i].betweenness).toBeCloseTo(expected, 10));
    expect(m.reduce((sum, x) => sum + x.pagerank, 0)).toBeCloseTo(1, 6);
    expect([s.components, s.strongComponents, s.reciprocity]).toEqual([1, 2, 0]);
  });

  it("find communities in the karate club about as good as the best known (0.42)", () => {
    const c = louvain(karate);
    expect(c.modularity).toBeGreaterThan(0.41);
    expect(c.modularity).toBeLessThan(0.421);
    expect(c.sizes.reduce((a, b) => a + b, 0)).toBe(34);
  });

  it("say when figures are estimates, and stay usable on 8,000 accounts", () => {
    let seed = 1;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const N = 8000;
    const big = graph(Array.from({ length: N }, (_, i) => `n${i}`), Array.from({ length: 30000 }, () => [`n${Math.floor(r() * N)}`, `n${Math.floor(r() ** 2 * N)}`]));
    expect(N).toBeGreaterThan(EXACT_LIMIT);
    const a = analyse(big);
    expect(a.summary.estimated).toBe(true);
    expect(a.measures.every((m) => m.closeness === null)).toBe(true);
    new ForceLayout(a.adj).finish();
  }, 60_000);
});
