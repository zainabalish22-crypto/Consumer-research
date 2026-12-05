import { conditionColumns, exportQuestions } from "./engine";
import type { Question, Session, Study } from "./types";

/** CSV cell: quoted when needed; UTF-8 safe for Arabic. */
const cell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

/** The questions as they appear in the data (a within-subjects section once per level). */
export function questionsOf(study: Study): Question[] {
  return exportQuestions(study);
}

/** Answer columns for one question: one column, or one per row (matrix), option (multiple) or rank. */
function columns(q: Question): { name: string; get: (s: Session) => unknown }[] {
  const a = (s: Session) => s.answers[q.variable];
  if (q.type === "matrix")
    return (q.rows ?? []).map((r, i) => ({ name: `${q.variable}_${i + 1}`, get: (s: Session) => (a(s) as Record<string, string> | undefined)?.[r.id] ?? "" }));
  if (q.type === "multiple")
    return (q.options ?? []).map((o) => ({ name: `${q.variable}_${o.value}`, get: (s: Session) => (a(s) === undefined ? "" : (a(s) as string[]).includes(o.value) ? 1 : 0) }));
  if (q.type === "ranking")
    return (q.options ?? []).map((o) => ({ name: `${q.variable}_rank_${o.value}`, get: (s: Session) => { const r = a(s) as string[] | undefined; return r ? r.indexOf(o.value) + 1 : ""; } }));
  return [{ name: q.variable, get: a }];
}

/**
 * Village columns, derived from the logged events, one set per store (v1 = the first store):
 * walked up to it, went in, seconds inside, seconds near the entrance, items bought; plus the
 * store and product of a one-purchase ending.
 */
function villageColumns(study: Study): { name: string; label: string; get: (s: Session) => unknown }[] {
  const v = study.village;
  if (!v || !study.blocks.some((b) => b.type === "village")) return [];
  const ofStore = (s: Session, type: string, store: string) => s.events.filter((e) => e.type === type && e.data?.store === store);
  const secs = (s: Session, type: string, store: string) => Math.round(ofStore(s, type, store).reduce((n, e) => n + Number(e.data?.ms ?? 0), 0) / 100) / 10;
  const per = v.stores.flatMap((st, i) => {
    const p = `v${i + 1}`;
    const name = st.name.en || st.name.ar || p;
    return [
      { name: `${p}_approached`, label: `Walked up to ${name} (0/1)`, get: (s: Session) => (ofStore(s, "approach_store", st.id).length ? 1 : 0) },
      { name: `${p}_entered`, label: `Went into ${name} (0/1)`, get: (s: Session) => (ofStore(s, "enter_store", st.id).length ? 1 : 0) },
      { name: `${p}_inside_s`, label: `Seconds inside ${name}`, get: (s: Session) => secs(s, "leave_store", st.id) },
      { name: `${p}_near_s`, label: `Seconds near the entrance of ${name}`, get: (s: Session) => secs(s, "leave_store_area", st.id) },
      { name: `${p}_items`, label: `Items bought at ${name}`, get: (s: Session) => (s.basket ?? []).filter((b) => b.product.startsWith(`${st.id}/`)).reduce((n, b) => n + b.qty, 0) },
    ];
  });
  const storeNo = (id: unknown) => {
    const i = v.stores.findIndex((st) => st.id === id);
    return i < 0 ? "" : i + 1;
  };
  const purchase = (s: Session) => s.events.find((e) => e.type === "purchase");
  return [
    ...per,
    { name: "v_purchase_store", label: "Store of the purchase (1 = first store)", get: (s: Session) => storeNo(purchase(s)?.data?.store) },
    {
      name: "v_purchase_product",
      label: "Product bought",
      get: (s: Session) => {
        const e = purchase(s);
        const st = v.stores.find((x) => x.id === e?.data?.store);
        const p = st?.products.find((x) => x.id === e?.data?.product);
        return p ? p.name.en || p.name.ar || "" : "";
      },
    },
    { name: "v_figure", label: "Figure in the village", get: (s: Session) => s.events.find((e) => e.type === "village_enter")?.data?.figure ?? "" },
  ];
}

