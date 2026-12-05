import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { sha, type User } from "@/lib/auth";
import { mustConfirm, siteUrl, type Lang } from "@/lib/auth/email";
import { sql } from "@/lib/db";
import { compose, mailEnabled, sendMail } from "./mail";
import { roleOf } from "./studies";

/**
 * Sharing a study with a supervisor or co-researcher, as a viewer or an editor. Someone with an
 * account is added at once; someone without one gets an invitation (by email, or as a link the
 * owner copies while email isn't available) that expires after 14 days. An invitation is
 * accepted only by an account with the invited address.
 */
export type ShareRole = "viewer" | "editor";
export const isShareRole = (v: unknown): v is ShareRole => v === "viewer" || v === "editor";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INVITE_DAYS = 14;

export type Member = { userId: string; email: string; name: string; role: ShareRole };
export type Invite = { id: string; email: string; role: ShareRole; expiresAt: string; emailed: boolean };

/** Who has access. Invitations are listed for the owner only. */
export async function sharing(userId: string, studyId: string) {
  const role = await roleOf(userId, studyId);
  if (!role) return null;
  const owner = await sql<{ email: string; name: string }>`select u.email, u.name from studies s join users u on u.id = s.owner_id where s.id = ${studyId}`;
  const members = await sql<{ user_id: string; email: string; name: string; role: ShareRole }>`select m.user_id, u.email, u.name, m.role from study_members m join users u on u.id = m.user_id where m.study_id = ${studyId} order by m.added_at`;
  const invites =
    role === "owner"
      ? await sql<{ id: string; email: string; role: ShareRole; expires_at: unknown; emailed: boolean }>`select id, email, role, expires_at, emailed from study_invites where study_id = ${studyId} and expires_at > now() order by created_at`
      : [];
  return {
    role,
    owner: owner[0],
    members: members.map((m): Member => ({ userId: m.user_id, email: m.email, name: m.name, role: m.role })),
    invites: invites.map((i): Invite => ({ id: i.id, email: i.email, role: i.role, expiresAt: new Date(i.expires_at as string).toISOString(), emailed: i.emailed })),
    mail: mailEnabled(),
  };
}

export type ShareResult =
  | { result: "added"; emailed: boolean }
  | { result: "invited"; emailed: boolean; link?: string }
  | { error: "notFound" | "email" | "self" | "confirmEmail" | "role" };

async function studyName(studyId: string) {
  const r = await sql<{ name: string }>`select data->>'name' as name from studies where id = ${studyId}`;
  return r[0]?.name || "";
}

/** Shares the study with an address: adds the account, or invites the address. Owner only. */
export async function share(owner: User, studyId: string, rawEmail: unknown, role: unknown, lang: Lang): Promise<ShareResult> {
  if ((await roleOf(owner.id, studyId)) !== "owner") return { error: "notFound" };
  if (mustConfirm(owner)) return { error: "confirmEmail" };
  if (!isShareRole(role)) return { error: "role" };
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return { error: "email" };
  if (email === owner.email.toLowerCase()) return { error: "self" };
  const t = await getTranslations({ locale: lang, namespace: "email" });
  const name = await studyName(studyId);
  const from = owner.name || owner.email;

  const existing = await sql<{ id: string }>`select id from users where email = ${email}`;
  if (existing[0]) {
    await sql`insert into study_members (study_id, user_id, role) values (${studyId}, ${existing[0].id}, ${role})
      on conflict (study_id, user_id) do update set role = excluded.role`;
    await sql`delete from study_invites where study_id = ${studyId} and email = ${email}`;
    let emailed = false;
    try {
      emailed = await sendMail(
        compose({
          to: email,
          lang,
          subject: t("shared.subject", { study: name }),
          heading: t("shared.heading", { from, study: name }),
          paragraphs: [t(`shared.role.${role}`)],
          button: t("shared.button"),
          url: `${siteUrl()}/${lang}/studio/${studyId}`,
          footer: t("shared.footer"),
        }),
      );
    } catch (e) {
      console.error("share email failed", e instanceof Error ? e.message : e);
    }
    return { result: "added", emailed };
  }

  const token = randomBytes(32).toString("base64url");
  const link = `${siteUrl()}/${lang}/invite/${token}`;
  let emailed = false;
  try {
    emailed = await sendMail(
      compose({
        to: email,
        lang,
        subject: t("invite.subject", { study: name }),
        heading: t("invite.heading", { from, study: name }),
        paragraphs: [t(`shared.role.${role}`), t("invite.body", { email, days: INVITE_DAYS })],
        button: t("invite.button"),
        url: link,
        footer: t("invite.footer"),
      }),
    );
  } catch (e) {
    console.error("invite email failed", e instanceof Error ? e.message : e);
  }
  await sql`insert into study_invites (id, study_id, email, role, token_hash, emailed, expires_at)
    values (${randomUUID()}, ${studyId}, ${email}, ${role}, ${sha(token)}, ${emailed}, now() + make_interval(days => ${INVITE_DAYS}))
    on conflict (study_id, email) do update set role = excluded.role, token_hash = excluded.token_hash, emailed = excluded.emailed, created_at = now(), expires_at = excluded.expires_at`;
  // While email isn't available the owner sends the link themselves.
  return emailed ? { result: "invited", emailed } : { result: "invited", emailed, link };
}

