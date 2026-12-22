"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { Plan } from "@/lib/agent/plan";
import { Button, inputCls } from "@/components/studio/ui";

/* Lists of objects are edited as lines with "|" between the parts, e.g. "Disclosure | none, label | between". */
const lines = (v: string[]) => v.join("\n");
const unlines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const parts = (line: string) => line.split("|").map((x) => x.trim());

function toText(p: Plan) {
  return {
    title: p.title,
    question: p.question,
    hypotheses: p.hypotheses.map((h) => `${h.id} | ${h.text}`).join("\n"),
    independent: p.independent.map((x) => `${x.name} | ${x.levels.join(", ")} | ${x.kind}`).join("\n"),
    dependent: p.dependent.map((x) => `${x.name} | ${x.measure}`).join("\n"),
    controls: lines(p.controls),
    design: p.design,
    flow: lines(p.flow),
    measures: p.measures.map((m) => `${m.name} | ${m.items} | ${m.scale}`).join("\n"),
    attentionChecks: lines(p.attentionChecks),
    manipulationChecks: lines(p.manipulationChecks),
    sample: p.sample,
    ethics: lines(p.ethics),
    openPoints: lines(p.openPoints),
  };
}
type Draft = ReturnType<typeof toText>;

function fromText(d: Draft, base: Plan): Plan {
  return {
    ...base,
    title: d.title.trim(),
    question: d.question.trim(),
    hypotheses: unlines(d.hypotheses).map((l, i) => {
      const [a, ...b] = parts(l);
      return b.length ? { id: a, text: b.join(" | ") } : { id: `H${i + 1}`, text: a };
    }),
    independent: unlines(d.independent).map((l) => {
      const [name, levels = "", kind = ""] = parts(l);
      return { name, levels: levels.split(",").map((x) => x.trim()).filter(Boolean), kind: /within|ضمن/i.test(kind) ? "within" : "between" };
    }),
    dependent: unlines(d.dependent).map((l) => {
      const [name, ...m] = parts(l);
      return { name, measure: m.join(" | ") };
    }),
    controls: unlines(d.controls),
    design: d.design.trim(),
    flow: unlines(d.flow),
    measures: unlines(d.measures).map((l) => {
      const [name, items = "", scale = ""] = parts(l);
      return { name, items, scale };
    }),
    attentionChecks: unlines(d.attentionChecks),
    manipulationChecks: unlines(d.manipulationChecks),
    sample: d.sample.trim(),
    ethics: unlines(d.ethics),
    openPoints: unlines(d.openPoints),
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-line-2 pt-4">
      <h3 className="tracked font-mono text-[11px] uppercase tracking-[0.14em] text-signal">{title}</h3>
      <div className="text-[15px] leading-relaxed text-mist">{children}</div>
    </section>
  );
}
const List = ({ items }: { items: React.ReactNode[] }) =>
  items.length ? (
    <ul className="flex list-disc flex-col gap-1 ps-5">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  ) : (
    <p className="text-faint">—</p>
  );

function Area({ label, hint, value, onChange, rows = 3 }: { label: string; hint?: string; value: string; onChange: (v: string) => void; rows?: number }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 border-t border-line-2 pt-4">
      <label htmlFor={id} className="tracked font-mono text-[11px] uppercase tracking-[0.14em] text-signal">
        {label}
      </label>
      <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
      {hint && <p className="text-xs text-faint">{hint}</p>}
    </div>
  );
}

/**
 * The research plan: read-only, or edited in place (approval 1 not given yet). The plan is shown
 * in the language it was written in.
 */
