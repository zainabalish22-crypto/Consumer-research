"use server";

import { redirect } from "next/navigation";
import { checkCredentials, clearFailures, createUser, currentUser, endSession, normalizeEmail, recordFailure, safeNext, startSession, tooManyAttempts } from "./index";
import { requestReset, resetPassword, sendConfirmation } from "./email";
import { acceptInvite } from "@/lib/server/sharing";

/** Error codes; the pages show the matching message in the reader's language. */
export type AuthError = "email" | "password" | "exists" | "wrong" | "locked" | "failed";
export type AuthState = { error?: AuthError; email?: string; name?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const locale = (form: FormData) => (form.get("locale") === "ar" ? "ar" : "en");

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  const password = String(form.get("password") ?? "");
  const keep = { email, name };
  if (!EMAIL.test(email) || email.length > 254) return { ...keep, error: "email" };
  if (password.length < 10 || password.length > 200) return { ...keep, error: "password" };
  try {
    const user = await createUser(email, name, password);
    if (!user) return { ...keep, error: "exists" };
    await startSession(user.id);
    // The confirmation email; a failure here does not stop the account being created.
    await sendConfirmation(user, locale(form)).catch(() => undefined);
  } catch (e) {
    console.error("sign-up failed", e instanceof Error ? e.message : e);
    return { ...keep, error: "failed" };
  }
  redirect(safeNext(String(form.get("next") ?? ""), `/${locale(form)}/tools`));
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  const password = String(form.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { email, error: "wrong" };
  try {
    if (await tooManyAttempts(email)) return { email, error: "locked" };
    const user = await checkCredentials(email, password);
    if (!user) {
      await recordFailure(email);
      return { email, error: "wrong" };
    }
    await clearFailures(email);
    await startSession(user.id);
  } catch (e) {
    console.error("sign-in failed", e instanceof Error ? e.message : e);
    return { email, error: "failed" };
  }
  redirect(safeNext(String(form.get("next") ?? ""), `/${locale(form)}/tools`));
}

export async function signOut(form: FormData) {
  await endSession();
  redirect(`/${locale(form)}/tools`);
}

export type ForgotState = { done?: boolean; unavailable?: boolean; error?: "email" | "failed"; email?: string };

/** Sends a reset link. The reply never says whether the address has an account. */
export async function forgotPassword(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  if (!EMAIL.test(email) || email.length > 254) return { email, error: "email" };
  try {
    return (await requestReset(email, locale(form))) === "unavailable" ? { email, unavailable: true } : { email, done: true };
  } catch (e) {
    console.error("reset request failed", e instanceof Error ? e.message : e);
    return { email, error: "failed" };
  }
}

export type ResetState = { error?: "password" | "mismatch" | "expired" | "failed" };

/** Sets the new password from a reset link, then signs in. */
export async function setNewPassword(_prev: ResetState, form: FormData): Promise<ResetState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  if (password.length < 10 || password.length > 200) return { error: "password" };
  if (password !== String(form.get("password2") ?? "")) return { error: "mismatch" };
  let userId: string | null;
  try {
    userId = await resetPassword(token, password);
    if (userId) await startSession(userId);
  } catch (e) {
    console.error("password reset failed", e instanceof Error ? e.message : e);
    return { error: "failed" };
  }
  if (!userId) return { error: "expired" };
  redirect(`/${locale(form)}/studio?reset=1`);
}

export type InviteState = { error?: "invalid" | "otherEmail" | "signIn" | "failed" };

/** Accepts a study invitation for the signed-in researcher and opens the study. */
export async function acceptInvitation(_prev: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  let studyId: string;
  try {
    const user = await currentUser();
    if (!user) return { error: "signIn" };
    const r = await acceptInvite(user, token);
    if ("error" in r) return { error: r.error };
    studyId = r.studyId;
  } catch (e) {
    console.error("accept invite failed", e instanceof Error ? e.message : e);
    return { error: "failed" };
  }
  redirect(`/${locale(form)}/studio/${encodeURIComponent(studyId)}`);
}
