import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test as base, type Page } from "@playwright/test";
import type { Session, Study } from "@/lib/study/types";
import { dataFolder } from "./data";

/** A researcher with a new account, signed in on the site in their own browser window. */
export type Owner = { publish: (s: Study) => Promise<void>; responses: (s: Study) => Promise<Session[]>; deleteResponses: (s: Study) => Promise<void> };

/** Calls the site as the researcher's own page does, with its cookie. */
async function ask<T>(page: Page, method: string, url: string, body?: unknown): Promise<T> {
  const r = await page.evaluate(
    async ([m, u, b]) => {
      const res = await fetch(u!, { method: m!, body: b, headers: { "Content-Type": "application/json" } });
      return { status: res.status, body: await res.json() };
    },
    [method, url, body === undefined ? undefined : JSON.stringify(body)] as const,
  );
  expect(r.status, `${method} ${url}: ${JSON.stringify(r.body).slice(0, 200)}`).toBe(200);
  return r.body as T;
}

async function signUp(page: Page): Promise<Owner> {
  const email = `researcher-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto("/en/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/en/tools");
  const data = join(dataFolder(), "asdaa-lab-dev");
  expect(existsSync(join(data, "pglite/PG_VERSION")), "the site writes to the temporary database").toBe(true);
  // Without a mailbox, the site writes its emails to a file next to its database.
  const outbox = () => readFileSync(join(data, "outbox.log"), "utf8");
  const link = () => outbox().split("-----").find((mail) => mail.includes(email))?.match(/\/en\/confirm-email\/\S+/)?.[0];
  await expect.poll(link).toBeTruthy();
  await page.goto(link()!);
  await expect(page.getByRole("link", { name: /studio/i }).last()).toBeVisible();
  return {
    publish: async (s) => {
      await ask(page, "PUT", `/api/studies/${s.id}`, s);
      await ask(page, "POST", `/api/studies/${s.id}/publish`);
    },
    responses: async (s) => (await ask<{ sessions: Session[] }>(page, "GET", `/api/studies/${s.id}/sessions`)).sessions,
    deleteResponses: async (s) => void (await ask(page, "DELETE", `/api/studies/${s.id}/sessions`)),
  };
}

export const test = base.extend<object, { owner: Owner }>({
  owner: [
    async ({ browser }, use) => {
      const context = await browser.newContext({ baseURL: "http://localhost:3107" });
      await use(await signUp(await context.newPage()));
      await context.close();
    },
    { scope: "worker" },
  ],
});
export { expect };
