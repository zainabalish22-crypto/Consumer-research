import "server-only";

/**
 * Sending email from hello@asdaalab.com through Microsoft 365, using Microsoft Graph with an app
 * registration (client credentials), since Microsoft is retiring password-based SMTP sending.
 * Settings, all in Vercel: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET and MAIL_FROM.
 *
 * Without them, on a developer's computer, emails are written to a local log file instead
 * (outbox.log next to the local database) so every flow can be tried. On the hosted site
 * without them, nothing is sent and `mailEnabled()` is false: the pages then say email is not
 * available yet, and confirmation is not required.
 */
export type Mail = { to: string; subject: string; text: string; html: string };

const graph = () => {
  const { MS_TENANT_ID: tenant, MS_CLIENT_ID: client, MS_CLIENT_SECRET: secret, MAIL_FROM: from } = process.env;
  return tenant && client && secret && from ? { tenant, client, secret, from } : null;
};
const local = () => !process.env.VERCEL && !graph();

/** Whether emails can be sent (or, on a developer's computer, logged). */
export const mailEnabled = () => !!graph() || local();

let cached: { token: string; until: number } | null = null;
async function accessToken(c: NonNullable<ReturnType<typeof graph>>) {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.client, client_secret: c.secret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`mail sign-in failed: ${body.error ?? res.status}`);
  cached = { token: body.access_token, until: Date.now() + (body.expires_in ?? 3000) * 1000 };
  return cached.token;
}

/** Sends one email. Returns false when sending is not set up; throws when sending fails. */
export async function sendMail(m: Mail): Promise<boolean> {
  const c = graph();
  if (c) {
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(c.from)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken(c)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: { subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: [{ emailAddress: { address: m.to } }] },
        saveToSentItems: false,
      }),
    });
    if (!res.ok) throw new Error(`mail not sent: ${res.status}`);
    return true;
  }
  if (local()) {
    const { appendFile, mkdir } = await import("node:fs/promises");
    const { homedir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = join(process.env.LOCALAPPDATA || homedir(), "asdaa-lab-dev");
    await mkdir(dir, { recursive: true });
    const entry = `----- ${new Date().toISOString()}\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n\n`;
    await appendFile(join(dir, "outbox.log"), entry, "utf8");
    console.log(`[mail] logged to outbox.log: "${m.subject}" to ${m.to}`);
    return true;
  }
  return false;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * A plain branded email: a heading, paragraphs, one button and the link written out (some
 * mail apps hide buttons). Arabic emails are right to left.
 */
export function compose(o: { to: string; lang: "en" | "ar"; subject: string; heading: string; paragraphs: string[]; button: string; url: string; footer: string }): Mail {
  const dir = o.lang === "ar" ? "rtl" : "ltr";
  const html = `<!doctype html><html lang="${o.lang}" dir="${dir}"><body style="margin:0;padding:24px;background:#f4f4f2;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#15171a">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;padding:28px" dir="${dir}">
<p style="margin:0 0 20px;font-size:13px;letter-spacing:.12em;color:#5b6067">${o.lang === "ar" ? "أصداء لاب" : "ASDAA LAB"}</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:600">${esc(o.heading)}</h1>
${o.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6">${esc(p)}</p>`).join("\n")}
<p style="margin:24px 0"><a href="${esc(o.url)}" style="display:inline-block;background:#15171a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:600">${esc(o.button)}</a></p>
<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:#5b6067;word-break:break-all" dir="ltr">${esc(o.url)}</p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#80858c">${esc(o.footer)}</p>
</div></body></html>`;
  const text = [o.heading, "", ...o.paragraphs.flatMap((p) => [p, ""]), `${o.button}: ${o.url}`, "", o.footer].join("\n");
  return { to: o.to, subject: o.subject, text, html };
}