/** Participant-level file: one row per session. */
export function participantsCsv(study: Study, sessions: Session[]) {
  const { header, rows } = participantsTable(study, sessions);
  return csv([header, ...rows]);
}

/** The participant-level table (header and rows), also shown in the studio's table view. */
export function participantsTable(study: Study, sessions: Session[]): { header: string[]; rows: unknown[][] } {
  const qs = questionsOf(study);
  const cols = qs.flatMap(columns);
  const paramKeys = [...new Set(sessions.flatMap((s) => Object.keys(s.params)))].sort();
  const conds = conditionColumns(study.design);
  const vcols = villageColumns(study);
  const header = ["session_id", "study_version", "test", "status", "lang", ...conds.map((c) => c.name), "started_at", "finished_at", "duration_s", ...paramKeys.map((k) => `param_${k}`), ...cols.map((c) => c.name), ...vcols.map((c) => c.name), "attention_failed", "basket_items", "basket_value", "products_viewed", "searches"];
  const rows = sessions.map((s) => {
    const dur = s.finishedAt ? Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 1000) : "";
    const basket = s.basket ?? [];
    return [
      s.id,
      s.version,
      s.test ? 1 : 0,
      s.status,
      s.lang,
      ...conds.map((c) => c.get(s.assignment)),
      s.startedAt,
      s.finishedAt ?? "",
      dur,
      ...paramKeys.map((k) => s.params[k] ?? ""),
      ...cols.map((c) => c.get(s)),
      ...vcols.map((c) => c.get(s)),
      s.flags.length ? s.flags.join(" ") : "",
      basket.reduce((n, b) => n + b.qty, 0),
      basket.reduce((n, b) => n + b.qty * b.price, 0).toFixed(3),
      new Set(s.events.filter((e) => e.type === "product_view").map((e) => e.data?.product)).size,
      s.events.filter((e) => e.type === "search").length,
    ];
  });
  return { header, rows };
}

/** Event log: one row per event. */
export function eventsCsv(sessions: Session[]) {
  const keys = [...new Set(sessions.flatMap((s) => s.events.flatMap((e) => Object.keys(e.data ?? {}))))].sort();
  const header = ["session_id", "test", "t_ms", "event", "block", ...keys];
  const rows = sessions.flatMap((s) => s.events.map((e) => [s.id, s.test ? 1 : 0, e.t, e.type, e.block ?? "", ...keys.map((k) => e.data?.[k] ?? "")]));
  return csv([header, ...rows]);
}

/** Codebook: variable, label in both languages, type, values. */
export function codebookCsv(study: Study) {
  const header = ["variable", "label_en", "label_ar", "type", "values"];
  // Condition columns first: their values are the level values, labelled in both languages.
  const condRows = (study.design?.factors ?? []).filter((f) => f.levels.length).map((f) => [f.kind === "between" ? `cond_${f.name}` : `order_${f.name}`, f.name, f.name, f.kind === "between" ? "condition" : "order (levels in the order shown)", f.levels.map((l) => `${l.value}=${l.label.en ?? l.label.ar ?? ""}`).join("; ")]);
  const rows = questionsOf(study).flatMap((q) => {
    const values = (q.options ?? []).map((o) => `${o.value}=${o.label.en ?? o.label.ar ?? ""}`).join("; ");
    const scale = q.scale ? `1=${q.scale.left.en ?? ""} … ${q.scale.points}=${q.scale.right.en ?? ""}` : q.range ? `${q.range.min}–${q.range.max}` : "";
    return columns(q).map((c) => [c.name, q.text.en ?? "", q.text.ar ?? "", q.type, values || scale]);
  });
  const village = villageColumns(study).map((c) => [c.name, c.label, c.label, "village", ""]);
  return csv([header, ...condRows, ...rows, ...village]);
}

/** Export column names for one question. */
export const columnsOf = (q: Question) => columns(q).map((c) => c.name);

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: name.endsWith(".sps") ? "text/plain;charset=utf-8" : "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