/** Changes a member's role. Owner only. */
export async function setRole(owner: User, studyId: string, userId: string, role: unknown) {
  if ((await roleOf(owner.id, studyId)) !== "owner" || !isShareRole(role)) return false;
  await sql`update study_members set role = ${role} where study_id = ${studyId} and user_id = ${userId}`;
  return true;
}

/** Removes a member (the owner), or leaves a shared study (the member themselves). */
export async function removeMember(user: User, studyId: string, userId: string) {
  const role = await roleOf(user.id, studyId);
  if (role !== "owner" && user.id !== userId) return false;
  await sql`delete from study_members where study_id = ${studyId} and user_id = ${userId}`;
  return true;
}

export async function cancelInvite(owner: User, studyId: string, inviteId: string) {
  if ((await roleOf(owner.id, studyId)) !== "owner") return false;
  await sql`delete from study_invites where study_id = ${studyId} and id = ${inviteId}`;
  return true;
}

/** What an invitation link is for, or null when it is unknown or expired. */
export async function inviteInfo(token: string) {
  if (!token || token.length > 100) return null;
  const rows = await sql<{ study_id: string; email: string; role: ShareRole; name: string; owner: string }>`
    select i.study_id, i.email, i.role, s.data->>'name' as name, u.email as owner
    from study_invites i join studies s on s.id = i.study_id join users u on u.id = s.owner_id
    where i.token_hash = ${sha(token)} and i.expires_at > now()`;
  const r = rows[0];
  return r ? { studyId: r.study_id, email: r.email, role: r.role, study: r.name, owner: r.owner } : null;
}

/**
 * Accepts an invitation for the signed-in researcher, whose address must match. An emailed
 * invitation also confirms the address, since the link arrived in that inbox.
 */
export async function acceptInvite(user: User, token: string): Promise<{ studyId: string } | { error: "invalid" | "otherEmail" }> {
  const rows = await sql<{ id: string; study_id: string; email: string; role: ShareRole; emailed: boolean }>`select id, study_id, email, role, emailed from study_invites where token_hash = ${sha(token)} and expires_at > now()`;
  const inv = rows[0];
  if (!inv) return { error: "invalid" };
  if (inv.email !== user.email.toLowerCase()) return { error: "otherEmail" };
  await addMember(inv.study_id, user.id, inv.role);
  await sql`delete from study_invites where id = ${inv.id}`;
  if (inv.emailed) await sql`update users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${user.id}`;
  return { studyId: inv.study_id };
}

async function addMember(studyId: string, userId: string, role: ShareRole) {
  // The owner is never added as a member of their own study.
  await sql`insert into study_members (study_id, user_id, role)
    select ${studyId}, ${userId}, ${role} where not exists (select 1 from studies where id = ${studyId} and owner_id = ${userId})
    on conflict (study_id, user_id) do update set role = excluded.role`;
}

/** After an address is confirmed: every open invitation to it becomes access. */
export async function attachInvites(userId: string, email: string) {
  const rows = await sql<{ id: string; study_id: string; role: ShareRole }>`select id, study_id, role from study_invites where email = ${email.toLowerCase()} and expires_at > now()`;
  for (const r of rows) {
    await addMember(r.study_id, userId, r.role);
    await sql`delete from study_invites where id = ${r.id}`;
  }
}