export function PlanView({ plan, editable, onSave, busy }: { plan: Plan; editable: boolean; onSave: (p: Plan) => Promise<void>; busy?: boolean }) {
  const t = useTranslations("agent.plan");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [envSel, setEnvSel] = useState(plan.environment);
  const [langs, setLangs] = useState(plan.studyLanguages);
  const dir = plan.lang === "ar" ? "rtl" : "ltr";
  const env = (e: Plan["environment"]) => t(`env.${e}`);

  if (draft) {
    const set = (k: keyof Draft) => (v: string) => setDraft({ ...draft, [k]: v });
    return (
      <form
        lang={plan.lang}
        dir={dir}
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            await onSave(fromText(draft, { ...plan, environment: envSel, studyLanguages: langs.length ? langs : plan.studyLanguages }));
            setDraft(null);
          } finally {
            setSaving(false);
          }
        }}
      >
        <Area label={t("title")} value={draft.title} onChange={set("title")} rows={1} />
        <Area label={t("question")} value={draft.question} onChange={set("question")} />
        <Area label={t("hypotheses")} hint={t("hintHyp")} value={draft.hypotheses} onChange={set("hypotheses")} />
        <Area label={t("independent")} hint={t("hintIv")} value={draft.independent} onChange={set("independent")} />
        <Area label={t("dependent")} hint={t("hintDv")} value={draft.dependent} onChange={set("dependent")} />
        <Area label={t("controls")} hint={t("hintLines")} value={draft.controls} onChange={set("controls")} />
        <Area label={t("design")} value={draft.design} onChange={set("design")} />
        <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line-2 pt-4 text-sm text-mist">
          <legend className="sr-only">{t("environment")}</legend>
          <label className="flex items-center gap-2">
            {t("environment")}
            <select value={envSel} onChange={(e) => setEnvSel(e.target.value as Plan["environment"])} className="min-h-11 rounded-md border border-line-2 bg-void px-3 text-photon">
              {(["none", "shop", "village"] as const).map((e) => (
                <option key={e} value={e}>
                  {env(e)}
                </option>
              ))}
            </select>
          </label>
          <span>{t("languages")}:</span>
          {(["en", "ar"] as const).map((l) => (
            <label key={l} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={langs.includes(l)} onChange={(e) => setLangs(e.target.checked ? [...new Set([...langs, l])] : langs.filter((x) => x !== l))} className="h-5 w-5 accent-[#FF6A2B]" />
              {t(`lang.${l}`)}
            </label>
          ))}
        </fieldset>
        <Area label={t("flow")} hint={t("hintLines")} value={draft.flow} onChange={set("flow")} rows={6} />
        <Area label={t("measures")} hint={t("hintMeasures")} value={draft.measures} onChange={set("measures")} rows={5} />
        <Area label={t("attention")} hint={t("hintLines")} value={draft.attentionChecks} onChange={set("attentionChecks")} />
        <Area label={t("manipulation")} hint={t("hintLines")} value={draft.manipulationChecks} onChange={set("manipulationChecks")} />
        <Area label={t("sample")} value={draft.sample} onChange={set("sample")} />
        <Area label={t("ethics")} hint={t("hintLines")} value={draft.ethics} onChange={set("ethics")} />
        <Area label={t("open")} hint={t("hintLines")} value={draft.openPoints} onChange={set("openPoints")} />
        <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
          <Button kind="primary" type="submit" disabled={saving}>
            {t("save")}
          </Button>
          <Button kind="quiet" onClick={() => setDraft(null)}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <article lang={plan.lang} dir={dir} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <h2 className="min-w-0 flex-1 font-display text-2xl font-light">{plan.title}</h2>
        {editable && (
          <Button onClick={() => {
              setDraft(toText(plan));
              setEnvSel(plan.environment);
              setLangs(plan.studyLanguages);
            }} disabled={busy}>
            {t("edit")}
          </Button>
        )}
      </div>
      <Section title={t("question")}>
        <p>{plan.question}</p>
      </Section>
      <Section title={t("hypotheses")}>
        <List items={plan.hypotheses.map((h) => (<><strong className="text-photon">{h.id}</strong> {h.text}</>))} />
      </Section>
      <Section title={t("variables")}>
        <p className="text-xs text-faint">{t("independent")}</p>
        <List items={plan.independent.map((x) => `${x.name}: ${x.levels.join(" / ")} (${t(`kind.${x.kind}`)})`)} />
        <p className="mt-2 text-xs text-faint">{t("dependent")}</p>
        <List items={plan.dependent.map((x) => `${x.name}: ${x.measure}`)} />
        {plan.controls.length > 0 && (
          <>
            <p className="mt-2 text-xs text-faint">{t("controls")}</p>
            <List items={plan.controls} />
          </>
        )}
      </Section>
      <Section title={t("design")}>
        <p>{plan.design}</p>
        <p className="mt-1 text-sm text-dim">
          {t("environment")}: {env(plan.environment)} · {t("languages")}: {plan.studyLanguages.map((l) => t(`lang.${l}`)).join(", ")}
        </p>
      </Section>
      <Section title={t("flow")}>
        <ol className="flex list-decimal flex-col gap-1 ps-5">
          {plan.flow.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ol>
      </Section>
      <Section title={t("measures")}>
        <List items={plan.measures.map((m) => (<><strong className="text-photon">{m.name}</strong>: {m.items} <span className="text-dim">({m.scale})</span></>))} />
      </Section>
      <Section title={t("checks")}>
        <p className="text-xs text-faint">{t("attention")}</p>
        <List items={plan.attentionChecks} />
        <p className="mt-2 text-xs text-faint">{t("manipulation")}</p>
        <List items={plan.manipulationChecks} />
      </Section>
      <Section title={t("sample")}>
        <p>{plan.sample}</p>
      </Section>
      <Section title={t("ethics")}>
        <List items={plan.ethics} />
      </Section>
      {plan.openPoints.length > 0 && (
        <Section title={t("open")}>
          <List items={plan.openPoints} />
        </Section>
      )}
    </article>
  );
}
