import { EXTRA_VALUE, failedChecks, isEmpty, screensOut, shuffledOptions, visible } from "@/lib/study/answers";
import { assign, planSteps, resolveShop, usageOf } from "@/lib/study/engine";
import { SIMULATED, type Answer, type Assignment, type Block, type Lang, type Question, type Session, type Shop, type Study, type StudyEvent } from "@/lib/study/types";
import { shuffle, tx } from "@/lib/study/util";
import { MAX_GROUPS, type Attention, type Outcome, type Person } from "./pilot";

/**
 * The simulated participants of a pilot: who they are, what they are asked, and their way
 * through the study. The path follows the participant page's own rules (study/engine, study/answers).
 */

/* ------------------------------------------------------------------ answers */

const CHOICE = ["single", "dropdown", "image"];

/** Every value the question can store, or null for free answers (text, numbers, dates). */
export function valuesOf(q: Question): string[] | null {
  const extra = q.extra ? [EXTRA_VALUE[q.extra]] : [];
  if (CHOICE.includes(q.type) || q.type === "multiple") return [...(q.options ?? []).map((o) => o.value), ...extra];
  if (q.type === "ranking") return (q.options ?? []).map((o) => o.value);
  if (q.type === "likert" || q.type === "semantic") return [...Array.from({ length: q.scale?.points ?? 7 }, (_, i) => String(i + 1)), ...extra];
  return null;
}

/** Whether some participant could give this answer (used by skip logic, screening and quotas). */
export function canAnswer(q: Question, value: string): boolean {
  const values = valuesOf(q);
  if (values) return values.includes(value);
  const n = Number(value);
  if (q.type === "slider") return value !== "" && n >= (q.range?.min ?? 0) && n <= (q.range?.max ?? 100);
  if (q.type === "numeric") return value !== "" && !Number.isNaN(n) && n >= (q.limits?.min ?? -Infinity) && n <= (q.limits?.max ?? Infinity);
  return q.type !== "matrix" && q.type !== "info" && value !== "";
}

const rowKey = (q: Question, i: number) => `${q.variable}/${i + 1}`;

/** The reply keys of a question: its variable, or one per row for a matrix. */
export const keysOf = (q: Question) => (q.type === "matrix" ? (q.rows ?? []).map((_, i) => rowKey(q, i)) : [q.variable]);

/** Claude's text answer as the value the participant page would store, or undefined if it isn't one. */
export function parseAnswer(q: Question, given: Map<string, string>): Answer | undefined {
  const raw = given.get(q.variable)?.trim();
  const values = valuesOf(q);
  // A value, or the option's own words.
  const pick = (s: string) => {
    const v = s.trim();
    if (values?.includes(v)) return v;
    return (q.options ?? []).find((o) => o.label.en?.trim() === v || o.label.ar?.trim() === v)?.value;
  };
  if (q.type === "matrix") {
    const out: Record<string, string> = {};
    for (const [i, r] of (q.rows ?? []).entries()) {
      const v = (given.get(rowKey(q, i)) ?? "").trim();
      const hit = (q.options ?? []).find((o) => o.value === v || o.label.en?.trim() === v || o.label.ar?.trim() === v);
      if (!hit) return undefined;
      out[r.id] = hit.value;
    }
    return q.rows?.length ? out : undefined;
  }
  if (!raw) return undefined;
  if (q.type === "multiple" || q.type === "ranking") {
    const picked = [...new Set(raw.split("|").map(pick).filter((v): v is string => v !== undefined))];
    if (!picked.length) return undefined;
    if (q.type === "ranking") return [...picked, ...(values ?? []).filter((v) => !picked.includes(v))];
    const extra = q.extra && EXTRA_VALUE[q.extra];
    return extra && picked.includes(extra) ? [extra] : picked;
  }
  if (values) return pick(raw);
  if (q.type === "slider") {
    const r = { min: q.range?.min ?? 0, max: q.range?.max ?? 100, step: q.range?.step || 1 };
    const n = Number(raw);
    if (Number.isNaN(n)) return undefined;
    return Math.min(r.max, Math.max(r.min, r.min + Math.round((n - r.min) / r.step) * r.step));
  }
  if (q.type === "numeric") return canAnswer(q, raw) ? Number(raw) : undefined;
  if (q.type === "date") return /^\d{4}-\d\d-\d\d$/.test(raw) ? raw : undefined;
  return raw.slice(0, q.type === "short" ? 500 : 2000);
}

