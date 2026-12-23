# Plan: fixes before the Research Agent and analysis tools go live

No separate spec: every item is a defect with one clear right behaviour.

## Order of work
**A. Saving a study safely (1, 2)**
- `src/lib/db/index.ts`: new column `studies.saved_by text` (added, nothing dropped): the open editor that saved last.
- `src/lib/server/studies.ts`: `getStudy` also returns `rev` (`updated_at::text`, made and compared by Postgres, so no precision is lost). `saveStudy(userId, study, from?)` returns `"saved" | "changed" | "forbidden"`; every caller compares with `"saved"`. With `from = { rev, by }` the update runs only when the study is still at `rev` or was last saved by the same editor, and never creates a study. Because of `by`, an editor's own saves cannot collide with each other (lost reply, closing the tab during a save, a page restored from the browser's cache, its own publish).
- `publishStudy(userId, id, from?)`: one statement with the same check, which updates the study and adds the version together, so nothing saved in between can go live unseen or be lost.
- Routes: headers `x-study-rev` and `x-study-by` on save and publish; 409 `changed`. Without the headers a save works as today (new studies, and tabs opened before this is deployed).
- `StudyEditor.tsx`: saves one at a time and only when there are unsaved edits (today closing a tab saves the whole study even with none); leaving the page saves what is pending. On `changed`: a notice with a Reload button, and every control that edits, previews or publishes is off. Publishing and preview stop if the save before them failed.
- `src/lib/server/agent.ts` `buildTurn`: reads the study again after the model call, applies the tools to it and saves with `rev`; if someone saved in between, reads and applies again (3 tries). Tool results and steps come from the try that was saved. `advance` reads the project again after taking the lock.
- `src/lib/agent/tools.ts`: `set_settings` is refused on a published study; the agent is told to put it on the researcher's to-do list.

**B. What the agent may finish with (8)**
- `set_step_conditions` refuses an empty list of levels, conditions on the end step, and conditions no participant can meet together. `set_design` names the steps left with no level, and `checkStudy` refuses to finish while a step is shown to nobody (kept hidden rather than shown to everyone, so an ad for a removed condition cannot reach the wrong group).
- Text the agent writes must be given in every study language; on an edit, a language not given keeps its text. `approvePlan` creates the starter steps in all the plan's languages. The check on text the researcher wrote stays as it is (question text only).

**C. Agent page (7)**
- `AgentWorkspace.tsx`: only `busy` and `rateLimited` wait and go on, the second with growing pauses and at most 5 times. New messages for an expired sign-in and for giving up. The first has a link to sign in and come back.

**D. Sentiment tool (3, 5, 9, 10)**
- `SentimentUpload.tsx`: the preview hides `claude_label` until the blind check is complete, with a note. Every loaded table gets an `id`; `ClaudeLabels` is keyed by it and the text column, so the permission ends with them.
- `ClaudeLabels.tsx`: a run reads and writes the current table (today, anonymising during a run keeps sending the original texts and is undone at the end), and stops before the next batch when the table or text column changes. It records the models that answered.
- `labels.ts`: on the site's key a batch stays counted once Claude has answered, even if the answer is unusable, and is given back only when the call itself fails; 5 extra batches per run cover retries. An unusable answer is asked for once more, then those texts stay unlabelled; declined texts stay unlabelled too; when the allowance ends the page keeps what it has. `<text>` tags are stripped until none is left.
- `writeup.ts`, `SentimentExport.tsx`: the models that answered; how many texts were labelled and how many were not; how much of the random sample was checked; the Claude wording only when Claude's column is the label in use.
- Added after the ten, at Husain's request: the sentiment method note (`exporter.ts`, `noteClaude` in the messages) says how Claude's labels were really checked, from the same test as the Word draft.

**E. Network tool (4, 5)**
- Names are cleared where the network is rebuilt (`NetworkResults` on a new period, `NetworkUpload` on any change). The period panel says so when names exist.
- `writeup.ts`: how ties are weighted, per kind of network; "ties" rather than "posts" for a dated list of ties. Hashtags left out for being used by too many accounts are named (added while implementing: the draft was silent about them). In a shared-hashtag network, only posts that gave a tie are counted as such (`posts.ts`, from the review).

**F. Word files (6)**
- Confirmed in Word for Mac 16.118 on 2026-12-23: today's Arabic draft is left-aligned. Leave `jc` out for right-to-left paragraphs, whose default is the right.

**G. Records**
- `DECISIONS.md` entry; messages in both languages.

## Risks
- **Shared studies:** two people (or two windows) editing one study now get the notice, where today the last save silently wins. This applies to every study, not only the agent's.
- **A false notice in one window** was possible when leaving a study with an unsaved edit and coming straight back (from the review): the page now waits for that save before it loads.
- **Closing a study from an old window** needs a reload first; the notice must be impossible to miss.
- **Tabs opened before the deploy** send no headers, so they still overwrite as today until reloaded.
- **Stricter tools** can cost the agent an extra turn when it leaves out a language.
- **Database:** one new column, added on first use like the earlier ones. Proven on PGlite; the first run on Neon is the preview deployment.

## Proof
- Scripted tests against a throwaway PGlite database: save from an old copy, two saves at once, a save whose reply was lost, publishing during an agent turn, an edit during an agent turn, `set_settings` on a published study, unusable label batches until the cap, tag stripping, `checkStudy` cases, both Word drafts for each kind of network.
- Browser, `/en` and `/ar`: editor notice (two tabs), closing an unedited tab, agent build to the end, expired sign-in, blind check, sheet change, anonymising during a run, names after a period change.
- Word: the Arabic draft before and after.
- `npm run lint`, `npm run typecheck`, `npm run build`.

## Rejected
- Locking the studio while the agent builds: a build that stops (no key, 80 turns used) would lock the study for good.
- Checking only the agent's studies: a special case, and shared studies lose edits the same way.
- A new column for label retries: a fixed allowance is enough.
- Comparing timestamps in JavaScript: they lose the microseconds, so every second save would look like a conflict.
- Refusing saves without the headers: tabs open during the deploy would lose edits.
- Making the agent translate text the researcher wrote in one language: the owners' decision.
