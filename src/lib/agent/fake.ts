import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

/**
 * A stand-in for the Claude API on the developer's computer (AGENT_FAKE=1, never on Vercel), so
 * the workspace can be tried end to end without a key or cost. It returns a fixed plan and builds
 * a small two-condition study with the real studio tools.
 */
export const fakeEnabled = () => process.env.AGENT_FAKE === "1" && !process.env.VERCEL;

const PLAN = {
  lang: "en",
  title: "AI label and purchase intention",
  question: "Does an 'AI-generated' label on a coffee ad change young shoppers' trust in the ad and their intention to buy?",
  hypotheses: [
    { id: "H1", text: "The AI label lowers trust in the ad." },
    { id: "H2", text: "The AI label lowers purchase intention, through lower trust." },
  ],
  independent: [{ name: "Disclosure", levels: ["No label", "AI label"], kind: "between" }],
  dependent: [
    { name: "Ad trust", measure: "Three 7-point agreement items (new items)" },
    { name: "Purchase intention", measure: "One 7-point item" },
  ],
  controls: ["Age", "Coffee drinking frequency"],
  design: "One-factor between-subjects experiment with two conditions, balanced by completed responses.",
  environment: "none",
  studyLanguages: ["en", "ar"],
  flow: ["Welcome", "Consent", "Screening (age 18-35)", "Ad (with or without the AI label)", "Ad trust and purchase intention", "Manipulation check", "Demographics", "End with completion code"],
  measures: [
    { name: "Ad trust", items: "This ad is honest; This ad is believable; I trust this ad", scale: "1 Strongly disagree – 7 Strongly agree" },
    { name: "Purchase intention", items: "I would buy this coffee", scale: "1 – 7" },
  ],
  attentionChecks: ["Instructed item: 'Please choose Agree for this statement.'"],
  manipulationChecks: ["Did the ad say it was made with AI? (Yes / No / Not sure)"],
  sample: "About 64 per condition (128 in total) detects a medium effect (d = 0.5) with 80% power at α = .05; a rough estimate, to be checked.",
  ethics: ["Informed consent before any question", "Anonymous responses, no names", "No deception beyond the ad itself; debrief on the end page", "Your institution's ethics approval is needed"],
  openPoints: ["Which coffee brand and ad image to use", "Panel and payment for participants"],
};

const t = (en: string, ar: string) => ({ en, ar });
const why = "Part of the approved plan.";

/** The scripted build: each turn is one tool call; ids come from earlier results. */
function buildTurn(n: number, ids: Record<string, string>): { name: string; input: Record<string, unknown> } | null {
  const turns: (() => { name: string; input: Record<string, unknown> })[] = [
    () => ({ name: "view_study", input: { why } }),
    () => ({ name: "set_basics", input: { name: "AI label and purchase intention", languages: ["en", "ar"], why: "The plan is in English and Arabic." } }),
    () => ({ name: "set_design", input: { factors: [{ name: "Disclosure", kind: "between", levels: [{ value: "none", label: t("No label", "بلا وسم") }, { value: "ai", label: t("AI label", "وسم الذكاء الاصطناعي") }] }], why: "The plan's single factor." } }),
    () => ({ name: "add_block", input: { type: "welcome", title: t("Welcome", "أهلًا بك"), body: t("Thank you for taking part. This study takes about 8 minutes.", "شكرًا لمشاركتك. تستغرق هذه الدراسة نحو 8 دقائق."), position: 0, why } }),
    () => ({ name: "add_block", input: { type: "consent", title: t("Consent", "الموافقة"), body: t("[Replace with your approved consent text] Taking part is voluntary.", "[استبدل هذا بنص الموافقة المعتمد] المشاركة طوعية."), position: 1, why: "Consent comes before any question." } }),
    () => ({ name: "update_block", input: { block_id: ids.first, title: t("About you", "عنك"), position: 2, why: "Reuse the starter section for screening." } }),
    () => ({ name: "add_question", input: { block_id: ids.first, type: "single", variable: "age_group", text: t("How old are you?", "كم عمرك؟"), options: [{ value: "1", label: t("Under 18", "أقل من 18") }, { value: "2", label: t("18–35", "18–35") }, { value: "3", label: t("Over 35", "أكثر من 35") }], end_if: ["1", "3"], why: "Screen for the target age." } }),
    () => ({ name: "remove_question", input: { variable: "q1", why: "The starter question is not needed." } }),
    () => ({ name: "add_block", input: { type: "media", title: t("Please look at this ad", "يُرجى مشاهدة هذا الإعلان"), body: t("The ad without a label.", "الإعلان بلا وسم."), min_seconds: 5, why: "The ad for the no-label condition." } }),
    () => ({ name: "set_step_conditions", input: { block_id: ids.media, conditions: [{ factor: "Disclosure", levels: ["none"] }], why: "Only the no-label group sees this ad." } }),
    () => ({ name: "add_block", input: { type: "questions", title: t("The ad", "الإعلان"), why } }),
    () => ({ name: "add_question", input: { block_id: ids.questions, type: "likert", variable: "trust_1", text: t("This ad is honest.", "هذا الإعلان صادق."), scale: { points: 7, left: t("Strongly disagree", "أعارض بشدة"), right: t("Strongly agree", "أوافق بشدة") }, why: "Measures H1." } }),
    () => ({ name: "add_question", input: { block_id: ids.questions, type: "single", variable: "attn_1", text: t("Please choose Agree for this statement.", "يُرجى اختيار «أوافق» لهذه العبارة."), options: [{ value: "1", label: t("Disagree", "أعارض") }, { value: "2", label: t("Agree", "أوافق") }], attention: "2", why: "The planned attention check." } }),
    () => ({ name: "add_question", input: { block_id: ids.questions, type: "single", variable: "manip_ai", text: t("Did the ad say it was made with AI?", "هل ذكر الإعلان أنه صُنع بالذكاء الاصطناعي؟"), options: [{ value: "1", label: t("Yes", "نعم") }, { value: "2", label: t("No", "لا") }, { value: "3", label: t("Not sure", "لست متأكدًا") }], why: "The manipulation check." } }),
    () => ({ name: "set_settings", input: { repeat: "both", panel_param: "PROLIFIC_PID", why: "One response per device and panel ID." } }),
    () => ({ name: "finish_build", input: { summary: "Built a two-condition study in English and Arabic: welcome, consent, screening, the ad, trust and purchase questions with an attention and a manipulation check, and the end page.", to_do: ["Paste your approved consent text", "Upload the two ad images", "Add the 'AI label' ad step", "Preview both conditions, then publish"], why: "The study matches the plan." } }),
  ];
  return n < turns.length ? turns[n]() : null;
}

