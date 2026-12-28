"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { colourOf, communityHashtags, communityInfo } from "@/lib/network/exporter";
import { EXACT_LIMIT } from "@/lib/network/measures";
import { buildGraph, getNetwork, getResult, setNetwork, setResult, updateKeeping, type NetworkDataset, type NetworkResult } from "@/lib/network/session";
import { DEFAULT_VIEW, NetworkGraph, type GraphView } from "./NetworkGraph";
import { PeriodPanel } from "./PeriodPanel";

const panel = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";
const PAGE = 50;

export const slugOf = (fileName: string) => fileName.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "network";

/** Works out the measures and communities once per network, in a background worker. */
export function useNetworkResult(data: NetworkDataset | null | undefined) {
  const [res, setRes] = useState<NetworkResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!data) return;
    const cached = getResult(data);
    if (cached) return setRes(cached);
    const built = buildGraph(data);
    if (!built) return;
    setRes(null);
    const worker = new Worker(new URL("../../lib/network/analysis.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ ok: boolean; value: NetworkResult }>) => {
      if (e.data.ok) {
        setResult(data, e.data.value);
        setRes(e.data.value);
      } else setFailed(true);
      worker.terminate();
    };
    worker.onerror = () => {
      setFailed(true);
      worker.terminate();
    };
    worker.postMessage(built.graph);
    return () => worker.terminate();
  }, [data]);
  return { res, failed };
}

type SortKey = "label" | "community" | "degree" | "inDegree" | "outDegree" | "strength" | "betweenness" | "closeness" | "pagerank" | "clustering";

