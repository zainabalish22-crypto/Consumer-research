import { getTranslations, setRequestLocale } from "next-intl/server";
import { AcceptInvite } from "@/components/auth/EmailForms";
import { ToolShell } from "@/components/tools/ToolShell";
import { brandName } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { currentUser } from "@/lib/auth";
import { inviteInfo } from "@/lib/server/sharing";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.invite" });
  return { title: `${t("title")} · ${brandName(locale)}`, robots: { index: false }, referrer: "no-referrer" as const };
}

/**
 * An invitation to a study. Signed out: sign up or sign in with the invited address, then come
 * back here. Signed in with that address: accept. With another address: say so.
 */
export default async function Page({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth.invite");
  const [info, user] = await Promise.all([inviteInfo(token).catch(() => null), currentUser().catch(() => null)]);
  const here = `/${locale}/invite/${token}`;
  const link = "text-ice underline underline-offset-4 hover:text-photon";
  return (
    <ToolShell>
      <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-12">
        {!info ? (
          <>
            <h1 className="font-display text-3xl font-light">{t("invalidTitle")}</h1>
            <p className="text-dim">{t("invalid")}</p>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-light">{t("title")}</h1>
            <p className="leading-relaxed text-mist">
              {t("body", { owner: info.owner, study: info.study || "—" })} {t(`role.${info.role}`)}
            </p>
            <p className="text-sm text-dim">
              {t("for")}{" "}
              <strong dir="ltr" className="font-semibold text-photon">
                {info.email}
              </strong>
            </p>
            {!user ? (
              <div className="flex flex-col gap-3 rounded-lg border border-line-2 bg-carbon p-6">
                <p className="text-sm leading-relaxed text-dim">{t("signedOut")}</p>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <Link href={{ pathname: "/sign-up", query: { next: here } }} className={link}>
                    {t("signUp")}
                  </Link>
                  <Link href={{ pathname: "/sign-in", query: { next: here } }} className={link}>
                    {t("signIn")}
                  </Link>
                </div>
              </div>
            ) : user.email.toLowerCase() !== info.email ? (
              <p role="alert" className="rounded-md border border-warn/60 bg-carbon p-4 text-sm leading-relaxed">
                {t("otherEmail", { email: user.email })}
              </p>
            ) : (
              <AcceptInvite token={token} />
            )}
          </>
        )}
      </main>
    </ToolShell>
  );
}
