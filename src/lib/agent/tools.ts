import type Anthropic from "@anthropic-ai/sdk";
import { newBlock, newQuestion, starterVillage } from "@/lib/study/defaults";
import type { Block, BlockType, Design, Factor, L10n, Lang, Option, Product, ProductVariant, Question, QuestionType, Shop, Study, StudySettings, Village, VillageStore } from "@/lib/study/types";
import { DEFAULT_SETTINGS } from "@/lib/study/types";
import { seenBySomeone } from "@/lib/study/engine";
import { uid, variableName } from "@/lib/study/util";

/**
 * The studio tools the Asdaa Research Agent builds a study with. Each tool changes the draft
 * study in memory and returns a short result for the agent and a line for the researcher's step
 * list. There is no tool to publish: the researcher publishes from the studio.
 */

type Json = Record<string, unknown>;
export type ToolOutcome = { study: Study; result: string; error?: boolean; done?: { summary: string; toDo: string[] } };

const L10N = { type: "object", description: "Text per study language, e.g. {\"en\": \"...\", \"ar\": \"...\"}. Give every study language.", properties: { en: { type: "string" }, ar: { type: "string" } }, additionalProperties: false };
const WHY = { type: "string", description: "One short sentence for the researcher: why this step, in the plan's language." };
const OPTIONS = {
  type: "array",
  description: "Answer options in order. value is the code stored in the data (defaults to 1, 2, 3...).",
  items: { type: "object", properties: { value: { type: "string" }, label: L10N }, required: ["label"], additionalProperties: false },
};
const QUESTION_TYPES = ["single", "multiple", "dropdown", "likert", "semantic", "slider", "matrix", "ranking", "numeric", "short", "long", "date", "image", "info"];
const BLOCK_TYPES = ["welcome", "consent", "instructions", "questions", "media", "shop", "village", "end"];
const SCENES = ["garden-village", "futuristic-district", "mall", "strip-mall", "souq", "food-court", "supermarket", "waterfront", "duty-free", "night-market", "luxury-boulevard"];
const CONDITION = { type: "object", properties: { factor: { type: "string", description: "Factor name" }, level: { type: "string", description: "Level value" } }, required: ["factor", "level"], additionalProperties: false };

const QUESTION_PROPS = {
  type: { type: "string", enum: QUESTION_TYPES },
  variable: { type: "string", description: "Export column name: lowercase letters, digits, underscores; unique in the study." },
  text: L10N,
  help: L10N,
  required: { type: "boolean" },
  options: OPTIONS,
  rows: { ...OPTIONS, description: "Matrix statements (rows). The options are the matrix columns." },
  scale: { type: "object", description: "likert and semantic: number of points and end labels.", properties: { points: { type: "integer" }, left: L10N, right: L10N }, required: ["points", "left", "right"], additionalProperties: false },
  range: { type: "object", description: "slider", properties: { min: { type: "number" }, max: { type: "number" }, step: { type: "number" }, left: L10N, right: L10N }, required: ["min", "max", "step"], additionalProperties: false },
  limits: { type: "object", description: "numeric", properties: { min: { type: "number" }, max: { type: "number" } }, additionalProperties: false },
  randomize: { type: "boolean", description: "Shuffle the options per participant." },
  extra: { type: "string", enum: ["none", "not_sure", "prefer_not"], description: "An extra separate answer such as 'Prefer not to say'." },
  attention: { type: "string", description: "Instructed-response attention check: the option value (or scale point) the participant is told to pick. Failures are flagged in the data." },
  show_if: { type: "object", description: "Skip logic: show only when an earlier question's answer matches.", properties: { variable: { type: "string" }, op: { type: "string", enum: ["is", "is_not"] }, value: { type: "string" } }, required: ["variable", "op", "value"], additionalProperties: false },
  end_if: { type: "array", items: { type: "string" }, description: "Screening (single or dropdown): option values that end the study politely (screened out)." },
};

const tool = (name: string, description: string, properties: Json, required: string[] = []): Anthropic.Beta.BetaTool => ({
  name,
  description,
  input_schema: { type: "object", properties: { ...properties, why: WHY }, required: [...required, "why"], additionalProperties: false },
});

