"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { agentApi, type Project } from "@/lib/agent/client";
import { PEOPLE, type Check, type Wording } from "@/lib/agent/pilot";
import type { L10n, Lang } from "@/lib/study/types";
import { Button } from "@/components/studio/ui";

/**
 * The pilot: simulated participants take the draft, then a report shows what was tried, the
 * problems the program found and the unclear wording. The researcher ticks the changes to make.
 */
export function PilotPanel({ p, busy, act }: { p: Project; busy: boolean; act: (fn: () => Promise<Project>) => Promise<void> }) {
  const t = useTranslations("agent.pilot");
  const lang = useTranslations("agent.plan.lang");
  const locale = useLocale() as Lang;
  const format = useFormatter();
  // Kept with the pilot they belong to, so a new report starts with nothing ticked.
  const [ticks, setTicks] = useState<{ pilot: string; ids: string[] }>({ pilot: "", ids: [] });
  const { pilot } = p;
  const running = p.status === "piloting";
  const report = running ? null : (pilot?.report ?? null);

  const ids = ticks.pilot === pilot?.id ? ticks.ids.filter((x) => !pilot.sent.includes(x)) : [];
  const toggle = (id: string) => setTicks({ pilot: pilot!.id, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });

  const checkText = (c: Check) => t(`checks.${c.kind}`, { value: "", source: "", n: 0, ...c.values, lang: c.kind === "text_missing" ? lang(c.values?.lang as Lang) : "" });
  const item = (x: Check | Wording, text: string, change: string, note?: string) => (
    <Finding
      key={x.id}
      where={x.where && { label: textOf(x.where.label, locale), variable: x.where.variable }}
      badge={"yours" in x && x.yours ? t("yours") : t(x.level)}
      urgent={x.level === "must"}
      text={text}
      change={change}
      note={note}
      sent={pilot!.sent.includes(x.id)}
      tick={("yours" in x && x.yours) || ("problem" in x && !x.change) ? undefined : { on: ids.includes(x.id), toggle: () => toggle(x.id), disabled: busy }}
    />
  );
  const people = (n: number) => (n ? t("people", { n, total: pilot!.total }) : undefined);

  return (
    <section aria-labelledby="pilot-title" className="flex flex-col gap-4 border-t border-line-2 pt-6">
      <h2 id="pilot-title" className="font-display text-xl">
        {t("title")}
      </h2>

      {running && pilot ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="flex items-center gap-3 text-photon">
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" />
            {pilot.done < pilot.total ? t("running", { n: pilot.done, total: pilot.total }) : t("reviewing")}
          </p>
          <div role="progressbar" aria-label={t("title")} aria-valuemin={0} aria-valuemax={pilot.total} aria-valuenow={pilot.done} className="h-2 w-full max-w-md overflow-hidden rounded-full bg-void">
            <div className="h-full rounded-full bg-signal transition-[width]" style={{ width: `${(100 * pilot.done) / pilot.total}%` }} />
          </div>
          <div>
            <Button disabled={busy} onClick={() => act(() => agentApi.stopPilot(p.id))}>
              {t("stop")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {!report && <p className="text-[15px] leading-relaxed text-mist">{t("intro")}</p>}
          <div>
            <Button disabled={busy || !p.studyId} onClick={() => act(() => agentApi.pilot(p.id))}>
              {t(report ? "again" : "run")}
            </Button>
          </div>
          <p className="text-sm text-dim">{t("counts", { n: PEOPLE })}</p>
        </div>
      )}
      <p className="text-sm text-dim">{t("simulated")}</p>

      {report && pilot && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-photon">{t("report")}</h3>
            {pilot.finishedAt && <p className="text-xs text-faint">{t("date", { date: format.dateTime(new Date(pilot.finishedAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>}
            {p.pilotOld && (
              <p role="note" className="rounded-md border border-warn/50 px-3 py-2 text-sm text-warn">
                {t("old")}
              </p>
            )}
            {report.summary && (
              <p dir="auto" className="whitespace-pre-wrap text-[15px] leading-relaxed text-mist">
                {report.summary}
              </p>
            )}
            {report.noReview && <p className="text-sm text-warn">{t("noReview")}</p>}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-photon">{t("tried")}</h3>
            <Counts
              items={[
                [t("completed"), report.done.completed],
                [t("screened"), report.done.screened],
                [t("declined"), report.done.declined],
                ...(report.done.stuck ? [[t("stuck"), report.done.stuck] as [string, number]] : []),
                ...(report.hasAttention ? [[t("attention"), report.failedAttention] as [string, number]] : []),
                ...(report.minutes !== null ? [[t("minutes"), report.minutes] as [string, number]] : []),
              ]}
            />
            {report.conditions.length > 0 && (
              <>
                <h4 className="text-sm text-dim">{t("conditions")}</h4>
                <Counts items={report.conditions.map((c) => [textOf(c.label, locale), c.completed])} />
              </>
            )}
            <div className="flex flex-col gap-1 text-xs text-faint">
              <p>{t("triedNote")}</p>
              {report.minutes !== null && <p>{t("minutesNote")}</p>}
              {report.village && <p>{t("village")}</p>}
              {report.filled > 0 && <p>{t("filled", { n: report.filled })}</p>}
            </div>
          </div>

          {report.unread.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-photon">{t("unread")}</h3>
              <ul className="flex flex-col gap-1 text-sm text-mist">
                {report.unread.slice(0, UNREAD_SHOWN).map((x, i) => (
                  <li key={i}>
                    <bdi>{textOf(x.label, locale) || x.variable}</bdi>{" "}
                    <span className="text-dim">
                      (<bdi>{x.langs.map((l) => lang(l)).join(locale === "ar" ? "، " : ", ")}</bdi>)
                    </span>
                  </li>
                ))}
              </ul>
              {report.unread.length > UNREAD_SHOWN && <p className="text-xs text-faint">{t("unreadMore", { n: report.unread.length - UNREAD_SHOWN })}</p>}
            </div>
          )}

          <Findings title={t("checksTitle")} none={t("checksNone")}>
            {report.checks.filter((c) => c.kind !== "attention_careful").map((c) => item(c, checkText(c), report.changes[c.id] ?? ""))}
          </Findings>
          {/* Whether careful people pass a check depends on Claude's answers, so it belongs with the wording. */}
          <Findings title={t("wordingTitle")} none={t("wordingNone")}>
            {[...report.checks.filter((c) => c.kind === "attention_careful").map((c) => item(c, checkText(c), report.changes[c.id] ?? "")), ...report.wording.map((w) => item(w, w.problem, w.change, people(w.people)))]}
          </Findings>

          {(report.checks.some((c) => !c.yours) || report.wording.some((w) => w.change)) && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <Button kind="primary" disabled={busy || !ids.length} onClick={() => act(() => agentApi.fixes(p.id, ids, locale))}>
                  {t("apply")}
                </Button>
                <span className="text-sm text-dim" aria-live="polite">
                  {t("ticked", { n: ids.length })}
                </span>
              </div>
              <p className="text-sm text-dim">{t("applyHint")}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const UNREAD_SHOWN = 12;
const textOf = (v: L10n, locale: Lang) => v[locale] || v.en || v.ar || "";

function Counts({ items }: { items: [string, number][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map(([label, n], i) => (
        <div key={i} className="flex flex-col-reverse justify-end gap-1 rounded-md border border-line-2 bg-void px-3 py-2">
          <dt dir="auto" className="text-[13px] text-dim">
            {label}
          </dt>
          <dd className="font-display text-2xl font-light">{n}</dd>
        </div>
      ))}
    </dl>
  );
}

function Findings({ title, none, children }: { title: string; none: string; children: React.ReactNode[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-photon">{title}</h3>
      {children.length ? <ul className="flex flex-col gap-2">{children}</ul> : <p className="text-sm text-dim">{none}</p>}
    </div>
  );
}

/** One problem, with a box to tick when the agent can fix it. */
function Finding({
  where,
  badge,
  urgent,
  text,
  change,
  note,
  sent,
  tick,
}: {
  where?: { label: string; variable?: string };
  badge: string;
  urgent: boolean;
  text: string;
  change: string;
  note?: string;
  sent: boolean;
  tick?: { on: boolean; toggle: () => void; disabled: boolean };
}) {
  const t = useTranslations("agent.pilot");
  const body = (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-xs ${urgent ? "border-warn/60 text-warn" : "border-line-3 text-dim"}`}>{badge}</span>
        {where && (
          <bdi className="text-sm font-semibold text-photon">
            {where.label || where.variable}
          </bdi>
        )}
        {where?.variable && where.label && (
          <span dir="ltr" className="font-mono text-xs text-faint">
            {where.variable}
          </span>
        )}
      </span>
      <span dir="auto" className="whitespace-pre-wrap text-[15px] text-mist">
        {text}
      </span>
      {change && (
        <span className="text-sm text-dim">
          {t("change")}{" "}
          <span dir="auto" className="block whitespace-pre-wrap text-photon">
            {change}
          </span>
        </span>
      )}
      {note && <span className="text-xs text-faint">{note}</span>}
      {sent && <span className="text-xs text-ok">✓ {t("sent")}</span>}
    </span>
  );
  const box = "flex items-start gap-3 rounded-md border border-line-2 bg-void px-3 py-3";
  return (
    <li>
      {tick && !sent ? (
        <label className={`${box} cursor-pointer hover:border-line-3`}>
          <input type="checkbox" checked={tick.on} disabled={tick.disabled} onChange={tick.toggle} className="mt-0.5 h-5 w-5 shrink-0 accent-[#FF6A2B]" />
          {body}
        </label>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}
