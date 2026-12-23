"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { buildRecords, compare, GROUP_KEYS, summarise } from "@/lib/sentiment/aggregate";
import { claudeCheckState, sentimentWriteup } from "@/lib/sentiment/writeup";
import { DOCX_TYPE, writeDocx } from "@/lib/tools/docx";
import { agreementOf, byRow } from "./SentimentReview";
import { dataCsv, dataRows, methodNote, summaryCsv, summaryRows, type Strings } from "@/lib/sentiment/exporter";
import { noteRows, writeXlsx, XLSX_TYPE } from "@/lib/tools/xlsx";
import { CHECK_COL, CLAUDE_COL, getDataset, type SentimentDataset } from "@/lib/sentiment/session";

const panel = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const h2 = "font-display text-xl";

/** Column names and fixed words in the CSV files are English, so they match analysis software. */
const CSV_WORDS = {
  headers: {
    row: "row",
    text: "text",
    final: "final_label",
    first: "coder1_label",
    second: "coder2_label",
    source: "final_source",
    date: "date",
    group: { category: "category", account: "account", language: "language", dialect: "dialect_or_country" },
  },
  source: { first: "coder1", second: "coder2", researcher: "researcher", none: "not_counted" },
  status: { counted: "counted", blank: "no_label", unrecognised: "label_not_recognised" },
  sentiment: { positive: "positive", neutral: "neutral", negative: "negative" },
  summary: { metric: "metric", value: "value", group: "group", n: "texts", mean: "net", positive: "positive", neutral: "neutral", negative: "negative" },
  metrics: { texts: "texts_counted", net: "net_sentiment", alpha: "krippendorff_alpha", percent: "percent_agreement", pairs: "texts_coded_by_both", disagreements: "disagreements", left: "not_counted", test: "chi_square_test", p: "p", v: "cramers_v" },
};

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Final data, summary and a method note: exactly what was counted, with the agreement figures. */
export function SentimentExport() {
  const t = useTranslations("tools.review");
  const locale = useLocale();
  const [data, setData] = useState<SentimentDataset | null | undefined>(undefined);
  useEffect(() => setData(getDataset()), []);

  if (data === undefined) return null;
  if (!data)
    return (
      <section className={panel}>
        <h2 className={h2}>{t("noData")}</h2>
        <Link href="/tools/sentiment/upload" className="tracked inline-flex min-h-12 items-center self-start bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white">
          {t("noDataAction")}
        </Link>
      </section>
    );

  const built = buildRecords(data);
  const numeric = built.numeric;
  const total = summarise(built.records, numeric);
  const ag = agreementOf(data, built.records);
  const leftOut = built.blank + built.unread;
  const slug = data.fileName.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "sentiment";
  // Only while Claude's column is the label in use; the researcher may have chosen another.
  const auto = data.auto && data.mapping.label === CLAUDE_COL ? { ...data.auto, sample: data.auto.sample?.length ?? 0 } : undefined;
  // The check's column counts as the check only when a sample was drawn; a file can have a column of that name.
  const secondCoder = !!data.mapping.label2 && !(data.mapping.label2 === CHECK_COL && data.auto?.sample);
  const strings: Strings = {
    ...CSV_WORDS,
    note: {
      title: t("noteTitle"),
      generated: t("noteGenerated"),
      file: t("noteFile"),
      method: t.raw("noteMethod") as string[],
      claude: auto
        ? [
            t("noteClaude.labelled", { models: auto.models.join(locale === "ar" ? "، " : ", "), n: auto.labelled }),
            t(`noteClaude.${claudeCheckState(auto.sample, ag, secondCoder)}`, { k: ag?.pairs ?? 0, size: auto.sample }),
          ]
        : [],
      agreement: t("noteAgreement"),
      // The reading of alpha in the note uses the same plain wording as the results page.
      alphaReading: { none: t("alphaReading.none"), poor: t("alphaReading.poor"), fair: t("alphaReading.fair"), good: t("alphaReading.good"), strong: t("alphaReading.strong") },
      cautions: t.raw("noteCautions") as string[],
      none: t("noteNone"),
      labels: t.raw("noteLabels") as Strings["note"]["labels"],
    },
  };
  const when = new Date().toISOString().slice(0, 16).replace("T", " ");
  const dataFile = () => save(`${slug}-final-data.csv`, dataCsv(data, byRow(built.records), strings), "text/csv");
  const summaryFile = () => save(`${slug}-summary.csv`, summaryCsv(data, built.records, numeric, ag, leftOut, strings), "text/csv");
  const workbook = () => {
    const bytes = writeXlsx([
      { name: "final_data", rows: dataRows(data, byRow(built.records), strings) },
      { name: "summary", rows: summaryRows(data, built.records, numeric, ag, leftOut, strings) },
      { name: t("noteSheet"), rows: noteRows(methodNote(data, total, ag, numeric, strings, when)), rtl: locale === "ar", widths: [120] },
    ]);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-sentiment.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const writeup = (lang: "en" | "ar") => {
    const blocks = sentimentWriteup(
      {
        fileName: data.fileName,
        rows: data.rows.length,
        total,
        numeric,
        leftOut,
        ag,
        auto,
        secondCoder,
        resolvedCount: data.resolved.length,
        comparisons: GROUP_KEYS.filter((k) => data.mapping[k]).map((k) => compare(built.records, k, numeric)),
        when: new Date().toISOString().slice(0, 10),
      },
      lang,
    );
    const bytes = writeDocx({ rtl: lang === "ar", lang, blocks });
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: DOCX_TYPE }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-methods-results-${lang}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const noteFile = () => save(`${slug}-method-note.md`, methodNote(data, total, ag, numeric, strings, when), "text/markdown");

  return (
    <section className={panel} aria-labelledby="exp-h">
      <div className="flex flex-col gap-1">
        <h2 id="exp-h" className={h2}>
          {t("exportTitle")}
        </h2>
        <p className="text-sm leading-relaxed text-dim">{t("exportHint")}</p>
      </div>
      <button type="button" onClick={workbook} disabled={built.records.length === 0} className="min-h-12 self-start rounded-md bg-photon px-6 font-semibold text-void hover:bg-white disabled:opacity-40">
        {t("btnExcel")}
      </button>
      <p className="text-sm leading-relaxed text-dim">{t("excelHint")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <button type="button" onClick={dataFile} disabled={built.records.length === 0} className="min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
          {t("btnData")}
        </button>
        <button type="button" onClick={summaryFile} disabled={built.records.length === 0} className="min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
          {t("btnSummary")}
        </button>
        <button type="button" onClick={noteFile} disabled={built.records.length === 0} className="min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
          {t("btnMethod")}
        </button>
      </div>
      <div className="flex flex-col gap-2 border-t border-line-2 pt-4">
        <h3 className="font-display text-lg">{t("writeupTitle")}</h3>
        <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("writeupHint")}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => writeup("en")} disabled={built.records.length === 0} className="min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
            {t("writeupEn")}
          </button>
          <button type="button" onClick={() => writeup("ar")} disabled={built.records.length === 0} className="min-h-12 rounded-md border border-line-3 px-4 font-semibold hover:border-photon disabled:opacity-40">
            {t("writeupAr")}
          </button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-faint">{t("exportNote")}</p>
    </section>
  );
}