/** Random numbers that are the same every time for the same seed. */
export function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A valid answer from the program, for when Claude gave none. Undefined when no answer is possible. */
function fallback(q: Question, p: Person, rand: () => number): Answer | undefined {
  const values = valuesOf(q);
  const any = (a: string[]) => a[Math.floor(rand() * a.length)];
  if (q.attention && canAnswer(q, q.attention) && !(p.attention === "distracted" && rand() < 0.5)) return q.type === "multiple" ? [q.attention] : q.attention;
  if (q.type === "matrix") return q.rows?.length && q.options?.length ? Object.fromEntries(q.rows.map((r) => [r.id, any(q.options!.map((o) => o.value))])) : undefined;
  if (q.type === "ranking") return shuffle(values ?? [], `${rand()}`);
  if (values) return !values.length ? undefined : q.type === "multiple" ? [any(values)] : any(values);
  if (q.type === "slider") return parseAnswer(q, new Map([[q.variable, String((q.range?.min ?? 0) + rand() * ((q.range?.max ?? 100) - (q.range?.min ?? 0)))]]));
  if (q.type === "numeric") {
    const min = q.limits?.min ?? 0;
    return Math.round(min + rand() * ((q.limits?.max ?? min + 50) - min));
  }
  if (q.type === "date") return "2026-01-15";
  return p.lang === "ar" ? "إجابة محاكاة" : "Simulated answer";
}

/* ------------------------------------------------------------------ the way through the study */

export const sessionIdOf = (pilotId: string, n: number) => `sim${String(n).padStart(2, "0")}-${pilotId}`;

/** The shop as one question ("which product do you buy?"), so it is asked and read like the others. */
const SHOP_KEY = "shop!";
export function shopQuestion(shop: Shop, a: Assignment, seed: string): Question {
  const s = resolveShop(shop, a);
  const products = s.order === "random" ? shuffle(s.products, `${seed}-shop`) : s.products;
  const label = (lang: Lang) => (p: Shop["products"][number]) =>
    [tx(p.name, lang), `${p.price} ${s.currency}`, p.was && p.was > p.price ? `(${lang === "ar" ? "كان" : "was"} ${p.was})` : "", tx(p.offer, lang), p.sponsored ? (lang === "ar" ? "إعلان مموّل" : "sponsored") : "", tx(p.description, lang).slice(0, 160)].filter(Boolean).join(" · ");
  return { id: "shop", type: "single", variable: SHOP_KEY, required: true, text: { en: "Which product do you buy?", ar: "أي منتج تشتري؟" }, options: products.slice(0, 40).map((p) => ({ id: p.id, value: p.id, label: { en: label("en")(p), ar: label("ar")(p) } })) };
}

type PageStep = { key: string; block: Block; asked: Question[]; shown: Question[] };
export type Walk = { status: Outcome["status"]; pages: PageStep[]; answers: Record<string, Answer>; flags: string[]; basket?: Session["basket"] };