export const AGENT_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool("view_study", "Shows the draft study as it is now: steps with their ids, questions with variables, the design, settings and any shop or village.", {}),
  tool("set_basics", "Sets the study's name and languages. With two languages, every text must be given in both.", { name: { type: "string" }, languages: { type: "array", items: { type: "string", enum: ["en", "ar"] } } }, ["name", "languages"]),
  tool(
    "add_block",
    "Adds a step to the participant flow. Returns its id. Types: welcome, consent, instructions, questions (a section of questions), media (images or videos the researcher uploads later), shop (e-commerce simulator; set it up with set_shop), village (3D shopping village; set it up with set_village), end (thank-you page with optional completion code).",
    {
      type: { type: "string", enum: BLOCK_TYPES },
      title: L10N,
      body: { ...L10N, description: "Main text (welcome, consent, instructions, media, shop, village, end)." },
      description: { ...L10N, description: "Section description (questions)." },
      agree: L10N,
      decline: L10N,
      duration: { ...L10N, description: "Welcome: how long the study takes." },
      code: { type: "string", description: "End: completion code shown to participants." },
      min_seconds: { type: "integer", description: "Media: minimum viewing time." },
      position: { type: "integer", description: "0-based place in the flow. Default: before the end page, or last." },
    },
    ["type"],
  ),
  tool(
    "update_block",
    "Changes a step's text or section options.",
    {
      block_id: { type: "string" },
      title: L10N,
      body: L10N,
      description: L10N,
      agree: L10N,
      decline: L10N,
      duration: L10N,
      code: { type: "string" },
      shuffle_questions: { type: "boolean", description: "Questions: show this section's questions in random order." },
      repeat_for: { type: "string", description: "Questions: within-subjects factor name; the section is shown once per level, in Latin-square order. Empty string to clear." },
      position: { type: "integer", description: "Move the step to this 0-based place." },
    },
    ["block_id"],
  ),
  tool("remove_block", "Removes a step and its questions.", { block_id: { type: "string" } }, ["block_id"]),
  tool("add_question", "Adds a question to a questions section. Type info is a display-only text between questions.", { block_id: { type: "string" }, ...QUESTION_PROPS, position: { type: "integer" } }, ["block_id", "type", "variable", "text"]),
  tool("update_question", "Changes a question, found by its variable. Only the fields given change.", { ...QUESTION_PROPS, variable: { type: "string", description: "The question's current variable." }, new_variable: { type: "string" } }, ["variable"]),
  tool("remove_question", "Removes a question, found by its variable.", { variable: { type: "string" } }, ["variable"]),
  tool(
    "set_design",
    "Sets the experiment: factors with levels (between-subjects: each participant gets one level, balanced by fewest completed responses; within-subjects: every level, Latin-square order) and quotas on screening answers. Replaces the whole design. Text anywhere may contain {Factor name}, replaced by the participant's level label.",
    {
      factors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Short factor name, e.g. Disclosure" },
            kind: { type: "string", enum: ["between", "within"] },
            levels: { type: "array", items: { type: "object", properties: { value: { type: "string", description: "Short code in the data, e.g. label" }, label: L10N }, required: ["value", "label"], additionalProperties: false } },
          },
          required: ["name", "kind", "levels"],
          additionalProperties: false,
        },
      },
      quotas: { type: "array", items: { type: "object", properties: { variable: { type: "string" }, value: { type: "string" }, target: { type: "integer" } }, required: ["variable", "value", "target"], additionalProperties: false } },
    },
    ["factors"],
  ),
  tool("set_question_variant", "Gives a question different wording in one condition (a between-subjects level, or the level a within-subjects section is showing).", { variable: { type: "string" }, condition: CONDITION, text: L10N, help: L10N }, ["variable", "condition"]),
  tool(
    "set_step_conditions",
    "Shows a step only to participants in some levels (e.g. the ad with the label only in the 'label' condition). Empty list: everyone.",
    { block_id: { type: "string" }, conditions: { type: "array", items: { type: "object", properties: { factor: { type: "string" }, levels: { type: "array", items: { type: "string" } } }, required: ["factor", "levels"], additionalProperties: false } } },
    ["block_id", "conditions"],
  ),
  tool(
    "set_shop",
    "Sets up the e-commerce simulator used by the shop step: name, currency, categories and products (placeholder photos; the researcher uploads real ones). Prices, offers and sponsored placement can differ by condition.",
    {
      name: L10N,
      currency: { type: "string", description: "e.g. BHD, AED, SAR, USD" },
      categories: { type: "array", items: L10N },
      order: { type: "string", enum: ["fixed", "random"] },
      budget: { type: "number" },
      products: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: L10N,
            description: L10N,
            category: { type: "integer", description: "0-based index into categories" },
            price: { type: "number" },
            was: { type: "number" },
            offer: L10N,
            sponsored: { type: "boolean" },
            rating: { type: "number" },
            variants: { type: "array", items: { type: "object", properties: { condition: CONDITION, price: { type: "number" }, was: { type: "number" }, offer: L10N, sponsored: { type: "boolean" } }, required: ["condition"], additionalProperties: false } },
          },
          required: ["name", "price"],
          additionalProperties: false,
        },
      },
    },
    ["name", "currency", "products"],
  ),
  tool(
    "set_village",
    "Sets up the 3D shopping village used by the village step: scene, up to five stores with products (placeholder photos), and what ends the step (one purchase, basket and checkout, or a Done button after min_seconds). Store offers can differ by condition.",
    {
      scene: { type: "string", enum: SCENES },
      currency: { type: "string" },
      end: { type: "string", enum: ["purchase", "checkout", "done"] },
      min_seconds: { type: "integer" },
      stores: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: L10N,
            offer: L10N,
            products: { type: "array", items: { type: "object", properties: { name: L10N, price: { type: "number" }, was: { type: "number" } }, required: ["name", "price"], additionalProperties: false } },
            variants: { type: "array", items: { type: "object", properties: { condition: CONDITION, offer: L10N }, required: ["condition"], additionalProperties: false } },
          },
          required: ["name", "products"],
          additionalProperties: false,
        },
      },
    },
    ["scene", "currency", "end", "stores"],
  ),
  tool(
    "set_settings",
    "How the study runs once published: repeats (allow, once per device, once per panel ID, or both) and the link parameter carrying the panel ID (Prolific: PROLIFIC_PID).",
    { repeat: { type: "string", enum: ["allow", "device", "panel", "both"] }, panel_param: { type: "string" } },
    ["repeat"],
  ),
  tool(
    "finish_build",
    "Call once when the study matches the approved plan (or the researcher's requested change is done). Ends the build and asks the researcher to review it.",
    { summary: { type: "string", description: "What was built, in the plan's language, 2-5 sentences." }, to_do: { type: "array", items: { type: "string" }, description: "What the researcher must still do (e.g. paste approved consent text, upload ad images, set return links), in the plan's language." } },
    ["summary", "to_do"],
  ),
];

