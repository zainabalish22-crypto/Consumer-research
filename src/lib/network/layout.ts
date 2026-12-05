/**
 * Force-directed layout in the spirit of ForceAtlas2 (Jacomy et al., 2014): nodes push each
 * other apart in proportion to their degree, ties pull their ends together, and a
 * gravity that grows with distance keeps separate components close. Repulsion uses a Barnes–Hut quadtree, so large
 * networks lay out in seconds. Starting positions are seeded, so a file always gives the same
 * picture. The layout runs in steps so the page can show it settling.
 */
import type { Adjacency } from "./measures.ts";
import { rng } from "./measures.ts";

export type Layout = { x: Float64Array; y: Float64Array };

type Quad = {
  x0: number;
  y0: number;
  size: number;
  mass: number;
  cx: number;
  cy: number;
  body: number;
  kids: (Quad | null)[] | null;
};

const newQuad = (x0: number, y0: number, size: number): Quad => ({ x0, y0, size, mass: 0, cx: 0, cy: 0, body: -1, kids: null });

function insert(q: Quad, i: number, x: Float64Array, y: Float64Array, m: Float64Array, depth = 0) {
  if (q.mass === 0 && q.kids === null) {
    q.body = i;
    q.mass = m[i];
    q.cx = x[i];
    q.cy = y[i];
    return;
  }
  if (q.kids === null) {
    q.kids = [null, null, null, null];
    const b = q.body;
    q.body = -1;
    if (depth < 40) place(q, b, x, y, m, depth);
  }
  q.cx = (q.cx * q.mass + x[i] * m[i]) / (q.mass + m[i]);
  q.cy = (q.cy * q.mass + y[i] * m[i]) / (q.mass + m[i]);
  q.mass += m[i];
  if (depth < 40) place(q, i, x, y, m, depth);
}

function place(q: Quad, i: number, x: Float64Array, y: Float64Array, m: Float64Array, depth: number) {
  const h = q.size / 2;
  const right = x[i] >= q.x0 + h ? 1 : 0;
  const down = y[i] >= q.y0 + h ? 1 : 0;
  const k = right + 2 * down;
  if (!q.kids![k]) q.kids![k] = newQuad(q.x0 + right * h, q.y0 + down * h, h);
  insert(q.kids![k]!, i, x, y, m, depth + 1);
}

export class ForceLayout {
  readonly x: Float64Array;
  readonly y: Float64Array;
  private fx: Float64Array;
  private fy: Float64Array;
  private mass: Float64Array;
  private edges: [number, number][];
  private adj: Adjacency;
  private step = 0;
  private temp: number;
  readonly total: number;

  constructor(
    adj: Adjacency,
    seed = 7,
  ) {
    this.adj = adj;
    const n = adj.n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.fx = new Float64Array(n);
    this.fy = new Float64Array(n);
    this.mass = new Float64Array(n);
    const r = rng(seed);
    const spread = Math.sqrt(n) * 10;
    for (let i = 0; i < n; i++) {
      this.x[i] = (r() - 0.5) * spread;
      this.y[i] = (r() - 0.5) * spread;
      this.mass[i] = adj.und[i].length + 1;
    }
    this.edges = [];
    for (let i = 0; i < n; i++) for (const j of adj.und[i]) if (i < j) this.edges.push([i, j]);
    this.total = n > 20000 ? 120 : n > 3000 ? 200 : 350;
    this.temp = spread / 4;
  }

  get done() {
    return this.step >= this.total;
  }
  get progress() {
    return Math.min(1, this.step / this.total);
  }

  /** Runs up to `iterations` steps; returns true when the layout has finished. */
  run(iterations: number) {
    const { x, y, fx, fy, mass } = this;
    const n = this.adj.n;
    const kr = 10;
    const kg = 1;
    const theta2 = 1.2 * 1.2;
    for (let it = 0; it < iterations && !this.done; it++) {
      fx.fill(0);
      fy.fill(0);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        if (x[i] < minX) minX = x[i];
        if (y[i] < minY) minY = y[i];
        if (x[i] > maxX) maxX = x[i];
        if (y[i] > maxY) maxY = y[i];
      }
      const root = newQuad(minX - 1, minY - 1, Math.max(maxX - minX, maxY - minY) + 2);
      for (let i = 0; i < n; i++) insert(root, i, x, y, mass);
      // Repulsion: F = kr * m_i * m_j / d.
      const stack: Quad[] = [];
      for (let i = 0; i < n; i++) {
        stack.length = 0;
        stack.push(root);
        while (stack.length) {
          const q = stack.pop()!;
          if (q.mass === 0 || q.body === i) continue;
          const dx = x[i] - q.cx;
          const dy = y[i] - q.cy;
          const d2 = dx * dx + dy * dy + 0.01;
          if (q.kids === null || (q.size * q.size) / d2 < theta2) {
            const f = (kr * mass[i] * q.mass) / d2;
            fx[i] += dx * f;
            fy[i] += dy * f;
          } else for (const k of q.kids) if (k) stack.push(k);
        }
      }
      // Attraction along ties: F = d.
      for (const [a, b] of this.edges) {
        const dx = x[a] - x[b];
        const dy = y[a] - y[b];
        fx[a] -= dx;
        fy[a] -= dy;
        fx[b] += dx;
        fy[b] += dy;
      }
      // "Strong" gravity towards the centre, growing with distance (F = kg * m * d), so separate
      // components and lone nodes stay near the main network instead of drifting away.
      for (let i = 0; i < n; i++) {
        fx[i] -= kg * mass[i] * x[i];
        fy[i] -= kg * mass[i] * y[i];
      }
      // Move, limited by a cooling temperature.
      for (let i = 0; i < n; i++) {
        const f = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]);
        if (f === 0) continue;
        const stepLen = Math.min(f / mass[i], this.temp);
        x[i] += (fx[i] / f) * stepLen;
        y[i] += (fy[i] / f) * stepLen;
      }
      this.temp = Math.max(this.temp * 0.97, 0.5);
      this.step++;
    }
    return this.done;
  }

  /** Runs the whole layout at once (for exports made without the results page). */
  finish() {
    while (!this.done) this.run(20);
    return { x: this.x, y: this.y } as Layout;
  }
}
