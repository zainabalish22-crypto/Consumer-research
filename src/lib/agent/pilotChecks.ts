import { cells, exportQuestions, planSteps } from "@/lib/study/engine";
import { columnsOf } from "@/lib/study/export";
import type { Assignment, Block, Factor, L10n, Lang, Question, Study } from "@/lib/study/types";
import { canAnswer, valuesOf } from "./pilotPeople";
import type { Check, CheckKind, Outcome, Person } from "./pilot";

/**
 * The pilot's checks: problems in a study's logic that can be decided exactly, looked for in
 * every condition and not only on the paths the simulated participants happened to take.
 */

type Found = Omit<Check, "id">;

/** Longer than this (minutes) is reported; the agent's plans aim for 10 to 15 minutes. */
const LONG = 15;
/** From this many side-by-side choices a phone screen gets too narrow to read or tap. */
const PHONE_POINTS = 10;
const PHONE_COLUMNS = 6;

const blank = (t: L10n | undefined) => !t || !Object.values(t).some((v) => v?.trim());
const ofQuestion = (q: Question): Check["where"] => ({ variable: q.variable, label: q.text });

/** Problems in the study as it is written. */
export function checkLogic(study: Study): Found[] {
  const out: Found[] = [];
  const add = (kind: CheckKind, level: Check["level"], where?: Check["where"], values?: Check["values"], yours?: boolean) => out.push({ kind, level, ...(where ? { where } : {}), ...(values ? { values } : {}), ...(yours ? { yours } : {}) });
  const block = (id: string): Check["where"] => ({ block: id, label: study.blocks.find((b) => b.id === id)!.title });

  // Every condition is walked once: which steps are reached, and which questions can appear.
  const reached = new Set<string>();
  const listed = new Set<string>();
  const appears = new Map<string, { q: Question; shown: boolean; matters: boolean }>();
  const raw = new Map<string, { where: Check["where"]; value: string }>();
  let noConsent = false;
  let lateConsent = false;
  for (const between of cells(study.design)) {
    const a: Assignment = { between, orders: {} };
    const before = new Map<string, Question>();
    let consent = false;
    let ended = false;
    const steps = planSteps(study, a, "check");
    // Sections in random order: for some participants, each of them comes before the others.
    const mixed = steps.flatMap(({ block: b }) => (b.type === "questions" && b.shuffleWith ? b.questions : []));
    for (const { block: b } of steps) {
      listed.add(b.id);
      if (ended) continue;
      reached.add(b.id);
      // {factor name} is filled in with the condition's wording; anything left in braces is shown as it is.
      for (const { text, where } of textsOf(study, [b])) {
        const left = Object.values(text).join(" ").match(/\{[^{}\n]{1,60}\}/)?.[0];
        if (left) raw.set(`${where.variable ?? where.block} ${left}`, { where, value: left });
      }
      if (b.type === "end") ended = true;
      if (b.type === "consent") consent = true;
      if (b.type !== "questions") continue;
      if (!consent && b.questions.some((q) => q.type !== "info")) lateConsent = true;
      // Questions on one page can depend on each other in any order, so repeat until nothing new shows.
      const here = new Map<string, Question>();
      const matches = (q: Question) => {
        const s = q.showIf!;
        const same = here.get(s.variable);
        const earlier = before.get(s.variable) ?? (b.shuffleWith ? mixed.find((x) => x.variable === s.variable) : undefined);
        // Whoever gave a screening answer on an earlier page has already left.
        return (!!same && canAnswer(same, s.value)) || (!!earlier && canAnswer(earlier, s.value) && !earlier.endIf?.includes(s.value));
      };
      for (let more = true; more; ) {
        more = false;
        for (const q of b.questions) {
          if (here.has(q.variable) || (q.showIf?.op === "is" && !matches(q))) continue;
          here.set(q.variable, q);
          more = true;
        }
      }
      for (const q of b.questions) {
        const was = appears.get(q.id);
        const shown = here.get(q.variable) === q;
        appears.set(q.id, { q, shown: !!was?.shown || shown, matters: !!was?.matters || !q.showIf || matches(q) });
      }
      for (const [v, q] of here) before.set(v, q);
    }
    if (!consent) noConsent = true;
  }
  for (const b of study.blocks) if (!reached.has(b.id)) add(listed.has(b.id) ? "after_end" : "step_never", "must", block(b.id));

  const questions = study.blocks.flatMap((b) => (b.type === "questions" ? b.questions.map((q) => ({ q, b })) : []));
  const data = exportQuestions(study);
  const inData = data.map((q) => q.variable);
  const columns = data.flatMap((q) => columnsOf(q).map((name) => ({ name, q })));
  for (const { q, b } of questions) {
    const at = ofQuestion(q);
    const seen = appears.get(q.id);
    if (q.showIf && seen && reached.has(b.id)) {
      const values = { source: q.showIf.variable, value: q.showIf.value };
      if (!seen.shown) add("skip_never", "must", at, values);
      else if (q.showIf.op === "is_not" && !seen.matters) add("skip_always", "should", at, values);
      // In a shuffled order the question it depends on may come later for some participants.
      const source = questions.find((x) => x.q.variable === q.showIf!.variable)?.b;
      if (source && source !== b && source.shuffleWith && b.shuffleWith) add("skip_order", "must", at, values, true);
    }
    if (q.type === "info") continue;
    if (blank(q.text)) add("text_empty", "must", { variable: q.variable, label: b.title });
    const values = valuesOf(q);
    if (values?.length === 0 || (q.type === "matrix" && !(q.rows?.length && q.options?.length))) {
      add("no_options", q.required ? "must" : "should", at);
      continue;
    }
    if (q.endIf?.length) {
      const wrong = q.endIf.filter((v) => !canAnswer(q, v));
      if (wrong.length) add("screen_never", "must", at, { value: wrong.join(", ") });
      if (values && values.every((v) => q.endIf!.includes(v))) add("screen_all", "must", at);
      else if (!q.required) add("screen_optional", "should", at);
    }
    if (q.attention && (q.type === "ranking" || !canAnswer(q, q.attention))) add("attention_never", "must", at, { value: q.attention });
    if (((q.type === "likert" || q.type === "semantic") && (q.scale?.points ?? 7) >= PHONE_POINTS) || (q.type === "matrix" && (q.options?.length ?? 0) >= PHONE_COLUMNS))
      add("phone_narrow", "should", at, { n: q.type === "matrix" ? q.options!.length : q.scale!.points });
  }
  const twice = new Map(columns.filter((c, i) => columns.findIndex((x) => x.name === c.name) !== i).map((c) => [c.q.id, c]));
  for (const { name, q } of twice.values()) add("same_variable", "must", { variable: q.variable, label: q.text }, { value: name });
  for (const { where, value } of raw.values()) add("placeholder", "must", where, { value });

  for (const t of study.design?.quotas ?? []) {
    const q = questions.find((x) => x.q.variable === t.variable)?.q;
    if (!q || !inData.includes(t.variable) || !canAnswer(q, t.value) || q.endIf?.includes(t.value)) add("quota_never", "must", q ? ofQuestion(q) : { variable: t.variable, label: { en: t.variable, ar: t.variable } }, { value: t.value });
  }

  if (noConsent) add("consent_missing", "must");
  else if (lateConsent) add("consent_late", "should");

  for (const b of study.blocks) {
    if (!reached.has(b.id)) continue;
    if (b.type === "media" && !b.items.length) add("media_empty", "must", block(b.id), undefined, true);
    if (b.type === "shop" && !study.shop?.products.length) add("shop_empty", "must", block(b.id));
    if (b.type === "village" && (!study.village || (study.village.end !== "done" && !study.village.stores.some((s) => s.products.length)))) add("village_empty", "must", block(b.id));
  }
  for (const f of study.design?.factors ?? []) {
    const at = { label: { en: f.name, ar: f.name } };
    if (f.levels.length > 1 && !changesSomething(study, f)) add("factor_same", "must", at);
    if (new Set(f.levels.map((l) => l.value)).size < f.levels.length) add("level_same", "must", at);
  }

  if (study.languages.length)
    for (const lang of study.languages) {
      // For the researcher: whether the agent may translate their words is not decided yet.
      const missing = textsOf(study, study.blocks).filter(({ text }) => !blank(text) && !text[lang]?.trim());
      if (missing.length) add("text_missing", "should", missing[0].where, { lang, n: missing.length }, true);
    }
  return out;
}

