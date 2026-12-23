# Research Agent evals

Each case in `evals/cases/` is a research question with the checks a correct plan and build must pass. They are the agent's regression tests: run them whenever its prompts, tools, model or `CLAUDE.md` change.

- **Every pull request:** with `AGENT_FAKE=1`, to check the plumbing (tools, storage, `finish_build`) without cost.
- **Nightly and on agent changes:** with the real API and a separate key with a spend limit, to check quality.
- **After any bug in a study the agent built:** add a case that reproduces it, and keep it.

A case is JSON: `question`, `language`, and `expect` (steps that must exist, factors and levels, conditions, quotas, and rules such as "no invented references" and "every string in the study's language").

The runner is part of `intent/2026-12-tests-and-ci`.
