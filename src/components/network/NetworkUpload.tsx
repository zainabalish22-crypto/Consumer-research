"use client";

import { AnonymisePanel } from "@/components/tools/AnonymisePanel";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { graphFromXml } from "@/lib/network/graph";
import { HASHTAG_LIMIT, POST_KINDS, guessPostMapping, type PostKind } from "@/lib/network/posts";
import { guessColumn, guessMapping, PRESET_IDS, type PresetId } from "@/lib/network/presets";
import { DATE_NAMES } from "@/lib/network/time";
import { sampleEdgesCsv, samplePostsCsv } from "@/lib/network/sample";
import { buildGraph, getNetwork, setNetwork, type NetworkDataset } from "@/lib/network/session";
import { decodeBytes, parseCsv, type Encoding, type ParsedCsv } from "@/lib/tools/csv";
import { isTableName, readTableFile, withSheet, type TableFile } from "@/lib/tools/tableFile";

const MAX_BYTES = 50 * 1024 * 1024;
type FileError = { code: "type" | "size" | "empty" | "oneColumn" | "emptyHeader" | "duplicateHeader" | "read" | "xml"; n?: number; names?: string };

const field = "min-h-11 w-full rounded-md border border-line-2 bg-void px-3 text-[15px] text-photon focus:border-ice focus:outline-none";
const panel = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";

/**
 * Upload step of the network tool. The file (CSV, Excel, GEXF or GraphML) is read on this
 * device and turned into a graph of nodes and ties: from an edge list, or from a table of
 * posts (mentions, replies, shared hashtags, or accounts and hashtags). Every problem in the
 * file is counted and listed; nothing is repaired silently. Nothing is sent anywhere.
 */
