# Spec: Research Agent pilot with simulated participants

## What the researcher sees
1. On a built study (status review or approved): a **Pilot** panel with one sentence on what it does and a "Run a pilot" button.
2. While it runs: "Simulated participants done: 10 / 20", and each group appears in the agent's steps.
3. The report, in three parts:
   - **What was tried:** completed, screened out, declined, could not go on, failed an attention check, and completed per condition, with an estimate of the minutes it takes. Counted by code and labelled as coverage: the program chose who is screened out or declines, so these are not findings.
   - **Problems found by the checks:** exact problems in the study's logic, worded by the site in the page's language.
   - **Unclear wording:** what the simulated participants stumbled on, how many of them (counted by code), and the agent's proposed change, in the study's language.
   Every problem the agent can fix has a tick box; problems the build tools can't fix (upload the ad, shuffled sections) are marked "For you" and have no tick box.
4. "Make the ticked changes" sends them to the agent, which makes them with the build tools and returns to review. The report stays, with the sent ones marked. It says so when the study has changed since the pilot, and the pilot can be run again.
   While a pilot runs, "Stop the pilot" ends it and returns to where the project was; nothing is saved.
5. A fixed note: simulated answers only test the study. They are test responses, never results.

## Who does what
- **Code decides everything that has a right answer:** who sees which step, skip logic, screening, quotas, conditions, attention flags, times, all counts, all logic problems.
- **Claude plays the participants:** answers the questions as each person would, and notes wording that person would find unclear. Then, once, it turns the notes and the code's problems into proposed changes.
- Claude never decides who is screened out or what is shown, so a pilot tests every branch the 20 can cover instead of the ones a model happens to pick.

## The 20 participants
Planned by code before any model call, from a seed (the pilot's id), so the same pilot can be repeated:
- **Language:** the study's languages in turn. Phones are covered by a check of every question, not by playing someone on a phone, since nothing is drawn on a screen.
- **Attention:** 10 careful, 6 hurried, 4 distracted.
- **Condition:** the real assignment rule (`assign`), counting only simulated participants who will complete.
- **Fixed answers:** any question that decides the path (screening, quota, source of skip logic) gets its answer from code, rotating so each branch is used. At most 3 participants are screened out and 1 declines consent.
The path uses `planSteps` and the same skip, screening and attention rules as the participant page, moved to one shared file so they cannot drift apart.

## Test sessions
Written together when the pilot ends, as `sessions_run` rows with `test = true` and the link parameter `simulated=<pilot id>`, and no times, since none were measured. So quotas, assignment, counts and default exports leave them out exactly as they do previews, and an export that includes tests shows them as simulated. The responses view labels a row "Simulated" only when it is a test row with the marker, and a real link can't set the marker. The owner of the study gets "Delete simulated responses", which removes only these; today's "include test" delete also removes real responses.

## Checks by code
A step nobody reaches or after the end page; a question never shown, always shown despite its condition, or shown depending on a shuffled order of sections; screening that stops everyone, never works or can be skipped; a quota that cannot fill; an attention check nobody can pass; a condition placeholder left as raw text; no consent, or questions before consent; a required question, shop or village that cannot be completed; a factor that changes nothing; a media step with nothing to show; text missing in a study language; scales too wide for a phone; two answers stored under one column name; two levels with the same value; longer than 15 minutes. An attention check that careful participants failed is listed with the wording, since it depends on Claude's answers.

## Limits and cost
- At most 8 model calls for participants (5 people per call, fewer for long studies) and 1 for the report. Anyone left over, and any answer that is missing or not valid, is answered by the program; the report says how many.
- Counted in `agent_usage` like a project when the pilot starts. With the researcher's own key: not counted, and the key is needed until the pilot ends.
- The project's limit of model turns still applies; a pilot only starts when enough are left.
- Length is an estimate from working assumptions (200 words a minute, a few seconds per answer), labelled as an estimate.
- The 3D village is checked from its settings, not walked, and the report says so.

## Not in this change
Studies with more than 100 conditions; Real devices or browsers; judging images or video; a pilot for studies the agent did not build; comparing two pilots.
