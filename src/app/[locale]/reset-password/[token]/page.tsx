import { getTranslations, setRequestLocale } from "next-intl/server";
import { ResetForm } from "@/components/auth/EmailForms";
import { ToolShell } from "@/components/tools/ToolShell";
import { brandName } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { resetTokenValid } from "@/lib/auth/email";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.reset" });
  return { title: `${t("title")} · ${brandName(locale)}`, robots: { index: false }, referrer: "no-referrer" as const };
}

/** Opened from a reset email. The link is used only when the new password is saved. */
export default async function Page({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth.reset");
  const valid = await resetTokenValid(token).catch(() => false);
  return (
    <ToolShell>
      {valid ? (
        <ResetForm token={token} />
      ) : (
        <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-12">
          <h1 className="font-display text-3xl font-light">{t("expiredTitle")}</h1>
          <p className="text-dim">{t("expired")}</p>
          <Link href="/forgot-password" className="self-start text-ice underline underline-offset-4 hover:text-photon">
            {t("again")}
          </Link>
        </main>
      )}
    </ToolShell>
  );
}
