"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { communityHashtags, communityInfo, communityRows, edgeRows, gexf, graphSvg, nodeRows, summaryRows } from "@/lib/network/exporter";
import { networkWriteup } from "@/lib/network/writeup";
import { DOCX_TYPE, writeDocx } from "@/lib/tools/docx";
import { ForceLayout } from "@/lib/network/layout";
import { buildGraph, getNetwork, getPositions, setPositions, type NetworkDataset, type NetworkResult } from "@/lib/network/session";
import { toCsv } from "@/lib/tools/csv";
import { noteRows, writeXlsx, XLSX_TYPE, type Cell } from "@/lib/tools/xlsx";
import { downloadBlob, svgToPng } from "./NetworkGraph";
import { slugOf, useNetworkResult } from "./NetworkResults";

const panel = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";
const primary = "min-h-12 rounded-md bg-photon px-4 font-semibold text-void hover:bg-white disabled:opacity-40";
const secondary = "min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40";

const csvText = (rows: Cell[][]) => toCsv(rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : c))));

/** Export step: Excel workbook, CSV files, a Gephi file, the graph as pictures, and a method note. */
export function NetworkExport() {
  const t = useTranslations("tools.netExport");
  const tr = useTranslations("tools.netResults");
  const locale = useLocale();
  const [data, setData] = useState<NetworkDataset | null | undefined>(undefined);
  useEffect(() => setData(getNetwork()), []);
  const { res, failed } = useNetworkResult(data);
  const [busy, setBusy] = useState(false);

  if (data === undefined) return null;
  if (!data)
    return (
      <section className={panel}>
        <h2 className={h2}>{tr("noData")}</h2>
        <Link href="/tools/network/upload" className="tracked inline-flex min-h-12 items-center self-start bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white">
          {tr("noDataAction")}
        </Link>
      </section>
    );
  if (failed)
    return (
      <p role="alert" className="rounded-md border border-danger px-4 py-3 text-sm text-danger">
        {tr("failed")}
      </p>
    );
  if (!res)
    return (
      <section className={panel} role="status">
        <h2 className={h2}>{tr("working")}</h2>
      </section>
    );

  const slug = slugOf(data.fileName);
  const positions = () => {
    const saved = getPositions(data);
    if (saved) return saved;
    const l = new ForceLayout(res.adj).finish();
    setPositions(data, l.x, l.y);
    return l;
  };

  const note = () => methodNote(data, res, t, new Date().toISOString().slice(0, 16).replace("T", " "));
  const run = async (fn: () => void | Promise<void>) => {
    setBusy(true);
    // Let the page show the busy state before heavy work.
    await new Promise((r) => setTimeout(r, 30));
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const workbook = () =>
    run(() => {
      const bytes = writeXlsx([
        { name: "nodes", rows: nodeRows(res) },
        { name: "ties", rows: edgeRows(res) },
        { name: "communities", rows: communityRows(res, data) },
        { name: "network", rows: summaryRows(res) },
        { name: t("noteSheet"), rows: noteRows(note()), rtl: locale === "ar", widths: [120] },
      ]);
      downloadBlob(`${slug}-network.xlsx`, new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
    });
  const csv = (name: string, rows: Cell[][]) => run(() => downloadBlob(`${slug}-${name}.csv`, new Blob([csvText(rows)], { type: "text/csv;charset=utf-8" })));
  const gexfFile = () =>
    run(() => {
      const p = positions();
      downloadBlob(`${slug}-network.gexf`, new Blob([gexf(res, p.x, p.y)], { type: "application/xml;charset=utf-8" }));
    });
  const picture = (kind: "png" | "svg") =>
    run(async () => {
      const p = positions();
      const svg = graphSvg(res, { x: p.x, y: p.y, sizeBy: "degree", labels: 10 }, 1600, 1200, { title: tr("legendTitle"), other: tr("otherCommunities"), community: (c) => data.names?.[c]?.trim() || tr("communityN", { n: c }) });
      if (kind === "svg") downloadBlob(`${slug}-network.svg`, new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      else downloadBlob(`${slug}-network.png`, await svgToPng(svg, 1600, 1200));
    });
  const noteFile = () => run(() => downloadBlob(`${slug}-method-note.md`, new Blob([note()], { type: "text/markdown;charset=utf-8" })));

  async function writeup(lang: "en" | "ar") {
    if (!res || !data) return;
    setBusy(true);
    try {
      let figure: { png: Uint8Array; width: number; height: number } | undefined;
      try {
        const p = positions();
        const names = lang === "ar" ? { title: "المجتمعات", other: "مجتمعات أصغر", community: (c: number) => data.names?.[c]?.trim() || `المجتمع ${c}` } : { title: "Communities", other: "Smaller communities", community: (c: number) => data.names?.[c]?.trim() || `Community ${c}` };
        const svg = graphSvg(res, { x: p.x, y: p.y, sizeBy: "degree", labels: 10 }, 1600, 1200, names);
        const png = await svgToPng(svg, 1600, 1200, 1);
        figure = { png: new Uint8Array(await png.arrayBuffer()), width: 1600, height: 1200 };
      } catch {
        // Without a picture the draft still has its text and tables.
      }
      const built = buildGraph(data);
      const blocks = networkWriteup({ data, res, info: communityInfo(res), tags: communityHashtags(data, res), posts: built?.posts, figure, when: new Date().toISOString().slice(0, 10) }, lang);
      downloadBlob(`${slug}-methods-results-${lang}.docx`, new Blob([writeDocx({ rtl: lang === "ar", lang, blocks }) as BlobPart], { type: DOCX_TYPE }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className={panel} aria-labelledby="doc-h">
        <div className="flex flex-col gap-1">
          <h2 id="doc-h" className={h2}>
            {t("writeupTitle")}
          </h2>
          <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("writeupHint")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => writeup("en")} className={secondary}>
            {t("writeupEn")}
          </button>
          <button type="button" disabled={busy} onClick={() => writeup("ar")} className={secondary}>
            {t("writeupAr")}
          </button>
        </div>
      </section>

      <section className={panel} aria-labelledby="xl-h">
        <div className="flex flex-col gap-1">
          <h2 id="xl-h" className={h2}>
            {t("excelTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-dim">{t("excelHint")}</p>
        </div>
        <button type="button" disabled={busy} onClick={workbook} className={`${primary} self-start px-6`}>
          {t("btnExcel")}
        </button>
      </section>

      <section className={panel} aria-labelledby="files-h">
        <div className="flex flex-col gap-1">
          <h2 id="files-h" className={h2}>
            {t("filesTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-dim">{t("filesHint")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" disabled={busy} onClick={() => csv("nodes", nodeRows(res))} className={secondary}>
            {t("btnNodes")}
          </button>
          <button type="button" disabled={busy} onClick={() => csv("ties", edgeRows(res))} className={secondary}>
            {t("btnTies")}
          </button>
          <button type="button" disabled={busy} onClick={gexfFile} className={secondary}>
            {t("btnGexf")}
          </button>
          <button type="button" disabled={busy} onClick={() => picture("png")} className={secondary}>
            {t("btnPng")}
          </button>
          <button type="button" disabled={busy} onClick={() => picture("svg")} className={secondary}>
            {t("btnSvg")}
          </button>
          <button type="button" disabled={busy} onClick={noteFile} className={secondary}>
            {t("btnNote")}
          </button>
        </div>
        {busy && (
          <p role="status" className="text-sm text-mist">
            {t("preparing")}
          </p>
        )}
        <p className="text-xs leading-relaxed text-faint">{t("exportNote")}</p>
      </section>
    </div>
  );
}

type T = ReturnType<typeof useTranslations<"tools.netExport">>;

/** A plain-language method note, to adapt for a methods chapter. */
function methodNote(d: NetworkDataset, res: NetworkResult, t: T, when: string): string {
  const s = res.summary;
  const built = buildGraph(d);
  const lines: string[] = [];
  lines.push(`# ${t("note.title")}`, "", `${t("note.generated")}: ${when}`, `${t("note.file")}: ${d.fileName}${d.sheet ? ` (${d.sheet})` : ""}`, "");
  lines.push(`## ${t("note.dataTitle")}`, "");
  if (d.kind === "xml") lines.push(`- ${t("note.fromGraphFile")}`);
  else if (d.preset === "posts" && d.posts) lines.push(`- ${t(`note.fromPosts.${d.posts.kind}`)}`);
  else lines.push(`- ${t("note.fromEdges")}`);
  lines.push(`- ${t("note.size", { nodes: s.nodes, ties: s.ties, directed: res.graph.directed ? "yes" : "no" })}`);
  const r = built?.report;
  if (r) {
    if (r.merged) lines.push(`- ${t("note.merged", { n: r.merged })}`);
    if (r.blankEnds) lines.push(`- ${t("note.blank", { n: r.blankEnds })}`);
    if (r.badWeights && r.hasWeight) lines.push(`- ${t("note.badWeights", { n: r.badWeights })}`);
    lines.push(`- ${r.hasWeight ? t("note.weighted") : t("note.unweighted")}`);
  }
  const p = built?.posts;
  if (p) {
    lines.push(`- ${t("note.posts", { n: p.posts, tied: p.withTies })}`);
    if (p.noAuthor) lines.push(`- ${t("note.noAuthor", { n: p.noAuthor })}`);
    if (p.bigHashtags.length) lines.push(`- ${t("note.bigHashtags", { n: p.bigHashtags.length, tags: p.bigHashtags.map((h) => h.tag).join(", ") })}`);
    lines.push(`- ${t("note.weighted")}`);
  }
  if (s.selfLoops) lines.push(`- ${t("note.selfLoops", { n: s.selfLoops })}`);
  lines.push("", `## ${t("note.measuresTitle")}`, "", ...(t.raw("note.measures") as string[]).map((m) => `- ${m}`));
  if (s.estimated) lines.push(`- ${t("note.estimated")}`);
  lines.push("", `## ${t("note.resultsTitle")}`, "");
  lines.push(`- ${t("note.resultsLine", { density: s.density.toFixed(4), components: s.components, largest: s.largestComponent, clustering: s.avgClustering.toFixed(3) })}`);
  lines.push(`- ${t("note.louvain", { n: res.communities.sizes.length, q: res.communities.modularity.toFixed(3) })}`);
  lines.push("", `## ${t("note.cautionsTitle")}`, "", ...(t.raw("note.cautions") as string[]).map((c) => `- ${c}`), "");
  return lines.join("\n");
}
