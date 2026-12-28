"use client";

import type { Lang, Session, Study } from "./types";

/**
 * What the participant's browser needs from the server: the study, starting an attempt, and
 * saving progress. The attempt's private token stays in this browser so the participant can
 * continue after closing the page, and so nobody else can write to their attempt.
 */
export type RunState = "open" | "closed" | "notPublished";

/** Answers that stay the same however often one asks: refused, not there, already finished, too large. */
const FOR_GOOD = [400, 404, 409, 413];
/** "passing": the failure may be over in a moment (no connection, a busy server), so it is worth trying again. */
type Result<T> = { ok: true; body: T } | { ok: false; error: string; passing: boolean };

async function call<T>(url: string, init?: RequestInit): Promise<Result<T>> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
    const body = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, body: body as T } : { ok: false, error: body.error ?? "failed", passing: !FOR_GOOD.includes(res.status) };
  } catch {
    return { ok: false, error: "offline", passing: true };
  }
}
/** Gives up a request that hangs, so that it can be sent again. Older browsers wait for their own limit. */
const patience = () => (typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(30_000) : undefined);

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
  remove: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

/** A random id for this browser and study, used for the "once per device" rule. */
export function deviceKey(studyId: string) {
  const k = `asdaa-device-${studyId}`;
  let v = store.get(k);
  if (!v) {
    v = crypto.randomUUID();
    store.set(k, v);
  }
  return v;
}

/** Where the participant is, with the link's parameters (a panel ID), which the server stores only after consent. */
export type SavedAttempt = { sid: string; token: string; step: number; params?: Record<string, string> };
const attemptKey = (studyId: string, test: boolean) => `asdaa-attempt-${studyId}${test ? "-test" : ""}`;

export const attempts = {
  read(studyId: string, test: boolean): SavedAttempt | null {
    try {
      return JSON.parse(store.get(attemptKey(studyId, test)) ?? "null");
    } catch {
      return null;
    }
  },
  write: (studyId: string, test: boolean, a: SavedAttempt) => store.set(attemptKey(studyId, test), JSON.stringify(a)),
  clear: (studyId: string, test: boolean) => store.remove(attemptKey(studyId, test)),
};

export const runApi = {
  load: (id: string, test: boolean) => call<{ study: Study | null; state: RunState }>(`/api/run/${encodeURIComponent(id)}${test ? "?test=1" : ""}`),

  /** Starts an attempt. A preview may ask for a particular condition (factor id → level id). */
  start: (id: string, lang: Lang, params: Record<string, string>, test: boolean, preview?: Record<string, string>) =>
    call<{ session: Session; token: string }>(`/api/run/${encodeURIComponent(id)}/start`, {
      method: "POST",
      body: JSON.stringify({ lang, params, test, deviceKey: deviceKey(id), preview: test ? preview : undefined }),
    }),

  /** The attempt as stored, and the study in the version it started with (not for a preview). */
  resume: (sid: string, token: string) => call<{ session: Session; study?: Study }>(`/api/run/session/${encodeURIComponent(sid)}`, { headers: { "x-session-token": token }, signal: patience() }),

  save: (session: Session, token: string, keepalive = false) =>
    call<{ saved: true; quotaFull?: boolean }>(`/api/run/session/${encodeURIComponent(session.id)}`, {
      method: "PUT",
      body: JSON.stringify(session),
      headers: { "x-session-token": token },
      keepalive,
      signal: patience(),
    }),
};

/** A panel return link with the participant's panel ID filled in for {pid}. */
export function returnUrl(template: string | undefined, panelId: string | undefined) {
  if (!template || !/^https:\/\//.test(template)) return undefined;
  return template.replace(/\{pid\}/g, encodeURIComponent(panelId ?? ""));
}
