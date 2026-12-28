import type { Page, Route } from "@playwright/test";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import type { Lang, Study } from "@/lib/study/types";
import { L, q, section, study } from "../helpers/study";
import { expect, test } from "./researcher";

/** What a participant sees and what is stored when the connection drops, a tab is closed or something changes meanwhile. */

const SAVES = "**/api/run/session/*";
const make = (more: Partial<Study["settings"]> = {}): Study => {
  const s = study([section("a", [q("single", "first")]), section("b", [q("single", "second")])]);
  return { ...s, settings: { ...s.settings!, ...more }, blocks: s.blocks.map((b) => (b.type === "end" ? { ...b, code: "CODE-42" } : b)) };
};
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const choose = (page: Page, option: string) => page.getByText(option, { exact: true }).click();
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const isSave = (route: Route, status?: string) => route.request().method() === "PUT" && (!status || route.request().postDataJSON()?.status === status);

/** Welcome, consent and the first page; stops on the second page. */
async function halfWay(page: Page, id: string, query = "") {
  await page.goto(`/en/s/${id}${query}`);
  await press(page, "Continue");
  await press(page, "I agree");
  await choose(page, "opt 2");
  await press(page, "Continue");
  await expect(heading(page, "Section b")).toBeVisible();
}
const finish = async (page: Page) => {
  await choose(page, "opt 3");
  await press(page, "Submit");
};

for (const lang of ["en", "ar"] as Lang[]) {
  const t = (lang === "ar" ? ar : en).run;
  const say = (text: { en?: string; ar?: string }) => text[lang]!;
  test(`${lang}: without a connection the last step waits, says so, and shows the code only once it is stored`, async ({ page, owner }) => {
    const s = make();
    await owner.publish(s);
    await page.goto(`/${lang}/s/${s.id}`);
    await press(page, t.next);
    await press(page, say(L("I agree")));
    await choose(page, say(L("opt 2")));
    await press(page, t.next);
    await choose(page, say(L("opt 3")));
    let down = true;
    await page.route(SAVES, (route) => (down ? route.abort() : route.continue()));
    await press(page, t.submit);
    await expect(page.getByRole("alert").filter({ hasText: t.unsaved })).toBeVisible();
    await expect(page.getByText("CODE-42")).toHaveCount(0);
    down = false;
    await expect(page.getByText("CODE-42")).toBeVisible({ timeout: 10_000 });
    const [mine] = await owner.responses(s);
    expect(mine).toMatchObject({ status: "completed", answers: { first: "2", second: "3" } });
  });
}

test("the code is shown when the last answers arrived but the reply was lost", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  let lost = false;
  await page.route(SAVES, async (route) => {
    if (lost || !isSave(route, "completed")) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible({ timeout: 10_000 });
  expect((await owner.responses(s)).map((x) => [x.status, x.answers.second])).toEqual([["completed", "3"]]);
});

test("closing the page before that reply shows the code at the next visit, and once more only where repeats are allowed", async ({ page, owner }) => {
  const s = make({ repeat: "allow" });
  await owner.publish(s);
  await halfWay(page, s.id);
  await page.route(SAVES, async (route) => {
    if (isSave(route, "completed")) await route.fetch();
    return route.abort();
  });
  await finish(page);
  await expect(page.getByText(en.run.unsaved)).toBeVisible();
  await page.unroute(SAVES);
  await page.reload();
  await expect(page.getByText("CODE-42")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Hello")).toBeVisible();
  await expect(page.getByText("CODE-42")).toHaveCount(0);
});

test("closing the page while a step is not stored asks that step again, never the next one", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await page.goto(`/en/s/${s.id}`);
  await press(page, "Continue");
  await press(page, "I agree");
  for (const [section, option, button] of [["Section a", "opt 2", "Continue"], ["Section b", "opt 3", "Submit"]]) {
    await choose(page, option);
    await page.route(SAVES, (route) => (isSave(route) ? route.abort() : route.continue()));
    await press(page, button);
    await expect(page.getByText(en.run.unsaved)).toBeVisible();
    await page.reload();
    await expect(heading(page, section)).toBeVisible();
    await expect(page.getByText("CODE-42")).toHaveCount(0);
    await page.unroute(SAVES);
    await choose(page, option);
    await press(page, button);
  }
  await expect(page.getByText("CODE-42")).toBeVisible();
  expect((await owner.responses(s)).map((x) => [x.answers.first, x.answers.second])).toEqual([["2", "3"]]);
});

test("a participant can still continue when the connection drops for a moment as they return", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  await page.route(SAVES, (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));
  await page.reload();
  await expect(page.getByText(en.run.stop.offline)).toBeVisible();
  await page.unroute(SAVES);
  await page.reload();
  await expect(heading(page, "Section b")).toBeVisible();
});

