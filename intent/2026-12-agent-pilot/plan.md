# Plan: Research Agent pilot

## Order of work
**1. One copy of the participant rules**
- New `src/lib/study/answers.ts`: `isEmpty`, `visible`, `shuffledOptions`, `extraValue`, `screensOut`, `failedChecks`, taken out of `components/run/Questions.tsx`, which then uses them. No behaviour change for participants. The page order rules (the end page completes, consent stores its version) stay in `Runner.tsx` and are followed by the pilot.

**2. Pure pilot code (no database, no model)**
- `src/lib/agent/pilot.ts`: types (`Pilot`, `Person`, `Check`, `Wording`), JSON schemas for the two kinds of model call, cleaning of both replies, the numbers of the report.
- `src/lib/agent/pilotPeople.ts`: `planPeople(study, seed, n)`; `asksOf(person)` (the questions this person must answer, as text and allowed values); `parseAnswer`; `takeStudy(study, person, answers)` → a finished `Session` with events and times.
- `src/lib/agent/pilotChecks.ts`: `checkLogic(study)` over every condition; `estimate` of reading and answering time.

**3. Server** (`src/lib/server/agent.ts`, `studies.ts`, `db/index.ts`)
- `agent_projects.pilot jsonb` (the report) and `pilot_work jsonb` (only while running: a copy of the draft, the participants and Claude's answers), both added. The copy means an edit during the pilot cannot mix two versions; in its own column it cannot reach the page.
- Status `piloting`. `startPilot` (review or approved; edit access; key; turns left; daily count) moves the project with one conditional update, so two clicks start one pilot, and gives the count back if it did not start. `advance` asks one group per request, then does the report, saves the 20 test sessions, and returns to the status it came from. Ids come from the pilot and the person's number, inserted with `on conflict do nothing`.
- Every save during a pilot applies only while that pilot is still running, so a stopped pilot stays stopped. `stopPilot` always works, also with no key or no turns left. A study deleted meanwhile ends the pilot. A pilot started with the researcher's own key needs it on every turn.
- An unusable review from Claude ends the pilot with the raw notes rather than paying again.
- `applyFixes(ids)`: builds the request from the stored findings (never from text the page sends) and goes through the same path as "tell the agent".
- `studies.ts` `addSimulated` (edit access, forces `test = true`, random token nobody holds) and `deleteSimulated` (owner only, `test` and the marker). `start/route.ts` drops the marker from real links.
- Declined by Claude: a group is answered by the program and counted as such; the report falls back to the code's checks.
- `route.ts`: actions `pilot`, `stopPilot` and `fixes`. `fake.ts`: replies for both calls and for a change request.

**4. Screen**
- `src/components/agent/PilotPanel.tsx`, used by `AgentWorkspace.tsx`; "Simulated" label and delete button in `ResponsesPanel.tsx`; daily-limit wording now says projects and pilots. Strings in both languages.

**5. Verify**
- Script for the pure code: each check has a study that triggers it and one that does not; paths match the participant page's rules; 20 people balanced across conditions; bad model replies.
- Script against the server with the stand-in: test flag, quotas and counts untouched, no other account can start or read it, daily count, repeated request, study deleted or edited mid-pilot, copy of the draft never sent.
- Browser at /en and /ar: run, apply, report; the participant page still works (step 1).
- lint, typecheck, build; `reviewer`; `DECISIONS.md`.

## Risks
- Step 1 touches the participant page. Moved code only, checked in the browser with skip logic, screening and an attention check.
- Quality of Claude's answers and wording notes cannot be judged without a key; to be tried on the preview once the key is set.
- Branch is cut from pull request 3, so its pull request targets `fix/agent-and-tools-review`.

## Planner's review (2026-12-25)
Accepted with changes, all above. Not taken: a check for the village figure's linked question (participants only see the neutral figure), and reusing `checkStudy`, which returns English sentences rather than codes the page can translate.

## Reviewer's findings (2026-12-25)
Fixed before the pull request:
- People and languages rotated in step, so some branches were never read. Each person now gets the path read least so far, and the report lists questions nobody read (`unread`).
- Stopping a second pilot lost the first report: it is kept in `pilot_work.previous` and put back.
- Stopping while the sessions were being saved left some behind: they are taken back (`dropPilot`, only that pilot's test sessions).
- Missing translations are for the researcher. No turns left: requests are refused and a build is handed back.
- Shuffled sections gave a false "never shown". A screened-out answer to a multiple choice is stored as a list.

As built, `asksOf` is `viewOf`, the time estimate is `secondsOn`, and simulated sessions carry no times. The test scripts were run outside the repository; they belong in `intent/2026-12-tests-and-ci`.