/** Problems that only show once people have taken the study. */
export function checkRun(study: Study, people: Person[], outcomes: Outcome[], middle: number | null): Found[] {
  const out: Found[] = [];
  const questions = study.blocks.flatMap((b) => (b.type === "questions" ? b.questions : []));
  // Careful participants failing the same check points at its wording, not at their attention.
  const careful = new Set(people.filter((p) => p.attention === "careful").map((p) => p.n));
  const missed = new Map<string, number>();
  for (const o of outcomes) if (careful.has(o.n)) for (const v of o.failed) missed.set(v, (missed.get(v) ?? 0) + 1);
  for (const [v, n] of missed) {
    const q = questions.find((x) => x.variable === v) ?? questions.find((x) => x.attention && v.startsWith(`${x.variable}_`));
    if (n > 1 && q && canAnswer(q, q.attention!) && !people.some((p) => p.fixed[v] !== undefined)) out.push({ kind: "attention_careful", level: "should", where: ofQuestion(q), values: { n } });
  }
  if (middle !== null && middle > LONG) out.push({ kind: "long", level: "should", values: { n: Math.round(middle) } });
  return out;
}

/** Questions that can be reached but that nobody read, with the languages they were not read in. */
export function unread(study: Study, checks: Found[], read: Set<string>): { variable: string; label: L10n; langs: Lang[] }[] {
  const never = checks.filter((c) => c.kind === "skip_never" || c.kind === "step_never" || c.kind === "after_end");
  const gone = new Set(never.map((c) => c.where?.variable ?? c.where?.block));
  return study.blocks
    .flatMap((b) => (b.type === "questions" && !gone.has(b.id) ? b.questions : []))
    .filter((q) => !gone.has(q.variable))
    .map((q) => ({ variable: q.variable, label: q.text, langs: study.languages.filter((l) => !read.has(`${l} ${q.id}`)) }))
    .filter((x) => x.langs.length);
}