/* ------------------------------------------------------------------ helpers */

class ToolError extends Error {}
const bad = (m: string): never => {
  throw new ToolError(m);
};

const str = (v: unknown, max = 5000) => (typeof v === "string" ? v.slice(0, max) : undefined);
const json = (v: unknown) => JSON.stringify(v) ?? "";
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
/**
 * Text per language, for every language of the study: a participant would otherwise meet a page
 * in the wrong language. On an edit, a language not given keeps its text (before).
 */
function l10n(v: unknown, langs: string[], before?: L10n): L10n | undefined {
  if (!isObj(v)) return undefined;
  const out: L10n = { ...before };
  for (const k of langs) if (typeof v[k] === "string") out[k as Lang] = (v[k] as string).slice(0, 8000);
  const missing = langs.filter((k) => !out[k as Lang]?.trim());
  if (missing.length && missing.length < langs.length) bad(`Give this text in every study language (${langs.join(", ")}); ${missing.join(", ")} is missing in ${json(v).slice(0, 200)}.`);
  return Object.keys(out).length ? out : undefined;
}
/** Names the languages an edit left as they were, so the agent can check they still fit. */
const keptNote = (what: string, v: unknown, langs: string[]) => {
  const kept = isObj(v) ? langs.filter((k) => typeof v[k] !== "string") : [];
  return kept.length ? ` The ${kept.join(", ")} ${what} was kept as it is.` : "";
};
/** The same words in every study language, for defaults the tools fill in. */
const inAll = (langs: string[], text: (lang: string) => string): L10n => Object.fromEntries(langs.map((k) => [k, text(k)]));
const arr = (v: unknown, max = 60): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const both = (x?: L10n) => [x?.en && `EN: ${x.en}`, x?.ar && `AR: ${x.ar}`].filter(Boolean).join(" | ");

const allQuestions = (s: Study) => s.blocks.flatMap((b) => (b.type === "questions" ? b.questions : []));
function findQuestion(s: Study, variable: unknown): Question {
  const q = allQuestions(s).find((x) => x.variable === variable);
  return q ?? bad(`No question with variable "${String(variable)}". Use view_study to see the variables.`);
}
function findBlock(s: Study, id: unknown): Block {
  return s.blocks.find((b) => b.id === id) ?? bad(`No step with id "${String(id)}". Use view_study to see the ids.`);
}
function findFactor(s: Study, name: unknown): Factor {
  const f = s.design?.factors.find((x) => x.name === name || x.id === name);
  return f ?? bad(`No factor "${String(name)}". Set the design first with set_design.`);
}
function when(s: Study, c: unknown) {
  if (!isObj(c)) bad("condition needs factor and level.");
  const f = findFactor(s, (c as Json).factor);
  const l = f.levels.find((x) => x.value === (c as Json).level || x.id === (c as Json).level) ?? bad(`Factor ${f.name} has no level "${String((c as Json).level)}".`);
  return { factor: f.id, level: l.id };
}

function options(v: unknown, langs: string[]): Option[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return arr(v, 40).map((o, i) => {
    const label = isObj(o) ? l10n(o.label, langs) : undefined;
    if (!label) bad(`Option ${i + 1} needs a label.`);
    const value = isObj(o) && typeof o.value === "string" && o.value.trim() ? o.value.trim().slice(0, 60) : String(i + 1);
    return { id: uid("o"), value, label: label! };
  });
}

