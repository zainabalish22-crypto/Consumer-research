# Intent: automated checks before anything reaches the live site
Author: Husain Alhubaishi. Status: draft.

## Problem
Every check today is run by hand in the browser, and every push to `main` deploys the live site. As Claude writes more of the code, review by eye cannot keep up.

## Proposed outcome
1. Now: CI on every pull request runs lint, type check and production build (`.github/workflows/ci.yml`).
2. Unit tests (Vitest) for the logic that decides research outcomes: balanced assignment, Latin square order, quotas, screening, exports and codebook, sentiment agreement, network measures (moving `scripts/check-*.ts` into the suite).
3. End-to-end tests (Playwright) for the participant flow in English and Arabic: start, resume, screened out, quota full, consent declined, completed.
4. Research Agent evals: reference studies in `evals/cases/`, run with `AGENT_FAKE=1` on every pull request and with the real API nightly and on any change to the agent's prompts, tools or `CLAUDE.md`.
5. Branch protection on `main`: changes arrive by pull request and CI must pass before merge. Husain reviews and merges on GitHub, after Zainab has checked the Vercel preview of anything researchers will see.

## Affected users and systems
Both builders; GitHub Actions; `package.json` scripts; no production secrets.

## Constraints
- Tests use PGlite, never the production database.
- The whole run stays under ten minutes.
- Nightly evals have their own API key with a spend limit.

## Open questions
- Who owns the nightly eval key and its budget?