test("a participant who returns after a change keeps the version they started", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  await owner.publish({ ...s, blocks: s.blocks.map((b) => (b.id === "b" ? { ...b, title: L("Changed later") } : b)) });
  await page.reload();
  await expect(heading(page, "Section b")).toBeVisible();
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible();
  expect((await owner.responses(s)).map((x) => [x.version, x.answers.second])).toEqual([[1, "3"]]);
});

test("somebody whose group is full is told so, also when the first reply was lost", async ({ page, owner }) => {
  const s = { ...make(), design: { factors: [], quotas: [{ id: "1", variable: "first", value: "2", target: 0 }] } };
  await owner.publish(s);
  await page.goto(`/en/s/${s.id}`);
  await press(page, "Continue");
  await press(page, "I agree");
  await choose(page, "opt 2");
  let lost = false;
  await page.route(SAVES, async (route) => {
    if (lost || !route.request().postDataJSON()?.answers?.first) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  await press(page, "Continue");
  await expect(page.getByText(en.run.stop.full)).toBeVisible({ timeout: 10_000 });
  expect(lost).toBe(true);
  expect((await owner.responses(s)).map((x) => [x.status, x.flags])).toEqual([["screened", ["quota_full"]]]);
});

test("a step the server refuses says so, and can be repeated from the link", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  await page.route(SAVES, (route) => (isSave(route) ? route.fulfill({ status: 413, json: { error: "tooLarge" } }) : route.continue()));
  await finish(page);
  await expect(page.getByText(en.run.stop.refused)).toBeVisible();
  await expect(page.getByText("CODE-42")).toHaveCount(0);
  await page.unroute(SAVES);
  await page.reload();
  await expect(heading(page, "Section b")).toBeVisible();
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible();
});

const START = "**/api/run/*/start";
/** Opens a study whose reply to the very first request never arrives. */
async function lostStart(page: Page, url: string, arrives = true) {
  await page.route(START, async (route) => {
    if (arrives) await route.fetch();
    return route.abort();
  });
  await page.goto(url);
  await expect(page.getByText(en.run.stop.offline)).toBeVisible();
  await page.unroute(START);
}

for (const arrives of [true, false])
  test(`a study whose first ${arrives ? "reply" : "request"} is lost can be opened again, and taken once`, async ({ page, owner }) => {
    const s = make({ panelParam: "pid", returns: { completed: "https://panel.example/ok?id={pid}" } });
    await owner.publish(s);
    await lostStart(page, `/en/s/${s.id}?pid=PANEL-9`, arrives);
    expect(await owner.responses(s)).toHaveLength(arrives ? 1 : 0);
    // Opened again without the panel's part of the link.
    await halfWay(page, s.id, "?source=email");
    await finish(page);
    await expect(page.getByText("CODE-42")).toBeVisible();
    await expect(page.getByRole("link")).toHaveAttribute("href", "https://panel.example/ok?id=PANEL-9");
    expect((await owner.responses(s)).map((x) => [x.status, x.answers.second, x.params])).toEqual([["completed", "3", arrives ? { pid: "PANEL-9" } : { pid: "PANEL-9", source: "email" }]]);
    await page.goto(`/en/s/${s.id}`);
    await expect(page.getByText(en.run.stop.repeat)).toBeVisible();
  });

test("a second tab opened during a slow start joins the same attempt and keeps its place", async ({ page, context, owner }) => {
  const s = make();
  await owner.publish(s);
  // The second tab's request is sent, and answered only after the first tab has moved on.
  const second = await context.newPage();
  let answer = () => {};
  const later = new Promise<void>((done) => (answer = done));
  const asked = new Promise<void>((done) => {
    void second.route(START, async (route) => {
      done();
      await later;
      return route.continue();
    });
  });
  await second.goto(`/en/s/${s.id}`);
  await asked;
  await halfWay(page, s.id);
  answer();
  await expect(heading(second, "Section b")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Section b")).toBeVisible();
  await finish(second);
  await expect(second.getByText("CODE-42")).toBeVisible();
  expect((await owner.responses(s)).map((x) => [x.status, x.answers.first, x.answers.second])).toEqual([["completed", "2", "3"]]);
});

test("a page works with a server that still chooses the attempt's ID itself", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  let asked = "";
  await page.route(START, (route) => {
    const { id, token, ...old } = route.request().postDataJSON();
    asked = id + token;
    return route.continue({ postData: JSON.stringify(old) });
  });
  await halfWay(page, s.id);
  await page.reload();
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible();
  const all = await owner.responses(s);
  expect(all.map((x) => x.status)).toEqual(["completed"]);
  expect(asked).not.toContain(all[0].id);
});

test("a study closed after a lost first reply can still be finished by that participant", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await lostStart(page, `/en/s/${s.id}`);
  await owner.publish({ ...s, settings: { ...s.settings!, closed: true } });
  await halfWay(page, s.id);
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible();
});

