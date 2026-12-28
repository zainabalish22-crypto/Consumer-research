# Plan: fix the faults the automatic tests found

No separate spec: each fault has one clear right behaviour, written as a test. Numbers follow the list in `intent/2026-12-tests-and-ci/spec.md`; 12 is the panel ID.

## A. Taking part (1, 2, 3, 4)
**The page: `src/components/run/Runner.tsx`, `src/lib/study/runApi.ts`**
- **Nobody moves on before the server has their answers.** Every step change is sent, and repeated after 1, 2, 4, then every 5 seconds until it is stored. After 4 seconds, or at the first failure, the page says the step is not saved yet and to keep the page open. So the place kept in the browser is never ahead of the stored answers, the ending and its code appear only for a stored ending, and a quota is checked where its question is asked.
- **One save at a time, always the newest state,** so an older save cannot arrive after a newer one. A request that hangs is given up after 30 seconds and repeated. Continue pressed twice counts once.
- **What the server answers is taken over,** also to the page's own saves: "quota full" shows that page; "finished" (a reply was lost, or it ended in another tab) reads the stored attempt and shows its ending; "not found" (the researcher deleted it) stops the visit. Refused for good (too large): a page that says so and asks to open the link again; the place is kept.
- **Coming back:** the place is forgotten only when the server says the attempt does not exist, or once a stored ending has been shown. A study that allows repeats therefore starts afresh on the next visit.

