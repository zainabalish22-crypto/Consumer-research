/// <reference lib="webworker" />
/**
 * Works out the measures and communities away from the page, so large networks do not freeze
 * it. Runs on the researcher's device like the rest of the tool.
 */
import type { Graph } from "./graph.ts";
import { analyse } from "./measures.ts";
import { louvain } from "./louvain.ts";

self.onmessage = (e: MessageEvent<Graph>) => {
  try {
    const g = e.data;
    const a = analyse(g);
    const communities = louvain(g);
    (self as unknown as Worker).postMessage({ ok: true, value: { ...a, communities, graph: g } });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String(err) });
  }
};
