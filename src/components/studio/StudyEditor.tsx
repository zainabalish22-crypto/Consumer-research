"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useOfferToAssistant } from "@/lib/assistant/context";
import { studyOutline } from "@/lib/assistant/outline";
import { useMe } from "@/components/auth/ConfirmEmail";
import { repo, RepoError, type SaveFrom, type StudyAccess, type StudyMeta } from "@/lib/study/repo";
import { DEFAULT_SETTINGS, type Study, type StudySettings } from "@/lib/study/types";
import { cells } from "@/lib/study/engine";
import { uid } from "@/lib/study/util";
import { DesignPanel } from "./DesignPanel";
import { ResponsesPanel } from "./ResponsesPanel";
import { SharePanel } from "./SharePanel";
import { FormEditor } from "./FormEditor";
import { ShopEditor } from "./ShopEditor";
import { VillageEditor } from "./VillageEditor";
import { Button, Icon, MediaInput, Select, TextInput, inputCls } from "./ui";

type Tab = "flow" | "design" | "shop" | "village" | "settings" | "data";

/** The last save of an editor that was just left, by study, so the next one loads what it saved. */
const leaving = new Map<string, Promise<unknown>>();

/**
 * Loads one study from the account and saves every change shortly after it is made. Saves go one
 * at a time. If someone else has changed the study since it was opened (another researcher,
 * another window or the Research Agent), nothing more is saved and the page asks for a reload.
 */
function useStudy(id: string) {
  const [study, setStudy] = useState<Study | null | undefined>(undefined);
  const [meta, setMeta] = useState<StudyMeta | null>(null);
  const [access, setAccess] = useState<StudyAccess>({ role: "owner" });
  const [changed, setChanged] = useState(false);
  const readOnly = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<Study | null>(null);
  const from = useRef<SaveFrom | undefined>(undefined);
  // Edits made, and how many of them are known to be saved.
  const edits = useRef(0);
  const saved = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    Promise.resolve(leaving.get(id)).then(() => repo.getStudy(id)).then(
      (row) => {
        latest.current = row?.study ?? null;
        from.current = row ? { rev: row.rev, by: uid("w") } : undefined;
        setStudy(row?.study ?? null);
        setMeta(row?.meta ?? null);
        if (row?.access) {
          setAccess(row.access);
          readOnly.current = row.access.role === "viewer";
        }
      },
      () => setStudy(null),
    );
  }, [id]);
  /** Stops saving when someone else has changed the study; passes any other error on. */
  const stopIfChanged = useCallback((e: unknown) => {
    if (!(e instanceof RepoError && e.code === "changed")) return false;
    readOnly.current = true;
    setChanged(true);
    return true;
  }, []);
  const save = useCallback(async () => {
    if (latest.current && !readOnly.current && edits.current !== saved.current) {
      const n = edits.current;
      try {
        setMeta(await repo.saveStudy(latest.current, from.current));
        saved.current = n;
        setSaveFailed(false);
      } catch (e) {
        if (!stopIfChanged(e)) setSaveFailed(true);
      }
    }
    setSaving(edits.current !== saved.current && !readOnly.current);
  }, [stopIfChanged]);
  /** Saves pending edits, after any save already on its way. False when some are not saved. */
  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    queue.current = queue.current.then(save);
    await queue.current;
    return edits.current === saved.current;
  }, [save]);
  /** Saves pending edits, then locks the draft as the next published version. */
  const publish = useCallback(async () => {
    if (!(await flush())) throw new RepoError(readOnly.current ? "changed" : "failed");
    // In the same queue as the saves, so an edit made meanwhile is saved after it, not lost.
    const done = queue.current.then(async () => {
      const row = await repo.publish(id, from.current);
      const { status, version } = row.study;
      latest.current = edits.current === saved.current || !latest.current ? row.study : { ...latest.current, status, version };
      setStudy(latest.current);
      setMeta(row.meta);
    });
    queue.current = done.catch(() => {});
    try {
      await done;
    } catch (e) {
      stopIfChanged(e);
      throw e;
    }
  }, [flush, id, stopIfChanged]);
  const update = useCallback(
    (fn: (s: Study) => Study) => {
      // A viewer can't change the study, and neither can a page that is out of date.
      if (readOnly.current || !latest.current) return;
      // Applied at once, so a save that starts now can't miss this edit.
      latest.current = fn(latest.current);
      edits.current++;
      setStudy(latest.current);
      setSaving(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 400);
    },
    [flush],
  );
  // Save anything pending when leaving, whether for another site (sent at once, there is no
  // later) or another page of this one (after any save already on its way).
  useEffect(() => {
    const out = () => {
      if (latest.current && !readOnly.current && edits.current !== saved.current) repo.saveStudy(latest.current, from.current).catch(() => {});
    };
    window.addEventListener("pagehide", out);
    return () => {
      window.removeEventListener("pagehide", out);
      leaving.set(id, Promise.all([leaving.get(id), flush()]));
    };
  }, [id, flush]);
  return { study, meta, access, changed, update, saving, saveFailed, flush, publish };
}

