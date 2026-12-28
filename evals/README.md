# Research Agent evals

Each case in `evals/cases/` is a research question with the checks a correct plan and build must pass. They are the agent's regression tests: run them whenever its prompts, tools, model or `CLAUDE.md` change.

- **Every pull request:** with `AGENT_FAKE=1`, to check the plumbing (tools, storage, `finish_build`) without cost.
- **With the real Claude, started by hand:** with its own key and spend limit, to check quality after a change to the agent (below).
- **After any bug in a study the agent built:** add a case that reproduces it, and keep it.

A case is JSON: what the researcher asks (`question`, `notes`), its `language`, what the built study must contain (`expect`), and what only a person can judge (`readByAPerson`). Everything in `expect` must follow from the question and the notes; otherwise a good study would fail.

**How to run:** `npm test` runs every case with the stand-in (`tests/server/evals.test.ts`). The stand-in builds the same small study whatever the question, so this checks that a question is planned, approved, built and finished, that the consent text is left for the researcher's approved wording, that every text exists in the study's languages and that nothing is published. It also tests the checks of `expect` themselves (`evals/check.ts`), on a study made by hand.

## With the real Claude

On GitHub: Actions → "Evals with the real Claude" → Run workflow. On a computer, `read -rs EVALS_ANTHROPIC_API_KEY && export EVALS_ANTHROPIC_API_KEY`, paste the key (it is not shown) and press Return, then `npm run evals` in the same window; the report is in `evals/results/`. Each case is planned and built by Claude through the same requests as the page, in a temporary database, and compared with `expect` by code. The report says what was met, what a person must read, and how many tokens it took. A case stops after 40 model turns or 40 minutes, and still reports.

**It has not been run yet: there is no key.** It costs money at every run, so these come first, in this order:

1. **An owner** who pays for it and reads the results.
2. **Its own workspace** in the Claude Console, for example "Asdaa Lab evals" (Settings → Workspaces), so that its cost is seen apart from the site's.
3. **A monthly spend limit** on that workspace (Spend limits → Workspace limits → Set limit), with an email notification below it.
4. **On GitHub,** an environment named `evals` (Settings → Environments), limited to `main`, with the owner as required reviewer.
5. **A key** made in that workspace, saved as that environment's secret `EVALS_ANTHROPIC_API_KEY`. Never the site's key, and never in a file or a message. The key is then used only by a run the owner approved, and never by a pull request, which matters because the repository is public.

The workflow can be started once it is on `main`. The first run may show that a check is too strict: then correct the check, and say so in the pull request. Nightly runs come later, once the cost of a run is known; the reviewer step is then taken off, and the spend limit is what protects the budget.
