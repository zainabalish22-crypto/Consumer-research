# Review instructions

Run four passes and tag each finding with its pass.

## Passes
- **Bugs:** logic errors, broken edge cases, regressions, a test session counted as real data, a step or condition that no participant can reach.
- **Security and privacy:** every study route checks access through `roleOf`; no secrets, tokens or participant answers in logs, errors or URLs; participant data sent to a model only after the researcher's permission for that study; uploads and links validated.
- **Bilingual:** every new user-facing string exists in both `messages/en.json` and `messages/ar.json` with the same key; layout works right to left; exports open correctly in Excel with Arabic text.
- **Compliance:** the change matches its `intent.md`, `spec.md` and `plan.md`; `DECISIONS.md` is updated; the agent still cannot publish or delete.

## What Important means here
Important: breaks behaviour for researchers or participants, leaks data, breaks Arabic, or breaks a rule in `CLAUDE.md`. Everything else is a nit.

## Cap the nits
Report at most five nits per review; give the rest as a count.

## Do not report
`package-lock.json`, `public/proto/**` assets, and anything `npm run lint` or `npm run typecheck` already enforces.
