# Spec: automatic tests

## What this delivers
Items 2, 3 and the "every pull request" half of item 4 of `intent.md`. Two commands, both run by GitHub on every pull request:

- `npm test`: rules and calculations (Vitest), the server code on a throwaway PGlite database, and the agent's reference studies with the scripted stand-in. Target: under one minute.
- `npm run test:browser`: a participant taking a study in Chromium (Playwright), in English and in Arabic, on the production build.

## Requirements

**1. Rules that decide research outcomes**
- Assignment: completed groups differ by at most one when people arrive one after another; every Latin-square order used equally; the same participant always gets the same sequence; steps for other conditions left out; repeated sections once per level.
- Answers: required, skip logic, screening, attention checks.
- Exports: one row per attempt, every codebook line has its column, in the same order; Arabic, commas, quotes and line breaks survive; test responses marked; the byte-order mark is there; the SPSS file names only columns that exist.
- Sentiment: Krippendorff's alpha, Cohen's kappa and chi-square against values worked out by hand or published; labels in both languages; unread labels never guessed; ambiguous dates never guessed.
- Networks: the karate club against NetworkX (from `scripts/check-network.ts`); posts and Excel files (from `scripts/check-xlsx-posts.ts`).
- Second coder's sample: stable when answers arrive, close to the chosen share, no test or unfinished responses.
- The pilot's checks and simulated participants (the cases run by hand for pull request 4).
- Messages: `en.json` and `ar.json` have the same keys and the same `{placeholders}`.

**2. Server, on a throwaway database**
- Owner, editor, viewer, stranger and signed-out visitor each get exactly their rights, including deleting and sharing.
- A participant's page cannot change its condition, version, start time or test marker, and never reaches another person's attempt.
- A closed study takes nobody new, and people who already started can finish.
- Saving over someone else's change is refused; participants get the published version, not the draft.
- Quotas, balancing, "already took part" and counts leave test responses out; a finished attempt cannot be changed; a wrong token reads nothing; a quota that fills screens the next person out.
- The agent and pilot flow with the stand-in, including the rule that it never publishes and never touches a real response.

**3. Participant in the browser, English and Arabic**
Completed, resumed after closing the page, screened out, quota full, consent declined. Each checks what the participant sees and what the researcher's responses then hold. The Arabic page must be right to left.

**4. Reference studies (`evals/cases/`)**
With the stand-in only the plumbing can be checked: a plan, a build, `finish_build`, both languages filled in, consent marked for approval, nothing published.

## Safety
- Tests never use a real database: `DATABASE_URL` and every key are removed before any code loads (blanked for the browser tests, because `next start` would read them back from `.env.local`), and the database is a new temporary folder deleted afterwards. The developer's own local database is not opened.
- No secrets in the workflow.
- No change to application code. A fault the tests find is reported below, and its test marked as a known fault, not made to pass.

## Faults found
All eleven are fixed in `intent/2026-12-known-faults/`, and so is the point about panel IDs below. When this list was written, each had a test that said how it should work and stopped at the fault; those tests are now ordinary ones.

Answers or participants lost:
1. If the connection drops as the last page is sent, the participant sees the end page and code, but their last answers are never stored and the response stays unfinished.
2. If the connection drops as a participant returns to a study they had started, their place is forgotten. Under the usual once-per-person rule, the next visit then says they have already taken part.
3. A participant who takes over 30 minutes is screened out at their next save if their quota filled meanwhile. When that is one of the page's own saves in the background, nobody tells them: they go on to the end page and code, and nothing they answer after it is stored. (The screening out is tested; the silent part was read in the code of `Runner.tsx`.)
4. A participant who returns after the study was published again gets the new questions, while the response is recorded under the version they started.
5. Answers to a question whose variable was renamed or removed later are missing from the export without a notice. They are still in the database.

Privacy and safety:
6. A study that is not published yet is sent in full to anyone who has its link; the page only hides it.
7. An open answer that starts with `=`, `+`, `-` or `@` can run as a formula when the CSV is opened in a spreadsheet.

Small:
8. The codebook and the SPSS file name an order column that is not in the data, for a repeated factor with a single level.
9. A malformed save request crashes the route (a 500) instead of being refused.
10. A delete request with a made-up response id (`%`) removes the coding labels of all the owner's studies. The page never sends one.
11. The full stop right after an anonymised name is dropped.

For the owners to decide, not a fault: a participant's row, with their panel ID, is created when they open the link, before the consent page. Somebody who declines leaves that row, without answers.

## Not in this change
- Nightly runs with the real Claude: need a key with a spending limit and someone to own the budget (open question in `intent.md`).
- Branch protection on `main`: a repository setting for an administrator. The check to require is `checks`.
- Shop and 3D village in the browser: covered by the simulated participants' logic only.

## Concerns
- PGlite is not Neon. It runs the same SQL, but two people saving in the same instant is not tested as it would happen in production.
- Browser tests can fail for timing reasons. They wait for text on the page, never for a number of seconds, and run once more in GitHub before counting as failed.
