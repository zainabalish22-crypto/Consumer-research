"use client";

import { useProgress } from "@react-three/drei";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MoveInput, Pose } from "@/components/env3d/Avatar";
import { TouchControl } from "@/components/env3d/EnvironmentPrototype";
import type { PickFn } from "@/components/env3d/Scene";
import { doorPoint, faceStore, SCENES } from "@/components/env3d/scenes";
import { blockersFor, type Placed } from "@/components/env3d/sets";
import type { AvatarChoice, VillageStore as SceneStore } from "@/components/env3d/village";
import type { Lang, Session, Village, VillageStore } from "@/lib/study/types";
import { tx } from "@/lib/study/util";
import type { Log } from "./Runner";

const EnvironmentScene = dynamic(() => import("@/components/env3d/Scene"), { ssr: false });

type Line = { store: string; product: string; name: string; price: number };

/** Plain images drawn once in the browser: a roller shutter for closed units, and a blank card. */
function drawn(kind: "shutter" | "blank") {
  if (typeof document === "undefined") return "";
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = kind === "shutter" ? "#8E9196" : "#E9E6DF";
  g.fillRect(0, 0, 512, 256);
  if (kind === "shutter") {
    for (let y = 0; y < 256; y += 14) {
      g.fillStyle = y % 28 ? "#A3A6AB" : "#7B7E83";
      g.fillRect(0, y, 512, 6);
    }
  }
  return c.toDataURL("image/png");
}

/** Some sets draw two products per counter; pad with unnamed copies (never listed or sold). */
const padded = <T extends { id: string; name: string }>(list: T[]): T[] => (list.length >= 2 ? list : [...list, ...Array.from({ length: 2 - list.length }, () => ({ ...list[0], id: "pad", name: "" }))]);

/**
 * The study's stores in the shape the 3D sets draw, one per store place of the scene. Places
 * without a store become closed units.
 */
function toPlaced(village: Village, slots: { x: number; side: -1 | 1 }[], lang: Lang, closedName: string): Placed[] {
  const shutter = drawn("shutter");
  const blank = drawn("blank");
  return slots.map((slot, i) => {
    const s: VillageStore | undefined = village.stores[i];
    if (!s) {
      const store: SceneStore = { id: `closed_${i + 1}`, name: closedName, wall: "beige_wall_001", awning: "#6B6E73", sign: { bg: "#3A3D42", fg: "#D7D9DC" }, storefrontPhoto: shutter, interiorPhoto: shutter, products: padded([{ id: "none", name: "", price: 0, photo: shutter }]), closed: true };
      return { store, slot };
    }
    const products: SceneStore["products"] = s.products.map((p) => ({ id: p.id, name: tx(p.name, lang), price: p.price, was: p.was, photo: p.photo || blank }));
    const store: SceneStore = {
      id: s.id,
      name: tx(s.name, lang),
      wall: s.wall,
      awning: s.awning,
      sign: { bg: s.signBg, fg: s.signFg },
      storefrontPhoto: s.logo || s.windowAd || products[0]?.photo || blank,
      interiorPhoto: s.windowAd || products[0]?.photo || blank,
      offer: tx(s.offer, lang) || undefined,
      products: padded(products.length ? products : [{ id: "none", name: "", price: 0, photo: blank }]),
    };
    return { store, slot };
  });
}

/**
 * The 3D shopping village as a step of a study. The participant walks (drag, tap the floor, or
 * arrow keys), walks up to stores, goes in, and chooses products. Every action is logged with
 * its time; the step ends as the researcher chose: one purchase, a basket and checkout, or a
 * Done button after a minimum time.
 */