**The server: `src/lib/server/studies.ts`, `api/run/session/[id]`**
- A save changes only an attempt that is still active, in the same statement; otherwise the answer is "finished". Today a background save written a moment after the last one reopens the attempt without its last answers (found in the plan's review).
- Answers are added to those stored, so an old tab cannot remove newer ones.
- Coming back returns the study in the version the attempt started with, with today's run settings. Previews keep the draft that `api/run/[id]` gives after checking access; the attempt's token alone never gives a draft.
- A quota is checked when the answer that belongs to it is first stored; somebody let in is never turned away later. So that slow studies do not go over their target, a place is held for 30 minutes after a participant's last save (was: after their start). Balancing the conditions still counts from the start.

## B. Before consent (12)
- `api/run/[id]/start`: when this participant's own sequence of steps has a consent step, no link parameter is stored. The reply carries them inside `session.params` as today, also for pages opened before the deploy, and the page keeps them in the participant's browser beside their place.
- `saveSession` stores them with the save that brings `consent_version` for the first time, and only if they hold the panel ID the attempt was started with. Without a consent step they are stored at the start, as today.
- The once-per-panel-ID rule works from the first moment: `panel_id` now holds a one-way code made from the study and the panel ID. It is still a pseudonym (whoever has the panel's list could make the same code), so it is used for this rule only, never shown or exported, and deleted when somebody declines. Rows from before keep the plain ID and are still recognised.
- Declining, when nothing was agreed before, leaves only the outcome, the times, the language, the condition and the random device key. Somebody who agreed and declines a second consent step keeps their answers, as today, marked "declined"; what to do then is the owners' decision.
- The hint under "Panel ID name in the link" says so, in both languages.
- Not done: cleaning rows stored before this. That changes researchers' data, so the owners decide.

## C. Drafts and requests (6, 9, 10)
- `publishedStudy` gives no study when nothing is published; the page needs only the state.
- A save without answers, events and flags of the right kind gets 400. Only the containers are checked, so an odd answer can never cost a participant their data.
- `starts_with` instead of `like` when labels are deleted.

## D. Files for the researcher (5, 7, 8)
`src/lib/study/export.ts`, `spss.ts`, `src/lib/tools/csv.ts`
- The participants file has a column for every answer in the responses, not only those the current study asks for. Removed options and rows, and "none of these" and similar in multiple choice, join their question. An answer to a renamed or removed question gets one column as stored, and so does `consent_version` (until now never exported). The codebook names them; the SPSS file does not. As a participant's browser could make up names, at most 200 such columns are added, those most people have first.
- One CSV writer (`toCsv`), so the guard also covers the tools' files, which hold the same open answers and posts. Text that a spreadsheet would run (starts with `=`, `+`, `-`, `@`, a tab or a return) gets an apostrophe in front, the usual protection, in headers too. Numbers, a lone sign, account names and posts that open with a mention stay as they are, unless they call a function or point to another file.
- Codebook and SPSS list the condition columns the participants file has.

## E. Anonymising (11)
- The dots after a replaced name stay.

## F. Tests and records
- The known-fault tests move to the files they belong to; the two known-fault files go. New ones, server: a background save racing the last one; two tabs; a page opened before the deploy; parameters before consent, after it, after declining, with a consent step only some see, with another panel ID; rows from before; no draft for a token; a 40-minute study at its quota. Browser: the reply to the last save lost; a reload while a page or the last step is not stored; a deleted response; the quota page after a lost reply; a step the server refuses; a second visit when repeats are allowed; the notice in both languages.
- `DECISIONS.md`, `docs/ASDAA_LAB_COMPLETE_GUIDE.md` (panel IDs, columns), `tests/README.md`, `evals/README.md` (key, limit, who and when), the fault list marked as fixed.

## Risks
- **A server or connection that stays down** now holds participants where they are, instead of letting them go on with answers that are lost. That is the point, but the notice must be clear.
- **Pages opened before this goes live** still have the old faults until reloaded; they can finish as before.
- **Researchers who match screened-out or declined people by panel ID** in the export no longer find those who left before consent. The panel's return links still carry the ID.
- **Somebody who declined** can come back and agree on another device, or on the same one under the panel-only rule. Today they are refused.
- **A leading apostrophe** changes the exported text of some answers and posts.

## Planner's review (2026-12-28)
Taken in: the race that reopens a finished attempt, endings for failures that do not pass, the hanging request, the place ahead of the server, panel IDs lost or swapped, made-up column names, quotas in long studies, honest wording about the code. Not taken: storing nothing at all before consent and comparing plain IDs later (it needs a second refusal in the middle of a visit, and somebody screened out before consent could try again).

## G. A lost first reply (13, Husain's OK on 2026-12-28)
**Fault.** The connection drops while a study is opened: the server has created the attempt, the reply never arrives, and the browser knows neither its ID nor its token. Under the usual once-per-device or once-per-panel-ID rule the next visit says "You have already taken part", though the participant has seen nothing. Older than this change.

**Design.** The browser chooses the attempt's ID and token (random, 122 and 244 bits) and keeps them, with the link's parameters, *before* it asks for a start. Asking twice then means one attempt. No table or column changes.
- **Page (`Runner.tsx`, `runApi.ts`).** The kept attempt is marked "asked" until a start is confirmed. A kept attempt is resumed as today, which alone covers the lost reply, also when the study was closed or published again meanwhile. When the server does not know one that is only asked for, the request itself was lost: start with the same ID and token; kept parameters fill in what the link lacks. One that was confirmed and is gone was deleted by the researcher: it gets a new ID, as today. The page always takes ID and token from the reply, so a new page also works with an old server. The answers "already taken part" and "bad" forget the kept attempt; any other failure keeps it, also "closed", because a late first request may still have arrived. Starting now also gives up after 30 seconds, which was unsafe before.
- **Server (`start/route.ts`, `studies.ts`).** ID and token are taken from the page when well formed (a UUID; 32 to 100 letters, digits, `-`, `_`), otherwise made by the server as today, for pages opened before the deploy. An attempt that is there already, with this token, study and test flag, is returned first, before asking whether the study is open or taken before. For two requests in the same moment the repeat rule leaves out this ID, and the insert is `on conflict (id) do nothing`; the one that inserts nothing returns the stored attempt. Anything that does not match is refused (400). Nobody gets a second attempt: the ID that the repeat rule leaves out is the ID that cannot be inserted again.
- **Not covered:** a browser that stores nothing, with a panel ID, and a visit from another device; there the repeat rule still says no. A second person with another panel ID on the same device and browser continues the first one's unfinished attempt, as before this change.

**Planner's review.** Sound; taken in: look the attempt up first, take the keys from the reply, name the refusals that forget. Solved differently: the "asked" mark, so that the ID of a deleted response comes back only when its start was never confirmed, and it was therefore empty. Not taken: refusing to continue when the link's panel ID differs, because a panel that sends a new ID at each visit would then lock people out half-way.

**Independent review.** Nothing important. Taken in: two tabs no longer move the kept place back; kept parameters are filled in one by one; a closed study keeps the attempt; one more test. The tests run on one local database connection, so "in the same moment" means interleaved, not truly parallel.

**Tests.** Server: the same start twice, and at once, gives one attempt with one condition; the same ID with another token or for another study, or malformed; a completed attempt; a study closed meanwhile; the panel ID before consent. Browser: first reply lost, first request lost, study closed meanwhile, a server that makes its own keys, a deleted response.

## H. The two decisions left open (Husain: "go for all", 2026-12-28)
**Panel IDs of people who declined before this change are removed.** Permanent, on live research data, so it is no start-up code: a preview deployment may use the live database, and would then delete before anything is merged or anybody has seen how many rows it concerns. Instead two SQL files that a person with access to the database runs once in Neon's SQL editor, after this change is live (the old version would go on storing them):
- `scripts/declined-panel-ids-1-count.sql` changes nothing. It shows how many responses it concerns, per study and in total, with the database's name and its number of responses, so that a wrong database is noticed. A copy (a Neon branch) looks the same, so the steps in `DECISIONS.md` name the branch and end with a count after the copy is deleted.
- `scripts/declined-panel-ids-2-remove.sql` empties `data.params` and `panel_id` of the same rows and shows the same numbers. Running it again changes nothing.
- **Which rows:** real responses (`not test`; simulated ones carry their mark in `params`), status "declined", with something to remove, and no sign of an agreement: neither the answer `consent_version` (whatever its value) nor the event `consent_given`. Both have been recorded since 2026-11-10, before the first response reached the database (2026-11-27). Whoever agreed first and declined a later consent step is left alone.
- **What stays:** everything else in those rows: outcome, times, language, condition, device key, and any answers, events, flags and basket from before the consent step. Somebody who declines today leaves less than that. Husain's go was for the panel IDs; the other link parameters go with them, because a panel puts more than one ID in its link and the setting that names it may have changed since.
- **What "removed" does not cover:** Neon's own history for as long as it keeps one, and files researchers have already downloaded.
- **Effect:** such a person could take part again under the once-per-panel-ID rule, as anybody who declines can since this change.
- **Not included, a separate question to the owners:** people who left before the consent step, or were screened out before it. Their old rows hold a panel ID too.

**Answers of somebody who agrees and then declines a second consent step stay as they are**, marked "declined". Nothing to build; the guide says what the mark means.

**Planner's review.** SQL files rather than start-up code is right. Taken in: one statement per file, the database's name and total, missing or empty fields, the honest list of what stays, a second count a week later.

**Test.** The two files are run as they are on the test database, with old rows of each kind (declined, declined after questions, nothing but an ID, agreed then declined, agreed to an empty version, only the event, completed, left, screened out, preview) and two studies: the count changes nothing, equals the rows changed, and a second run changes none.

## Independent review (2026-12-28)
Taken in: an older answer could repeat a built-in column's name (`status`); the quota is checked again when somebody repeats a step with another answer; attention flags are added up like answers; one unexpected error no longer stops later saves; ordinary posts that open with a mention get no apostrophe; the page fades while a slow save runs; two more browser tests. Left as it is, because it is rare: after a lost reply and a reload, answers that the repeated step no longer asks for stay stored, and two tabs of one participant saving in the same instant can still drop each other's newest answer.

## Proof
`npm run lint`, `typecheck`, `npm test`, `build`, `test:browser`; the notice looked at in `/en` and `/ar`; each fix taken back once to see its test fail.
