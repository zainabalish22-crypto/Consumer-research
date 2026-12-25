# Intent: Research Agent pilot with simulated participants
Author: Husain Alhubaishi. Status: accepted 2026-12-25.

## Problem
After the agent builds a study, broken logic, unclear wording, a study that is too long or a quota that cannot fill only show up once real participants take it. Preview checks one path at a time, by hand.

## Proposed outcome
On the agent's review screen, "Run a pilot" sends a set of simulated participants (varied by language, device, attention and quota group) through the draft as test sessions. The report lists unreachable steps, skip logic that never fires, screening and quota problems, condition balance, estimated length and unclear wording. Each finding comes with a proposed change; the researcher picks which to apply, and the build tools apply them to the draft.

## Affected users and systems
Researchers using the Research Agent. `src/lib/agent/tools.ts`, `src/lib/server/agent.ts`, `agent_projects`, the participant routes under `/api/run/`, test sessions in `sessions_run`. Models: Claude Opus 5.5 as executor, Claude Fable 5.2 as advisor.

## Constraints
- Test sessions only: flagged as tests, never counted in quotas, assignment or exports.
- No real responses read. The agent still cannot publish.
- The 3D village step is checked from its settings (stores, products, prices per condition, how it ends), not by walking.
- A cost cap per pilot, counted with the day's agent projects in `agent_usage`.
- Report in the study's language.

## Answers (Husain, 2026-12-25)
- Runs in the existing pattern: one model turn per request, driven by the page.
- 20 simulated participants.
- A pilot on the site's key counts as one of the researcher's daily agent projects.
