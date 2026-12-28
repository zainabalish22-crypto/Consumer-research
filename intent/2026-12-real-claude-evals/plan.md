# Tests with the real Claude: plan

**Why.** `evals/cases/` says what a good study for a question contains, but only the scripted stand-in is tested. Husain's go (2026-12-28): prepare the tests with the real Claude, so that only the key is missing. The owner, the workspace, the spend limit and the key stay with people (`evals/README.md`).

## Design
- **The case** holds what the researcher asks: the question and, new, the `notes` of the guide's worked example (students, two factors, three stores, quotas). `expect` keeps only what follows from the two and what code can judge; the rest moves to `readByAPerson`.
- **`evals/check.ts`** compares the built study with `expect`, by code and never by a model: build finished (a "finished" step, a result, no error step), steps in order (others may stand between), factors by kind and number of levels, quota targets, a first section that can end the study, a step for some conditions only, a section repeated per brand with the brand's name, language, every question with a text and every text in that language, consent text left in brackets, nothing published.
- **`evals/run.ts`** takes a case through the same requests as the page and never throws: it waits up to 8 times when Claude is overloaded, stops on anything else and after 40 minutes, and always returns a report with the checks, the plan, the study and the tokens used. It has its own loop; the helper of the ordinary tests gives up at the first overload.
- **`npm run evals`** has its own `vitest.evals.config.mts`; `npm test` never finds `*.eval.ts`. The key has a name of its own, `EVALS_ANTHROPIC_API_KEY`, so that a key set for something else is not used by accident. `tests/setup.ts` is unchanged: it removes every key and gives a temporary database; `evals/setup.ts` then puts this one key back and switches the stand-in off.
- **Cost:** at most 40 model turns per case (`AGENT_MAX_CALLS`; the site allows 80), one run at a time, and the workspace's spend limit. The SDK repeats a failed request twice by itself; those are not billed as turns here.
- **`.github/workflows/evals.yml`:** started by hand only, from `main` only, environment `evals` with its owner as reviewer, read-only token, 60 minutes at most. Only the step that runs the tests sees the key. The report is the run's summary.

**Planner's review.** Taken in: notes with the question (the question alone does not determine the study, so a good one would have failed), the key's own name, the key in one step only, own loop with waits, a strict "finished", one researcher per case, a lower ceiling, the report in every case.

**Independent review.** Taken in: a limit of its own, so that a slow run that was paid for still reports; nothing after the build can lose the report; two more points for the person who reads it; how to give the key on a computer.

## Tests (no key needed, in `npm test`)
The study of the worked example, made by hand, meets every check; for each check a change that breaks it is reported, and only that; a build that stopped half-way does not count as finished; the stand-in's study does not pass; overloads are waited for, and a run that ends early, takes too long or loses its study still reports. Without a key, `npm run evals` stops with a sentence that says so.

## Not possible here
A run with the real Claude: there is no key yet. The first run may show that a check is too strict; then the check is corrected, and the pull request says so.