/** Takes the study from start to end with the given answers, by the participant page's rules. */
export function walk(study: Study, p: Person, seed: string, answer: (q: Question) => Answer | undefined): Walk {
  const out: Walk = { status: "completed", pages: [], answers: {}, flags: [] };
  for (const { block, key } of planSteps(study, p.assignment, seed)) {
    const page: PageStep = { key, block, asked: [], shown: [] };
    out.pages.push(page);
    if (block.type === "end") return out;
    if (block.type === "consent") {
      if (p.declines) return { ...out, status: "declined" };
      out.answers.consent_version = block.version;
    }
    if (block.type === "questions") {
      // An answer can show another question on the same page, so look again until nothing new appears.
      const given: Record<string, Answer> = {};
      const done = new Set<string>();
      for (let more = true; more; ) {
        more = false;
        for (const q of block.questions) {
          if (done.has(q.id) || !visible(q, { ...out.answers, ...given })) continue;
          done.add(q.id);
          more = true;
          const a = q.type === "info" ? undefined : answer(q);
          if (a !== undefined) given[q.variable] = a;
        }
      }
      page.shown = block.questions.filter((q) => visible(q, { ...out.answers, ...given }));
      page.asked = page.shown.filter((q) => q.type !== "info");
      const filled: Record<string, Answer> = {};
      for (const q of page.asked) {
        if (given[q.variable] !== undefined) filled[q.variable] = given[q.variable];
        else if (q.type === "ranking") filled[q.variable] = shuffledOptions(q, seed).map((o) => o.value);
      }
      if (page.asked.some((q) => q.required && isEmpty(q, filled[q.variable]))) return { ...out, status: "stuck" };
      Object.assign(out.answers, filled);
      if (screensOut(page.asked, filled)) return { ...out, status: "screened" };
      out.flags.push(...failedChecks(page.asked, filled));
    }
    if (block.type === "village" && !study.village) return { ...out, status: "stuck" };
    if (block.type === "shop") {
      if (!study.shop) return { ...out, status: "stuck" };
      const q = shopQuestion(study.shop, p.assignment, seed);
      page.shown = page.asked = [q];
      const bought = resolveShop(study.shop, p.assignment).products.find((x) => x.id === answer(q));
      // The shop's checkout needs at least one product in the basket.
      if (!bought) return { ...out, status: "stuck" };
      out.basket = [{ product: bought.id, qty: 1, price: bought.price }];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ who takes part */

/** Questions whose answer decides the path: screening, quotas and the sources of skip logic. */
function pathQuestions(study: Study, a: Assignment, seed: string): Question[] {
  const all = planSteps(study, a, seed).flatMap((s) => (s.block.type === "questions" ? s.block.questions : []));
  const sources = new Set(all.map((q) => q.showIf?.variable));
  const quotas = new Set((study.design?.quotas ?? []).map((q) => q.variable));
  return all.filter((q) => q.type !== "info" && (q.endIf?.length || sources.has(q.variable) || quotas.has(q.variable)));
}

/** The answers a path question can be given in turn; values used by skip logic are always among them. */
function turnsOf(q: Question, used: string[]): Answer[] {
  const values = valuesOf(q);
  if (q.type === "multiple") return (values ?? []).map((v) => [v]);
  if (q.type === "ranking") return [];
  if (values) return values;
  const hits = used.filter((v) => canAnswer(q, v));
  if (q.type === "slider") return [...hits.map(Number), q.range?.min ?? 0, q.range?.max ?? 100];
  if (q.type === "numeric") return [...hits.map(Number), ...[q.limits?.min, q.limits?.max].filter((n): n is number => n !== undefined)];
  return hits;
}

/** An answer given as text, in the form the participant page stores it. */
const stored = (q: Question, v: string): Answer => (q.type === "multiple" ? [v] : q.type === "numeric" || q.type === "slider" ? Number(v) : v);

/** Sets of answers tried for each person, to find the one that leads to what nobody has read yet. */
const TRIES = 30;

/**
 * The participants of a pilot, planned before Claude is asked anything. Each person gets the
 * condition, language and path that lead to the questions and answers met least so far, so
 * every branch is read in every language where 20 people can manage it. What nobody read is
 * listed in the report.
 */
export function planPeople(study: Study, pilotId: string, total: number): Person[] {
  const rand = seeded(pilotId);
  const any = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const kinds: Attention[] = shuffle(
    Array.from({ length: total }, (_, i) => (i < total * 0.5 ? "careful" : i < total * 0.8 ? "hurried" : "distracted")),
    pilotId,
  );
  const hasConsent = study.blocks.some((b) => b.type === "consent");
  const written = study.blocks.flatMap((b) => (b.type === "questions" ? b.questions : []));
  // Up to three people give an answer that screens them out, each a different one where possible.
  const bad = written.flatMap((q) => (q.endIf ?? []).filter((v) => canAnswer(q, v)).map((v) => ({ id: q.id, v }))).slice(0, 3);
  const taken: Assignment[] = [];
  const met = new Map<string, number>();
  const times = (key: string) => met.get(key) ?? 0;
  const meet = (key: string) => met.set(key, times(key) + 1);

  return kinds.map((attention, i) => {
    const n = i + 1;
    const seed = sessionIdOf(pilotId, n);
    const assignment = assign(study.design, usageOf(study.design, taken), rand);
    const cell = JSON.stringify(assignment.between);
    // The language met least in this condition, then overall.
    const lang = [...study.languages].sort((a, b) => times(`${cell} ${a}`) - times(`${cell} ${b}`) || times(a) - times(b))[0];
    const base = { n, lang, attention, assignment, declines: hasConsent && n === total };
    const screened = bad[total - 1 - n];

    const all = planSteps(study, assignment, seed).flatMap((s) => (s.block.type === "questions" ? s.block.questions : []));
    const paths = pathQuestions(study, assignment, seed).map((q) => {
      const matter = new Set([...all.filter((x) => x.showIf?.variable === q.variable).map((x) => x.showIf!.value), ...(study.design?.quotas ?? []).filter((x) => x.variable === q.variable).map((x) => x.value)]);
      const turns = turnsOf(q, [...matter]);
      const stay = turns.filter((a) => !q.endIf?.includes(String(a)));
      const choices = stay.length ? stay : turns;
      return { q, choices, matter: choices.filter((a) => matter.has(String(a))) };
    });
    const choose = (): Person["fixed"] =>
      Object.fromEntries(
        paths.flatMap(({ q, choices, matter }) => {
          if (screened?.id === q.id) return [[q.variable, stored(q, screened.v)]];
          // Half the time an answer that skip logic or a quota waits for, however many answers there are.
          return choices.length ? [[q.variable, matter.length && rand() < 0.5 ? any(matter) : any(choices)]] : [];
        }),
      );

    let best: { score: number; person: Person; trip: Walk; keys: string[] } | undefined;
    for (let t = 0; t < (paths.some((x) => x.choices.length > 1) && !base.declines ? TRIES : 1); t++) {
      const person: Person = { ...base, fixed: choose() };
      const trip = walk(study, person, seed, (q) => person.fixed[q.variable] ?? fallback(q, person, seeded(seed)));
      const shown = trip.pages.flatMap((x) => x.shown.map((q) => q.variable));
      const questions = shown.map((v) => `${lang} ${v}`);
      const answers = shown.filter((v) => person.fixed[v] !== undefined).map((v) => `${lang} ${v}=${person.fixed[v]}`);
      const fresh = (keys: string[]) => keys.filter((k) => !times(k)).length;
      const often = answers.reduce((sum, k) => sum + times(k), 0) / (answers.length || 1);
      const score = (screened && trip.status === "screened" ? 1e6 : 0) + 1000 * fresh(questions) + 100 * fresh(answers) - often;
      if (!best || score > best.score) best = { score, person, trip, keys: [...questions, ...answers] };
    }
    const { person, trip, keys } = best!;
    // What people who leave early met is read by nobody when they have nothing to answer.
    if (trip.status === "completed") {
      keys.forEach(meet);
      // Conditions are balanced by who completes, as in a real study.
      taken.push(assignment);
      meet(`${cell} ${lang}`);
      meet(lang);
    }
    return person;
  });
}

/* ------------------------------------------------------------------ what each person is told */

const ATTENTION: Record<Attention, string> = {
  careful: "reads everything carefully",
  hurried: "is in a hurry and skims long texts",
  distracted: "is distracted, reads only the first words and often misses instructions inside a question",
};

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)} […]` : s);

function askText(q: Question, lang: Lang, seed: string, fixed: Answer | undefined): string {
  const head = `${tx(q.text, lang)}${tx(q.help, lang) ? ` (${tx(q.help, lang)})` : ""}`;
  const opts = (list: { value: string; label: { en?: string; ar?: string } }[]) => list.map((o) => `${o.value} = ${tx(o.label, lang)}`).join("; ");
  const extra = q.extra ? `; ${EXTRA_VALUE[q.extra]} = ${q.extra === "none" ? "none of these" : q.extra === "not_sure" ? "not sure" : "prefer not to say"}` : "";
  const optional = q.required ? "" : ", optional";
  if (q.type === "info") return `- (text only) ${head}`;
  if (fixed !== undefined) return `- [${q.variable}] ${head}${q.options?.length ? ` {${opts(shuffledOptions(q, seed))}${extra}}` : ""} — already answered: ${Array.isArray(fixed) ? fixed.join("|") : typeof fixed === "object" ? "yes" : fixed}`;
  switch (q.type) {
    case "matrix":
      return [`- ${head} (one answer per row${optional}: ${opts(q.options ?? [])})`, ...(q.rows ?? []).map((r, i) => `  [${rowKey(q, i)}] ${tx(r.label, lang)}`)].join("\n");
    case "multiple":
      return `- [${q.variable}] ${head} (one or more, values joined with |${optional}: ${opts(shuffledOptions(q, seed))}${extra})`;
    case "ranking":
      return `- [${q.variable}] ${head} (rank all, best first, values joined with |${optional}: ${opts(shuffledOptions(q, seed))})`;
    case "likert":
    case "semantic":
      return `- [${q.variable}] ${head} (a number from 1 = ${tx(q.scale?.left, lang)} to ${q.scale?.points ?? 7} = ${tx(q.scale?.right, lang)}${optional}${extra})`;
    case "slider":
      return `- [${q.variable}] ${head} (a number from ${q.range?.min ?? 0} ${tx(q.range?.left, lang)} to ${q.range?.max ?? 100} ${tx(q.range?.right, lang)}${optional})`;
    case "numeric":
      return `- [${q.variable}] ${head} (a number${q.limits?.min !== undefined ? `, at least ${q.limits.min}` : ""}${q.limits?.max !== undefined ? `, at most ${q.limits.max}` : ""}${optional})`;
    case "date":
      return `- [${q.variable}] ${head} (a date, YYYY-MM-DD${optional})`;
    case "short":
    case "long":
      return `- [${q.variable}] ${head} (in their own words, ${q.type === "short" ? "a few words" : "one or two sentences"}${optional})`;
    default:
      return `- [${q.variable}] ${head} (one value${optional}: ${opts(shuffledOptions(q, seed))}${extra})`;
  }
}

/** The study as this person sees it, up to where they stop. Only questions they would really see. */
export function viewOf(study: Study, p: Person, seed: string): { text: string; asks: string[] } {
  const w = walk(study, p, seed, (q) => p.fixed[q.variable] ?? fallback(q, p, seeded(seed)));
  const asks: string[] = [];
  const lines = w.pages.map(({ block, shown }, i) => {
    const title = `${i + 1}. ${tx(block.title, p.lang)}`;
    const body = "body" in block ? clip(tx(block.body, p.lang), 1500) : block.type === "questions" ? tx(block.description, p.lang) : "";
    const extra = block.type === "media" ? `(${block.items.length ? "an image or video you cannot see here" : "no image or video yet"})` : block.type === "village" ? "(a 3D shopping village, not part of this test)" : "";
    const qs = shown.map((q) => {
      const fixed = p.fixed[q.variable];
      if (fixed === undefined && q.type !== "info") asks.push(...keysOf(q));
      return askText(q, p.lang, seed, fixed);
    });
    return [title, body, extra, ...qs].filter(Boolean).join("\n");
  });
  return { text: lines.join("\n\n"), asks };
}

/** Questions Claude answers in one call; longer studies are taken by fewer people per call. */
const ASKS_PER_CALL = 240;
const PEOPLE_PER_CALL = 5;

/** The people Claude plays, call by call. Those who leave before any open question need no call. */
export function groupsOf(study: Study, pilotId: string, people: Person[]): number[][] {
  const asks = people.map((p) => ({ n: p.n, asks: viewOf(study, p, sessionIdOf(pilotId, p.n)).asks.length })).filter((p) => p.asks);
  const size = Math.max(1, Math.min(PEOPLE_PER_CALL, Math.floor(ASKS_PER_CALL / Math.max(1, ...asks.map((p) => p.asks)))));
  return Array.from({ length: Math.min(MAX_GROUPS, Math.ceil(asks.length / size)) }, (_, i) => asks.slice(i * size, (i + 1) * size).map((p) => p.n));
}

/** What Claude is given for one group: each person, and the study as they see it. */
export function groupText(study: Study, pilotId: string, people: Person[]): string {
  const seen = new Map<string, number>();
  return people
    .map((p) => {
      const { text } = viewOf(study, p, sessionIdOf(pilotId, p.n));
      const same = seen.get(text);
      if (same === undefined) seen.set(text, p.n);
      const who = `## Person ${p.n}\nTakes the study in ${p.lang === "ar" ? "Arabic" : "English"} and ${ATTENTION[p.attention]}.`;
      return `${who}\n\n${same === undefined ? text : `Sees exactly the same study as person ${same}.`}`;
    })
    .join("\n\n");
}

