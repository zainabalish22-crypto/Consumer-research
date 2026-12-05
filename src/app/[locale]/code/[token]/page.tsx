import { setRequestLocale } from "next-intl/server";
import { CoderScreen } from "@/components/coding/CoderScreen";

export const metadata = { title: "Coding", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The second coder's private link: /en/code/<token> or /ar/code/<token>. */
export default async function Page({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return <CoderScreen token={token} />;
}
