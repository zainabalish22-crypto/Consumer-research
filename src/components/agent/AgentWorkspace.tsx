"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AgentError, agentApi, working, type AgentStep, type Project } from "@/lib/agent/client";
import type { Plan } from "@/lib/agent/plan";
import { Button, inputCls } from "@/components/studio/ui";
import { PilotPanel } from "./PilotPanel";
import { PlanView } from "./PlanView";

/**
 * How long to wait before asking the agent to go on when Claude is busy, in milliseconds. After
 * the last wait, and after any other error, the page stops until the researcher acts.
 */
const WAITS = [4000, 8000, 16000, 30000, 60000];

function Tick({ ok }: { ok?: boolean }) {
  return ok === false ? (
    <span aria-hidden="true" className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-warn text-[11px] text-warn">
      !
    </span>
  ) : (
    <span aria-hidden="true" className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok/20 text-[12px] text-ok">
      ✓
    </span>
  );
}

/** One line of the live checklist: what the agent did, why, and details on click. */
function StepItem({ s }: { s: AgentStep }) {
  const t = useTranslations("agent.steps");
  const [open, setOpen] = useState(false);
  const label =
    s.kind === "tool" ? t(`tool.${s.tool}` as "tool.add_block") : s.kind === "request" ? t("request") : s.kind === "error" ? t("error") : t(s.kind);
  const details = s.kind === "request" || (s.kind === "tool" && (s.detail || s.text)) || (s.kind === "error" && s.text);
  return (
    <li className="flex gap-3 py-2">
      {s.kind === "request" ? (
        <span aria-hidden="true" className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ice/20 text-[11px] text-ice">
          ✎
        </span>
      ) : (
        <Tick ok={s.kind === "error" ? false : s.ok} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {details ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-start text-[14px] text-photon hover:text-signal">
            {label}
            {s.kind === "tool" && s.detail ? (
              <span className="text-dim">
                {" · "}
                <bdi>{s.detail.slice(0, 70)}</bdi>
              </span>
            ) : null}
          </button>
        ) : (
          <span className="text-[14px] text-photon">
            {label}
            {s.kind === "pilotGroup" && (
              <span className="text-dim">
                {" · "}
                <span dir="ltr">{s.detail}</span>
              </span>
            )}
          </span>
        )}
        {s.why && (
          <span className="text-[13px] text-dim">
            {t("why")} <bdi>{s.why}</bdi>
          </span>
        )}
        {open && (
          <p dir="auto" className="whitespace-pre-wrap rounded-md bg-void px-3 py-2 text-[13px] text-mist">
            {s.kind === "request" ? s.text : s.kind === "error" ? (s.text === "declined" || s.text === "studyGone" || s.text === "stopped" || s.text === "pilotStopped" || s.text === "tooMany" ? t(`errorText.${s.text}`) : s.text) : [s.detail, s.text].filter(Boolean).join("\n")}
          </p>
        )}
      </div>
    </li>
  );
}

/** The to-do list after the build, ticked in this browser. */
function ToDo({ id, items }: { id: string; items: string[] }) {
  const t = useTranslations("agent.review");
  const store = `asdaa-agent-todo-${id}`;
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(store) ?? "[]"));
    } catch {}
  }, [store]);
  const toggle = (i: number) => {
    const next = done.includes(i) ? done.filter((x) => x !== i) : [...done, i];
    setDone(next);
    try {
      localStorage.setItem(store, JSON.stringify(next));
    } catch {}
  };
  if (!items.length) return null;
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-2 text-sm font-semibold text-photon">{t("toDo")}</legend>
      {items.map((x, i) => (
        <label key={i} className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[15px] text-mist">
          <input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} className="mt-1 h-5 w-5 shrink-0 accent-[#FF6A2B]" />
          <span dir="auto" className={done.includes(i) ? "text-faint line-through" : ""}>{x}</span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The Research Agent workspace: the plan or the built study on the left, the agent's steps and
 * "tell the agent" box on the right (stacked on a phone). While the agent has work to do, the
 * page asks it to go on one turn at a time, so every step appears as it happens.
 */
export function AgentWorkspace({ id }: { id: string }) {
  const t = useTranslations("agent");
  const a = useTranslations("auth");
  const locale = useLocale();
  const format = useFormatter();
  const [p, setP] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const alive = useRef(true);
  const running = useRef(false);
  const listEnd = useRef<HTMLDivElement>(null);

  const run = useCallback(async (start: Project) => {
    if (running.current) return;
    running.current = true;
    let cur = start;
    let waits = 0;
    try {
      while (alive.current && working(cur.status)) {
        try {
          cur = await agentApi.advance(cur.id);
          waits = 0;
          setP(cur);
          setError(null);
        } catch (e) {
          const code = e instanceof AgentError ? e.message : "failed";
          // Another tab may be running this project: wait and look again.
          if (code === "busy" || (code === "rateLimited" && waits < WAITS.length)) {
            const wait = code === "busy" ? 4000 : WAITS[waits++];
            await new Promise((r) => setTimeout(r, wait));
            cur = await agentApi.get(cur.id).catch(() => cur);
            setP(cur);
            continue;
          }
          setError(code === "rateLimited" ? "stillBusy" : code);
          break;
        }
      }
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    agentApi
      .get(id)
      .then((x) => {
        setP(x);
        run(x);
      })
      .catch((e) => setError(e instanceof AgentError ? e.message : "failed"));
    return () => {
      alive.current = false;
    };
  }, [id, run]);

  const lastStep = p?.steps.at(-1)?.kind;
  useEffect(() => {
    const list = listEnd.current?.parentElement;
    // During a pilot the researcher is reading its progress and report, so only the list moves.
    if (lastStep?.startsWith("pilot")) list?.scrollTo({ top: list.scrollHeight });
    else listEnd.current?.scrollIntoView({ block: "nearest" });
  }, [p?.steps.length, lastStep]);

  async function act(fn: () => Promise<Project>) {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      setP(next);
      run(next);
    } catch (e) {
      setError(e instanceof AgentError ? e.message : "failed");
    } finally {
      setBusy(false);
    }
  }

  const signInLink = (
    <Link href={{ pathname: "/sign-in", query: { next: `/${locale}/studio/agent/${id}` } }} className="underline">
      {a("signIn")}
    </Link>
  );
  if (!p)
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-8">
        <p className={error ? "text-warn" : "text-dim"} role={error ? "alert" : "status"}>
          {error ? t(`errors.${error === "notFound" || error === "signIn" ? error : "failed"}`) : t("loading")} {error === "signIn" && signInLink}
        </p>
      </main>
    );

  const toolSteps = p.steps.filter((s) => s.kind === "tool");
  const canTell = p.status === "plan" || p.status === "review" || p.status === "approved";
  const previewLang = p.plan?.studyLanguages[0] ?? locale;
  const errorText = error ? (t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.failed") : t("errors.failed")) : null;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-8">
      <nav className="text-sm">
        <Link href="/studio" className="text-dim hover:text-photon">
          {locale === "ar" ? "→" : "←"} {t("back")}
        </Link>
      </nav>

      <header className="flex flex-col gap-2">
        <p className="tracked font-mono text-xs uppercase tracking-[0.16em] text-signal">{t("name")}</p>
        <h1 dir="auto" className="font-display text-3xl font-light">{p.plan?.title || p.title}</h1>
        <ol aria-label={t("stages.label")} className="flex flex-wrap gap-2 text-[13px]">
          {(["plan", "build", "review"] as const).map((k, i) => {
            const at = p.status === "drafting" || p.status === "plan" ? 0 : p.status === "building" ? 1 : 2;
            const done = i < at || p.status === "approved";
            return (
              <li key={k} aria-current={i === at ? "step" : undefined} className={`rounded-full border px-3 py-1 ${i === at && p.status !== "approved" ? "border-signal text-photon" : done ? "border-ok/50 text-ok" : "border-line-2 text-faint"}`}>
                {i + 1}. {t(`stages.${k}`)}
                {done ? " ✓" : ""}
              </li>
            );
          })}
        </ol>
      </header>

      {errorText && (
        <p role="alert" className="rounded-md border border-warn/50 bg-carbon px-4 py-3 text-sm text-warn">
          {errorText}{" "}
          {error === "signIn" && signInLink}
          {working(p.status) && error !== "signIn" && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                setError(null);
                run(p);
              }}
            >
              {t("retry")}
            </button>
          )}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: the plan, or the built study. */}
        <section aria-label={t("left")} className="flex flex-col gap-6 rounded-lg border border-line-2 bg-carbon p-5 sm:p-6">
          {p.status === "drafting" && !p.plan && (
            <p role="status" className="flex items-center gap-3 text-dim">
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" />
              {t("drafting")}
            </p>
          )}

          {(p.status === "building" || p.status === "review" || p.status === "approved" || p.status === "piloting") && (
            <div className="flex flex-col gap-4">
              {p.status === "building" ? (
                <p role="status" className="flex items-center gap-3 text-photon">
                  <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" />
                  {t("building", { n: toolSteps.length })}
                </p>
              ) : (
                <>
                  <h2 className="font-display text-xl">{p.status === "approved" || (p.status === "piloting" && p.pilot?.from === "approved") ? t("review.approved") : p.result ? t("review.built") : t("review.stopped")}</h2>
                  {p.result?.summary && <p dir="auto" className="whitespace-pre-wrap text-[15px] leading-relaxed text-mist">{p.result.summary}</p>}
                  {p.result && <ToDo id={p.id} items={p.result.toDo} />}
                </>
              )}
              {p.studyId && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => window.open(`/${previewLang}/s/${p.studyId}?test=1`, "_blank", "noopener")}>{t("review.preview")}</Button>
                  <Link href={`/studio/${p.studyId}`} className="inline-flex min-h-11 items-center rounded-md border border-line-3 px-4 text-sm font-semibold text-photon hover:border-photon">
                    {t("review.open")}
                  </Link>
                  {p.status === "review" && (
                    <Button kind="primary" disabled={busy} onClick={() => act(() => agentApi.accept(p.id))}>
                      {t("review.approve")}
                    </Button>
                  )}
                </div>
              )}
              {canTell && <p className="text-sm text-dim">{t("review.changeHint")}</p>}
              <p className="text-xs text-faint">{t("review.noPublish")}</p>
            </div>
          )}

          {(p.status === "review" || p.status === "approved" || p.status === "piloting") && <PilotPanel p={p} busy={busy} act={act} />}

          {p.plan && (
            <details open={p.status === "plan" || p.status === "drafting"} className="group flex flex-col gap-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-photon">
                <span className="tracked font-mono text-xs uppercase tracking-[0.14em] text-signal">{p.status === "plan" || p.status === "drafting" ? t("plan.draft") : t("plan.approved")}</span>
              </summary>
              <div className="mt-4 flex flex-col gap-4">
                {p.status === "drafting" && (
                  <p role="status" className="flex items-center gap-3 text-dim">
                    <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" />
                    {t("revising")}
                  </p>
                )}
                <PlanView plan={p.plan} editable={p.status === "plan"} busy={busy} onSave={async (plan: Plan) => act(() => agentApi.editPlan(p.id, plan))} />
                {p.status === "plan" && (
                  <div className="flex flex-col gap-2 border-t border-line-2 pt-4">
                    <p className="text-sm text-dim">{t("plan.approveHint")}</p>
                    <div>
                      <Button kind="primary" disabled={busy} onClick={() => act(() => agentApi.approvePlan(p.id, locale))}>
                        {t("plan.approve")}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </details>
          )}
        </section>

        {/* Right: the agent's steps and the "tell the agent" box. */}
        <aside aria-label={t("steps.title")} className="flex flex-col gap-4 rounded-lg border border-line-2 bg-carbon p-5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg">{t("steps.title")}</h2>
            <span className="font-mono text-xs text-faint">{t("steps.count", { n: toolSteps.length })}</span>
          </div>
          <ol aria-live="polite" className="flex min-h-0 flex-col divide-y divide-line-2 overflow-y-auto">
            {p.steps.map((s, i) => (
              <StepItem key={i} s={s} />
            ))}
            {working(p.status) && !error && (
              <li className="flex items-center gap-3 py-2 text-[14px] text-dim">
                <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-signal" />
                {t("steps.working")}
              </li>
            )}
            <div ref={listEnd} />
          </ol>
          <form
            className="flex flex-col gap-2 border-t border-line-2 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              const text = message.trim();
              if (!text) return;
              act(() => agentApi.change(p.id, text)).then(() => setMessage(""));
            }}
          >
            <label htmlFor="tell" className="text-sm font-semibold text-photon">
              {t("tell.label")}
            </label>
            <textarea id="tell" rows={3} value={message} disabled={!canTell || busy} onChange={(e) => setMessage(e.target.value)} placeholder={canTell ? t(p.status === "plan" ? "tell.placeholderPlan" : "tell.placeholderBuild") : t("tell.wait")} className={inputCls} />
            <div>
              <Button type="submit" kind="primary" disabled={!canTell || busy || !message.trim()}>
                {t("tell.send")}
              </Button>
            </div>
          </form>
          <p className="text-xs text-faint">{t("updated", { date: format.dateTime(new Date(p.updatedAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>
        </aside>
      </div>
    </main>
  );
}