/* ------------------------------------------------------------------ taking the study */

/** Working assumptions for the time estimate: reading speed, and seconds to give each kind of answer. */
const WORDS_A_MINUTE = 200;
const ANSWER_SECONDS: Record<Question["type"], number> = { single: 3, multiple: 6, dropdown: 4, likert: 3, semantic: 3, slider: 4, matrix: 3, ranking: 4, numeric: 5, short: 12, long: 45, date: 6, image: 5, info: 0 };
const SHOP_SECONDS = 120;
const VILLAGE_SECONDS = 180;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const readSeconds = (s: string) => (words(s) / WORDS_A_MINUTE) * 60;

/** Seconds a participant spends on a step (an estimate). */
function secondsOn({ block, shown }: PageStep, p: Person, study: Study): number {
  const t = (x: Parameters<typeof tx>[0]) => readSeconds(tx(x, p.lang));
  let s = 2 + t(block.title) + ("body" in block ? t(block.body) : 0) + (block.type === "questions" ? t(block.description) : 0);
  if (block.type === "shop") return SHOP_SECONDS + s;
  for (const q of shown) {
    const each = ANSWER_SECONDS[q.type] * (q.type === "matrix" ? (q.rows?.length ?? 1) : q.type === "ranking" ? (q.options?.length ?? 1) : 1);
    s += t(q.text) + t(q.help) + each;
    for (const o of [...(q.options ?? []), ...(q.rows ?? [])]) s += t(o.label);
  }
  if (block.type === "media") s = Math.max(s + 8 * block.items.length, block.minSeconds ?? 0);
  if (block.type === "village") s += Math.max(VILLAGE_SECONDS, study.village?.minSeconds ?? 0);
  return s;
}

