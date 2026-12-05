"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { repo, RepoError, type Sharing } from "@/lib/study/repo";
import { Button, inputCls } from "./ui";

type Role = "viewer" | "editor";

/**
 * Who a study is shared with. The owner adds people by email as viewers or editors, changes
 * roles, removes people and cancels invitations. Others see the list and can leave.
 */
export function SharePanel({ studyId, myEmail }: { studyId: string; myEmail?: string }) {
  const t = useTranslations("studio.share");
  const locale = useLocale();
  const router = useRouter();
  const [data, setData] = useState<Sharing | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => repo.sharing(studyId).then(setData, () => setMsg({ kind: "error", text: t("loadFailed") })), [studyId, t]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await load();
    } catch (e) {
      const code = e instanceof RepoError ? e.code : "failed";
      setMsg({ kind: "error", text: t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.failed") });
    } finally {
      setBusy(false);
    }
  };

  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!to) return;
    setLink(null);
    void run(async () => {
      const r = await repo.share(studyId, to, role, locale);
      setEmail("");
      if (r.result === "added") setMsg({ kind: "ok", text: t(r.emailed ? "addedEmailed" : "added", { email: to }) });
      else if (r.emailed) setMsg({ kind: "ok", text: t("invitedEmailed", { email: to }) });
      else {
        setMsg({ kind: "ok", text: t("invitedLink", { email: to }) });
        setLink(r.link ?? null);
      }
    });
  };

  if (!data) return msg ? <p className="text-sm text-danger">{msg.text}</p> : <p className="text-sm text-dim">{t("loading")}</p>;
  const owner = data.role === "owner";
  const roleSelect = (value: Role, onChange: (r: Role) => void, label: string) => (
    <select aria-label={label} value={value} disabled={busy || !owner} onChange={(e) => onChange(e.target.value as Role)} className="min-h-11 rounded-md border border-line-3 bg-void px-3 text-sm text-photon">
      <option value="viewer">{t("role.viewer")}</option>
      <option value="editor">{t("role.editor")}</option>
    </select>
  );

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-5" aria-labelledby="share-h">
      <div className="flex flex-col gap-1">
        <h2 id="share-h" className="font-display text-xl">
          {t("title")}
        </h2>
        <p className="text-sm leading-relaxed text-dim">{t("hint")}</p>
      </div>

      {owner && (
        <form onSubmit={invite} className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1.5 text-[13px] font-medium text-mist">
            {t("email")}
            <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} autoComplete="off" />
          </label>
          {roleSelect(role, setRole, t("roleLabel"))}
          <Button kind="primary" type="submit" disabled={busy}>
            {t("invite")}
          </Button>
        </form>
      )}

      {msg && (
        <p role={msg.kind === "error" ? "alert" : "status"} className={`text-sm ${msg.kind === "error" ? "text-danger" : "text-ok"}`}>
          {msg.text}
        </p>
      )}
      {link && (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2">
            <input readOnly value={link} dir="ltr" aria-label={t("inviteLink")} onFocus={(e) => e.target.select()} className={inputCls} />
            <Button
              onClick={() =>
                navigator.clipboard.writeText(link).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? t("copied") : t("copy")}
            </Button>
          </div>
          <span className="text-xs text-faint">{t("linkNote")}</span>
        </div>
      )}

      <ul className="flex flex-col divide-y divide-line-2 border-y border-line-2 text-sm">
        <li className="flex flex-wrap items-center gap-3 py-3">
          <span className="min-w-0 flex-1 truncate" dir="ltr">
            {data.owner.email}
          </span>
          <span className="text-faint">{t("role.owner")}</span>
        </li>
        {data.members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 truncate" dir="ltr">
              {m.email}
            </span>
            {owner ? roleSelect(m.role, (r) => void run(() => repo.setRole(studyId, m.userId, r).then(() => undefined)), t("roleFor", { email: m.email })) : <span className="text-faint">{t(`role.${m.role}`)}</span>}
            {owner && (
              <Button kind="quiet" disabled={busy} onClick={() => window.confirm(t("confirmRemove", { email: m.email })) && run(() => repo.unshare(studyId, { userId: m.userId }))}>
                {t("remove")}
              </Button>
            )}
            {!owner && m.email === myEmail && (
              <Button
                kind="quiet"
                disabled={busy}
                onClick={() =>
                  window.confirm(t("confirmLeave")) &&
                  run(async () => {
                    await repo.unshare(studyId, { userId: m.userId });
                    router.push("/studio");
                  })
                }
              >
                {t("leave")}
              </Button>
            )}
          </li>
        ))}
        {data.invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 truncate" dir="ltr">
              {i.email}
            </span>
            <span className="text-faint">
              {t("pending")} · {t(`role.${i.role}`)}
            </span>
            <Button kind="quiet" disabled={busy} onClick={() => run(() => repo.unshare(studyId, { inviteId: i.id }))}>
              {t("cancelInvite")}
            </Button>
          </li>
        ))}
      </ul>
      {owner && !data.mail && <p className="text-xs leading-relaxed text-faint">{t("noMail")}</p>}
    </section>
  );
}
