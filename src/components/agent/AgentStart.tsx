"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { AgentError, agentApi, ownKey, type ProjectSummary } from "@/lib/agent/client";
import { Button, inputCls } from "@/components/studio/ui";

/**
 * The top of the studio home: "What do you want to find out?" starts a Research Agent project.
 * Arabic or English. Below the box: the researcher's agent projects.
 */
export function AgentStart() {
  const t = useTranslations("agent.start");
  const s = useTranslations("agent");
  const format = useFormatter();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ projects: ProjectSummary[]; left: number; perDay: number; ready: boolean } | null>(null);
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    setHasKey(!!ownKey());
    agentApi.list().then(setInfo).catch(() => {});
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 10) return setError("tooShort");
    setBusy(true);
    setError(null);
    try {
      const p = await agentApi.create(text.trim());
      router.push(`/studio/agent/${p.id}`);
    } catch (err) {
      setError(err instanceof AgentError ? err.message : "failed");
      setBusy(false);
    }
  }

  const unavailable = info && !info.ready && !hasKey;
  const errorText = error ? (s.has(`errors.${error}`) ? s(`errors.${error}` as "errors.failed", { n: info?.perDay ?? 3 }) : s("errors.failed")) : null;

  return (
    <section aria-labelledby="agent-start" className="flex flex-col gap-4 rounded-lg border border-signal/50 bg-carbon p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <p className="tracked font-mono text-xs uppercase tracking-[0.16em] text-signal">{s("name")}</p>
        <h2 id="agent-start" className="font-display text-2xl font-light">
          {t("title")}
        </h2>
        <p className="text-sm text-dim">{t("body")}</p>
      </div>
      <form onSubmit={start} className="flex flex-col gap-3">
        <label htmlFor="agent-q" className="sr-only">
          {t("title")}
        </label>
        <textarea id="agent-q" dir="auto" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("placeholder")} className={inputCls} disabled={busy || !!unavailable} />
        <div className="flex flex-wrap items-center gap-3">
          <Button kind="primary" type="submit" disabled={busy || !!unavailable || !text.trim()}>
            {busy ? t("starting") : t("go")}
          </Button>
          {info && !unavailable && <span className="text-xs text-faint">{hasKey ? t("ownKey") : t("left", { n: info.left, total: info.perDay })}</span>}
        </div>
        {unavailable && <p className="text-sm text-dim">{t("notReady")}</p>}
        {errorText && (
          <p role="alert" className="text-sm text-warn">
            {errorText}
          </p>
        )}
      </form>
      {info && info.projects.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line-2 pt-4">
          <h3 className="text-sm font-semibold text-mist">{t("projects")}</h3>
          <ul className="flex flex-col divide-y divide-line-2">
            {info.projects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <Link href={`/studio/agent/${p.id}`} className="min-w-0 flex-1 truncate text-[15px] hover:text-signal">
                  {p.title}
                </Link>
                <span className="font-mono text-xs text-faint">
                  {s(`status.${p.status}`)} · {format.dateTime(new Date(p.updatedAt), { dateStyle: "medium" })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
