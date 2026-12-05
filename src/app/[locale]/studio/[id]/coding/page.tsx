import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { CodingScreen } from "@/components/coding/CodingScreen";
import { StudioShell } from "@/components/studio/StudioShell";
import { brandName } from "@/config/brand";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return { title: `${locale === "ar" ? "ترميز الإجابات" : "Code answers"} · ${brandName(locale)} Studio` };
}

/** Coding a study's open-ended answers (the researcher is the first coder). */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!(await currentUser())) redirect(`/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/studio/${id}/coding`)}`);
  return (
    <StudioShell>
      <CodingScreen id={id} />
    </StudioShell>
  );
}
