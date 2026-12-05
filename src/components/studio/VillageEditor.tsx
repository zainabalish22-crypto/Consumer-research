"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SCENES } from "@/components/env3d/scenes";
import type { Lang, Study, StoreVariant, Village, VillageProduct, VillageStore } from "@/lib/study/types";
import { uid } from "@/lib/study/util";
import { ProductVariants } from "./ShopEditor";
import { Button, Icon, IconButton, L10nInput, MediaInput, NumberInput, Panel, Select, TextInput } from "./ui";

type Update = (fn: (s: Study) => Study) => void;
const MAX_STORES = 5;
const MAX_PRODUCTS = 6;

/**
 * The village step's content: the scene, what ends the step, how the participant's figure is
 * chosen, and up to five stores with their window advert, offer and products.
 */
export function VillageEditor({ study, update }: { study: Study; update: Update }) {
  const t = useTranslations("studio.village");
  const env = useTranslations("environments");
  const v = study.village!;
  const L: Lang = study.languages[0] ?? "en";
  const langs = study.languages;
  const [open, setOpen] = useState<string | null>(v.stores[0]?.id ?? null);
  const set = (fn: (x: Village) => Village) => update((s) => ({ ...s, village: fn(s.village!) }));
  const setStore = (id: string, fn: (x: VillageStore) => VillageStore) => set((x) => ({ ...x, stores: x.stores.map((st) => (st.id === id ? fn(st) : st)) }));
  const between = (study.design?.factors ?? []).filter((f) => f.kind === "between" && f.levels.length);
  const choices = study.blocks.flatMap((b) => (b.type === "questions" ? b.questions.filter((q) => (q.type === "single" || q.type === "dropdown") && q.options?.length) : []));
  const figureQ = choices.find((q) => q.variable === v.figure.variable);
  const scene = SCENES.find((s) => s.id === v.scene) ?? SCENES[0];

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col gap-6">
        <Panel title={t("scene")}>
          <Select label={t("scene")} value={v.scene} onChange={(id) => set((x) => ({ ...x, scene: id }))} options={SCENES.map((s) => [s.id, env(`scenes.${s.id}`)] as [string, string])} />
          <p className="text-sm text-dim">{scene.blurb}</p>
          <a href={`/prototype/scenes/${scene.id}`} target="_blank" rel="noopener" className="self-start text-sm text-ice underline underline-offset-4 hover:text-photon">
            {t("walkScene")}
          </a>
        </Panel>

        <Panel title={t("endTitle")}>
          <Select
            label={t("end")}
            value={v.end}
            onChange={(end) => set((x) => ({ ...x, end }))}
            options={[
              ["purchase", t("endPurchase")],
              ["checkout", t("endCheckout")],
              ["done", t("endDone")],
            ]}
          />
          {v.end === "done" && <NumberInput label={t("minSeconds")} value={v.minSeconds} step="1" onChange={(n) => set((x) => ({ ...x, minSeconds: n === undefined ? undefined : Math.max(0, Math.round(n)) }))} />}
          <TextInput label={t("currency")} value={v.currency} onChange={(c) => set((x) => ({ ...x, currency: c.slice(0, 8) }))} />
        </Panel>

        <Panel title={t("figureTitle")}>
          <Select
            label={t("figure")}
            value={v.figure.mode}
            onChange={(mode) => set((x) => ({ ...x, figure: { ...x.figure, mode } }))}
            options={[
              ["circle", t("figureCircle")],
              ["linked", t("figureLinked")],
            ]}
          />
          {v.figure.mode === "linked" &&
            (choices.length === 0 ? (
              <p className="text-sm text-warn">{t("figureNeedsQuestion")}</p>
            ) : (
              <>
                <Select label={t("figureQuestion")} value={figureQ?.variable ?? ""} onChange={(variable) => set((x) => ({ ...x, figure: { ...x.figure, variable, woman: undefined, man: undefined } }))} options={[["", t("choose")], ...choices.map((q) => [q.variable, `${q.variable} · ${(q.text[L] ?? "").slice(0, 40)}`] as [string, string])]} />
                {figureQ && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select label={t("figureWoman")} value={v.figure.woman ?? ""} onChange={(woman) => set((x) => ({ ...x, figure: { ...x.figure, woman: woman || undefined } }))} options={[["", t("none")], ...(figureQ.options ?? []).map((o) => [o.value, o.label[L] || o.value] as [string, string])]} />
                    <Select label={t("figureMan")} value={v.figure.man ?? ""} onChange={(man) => set((x) => ({ ...x, figure: { ...x.figure, man: man || undefined } }))} options={[["", t("none")], ...(figureQ.options ?? []).map((o) => [o.value, o.label[L] || o.value] as [string, string])]} />
                  </div>
                )}
              </>
            ))}
          <p className="text-xs text-faint">{t("figureHint")}</p>
        </Panel>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-light">{t("stores", { n: v.stores.length, max: MAX_STORES })}</h2>
          <p className="text-xs text-faint">{t("closedHint")}</p>
        </div>
        {v.stores.map((st, i) => {
          const isOpen = open === st.id;
          const setP = (pid: string, fn: (p: VillageProduct) => VillageProduct) => setStore(st.id, (x) => ({ ...x, products: x.products.map((p) => (p.id === pid ? fn(p) : p)) }));
          const variant = (factor: string, level: string) => st.variants?.find((x) => x.when.factor === factor && x.when.level === level);
          const setVariant = (factor: string, level: string, part: Partial<StoreVariant>) =>
            setStore(st.id, (x) => {
              const others = (x.variants ?? []).filter((y) => !(y.when.factor === factor && y.when.level === level));
              const next: StoreVariant = { ...(variant(factor, level) ?? { when: { factor, level } }), ...part };
              const empty = !next.offer?.[L] && !next.windowAd;
              const all = empty ? others : [...others, next];
              return { ...x, variants: all.length ? all : undefined };
            });
          return (
            <section key={st.id} className="rounded-lg border border-line-2 bg-carbon">
              <div className="flex items-center gap-3 p-3">
                <span aria-hidden="true" className="h-10 w-10 shrink-0 rounded-md border border-line-3" style={{ background: st.signBg }} />
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : st.id)} className="min-h-11 flex-1 text-start">
                  <span className="block font-semibold">{st.name[L] || t("unnamed")}</span>
                  <span className="text-xs text-faint">
                    {t("productsCount", { n: st.products.length })}
                    {st.offer?.[L] ? ` · ${st.offer[L]}` : ""}
                  </span>
                </button>
                <IconButton label={t("removeStore")} onClick={() => window.confirm(t("confirmRemoveStore", { name: st.name[L] || t("unnamed") })) && set((x) => ({ ...x, stores: x.stores.filter((y) => y.id !== st.id) }))}>
                  {Icon.x}
                </IconButton>
              </div>
              {isOpen && (
                <div className="flex flex-col gap-4 border-t border-line-2 p-4">
                  <L10nInput label={t("storeName")} value={st.name} onChange={(name) => setStore(st.id, (x) => ({ ...x, name }))} langs={langs} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label={t("wall")}
                      value={st.wall}
                      onChange={(wall) => setStore(st.id, (x) => ({ ...x, wall }))}
                      options={[
                        ["white_stucco", t("wallWhite")],
                        ["beige_wall_001", t("wallBeige")],
                        ["dark_brick_wall", t("wallBrick")],
                      ]}
                    />
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["awning", t("awning")],
                          ["signBg", t("signBg")],
                          ["signFg", t("signFg")],
                        ] as const
                      ).map(([k, label]) => (
                        <label key={k} className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
                          {label}
                          <input type="color" value={st[k]} onChange={(e) => setStore(st.id, (x) => ({ ...x, [k]: e.target.value }))} className="h-11 w-full cursor-pointer rounded-md border border-line-2 bg-void" />
                        </label>
                      ))}
                    </div>
                  </div>
                  <MediaInput label={t("logo")} value={st.logo} onChange={(logo) => setStore(st.id, (x) => ({ ...x, logo }))} />
                  <MediaInput label={t("windowAd")} value={st.windowAd} accept="image/*,video/mp4,video/webm" onChange={(windowAd) => setStore(st.id, (x) => ({ ...x, windowAd }))} />
                  <p className="-mt-2 text-xs text-faint">{t("windowAdHint")}</p>
                  <L10nInput label={t("offer")} value={st.offer ?? {}} onChange={(offer) => setStore(st.id, (x) => ({ ...x, offer }))} langs={langs} />

                  {between.length > 0 && (
                    <fieldset className="flex flex-col gap-2 rounded-md border border-dashed border-line-3 p-3">
                      <legend className="px-1 text-[13px] font-medium text-mist">{t("storeVariants")}</legend>
                      <p className="text-xs text-faint">{t("storeVariantsHint")}</p>
                      {between.map((f) =>
                        f.levels.map((l) => {
                          const sv = variant(f.id, l.id);
                          return (
                            <div key={`${f.id}-${l.id}`} className="grid gap-2 sm:grid-cols-[8rem_1fr] sm:items-start">
                              <span className="pt-2 text-[13px] text-mist">
                                {f.name}: {l.label[L] || l.value}
                              </span>
                              <div className="flex flex-col gap-2">
                                <input value={sv?.offer?.[L] ?? ""} placeholder={t("variantOffer")} aria-label={t("variantOffer")} onChange={(e) => setVariant(f.id, l.id, { offer: e.target.value ? { [L]: e.target.value } : undefined })} className="min-h-10 rounded-md border border-line-2 bg-void px-3 text-sm text-photon focus:border-ice focus:outline-none" />
                                <MediaInput label={t("variantAd")} value={sv?.windowAd} accept="image/*,video/mp4,video/webm" onChange={(windowAd) => setVariant(f.id, l.id, { windowAd })} />
                              </div>
                            </div>
                          );
                        }),
                      )}
                    </fieldset>
                  )}

                  <h3 className="mt-2 font-display text-lg">{t("products")}</h3>
                  {st.products.map((p) => (
                    <div key={p.id} className="flex flex-col gap-3 rounded-md border border-line-2 p-3">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <L10nInput label={t("productName")} value={p.name} onChange={(name) => setP(p.id, (x) => ({ ...x, name }))} langs={langs} />
                        </div>
                        <IconButton label={t("removeProduct")} disabled={st.products.length <= 1} onClick={() => setStore(st.id, (x) => ({ ...x, products: x.products.filter((y) => y.id !== p.id) }))}>
                          {Icon.x}
                        </IconButton>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <NumberInput label={t("price", { c: v.currency })} value={p.price} onChange={(n) => setP(p.id, (x) => ({ ...x, price: n ?? 0 }))} />
                        <NumberInput label={t("was")} value={p.was} onChange={(n) => setP(p.id, (x) => ({ ...x, was: n }))} />
                      </div>
                      <MediaInput label={t("photo")} value={p.photo} onChange={(photo) => setP(p.id, (x) => ({ ...x, photo }))} />
                      <ProductVariants p={p} design={study.design} lang={L} priceOnly onChange={(variants) => setP(p.id, (x) => ({ ...x, variants }))} />
                    </div>
                  ))}
                  {st.products.length < MAX_PRODUCTS && (
                    <div>
                      <Button onClick={() => setStore(st.id, (x) => ({ ...x, products: [...x.products, { id: uid("vp"), name: { [L]: "" }, price: 1 }] }))}>
                        {Icon.plus} {t("addProduct")}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
        {v.stores.length < MAX_STORES && (
          <div>
            <Button
              kind="primary"
              onClick={() => {
                const id = uid("vs");
                set((x) => ({ ...x, stores: [...x.stores, { id, name: { [L]: "" }, wall: "white_stucco", awning: "#5B4636", signBg: "#1E1A17", signFg: "#F3E7D3", products: [{ id: uid("vp"), name: { [L]: "" }, price: 1 }] }] }));
                setOpen(id);
              }}
            >
              {Icon.plus} {t("addStore")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
