# Research Agent evals

Each case in `evals/cases/` is a research question with the checks a correct plan and build must pass. They are the agent's regression tests: run them whenever its prompts, tools, model or `CLAUDE.md` change.

- **Every pull request:** with `AGENT_FAKE=1`, to check the plumbing (tools, storage, `finish_build`) without cost.
- **Nightly and on agent changes:** with the real API and a separate key with a spend limit, to check quality.
- **After any bug in a study the agent built:** add a case that reproduces it, and keep it.

A case is JSON: `question`, `language`, and `expect` (steps that must exist, factors and levels, conditions, quotas, and rules such as "no invented references" and "every string in the study's language").

**How to run:** `npm test` runs every case with the stand-in (`tests/server/evals.test.ts`). The stand-in builds the same small study whatever the question, so this checks that a question is planned, approved, built and finished, that the consent text is left for the researcher's approved wording, that every text exists in the study's languages and that nothing is published. It does not check a case's `expect`.

## With the real Claude

Checking `expect` with the real API is not built yet. It costs money at every run, so these come first:

1. **An owner** who pays for it and reads the results.
2. **Its own workspace** in the Claude Console, for example "Asdaa Lab evals" (Settings → Workspaces), so that its cost is seen apart from the site's.
3. **A monthly spend limit** on that workspace (Spend limits → Workspace limits → Set limit), with an email notification below it.
4. **A key** made in that workspace. Never the site's key, and never in a file or a message.
5. **On GitHub,** an environment named `evals` (Settings → Environments), limited to `main`, with the owner as required reviewer and the key as its secret `ANTHROPIC_API_KEY`. The key is then used only by a run the owner approved, and never by a pull request, which matters because the repository is public.

Then: a workflow started by hand first. Nightly once the cost of a run is known; the reviewer step is then taken off, and the spend limit is what protects the budget.
