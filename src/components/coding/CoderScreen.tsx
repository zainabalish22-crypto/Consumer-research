"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Wordmark } from "@/components/site/Logo";
import { Link } from "@/i18n/navigation";
import { codingApi, type CoderCoding } from "@/lib/coding/client";
import { CodingCard } from "./CodingCard";

/**
 * The second coder's page, reached through the researcher's private link. No account: they see
 * only the answers drawn for them and their own labels, never the researcher's.
 */
export function CoderScreen({ token }: { token: string }) {
  const t = useTranslations("coding");
  const locale = useLocale();
  const [data, setData] = useState<CoderCoding | null | undefined>(undefined);
  const [error, setError] = useState(false);
  useEffect(() => {
    codingApi.coderLoad(token).then(setData, (e) => (e.message === "notFound" ? setData(null) : setError(true)));
  }, [token]);
  const onSave = useCallback((pairs: Parameters<typeof codingApi.coderLabel>[1]) => codingApi.coderLabel(token, pairs), [token]);
  const other = locale === "ar" ? "en" : "ar";

  return (
    <div className="min-h-dvh bg-void text-photon">
      <header className="flex items-center gap-4 border-b border-line px-4 py-4 sm:px-8">
        <Wordmark />
        <Link href={`/code/${token}`} locale={other} lang={other} className="ms-auto px-3 py-3 text-sm hover:text-signal">
          {t("otherLanguage")}
        </Link>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
        {data === undefined ? (
          error ? (
            <p role="alert" className="text-danger">
              {t("loadFailed")}
            </p>
          ) : (
            <p className="text-dim">{t("loading")}</p>
          )
        ) : data === null ? (
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-light">{t("linkGoneTitle")}</h1>
            <p className="text-dim">{t("linkGone")}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <h1 className="font-display text-3xl font-light">{t("coderTitle")}</h1>
              <p className="text-mist" dir="auto">
                {data.study.name}
              </p>
              <p className="max-w-2xl text-sm leading-relaxed text-dim">{t("coderIntro")}</p>
              <ul className="flex max-w-2xl list-disc flex-col gap-1 ps-5 text-sm leading-relaxed text-dim">
                <li>{t("guide.positive")}</li>
                <li>{t("guide.neutral")}</li>
                <li>{t("guide.negative")}</li>
              </ul>
            </div>
            <CodingCard units={data.units} questions={data.questions} labels={data.labels} onSave={onSave} />
          </>
        )}
      </main>
    </div>
  );
}