export function StudyEditor({ id }: { id: string }) {
  const t = useTranslations("studio");
  const locale = useLocale();
  const { study, meta, access, changed, update, saving, saveFailed, flush, publish } = useStudy(id);
  const me = useMe();
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [showShare, setShowShare] = useState(false);
  const [previewAs, setPreviewAs] = useState("");
  // The assistant can read the study's wording and structure (never its responses).
  useOfferToAssistant(study ? { title: study.name, detail: studyOutline(study) } : null);
  const [tab, setTab] = useState<Tab>("flow");
  const [copied, setCopied] = useState(false);

  if (study === undefined) return <p className="p-8 text-dim">{t("loading")}</p>;
  if (study === null)
    return (
      <div className="flex flex-col items-start gap-4 p-8">
        <p className="text-dim">{t("notFound")}</p>
        <Link href="/studio" className="text-signal">
          {t("back")}
        </Link>
      </div>
    );

  const hasShop = study.blocks.some((b) => b.type === "shop");
  const hasVillage = study.blocks.some((b) => b.type === "village") && !!study.village;
  const tabs: Tab[] = ["flow", "design", ...(hasShop ? (["shop"] as const) : []), ...(hasVillage ? (["village"] as const) : []), "data", "settings"];
  // Preview as a particular condition (one entry per combination of between-subjects levels).
  const combos = cells(study.design).filter((c) => Object.keys(c).length > 0);
  const comboLabel = (c: Record<string, string>) =>
    Object.entries(c)
      .map(([fid, lid]) => {
        const f = study.design?.factors.find((x) => x.id === fid);
        const l = f?.levels.find((x) => x.id === lid);
        return `${f?.name}: ${l?.label[study.languages[0] ?? "en"] || l?.value}`;
      })
      .join(" · ");
  const settings: StudySettings = { ...DEFAULT_SETTINGS, ...study.settings };
  const link = typeof window !== "undefined" ? `${window.location.origin}/${study.languages[0] ?? locale}/s/${study.id}` : "";
  const published = meta?.publishedVersion ?? null;
  const viewer = access.role === "viewer";
  const closedNow = !!settings.closed || (!!settings.closesAt && Date.parse(settings.closesAt) < Date.now());
  async function doPublish() {
    setPublishing(true);
    setPublishError(null);
    try {
      await publish();
    } catch (e) {
      // When someone else changed the study, the notice at the top says what to do.
      if (!(e instanceof RepoError && e.code === "changed")) setPublishError(e instanceof RepoError && e.code === "confirmEmail" ? "confirmEmail" : "publishFailed");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link href="/studio" className="text-sm text-faint hover:text-photon">
            ← {t("back")}
          </Link>
          <h1 className="truncate font-display text-3xl font-light">{study.name}</h1>
          <span className="font-mono text-xs text-faint">
            {t(`kind.${study.kind}`)} · {published ? t("published", { v: published }) : t("status.draft")}
            {published && meta?.changedSincePublish ? ` · ${t("unpublishedChanges")}` : ""}
            {published && closedNow ? ` · ${t("closedBadge")}` : ""} ·{" "}
            <span aria-live="polite" className={saveFailed || changed ? "text-warn" : undefined}>
              {changed ? t("changed.status") : saveFailed ? t("saveFailed") : saving ? t("saving") : t("saved")}
            </span>
          </span>
          {study.agentProject && (
            <Link href={`/studio/agent/${study.agentProject}`} className="text-xs text-ice hover:text-photon">
              {t("agentLink")}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {combos.length > 0 && (
            <select aria-label={t("previewAs")} value={previewAs} onChange={(e) => setPreviewAs(e.target.value)} className="min-h-11 max-w-[16rem] rounded-md border border-line-3 bg-void px-3 text-sm text-photon">
              <option value="">{t("previewRandom")}</option>
              {combos.map((c) => (
                <option key={JSON.stringify(c)} value={Object.entries(c).map(([fid, lid]) => `${fid}:${lid}`).join(",")}>
                  {comboLabel(c)}
                </option>
              ))}
            </select>
          )}
          <Button
            disabled={changed}
            onClick={async () => {
              if (!(await flush())) return;
              const cond = previewAs ? `&cond=${encodeURIComponent(previewAs)}` : "";
              window.open(`/${study.languages[0] ?? locale}/s/${study.id}?test=1${cond}`, "_blank", "noopener");
            }}
          >
            {t("preview")}
          </Button>
          <Button onClick={() => setShowShare((v) => !v)}>{t("share.button")}</Button>
          {viewer ? null : !published ? (
            <Button kind="primary" disabled={publishing || changed} onClick={doPublish}>
              {t("publish")}
            </Button>
          ) : (
            <>
              {meta?.changedSincePublish && (
                <Button kind="primary" disabled={publishing || changed} onClick={() => window.confirm(t("confirmRepublish", { v: published + 1 })) && doPublish()}>
                  {t("publishChanges", { v: published + 1 })}
                </Button>
              )}
              <Button disabled={changed} onClick={() => update((s) => ({ ...s, settings: { ...settings, closed: !settings.closed } }))}>{settings.closed ? t("reopen") : t("close")}</Button>
            </>
          )}
        </div>
      </div>

      {changed && (
        <div role="alert" className="sticky top-2 z-30 flex flex-wrap items-center gap-4 rounded-md border border-warn bg-carbon px-4 py-3 text-sm text-photon">
          <p className="min-w-0 flex-1 basis-72 leading-relaxed">{t("changed.text")}</p>
          <Button kind="primary" onClick={() => window.location.reload()}>
            {t("changed.reload")}
          </Button>
        </div>
      )}

      {access.role !== "owner" && (
        <p className="rounded-md border border-line-2 bg-carbon px-4 py-3 text-sm text-mist">
          {t("share.sharedBy", { owner: access.owner ?? "" })} · {t(`share.role.${access.role}`)}. {t(viewer ? "share.viewerNote" : "share.editorNote")}
        </p>
      )}
      {publishError && (
        <p role="alert" className="rounded-md border border-danger px-4 py-3 text-sm text-danger">
          {t(`share.${publishError}`)}{" "}
          {publishError === "confirmEmail" && (
            <Link href="/account" className="underline underline-offset-4">
              {t("share.toAccount")}
            </Link>
          )}
        </p>
      )}
      {showShare && <SharePanel studyId={study.id} myEmail={me?.email} />}

      {published && (
        <div className="flex flex-col gap-2 rounded-lg border border-line-2 bg-carbon p-4">
          <span className="text-[13px] font-medium text-mist">{t("participantLink")}</span>
          <div className="flex gap-2">
            <input readOnly value={link} dir="ltr" aria-label={t("participantLink")} className={inputCls} onFocus={(e) => e.target.select()} />
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {Icon.copy}
              {copied ? t("copied") : t("copy")}
            </Button>
          </div>
          <p className="text-xs text-faint">{t("panelLinkNote", { param: settings.panelParam })}</p>
        </div>
      )}

      <div role="tablist" aria-label={study.name} className="flex justify-center gap-1 overflow-x-auto border-b border-line-2">
        {tabs.map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-11 whitespace-nowrap border-b-2 px-4 text-sm font-semibold ${tab === k ? "border-signal text-photon" : "border-transparent text-faint hover:text-photon"}`}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {/* A viewer, or a page that is out of date, sees every tab with the controls switched off
            (the responses stay usable). */}
        <fieldset disabled={(viewer || changed) && tab !== "data"} className="contents">
        {tab === "flow" && <FormEditor study={study} update={update} openShop={() => setTab("shop")} openVillage={() => setTab("village")} />}
        {tab === "design" && <DesignPanel study={study} update={update} />}
        {tab === "shop" && hasShop && study.shop && <ShopEditor study={study} update={update} />}
        {tab === "village" && hasVillage && <VillageEditor study={study} update={update} />}
        {tab === "settings" && <Settings study={study} update={update} />}
        </fieldset>
        {tab === "data" && <ResponsesPanel study={study} role={access.role} />}
      </div>
    </main>
  );
}

const SWATCHES = ["#1F5C4E", "#673AB7", "#3F51B5", "#1A73E8", "#00796B", "#D93025", "#E8710A", "#5F6368"];

function Settings({ study, update }: { study: Study; update: (fn: (s: Study) => Study) => void }) {
  const t = useTranslations("studio.settings");
  const lang = study.languages[0] ?? "en";
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <TextInput label={t("name")} value={study.name} onChange={(v) => update((s) => ({ ...s, name: v }))} />
      <div className="flex flex-col gap-1.5">
        <Select
          label={t("language")}
          value={lang}
          onChange={(v) => update((s) => ({ ...s, languages: [v] }))}
          options={[
            ["en", t("en")],
            ["ar", t("ar")],
          ]}
        />
        <p className="text-xs text-faint">{t("languageHint")}</p>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-display text-lg">{t("theme")}</legend>
        <span className="text-[13px] font-medium text-mist">{t("accent")}</span>
        <div className="flex flex-wrap items-center gap-2">
          {SWATCHES.map((c) => {
            const on = study.accent.toLowerCase() === c.toLowerCase();
            return <button key={c} type="button" aria-label={c} aria-pressed={on} onClick={() => update((s) => ({ ...s, accent: c }))} className={"h-11 w-11 rounded-full border-2 " + (on ? "border-photon" : "border-transparent")} style={{ background: c }} />;
          })}
          <label className="flex items-center gap-2 text-[13px] text-mist">
            <input type="color" value={study.accent} onChange={(e) => update((s) => ({ ...s, accent: e.target.value }))} className="h-11 w-14 cursor-pointer rounded-md border border-line-2 bg-void" />
            {t("custom")}
          </label>
        </div>
        <MediaInput label={t("header")} value={study.header} onChange={(v) => update((s) => ({ ...s, header: v }))} />
        <p className="-mt-1 text-xs text-faint">{t("headerHint")}</p>
      </fieldset>
      <RunSettings study={study} update={update} />
    </div>
  );
}

/** Who may take part, until when, and where panel participants are sent back to. */
function RunSettings({ study, update }: { study: Study; update: (fn: (s: Study) => Study) => void }) {
  const t = useTranslations("studio.run");
  const st: StudySettings = { ...DEFAULT_SETTINGS, ...study.settings };
  const set = (patch: Partial<StudySettings>) => update((s) => ({ ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings, ...patch } }));
  const setReturn = (k: keyof StudySettings["returns"], v: string) => set({ returns: { ...st.returns, [k]: v.trim() || undefined } });
  const badUrl = (v?: string) => !!v && !/^https:\/\//.test(v);
  // datetime-local works in local time; store the moment as ISO.
  const local = st.closesAt ? new Date(Date.parse(st.closesAt) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return (
    <fieldset className="flex flex-col gap-5">
      <legend className="mb-2 font-display text-lg">{t("title")}</legend>
      <div className="flex flex-col gap-1.5">
        <Select
          label={t("repeat")}
          value={st.repeat}
          onChange={(v) => set({ repeat: v as StudySettings["repeat"] })}
          options={[
            ["both", t("repeatBoth")],
            ["device", t("repeatDevice")],
            ["panel", t("repeatPanel")],
            ["allow", t("repeatAllow")],
          ]}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <TextInput label={t("panelParam")} value={st.panelParam} onChange={(v) => set({ panelParam: v.replace(/[^\w-]/g, "").slice(0, 40) || "pid" })} />
        <p className="text-xs text-faint">{t("panelParamHint")}</p>
      </div>
      <div className="flex flex-col gap-3">
        <span className="text-[13px] font-medium text-mist">{t("returns")}</span>
        <p className="-mt-2 text-xs text-faint">{t("returnsHint")}</p>
        {(["completed", "screened", "declined"] as const).map((k) => (
          <div key={k} className="flex flex-col gap-1">
            <TextInput label={t(`return.${k}`)} value={st.returns[k] ?? ""} onChange={(v) => setReturn(k, v)} />
            {badUrl(st.returns[k]) && <p className="text-xs text-warn">{t("httpsOnly")}</p>}
          </div>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
        {t("closesAt")}
        <input type="datetime-local" value={local} onChange={(e) => set({ closesAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })} className={inputCls} />
        <span className="text-xs font-normal text-faint">{t("closesAtHint")}</span>
      </label>
    </fieldset>
  );
}