/** Results step: the whole network in figures, the graph, the communities, and every node's measures. */
export function NetworkResults() {
  const t = useTranslations("tools.netResults");
  const [data, setData] = useState<NetworkDataset | null | undefined>(undefined);
  useEffect(() => setData(getNetwork()), []);
  const { res, failed } = useNetworkResult(data);
  const [view, setView] = useState<GraphView>(DEFAULT_VIEW);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "degree", desc: true });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    if (!res) return [];
    const q = query.trim().toLowerCase();
    const idx = [...res.graph.nodes.keys()].filter((i) => !q || res.graph.nodes[i].label.toLowerCase().includes(q));
    const val = (i: number): number | string => {
      if (sort.key === "label") return res.graph.nodes[i].label.toLowerCase();
      if (sort.key === "community") return res.communities.of[i];
      return res.measures[i][sort.key] ?? -1;
    };
    idx.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
      return sort.desc ? -c : c;
    });
    return idx;
  }, [res, sort, query]);

  if (data === undefined) return null;
  if (!data)
    return (
      <section className={panel}>
        <h2 className={h2}>{t("noData")}</h2>
        <Link href="/tools/network/upload" className="tracked inline-flex min-h-12 items-center self-start bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white">
          {t("noDataAction")}
        </Link>
      </section>
    );
  if (failed)
    return (
      <p role="alert" className="rounded-md border border-danger px-4 py-3 text-sm text-danger">
        {t("failed")}
      </p>
    );
  if (!res)
    return (
      <section className={panel} role="status">
        <h2 className={h2}>{t("working")}</h2>
        <p className="text-sm text-dim">{t("workingHint")}</p>
      </section>
    );

  const s = res.summary;
  const directed = res.graph.directed;
  const f = (x: number | null, d = 3) => (x === null ? "–" : x.toLocaleString("en", { maximumFractionDigits: d }));
  const tiles: [string, string][] = [
    [t("sum.nodes"), f(s.nodes, 0)],
    [t("sum.ties"), f(s.ties, 0)],
    [t("sum.density"), f(s.density, 4)],
    [t(directed ? "sum.avgDegreeDirected" : "sum.avgDegree"), f(s.avgDegree, 2)],
    [t("sum.components"), f(s.components, 0)],
    [t("sum.largest"), `${f(s.largestComponent, 0)} (${Math.round((100 * s.largestComponent) / Math.max(1, s.nodes))}%)`],
    ...(s.strongComponents !== null ? ([[t("sum.strong"), f(s.strongComponents, 0)]] as [string, string][]) : []),
    ...(s.reciprocity !== null ? ([[t("sum.reciprocity"), f(s.reciprocity, 3)]] as [string, string][]) : []),
    [t("sum.avgClustering"), f(s.avgClustering, 3)],
    [t("sum.transitivity"), f(s.transitivity, 3)],
    [t("sum.diameter"), f(s.diameter, 0)],
    [t("sum.avgPath"), f(s.avgPath, 2)],
    [t("sum.communities"), f(res.communities.sizes.length, 0)],
    [t("sum.modularity"), f(res.communities.modularity, 3)],
  ];
  const info = communityInfo(res);
  const tags = communityHashtags(data, res);
  const rename = (c: number, name: string) => {
    const next = { ...data, names: { ...data.names, [c]: name } };
    updateKeeping(next);
    setData(next);
  };
  const cols: SortKey[] = ["label", "community", "degree", ...(directed ? (["inDegree", "outDegree"] as SortKey[]) : []), "strength", "betweenness", ...(s.estimated ? [] : (["closeness"] as SortKey[])), "pagerank", "clustering"];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const hasHashtags = res.graph.nodes.some((n) => n.kind === "hashtag");

  return (
    <div className="flex flex-col gap-4">
      {/* Another period is another network, whose communities the names don't belong to. */}
      {data.time && (
        <PeriodPanel
          data={data}
          onApply={(d) => {
            const next = { ...d, names: undefined };
            setNetwork(next);
            setData(next);
          }}
        />
      )}

      <section className={panel} aria-labelledby="sum-h">
        <h2 id="sum-h" className={h2}>
          {t("summaryTitle")}
        </h2>
        <p className="text-sm text-dim">{t(directed ? "directedNote" : "undirectedNote")}</p>
        <ul className="grid overflow-hidden rounded-md border border-line-2 bg-void sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map(([label, value]) => (
            <li key={label} className="-mb-px -me-px flex flex-col gap-1 border-b border-e border-line-2 px-4 py-3">
              <span className="text-xs text-mist">{label}</span>
              <span className="self-start font-display text-2xl" dir="ltr">
                {value}
              </span>
            </li>
          ))}
        </ul>
        {s.estimated && <p className="text-sm text-warn">{t("estimated", { limit: EXACT_LIMIT.toLocaleString("en") })}</p>}
        {hasHashtags && <p className="text-sm text-warn">{t("bipartiteNote")}</p>}
        {s.selfLoops > 0 && <p className="text-sm text-faint">{t("selfLoopNote", { n: s.selfLoops })}</p>}
      </section>

      <section className={panel} aria-labelledby="graph-h">
        <div className="flex flex-col gap-1">
          <h2 id="graph-h" className={h2}>
            {t("graphTitle")}
          </h2>
          <p className="text-sm text-dim">{t("graphHint")}</p>
        </div>
        <NetworkGraph data={data} res={res} view={view} setView={setView} fileSlug={slugOf(data.fileName)} />
      </section>

      <section className={panel} aria-labelledby="comm-h">
        <div className="flex flex-col gap-1">
          <h2 id="comm-h" className={h2}>
            {t("communitiesTitle")}
          </h2>
          <p className="text-sm text-dim">{t("communitiesHint", { q: res.communities.modularity.toFixed(3) })}</p>
        </div>
        <div className="overflow-x-auto rounded-md border border-line-2">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-steel font-mono text-xs text-mist">
              <tr>
                <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.community")}</th>
                <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.name")}</th>
                <th scope="col" className="px-3 py-2 text-end font-normal">{t("col.nodes")}</th>
                <th scope="col" className="px-3 py-2 text-end font-normal">{t("col.inside")}</th>
                <th scope="col" className="px-3 py-2 text-end font-normal">{t("col.outside")}</th>
                <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.top")}</th>
                {tags.size > 0 && <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.hashtags")}</th>}
              </tr>
            </thead>
            <tbody>
              {info.slice(0, 30).map((c) => (
                <tr key={c.id} className="border-t border-line-2">
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-block h-3 w-3 rounded-full" style={{ background: colourOf(c.id, true) }} aria-hidden="true" />
                      {t("communityN", { n: c.id })}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      value={data.names?.[c.id] ?? ""}
                      onChange={(e) => rename(c.id, e.target.value)}
                      maxLength={60}
                      dir="auto"
                      aria-label={t("nameFor", { n: c.id })}
                      placeholder={t("namePlaceholder")}
                      className="min-h-10 w-40 rounded-md border border-line-2 bg-void px-2 text-sm text-photon focus:border-ice focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-end" dir="ltr">
                    {c.size} <span className="text-faint">({Math.round(c.share * 100)}%)</span>
                  </td>
                  <td className="px-3 py-2 text-end" dir="ltr">{c.inside}</td>
                  <td className="px-3 py-2 text-end" dir="ltr">{c.outside}</td>
                  <td className="px-3 py-2" dir="auto">{c.top.join(" · ")}</td>
                  {tags.size > 0 && (
                    <td className="px-3 py-2" dir="auto">
                      {(tags.get(c.id) ?? []).join(" · ") || "–"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {info.length > 30 && <p className="text-sm text-faint">{t("moreCommunities", { n: info.length - 30 })}</p>}
      </section>

      <section className={panel} aria-labelledby="nodes-h">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="nodes-h" className={h2}>
              {t("nodesTitle")}
            </h2>
            <p className="text-sm text-dim">{t("nodesHint")}</p>
          </div>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
            <span>{t("search")}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              className="min-h-11 w-64 rounded-md border border-line-2 bg-void px-3 text-[15px] text-photon focus:border-ice focus:outline-none"
              dir="auto"
            />
          </label>
        </div>
        <div className="overflow-x-auto rounded-md border border-line-2">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-steel font-mono text-xs text-mist">
              <tr>
                {cols.map((c) => (
                  <th key={c} scope="col" className={`px-3 py-2 font-normal ${c === "label" || c === "community" ? "text-start" : "text-end"}`} aria-sort={sort.key === c ? (sort.desc ? "descending" : "ascending") : "none"}>
                    <button type="button" className="inline-flex min-h-8 items-center gap-1 hover:text-photon" onClick={() => setSort({ key: c, desc: sort.key === c ? !sort.desc : c !== "label" && c !== "community" })}>
                      {t(`col.${c}`)}
                      {sort.key === c && <span aria-hidden="true">{sort.desc ? "↓" : "↑"}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => {
                const m = res.measures[i];
                return (
                  <tr key={i} className="border-t border-line-2">
                    {cols.map((c) =>
                      c === "label" ? (
                        <td key={c} className="px-3 py-2" dir="auto">
                          {res.graph.nodes[i].label}
                        </td>
                      ) : c === "community" ? (
                        <td key={c} className="px-3 py-2">
                          <span className="inline-flex items-center gap-2">
                            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colourOf(res.communities.of[i], true) }} aria-hidden="true" />
                            <span dir="ltr">{res.communities.of[i]}</span>
                          </span>
                        </td>
                      ) : (
                        <td key={c} className="px-3 py-2 text-end tabular-nums" dir="ltr">
                          {c === "degree" || c === "inDegree" || c === "outDegree" ? m[c] : f(m[c] as number | null, 4)}
                        </td>
                      ),
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-mist">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="min-h-11 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
            {t("prev")}
          </button>
          <span>{t("pageOf", { page: page + 1, pages, n: rows.length })}</span>
          <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="min-h-11 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
            {t("next")}
          </button>
        </div>
      </section>

      <div>
        <Link href="/tools/network/export" className="tracked inline-flex min-h-12 items-center bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white">
          {t("toExport")}
        </Link>
      </div>
    </div>
  );
}
