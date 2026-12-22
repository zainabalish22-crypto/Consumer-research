"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { ownKey } from "@/lib/agent/client";
import { agreement } from "@/lib/sentiment/agreement";
import { readLabel, type Sentiment } from "@/lib/sentiment/normalize";
import type { SentimentDataset } from "@/lib/sentiment/session";
import { shuffle } from "@/lib/study/util";
import { AgreementPanel } from "./SentimentReview";

/** Columns the tool adds: Claude's label and the researcher's blind check. */
export const CLAUDE_COL = "claude_label";
export const CHECK_COL = "your_label";
const BATCH = 40;
const PARALLEL = 3;
const SIZES = [25, 50, 100, 200];
const LABELS: Sentiment[] = ["positive", "neutral", "negative"];

const panel = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";

class LabelError extends Error {}
async function post<T>(body: unknown): Promise<T> {
  const key = ownKey();
  const res = await fetch("/api/tools/label", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", ...(key ? { "x-anthropic-key": key } : {}) }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new LabelError(out.error ?? "failed");
  return out as T;
}

/** A copy of the table with a column set (added at the end when it is new). */
function withColumn(d: SentimentDataset, name: string, values: (i: number, old: string) => string) {
  let col = d.header.indexOf(name);
  const header = col >= 0 ? d.header : [...d.header, name];
  if (col < 0) col = header.length - 1;
  const rows = d.rows.map((r, i) => {
    const copy = [...r];
    while (copy.length < header.length) copy.push("");
    copy[col] = values(i, copy[col] ?? "");
    return copy;
  });
  return { header, rows };
}

/**
 * Sentiment labels suggested by Claude, then checked by the researcher. Claude is Coder 1 (the
 * label column); the researcher labels a random sample without seeing Claude's labels and is
 * Coder 2, so the usual agreement figures and the disagreement review apply.
 */
export function ClaudeLabels({ data, update }: { data: SentimentDataset; update: (d: SentimentDataset) => void }) {
  const t = useTranslations("tools.claude");
  const u = useTranslations("tools.upload");
  const [agree, setAgree] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState(50);
  // A run and its labels so far: after a failure, trying again continues the same run.
  const partial = useRef<{ run: string; allowed: number; labels: Map<number, Sentiment> } | null>(null);

  const iText = data.header.indexOf(data.mapping.text ?? "");
  const todo = useMemo(() => data.rows.map((r, i) => (iText >= 0 && r[iText]?.trim() ? i : -1)).filter((i) => i >= 0), [data.rows, iText]);
  const labelled = data.auto?.labelled ?? 0;
  const sample = data.auto?.sample ?? null;

  async function run() {
    setError(null);
    try {
      if (!partial.current) {
        const r = await post<{ run: string; allowed: number }>({ action: "start", rows: todo.length });
        partial.current = { ...r, labels: new Map() };
      }
      const { run, allowed, labels: result } = partial.current;
      const all = todo.slice(0, allowed);
      const rows = all.filter((i) => !result.has(i));
      setProgress({ done: all.length - rows.length, total: all.length });
      const batches: number[][] = [];
      for (let i = 0; i < rows.length; i += BATCH) batches.push(rows.slice(i, i + BATCH));
      let next = 0;
      const worker = async () => {
        while (next < batches.length) {
          const b = batches[next++];
          for (let attempt = 0; ; attempt++) {
            try {
              const { labels } = await post<{ labels: Sentiment[] }>({ action: "batch", run, texts: b.map((i) => data.rows[i][iText]) });
              b.forEach((row, k) => result.set(row, labels[k]));
              setProgress((p) => p && { ...p, done: p.done + b.length });
              break;
            } catch (e) {
              const code = e instanceof LabelError ? e.message : "failed";
              if ((code === "rateLimited" || code === "failed") && attempt < 3) {
                await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
                continue;
              }
              throw e;
            }
          }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      const t2 = withColumn(data, CLAUDE_COL, (i) => result.get(i) ?? "");
      partial.current = null;
      update({ ...data, ...t2, mapping: { ...data.mapping, label: CLAUDE_COL }, resolved: [], auto: { model: "claude-opus-5-5", labelled: result.size, skipped: todo.length - result.size, at: new Date().toISOString() } });
    } catch (e) {
      setError(e instanceof LabelError ? e.message : "failed");
    } finally {
      setProgress(null);
    }
  }

  function startCheck() {
    const iClaude = data.header.indexOf(CLAUDE_COL);
    const pool = data.rows.map((r, i) => (r[iClaude] ? i : -1)).filter((i) => i >= 0);
    const picked = shuffle(pool, `${data.fileName}-${pool.length}`).slice(0, Math.min(size, pool.length)).sort((a, b) => a - b);
    const t2 = withColumn(data, CHECK_COL, () => "");
    update({ ...data, ...t2, mapping: { ...data.mapping, label2: CHECK_COL }, auto: { ...data.auto!, sample: picked } });
  }

  function setCheck(row: number, label: Sentiment) {
    const t2 = withColumn(data, CHECK_COL, (i, old) => (i === row ? label : old));
    update({ ...data, ...t2 });
  }

  const iCheck = data.header.indexOf(CHECK_COL);
  const iClaude = data.header.indexOf(CLAUDE_COL);
  const checkedCount = sample && iCheck >= 0 ? sample.filter((i) => data.rows[i][iCheck]).length : 0;
  const ag = useMemo(() => {
    if (!sample || iCheck < 0 || iClaude < 0) return null;
    return agreement(sample.map((i) => ({ index: i, a: readLabel(data.rows[i][iClaude])?.sentiment ?? null, b: readLabel(data.rows[i][iCheck])?.sentiment ?? null })));
  }, [sample, data.rows, iCheck, iClaude]);

  // Only for files without the researcher's own labels (or already labelled by Claude).
  if (!data.mapping.text || (data.mapping.label && data.mapping.label !== CLAUDE_COL)) return null;

  return (
    <>
      <section className={panel} aria-labelledby="claude-h">
        <div className="flex flex-col gap-1">
          <h2 id="claude-h" className={h2}>
            {t("title")}
          </h2>
          <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("hint")}</p>
        </div>
        {labelled > 0 ? (
          <p role="status" className="text-sm text-mist">
            {t("done", { n: labelled })} {data.auto?.skipped ? t("skipped", { n: data.auto.skipped }) : ""}
          </p>
        ) : (
          <>
            <ul className="flex max-w-3xl list-disc flex-col gap-1 ps-5 text-sm text-mist">
              <li>{t("sent")}</li>
              <li>{data.anonymised ? t("anonDone") : t("anonFirst")}</li>
              <li>{t("cap")}</li>
            </ul>
            <label className="flex min-h-11 max-w-3xl cursor-pointer items-start gap-3 text-sm text-photon">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#FF6A2B]" />
              {t("agree")}
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" disabled={!agree || !!progress || !todo.length} onClick={run} className="min-h-11 rounded-md bg-photon px-4 text-sm font-semibold text-void hover:bg-white disabled:opacity-40">
                {progress ? t("running", { done: progress.done, total: progress.total }) : t("button", { n: todo.length })}
              </button>
              {progress && (
                <div className="h-2 w-48 overflow-hidden rounded-full bg-steel" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
                  <div className="h-full bg-signal transition-[width]" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                </div>
              )}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-warn">
            {t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.failed") : t("errors.failed")}
          </p>
        )}
      </section>

      {labelled > 0 && (
        <section className={panel} aria-labelledby="check-h">
          <div className="flex flex-col gap-1">
            <h2 id="check-h" className={h2}>
              {t("checkTitle")}
            </h2>
            <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("checkHint")}</p>
          </div>
          {!sample ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-mist">
                {t("sampleSize")}
                <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="min-h-11 rounded-md border border-line-2 bg-void px-3 text-photon">
                  {SIZES.filter((s) => s <= Math.max(25, labelled)).map((s) => (
                    <option key={s} value={s}>
                      {Math.min(s, labelled)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={startCheck} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon">
                {t("startCheck")}
              </button>
            </div>
          ) : (
            <>
              <p role="status" className="text-sm text-mist">
                {t("checked", { n: checkedCount, total: sample.length })}
              </p>
              <ol className="flex flex-col divide-y divide-line-2 rounded-md border border-line-2">
                {sample.map((row, k) => {
                  const mine = readLabel(data.rows[row][iCheck] ?? "")?.sentiment;
                  return (
                    <li key={row} className="flex flex-col gap-2 px-4 py-3">
                      <p dir="auto" className="text-[15px] leading-relaxed text-photon">
                        <span className="me-2 font-mono text-xs text-faint">{k + 1}</span>
                        {data.rows[row][iText]}
                      </p>
                      <div role="radiogroup" aria-label={t("yourLabel", { n: k + 1 })} className="flex flex-wrap gap-2">
                        {LABELS.map((l) => (
                          <button
                            key={l}
                            type="button"
                            role="radio"
                            aria-checked={mine === l}
                            onClick={() => setCheck(row, l)}
                            className={`min-h-11 rounded-md border px-4 text-sm ${mine === l ? "border-signal bg-signal/15 text-photon" : "border-line-3 text-mist hover:border-photon"}`}
                          >
                            {u(`sentiment.${l}`)}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {ag && checkedCount === sample.length && <AgreementPanel ag={ag} />}
              {checkedCount === sample.length && <p className="text-sm text-dim">{t("afterCheck")}</p>}
            </>
          )}
        </section>
      )}
    </>
  );
}
