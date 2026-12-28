"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarChoice } from "@/components/env3d/village";
import { planSteps, resolveShop, resolveVillage } from "@/lib/study/engine";
import { attempts, returnUrl, runApi } from "@/lib/study/runApi";
import type { Answer, Block, Lang, Session, Study, StudyEvent } from "@/lib/study/types";
import { tx } from "@/lib/study/util";
import { useMediaUrl } from "@/lib/study/useMedia";
import { Card, PrimaryButton } from "./parts";
import { QuestionsPage } from "./Questions";
import { ShopView } from "./ShopView";
import { VillageStep } from "./VillageStep";

/** Logs one event into the session (kept in memory; saved with the session). */
export type Log = (type: string, data?: StudyEvent["data"]) => void;

/** Screens shown instead of the study. */
type Stop = "loading" | "notFound" | "notPublished" | "closed" | "repeat" | "offline" | "signIn" | "refused" | null;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * The participant experience, one block at a time, light and calm. The study comes from the
 * server (the newest published version; the owner's draft with ?test=1). Every step is stored on
 * the server before the next one is shown, so closing the page and opening the link again in the
 * same browser continues where they stopped, and nobody gets a completion code for lost answers.
 * The link's language (/en or /ar) decides the study language.
 */
export function Runner({ id }: { id: string }) {
  const t = useTranslations("run");
  const locale = useLocale() as Lang;
  const [study, setStudy] = useState<Study | null>(null);
  const [stop, setStop] = useState<Stop>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [step, setStep] = useState(0);
  /** A step is being stored; its page takes no second press. */
  const [saving, setSaving] = useState(false);
  /** It could not be stored yet; the page keeps trying. */
  const [waiting, setWaiting] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const tokenRef = useRef("");
  const dirty = useRef(false);
  const blockStart = useRef(0);
  const stepRef = useRef(0);
  /** The step that belongs to the attempt in sessionRef, kept in the browser once that is stored. */
  const placeRef = useRef(0);
  /** The attempt has ended on the server (or is gone): nothing more is sent. */
  const ended = useRef(false);
  const busy = useRef(false);
  const live = useRef(true);
  const line = useRef<Promise<unknown>>(Promise.resolve());

  // Read the same way on the server and in the browser, so the first render matches.
  const params = useSearchParams();
  const test = params.get("test") === "1";

  /** Shows how the attempt ended, once the server has it. */
  const end = useCallback((s: Session) => {
    ended.current = true;
    sessionRef.current = s;
    setSession(s);
    attempts.clear(s.studyId, s.test);
  }, []);

  // Load the study, then continue a saved attempt or start a new one.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await runApi.load(id, test);
      if (!mounted) return;
      // A preview shows the owner's draft, so it needs the owner to be signed in.
      if (!loaded.ok) return setStop(loaded.error === "signIn" ? "signIn" : loaded.passing ? "offline" : "notFound");
      const s = loaded.body.study;
      setStudy(s);
      const saved = attempts.read(id, test);
      if (saved) {
        const r = await runApi.resume(saved.sid, saved.token);
        if (!mounted) return;
        if (r.ok) {
          const mine: Session = { ...r.body.session, params: { ...saved.params, ...r.body.session.params } };
          tokenRef.current = saved.token;
          // The version they started with, also when a newer one has been published since.
          if (r.body.study) setStudy(r.body.study);
          if (mine.status === "active") {
            ended.current = false;
            sessionRef.current = mine;
            placeRef.current = saved.step;
            if (saved.asked) attempts.write(id, test, { ...saved, asked: undefined });
            setSession(mine);
            setStep(saved.step);
          } else end(mine); // It ended without this browser hearing of it.
          return setStop(null);
        }
        // Their place is kept unless the server says there is no such attempt.
        if (r.passing) return setStop("offline");
        // One that was only asked for never arrived there, and is asked for again below.
        if (!saved.asked) attempts.clear(id, test);
      }
      if (!s || loaded.body.state !== "open") return setStop(loaded.body.state === "closed" ? "closed" : "notPublished");
      const lang: Lang = s.languages.includes(locale) ? locale : s.languages[0];
      const p: Record<string, string> = {};
      params.forEach((v, k) => {
        if (k !== "test") p[k] = v;
      });
      const preview: Record<string, string> = {};
      for (const pair of (params.get("cond") ?? "").split(",")) {
        const [f, l] = pair.split(":");
        if (f && l) preview[f] = l;
      }
      delete p.cond;
      const started = await runApi.start(id, lang, attempts.ask(id, test, p), test, preview);
      if (!mounted) return;
      if (!started.ok) {
        if (["repeat", "bad"].includes(started.error)) attempts.clear(id, test);
        const known: Stop[] = ["repeat", "closed", "notPublished", "signIn"];
        return setStop(known.includes(started.error as Stop) ? (started.error as Stop) : started.passing ? "offline" : "notFound");
      }
      const { session: mine, token } = started.body;
      tokenRef.current = token;
      if (started.body.study) setStudy(started.body.study);
      if (mine.status !== "active") {
        end(mine);
        return setStop(null);
      }
      ended.current = false;
      sessionRef.current = mine;
      // The first step, unless another tab of this browser is further on in the same attempt.
      const kept = attempts.read(id, test);
      const place = kept?.sid === mine.id ? kept.step : 0;
      placeRef.current = place;
      setStep(place);
      attempts.write(id, test, { sid: mine.id, token, step: place, params: mine.params });
      setSession(mine);
      setStop(null);
    })();
    return () => {
      mounted = false;
    };
  }, [id, test, locale, params, end]);

  /**
   * Sends the attempt as it is now and takes over what the server says. False when it should be
   * sent again. One at a time, so that an older state never arrives after a newer one.
   */
  const send = useCallback(
    (keepalive = false): Promise<boolean> => {
      const deliver = async () => {
        const s = sessionRef.current;
        const step = placeRef.current;
        if (!s || ended.current) return true;
        dirty.current = false;
        const token = tokenRef.current;
        const res = await runApi.save(s, token, keepalive);
        if (res.ok) {
          // The server screened the participant out because their quota group is full.
          if (res.body.quotaFull) end({ ...s, status: "screened", flags: [...new Set([...s.flags, "quota_full"])], finishedAt: s.finishedAt ?? new Date().toISOString() });
          else if (s.status !== "active") end(s);
          else attempts.write(s.studyId, s.test, { sid: s.id, token, step, params: s.params });
          return true;
        }
        let error = res.error;
        let passing = res.passing;
        if (error === "finished") {
          // It ended before: the reply was lost, or it was finished in another tab.
          const r = await runApi.resume(s.id, token);
          if (r.ok) {
            end({ ...r.body.session, params: { ...s.params, ...r.body.session.params } });
            return true;
          }
          ({ error, passing } = r);
        }
        if (passing) {
          dirty.current = true;
          return false;
        }
        ended.current = true;
        // Deleted by the researcher, or refused for good; then the last stored place can still be opened again.
        if (error === "notFound") attempts.clear(s.studyId, s.test);
        setStop(error === "notFound" ? "notFound" : "refused");
        return true;
      };
      // Whatever goes wrong here, the next save is still sent.
      const turn = line.current.then(deliver).catch(() => false);
      line.current = turn;
      return turn;
    },
    [end],
  );

  /** Stores the attempt, however long that takes, and only then shows the given step. */
  const save = useCallback(
    async (s: Session, at: number) => {
      sessionRef.current = s;
      placeRef.current = at;
      const slow = window.setTimeout(() => setWaiting(true), 4000);
      for (let wait = 1000; live.current && !(await send()); wait = Math.min(wait * 2, 5000)) {
        setWaiting(true);
        await pause(wait);
      }
      window.clearTimeout(slow);
      if (!ended.current) {
        setSession(sessionRef.current);
        setStep(at);
      }
      setWaiting(false);
    },
    [send],
  );

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const log: Log = useCallback(
    (type, data) => {
      const s = sessionRef.current;
      if (!s) return;
      const block = stepsRef.current[stepRef.current]?.key;
      s.events.push({ t: Date.now() - Date.parse(s.startedAt), type, block, data });
      dirty.current = true;
    },
    [study],
  );

  // Save new events every few seconds, and when the page is hidden.
  useEffect(() => {
    const flush = (keepalive = false) => {
      if (dirty.current && !busy.current) send(keepalive);
    };
    const iv = window.setInterval(() => flush(), 8000);
    const onHide = () => {
      if (document.visibilityState === "hidden") flush(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [send]);

  // This participant's own sequence: their condition, repeated sections and shuffles.
  const steps = useMemo(() => (study && session ? planSteps(study, session.assignment, session.id) : []), [study, session?.id, session?.assignment]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  // The end page belongs to a stored, completed attempt: not to a kept place that lies past the
  // last step because a draft has become shorter since. (A study with nothing before its end page
  // has no answers to store, and shows it.)
  const endAt = steps.findIndex((x) => x.block.type === "end");
  const at = session?.status === "completed" ? endAt : Math.max(0, Math.min(step, (endAt < 0 ? steps.length : endAt) - 1));
  const block: Block | undefined = steps[at]?.block;
  stepRef.current = at;

  // Record entering each block.
  useEffect(() => {
    if (!session || !block) return;
    blockStart.current = Date.now();
    log("block_enter", { kind: block.type });
    window.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, session?.id]);

  /** One step at a time: a second press while the first is being stored counts for nothing. */
  async function once(work: (s: Session) => Promise<void>) {
    if (busy.current || ended.current || !sessionRef.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await work(sessionRef.current);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const next = (answers?: Record<string, Answer>, flags: string[] = []) => once(async (s) => {
    if (!block) return;
    log("block_leave", { kind: block.type, ms: Date.now() - blockStart.current });
    const updated: Session = { ...s, answers: { ...s.answers, ...answers }, flags: [...new Set([...s.flags, ...flags])] };
    const n = at + 1;
    if (steps[n]?.block.type === "end" || n >= steps.length) {
      updated.status = "completed";
      updated.finishedAt = new Date().toISOString();
      updated.events.push({ t: Date.now() - Date.parse(s.startedAt), type: "completed" });
    }
    await save(updated, n);
  });

  /** An answer marked "end the study" was given: stop politely and record it. */
  const screenOut = (answers: Record<string, Answer>) => once(async (s) => {
    log("screened_out");
    await save({ ...s, answers: { ...s.answers, ...answers }, status: "screened", finishedAt: new Date().toISOString() }, at);
  });

  const decline = () => once(async (s) => {
    log("consent_declined");
    await save({ ...s, status: "declined", finishedAt: new Date().toISOString() }, at);
  });

  const accent = study?.accent || "#1F5C4E";
  const panelId = session?.params[study?.settings?.panelParam || "pid"];
  const back = (kind: "completed" | "screened" | "declined") => returnUrl(study?.settings?.returns?.[kind], panelId);

  if (stop === "loading")
    return (
      <Frame accent={accent} test={test}>
        <p className="text-[#5C6066]">{t("loading")}</p>
      </Frame>
    );
  if (stop || !study || !session)
    return (
      <Frame accent={accent} test={test}>
        <Card>
          <p className="text-lg">{t(`stop.${stop ?? "notFound"}`)}</p>
        </Card>
      </Frame>
    );

  if (waiting)
    return (
      <Frame accent={accent} test={test}>
        <Card>
          <p role="alert" className="text-lg">
            {t("unsaved")}
          </p>
        </Card>
      </Frame>
    );

  const lang = session.lang;

  if (session.status === "declined")
    return (
      <Frame accent={accent} test={test}>
        <Card>
          <p className="text-lg">{t("declined")}</p>
          <ReturnLink href={back("declined")} />
        </Card>
      </Frame>
    );

  if (session.status === "screened")
    return (
      <Frame accent={accent} test={test}>
        <Card>
          <p className="text-lg">{session.flags.includes("quota_full") ? t("stop.full") : t("screened")}</p>
          <ReturnLink href={back("screened")} />
        </Card>
      </Frame>
    );

  if (!block)
    return (
      <Frame accent={accent} test={test}>
        <Card>
          <p>{t("finished")}</p>
          <ReturnLink href={back("completed")} />
        </Card>
      </Frame>
    );

  if (block.type === "village" && study.village) {
    const village = resolveVillage(study.village, session.assignment);
    return (
      <div data-light style={{ ["--accent" as string]: accent }} className="min-h-dvh bg-[#F7F6F2] text-[#16181B]">
        {test && <TestBar />}
        <VillageStep
          village={village}
          lang={lang}
          figure={figureFor(village, session.answers)}
          title={tx(block.title, lang)}
          body={tx(block.body, lang)}
          log={log}
          onDone={(basket) => {
            const s = sessionRef.current!;
            sessionRef.current = { ...s, basket };
            next();
          }}
        />
      </div>
    );
  }

  if (block.type === "shop" && study.shop)
    return (
      <div data-light style={{ ["--accent" as string]: study.shop.accent || accent }} className="min-h-dvh bg-white text-[#16181B]">
        {test && <TestBar />}
        <ShopView
          shop={resolveShop(study.shop, session.assignment)}
          lang={lang}
          seed={session.id}
          log={log}
          onDone={(basket) => {
            const s = sessionRef.current!;
            sessionRef.current = { ...s, basket };
            next();
          }}
        />
      </div>
    );

  // Steps before the closing message; a single-page form shows no step counter.
  const total = steps.filter((x) => x.block.type !== "end").length;
  const firstPage = steps.findIndex((x) => x.block.type === "questions") === at;
  const last = steps[at + 1]?.block.type === "end" || at + 1 >= steps.length;
  const stepKey = steps[at]?.key ?? block.id;
  return (
    <Frame accent={accent} test={test} saving={saving}>
      {total > 1 && block.type !== "end" && (
        <p className="mb-3 text-xs text-[#5C6066]" aria-live="polite">
          {t("progress", { n: at + 1, total })}
        </p>
      )}
      {block.type === "questions" ? (
        <QuestionsPage key={stepKey} block={block} lang={lang} seed={session.id} prior={session.answers} header={firstPage ? study.header : undefined} last={last} onNext={next} onScreenOut={screenOut} />
      ) : block.type === "end" ? (
        <EndView block={block} lang={lang} returnTo={back("completed")} />
      ) : (
        <BlockView key={stepKey} block={block} lang={lang} onNext={next} onDecline={decline} log={log} seed={session.id} />
      )}
    </Frame>
  );
}

/**
 * The participant's figure in the village: the light circle, or, when the researcher linked it
 * to a gender question, a woman or man figure for those answers and the circle for any other.
 */
function figureFor(village: NonNullable<Study["village"]>, answers: Session["answers"]): AvatarChoice {
  const f = village.figure;
  if (f.mode !== "linked" || !f.variable) return "presence";
  const a = String(answers[f.variable] ?? "");
  if (a && a === f.woman) return "Female_Adult_01";
  if (a && a === f.man) return "Male_Adult_01";
  return "presence";
}

/** Sends a panel participant back, with a short pause so they can read the page first. */
function ReturnLink({ href }: { href: string | undefined }) {
  const t = useTranslations("run");
  useEffect(() => {
    if (!href) return;
    const id = window.setTimeout(() => (window.location.href = href), 5000);
    return () => window.clearTimeout(id);
  }, [href]);
  if (!href) return null;
  return (
    <a href={href} className="mt-6 inline-flex h-[52px] items-center rounded-[14px] bg-[var(--accent)] px-6 font-semibold text-white">
      {t("returnToPanel")}
    </a>
  );
}

function TestBar() {
  const t = useTranslations("run");
  return <div className="bg-[#FFF4D6] px-4 py-2 text-center text-[13px] font-medium text-[#6B4E00]">{t("test")}</div>;
}

/** The light participant frame; the researcher's accent colour drives buttons and focus. */
function Frame({ children, accent = "#1F5C4E", test = false, saving = false }: { children: React.ReactNode; accent?: string; test?: boolean; saving?: boolean }) {
  return (
    <div style={{ ["--accent" as string]: accent }} className="min-h-dvh bg-[#F7F6F2] text-[#16181B] [&_:focus-visible]:outline-[var(--accent)]" data-light>
      {test && <TestBar />}
      {/* On a slow connection the page fades a little until its answers are stored. */}
      <main aria-busy={saving} className={`mx-auto flex w-full max-w-2xl flex-col px-4 py-6 transition-opacity sm:py-12 ${saving ? "opacity-50 delay-500" : ""}`}>{children}</main>
    </div>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 text-[16px] leading-[1.7] text-[#2D3035]">
      {text.split(/\n{2,}|\n/).filter(Boolean).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

function BlockView({ block, lang, onNext, onDecline, log, seed }: { block: Block; lang: Lang; onNext: (a?: Record<string, Answer>, flags?: string[]) => void; onDecline: () => void; log: Log; seed: string }) {
  const t = useTranslations("run");
  switch (block.type) {
    case "welcome":
      return (
        <Card>
          <h1 className="text-2xl font-semibold">{tx(block.title, lang)}</h1>
          <div className="mt-4">
            <Paragraphs text={tx(block.body, lang)} />
          </div>
          {tx(block.duration, lang) && <p className="mt-3 text-sm text-[#5C6066]">{tx(block.duration, lang)}</p>}
          {block.contact && (
            <p className="mt-3 text-sm text-[#5C6066]" dir="ltr">
              {block.contact}
            </p>
          )}
          <div className="mt-6">
            <PrimaryButton onClick={() => onNext()}>{t("next")}</PrimaryButton>
          </div>
        </Card>
      );
    case "consent":
      return (
        <Card>
          <h1 className="text-2xl font-semibold">{tx(block.title, lang)}</h1>
          <div className="mt-4 max-h-[50vh] overflow-auto rounded-xl border border-[#ECEAE4] p-4">
            <Paragraphs text={tx(block.body, lang)} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <PrimaryButton
              onClick={() => {
                log("consent_given", { version: block.version });
                onNext({ consent_version: block.version ?? "" });
              }}
            >
              {tx(block.agree, lang)}
            </PrimaryButton>
            <button type="button" onClick={onDecline} className="h-[52px] rounded-[14px] border-[1.5px] border-[#E3E0D8] px-6 font-semibold">
              {tx(block.decline, lang)}
            </button>
          </div>
        </Card>
      );
    case "instructions":
      return (
        <Card>
          <h1 className="text-2xl font-semibold">{tx(block.title, lang)}</h1>
          {block.image && <MediaItem src={block.image} className="mt-4 w-full rounded-xl" />}
          <div className="mt-4">
            <Paragraphs text={tx(block.body, lang)} />
          </div>
          <div className="mt-6">
            <PrimaryButton onClick={() => onNext()}>{t("next")}</PrimaryButton>
          </div>
        </Card>
      );
    case "media":
      return <MediaBlockView block={block} lang={lang} onNext={() => onNext()} log={log} />;
    default:
      return null;
  }
}

function MediaItem({ src, className, onSeen }: { src: string; className?: string; onSeen?: () => void }) {
  const { url, isVideo } = useMediaUrl(src);
  if (!url) return <div className={`aspect-video animate-pulse bg-[#ECEAE4] ${className}`} />;
  return isVideo ? <video src={url} controls playsInline className={className} onPlay={onSeen} /> : <img src={url} alt="" className={className} onLoad={onSeen} />;
}

function MediaBlockView({ block, lang, onNext, log }: { block: Extract<Block, { type: "media" }>; lang: Lang; onNext: () => void; log: Log }) {
  const t = useTranslations("run");
  const [left, setLeft] = useState(block.minSeconds ?? 0);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return (
    <Card>
      <h1 className="text-2xl font-semibold">{tx(block.title, lang)}</h1>
      {tx(block.body, lang) && (
        <div className="mt-3">
          <Paragraphs text={tx(block.body, lang)} />
        </div>
      )}
      <div className="mt-5 flex flex-col gap-4">
        {block.items.map((m, i) => (
          <MediaItem key={i} src={m} className="w-full rounded-xl" onSeen={() => log("media_view", { item: i + 1 })} />
        ))}
      </div>
      <div className="mt-6">
        <PrimaryButton onClick={onNext} disabled={left > 0}>
          {left > 0 ? t("wait", { s: left }) : t("next")}
        </PrimaryButton>
      </div>
    </Card>
  );
}

function EndView({ block, lang, returnTo }: { block: Extract<Block, { type: "end" }>; lang: Lang; returnTo?: string }) {
  const t = useTranslations("run");
  // The panel return link from the study's settings, or the end page's own link (older studies).
  const href = returnTo ?? (block.redirect && /^https:\/\//.test(block.redirect) ? block.redirect : undefined);
  return (
    <Card>
      <h1 className="text-2xl font-semibold">{tx(block.title, lang)}</h1>
      <div className="mt-4">
        <Paragraphs text={tx(block.body, lang)} />
      </div>
      {block.code && (
        <div className="mt-6 rounded-xl border border-[#ECEAE4] p-4">
          <p className="text-sm text-[#5C6066]">{t("code")}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-wider" dir="ltr">
            {block.code}
          </p>
        </div>
      )}
      {href ? <ReturnLink href={href} /> : <p className="mt-6 text-sm text-[#5C6066]">{t("finished")}</p>}
    </Card>
  );
}
