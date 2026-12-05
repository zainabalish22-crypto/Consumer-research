"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import {
  codingApi,
  datasetFromCoding,
  type OwnerCoding,
} from "@/lib/coding/client";
import { SHARES } from "@/lib/coding/units";
import { setDataset } from "@/lib/sentiment/session";
import type { L10n, Lang } from "@/lib/study/types";
import { CodingCard } from "./CodingCard";

const panel =
  "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";
const btn =
  "min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40";
const primary =
  "min-h-12 rounded-md bg-photon px-6 font-semibold text-void hover:bg-white disabled:opacity-40";
const tx = (v: L10n | undefined, L: Lang) => v?.[L] || v?.en || v?.ar || "";

/**
 * The researcher's coding screen for one study: which questions to code and how many answers
 * the second coder gets, the second coder's private link, the researcher's own coding (as the
 * first coder), and the way on to the sentiment results.
 */
export function CodingScreen({ id }: { id: string }) {
  const t = useTranslations("coding");
  const locale = useLocale() as Lang;
  const router = useRouter();
  const [data, setData] = useState<OwnerCoding | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nothingCoded, setNothingCoded] = useState(false);

  const load = useCallback(
    () =>
      codingApi
        .load(id)
        .then(setData, (e) =>
          e.message === "notFound" ? setData(null) : setError(true),
        ),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(false);
    try {
      await fn();
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const onSave = useCallback(
    (pairs: Parameters<typeof codingApi.label>[2]) =>
      codingApi.label(id, 1, pairs),
    [id],
  );
  // The card keeps its own copy of the labels; it is remounted when the set of answers changes.
  const unitsKey = useMemo(
    () =>
      data ? `${data.setup?.questions.join(",")}|${data.units.length}` : "",
    [data],
  );

  if (data === undefined)
    return error ? (
      <p role="alert" className="text-danger">
        {t("loadFailed")}
      </p>
    ) : (
      <p className="text-dim">{t("loading")}</p>
    );
  if (data === null) return <p className="text-dim">{t("notFound")}</p>;

  const setup = data.setup;
  // A viewer can see the coding and open the results, but not change anything.
  const canCode = data.role !== "viewer";
  const chosen = new Set(setup?.questions ?? []);
  const share = setup?.share ?? 100;
  const double = data.units.filter((u) => u.double);
  const c2 = double.filter((u) => data.labels[2][u.id]).length;
  const url = data.link
    ? `${window.location.origin}/${locale}/code/${data.link}`
    : "";

  const toggle = (v: string) => {
    const next = new Set(chosen);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    // Keep the study's own question order.
    void act(() =>
      codingApi.saveSetup(
        id,
        data.questions.map((q) => q.variable).filter((x) => next.has(x)),
        share,
      ),
    );
  };

  const results = async () => {
    setBusy(true);
    try {
      const fresh = await codingApi.load(id);
      const d = datasetFromCoding(fresh);
      if (!d.rows.length) {
        setNothingCoded(true);
        setBusy(false);
        return;
      }
      setDataset(d);
      router.push("/tools/sentiment/results");
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <Link
          href={`/studio/${id}`}
          className="self-start text-sm text-ice hover:text-photon"
        >
          <span className="rtl:hidden">← </span>
          {t("back")}
          <span className="ltr:hidden"> →</span>
        </Link>
        <h1 className="font-display text-3xl font-light">{t("title")}</h1>
        <p className="text-mist" dir="auto">
          {data.study.name}
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-dim">
          {t("intro")}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-danger px-4 py-3 text-sm text-danger"
        >
          {t("actionFailed")}
        </p>
      )}

      <section className={panel} aria-labelledby="setup-h">
        <h2 id="setup-h" className={h2}>
          {t("setupTitle")}
        </h2>
        {data.questions.length === 0 ? (
          <p className="text-sm text-dim">{t("noQuestions")}</p>
        ) : (
          <>
            <fieldset
              className="flex flex-col gap-1"
              disabled={busy || !canCode}
            >
              <legend className="mb-2 text-sm text-mist">
                {t("questionsLabel")}
              </legend>
              {data.questions.map((q) => (
                <label
                  key={q.variable}
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]"
                >
                  <input
                    type="checkbox"
                    checked={chosen.has(q.variable)}
                    onChange={() => toggle(q.variable)}
                    className="h-5 w-5 shrink-0 accent-[#FF6A2B]"
                  />
                  <span dir="auto">{tx(q.text, locale) || q.variable}</span>
                  <span className="font-mono text-xs text-faint" dir="ltr">
                    {q.variable}
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1.5 text-sm text-mist sm:w-72">
              {t("shareLabel")}
              <select
                value={share}
                disabled={busy || !setup || !canCode}
                onChange={(e) =>
                  void act(() =>
                    codingApi.saveSetup(
                      id,
                      setup?.questions ?? [],
                      Number(e.target.value),
                    ),
                  )
                }
                className="min-h-11 rounded-md border border-line-2 bg-void px-3 text-[15px] text-photon focus:border-ice focus:outline-none"
              >
                {SHARES.map((s) => (
                  <option key={s} value={s}>
                    {s === 100 ? t("shareAll") : t("sharePct", { n: s })}
                  </option>
                ))}
              </select>
              <span className="text-xs text-faint">{t("shareHint")}</span>
            </label>
            {setup && (
              <p className="text-sm text-mist">
                {t("counts", { n: data.units.length, k: double.length })}
              </p>
            )}
          </>
        )}
      </section>

      {setup && setup.questions.length > 0 && (
        <>
          {canCode && (
            <section className={panel} aria-labelledby="c2-h">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="c2-h" className={h2}>
                  {t("coder2Title")}
                </h2>
                <span className="font-mono text-xs text-faint">
                  {t("coder2Progress", { done: c2, total: double.length })}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-dim">
                {t("coder2Hint")}
              </p>
              {data.link ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    <input
                      readOnly
                      value={url}
                      dir="ltr"
                      aria-label={t("linkLabel")}
                      onFocus={(e) => e.target.select()}
                      className="min-h-11 min-w-0 flex-1 rounded-md border border-line-2 bg-void px-3 font-mono text-sm text-photon"
                    />
                    <button
                      type="button"
                      className={btn}
                      onClick={() =>
                        navigator.clipboard.writeText(url).then(() => {
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 2000);
                        })
                      }
                    >
                      {copied ? t("copied") : t("copy")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      className={btn}
                      onClick={() =>
                        window.confirm(t("confirmNewLink")) &&
                        act(() => codingApi.link(id, true))
                      }
                    >
                      {t("newLink")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className={btn}
                      onClick={() => act(() => codingApi.link(id, false))}
                    >
                      {t("linkOff")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className={`${btn} border-transparent text-ice`}
                      onClick={() => act(async () => undefined)}
                    >
                      {t("refresh")}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy || double.length === 0}
                  className={`${btn} self-start`}
                  onClick={() => act(() => codingApi.link(id, true))}
                >
                  {t("makeLink")}
                </button>
              )}
            </section>
          )}

          {canCode ? (
            <section className="flex flex-col gap-4" aria-labelledby="c1-h">
              <div className="flex flex-col gap-1">
                <h2 id="c1-h" className={h2}>
                  {t("coder1Title")}
                </h2>
                <p className="text-sm leading-relaxed text-dim">
                  {t("coder1Hint")}
                </p>
              </div>
              <CodingCard
                key={unitsKey}
                units={data.units}
                questions={data.questions}
                labels={data.labels[1]}
                onSave={onSave}
              />
            </section>
          ) : (
            <p className="rounded-md border border-line-2 bg-carbon px-4 py-3 text-sm text-mist">
              {t("viewerNote")}
            </p>
          )}

          <section className={panel} aria-labelledby="res-h">
            <h2 id="res-h" className={h2}>
              {t("resultsTitle")}
            </h2>
            <p className="text-sm leading-relaxed text-dim">
              {t("resultsHint")}
            </p>
            {nothingCoded && (
              <p role="alert" className="text-sm text-warn">
                {t("codeFirst")}
              </p>
            )}
            <button
              type="button"
              disabled={busy || data.units.length === 0}
              onClick={results}
              className={`${primary} self-start`}
            >
              {t("seeResults")}
            </button>
          </section>
        </>
      )}
    </div>
  );
}
