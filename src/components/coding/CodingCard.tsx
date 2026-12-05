"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CODE_LABELS, type CodeLabel } from "@/lib/coding/units";
import type { L10n, Lang } from "@/lib/study/types";

const DOT: Record<CodeLabel, string> = { positive: "#3B8FD9", neutral: "#6B7078", negative: "#D9722E" };
const tx = (v: L10n | undefined, L: Lang) => v?.[L] || v?.en || v?.ar || "";

export type CardUnit = { id: string; variable: string; text: string };
type Save = "idle" | "saving" | "saved" | "failed";

/**
 * One answer at a time, with three labels. Keys: 1 positive, 2 neutral, 3 negative, 0 clear,
 * arrows to move. A label moves on to the next answer not yet coded. Labels save as they are
 * given; a failed save is kept and retried.
 */
export function CodingCard({ units, questions, labels, onSave }: { units: CardUnit[]; questions: { variable: string; text: L10n }[]; labels: Record<string, CodeLabel>; onSave: (pairs: [string, CodeLabel | null][]) => Promise<unknown> }) {
  const t = useTranslations("coding");
  const locale = useLocale() as Lang;
  const [mine, setMine] = useState<Record<string, CodeLabel>>(labels);
  const firstOpen = useMemo(() => Math.max(0, units.findIndex((u) => !labels[u.id])), [units, labels]);
  const [i, setI] = useState(firstOpen);
  const [save, setSave] = useState<Save>("idle");
  const pending = useRef(new Map<string, CodeLabel | null>());
  const at = Math.min(i, Math.max(0, units.length - 1));
  const u = units[at];
  const done = units.filter((x) => mine[x.id]).length;
  const qText = new Map(questions.map((q) => [q.variable, q.text]));

  // One request at a time, so a quick change of mind can't arrive before the first label.
  const inFlight = useRef(false);
  const flush = useCallback(async () => {
    if (inFlight.current || !pending.current.size) return;
    inFlight.current = true;
    const batch = [...pending.current];
    pending.current.clear();
    setSave("saving");
    let failed = false;
    try {
      await onSave(batch);
    } catch {
      // Keep what failed, unless a newer label for the same answer arrived meanwhile.
      for (const [k, v] of batch) if (!pending.current.has(k)) pending.current.set(k, v);
      failed = true;
    }
    inFlight.current = false;
    if (failed) setSave("failed");
    else if (pending.current.size) void flush();
    else setSave("saved");
  }, [onSave]);

  const nextOpen = useCallback((from: number, state: Record<string, CodeLabel>) => {
    for (let k = from + 1; k < units.length; k++) if (!state[units[k].id]) return k;
    for (let k = 0; k <= from; k++) if (!state[units[k].id]) return k;
    return Math.min(from + 1, units.length - 1);
  }, [units]);

  const give = useCallback(
    (label: CodeLabel | null) => {
      if (!u) return;
      const next = { ...mine };
      if (label) next[u.id] = label;
      else delete next[u.id];
      setMine(next);
      pending.current.set(u.id, label);
      void flush();
      if (label) setI(nextOpen(at, next));
    },
    [u, mine, at, flush, nextOpen],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest("textarea, select, [contenteditable]") || (el instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(el.type));
      if (e.ctrlKey || e.metaKey || e.altKey || typing) return;
      const rtl = document.documentElement.dir === "rtl";
      if (e.key === "1" || e.key === "2" || e.key === "3") give(CODE_LABELS[Number(e.key) - 1]);
      else if (e.key === "0" || e.key === "Backspace") give(null);
      else if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) setI((k) => Math.min(k + 1, units.length - 1));
      else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) setI((k) => Math.max(k - 1, 0));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [give, units.length]);

  // Try failed saves again every few seconds, and warn before leaving with unsaved labels.
  useEffect(() => {
    if (save !== "failed") return;
    const id = window.setTimeout(() => void flush(), 4000);
    return () => window.clearTimeout(id);
  }, [save, flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  if (!u) return <p className="text-dim">{t("noAnswers")}</p>;
  const current = mine[u.id];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-mist">{t("progress", { done, total: units.length })}</span>
          <span role="status" className={`text-xs ${save === "failed" ? "text-danger" : "text-faint"}`}>
            {save === "saving" ? t("saving") : save === "saved" ? t("saved") : save === "failed" ? t("saveFailed") : ""}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-steel" aria-hidden="true">
          <div className="h-full rounded-full bg-ice transition-[width]" style={{ width: `${units.length ? (done / units.length) * 100 : 0}%` }} />
        </div>
      </div>

      {done === units.length && (
        <p className="rounded-md border border-ok/50 px-4 py-3 text-sm text-ok" role="status">
          {t("allDone")}
        </p>
      )}

      <article className="flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6" aria-labelledby="unit-q">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="unit-q" className="text-sm text-dim" dir="auto">
            {tx(qText.get(u.variable), locale) || u.variable}
          </h3>
          <span className="font-mono text-xs text-faint">{t("answerOf", { i: at + 1, n: units.length })}</span>
        </div>
        <p className="min-h-24 whitespace-pre-wrap text-[19px] leading-relaxed" dir="auto">
          {u.text}
        </p>
        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label={t("labelGroup")}>
          {CODE_LABELS.map((k, n) => (
            <button
              key={k}
              type="button"
              aria-pressed={current === k}
              onClick={() => give(current === k ? null : k)}
              className={`flex min-h-14 items-center justify-center gap-3 rounded-md border px-4 text-[16px] font-semibold ${current === k ? "border-photon bg-photon text-void" : "border-line-3 hover:border-photon"}`}
            >
              <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: DOT[k] }} />
              {t(`label.${k}`)}
              <kbd className={`rounded border px-1.5 font-mono text-xs ${current === k ? "border-void/40" : "border-line-3 text-faint"}`}>{n + 1}</kbd>
            </button>
          ))}
        </div>
      </article>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={at === 0} onClick={() => setI(at - 1)} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40">
          <span className="rtl:hidden">← </span>
          {t("previous")}
          <span className="ltr:hidden"> →</span>
        </button>
        <button type="button" disabled={at >= units.length - 1} onClick={() => setI(at + 1)} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40">
          {t("next")}
          <span className="rtl:hidden"> →</span>
          <span className="ltr:hidden">← </span>
        </button>
        <button type="button" disabled={done === units.length} onClick={() => setI(nextOpen(at, mine))} className="min-h-11 rounded-md px-4 text-sm font-semibold text-ice hover:text-photon disabled:opacity-40">
          {t("nextUncoded")}
        </button>
        <span className="ms-auto text-xs text-faint">{t("keys")}</span>
      </div>
    </div>
  );
}
