import { toCsv } from "@/lib/tools/csv";
import { EXTRA_VALUE } from "./answers";
import { betweenFactors, conditionColumns, exportQuestions, withinFactors } from "./engine";
import type { Answer, Question, Session, Study } from "./types";

/** The questions as they appear in the data (a within-subjects section once per level). */
export function questionsOf(study: Study): Question[] {
  return exportQuestions(study);
}

type Column = { name: string; get: (s: Session) => unknown };
const isTable = (a: Answer | undefined): a is Record<string, string> => typeof a === "object" && !!a && !Array.isArray(a);
/** An answer in one cell: lists with spaces, tables as row=answer. */
const flat = (a: Answer | undefined) => (Array.isArray(a) ? a.join(" ") : isTable(a) ? Object.entries(a).map(([k, v]) => `${k}=${v}`).join(" ") : a);
/**
 * Names found in the responses, most common first. A participant's browser could send any name, so
 * only so many become columns, and what real participants answered comes before made-up ones.
 */
function common(names: string[], known: string[], most: number) {
  const n = new Map<string, number>();
  for (const name of names) if (String(name).length <= 80 && !known.includes(name)) n.set(name, (n.get(name) ?? 0) + 1);
  return [...n].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).slice(0, most).map(([name]) => name);
}

const listOf = (q: Question, s: Session) => (Array.isArray(s.answers[q.variable]) ? (s.answers[q.variable] as string[]) : undefined);
const tableOf = (q: Question, s: Session) => (isTable(s.answers[q.variable]) ? (s.answers[q.variable] as Record<string, string>) : undefined);
const optionColumn = (q: Question, v: string): Column =>
  q.type === "ranking"
    ? { name: `${q.variable}_rank_${v}`, get: (s) => { const a = listOf(q, s); return a ? a.indexOf(v) + 1 : ""; } }
    : { name: `${q.variable}_${v}`, get: (s) => { const a = listOf(q, s); return a ? (a.includes(v) ? 1 : 0) : ""; } };
const optionsOf = (q: Question) => [...(q.options ?? []).map((o) => o.value), ...(q.extra && q.type === "multiple" ? [EXTRA_VALUE[q.extra]] : [])];

/** Answer columns for one question: one column, or one per row (matrix), option (multiple) or rank. */
function columns(q: Question): Column[] {
  if (q.type === "matrix") return (q.rows ?? []).map((r, i) => ({ name: `${q.variable}_${i + 1}`, get: (s) => tableOf(q, s)?.[r.id] ?? "" }));
  if (q.type === "multiple" || q.type === "ranking") return optionsOf(q).map((v) => optionColumn(q, v));
  return [{ name: q.variable, get: (s) => flat(s.answers[q.variable]) }];
}

/** Columns for rows and options of a question that were chosen and have been removed since. */
function removedColumns(q: Question, sessions: Session[]): Column[] {
  if (q.type === "matrix")
    return common(sessions.flatMap((s) => Object.keys(tableOf(q, s) ?? {})), (q.rows ?? []).map((r) => r.id), 50).map((id) => ({ name: `${q.variable}_${id}`, get: (s) => tableOf(q, s)?.[id] ?? "" }));
  if (q.type === "multiple" || q.type === "ranking") return common(sessions.flatMap((s) => listOf(q, s) ?? []), optionsOf(q), 50).map((v) => optionColumn(q, v));
  return [];
}

/**
 * Answers that no question of the study as it is now would show: under a variable renamed or
 * removed since, or from before a question changed its type. Also the version of the consent text.
 */
function otherAnswers(study: Study, sessions: Session[]): Column[] {
  const type = new Map(questionsOf(study).map((q) => [q.variable, q.type]));
  const others = new Map(sessions.map((s) => [s, Object.fromEntries(Object.entries(s.answers).filter(([name, a]) => {
    const t = type.get(name);
    return t === "matrix" ? !isTable(a) : t === "multiple" || t === "ranking" ? !Array.isArray(a) : !t;
  }))]));
  return common([...others.values()].flatMap((o) => Object.keys(o)), [], 200).map((name) => ({ name, get: (s) => flat(others.get(s)?.[name]) }));
}

