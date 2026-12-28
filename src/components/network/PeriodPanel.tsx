"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { NetworkDataset } from "@/lib/network/session";
import { daysIn, rowsInPeriod } from "@/lib/network/time";

const range = "h-11 w-full accent-[#FF6A2B]";

/**
 * The period to look at, for files with a date column: two sliders over the days in the file.
 * Applying rebuilds the network from the rows in that period, so its figures can be compared
 * with another period's.
 */
export function PeriodPanel({ data, onApply }: { data: NetworkDataset; onApply: (next: NetworkDataset) => void }) {
  const t = useTranslations("tools.netResults.period");
  const col = data.time!.column;
  const { days, unread } = useMemo(() => daysIn(data.header, data.rows, col), [data.header, data.rows, col]);
  const last = Math.max(0, days.length - 1);
  const at = (d: string | undefined, fallback: number) => {
    const i = d ? days.indexOf(d) : -1;
    return i >= 0 ? i : fallback;
  };
  const [from, setFrom] = useState(at(data.time?.from, 0));
  const [to, setTo] = useState(at(data.time?.to, last));
  const count = useMemo(() => rowsInPeriod(data.header, data.rows, col, days[from], days[to]).length, [data.header, data.rows, col, days, from, to]);
  const applied = (data.time?.from ?? days[0]) === days[from] && (data.time?.to ?? days[last]) === days[to];
  const whole = from === 0 && to === last;

  if (days.length < 2)
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-line-2 bg-carbon p-6" aria-labelledby="period-h">
        <h2 id="period-h" className="font-display text-xl">
          {t("title")}
        </h2>
        <p className="text-sm text-dim">{t("tooFew", { column: col })}</p>
      </section>
    );

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6" aria-labelledby="period-h">
      <div className="flex flex-col gap-1">
        <h2 id="period-h" className="font-display text-xl">
          {t("title")}
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("hint")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[13px] font-medium text-mist">
          <span>
            {t("from")} <bdi className="font-mono text-photon">{days[from]}</bdi>
          </span>
          <input type="range" min={0} max={last} value={from} onChange={(e) => setFrom(Math.min(Number(e.target.value), to))} className={range} dir="ltr" aria-valuetext={days[from]} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-mist">
          <span>
            {t("to")} <bdi className="font-mono text-photon">{days[to]}</bdi>
          </span>
          <input type="range" min={0} max={last} value={to} onChange={(e) => setTo(Math.max(Number(e.target.value), from))} className={range} dir="ltr" aria-valuetext={days[to]} />
        </label>
      </div>
      <p role="status" className="text-sm text-mist">
        {t("rows", { n: count, total: data.rows.length })}
        {unread > 0 && ` ${t("unread", { n: unread })}`}
      </p>
      {Object.values(data.names ?? {}).some((n) => n.trim()) && <p className="text-sm text-dim">{t("names")}</p>}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={applied || count === 0}
          onClick={() => onApply({ ...data, time: { column: col, from: whole ? undefined : days[from], to: whole ? undefined : days[to] } })}
          className="min-h-11 rounded-md bg-photon px-4 text-sm font-semibold text-void hover:bg-white disabled:opacity-40"
        >
          {t("apply")}
        </button>
        {!whole && (
          <button
            type="button"
            onClick={() => {
              setFrom(0);
              setTo(last);
              if (data.time?.from || data.time?.to) onApply({ ...data, time: { column: col } });
            }}
            className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon"
          >
            {t("whole")}
          </button>
        )}
      </div>
    </section>
  );
}
