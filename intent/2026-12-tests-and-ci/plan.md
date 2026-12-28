# Plan: automatic tests

## Order of work
**1. Runner**
- `npm install -D vitest @playwright/test` with npm 11; Vitest 5 also needs `@types/node` 22, the Node version already in use. `vitest.config.mts`: alias `@/` → `src/`, `server-only` → an empty file, one process and one database per test file.
- `tests/setup.ts`, for every test file: deletes every setting except the system's own, turns on the stand-in for Claude, then points `LOCALAPPDATA` (which `src/lib/db/index.ts` already reads) at a new temporary folder.
- `tests/helpers/study.ts`: one small builder for studies and sessions, used by every file.
- Scripts `test`, `test:browser`; `.gitignore` already covers the reports.

**2. Unit tests** (`tests/unit/`)
`engine`, `answers`, `export`, `sentiment`, `network`, `files`, `coding`, `messages`, `pilot-checks`, `pilot-people`. The two `scripts/check-*.ts` files are deleted once their checks are in.

**3. Server tests** (`tests/server/`)
`studies` (roles, versions, quotas, balance, repeats, tokens, deleting), `coding` (the second coder's link), `agent` (plan, build, pilot, limits, stopping), `evals` (reads `evals/cases/*.json`), `known-faults`. They call the site's own routes with a signed-in cookie, so the checks in the routes are tested too.

**4. Browser tests** (`tests/browser/`)
- `playwright.config.ts` starts `next start` on its own port with a temporary database, on the build made just before. Chromium only.
- One helper signs up a throwaway researcher through the real page, confirms the address with the link from the local outbox, then saves and publishes a study through the site's own routes. Its password is random for each run and never written down.
- `participant.spec.ts`: the five outcomes, each in English and Arabic. `known-faults.spec.ts`: three faults that need a browser.

**5. GitHub**
- `ci.yml`, same `checks` job: lint, types, `npm test`, build, install Chromium, `npm run test:browser`. The report is kept for seven days when it fails.

**6. Documents**
- `tests/README.md` and `evals/README.md`: how to run. `DECISIONS.md`: entry. The two commands in `CLAUDE.md` are left to the owners.

## Proof
- Every test passes, and the time each command takes.
- The tests can fail: in a separate copy of the project, break rules one at a time and show that a test catches each.
- lint, typecheck, build; `reviewer`; green run on GitHub.

## Risks
- `next build` also type-checks `tests/`, so a type error there would stop a deploy. The same check runs on the pull request first.
- Branch is cut from pull request 4, so its pull request targets `feat/agent-pilot`.

## Planner's review (2026-12-28)
Taken in:
- `next start` reads `.env.local` back, so the browser tests blank every setting, never reuse a running server, and check that the temporary database is the one in use.
- Publishing needs a confirmed address outside Vercel, so the helper opens the link from the local outbox. The temporary folder is shared with Playwright's workers through an environment variable.
- One test setup for every file, so no test can open a developer's own database.
- Extra outcomes: deletion rights, fields a participant cannot change, closing a study, previews by strangers, screened and declined people left out of quotas and coding.
- Ten suspected faults: seven are now known-fault tests on the server and three in the browser, each first seen to fail for the stated reason. The eleventh was found by the tests.

Not taken: cutting the reference studies, the pilot's own cases and the full proof to save time; they were already written and run in seconds.

## Reviewer's findings (2026-12-28)
All taken in: the browser tests use and delete only a folder they made themselves; a test fails when the app reads a setting that is neither blanked nor known to be harmless; each known fault names the reason it stops, so a broken preparation cannot pass for it; three faults worded more exactly; one Excel row lost in the move is back.

## Proof, as run
- Sixteen rules broken one at a time in a separate copy: assignment balance (twice), Latin square, quota count (twice), skip logic, alpha, the byte-order mark, a viewer editing, another person's token, changing a finished response, simulated people saved as real, a publish tool for the agent, the agent's daily limit, the second coder seeing the researcher's labels, a missing Arabic text. A test caught each.
- Five things a participant sees broken in one build: Arabic from left to right, losing one's place, the wrong message when a group is full, a refusal recorded as completed, no screening. The test meant for each caught it.
- `npm test` ten times in a row while a build was running: the same result each time.