export function NetworkUpload() {
  const t = useTranslations("tools.netUpload");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<NetworkDataset | null>(null);
  const [error, setError] = useState<FileError | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  useEffect(() => setData(getNetwork()), []);
  // Every change here gives another network, so names given to the old one's communities go.
  const update = (next: NetworkDataset | null) => {
    const d = next?.names ? { ...next, names: undefined } : next;
    setNetwork(d);
    setData(d);
  };

  function loadTable(parsed: ParsedCsv, fileName: string, encoding: Encoding, excel?: Pick<TableFile, "sheet" | "sheets">, keepPreset?: PresetId) {
    if (parsed.header.length < 2) return setError({ code: "oneColumn" });
    if (parsed.headerProblems.empty) return setError({ code: "emptyHeader", n: parsed.headerProblems.empty });
    if (parsed.headerProblems.duplicates.length) return setError({ code: "duplicateHeader", names: parsed.headerProblems.duplicates.join(", ") });
    if (parsed.rows.length === 0) return setError({ code: "empty" });
    setError(null);
    const mapping = guessMapping(parsed.header);
    const postMapping = guessPostMapping(parsed.header);
    const dateCol = guessColumn(parsed.header, DATE_NAMES);
    // A file with an author and a text column, and no source and target, is a table of posts.
    const looksLikePosts = !!postMapping.author && !!postMapping.text && !(mapping.source && mapping.target);
    update({
      fileName,
      preset: keepPreset ?? (looksLikePosts ? "posts" : "edgeList"),
      kind: "table",
      encoding,
      delimiter: excel?.sheet ? undefined : parsed.delimiter,
      sheet: excel?.sheet,
      sheets: excel?.sheets,
      header: parsed.header,
      rows: parsed.rows,
      badRows: parsed.badRows,
      emptyRows: parsed.emptyRows,
      mapping,
      directed: false,
      posts: { mapping: postMapping, kind: postMapping.replyTo && !postMapping.text ? "replies" : "mentions" },
      time: dateCol ? { column: dateCol } : undefined,
    });
  }

  function loadXml(text: string, fileName: string, format: "gexf" | "graphml") {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) return setError({ code: "xml" });
    const xml = graphFromXml(doc, format);
    if (xml.graph.nodes.length === 0) return setError({ code: "empty" });
    setError(null);
    update({ fileName, preset: "edgeList", kind: "xml", header: [], rows: [], badRows: [], emptyRows: 0, mapping: {}, directed: xml.graph.directed, xml });
  }

  async function readFile(file: File) {
    const name = file.name.toLowerCase();
    const xmlFormat = name.endsWith(".gexf") ? "gexf" : name.endsWith(".graphml") || name.endsWith(".xml") ? "graphml" : null;
    if (!xmlFormat && !isTableName(name)) return setError({ code: "type" });
    if (file.size > MAX_BYTES) return setError({ code: "size" });
    setBusy(true);
    try {
      if (xmlFormat) loadXml(decodeBytes(new Uint8Array(await file.arrayBuffer())).text, file.name, xmlFormat);
      else {
        const f = await readTableFile(file);
        loadTable(f.parsed, file.name, f.encoding, f);
      }
    } catch {
      setError({ code: "read" });
    } finally {
      setBusy(false);
    }
  }

  // The graph built from the researcher's current choices.
  const built = useMemo(() => (data ? buildGraph(data) : null), [data]);

  if (!data)
    return (
      <div className="flex flex-col gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) readFile(f);
          }}
          className={`flex flex-col items-center gap-4 rounded-lg border border-dashed p-10 text-center ${over ? "border-ice bg-steel" : "border-line-3"}`}
        >
          <p className="font-display text-xl">{busy ? t("reading") : t("drop")}</p>
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.gexf,.graphml,.xml,text/csv"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) readFile(f);
            }}
          />
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="tracked min-h-12 bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white disabled:opacity-50">
            {t("choose")}
          </button>
          <p className="text-sm text-faint">{t("formats")}</p>
        </div>
        {error && (
          <p role="alert" className="rounded-md border border-danger px-4 py-3 text-sm text-danger">
            {t(`errors.${error.code}`, { n: error.n ?? 0, names: error.names ?? "" })}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => loadTable(parseCsv(sampleEdgesCsv), "sample-edges.csv", "utf-8")} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon">
            {t("sample")}
          </button>
          <button type="button" onClick={() => loadTable(parseCsv(samplePostsCsv), "sample-posts.csv", "utf-8")} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon">
            {t("samplePosts")}
          </button>
        </div>
      </div>
    );

  const isTable = data.kind === "table";
  const isPosts = isTable && data.preset === "posts";
  const graph = built?.graph ?? null;
  const report = built?.report ?? null;
  const postsReport = built?.posts ?? null;
  const setMap = (role: "source" | "target" | "weight", column: string) => update({ ...data, mapping: { ...data.mapping, [role]: column || undefined } });
  const posts = data.posts ?? { mapping: {}, kind: "mentions" as PostKind };
  const setDate = (column: string) => update({ ...data, time: column ? { column } : undefined });
  const setPosts = (p: Partial<typeof posts>) => update({ ...data, posts: { ...posts, ...p } });
  const same = isTable && !isPosts && !!data.mapping.source && data.mapping.source === data.mapping.target;
  const ready = !!graph && graph.edges.length > 0 && !same;

  const columnSelect = (value: string | undefined, onChange: (v: string) => void, label: string, required: boolean) => (
    <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
      <span>
        {label}
        {required && <span className="ms-2 font-mono text-[11px] text-signal">{t("required")}</span>}
      </span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={field} dir="auto">
        <option value="">{t("none")}</option>
        {data.header.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* What was read */}
      <section className={panel} aria-labelledby="file-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="file-h" className={h2}>
            <span className="text-faint">{t("file")}:</span> <span dir="ltr">{data.fileName}</span>
          </h2>
          <button type="button" onClick={() => update(null)} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon">
            {t("replace")}
          </button>
        </div>
        {isTable && (
          <ul className="flex flex-wrap gap-x-8 gap-y-1 text-sm text-mist">
            <li>{t("rowsRead", { n: data.rows.length })}</li>
            {data.sheet ? (
              <li>
                {t("sheet")}: <span dir="auto">{data.sheet}</span>
              </li>
            ) : (
              data.encoding &&
              data.delimiter && (
                <>
                  <li>
                    {t("encoding")}: <span dir="ltr">{data.encoding}</span>
                  </li>
                  <li>
                    {t("separator")}: {t(`separators.${data.delimiter === "\t" ? "tab" : data.delimiter === ";" ? "semicolon" : "comma"}`)}
                  </li>
                </>
              )
            )}
          </ul>
        )}
        {isTable && data.sheets && data.sheets.length > 1 && (
          <label className="flex max-w-md flex-col gap-1.5 text-[13px] font-medium text-mist">
            <span>{t("sheetChoose")}</span>
            <select
              value={data.sheet}
              onChange={(e) => {
                const f = withSheet({ parsed: parseCsv(""), encoding: "utf-8", sheet: data.sheet, sheets: data.sheets }, e.target.value);
                loadTable(f.parsed, data.fileName, "utf-8", f, data.preset);
              }}
              className={field}
              dir="auto"
            >
              {data.sheets.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isTable && data.badRows.length > 0 && (
          <div role="status" className="flex flex-col gap-1 rounded-md border border-warn/60 p-4 text-sm">
            <strong className="font-semibold text-warn">{t("rowsSkipped", { n: data.badRows.length })}</strong>
            <span className="text-mist">{t("skippedLines", { lines: data.badRows.slice(0, 12).join(", ") })}</span>
            <span className="text-faint">{t("skippedWhy")}</span>
          </div>
        )}
      </section>

      {isTable && (
        <section className={panel} aria-labelledby="preset-h">
          <div className="flex flex-col gap-1">
            <h2 id="preset-h" className={h2}>
              {t("presetTitle")}
            </h2>
            <p className="text-sm text-dim">{t("presetHint")}</p>
          </div>
          <label className="flex max-w-md flex-col gap-1.5 text-[13px] font-medium text-mist">
            <span>{t("presetLabel")}</span>
            <select value={data.preset} onChange={(e) => update({ ...data, preset: e.target.value as PresetId })} className={field}>
              {PRESET_IDS.map((p) => (
                <option key={p} value={p}>
                  {t(`presets.${p}`)}
                </option>
              ))}
            </select>
          </label>
          {data.preset === "exportTool" && <p className="text-sm leading-relaxed text-warn">{t("exportToolNote")}</p>}
        </section>
      )}

      {isTable && !isPosts && (
        <section className={panel} aria-labelledby="cols-h">
          <div className="flex flex-col gap-1">
            <h2 id="cols-h" className={h2}>
              {t("columnsTitle")}
            </h2>
            <p className="text-sm text-dim">{t("columnsHint")}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(["source", "target", "weight"] as const).map((role) => (
              <div key={role}>{columnSelect(data.mapping[role], (v) => setMap(role, v), t(`col.${role}`), role !== "weight")}</div>
            ))}
            {columnSelect(data.time?.column, setDate, t("col.date"), false)}
          </div>
          {same && (
            <p role="alert" className="text-sm text-danger">
              {t("sameColumn")}
            </p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-[13px] font-medium text-mist">{t("directionTitle")}</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="dir" checked={!data.directed} onChange={() => update({ ...data, directed: false })} />
              {t("undirected")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="dir" checked={data.directed} onChange={() => update({ ...data, directed: true })} />
              {t("directed")}
            </label>
          </fieldset>
        </section>
      )}

      {isPosts && (
        <section className={panel} aria-labelledby="posts-h">
          <div className="flex flex-col gap-1">
            <h2 id="posts-h" className={h2}>
              {t("postsTitle")}
            </h2>
            <p className="text-sm text-dim">{t("postsHint")}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {columnSelect(posts.mapping.author, (v) => setPosts({ mapping: { ...posts.mapping, author: v || undefined } }), t("postCol.author"), true)}
            {columnSelect(posts.mapping.text, (v) => setPosts({ mapping: { ...posts.mapping, text: v || undefined } }), t("postCol.text"), posts.kind !== "replies")}
            {columnSelect(posts.mapping.replyTo, (v) => setPosts({ mapping: { ...posts.mapping, replyTo: v || undefined } }), t("postCol.replyTo"), posts.kind === "replies")}
            {columnSelect(data.time?.column, setDate, t("col.date"), false)}
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-[13px] font-medium text-mist">{t("postKindTitle")}</legend>
            {POST_KINDS.map((k) => (
              <label key={k} className={`flex cursor-pointer gap-3 rounded-md border p-3 ${posts.kind === k ? "border-ice bg-steel" : "border-line-2"}`}>
                <input type="radio" name="postKind" className="mt-1" checked={posts.kind === k} onChange={() => setPosts({ kind: k })} />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold">{t(`postKinds.${k}.name`)}</span>
                  <span className="text-sm text-dim">{t(`postKinds.${k}.body`, { limit: HASHTAG_LIMIT })}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </section>
      )}

      {/* Checks */}
      {graph && (report || postsReport) && (
        <section className={panel} aria-labelledby="checks-h">
          <h2 id="checks-h" className={h2}>
            {t("checksTitle")}
          </h2>
          <ul className="grid gap-px overflow-hidden rounded-md border border-line-2 bg-line-2 sm:grid-cols-2">
            <li className="flex items-baseline justify-between gap-3 bg-void px-4 py-3">
              <span className="text-sm text-mist">{t("nodes")}</span>
              <span className="font-display text-2xl" dir="ltr">
                {graph.nodes.length}
              </span>
            </li>
            <li className="flex items-baseline justify-between gap-3 bg-void px-4 py-3">
              <span className="text-sm text-mist">{t("ties")}</span>
              <span className="font-display text-2xl" dir="ltr">
                {graph.edges.length}
              </span>
            </li>
          </ul>
          {report && (
            <ul className="flex flex-col gap-1 text-sm text-mist">
              {report.blankEnds > 0 && <li>{t("checkBlank", { n: report.blankEnds })}</li>}
              {report.selfLoops > 0 && <li>{t("checkSelf", { n: report.selfLoops })}</li>}
              {report.merged > 0 && <li>{t("checkMerged", { n: report.merged })}</li>}
              {report.hasWeight && report.badWeights > 0 && <li className="text-warn">{t("checkBadWeights", { n: report.badWeights })}</li>}
              {!report.hasWeight && <li className="text-faint">{t("checkNoWeight")}</li>}
            </ul>
          )}
          {postsReport && (
            <ul className="flex flex-col gap-1 text-sm text-mist">
              <li>{t("postsRead", { n: postsReport.posts, tied: postsReport.withTies })}</li>
              {postsReport.noAuthor > 0 && <li className="text-warn">{t("postsNoAuthor", { n: postsReport.noAuthor })}</li>}
              {postsReport.isolated > 0 && <li>{t("postsIsolated", { n: postsReport.isolated })}</li>}
              {(posts.kind === "sharedHashtags" || posts.kind === "accountHashtag") && <li>{t("postsHashtags", { n: postsReport.hashtags })}</li>}
              {postsReport.bigHashtags.length > 0 && (
                <li className="text-warn">
                  {t("postsBigHashtags", { n: postsReport.bigHashtags.length, limit: HASHTAG_LIMIT })}{" "}
                  <span dir="auto">{postsReport.bigHashtags.slice(0, 8).map((h) => `${h.tag} (${h.accounts})`).join(", ")}</span>
                </li>
              )}
            </ul>
          )}
        </section>
      )}

      {/* Anonymise (table files) */}
      {data.kind === "table" && (
        <AnonymisePanel
          header={data.header}
          rows={data.rows}
          accountCols={(data.preset === "posts" ? [data.posts?.mapping.author, data.posts?.mapping.replyTo] : [data.mapping.source, data.mapping.target]).filter((c): c is string => !!c)}
          textCols={data.preset === "posts" && data.posts?.mapping.text ? [data.posts.mapping.text] : []}
          done={data.anon ?? null}
          onDone={(rows, counts) => update({ ...data, rows, anon: counts })}
        />
      )}

      {/* Preview */}
      {graph && graph.edges.length > 0 && (
        <section className={panel} aria-labelledby="prev-h">
          <h2 id="prev-h" className={h2}>
            {t("previewTitle")}
          </h2>
          <div className="overflow-x-auto rounded-md border border-line-2">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-steel font-mono text-xs text-mist">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.source")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.target")}</th>
                  <th scope="col" className="px-3 py-2 text-start font-normal">{t("col.weight")}</th>
                </tr>
              </thead>
              <tbody>
                {graph.edges.slice(0, 5).map((e, i) => (
                  <tr key={i} className="border-t border-line-2">
                    <td className="px-3 py-2" dir="auto">{e.source}</td>
                    <td className="px-3 py-2" dir="auto">{e.target}</td>
                    <td className="px-3 py-2" dir="ltr">{e.weight}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button type="button" disabled={!ready} onClick={() => router.push("/tools/network/results")} className="tracked min-h-12 bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white disabled:opacity-40">
          {t("continue")}
        </button>
        {!ready && <span className="text-sm text-faint">{t(isPosts ? "notReadyPosts" : "notReady")}</span>}
      </div>
    </div>
  );
}