/** Ids the script needs, read from earlier tool results and the first message. */
function idsFrom(messages: Anthropic.Beta.BetaMessageParam[]) {
  const text = JSON.stringify(messages);
  const ids: Record<string, string> = {};
  const first = text.match(/questions id=(b[a-z0-9]+)/);
  if (first) ids.first = first[1];
  const media = text.match(/Added media step id=(b[a-z0-9]+)/);
  if (media) ids.media = media[1];
  const q = [...text.matchAll(/Added questions step id=(b[a-z0-9]+)/g)];
  if (q.length) ids.questions = q[q.length - 1][1];
  return ids;
}

/** The scripted pilot: everyone picks the first answer, and one question is noted as unclear. */
function pilotReply(schema: { properties?: Record<string, unknown> }, text: string): unknown {
  if (schema.properties?.people) {
    let shown = "";
    return {
      people: text.split(/^## Person /m).slice(1).map((part) => {
        // A person who sees what an earlier one saw is given without the questions.
        if (!part.includes("Sees exactly the same study")) shown = part;
        const asks = [...shown.matchAll(/^\s*- \[([^\]]+)\](.*)$/gm)].filter((m) => !m[2].includes("already answered"));
        return {
          n: parseInt(part, 10),
          answers: asks.map(([, q, rest]) => ({ q, a: q === "attn_1" ? "2" : (rest.match(/[{:] ?(\d+) = /)?.[1] ?? rest.match(/from (\d+)/)?.[1] ?? "ok") })),
          notes: asks.some(([, q]) => q === "manip_ai") && parseInt(part, 10) % 3 === 0 ? [{ q: "manip_ai", problem: "I don't know what counts as made with AI." }] : [],
        };
      }),
    };
  }
  const noted = [...text.matchAll(/^Person (\d+) .* on manip_ai:/gm)].map((m) => Number(m[1]));
  return {
    summary: "The study can be taken from start to end. Fix the missing condition and the wording below before real participants see it.",
    changes: [...text.matchAll(/^(c\d+): /gm)].map((m) => ({ id: m[1], change: "Fix this in the study." })),
    wording: noted.length ? [{ q: "manip_ai", problem: "People are not sure what 'made with AI' covers.", change: "Change the question to: Did the ad say that a computer program made the picture? / هل ذكر الإعلان أن برنامج حاسوب صنع الصورة؟", people: noted, important: true }] : [],
  };
}

/** The scripted change after a pilot: one question reworded, then the build is finished again. */
function changeTurn(n: number): { name: string; input: Record<string, unknown> } | null {
  const turns = [
    { name: "update_question", input: { variable: "manip_ai", text: t("Did the ad say that a computer program made the picture?", "هل ذكر الإعلان أن برنامج حاسوب صنع الصورة؟"), why: "The researcher chose this change." } },
    { name: "finish_build", input: { summary: "Made the changes you chose.", to_do: ["Paste your approved consent text", "Upload the two ad images"], why: "The changes are done." } },
  ];
  return turns[n] ?? null;
}

const usage = { input_tokens: 0, output_tokens: 0 } as Anthropic.Beta.BetaUsage;

export const fakeClient = {
  beta: {
    messages: {
      async create(params: { messages: Anthropic.Beta.BetaMessageParam[]; tools?: unknown[]; output_config?: { format?: unknown } }): Promise<Anthropic.Beta.BetaMessage> {
        await new Promise((r) => setTimeout(r, 600));
        const base = { id: "fake", type: "message", role: "assistant", model: "fake", stop_sequence: null, usage, container: null } as unknown as Anthropic.Beta.BetaMessage;
        const schema = (params.output_config?.format as { schema?: { properties?: Record<string, unknown> } } | undefined)?.schema;
        if (schema?.properties?.people || schema?.properties?.wording) return { ...base, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(pilotReply(schema, String(params.messages[0].content))), citations: null }] } as Anthropic.Beta.BetaMessage;
        if (!params.tools) return { ...base, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(PLAN), citations: null }] } as Anthropic.Beta.BetaMessage;
        const n = params.messages.filter((m) => m.role === "assistant").length;
        const asked = params.messages.findLastIndex((m) => m.role === "user" && typeof m.content === "string" && !m.content.startsWith("[continue]"));
        const turn = asked > 0 ? changeTurn(params.messages.slice(asked).filter((m) => m.role === "assistant").length) : buildTurn(n, idsFrom(params.messages));
        if (!turn) return { ...base, stop_reason: "end_turn", content: [{ type: "text", text: "Done.", citations: null }] } as Anthropic.Beta.BetaMessage;
        return { ...base, stop_reason: "tool_use", content: [{ type: "tool_use", id: `toolu_${n}`, name: turn.name, input: turn.input }] } as unknown as Anthropic.Beta.BetaMessage;
      },
    },
  },
};