/** Applies the question fields in the input to q (only those given). */
function applyQuestion(s: Study, q: Question, i: Json) {
  const langs = s.languages;
  if (i.text !== undefined) q.text = l10n(i.text, langs, q.text) ?? bad("text must be given per language, e.g. {\"en\": \"...\"}.");
  if (i.help !== undefined) q.help = l10n(i.help, langs, q.help);
  if (typeof i.required === "boolean") q.required = i.required;
  if (i.options !== undefined) q.options = options(i.options, langs);
  if (i.rows !== undefined) q.rows = options(i.rows, langs);
  if (isObj(i.scale)) {
    const points = Math.round(num(i.scale.points) ?? 7);
    if (points < 2 || points > 11) bad("scale points must be 2 to 11.");
    q.scale = { points, left: l10n(i.scale.left, langs) ?? {}, right: l10n(i.scale.right, langs) ?? {} };
  }
  if (isObj(i.range)) {
    const [min, max, step] = [num(i.range.min) ?? 0, num(i.range.max) ?? 100, num(i.range.step) ?? 1];
    if (max <= min || step <= 0) bad("range needs min < max and a positive step.");
    q.range = { min, max, step, left: l10n(i.range.left, langs) ?? {}, right: l10n(i.range.right, langs) ?? {} };
  }
  if (isObj(i.limits)) q.limits = { min: num(i.limits.min), max: num(i.limits.max) };
  if (typeof i.randomize === "boolean") q.randomize = i.randomize;
  if (i.extra === "none" || i.extra === "not_sure" || i.extra === "prefer_not") q.extra = i.extra;
  if (i.attention !== undefined) q.attention = str(i.attention, 60) || undefined;
  if (i.show_if !== undefined) {
    if (isObj(i.show_if)) {
      const v = String(i.show_if.variable ?? "");
      findQuestion(s, v);
      q.showIf = { variable: v, op: i.show_if.op === "is_not" ? "is_not" : "is", value: String(i.show_if.value ?? "") };
    } else q.showIf = undefined;
  }
  if (i.end_if !== undefined) q.endIf = arr(i.end_if, 40).map(String);

  const choice = ["single", "multiple", "dropdown", "ranking", "image", "matrix"].includes(q.type);
  if (choice && !q.options?.length) bad(`A ${q.type} question needs options.`);
  if (q.type === "matrix" && !q.rows?.length) bad("A matrix question needs rows (statements).");
  if ((q.type === "likert" || q.type === "semantic") && !q.scale) bad(`A ${q.type} question needs a scale.`);
  if (q.endIf?.length && q.type !== "single" && q.type !== "dropdown") bad("end_if works with single and dropdown questions only.");
  if (q.attention && q.options && !q.options.some((o) => o.value === q.attention)) bad(`attention must be one of the option values: ${q.options.map((o) => o.value).join(", ")}.`);
}

const defaultPlace = (s: Study) => {
  const end = s.blocks.findIndex((b) => b.type === "end");
  return end === -1 ? s.blocks.length : end;
};
const move = <T,>(list: T[], item: T, to: number) => {
  const rest = list.filter((x) => x !== item);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, item);
  return rest;
};

/* ------------------------------------------------------------------ outline */

