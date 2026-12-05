"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type Me = { email: string; confirmed: boolean; confirmRequired: boolean } | null;
type Sent = "idle" | "sending" | "sent" | "tooMany" | "unavailable" | "failed";

/** Who is signed in and whether the address is confirmed (from /api/auth/me). */
export function useMe() {
  const [me, setMe] = useState<Me | undefined>(undefined);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => setMe(b.user ?? null), () => setMe(null));
  }, []);
  return me;
}

/** "Send the email again", with the result announced. */
function Resend() {
  const t = useTranslations("auth.confirm");
  const locale = useLocale();
  const [sent, setSent] = useState<Sent>("idle");
  const send = async () => {
    setSent("sending");
    try {
      const r = await fetch("/api/auth/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: locale }) });
      const b = await r.json();
      setSent(r.ok ? (b.result === "confirmed" ? "sent" : b.result) : "failed");
    } catch {
      setSent("failed");
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" disabled={sent === "sending"} onClick={send} className="min-h-11 font-semibold text-ice underline underline-offset-4 hover:text-photon disabled:opacity-50">
        {t("resend")}
      </button>
      {sent !== "idle" && sent !== "sending" && (
        <span role="status" className={sent === "sent" ? "text-ok" : "text-warn"}>
          {t(`resendResult.${sent}`)}
        </span>
      )}
    </span>
  );
}

/** The studio's reminder, shown until the address is confirmed (only once email works). */
export function ConfirmBanner() {
  const t = useTranslations("auth.confirm");
  const me = useMe();
  if (!me || me.confirmed || !me.confirmRequired) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-warn/50 bg-carbon px-4 py-2 text-[13px] sm:px-8">
      <span>{t("banner", { email: me.email })}</span>
      <Resend />
    </div>
  );
}

/** The account page's line about the address. */
export function EmailStatus() {
  const t = useTranslations("auth.confirm");
  const me = useMe();
  if (!me) return null;
  if (me.confirmed) return <p className="text-sm text-ok">{t("statusConfirmed")}</p>;
  if (!me.confirmRequired) return <p className="text-sm text-faint">{t("statusLater")}</p>;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="text-warn">{t("statusPending")}</p>
      <Resend />
    </div>
  );
}
