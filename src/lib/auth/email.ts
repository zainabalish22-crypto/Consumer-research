import "server-only";

import { randomBytes } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { sql } from "@/lib/db";
import { compose, mailEnabled, sendMail } from "@/lib/server/mail";
import { endAllSessions, hashPassword, sha, type User } from "./index";

/**
 * Email links: confirming a researcher's address and resetting a password. Each link is a
 * random token sent only by email; the database keeps its SHA-256. Links work once and expire
 * (confirmation after 7 days, reset after 1 hour).
 */
export type Lang = "en" | "ar";
type Kind = "confirm" | "reset";
const HOURS: Record<Kind, number> = { confirm: 24 * 7, reset: 1 };
/** At most this many emails of one kind per account per hour. */
const PER_HOUR = 3;

/** The site's address for links in emails. Never taken from the request, so it can't be spoofed. */
export const siteUrl = () => (process.env.SITE_URL || (process.env.VERCEL ? "https://www.asdaalab.com" : "http://localhost:3000")).replace(/\/$/, "");

/** Confirmation is required (to publish and share) only once emails can be sent. */
export const confirmationRequired = () => mailEnabled();
export const mustConfirm = (u: User) => confirmationRequired() && !u.confirmed;

async function newToken(userId: string, email: string, kind: Kind): Promise<string | "tooMany"> {
  const recent = await sql<{ n: number }>`select count(*)::int as n from email_tokens where user_id = ${userId} and kind = ${kind} and created_at > now() - interval '1 hour'`;
  if ((recent[0]?.n ?? 0) >= PER_HOUR) return "tooMany";
  const token = randomBytes(32).toString("base64url");
  await sql`insert into email_tokens (token_hash, user_id, kind, email, expires_at) values (${sha(token)}, ${userId}, ${kind}, ${email}, now() + make_interval(hours => ${HOURS[kind]}))`;
  return token;
}

/** Takes a valid, unused token (marking it used). */
async function takeToken(token: string, kind: Kind): Promise<{ userId: string; email: string } | null> {
  if (!token || token.length > 100) return null;
  const rows = await sql<{ user_id: string; email: string }>`update email_tokens set used_at = now()
    where token_hash = ${sha(token)} and kind = ${kind} and used_at is null and expires_at > now() returning user_id, email`;
  return rows[0] ? { userId: rows[0].user_id, email: rows[0].email } : null;
}

/** Whether a reset token is valid, without using it (to show the form). */
export async function resetTokenValid(token: string) {
  if (!token || token.length > 100) return false;
  const rows = await sql`select 1 from email_tokens where token_hash = ${sha(token)} and kind = 'reset' and used_at is null and expires_at > now()`;
  return rows.length > 0;
}

export type SendResult = "sent" | "tooMany" | "unavailable" | "failed";

/** Sends the confirmation email for the researcher's current address. */
export async function sendConfirmation(user: User, lang: Lang): Promise<SendResult> {
  if (!mailEnabled()) return "unavailable";
  const token = await newToken(user.id, user.email, "confirm");
  if (token === "tooMany") return "tooMany";
  const t = await getTranslations({ locale: lang, namespace: "email" });
  try {
    const sent = await sendMail(
      compose({
        to: user.email,
        lang,
        subject: t("confirm.subject"),
        heading: t("confirm.heading"),
        paragraphs: [t("confirm.body")],
        button: t("confirm.button"),
        url: `${siteUrl()}/${lang}/confirm-email/${token}`,
        footer: t("confirm.footer"),
      }),
    );
    return sent ? "sent" : "unavailable";
  } catch (e) {
    console.error("confirmation email failed", e instanceof Error ? e.message : e);
    return "failed";
  }
}

/**
 * Confirms the address the link was sent to (if it is still the account's address), then adds
 * any studies waiting for that address.
 */
export async function confirmEmail(token: string): Promise<boolean> {
  const used = await takeToken(token, "confirm");
  if (!used) return false;
  const rows = await sql<{ id: string }>`update users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${used.userId} and email = ${used.email} returning id`;
  if (!rows.length) return false;
  const { attachInvites } = await import("@/lib/server/sharing");
  await attachInvites(used.userId, used.email);
  return true;
}

/**
 * Sends a reset link when the address has an account. The reply is the same whether or not it
 * does, so the form can't be used to find out who has an account.
 */
export async function requestReset(email: string, lang: Lang): Promise<"done" | "unavailable"> {
  if (!mailEnabled()) return "unavailable";
  const rows = await sql<{ id: string; email: string }>`select id, email from users where email = ${email}`;
  const u = rows[0];
  if (!u) return "done";
  const token = await newToken(u.id, u.email, "reset");
  if (token === "tooMany") return "done";
  const t = await getTranslations({ locale: lang, namespace: "email" });
  try {
    await sendMail(
      compose({
        to: u.email,
        lang,
        subject: t("reset.subject"),
        heading: t("reset.heading"),
        paragraphs: [t("reset.body")],
        button: t("reset.button"),
        url: `${siteUrl()}/${lang}/reset-password/${token}`,
        footer: t("reset.footer"),
      }),
    );
  } catch (e) {
    console.error("reset email failed", e instanceof Error ? e.message : e);
  }
  return "done";
}

/**
 * Sets a new password from a reset link. Signs the account out everywhere, and confirms the
 * address (the link proves the researcher reads that inbox). Returns the user id to sign in.
 */
export async function resetPassword(token: string, password: string): Promise<string | null> {
  const used = await takeToken(token, "reset");
  if (!used) return null;
  const rows = await sql<{ id: string }>`update users set password_hash = ${await hashPassword(password)}, email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = ${used.userId} and email = ${used.email} returning id`;
  if (!rows.length) return null;
  await endAllSessions(used.userId);
  // Other reset links for this account stop working.
  await sql`update email_tokens set used_at = now() where user_id = ${used.userId} and kind = 'reset' and used_at is null`;
  return used.userId;
}
