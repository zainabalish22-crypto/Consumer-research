"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { anonymiseTable, type AnonCounts } from "@/lib/tools/anonymise";
import { toCsv } from "@/lib/tools/csv";

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * "Anonymise" on the upload step of both analysis tools. Runs on this device: account names
 * and @mentions become codes (the same account, the same code), emails and phone numbers in the
 * text are removed, and the code key is downloaded to keep separately. Nothing is sent anywhere.
 */
export function AnonymisePanel({
  header,
  rows,
  accountCols,
  textCols,
  done,
  onDone,
}: {
  header: string[];
  rows: string[][];
  accountCols: string[];
  textCols: string[];
  /** Counts from an earlier run, or null when the file has not been anonymised. */
  done: AnonCounts | null;
  onDone: (rows: string[][], counts: AnonCounts) => void;
}) {
  const t = useTranslations("tools.anon");
  const [busy, setBusy] = useState(false);
  const nothing = accountCols.length === 0 && textCols.length === 0;

  function run() {
    setBusy(true);
    // Let the button show "working" before a large file blocks the page for a moment.
    setTimeout(() => {
      const r = anonymiseTable(header, rows, accountCols, textCols);
      if (r.key.length) save("account-key-KEEP-PRIVATE.csv", toCsv([["code", "account"], ...r.key]));
      onDone(r.rows, r.counts);
      setBusy(false);
    }, 30);
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6" aria-labelledby="anon-h">
      <div className="flex flex-col gap-1">
        <h2 id="anon-h" className="font-display text-xl">
          {t("title")}
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-dim">{t("hint")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={run} disabled={nothing || !!done || busy} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40">
          {busy ? t("working") : t("button")}
        </button>
        <span role="status" className="text-sm text-mist">
          {nothing ? t("needsColumn") : done ? t("done", { accounts: done.accounts, mentions: done.mentions, emails: done.emails, phones: done.phones }) : ""}
        </span>
      </div>
      {done && done.accounts > 0 && <p className="text-xs text-faint">{t("keyNote")}</p>}
    </section>
  );
}
