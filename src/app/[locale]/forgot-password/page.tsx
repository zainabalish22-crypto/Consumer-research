import { getTranslations, setRequestLocale } from "next-intl/server";
import { ForgotForm } from "@/components/auth/EmailForms";
import { ToolShell } from "@/components/tools/ToolShell";
import { brandName } from "@/config/brand";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.forgot" });
  return { title: `${t("title")} · ${brandName(locale)}` };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return (
    <ToolShell>
      <ForgotForm />
    </ToolShell>
  );
}