/** Whether anything in the study depends on this factor. */
function changesSomething(study: Study, f: Factor): boolean {
  const used = (x: unknown) => {
    const s = JSON.stringify(x) ?? "";
    return s.includes(`"factor":${JSON.stringify(f.id)}`) || (/^[\w-]+$/.test(f.name) && s.includes(`{${f.name}}`));
  };
  if (f.kind === "within") return study.blocks.some((b) => b.type === "questions" && b.repeatFor === f.id && used(b));
  const has = (type: string) => study.blocks.some((b) => b.type === type);
  return used(study.blocks) || (has("shop") && used(study.shop)) || (has("village") && used(study.village));
}

/** Every text participants read in these steps, with the step or question it belongs to. */
function textsOf(study: Study, blocks: Block[]): { text: L10n; where: NonNullable<Check["where"]> }[] {
  const out: { text: L10n; where: NonNullable<Check["where"]> }[] = [];
  for (const b of blocks) {
    const where = { block: b.id, label: b.title };
    const add = (...texts: (L10n | undefined)[]) => texts.forEach((text) => text && out.push({ text, where }));
    add(b.title);
    if ("body" in b) add(b.body);
    if (b.type === "welcome") add(b.duration);
    if (b.type === "consent") add(b.agree, b.decline);
    if (b.type === "shop") for (const p of study.shop?.products ?? []) add(p.name, p.description, p.offer);
    if (b.type === "village") for (const s of study.village?.stores ?? []) add(s.name, s.offer, ...s.products.map((p) => p.name));
    if (b.type !== "questions") continue;
    add(b.description);
    for (const q of b.questions) {
      const at = { variable: q.variable, label: q.text };
      for (const text of [q.text, q.help, q.scale?.left, q.scale?.right, q.range?.left, q.range?.right, ...[...(q.options ?? []), ...(q.rows ?? [])].map((o) => o.label), ...(q.variants ?? []).flatMap((v) => [v.text, v.help])]) if (text) out.push({ text, where: at });
    }
  }
  return out;
}