/** The study as text for the agent, with the ids its tools need. */
export function agentOutline(s: Study): string {
  const lines = [`Study "${s.name}", languages: ${s.languages.join(", ")}`, "Flow:"];
  const factorName = (id: string) => s.design?.factors.find((f) => f.id === id);
  s.blocks.forEach((b, i) => {
    const cond = b.showFor?.length ? ` [only for ${b.showFor.map((c) => `${factorName(c.factor)?.name}=${c.levels.map((l) => factorName(c.factor)?.levels.find((x) => x.id === l)?.value).join("/")}`).join(", ")}]` : "";
    lines.push(`${i}. ${b.type} id=${b.id}: ${both(b.title)}${cond}`);
    if (b.type === "questions") {
      if (b.repeatFor) lines.push(`   repeated per level of ${factorName(b.repeatFor)?.name}`);
      if (b.shuffleQuestions) lines.push("   questions shuffled");
      for (const q of b.questions) {
        const extras = [
          q.required ? "required" : "optional",
          q.options?.length ? `options ${q.options.map((o) => `${o.value}=${o.label.en ?? o.label.ar}`).join("; ")}` : "",
          q.rows?.length ? `${q.rows.length} rows` : "",
          q.scale ? `${q.scale.points}-point` : "",
          q.attention ? `attention check (expects ${q.attention})` : "",
          q.showIf ? `shown if ${q.showIf.variable} ${q.showIf.op} ${q.showIf.value}` : "",
          q.endIf?.length ? `screens out ${q.endIf.join(",")}` : "",
          q.variants?.length ? `${q.variants.length} condition variant(s)` : "",
        ].filter(Boolean);
        lines.push(`   - ${q.variable} [${q.type}] ${both(q.text)} (${extras.join(", ")})`);
      }
    } else if ("body" in b && both(b.body)) lines.push(`   ${both(b.body).slice(0, 300)}`);
  });
  if (s.design?.factors.length) {
    lines.push("Design:");
    for (const f of s.design.factors) lines.push(`  ${f.name} (${f.kind}): ${f.levels.map((l) => `${l.value}=${l.label.en ?? l.label.ar}`).join(", ")}`);
    for (const q of s.design.quotas) lines.push(`  quota: ${q.variable}=${q.value} target ${q.target}`);
  }
  if (s.shop) lines.push(`Shop: ${both(s.shop.name)}, ${s.shop.products.length} products, ${s.shop.currency}`);
  if (s.village) lines.push(`Village: ${s.village.scene}, ${s.village.stores.length} stores, ends by ${s.village.end}`);
  const st = s.settings ?? DEFAULT_SETTINGS;
  lines.push(`Settings: repeats ${st.repeat}, panel parameter ${st.panelParam}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ run */

/**
 * Runs one tool on a copy of the study. Errors come back as an error result for the agent to
 * fix. "published": the study is live, so its run settings are the researcher's alone.
 */
export function runTool(study: Study, name: string, input: unknown, published = false): ToolOutcome {
  const s: Study = structuredClone(study);
  const i: Json = isObj(input) ? input : {};
  const langs = s.languages;
  try {
    switch (name) {
      case "view_study":
        return { study, result: agentOutline(study) };

      case "set_basics": {
        const languages = [...new Set(arr(i.languages, 2).filter((l): l is "en" | "ar" => l === "en" || l === "ar"))];
        if (!languages.length) bad("languages must include en or ar.");
        s.name = str(i.name, 200)?.trim() || s.name;
        s.languages = languages;
        return { study: s, result: `Name "${s.name}", languages ${languages.join(", ")}.` };
      }

      case "add_block": {
        const type = String(i.type) as BlockType;
        if (!BLOCK_TYPES.includes(type)) bad(`Unknown step type ${type}.`);
        if ((type === "shop" || type === "village") && s.blocks.some((b) => b.type === type)) bad(`The study already has a ${type} step.`);
        const b = newBlock(type) as Block & Json;
        for (const k of ["title", "body", "description", "agree", "decline", "duration"] as const) {
          const v = l10n(i[k], langs);
          if (v) (b as Json)[k] = v;
        }
        if (type === "end" && typeof i.code === "string") (b as Json).code = i.code.slice(0, 60);
        if (type === "media" && num(i.min_seconds) !== undefined) (b as Json).minSeconds = Math.max(0, Math.round(num(i.min_seconds)!));
        // Starter text not given by the agent is kept only in the study's languages.
        for (const k of ["title", "body", "description", "agree", "decline", "duration"]) {
          const v = (b as Json)[k];
          if (isObj(v)) (b as Json)[k] = Object.fromEntries(Object.entries(v).filter(([lang]) => langs.includes(lang as "en")));
        }
        if (type === "village" && !s.village) s.village = starterVillage();
        const at = num(i.position) ?? defaultPlace(s);
        s.blocks = move([...s.blocks, b as Block], b as Block, at);
        return { study: s, result: `Added ${type} step id=${b.id} at position ${s.blocks.indexOf(b as Block)}.` };
      }

      case "update_block": {
        const b = findBlock(s, i.block_id) as Block & Json;
        let kept = "";
        for (const k of ["title", "body", "description", "agree", "decline", "duration"] as const) {
          if (i[k] === undefined) continue;
          if (!(k in b) && !(k === "description" && b.type === "questions") && !(k === "duration" && b.type === "welcome")) bad(`A ${b.type} step has no ${k}.`);
          (b as Json)[k] = l10n(i[k], langs, b[k] as L10n | undefined) ?? bad(`${k} must be given per language, e.g. {"${langs[0]}": "..."}. To empty it, give "" in every study language.`);
          kept += keptNote(k, i[k], langs);
        }
        if (typeof i.code === "string" && b.type === "end") (b as Json).code = i.code.slice(0, 60);
        if (b.type === "questions") {
          if (typeof i.shuffle_questions === "boolean") b.shuffleQuestions = i.shuffle_questions;
          if (typeof i.repeat_for === "string") {
            if (!i.repeat_for) b.repeatFor = undefined;
            else {
              const f = findFactor(s, i.repeat_for);
              if (f.kind !== "within") bad(`${f.name} is between-subjects; repeat_for needs a within-subjects factor.`);
              b.repeatFor = f.id;
            }
          }
        }
        if (num(i.position) !== undefined) s.blocks = move(s.blocks, b, num(i.position)!);
        return { study: s, result: `Updated step ${b.id}.${kept}` };
      }

      case "remove_block": {
        const b = findBlock(s, i.block_id);
        s.blocks = s.blocks.filter((x) => x !== b);
        if (b.type === "village") s.village = undefined;
        if (b.type === "shop") s.shop = undefined;
        return { study: s, result: `Removed step ${b.id}.` };
      }

      case "add_question": {
        const b = findBlock(s, i.block_id);
        if (b.type !== "questions") bad("Questions go in a questions step.");
        const type = String(i.type) as QuestionType;
        if (!QUESTION_TYPES.includes(type)) bad(`Unknown question type ${type}.`);
        const variable = variableName(String(i.variable ?? ""));
        if (!variable) bad("variable is required.");
        if (allQuestions(s).some((q) => q.variable === variable)) bad(`Variable ${variable} is already used.`);
        const q: Question = { ...newQuestion(type, 1), variable, required: type !== "info" };
        // Starter options and scales are replaced by what the agent gives; kept otherwise.
        q.text = {};
        if (q.help) q.help = undefined;
        applyQuestion(s, q, i);
        if (!Object.values(q.text).some(Boolean)) bad("text is required.");
        const qs = (b as Extract<Block, { type: "questions" }>).questions;
        const at = num(i.position) ?? qs.length;
        (b as Extract<Block, { type: "questions" }>).questions = move([...qs, q], q, at);
        return { study: s, result: `Added ${type} question ${variable} to step ${b.id}.` };
      }

      case "update_question": {
        const q = findQuestion(s, i.variable);
        if (typeof i.type === "string" && i.type !== q.type) {
          if (!QUESTION_TYPES.includes(i.type)) bad(`Unknown question type ${i.type}.`);
          q.type = i.type as QuestionType;
        }
        if (typeof i.new_variable === "string" && i.new_variable !== q.variable) {
          const v = variableName(i.new_variable);
          if (!v || allQuestions(s).some((x) => x.variable === v)) bad(`Variable ${v} is empty or already used.`);
          q.variable = v;
        }
        applyQuestion(s, q, { ...i, variable: undefined });
        return { study: s, result: `Updated question ${q.variable}.${keptNote("text", i.text, langs)}${keptNote("help", i.help, langs)}` };
      }

      case "remove_question": {
        const q = findQuestion(s, i.variable);
        const used = allQuestions(s).filter((x) => x.showIf?.variable === q.variable).map((x) => x.variable);
        if (used.length) bad(`${used.join(", ")} depend on ${q.variable} (show_if). Change them first.`);
        for (const b of s.blocks) if (b.type === "questions") b.questions = b.questions.filter((x) => x !== q);
        return { study: s, result: `Removed question ${q.variable}.` };
      }

      case "set_design": {
        const old = s.design;
        const factors: Factor[] = arr(i.factors, 6).map((f) => {
          if (!isObj(f) || !str(f.name)) bad("Each factor needs a name.");
          const F = f as Json;
          const kept = old?.factors.find((x) => x.name === F.name);
          const levels = arr(F.levels, 12).map((l, n) => {
            if (!isObj(l) || !str(l.value)) bad(`Level ${n + 1} of ${String(F.name)} needs a value.`);
            const value = variableName(String((l as Json).value)) || `l${n + 1}`;
            return { id: kept?.levels.find((x) => x.value === value)?.id ?? uid("l"), value, label: l10n((l as Json).label, langs) ?? inAll(langs, () => value) };
          });
          if (levels.length < 2) bad(`${String(F.name)} needs at least two levels.`);
          return { id: kept?.id ?? uid("f"), name: String(F.name).slice(0, 60), kind: F.kind === "within" ? "within" : "between", levels } as Factor;
        });
        const quotas = arr(i.quotas, 20).map((q) => {
          if (!isObj(q)) bad("Each quota needs variable, value and target.");
          const Q = q as Json;
          const question = findQuestion(s, Q.variable);
          if (question.type !== "single" && question.type !== "dropdown") bad("Quotas use single or dropdown screening questions.");
          const target = Math.round(num(Q.target) ?? 0);
          if (target < 1) bad("A quota target must be at least 1.");
          return { id: uid("qt"), variable: question.variable, value: String(Q.value), target };
        });
        s.design = factors.length || quotas.length ? ({ factors, quotas } satisfies Design) : undefined;
        // Conditions on a removed factor are dropped. A step limited to levels that are gone stays
        // hidden, so it can't reach the wrong group, until the agent sets it again or removes it.
        const ok = (c: { factor: string; level: string }) => factors.some((f) => f.id === c.factor && f.levels.some((l) => l.id === c.level));
        for (const b of s.blocks) {
          if (b.showFor) b.showFor = b.showFor.filter((c) => factors.some((f) => f.id === c.factor)).map((c) => ({ ...c, levels: c.levels.filter((l) => ok({ factor: c.factor, level: l })) }));
          if (b.type === "questions") {
            if (b.repeatFor && !factors.some((f) => f.id === b.repeatFor && f.kind === "within")) b.repeatFor = undefined;
            for (const q of b.questions) if (q.variants) q.variants = q.variants.filter((v) => ok(v.when));
          }
        }
        const lost = s.blocks.filter((b) => !seenBySomeone(b, s.design)).map((b) => b.id);
        const n = factors.filter((f) => f.kind === "between").reduce((a, f) => a * f.levels.length, 1);
        return { study: s, result: `Design set: ${factors.map((f) => `${f.name} (${f.kind}: ${f.levels.map((l) => l.value).join("/")})`).join("; ") || "no factors"}; ${n} between-subjects condition(s); ${quotas.length} quota(s).${lost.length ? ` Now shown to nobody: ${lost.join(", ")}. Set their conditions again with set_step_conditions, or remove them.` : ""}` };
      }

      case "set_question_variant": {
        const q = findQuestion(s, i.variable);
        const w = when(s, i.condition);
        const v = { when: w, text: l10n(i.text, langs), help: l10n(i.help, langs) };
        q.variants = [...(q.variants ?? []).filter((x) => !(x.when.factor === w.factor && x.when.level === w.level)), v];
        return { study: s, result: `Variant set for ${q.variable}.` };
      }

      case "set_step_conditions": {
        const b = findBlock(s, i.block_id);
        if (b.type === "end" && arr(i.conditions).length) bad("The end step is for everyone; it can't have conditions.");
        const conds = arr(i.conditions, 6).map((c) => {
          if (!isObj(c)) bad("Each condition needs factor and levels.");
          const f = findFactor(s, (c as Json).factor);
          if (f.kind !== "between") bad("Steps can be limited by between-subjects factors only.");
          const levels = arr((c as Json).levels, 12).map((l) => f.levels.find((x) => x.value === l || x.id === l)?.id ?? bad(`${f.name} has no level "${String(l)}".`));
          if (!levels.length) bad(`List the ${f.name} levels that see this step, or leave the factor out to show it to all of them.`);
          return { factor: f.id, levels };
        });
        b.showFor = conds.length ? conds : undefined;
        if (!seenBySomeone(b, s.design)) bad("No participant is in all of these groups at once, so nobody would see this step. Give each factor once, with every level that sees it.");
        return { study: s, result: conds.length ? `Step ${b.id} shown only for the given levels.` : `Step ${b.id} shown to everyone.` };
      }

      case "set_shop": {
        const cats = arr(i.categories, 12).map((c) => ({ id: uid("c"), name: l10n(c, langs) ?? {} }));
        if (!cats.length) cats.push({ id: uid("c"), name: inAll(langs, (k) => (k === "ar" ? "المنتجات" : "Products")) });
        const photos = ["/samples/iced-latte.jpg", "/samples/cold-brew-milk.jpg"];
        const products: Product[] = arr(i.products, 40).map((p, n) => {
          if (!isObj(p)) bad("Each product needs a name and price.");
          const P = p as Json;
          const price = num(P.price) ?? bad(`Product ${n + 1} needs a price.`);
          const variants: ProductVariant[] = arr(P.variants, 12).map((v) => {
            const V = isObj(v) ? v : {};
            return { when: when(s, V.condition), price: num(V.price), was: num(V.was), offer: l10n(V.offer, langs), sponsored: typeof V.sponsored === "boolean" ? V.sponsored : undefined };
          });
          return {
            id: uid("p"),
            name: l10n(P.name, langs) ?? bad(`Product ${n + 1} needs a name.`),
            description: l10n(P.description, langs) ?? {},
            category: cats[Math.round(num(P.category) ?? 0)]?.id ?? cats[0].id,
            price: price!,
            was: num(P.was),
            offer: l10n(P.offer, langs),
            sponsored: P.sponsored === true || undefined,
            rating: num(P.rating),
            images: [photos[n % photos.length]],
            variants: variants.length ? variants : undefined,
          };
        });
        if (!products.length) bad("The shop needs at least one product.");
        const shop: Shop = { name: l10n(i.name, langs) ?? {}, currency: str(i.currency, 8)?.toUpperCase() || "USD", categories: cats, products, banners: [], order: i.order === "random" ? "random" : "fixed", budget: num(i.budget), accent: s.shop?.accent ?? "#1F5C4E" };
        s.shop = shop;
        if (s.kind !== "shop") s.kind = "shop";
        const note = s.blocks.some((b) => b.type === "shop") ? "" : " Add a shop step with add_block so participants see it.";
        return { study: s, result: `Shop set with ${products.length} products (placeholder photos).${note}` };
      }

      case "set_village": {
        const base = starterVillage();
        if (!SCENES.includes(String(i.scene))) bad(`scene must be one of ${SCENES.join(", ")}.`);
        const stores: VillageStore[] = arr(i.stores, 5).map((st, n) => {
          if (!isObj(st)) bad("Each store needs a name and products.");
          const S = st as Json;
          const look = base.stores[n % base.stores.length];
          const products = arr(S.products, 12).map((p, k) => {
            const P = isObj(p) ? p : {};
            return { id: uid("vp"), name: l10n(P.name, langs) ?? bad(`Store ${n + 1}, product ${k + 1} needs a name.`), price: num(P.price) ?? bad(`Store ${n + 1}, product ${k + 1} needs a price.`), was: num(P.was), photo: `/proto/photos/product_${(k % 2) + 1}.jpg` };
          });
          if (!products.length) bad(`Store ${n + 1} needs at least one product.`);
          const variants = arr(S.variants, 12).map((v) => {
            const V = isObj(v) ? v : {};
            return { when: when(s, V.condition), offer: l10n(V.offer, langs) };
          });
          return { ...look, id: uid("vs"), name: l10n(S.name, langs) ?? bad(`Store ${n + 1} needs a name.`), offer: l10n(S.offer, langs), products, variants: variants.length ? variants : undefined } as VillageStore;
        });
        if (!stores.length) bad("The village needs at least one store.");
        const end = i.end === "checkout" || i.end === "done" ? i.end : "purchase";
        const village: Village = { ...base, scene: String(i.scene), currency: str(i.currency, 8)?.toUpperCase() || "USD", stores, end, minSeconds: num(i.min_seconds) ?? base.minSeconds };
        s.village = village;
        const note = s.blocks.some((b) => b.type === "village") ? "" : " Add a village step with add_block so participants see it.";
        return { study: s, result: `Village set: ${village.scene}, ${stores.length} store(s), ends by ${end} (placeholder photos).${note}` };
      }

      case "set_settings": {
        // Run settings reach participants at once, so on a running study only the researcher changes them.
        if (published) bad("This study is published, and its run settings apply to participants at once, so only the researcher changes them (Settings, in the studio). Leave them as they are and put the change on the to_do list of finish_build.");
        const repeat = (["allow", "device", "panel", "both"] as const).find((r) => r === i.repeat) ?? bad("repeat must be allow, device, panel or both.");
        const settings: StudySettings = { ...DEFAULT_SETTINGS, ...s.settings, repeat: repeat! };
        const p = str(i.panel_param, 40)?.replace(/[^A-Za-z0-9_]/g, "");
        if (p) settings.panelParam = p;
        s.settings = settings;
        return { study: s, result: `Settings: repeats ${settings.repeat}, panel parameter ${settings.panelParam}.` };
      }

      case "finish_build": {
        const problems = checkStudy(s);
        if (problems.length) bad(`Not finished yet: ${problems.join(" ")}`);
        return { study, result: "Build finished.", done: { summary: str(i.summary, 3000) ?? "", toDo: arr(i.to_do, 20).map((x) => String(x).slice(0, 500)) } };
      }

      default:
        return { study, result: `Unknown tool ${name}.`, error: true };
    }
  } catch (e) {
    if (e instanceof ToolError) return { study, result: e.message, error: true };
    throw e;
  }
}

/** Problems that would stop the study from running, checked before the build can finish. */
export function checkStudy(s: Study): string[] {
  const out: string[] = [];
  if (!s.blocks.some((b) => b.type === "end")) out.push("There is no end step.");
  if (s.blocks.some((b) => b.type === "shop") && !s.shop) out.push("The shop step needs set_shop.");
  if (s.blocks.some((b) => b.type === "village") && !s.village) out.push("The village step needs set_village.");
  const vars = allQuestions(s).map((q) => q.variable);
  const dup = vars.filter((v, n) => vars.indexOf(v) !== n);
  if (dup.length) out.push(`Duplicate variables: ${[...new Set(dup)].join(", ")}.`);
  for (const q of allQuestions(s)) {
    for (const l of s.languages) if (q.type !== "info" && !q.text[l]?.trim()) out.push(`${q.variable} has no ${l} text.`);
    if (q.showIf && !vars.includes(q.showIf.variable)) out.push(`${q.variable} depends on a missing question.`);
  }
  for (const b of s.blocks) if (b.type === "questions" && !b.questions.length) out.push(`Step ${b.id} has no questions.`);
  for (const b of s.blocks) if (!seenBySomeone(b, s.design)) out.push(`Step ${b.id} is shown to nobody: set its conditions with set_step_conditions, or remove it.`);
  return out;
}

/** A short detail for the researcher's step list (the tool name is translated on the page). */
export function stepDetail(name: string, input: unknown, study?: Study): string {
  const i = isObj(input) ? input : {};
  const t = (v: unknown) => (isObj(v) ? String(v.en ?? v.ar ?? "") : "");
  // A step is named by its title (in the study's first language), not its id.
  const block = (id: unknown) => {
    const b = study?.blocks.find((x) => x.id === id);
    return b ? t(b.title) || b.type : String(id ?? "");
  };
  switch (name) {
    case "add_block":
      return [String(i.type ?? ""), t(i.title)].filter(Boolean).join(": ");
    case "update_block":
    case "remove_block":
    case "set_step_conditions":
      return block(i.block_id);
    case "add_question":
    case "update_question":
      return [String(i.variable ?? ""), t(i.text)].filter(Boolean).join(": ");
    case "remove_question":
    case "set_question_variant":
      return String(i.variable ?? "");
    case "set_design":
      return arr(i.factors).map((f) => (isObj(f) ? String(f.name) : "")).join(", ");
    case "set_basics":
      return String(i.name ?? "");
    case "set_shop":
    case "set_village":
      return t(i.name) || String(i.scene ?? "");
    case "set_settings":
      return String(i.repeat ?? "");
    default:
      return "";
  }
}
