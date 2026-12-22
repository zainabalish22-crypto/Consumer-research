import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { AgentWorkspace } from "@/components/agent/AgentWorkspace";
import { StudioShell } from "@/components/studio/StudioShell";
import { brandName } from "@/config/brand";

// Depends on who is signed in, so it is never prebuilt.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: `Research Agent · ${brandName((await params).locale)} Studio` };
}

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!(await currentUser())) redirect(`/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/studio/agent/${id}`)}`);
  return (
    <StudioShell>
      <AgentWorkspace id={id} />
    </StudioShell>
  );
}
