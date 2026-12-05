import { analyse } from "../src/lib/network/measures.ts";
import { louvain } from "../src/lib/network/louvain.ts";
import { ForceLayout } from "../src/lib/network/layout.ts";
const E = "0-1 0-2 0-3 0-4 0-5 0-6 0-7 0-8 0-10 0-11 0-12 0-13 0-17 0-19 0-21 0-31 1-2 1-3 1-7 1-13 1-17 1-19 1-21 1-30 2-3 2-7 2-8 2-9 2-13 2-27 2-28 2-32 3-7 3-12 3-13 4-6 4-10 5-6 5-10 5-16 6-16 8-30 8-32 8-33 9-33 13-33 14-32 14-33 15-32 15-33 18-32 18-33 19-33 20-32 20-33 22-32 22-33 23-25 23-27 23-29 23-32 23-33 24-25 24-27 24-31 25-31 26-29 26-33 27-33 28-31 28-33 29-32 29-33 30-32 30-33 31-32 31-33 32-33".split(" ").map((p) => p.split("-"));
const g = { directed: false, nodes: Array.from({ length: 34 }, (_, i) => ({ id: String(i), label: String(i) })), edges: E.map(([a, b]) => ({ source: a, target: b, weight: 1 })) };
const t0 = performance.now();
const a = analyse(g);
const m = a.measures[0];
console.log("bc0", m.betweenness.toFixed(4), "expect 0.4376");
console.log("cl0", m.closeness!.toFixed(4), "expect 0.5690");
console.log("pr0", m.pagerank.toFixed(4), "expect 0.0970");
console.log("pr33", a.measures[33].pagerank.toFixed(4), "expect 0.1009");
console.log("summary", JSON.stringify(a.summary));
console.log("expect density 0.1390 avgClust 0.5706 trans 0.2557 diam 5 avgPath 2.4082");
const c = louvain(g);
console.log("louvain", c.sizes, c.modularity.toFixed(4), "expect ~0.42-0.44");
// Directed check: a 3-cycle plus one tail.
const d = analyse({ directed: true, nodes: ["a","b","c","d"].map((id) => ({ id, label: id })), edges: [["a","b"],["b","c"],["c","a"],["c","d"]].map(([s,t]) => ({ source: s, target: t, weight: 1 })) });
console.log("directed", JSON.stringify(d.summary), d.measures.map((x) => [x.inDegree, x.outDegree, x.betweenness.toFixed(3), x.closeness?.toFixed(3), x.pagerank.toFixed(3)]));
console.log("ms", (performance.now() - t0).toFixed(1));
// Big random graph speed.
const N = 8000, M = 30000; let s = 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const big = { directed: false, nodes: Array.from({ length: N }, (_, i) => ({ id: "n" + i, label: "n" + i })), edges: Array.from({ length: M }, () => ({ source: "n" + Math.floor(r() * N), target: "n" + Math.floor(Math.pow(r(), 2) * N), weight: 1 })) };
let t = performance.now(); const ba = analyse(big); console.log("big analyse ms", (performance.now() - t).toFixed(0), ba.summary.estimated, ba.summary.diameter);
t = performance.now(); const bl = louvain(big); console.log("big louvain ms", (performance.now() - t).toFixed(0), bl.sizes.length, bl.modularity.toFixed(3));
t = performance.now(); new ForceLayout(ba.adj).finish(); console.log("big layout ms", (performance.now() - t).toFixed(0));
{ const N = 5000, M = 20000; let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const g5 = { directed: true, nodes: Array.from({ length: N }, (_, i) => ({ id: "n" + i, label: "n" + i })), edges: Array.from({ length: M }, () => ({ source: "n" + Math.floor(r() * N), target: "n" + Math.floor(Math.pow(r(), 2) * N), weight: 1 })) };
const t = performance.now(); analyse(g5); console.log("5000 exact directed ms", (performance.now() - t).toFixed(0)); }
