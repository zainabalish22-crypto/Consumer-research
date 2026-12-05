import { getTranslations, setRequestLocale } from "next-intl/server";
import { ToolShell } from "@/components/tools/ToolShell";
import { brandName } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { currentUser } from "@/lib/auth";
import { confirmEmail } from "@/lib/auth/email";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.confirm" });
  return { title: `${t("title")} · ${brandName(locale)}`, robots: { index: false }, referrer: "no-referrer" as const };
}

/** Opened from the confirmation email: confirms the address. */
export default async function Page({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth.confirm");
  // A used link opened again (a reload, the language switch) by a confirmed account is fine.
  const ok = (await confirmEmail(token).catch(() => false)) || !!(await currentUser().catch(() => null))?.confirmed;
  return (
    <ToolShell>
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-12">
        <h1 className="font-display text-3xl font-light">{ok ? t("done") : t("failedTitle")}</h1>
        <p className="text-dim">{ok ? t("doneBody") : t("failed")}</p>
        <Link href={ok ? "/studio" : "/account"} className="self-start text-ice underline underline-offset-4 hover:text-photon">
          {ok ? t("toStudio") : t("toAccount")}
        </Link>
      </main>
    </ToolShell>
  );
}