export function VillageStep({ village, lang, figure, title, body, log, onDone }: { village: Village; lang: Lang; figure: AvatarChoice; title: string; body: string; log: Log; onDone: (basket: Session["basket"]) => void }) {
  const t = useTranslations("run.village");
  const scene = SCENES.find((s) => s.id === village.scene) ?? SCENES[0];
  const placed = useMemo(() => toPlaced(village, scene.slots, lang, t("closed")), [village, scene, lang, t]);
  const money = (n: number) => `${village.currency} ${n.toFixed(village.currency === "BHD" || village.currency === "KWD" || village.currency === "OMR" ? 3 : 2)}`;
  const approachRadius = Math.min(3.2, scene.unit * 0.45);
  const [started, setStarted] = useState(false);
  const input = useRef<MoveInput>({ forward: 0, turn: 0 });
  const pose = useRef<Pose>({ ...scene.start, bounds: scene.bounds, blockers: blockersFor(scene, placed) });
  const [near, setNear] = useState<SceneStore | null>(null);
  const [inside, setInside] = useState<SceneStore | null>(null);
  const [bag, setBag] = useState<Line[]>([]);
  const [confirm, setConfirm] = useState<Line | null>(null);
  const [review, setReview] = useState(false);
  const [high, setHigh] = useState(true);
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const { progress } = useProgress();
  const onReady = useCallback(() => setReady(true), []);
  const pick = useRef<PickFn | null>(null);
  const t0 = useRef(0);
  const nearSince = useRef(0);
  const insideSince = useRef(0);
  const total = bag.reduce((s, b) => s + b.price, 0);

  useEffect(() => setHigh(window.matchMedia("(min-width: 900px)").matches), []);

  function begin() {
    setStarted(true);
    t0.current = performance.now();
    log("village_enter", { scene: scene.id, figure: figure ?? "first_person", stores: village.stores.length });
  }

  // Seconds in the village, for the Done button's minimum time.
  useEffect(() => {
    if (!started) return;
    const id = window.setInterval(() => setElapsed(Math.floor((performance.now() - t0.current) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [started]);

  // Keyboard: arrows or WASD (not while inside a store).
  useEffect(() => {
    if (!started) return;
    const keys = new Set<string>();
    const apply = () => {
      const f = (keys.has("arrowup") || keys.has("w") ? 1 : 0) - (keys.has("arrowdown") || keys.has("s") ? 1 : 0);
      const r = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0);
      input.current = { forward: f, turn: r };
    };
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (inside || !["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) return;
      e.preventDefault();
      keys.add(k);
      apply();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      apply();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [started, inside, lang]);

  // Approaching and walking away from stores, five times a second.
  const nearRef = useRef<string | null>(null);
  useEffect(() => {
    if (!started) return;
    const id = window.setInterval(() => {
      const p = pose.current;
      let best: SceneStore | null = null;
      let bestD = approachRadius;
      for (const { store, slot } of placed) {
        const [dx, dz] = doorPoint(scene, slot);
        const d = Math.hypot(p.x - dx, p.z - dz);
        if (d < bestD) {
          bestD = d;
          best = store;
        }
      }
      const now = best?.id ?? null;
      if (now !== nearRef.current) {
        if (nearRef.current) log("leave_store_area", { store: nearRef.current, ms: Math.round(performance.now() - nearSince.current) });
        if (best) log("approach_store", { store: best.id });
        nearSince.current = performance.now();
        nearRef.current = now;
        setNear(best);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [started, log, placed, scene, approachRadius]);

  function enter(s: SceneStore) {
    if (s.closed) return;
    input.current = { forward: 0, turn: 0 };
    insideSince.current = performance.now();
    setInside(s);
    log("enter_store", { store: s.id });
  }
  function leave() {
    if (inside) log("leave_store", { store: inside.id, ms: Math.round(performance.now() - insideSince.current) });
    setInside(null);
    setConfirm(null);
  }
  /** Tap on the scene: a store means walk to its door and go in; the street means walk there. */
  function tap(x: number, y: number) {
    const hit = pick.current?.(x, y);
    if (!hit) return;
    if ("ground" in hit) {
      const [x0, x1, z0, z1] = scene.bounds;
      input.current = { forward: 0, turn: 0, goto: { x: Math.min(x1, Math.max(x0, hit.ground[0])), z: Math.min(z1, Math.max(z0, hit.ground[1])) } };
      return;
    }
    const pl = placed.find((p) => p.store.id === hit.store);
    if (!pl || pl.store.closed) return;
    const [dx, dz] = doorPoint(scene, pl.slot);
    log("tap_store", { store: pl.store.id });
    input.current = { forward: 0, turn: 0, goto: { x: dx, z: dz, store: pl.store.id, face: faceStore(pl.slot), onArrive: () => enter(pl.store) } };
  }

  function finish(lines: Line[], how: "purchase" | "checkout" | "finish") {
    if (inside) log("leave_store", { store: inside.id, ms: Math.round(performance.now() - insideSince.current) });
    const value = lines.reduce((s, b) => s + b.price, 0);
    if (how === "purchase" && lines[0]) log("purchase", { store: lines[0].store, product: lines[0].product, price: lines[0].price });
    else log(how, { items: lines.length, value: Number(value.toFixed(3)) });
    // One line per product, with its quantity.
    const grouped = new Map<string, { product: string; qty: number; price: number }>();
    for (const l of lines) {
      const k = `${l.store}/${l.product}`;
      const g = grouped.get(k) ?? { product: k, qty: 0, price: l.price };
      g.qty++;
      grouped.set(k, g);
    }
    onDone([...grouped.values()]);
  }

  const minLeft = Math.max(0, (village.minSeconds ?? 0) - elapsed);

  if (!started)
    return (
      <div className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-4 py-10">
        <div className="rounded-[22px] bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {body && <p className="mt-3 whitespace-pre-line text-[16px] leading-[1.7] text-[#2D3035]">{body}</p>}
          <p className="mt-4 text-sm text-[#5C6066]">{t("how")}</p>
          <button type="button" onClick={begin} className="mt-6 h-[52px] rounded-[14px] bg-[var(--accent)] px-6 font-semibold text-white">
            {t("start")}
          </button>
        </div>
      </div>
    );

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-black text-white" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="absolute inset-0">
        <EnvironmentScene scene={scene} placed={placed} avatar={figure} input={input} pose={pose} high={high} onFps={() => {}} onReady={onReady} pick={pick} />
      </div>

      {!inside && <TouchControl input={input} onTap={tap} />}

      {!ready && (
        <div role="status" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#F7F6F2] p-6 text-[#16181B]">
          <p className="text-lg font-semibold">{t("loading")}</p>
          <div className="h-2 w-64 max-w-full overflow-hidden rounded-full bg-[#ECEAE4]">
            <div className="h-2 rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${Math.round(progress)}%` }} />
          </div>
        </div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
        {village.end !== "purchase" && (
          <span role="status" aria-live="polite" className="pointer-events-auto rounded-2xl bg-white/90 px-4 py-2 text-sm font-semibold text-[#16181B] shadow">
            {t("bag", { n: bag.length })} · {money(total)}
          </span>
        )}
        <div className="pointer-events-auto ms-auto flex gap-2">
          {village.end === "checkout" && (
            <button type="button" disabled={!bag.length} onClick={() => setReview(true)} className="h-11 rounded-xl bg-[var(--accent)] px-4 font-semibold text-white shadow disabled:opacity-50">
              {t("checkout")}
            </button>
          )}
          {village.end === "done" && (
            <button type="button" disabled={minLeft > 0} onClick={() => finish(bag, "finish")} className="h-11 rounded-xl bg-[var(--accent)] px-4 font-semibold text-white shadow disabled:opacity-60">
              {minLeft > 0 ? t("finishIn", { s: minLeft }) : t("finish")}
            </button>
          )}
        </div>
      </header>

      {near && !inside && (
        <div className="absolute inset-x-3 bottom-36 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-white p-3 text-[#16181B] shadow-lg md:bottom-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={near.storefrontPhoto} alt="" className="h-16 w-20 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{near.name}</p>
            {near.closed ? <p className="text-sm text-[#5C6066]">{t("closedNote")}</p> : near.offer && <p className="text-sm text-[#5C6066]">{near.offer}</p>}
          </div>
          {!near.closed && (
            <button type="button" onClick={() => enter(near)} className="h-11 whitespace-nowrap rounded-xl bg-[#16181B] px-4 font-semibold text-white">
              {t("enter")}
            </button>
          )}
        </div>
      )}

      {inside && (
        <section aria-label={inside.name} className="absolute inset-0 z-10 flex flex-col overflow-y-auto bg-[#F7F6F2] text-[#16181B]">
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-[#ECEAE4] bg-white p-4">
            <h2 className="text-lg font-semibold">{inside.name}</h2>
            {inside.offer && <span className="rounded-full bg-[#FFF1E8] px-3 py-1 text-sm font-semibold text-[#A2400F]">{inside.offer}</span>}
            <button type="button" onClick={leave} className="ms-auto h-11 rounded-xl border-[1.5px] border-[#E3E0D8] px-4 font-semibold">
              {t("leave")}
            </button>
          </div>
          <div className="mx-auto grid w-full max-w-3xl gap-3 p-4 sm:grid-cols-2">
            {inside.products
              .filter((p) => p.id !== "none" && p.id !== "pad")
              .map((p) => {
                const line: Line = { store: inside.id, product: p.id, name: p.name, price: p.price };
                const qty = bag.filter((b) => b.store === inside.id && b.product === p.id).length;
                const add = () => {
                  setBag((b) => [...b, line]);
                  log("add_to_bag", { store: inside.id, product: p.id, price: p.price });
                };
                const remove = () => {
                  setBag((b) => {
                    const i = b.findIndex((x) => x.store === inside.id && x.product === p.id);
                    return i < 0 ? b : [...b.slice(0, i), ...b.slice(i + 1)];
                  });
                  log("remove_from_bag", { store: inside.id, product: p.id });
                };
                return (
                  <article key={p.id} className={`flex gap-3 rounded-2xl bg-white p-3 shadow-sm ${qty ? "ring-2 ring-[var(--accent)]" : ""}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.photo} alt="" className="h-24 w-24 rounded-xl object-cover" onLoad={() => log("product_view", { store: inside.id, product: p.id })} />
                    <div className="flex flex-1 flex-col gap-1">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-sm" dir="ltr">
                        <strong>{money(p.price)}</strong>
                        {p.was && p.was > p.price && <s className="ms-2 text-[#5C6066]">{money(p.was)}</s>}
                      </p>
                      {village.end === "purchase" ? (
                        <button type="button" onClick={() => setConfirm(line)} className="mt-auto h-11 rounded-xl bg-[#16181B] font-semibold text-white">
                          {t("buy")}
                        </button>
                      ) : qty === 0 ? (
                        <button type="button" onClick={add} className="mt-auto h-11 rounded-xl bg-[#16181B] font-semibold text-white">
                          {t("add")}
                        </button>
                      ) : (
                        <div className="mt-auto flex items-center gap-2">
                          <button type="button" onClick={remove} aria-label={t("removeOne", { name: p.name })} className="h-11 w-11 rounded-xl border-[1.5px] border-[#E3E0D8] text-lg font-semibold">
                            −
                          </button>
                          <span className="flex-1 text-center text-sm font-semibold text-[var(--accent)]">{t("inBag", { n: qty })}</span>
                          <button type="button" onClick={add} aria-label={t("addAnother", { name: p.name })} className="h-11 w-11 rounded-xl bg-[#16181B] text-lg font-semibold text-white">
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
          <p className="mx-auto max-w-3xl px-4 pb-8 text-center text-xs text-[#5C6066]">{t("simulated")}</p>
        </section>
      )}

      {/* Confirming the one purchase that ends the step. */}
      {confirm && (
        <div role="dialog" aria-modal="true" aria-label={t("confirmTitle")} className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-[22px] bg-white p-6 text-[#16181B]">
            <h2 className="text-lg font-semibold">{t("confirmTitle")}</h2>
            <p className="mt-2">
              {confirm.name} · <span dir="ltr">{money(confirm.price)}</span>
            </p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => finish([confirm], "purchase")} className="h-11 flex-1 rounded-xl bg-[var(--accent)] font-semibold text-white">
                {t("confirmBuy")}
              </button>
              <button type="button" onClick={() => setConfirm(null)} className="h-11 flex-1 rounded-xl border-[1.5px] border-[#E3E0D8] font-semibold">
                {t("back")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reviewing the basket before checking out. */}
      {review && (
        <div role="dialog" aria-modal="true" aria-label={t("reviewTitle")} className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-[22px] bg-white p-6 text-[#16181B]">
            <h2 className="text-lg font-semibold">{t("reviewTitle")}</h2>
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              {bag.map((b, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{b.name}</span>
                  <span dir="ltr">{money(b.price)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between border-t border-[#ECEAE4] pt-3 font-semibold">
              <span>{t("total")}</span>
              <span dir="ltr">{money(total)}</span>
            </p>
            <p className="mt-2 text-xs text-[#5C6066]">{t("simulated")}</p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => finish(bag, "checkout")} className="h-11 flex-1 rounded-xl bg-[var(--accent)] font-semibold text-white">
                {t("placeOrder")}
              </button>
              <button type="button" onClick={() => setReview(false)} className="h-11 flex-1 rounded-xl border-[1.5px] border-[#E3E0D8] font-semibold">
                {t("back")}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