test("a kept place past the last step shows the last step, not the code", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  await page.evaluate(() => {
    for (const [key, value] of Object.entries(localStorage)) if (value.includes('"step":')) localStorage.setItem(key, value.replace(/"step":\d+/, '"step":9'));
  });
  await page.reload();
  await expect(heading(page, "Section b")).toBeVisible();
  await expect(page.getByText("CODE-42")).toHaveCount(0);
  await finish(page);
  await expect(page.getByText("CODE-42")).toBeVisible();
});

test("a visit stops when the researcher has deleted the response", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  const deleted = (await owner.responses(s))[0].id;
  await owner.deleteResponses(s);
  await finish(page);
  await expect(page.getByText(en.run.stop.notFound)).toBeVisible();
  await expect(page.getByText("CODE-42")).toHaveCount(0);
  // A new visit is a new response from the beginning, never the deleted one's ID.
  await page.reload();
  await expect(heading(page, "Hello")).toBeVisible();
  expect((await owner.responses(s)).map((x) => [x.id === deleted, x.answers])).toEqual([[false, {}]]);
});

test("pressing Continue twice counts once", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await page.goto(`/en/s/${s.id}`);
  await press(page, "Continue");
  await press(page, "I agree");
  await choose(page, "opt 2");
  await page.route(SAVES, async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    return route.continue();
  });
  await page.getByRole("button", { name: "Continue", exact: true }).dblclick();
  await expect(heading(page, "Section b")).toBeVisible();
  const [mine] = await owner.responses(s);
  expect(mine.events.filter((e) => e.type === "block_leave" && e.block === "a")).toHaveLength(1);
});

test("a panel participant who reopens the link without their ID before agreeing is still sent back with it", async ({ page, owner }) => {
  const s = make({ panelParam: "pid", returns: { completed: "https://panel.example/ok?id={pid}", declined: "https://panel.example/no?id={pid}" } });
  await owner.publish(s);
  await page.goto(`/en/s/${s.id}?pid=PANEL-7`);
  await expect(heading(page, "Hello")).toBeVisible();
  expect(JSON.stringify(await owner.responses(s))).not.toContain("PANEL-7");
  await page.goto(`/en/s/${s.id}`);
  await press(page, "Continue");
  await press(page, "I do not agree");
  await expect(page.getByRole("link")).toHaveAttribute("href", "https://panel.example/no?id=PANEL-7");
  expect(JSON.stringify(await owner.responses(s))).not.toContain("PANEL-7");
});