const FIRST = ["session_id", "study_version", "test", "status", "lang"];
const TIMES = ["started_at", "finished_at", "duration_s"];
const LAST = ["attention_failed", "basket_items", "basket_value", "products_viewed", "searches"];
const paramKeysOf = (sessions: Session[]) => [...new Set(sessions.flatMap((s) => Object.keys(s.params)))].sort();

/**
 * Every answer column of the participants file, with the question it belongs to. Today's columns
 * keep their names; one that is only there for older answers gives way when its name is taken
 * anywhere in the file.
 */
function answerColumns(study: Study, sessions: Session[]): (Column & { q?: Question })[] {
  const qs = questionsOf(study);
  const taken = new Set([...FIRST, ...TIMES, ...LAST, ...conditionColumns(study.design).map((c) => c.name), ...villageColumns(study).map((c) => c.name), ...paramKeysOf(sessions).map((k) => `param_${k}`), ...qs.flatMap(columnsOf)]);
  const free = (c: Column): Column => {
    let name = c.name;
    for (let n = 1; taken.has(name); n++) name = `${c.name}_earlier${n > 1 ? n : ""}`;
    taken.add(name);
    return { ...c, name };
  };
  return [...qs.flatMap((q) => [...columns(q), ...removedColumns(q, sessions).map(free)].map((c) => ({ ...c, q }))), ...otherAnswers(study, sessions).map(free)];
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
  return toCsv([header, ...rows]);
}

/** The participant-level table (header and rows), also shown in the studio's table view. */
export function participantsTable(study: Study, sessions: Session[]): { header: string[]; rows: unknown[][] } {
  const cols = answerColumns(study, sessions);
  const paramKeys = paramKeysOf(sessions);
  const conds = conditionColumns(study.design);
  const vcols = villageColumns(study);
  const header = [...FIRST, ...conds.map((c) => c.name), ...TIMES, ...paramKeys.map((k) => `param_${k}`), ...cols.map((c) => c.name), ...vcols.map((c) => c.name), ...LAST];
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
  return toCsv([header, ...rows]);
}

/** Codebook: variable, label in both languages, type, values. Given the responses, it also names the columns of earlier versions. */
export function codebookCsv(study: Study, sessions: Session[] = []) {
  const header = ["variable", "label_en", "label_ar", "type", "values"];
  // Condition columns first: their values are the level values, labelled in both languages.
  const condRows = [...betweenFactors(study.design), ...withinFactors(study.design)].map((f) => [f.kind === "between" ? `cond_${f.name}` : `order_${f.name}`, f.name, f.name, f.kind === "between" ? "condition" : "order (levels in the order shown)", f.levels.map((l) => `${l.value}=${l.label.en ?? l.label.ar ?? ""}`).join("; ")]);
  const rows = answerColumns(study, sessions).map(({ name, q }) => {
    if (name === "consent_version") return [name, "Version of the consent text the participant agreed to", "نسخة نص الموافقة التي وافق عليها المشارك", "consent", ""];
    if (!q) return [name, "Answers from an earlier version of the study", "إجابات من نسخة سابقة من الدراسة", "earlier version", ""];
    const values = (q.options ?? []).map((o) => `${o.value}=${o.label.en ?? o.label.ar ?? ""}`).join("; ");
    const scale = q.scale ? `1=${q.scale.left.en ?? ""} … ${q.scale.points}=${q.scale.right.en ?? ""}` : q.range ? `${q.range.min}–${q.range.max}` : "";
    return [name, q.text.en ?? "", q.text.ar ?? "", q.type, values || scale];
  });
  const village = villageColumns(study).map((c) => [c.name, c.label, c.label, "village", ""]);
  return toCsv([header, ...condRows, ...rows, ...village]);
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
