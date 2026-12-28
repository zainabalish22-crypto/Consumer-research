import type { Page } from "@playwright/test";
import { L, q, section, study } from "../helpers/study";
import { expect, test } from "./researcher";

/**
 * Faults these tests found in the app that need a browser, each written as it should work. While
 * the fault is there the test fails, which "test.fail" expects from that line on. Once it is fixed,
 * Playwright reports the test: remove that line and move the test to participant.spec.ts.
 */
const make = () => study([section("a", [q("single", "first")]), section("b", [q("single", "second")])]);
const next = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
/** Welcome, consent and the first page; stops on the second page. */
async function halfWay(page: Page, id: string) {
  await page.goto(`/en/s/${id}`);
  await next(page, "Continue");
  await next(page, "I agree");
  await page.getByText("opt 2", { exact: true }).click();
  await next(page, "Continue");
  await expect(page.getByRole("heading", { name: "Section b" })).toBeVisible();
}

test("the last answers are kept when the connection drops for a moment at the end", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  test.fail();
  await page.getByText("opt 3", { exact: true }).click();
  let dropped = false;
  await page.route("**/api/run/session/*", (route) => {
    if (dropped || route.request().postDataJSON()?.status !== "completed") return route.continue();
    dropped = true;
    return route.abort();
  });
  await next(page, "Submit");
  await expect(page.getByRole("heading", { name: "The end" })).toBeVisible();
  // Longer than the 8 seconds between the page's own saves.
  await expect.poll(async () => (await owner.responses(s))[0]?.answers.second, { timeout: 10_000 }).toBe("3");
});

test("a participant can still continue when the connection drops for a moment as they return", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  test.fail();
  let dropped = false;
  await page.route("**/api/run/session/*", (route) => {
    if (dropped || route.request().method() !== "GET") return route.continue();
    dropped = true;
    return route.abort();
  });
  await page.reload();
  await expect(page.getByText("Loading…")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Section b" })).toBeVisible({ timeout: 5000 });
});

test("a participant who returns after a change keeps the version they started", async ({ page, owner }) => {
  const s = make();
  await owner.publish(s);
  await halfWay(page, s.id);
  test.fail();
  await owner.publish({ ...s, blocks: s.blocks.map((b) => (b.id === "b" ? { ...b, title: L("Changed later") } : b)) });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Section b" })).toBeVisible({ timeout: 5000 });
});