/**
 * One person takes the study with Claude's answers; the result is a test session. It has no
 * times: none were measured, so none may look measured in an export.
 */
export function takeStudy(study: Study, pilotId: string, p: Person, given: Map<string, string> | undefined, at: string): { session: Session; outcome: Outcome; read: string[] } {
  const id = sessionIdOf(pilotId, p.n);
  const rand = seeded(`${id}-answers`);
  let filled = 0;
  const w = walk(study, p, id, (q) => {
    if (p.fixed[q.variable] !== undefined) return p.fixed[q.variable];
    const a = given && parseAnswer(q, given);
    if (a !== undefined && !(q.required && isEmpty(q, a))) return a;
    // Someone may leave an optional question blank.
    if (given && !q.required) return undefined;
    const f = fallback(q, p, rand);
    if (f !== undefined) filled++;
    return f;
  });
  const events: StudyEvent[] = [{ t: 0, type: "session_start", data: { lang: p.lang } }, ...w.pages.map(({ key, block }) => ({ t: 0, type: "block_enter", block: key, data: { kind: block.type } }))];
  const last: Record<Outcome["status"], string | null> = { completed: "completed", screened: "screened_out", declined: "consent_declined", stuck: null };
  if (last[w.status]) events.push({ t: 0, type: last[w.status]! });
  const session: Session = {
    id,
    studyId: study.id,
    version: study.version,
    test: true,
    lang: p.lang,
    status: w.status === "stuck" ? "active" : w.status,
    startedAt: at,
    params: { [SIMULATED]: pilotId },
    answers: w.answers,
    flags: [...new Set(w.flags)],
    assignment: p.assignment,
    ...(w.basket ? { basket: w.basket } : {}),
    events,
  };
  const seconds = w.pages.reduce((n, page) => n + (page.block.type === "end" ? 0 : secondsOn(page, p, study)), 0);
  // Questions Claude read as this person; without a reply nobody did.
  const read = given ? w.pages.flatMap((page) => page.shown.map((q) => `${p.lang} ${q.id}`)) : [];
  return { session, read, outcome: { n: p.n, status: w.status, minutes: seconds / 60, failed: session.flags, filled } };
}
