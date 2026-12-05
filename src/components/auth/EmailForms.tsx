"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Link } from "@/i18n/navigation";
import { acceptInvitation, forgotPassword, setNewPassword, type ForgotState, type InviteState, type ResetState } from "@/lib/auth/actions";

const input = "w-full min-h-12 rounded-md border border-line-2 bg-void px-3 text-[16px] text-photon placeholder:text-faint focus:border-ice focus:outline-none";
const label = "flex flex-col gap-1.5 text-[13px] font-medium text-mist";
const submit = "tracked min-h-12 bg-photon px-6 font-semibold uppercase tracking-[0.05em] text-void hover:bg-white disabled:opacity-50";
const box = "flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-6";
const alert = "rounded-md border border-danger px-3 py-2 text-sm text-danger";

/** "Forgot your password?": asks for the address and sends a reset link. */
export function ForgotForm() {
  const t = useTranslations("auth.forgot");
  const a = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState<ForgotState, FormData>(forgotPassword, {});
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-light">{t("title")}</h1>
        <p className="text-dim">{t("intro")}</p>
      </div>
      {state.done ? (
        <p role="status" className="rounded-lg border border-line-2 bg-carbon p-6 leading-relaxed">
          {t("sent", { email: state.email ?? "" })}
        </p>
      ) : state.unavailable ? (
        <p role="status" className="rounded-lg border border-warn/60 bg-carbon p-6 leading-relaxed">
          {t("unavailable")}
        </p>
      ) : (
        <form action={action} className={box}>
          <input type="hidden" name="locale" value={locale} />
          <label className={label}>
            {a("email")}
            <input name="email" type="email" required dir="ltr" autoComplete="email" defaultValue={state.email} className={input} />
          </label>
          {state.error && (
            <p role="alert" className={alert}>
              {t(`errors.${state.error}`)}
            </p>
          )}
          <button type="submit" disabled={pending} className={submit}>
            {pending ? a("wait") : t("send")}
          </button>
        </form>
      )}
      <Link href="/sign-in" className="self-start text-sm text-ice underline underline-offset-4 hover:text-photon">
        {t("back")}
      </Link>
    </main>
  );
}

/** The new-password form opened from a reset link. */
export function ResetForm({ token }: { token: string }) {
  const t = useTranslations("auth.reset");
  const a = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState<ResetState, FormData>(setNewPassword, {});
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-light">{t("title")}</h1>
        <p className="text-dim">{t("intro")}</p>
      </div>
      <form action={action} className={box}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="token" value={token} />
        <label className={label}>
          {t("password")}
          <input name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" className={input} />
          <span className="font-normal text-faint">{a("passwordHint")}</span>
        </label>
        <label className={label}>
          {t("password2")}
          <input name="password2" type="password" required minLength={10} dir="ltr" autoComplete="new-password" className={input} />
        </label>
        {state.error && (
          <p role="alert" className={alert}>
            {t(`errors.${state.error}`)}
          </p>
        )}
        <button type="submit" disabled={pending} className={submit}>
          {pending ? a("wait") : t("save")}
        </button>
      </form>
    </main>
  );
}

/** Accepting a study invitation (the signed-in address matches it). */
export function AcceptInvite({ token }: { token: string }) {
  const t = useTranslations("auth.invite");
  const a = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState<InviteState, FormData>(acceptInvitation, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="token" value={token} />
      {state.error && (
        <p role="alert" className={alert}>
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${submit} self-start`}>
        {pending ? a("wait") : t("accept")}
      </button>
    </form>
  );
}
