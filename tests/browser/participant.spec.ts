import type { Page } from "@playwright/test";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import type { Lang, L10n, Study } from "@/lib/study/types";
import { design, L, opt, q, section, study, when } from "../helpers/study";
import { expect, test } from "./researcher";

/** A participant opens the link, on a phone-sized screen, in each language. */

const age = { ...q("single", "age", { endIf: ["1"] }), text: L("Your age?", "كم عمرك؟"), options: [["1", "Under 18", "أقل من 18"], ["2", "18 or over", "18 أو أكثر"]].map(([value, e, a]) => ({ id: `a${value}`, value, label: L(e, a) })) };
const gender = { ...q("single", "gender"), text: L("Your gender?", "ما جنسك؟"), options: [["1", "Woman", "امرأة"], ["2", "Man", "رجل"]].map(([value, e, a]) => ({ id: `g${value}`, value, label: L(e, a) })) };
const make = (women = 100): Study => {
  const s = study(
    [
      section("about", [age, gender], { title: L("About you", "عنك") }),
      section("views", [q("likert", "trust"), q("multiple", "uses"), q("matrix", "grid", { rows: opt("a", "b"), options: opt(1, 2) }), q("single", "know", { options: opt("yes", "no") }), q("long", "why", when("know", "yes"))], { title: L("Your views", "آراؤك") }),
    ],
    { design: design([], [{ id: "1", variable: "gender", value: "1", target: women }]) },
  );
  return { ...s, blocks: s.blocks.map((b) => (b.type === "end" ? { ...b, code: "CODE-42" } : b)) };
};
const WHY = { en: "Because it's cheap, \"good\" & near", ar: "لأنه رخيص، و«جيد» وقريب" };

for (const lang of ["en", "ar"] as Lang[]) {
  const t = (lang === "ar" ? ar : en).run;
  const say = (text: L10n) => text[lang]!;
  const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
  const pick = (page: Page, question: L10n, answer: L10n) => page.getByRole("radiogroup", { name: say(question) }).getByText(say(answer), { exact: true }).click();
  const heading = (page: Page, text: L10n) => expect(page.getByRole("heading", { name: say(text), exact: true })).toBeVisible();

  const open = async (page: Page, s: Study) => {
    await page.goto(`/${lang}/s/${s.id}`);
    await heading(page, L("Hello"));
  };
  /** Welcome, consent, and the first page of questions. */
  const start = async (page: Page, s: Study, ageOption: 0 | 1, genderOption: 0 | 1) => {
    await open(page, s);
    await button(page, t.next).click();
    await button(page, say(L("I agree"))).click();
    await heading(page, L("About you", "عنك"));
    await pick(page, age.text, age.options[ageOption].label);
    await pick(page, gender.text, gender.options[genderOption].label);
    await button(page, t.next).click();
  };
  const views = async (page: Page) => {
    await heading(page, L("Your views", "آراؤك"));
    await page.getByRole("radiogroup", { name: say(L("Question trust")) }).getByText("6", { exact: true }).click();
    for (const n of [1, 3]) await page.getByRole("group", { name: say(L("Question uses")) }).getByText(say(L(`opt ${n}`)), { exact: true }).click();
    for (const [row, n] of [["a", 1], ["b", 2]]) await page.getByRole("group", { name: say(L(`opt ${row}`)) }).getByText(say(L(`opt ${n}`)), { exact: true }).click();
    await pick(page, L("Question know"), L("opt yes"));
    await page.getByRole("textbox", { name: say(L("Question why")) }).fill(WHY[lang]);
  };
  const ANSWERS = { consent_version: "3", age: "2", gender: "2", trust: "6", uses: ["1", "3"], grid: { oa: "1", ob: "2" }, know: "yes", why: WHY[lang] };

  test.describe(lang === "ar" ? "in Arabic" : "in English", () => {
    test("completes the study, and can't take part twice", async ({ page, owner }) => {
      const s = make();
      await owner.publish(s);
      await start(page, s, 1, 1);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");

      // Nothing is sent on while a required question is empty, and follow-ups wait for their answer.
      await heading(page, L("Your views", "آراؤك"));
      await expect(page.getByRole("textbox")).toHaveCount(0);
      await button(page, t.submit).click();
      await expect(page.getByRole("alert").filter({ hasText: t.requiredAll })).toBeVisible();
      await views(page);
      await button(page, t.submit).click();

      await heading(page, L("The end"));
      await expect(page.getByText("CODE-42")).toBeVisible();
      await expect.poll(async () => (await owner.responses(s))[0]?.status).toBe("completed");
      const all = await owner.responses(s);
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ lang, test: false, version: 1, flags: [] });
      expect(all[0].answers).toEqual(ANSWERS);

      await page.goto(`/${lang}/s/${s.id}`);
      await expect(page.getByText(t.stop.repeat)).toBeVisible();
      expect(await owner.responses(s)).toHaveLength(1);
    });

    test("closes the page half-way and continues where they stopped", async ({ page, context, owner }) => {
      const s = make();
      await owner.publish(s);
      await start(page, s, 1, 1);
      await heading(page, L("Your views", "آراؤك"));
      await expect.poll(async () => (await owner.responses(s))[0]?.answers.gender).toBe("2");
      await page.close();

      const again = await context.newPage();
      await again.goto(`/${lang}/s/${s.id}`);
      await views(again);
      await button(again, t.submit).click();
      await heading(again, L("The end"));
      await expect.poll(async () => (await owner.responses(s)).map((x) => x.status)).toEqual(["completed"]);
      expect((await owner.responses(s))[0].answers).toEqual(ANSWERS);
    });

    test("is thanked and stopped when a screening answer rules them out", async ({ page, owner }) => {
      const s = make();
      await owner.publish(s);
      await start(page, s, 0, 1);
      await expect(page.getByText(t.screened)).toBeVisible();
      await expect.poll(async () => (await owner.responses(s)).map((x) => x.status)).toEqual(["screened"]);
      expect((await owner.responses(s))[0].answers).toEqual({ consent_version: "3", age: "1", gender: "2" });
    });

    test("is thanked and stopped when their group is full, while others go on", async ({ page, browser, owner }) => {
      const s = make(1);
      await owner.publish(s);
      await start(page, s, 1, 0);
      await heading(page, L("Your views", "آراؤك"));

      const visit = async (genderOption: 0 | 1) => {
        const other = await (await browser.newContext()).newPage();
        await start(other, s, 1, genderOption);
        return other;
      };
      const [woman, man] = [await visit(0), await visit(1)];
      await expect(woman.getByText(t.stop.full)).toBeVisible();
      await heading(man, L("Your views", "آراؤك"));
      expect((await owner.responses(s)).map((x) => [x.status, x.answers.gender, x.flags])).toEqual([["active", "1", []], ["screened", "1", ["quota_full"]], ["active", "2", []]]);
      await woman.context().close();
      await man.context().close();
    });

    test("does not agree to take part: no question is shown and no answer is kept", async ({ page, owner }) => {
      const s = make();
      await owner.publish(s);
      await open(page, s);
      await button(page, t.next).click();
      await button(page, say(L("I do not agree"))).click();
      await expect(page.getByText(t.declined)).toBeVisible();
      await expect(page.getByRole("radiogroup")).toHaveCount(0);
      await expect.poll(async () => (await owner.responses(s)).map((x) => x.status)).toEqual(["declined"]);
      expect((await owner.responses(s))[0].answers).toEqual({});
    });
  });
}
