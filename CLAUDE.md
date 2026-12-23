# Asdaa Lab

Free, bilingual (Arabic and English) research platform for media, communication and social science researchers. Next.js 15 (React 19, TypeScript strict), Tailwind CSS, next-intl, three.js with React Three Fiber, the Anthropic SDK, Neon Postgres in production, PGlite locally, Vercel Blob for media. Every push to `main` deploys to Vercel.

## Models
- Executor: Claude Opus 5.5, the main session model (`.claude/settings.json`).
- Advisor: Claude Fable 5.2. Use the `planner` subagent before implementing anything without an accepted plan, and the `reviewer` subagent before reporting a change done. `advisorModel` is also set to Fable while Claude Code still offers the advisor tool (it is switched off on 5 January 2027); the subagents keep the advisor role after that.

## Commands
- Install: `npm install` with npm 11 (`npm install -g npm@11`); npm 10, which comes with Node 22, rewrites `package-lock.json`.
- Dev: `npm run dev` (http://localhost:3000). Without `DATABASE_URL` it uses a local PGlite database; without `BLOB_READ_WRITE_TOKEN` media go to a local folder.
- Research Agent without a key: `AGENT_FAKE=1 npm run dev` (never on Vercel).
- Lint: `npm run lint` (no errors)
- Types: `npm run typecheck` (no output means pass)
- Build: `npm run build` (must finish without errors)

## Where things are
- Pages: `src/app/[locale]/...` (en, ar). Server routes: `src/app/api/...`.
- Every table is created in `src/lib/db/index.ts` (`create table if not exists`). Add tables or columns there; never drop or rename one without the maintainers' approval.
- Research Agent: `src/lib/agent/` and `src/lib/server/agent.ts`.
- All user-facing text: `messages/en.json` and `messages/ar.json`.
- Specification: `docs/PLATFORM_BRIEF.md`. Agreed flows and build order: `docs/LAB_FLOWS.md`. Decisions, newest first: `DECISIONS.md`.

## Rules
- Every screen, email and export works in Arabic (right to left) and English. Load the `bilingual-ui` skill for any user-facing change.
- Participant data reaches a model only after the researcher's permission for that study. Load the `research-integrity` skill for anything touching responses, the assistant, the agent or the analysis tools.
- The agent never publishes, deletes, or reads real responses without that permission.
- No invented references, scales or statistics; numbers come from code.
- Record each decision in `DECISIONS.md`, newest first, with the owner's choices.
- Work on a branch and open a pull request. Never push to `main`; a hook blocks it.

## Working loop
`intent/<yyyy-mm>-<slug>/intent.md` (what and why) → `spec.md` (requirements and design) → plan mode, reviewed by `planner` → `plan.md` committed → implement → verify → `reviewer` → pull request checked against `REVIEW.md` → Husain merges on GitHub after Zainab has checked the preview.

## Verifying your work
Run `npm run lint`, `npm run typecheck` and `npm run build` before reporting any task complete, and paste the output. Check UI changes in the browser at both `/en` and `/ar`. If a check fails, fix the code, not the check.

## Things Claude gets wrong
Add a line here when the same mistake happens twice.
