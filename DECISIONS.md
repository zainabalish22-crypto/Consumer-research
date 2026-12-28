# Decisions

Choices made during the rebuild, newest first. `docs/PLATFORM_BRIEF.md` is the functional specification; where a decision here changes it, the decision says so.

## 2026-12-28 · The fonts are files of the project

Husain's choice ("Store the fonts"), after a build on GitHub failed while downloading them from Google. Plan: `intent/2026-12-store-fonts/plan.md`.

- **No build needs Google any more.** The five fonts are in `public/fonts`, each with its licence; their rules are in `src/app/fonts.css`. They are the same files and rules as before, so every page looks the same.
- **Browsers keep the files for a year.** To change a font, put the new files in a folder with a new version number; a test stops a file replaced in place.

## 2026-12-28 · Tests with the real Claude, ready for a key

Husain's go: prepare them, so that only the key is missing. Plan: `intent/2026-12-real-claude-evals/plan.md`. How to set up and run: `evals/README.md`.

- **What they check:** Claude plans and builds each reference study through the same requests as the page, and code compares the result with what the case expects. No model judges a model; what code can't judge is listed for a person to read.
- **Started by hand only,** never by a pull request or a schedule, and only from `main`. The key has its own name, workspace and spend limit, and each run needs its owner's approval on GitHub.
- **Not run yet:** there is no key. An owner for the budget has to be named first.

## 2026-12-28 · The faults the tests found, and panel IDs before consent

Husain's choices: fix the eleven faults listed in `intent/2026-12-tests-and-ci/spec.md`, and follow best practice for panel IDs, so that somebody who declines leaves none. Design and plan: `intent/2026-12-known-faults/`.

- **Nobody moves on before the server has their answers.** Each step is sent until it is stored; meanwhile the page says so and asks to be kept open. The end page and its completion code appear only for a stored, completed response. Before, a dropped connection could give somebody a code for answers that were lost.
- **Coming back** keeps the participant's place unless the server says the attempt does not exist, and shows the version of the study they started, with today's run settings.
- **A lost first reply no longer locks a participant out** (Husain's choice, after the eleven). The participant's browser chooses the attempt's ID and private token and keeps them before it asks, so opening the link again gives the same attempt. Before, the next visit said "You have already taken part". It does not help on another device, or in a browser that stores nothing.
- **A finished response cannot be reopened or changed,** also when two saves arrive in the same moment, and an old tab cannot remove newer answers.
- **Quotas:** whoever was let in is never turned away later. A place is held for 30 minutes after a participant's last save (before: after their start), so a slow study keeps to its target. A group can still end slightly above it, when somebody returns after a longer break. Balancing the conditions still counts from the start.
- **Panel IDs and other link parameters are stored with the participant's agreement, not before.** Until then they stay in the participant's own browser. For the once-per-panel-ID rule the database keeps a one-way code of the ID. That is still a pseudonym, so it serves only this rule, is never shown or exported, and is deleted when somebody declines. What stays of somebody who declines: the outcome, times, language, condition and the random device key. Studies without a consent step store the parameters at the start, as before.
- **The export has a column for every answer stored,** also for questions, options and rows renamed or removed since, "none of these" in multiple choice, and `consent_version`. The codebook names them, the SPSS file does not. A name that is already taken in the file gets `_earlier` behind it. At most 200 such columns are added, and 50 per question, because a participant's browser could send any name.
- **Text that a spreadsheet would run as a formula gets an apostrophe in front,** in every CSV file of the platform, the analysis tools included: text starting with `=`, `+`, `-`, a tab or a return, and with `@` when it calls a function or points to another file. Numbers, phone numbers in groups of digits, account names and ordinary posts that open with a mention stay as they are.
- **An unpublished study is sent to nobody but its researchers.** Before, anybody with the link could read it from the server's reply.
- **Panel IDs of people who declined before this change are removed** (Husain's go), by a person and not by the site, because it is permanent and a preview may use the live database. Once the new version is live, somebody with access to the database does this once:
  1. In the Neon console, make a branch of the live one as a copy to fall back on. Call it `copy-before-removal`.
  2. In the SQL Editor, choose the **live** branch above the editor, not the copy: both show the same numbers. Run `scripts/declined-panel-ids-1-count.sql` and note the numbers.
  3. Check the branch again, then run `scripts/declined-panel-ids-2-remove.sql`. It must show the same numbers of responses. If not, stop, keep the copy and tell Husain.
  4. Look at a study's responses on the site, then delete the copy, which still holds the IDs.
  5. Run step 1's file once more on the live branch. It must show 0; anything else means that the removal ran on the copy, so go back to 1. Do this again a week later, and write the date and the numbers here.

  Only the panel ID and the other link parameters go. Neon's own history keeps them for as long as it is set to, and files already downloaded are not changed. **Still open:** people who left or were screened out before the consent step in that time; their responses hold a panel ID too.
- **Somebody who agrees and then declines a second consent step:** the answers stay, marked "declined", as they are today. The study's ethics approval says whether they may be used.
- **No `spec.md` for this change:** each fault already had a test that said how the app should work.

## 2026-12-28 · Automatic tests on every pull request

Husain's choice: build the tests of `intent/2026-12-tests-and-ci/` now. How to run them: `tests/README.md`.

- **What is tested:** the rules that decide a study's outcome (assignment, skip logic, quotas, exports, agreement, network measures), the server's own routes as an owner, editor, viewer, stranger and visitor, the Research Agent and its pilot with the scripted stand-in, and a participant's visit in a real browser in English and Arabic. GitHub runs them in the existing `checks` job.
- **Never real data:** every key and database setting is removed or blanked first, also against a developer's `.env.local`, and each run has its own temporary database.
- **Faults found are written down, not hidden.** Eleven tests describe how the app should work where it does not yet; each passes while its fault is there and is reported when it is fixed. No application code was changed here. The list is in the spec.
- **The two check scripts** `scripts/check-network.ts` and `scripts/check-xlsx-posts.ts` are now tests and are removed. The network values are the same (NetworkX on the karate club); the other script only printed, so its results are now checked.
- **Not covered:** the real Claude (needs a key with a spending limit and an owner for its budget), the shop and the 3D village in the browser, and how the hosted database behaves when two people save in the same instant.

## 2026-12-25 · The agent's pilot with simulated participants (stage A2)

Husain's choices: 20 simulated participants, and each pilot counts as one of a researcher's daily agent projects (default 3 a day on the site's key). Design and plan: `intent/2026-12-agent-pilot/`.

- **Code finds the problems, Claude only answers.** The program plans the 20 people (language, how carefully they read, condition, who is screened out or declines), walks each one through the study with the same rules as the participant page (`src/lib/study/answers.ts`, now shared by both), and checks the logic of every condition. Claude writes the open answers, notes unclear wording and proposes the changes. Every number in the report is counted by code.
- **The counts are coverage, not findings,** and the page says so: the program chose who leaves early. The minutes are an estimate from reading speed. Each person is given the path read least so far, so branches are tried in every language where 20 people can manage it; questions nobody read are listed in the report.
- **Simulated answers are test sessions**, marked with the link parameter `simulated`, with no times, since none were measured. Quotas, balancing, counts and default exports leave them out as they do previews. A real link cannot set the marker. The owner of a study can delete only the simulated ones; "Delete all responses" with test sessions included also deletes real ones, as before.
- **Nothing is changed without the researcher:** the agent makes only the ticked changes, through its existing tools, and the study goes back to review. Problems its tools cannot fix are listed "For you to do". Missing translations are among them, because whether the agent may translate a researcher's text is still open (2026-12-23).
- **A project out of agent turns** refuses new requests, and a build that runs out goes back to review. Before, it stayed on "Building" for ever.
- **A pilot can always be stopped**, and then nothing from it is saved and the report before it is shown again. It uses a copy of the draft, so an edit meanwhile does not mix two versions; the report says when the study has changed since.
- **Not covered:** the 3D village is checked from its settings, not walked; studies with more than 100 conditions are refused; how pages look on a phone is only checked for the number of choices side by side.

## 2026-12-23 · Fixes before the agent and the analysis tools go live

Husain's choice: fix the ten problems found when reviewing `tools-complete`, in one pull request into it (`intent/2026-12-agent-tools-fixes/`). Still open, for Husain and Zainab: whether the agent and Claude labels need a confirmed email, a daily budget for the whole site, and whether the agent may translate text a researcher wrote in one language.

- **A save never overwrites someone else's.** Every save and publish from the studio says which state of the study it is based on (`x-study-rev`) and which open page it comes from (`x-study-by`, new column `studies.saved_by`). If another researcher, another window or the agent has saved since, nothing is written and the page asks for a reload. This holds for every study, so two people editing a shared study now see this notice where the last save used to win. Pages opened before this is deployed send neither and still overwrite until reloaded.
- **The agent works on the study as it is after its reply**, not before, and applies its tools again if someone saves meanwhile (3 tries).
- **Run settings of a published study are the researcher's alone**, because they reach participants at once; the agent puts the change on the to-do list instead.
- **`finish_build` also refuses a step shown to nobody.** A step limited to a removed level stays hidden rather than being shown to everyone. Text the agent writes is refused unless it is in every study language; before, only question texts were checked at the end.
- **Labelling cap (changes the entry of 2026-12-22):** on the site's key a batch stays counted once Claude has answered, usable or not; only a failed call is given back. Up to 200 more texts per run cover retries. Texts without a usable label stay unlabelled and are counted on the page and in the draft.
- **Permission to send texts to Claude** is for one text column of one sheet, and is asked for again when either changes.
- **Blind check:** Claude's column is hidden in the preview until the check is complete.
- **Community names** are cleared whenever the network is rebuilt, because community numbers then belong to other groups.
- **Sentiment method note** (Husain's choice, after the ten): it names the models that answered and says whether Claude's labels were checked in full, in part, against a second label column, or not at all. It always said "checked on a sample" before. The Word draft and the note use the same test (`claudeCheckState`), and speak of two coders only when some texts have both labels. The check hides Claude's labels until it is finished; the answers can still be changed afterwards.
- **Word drafts** name the models that answered, say what the weight of a tie is for each kind of network, name the hashtags left out for being too common, count only posts that really gave a tie, and describe Claude's labels next to a human coder's without calling it a blind check. Right-to-left paragraphs carry no alignment: Word reads `right` there as the left side.

## 2026-12-23 · AI-native development setup

Husain's choices: Husain reviews and merges pull requests on GitHub, after Zainab has checked the Vercel preview of anything researchers will see; Zainab's approval is not a merge requirement on GitHub. The setup goes into `tools-complete` first and reaches `main` with that work.

- **Working loop:** each change starts as a folder in `intent/`, and is reviewed against `REVIEW.md` before its pull request (`intent/README.md`).
- **Guards:** hooks in `.claude/hooks/` stop the usual ways Claude Code could push to `main`, force push, merge a pull request or deploy to production, and stop its edit tools from changing environment files, the lockfile and `public/proto/`. They are a reminder, not a barrier: they miss some forms of these commands and do not stop shell commands from writing to those files. Branch protection on GitHub is still to come (`intent/2026-12-tests-and-ci/`).
- **CI:** lint, type check and production build on every pull request. It installs npm 11 first, because `package-lock.json` is written by npm 11 and the npm 10 bundled with Node 22 rejects it. `package.json` warns anyone using an older npm (`devEngines`).

## 2026-12-22 · Completing the sentiment and network tools

Owner's choices (popups, 2026-12-22): Claude suggests sentiment labels and the researcher checks them, with kappa; anonymise on upload in both tools; a Word methods-and-results draft in English and Arabic; network additions left to us (search and filters, community summaries, a period slider).

- **Claude labels are coder 1, the researcher's blind sample is coder 2.** This reuses the agreement and disagreement screens unchanged, and makes the check part of the flow rather than optional. The write-up says plainly when the labels were not checked.
- **Cost control:** a labelling run counts as one of the day's Research Agent projects (same `agent_usage` row) and is capped at 2,000 texts (`LABEL_MAX_ROWS`); the researcher's own key lifts both. Batches of 40 with structured output (effort low); texts are counted before the call so parallel batches cannot pass the cap; failed batches are refunded and retried from the page.
- **Privacy:** the text column is sent to Anthropic only after the researcher ticks a permission box; Asdaa Lab stores counts only (`label_runs`). The on-device wording on every tool page now names this exception.
- **Word files without a library:** a small writer on the existing zip code (`src/lib/tools/docx.ts`), APA formats (no leading zero for bounded statistics, p < .001), right to left for Arabic. Arabic sentences avoid number–noun agreement ("بلغ عدد … N") so they read correctly for any count.
- **Network dates** are read year-first only (as in the sentiment tool); day-first dates are ambiguous across countries.

## 2026-12-22 · A1: the Asdaa Research Agent (plan and build)

Owner's choices (2026-12-06 and 2026-12-22): a daily cap on the host's key (3 new projects per researcher per day, `AGENT_DAILY_PROJECTS`), researchers may use their own key; the plan is edited in place or changed by asking; projects are saved with the account and the built study links back; the agent may build everything the studio has and never publishes. Screen: two columns (plan or built study; the agent's steps and a "tell the agent" box), a live checklist with what and why, a prompt box at the top of the studio home, and a review with summary, to-do list, preview, open, approve or ask for changes.

- **How it runs:** Claude Opus 5.5 on the Messages API with our own studio tools (`src/lib/agent/tools.ts`). The page drives the work one model turn per request and the conversation is kept in `agent_projects`, so no request runs long and every step appears as it happens. A project lock stops two tabs running the same turn.
- **Plan:** structured output (a fixed JSON schema), effort high. **Build:** tool use, effort medium; tool errors go back to the agent to fix; `finish_build` refuses until the study has an end step, no empty sections, unique variables and text in every study language.
- **Limits:** 80 model turns per project (`AGENT_MAX_CALLS`); refused requests fall back to another model on the server (`fallbacks: "default"`).
- **Honesty rules in the instructions:** no invented references or scales, sample size as a reasoned note, consent text marked for the researcher's approved wording, ethics approval stays with the institution.
- **Local testing:** `AGENT_FAKE=1` (developer's computer only, never on Vercel) replaces the API with a scripted plan and build, so the whole flow can be tried without a key or cost.

## 2026-12-06 · Phase 6: email, password reset and sharing studies

Owner's choices: build before the mailbox exists; confirmation is soft (needed to publish and share); Viewer and Editor roles, the owner alone deletes and manages sharing; invite emails for people without an account, 14 days.

- **Sending** (`src/lib/server/mail.ts`): Microsoft Graph `sendMail` with an app registration (client credentials), because Microsoft is retiring password-based SMTP for Microsoft 365; this is still hello@asdaalab.com on Microsoft 365, as chosen. No new package. Without settings: a local `outbox.log` on a developer's computer; nothing on the hosted site, where `mailEnabled()` is false.
- **Confirmation required only when email works**, so publishing on the live site keeps working until the settings are added. Existing accounts are asked to confirm then; published studies keep running.
- **Links** (`src/lib/auth/email.ts`, table `email_tokens`): random, stored as SHA-256, single use; confirm 7 days, reset 1 hour; at most 3 per account per hour. Reset uses the link only on saving (so mail scanners opening it don't spend it), signs out everywhere and confirms the address. The confirm page treats a reopened link as success when the account is confirmed. Link addresses come from `SITE_URL` or www.asdaalab.com, never the request's Host header.
- **Sharing** (`src/lib/server/sharing.ts`, tables `study_members`, `study_invites`): `roleOf` decides access in `studies.ts` and `coding.ts`; viewers read; editors save, publish, close and code; the owner deletes and shares. Invitations are accepted only by an account with the invited address; an emailed invitation also confirms the address; confirming an address accepts waiting invitations. Without email the owner gets the invitation link to send. Sign-up does not attach invitations by itself (the address isn't proven yet).
- **Screens:** confirmation reminder in the studio; account page status and reset link; "Forgot your password?"; reset, confirm and invitation pages; Share panel (add, role, remove, cancel, leave); shared studies in the list with owner and role; viewers get every tab with controls switched off and no delete buttons.
- **Checked** in the browser with two local test accounts: sharing refused before confirming; resend and confirm from the local outbox; invite to a new address → sign up from the invitation → accept → study opens as Viewer with controls off, and saving, publishing, sharing, coding setup and deleting are refused; Arabic forgot/reset flow, the used link then shown as expired; the owner changes the role to Editor; the editor saves, publishes version 2 and sets up coding, while deleting the study or responses has no effect. Production build passes.

## 2026-12-06 · Phase 5: sentiment from a study's open-ended answers

Owner's choices: positive, neutral and negative labels; the second coder works through a private link; the researcher picks all answers or a random share for the second coder; coding is saved with the study on the server.

- **Units** (`src/lib/coding/units.ts`): one answer to one chosen short- or long-answer question in a finished, real response; id `<session id>:<variable>`, so labels stay attached when questions or responses change. The second coder's share is a fixed draw (FNV-1a of a per-study seed and the unit id), so it stays the same as responses arrive.
- **Storage:** tables `coding` (setup, link token, link on/off) and `coding_labels` (coder 1 the researcher, 2 the second coder, 0 the final label), both deleted with the study; labels for deleted responses are deleted with them.
- **Second coder:** `/code/<token>` and `/api/code/<token>`, no account. Returns only the drawn answers and the coder's own labels, without condition or language; saving accepts only drawn answers. A new link replaces the old one; the link can be turned off.
- **Researcher:** "Analyse sentiment" on the Responses tab → `/studio/<id>/coding`: question choice, share, link, own coding (keys 1/2/3/0 and arrows, saved one request at a time and retried), then "See results", which hands the coded answers to the sentiment tool as a dataset (category = question when several, else condition; language when the study has two). Final labels chosen there are saved back to the study.
- **Checked** in the browser on a local test study (8 answers, English and Arabic): coding with keys; labels kept after reload; a 50% share; the second coder's Arabic page showing 5 answers and no researcher labels; an undrawn answer refused; a wrong or turned-off link answering 404; results with agreement (α 0.419) and two disagreements; a final label saved to the study; export method note. Production build passes.

## 2026-12-05 · Phase 4: social network analysis, and Excel for both analysis tools

Owner's choices: all four posts-to-network options; node size chosen by the researcher; exports as Excel, CSV, GEXF and graph images.

- **Excel without a library** (`src/lib/tools/xlsx.ts`): reading unzips with the browser's `DecompressionStream` and reads shared strings, inline strings, numbers, booleans and date-formatted cells (as ISO dates); writing makes an uncompressed zip with a bold, frozen header row and right-to-left sheets for Arabic notes. `tableFile.ts` reads CSV or Excel for both tools; the first sheet with a table is used, with a sheet picker.
- **Measures** (`measures.ts`): NetworkX definitions (degree, Brandes betweenness normalised by (n-1)(n-2), Wasserman–Faust closeness on distances to the node, weighted PageRank 0.85, clustering, transitivity, components, strongly connected components, reciprocity, diameter and average path length on the undirected view). Matches NetworkX's published karate-club values exactly. Exact up to 5,000 nodes; above that betweenness, diameter and path length use 1,000 seeded sample nodes and closeness is skipped, and the page says so. Density and paths leave self-loops out.
- **Communities** (`louvain.ts`): Louvain, resolution 1, weighted, undirected view, seeded node order; numbered by size; modularity reported.
- **Layout** (`layout.ts`): ForceAtlas2-style forces with a Barnes–Hut quadtree and "strong" gravity (lone nodes and small components stay near the main network); seeded; drawn while it settles; positions reused for GEXF and pictures.
- **Posts to network** (`posts.ts`): mentions, replies/reposts, shared hashtags (hashtags used by more than 300 accounts left out and listed), accounts and hashtags; accounts compared without case or @; every posting account is a node.
- **Pages:** results (whole-network figures, interactive canvas graph with size/labels/community/degree filters, PNG/SVG, communities table, sortable measures table) and export (Excel workbook, nodes/ties CSV, GEXF, PNG, SVG, method note). Measures run in a Web Worker.
- **Sentiment:** reads Excel, and exports one Excel workbook (final data, summary, method note) besides the separate files.
- **About page:** removed two claims of features that do not exist (a second file of account attributes; colouring by sentiment) and stated the 5,000-node limit.
- **Checked:** `scripts/check-network.ts` (karate club against NetworkX; speed on 5,000 and 8,000 nodes), `scripts/check-xlsx-posts.ts` (Excel round trip with Arabic; an Excel-style compressed workbook with shared strings and dates; the four posts networks). In the browser: sample posts → results → graph selection and tooltip → every export, in English and Arabic; an Excel sentiment file with a notes sheet first. Production build passes.

## 2026-12-05 · Phase 3: the 3D village as a study step

Owner's choices: one scene per study; up to five stores, empty places shown as closed shops; the researcher picks per study between a light circle for everyone and a figure linked to a gender question (other answers get the circle); window adverts may be images or short videos; full store setup; a product screen on entering; the step ends by one purchase, basket and checkout, or a Done button after a minimum time.

- **Model:** `VillageBlock` step and `Study.village` (scene, currency, stores with facade, colours, logo, window advert, offer, products, per-condition offer/advert/prices; end rule; figure rule). Starter village: food court with three coffee stores.
- **Studio:** toolbar button "Add 3D shopping village", "Edit the village" on the step, and a Village tab.
- **Participant:** `VillageStep` reuses the scenes' walking and tapping; stores are converted to what the 3D sets draw, padded to two products for sets that show two per counter (pads are never listed or sold); closed units cannot be entered. Window adverts that are videos play muted and loop (`useVideoTexture`).
- **Data:** events `village_enter`, `approach_store`, `leave_store_area` (ms), `tap_store`, `enter_store`, `leave_store` (ms), `product_view`, `add_to_bag`, `remove_from_bag`, `purchase`, `checkout`, `finish`; columns `v<n>_approached`, `_entered`, `_inside_s`, `_near_s`, `_items`, `v_purchase_store`, `v_purchase_product`, `v_figure`, named in the codebook.
- **Also:** a preview opened while signed out now says to sign in instead of "not available".
- **Checked:** adding a village to a form, the Village tab, preview into the food court, walking up to a store, the store screen with offer and old prices, a one-purchase ending recorded with basket, events and completed status. Fixed on the way: the food-court counters crashed when a store had fewer than two products.

## 2026-11-27 · Phase 2: experimental engine

Owner's choices: factors and levels; steps shown per condition plus wording/media variants per item; within-subjects designs with Latin-square order; balancing on completed responses plus attempts started in the last 30 minutes; quotas on screening answers, with "study is full" and the screened-out return link. Built:

- **Model** (`types.ts`): `Design` (factors with levels, between or within; quotas), `showFor` on any step, `repeatFor` / `shuffleQuestions` / `shuffleWith` on sections, `variants` on questions and products, and the participant's `assignment`.
- **Engine** (`src/lib/study/engine.ts`, shared): least-used cell for between factors (ties at random), least-used cyclic Latin-square row for within factors, the participant's plan (steps filtered, sections shuffled, repeated per level with `_<value>` variable suffixes and `{factor}` placeholders filled), product variants, export columns.
- **Server:** assignment at start from counted sessions; quota check on every save while active (counts completed and recent attempts with the same answer); previews can choose a condition and never count.
- **Studio:** Design tab (factors, levels, quotas, how-to); per-step "Experiment" box (show to, repeat, shuffles) and badges; "Wording per condition" on questions; "Per condition" prices/offers/sponsored on products; "Preview as" a condition.
- **Data:** `cond_<factor>` and `order_<factor>` columns, per-level answer columns, codebook and SPSS labels.
- **Checked:** engine tests (600 simulated participants split 300/300; each brand first 200 times); 12 simulated participants on a 2×3 study (completed 4/4 by condition, quota of 2 women enforced, 4 screened out); preview as the label group shows the label page, "About Bunn" and the AI-label wording; table shows the new columns; production build passes. Fixed on the way: runner hydration mismatch on test sessions; duplicate keys in the responses views for repeated sections.

## 2026-11-27 · Phase 1: studies run end to end from accounts

Agreed flows are in `docs/LAB_FLOWS.md`. Built:

- **Account storage.** Studies (`studies`), frozen published versions (`study_versions`), participant attempts (`sessions_run`) and uploads (`media`) live in the database. The studio requires sign-in. Studies left in a browser from before are offered once for import; their images are uploaded and they arrive as drafts.
- **Media** go to Vercel Blob (store `asdaa-lab-media`, Frankfurt, public, created 2026-11-27) straight from the browser through `/api/media/upload`; images up to 5 MB, videos up to 50 MB. On a developer's computer without `BLOB_READ_WRITE_TOKEN`, files go to a local folder instead. The free plan allows 1 GB stored and 10 GB transferred a month, so long videos are better as links.
- **Publishing.** Publish freezes the draft as version 1, 2, …; participants get the newest version and each response records its version. "Publish changes" appears only when the study's content changed; run settings (repeats, panel ID name, return links, closing date, Close/Reopen) apply at once without republishing. "Unpublish" became Close/Reopen.
- **Participants.** Anonymous link; the link's language decides the study language. Each attempt gets a private token kept in the participant's browser, so closing and reopening continues where they stopped and nobody else can write to it. Repeat rule per study (device, panel ID, both, or allowed). Three panel return links (completed, screened out, declined) with `{pid}` filled in. Unfinished attempts are kept and marked.
- **Data.** Responses tab can include unfinished responses, shows counts by outcome, and deletes one or all responses. Account page deletes the account with all studies, responses and uploaded files after the researcher types their email.
- **Wording.** The shop and forms pages mark the experimental engine as being built.
- **Checked locally:** import with an image, publish and republish, participant start, completion and panel return, repeat by device and by panel ID, resume with token, wrong token refused, closing and reopening, settings not flagging unpublished changes, deleting responses, deleting the account; production build passes.

## 2026-11-23 · Research assistant (small), shorter homepage, About page

- **Assistant, kept small on purpose** (owner: "like Anara but on a very small scale … help read and design the studies"). A panel in the studio and tools pages. It reads only what a page offers: the open study's wording and structure (`src/lib/assistant/outline.ts`), never responses or uploaded analysis files. It helps with study outlines, question wording, checks, translation, and finding things on the platform. No paper library yet.
- **Who pays:** both (owner's choice). The host's `ANTHROPIC_API_KEY` in Vercel covers signed-in researchers up to `ASSISTANT_DAILY_LIMIT` questions a day (default 30), counted in `assistant_usage`. A researcher can add their own key in the panel; it stays in their browser, goes with each request, and is never stored on the server.
- **Model:** Claude Opus 5.5 at low effort for short answers, streamed; instructions cached; server-side refusal fallback on. Safeguards from the brief are in the instructions (no invented references, no validated-scale claims, suggestions apart from facts, nothing applied automatically).
- **Checked locally:** signed-out and no-key replies, and an invalid key reaching Anthropic and being refused. A real answer needs a key and was not tested here.
- **Homepage:** hero, five one-line tool cards, principles, footer; sign in / create account in the header; About link. Details moved to each tool's own page (`/tools/village`, `/tools/shop`, `/tools/forms` are new). Hero figure labels now come from three tools and the caption names all five.
- **About page** at `/about` in both languages.

## 2026-11-23 · Name: Asdaa Lab, on asdaalab.com

- **The platform is renamed Asdaa Lab** (owner, 2026-11-23). On Arabic pages it is written أصداء لاب (owner's choice over a full translation or keeping Latin letters). The wordmark shows ASDAA LAB on English pages and أصداء لاب in Noto Kufi Arabic on Arabic pages. The name lives in `src/config/brand.ts`; page titles read it from there.
- **Kept on purpose:** the browser database and channel names (`tessellum`, `tessellum-data`) and the local development database folder. Renaming them would hide studies researchers have already saved. The mark (brackets around a mosaic) and the Direction B look stay; only the name changes. Older entries below keep the old name as history.
- **Domain:** asdaalab.com (registered at GoDaddy) is added to the Vercel project; the bare domain redirects to www.asdaalab.com. GoDaddy DNS: A `@` → 216.198.79.1, CNAME `www` → the Vercel target shown in the project's Domains page.

## 2026-11-14 · Network tool, stage 2a: upload and checks

- **Input formats:** edge lists (CSV, TSV, TXT), GEXF and GraphML. Excel is not in this stage; it needs a free spreadsheet reader added on approval.
- **Presets only choose which columns are matched first.** The researcher sees and can change every match. The 4CAT and Communalytic column names were not found in public documentation, so that preset says the matches are unchecked until a real sample export is tested. A sample export from each tool is needed.
- **Every problem is counted, not repaired:** blank ends (rows left out), self-loops (kept), repeated ties (merged, weights added), blank or non-numeric weights (tie counts as 1), and rows with the wrong number of cells (listed by line).
- **Checked:** the graph model against hand-worked cases (merging, direction, bad weights, missing columns; run in Node); the sample file in the browser (12 rows read, 1 skipped, 8 nodes, 10 ties). GEXF and GraphML parsing is not yet tested in the browser.
- **Not yet built:** metrics (stage 2b), the interactive graph (2c), outputs (2d), and posts-to-network.

## 2026-11-14 · Sentiment tool: agreement, disagreements and export

- **Agreement between coders** uses Krippendorff's alpha for nominal labels, computed from the coincidence matrix and checked against hand-worked values (perfect agreement 1; systematic disagreement -0.75; half agreement 0.125; a single category gives no value). A plain reading follows the usual 0.667 threshold, worded as tentative between 0.667 and 0.8.
- **Disagreements** are listed with a final-label choice per text. Final labels replace the first coder's label in the results and the export; undecided texts keep the first coder's label.
- **Export** gives three files: final data (one row per uploaded row, with status, both coders' labels and the final-label source), a summary with the groups and the significance test, and a plain-language method note in the interface language. CSV headers stay in English so they match analysis software; each file has one byte-order mark so Excel shows Arabic.
- **Checked:** the statistics against published values; the disagreement choice changes the counts (10/6/7 to 9/6/8); the files in English; the results in Arabic (right to left, no overflow).
- **Not yet built:** the network tool, and automatic classification (phase 2, planned only).

## 2026-11-14 · Analysis tools: eight changes after the desk research

Approved by the owner after `docs/RESEARCH_ANALYSIS_TOOLS.md`.

- **Network tool:** (1) import presets for 4CAT and Communalytic exports and Gephi's GEXF and GraphML, besides CSV and Excel; (2) build the network from a table of posts (author, text, date) by extracting mentions, replies and shared hashtags, for researchers who have no edge list; (3) the methods note and the standard cautions appear in the main results, not as an optional export.
- **Sentiment tool:** (4) agreement between coders (Krippendorff's alpha) is a main feature when the file has two or more label columns; (5) a view for resolving the texts coders disagreed on, with a final label to export; (6) a dialect or country column for comparisons, so Gulf Arabic is not treated as one group.
- **Order:** (7) the sentiment tool is built before the network tool: it is smaller, useful on its own, and proves the shared upload and validation parts first. (8) Phase 2 (automatic labelling) is designed around the test set: it switches on only after passing a comparison with the researcher's own human-coded sample, scored per language and dialect. Planning only; not built.
- **New stage order:** 1 shared structure (done) · accounts (done locally) · 3a sentiment upload · 3b sentiment results · 3c agreement and disagreements · 3d sentiment export · 2a to 2d network tool (now including posts-to-network) · 4 review and publish.
- **Uploaded data stays in the page's memory** and is gone on reload or close, which is what "not kept after the session" means in practice. Saving comes later, by choice.

## 2026-11-14 · Researcher accounts

- **Email and password**, built in the app with no paid service. Passwords are stored only as scrypt hashes with a random salt. A session is a random token in an httpOnly cookie (30 days); the database stores only its SHA-256. Eight failed sign-ins for one email in 15 minutes lock that email for the rest of the window. Error messages do not reveal whether an email has an account.
- **Database:** Neon Postgres (free tier) on the hosted site through `DATABASE_URL`; an embedded Postgres (PGlite, in `.data/`, not committed) on a developer's computer when `DATABASE_URL` is not set. Tables are created on first use. The Neon path is not tested until the owner adds the connection string in Vercel.
- **What is gated:** the upload, results and export steps of the analysis tools. Tool "about" pages, the homepage and the studio stay open (studio studies are still saved in the browser).
- **Not built yet:** password reset and email verification (both need an email-sending service), and moving studies and responses into the database.
- **Later stage, noted at the owner's request:** a social media reader as another data source for the analysis tools. The upload step treats a file as one source so a reader can be added. It needs the legal decision revisited first, and platform-by-platform access terms.

## 2026-11-13 · Two analysis tools: social network analysis and sentiment analysis

- **Five tools, each independent, combinable by the researcher.** Shopping village, e-commerce simulator, forms, network analysis, sentiment analysis. Every tool works on its own; a researcher may combine them (owner, 2026-11-13). This refines the earlier "one study, one link" answer: combining is optional, never required.
- **Analysis only in this release:** no data is collected from social platforms (a final legal decision for this phase). Researchers upload their own files.
- **Computation runs in the browser** (owner chose this over Python on the server): graphology for metrics and Louvain, sigma.js for display, in a web worker. The uploaded file never leaves the researcher's device. Python on the server stays a later option for networks above the browser limit. The brief asked for networkx and python-louvain; results will be tested against published values for known graphs.
- **Sign-in comes before the tools open** (owner chose to wait for accounts rather than run without sign-in). Order: shared structure, then accounts (email and password, free database the owner creates), then the network tool, then the sentiment tool.
- **Sentiment, phase 1:** aggregates and compares labels the researcher supplies; it does not classify text. Automatic classification (English model, Gulf-dialect Arabic model, human-labelled test set) is phase 2 and not built now.
- **Approved additions:** column mapping, encoding and delimiter detection, in-browser anonymising with a downloadable key, sample files and templates, exportable methods note, fixed Louvain seed with modularity, stated accuracy limits for large networks, in/out degree and strong/weak components, GEXF/GraphML export, table alternative to the graph, template-written reports (no AI), label normalising, group sizes with small-group warnings, time trend, inter-rater agreement, colour-blind-safe colours.
- **Stages, each shown before the next:** 1 shared structure; 2a network upload; 2b metrics; 2c interactive graph; 2d outputs; 3 sentiment; 4 review and publish.

## 2026-11-13 · Form builder rebuilt

- **Works like Google Forms / SharePoint Forms, looks like Tessellum.** The owner asked not to copy the layout completely. Kept: one centred column of cards edited in place, the selected card showing its controls, a floating add-toolbar, and Questions / Responses / Settings tabs. Own design: dark carbon cards, corner brackets on the selected card (from the logo), mono labels, colour only where it means something. The participant view stays the light Tessellum style (soft rounded cards, large targets, the researcher's accent).
- **One language per form**, one long page per form page; "Add page" inserts a page break. A new form starts with a title and one question, in the studio's current language.
- **In questions:** images and video on any question, on options, or as standalone items; tap an image to enlarge, video plays in place. Limits: images 10 MB, video 100 MB (browser storage).
- **Skip logic:** "show this question only if [earlier answer] is / is not [option]", and "end the study if the answer is…" for screening (recorded as screened).
- **Responses tab:** summary (bars per option, distribution and mean for scales, mean/median/range for numbers, text lists), individual responses, table, and downloads: participants.csv, events.csv, codebook.csv, labels.sps (SPSS).
- Replaced FlowEditor, QuestionEditor and DataPanel with FormEditor and ResponsesPanel.

## 2026-11-11 · How everything should work (owner's answers)

- **One study, one link.** The researcher designs a study by adding steps in any order (questions, the 3D village, the e-commerce simulator) and shares a single link.
- **Forms** follow the Google Forms / SharePoint Forms layout: a centred column of question cards edited in place, with Questions / Responses / Settings tabs. Participants see **one long page**. Each form is in **one language** (Arabic or English), not both side by side. Extras: skip logic, images and video in questions and options (seamless and easy to view), theme colour and header image. **Responses tab:** summary charts, individual responses, a table view, and CSV and SPSS downloads.
- **E-commerce simulator:** the researcher chooses a marketplace or single-brand layout. Checkout ends the task. Variable between groups: prices and offers, ads and sponsored items, ratings and reviews, product order, plus further consumer-behaviour variables (scarcity, social proof, delivery, badges, anchoring, defaults, bundles, labels).
- **3D village:** the researcher adds their own stores and products and picks the scene. Entering a store opens the product screen now; walkable 3D interiors come later as an option the researcher can choose.
- **Researcher sign-in:** email and password.
- **Assignment:** the full engine from the brief (groups, within-person factors, random mapping, Latin squares, quotas, counterbalanced order).
- **Performance fix (deployed 8324a13):** rigid follow camera, shadows that follow the participant, real-pixel resolution, one-way automatic step-down.

## 2026-11-10 · Form builder and e-commerce simulator (browser-first)

- **One study engine for both modules** (`src/lib/study`): a study is an ordered flow of blocks (welcome, consent, instructions, questions, media, online shop, end). The form builder edits the flow and the 13 question types; the e-commerce simulator is the shop block plus its own editor (store, categories, products with offers, sponsored placements, researcher-created ratings and reviews, banners).
- **Saved in the browser for now (IndexedDB)**, behind a small async repository (`repo.ts`) so a free database (Neon Postgres) can replace it without changing the screens. Until then, participant links only work in the researcher's own browser, which is fine for previews and test sessions. The studio says so on every page.
- **Participant view is light** with the researcher's accent colour; studio is dark. Both in Arabic and English. Participants choose the language when the study has both; sessions resume after a refresh; preview sessions (`?test=1`) are flagged; URL parameters (e.g. a panel ID) are stored; consent version is recorded.
- **Recorded:** answers, attention-check failures, block timings, and in the shop: page views, product clicks and views, searches, category and offer filters, sort, add/remove from basket, checkout start and completion, ad impressions, banner clicks and scroll depth. No keystrokes, mouse streams, camera or location.
- **Exports:** participants.csv (wide), events.csv (long), codebook.csv; UTF-8 with Arabic intact.
- **Starter shop** uses two Unsplash drink photos in `public/samples/` (checked: no brands). A storefront photo with real business names was rejected.
- **Homepage module cards link to their modules**; the 3D scenes are now on by default (`NEXT_PUBLIC_SCENES_LIVE=0` hides them) and their compressed files are committed.

## 2026-11-10 · Homepage (Phase 4)

- **Built from the approved B-Home mockup**, with the three modules named as the owner names them, in this order: **M-01 Shopping village** (3D, prototype), **M-02 E-commerce simulator** (in design), **M-03 Forms** (in design). Each card says what the participant does and what is recorded, so the modules read as distinct.
- **English and Arabic at `/en` and `/ar`** (next-intl; `/` redirects by browser language). The Arabic page is right to left with its own type (Noto Kufi Arabic for display, IBM Plex Sans Arabic for reading), no uppercase or wide tracking. The Arabic text needs a native speaker's review before launch.
- **No dead links:** "Sign in" and "New study" from the mockup are left out until those pages exist; the calls to action open the scene library.
- **Hero cube is live 3D** (React Three Fiber), turns with the pointer, pauses off screen, and rests still under reduced motion.
- **Not indexed by search engines** until launch (trademark check on the name is still to do).
- Prototypes (`/prototype/...`) sit outside the language routing with their own layout.

## 2026-11-10 · Three modules; the scene library

- **The platform has three modules:** (1) this 3D environment module, (2) an e-commerce simulator (a shopping website), and (3) a standard form builder. The digital settings proposed earlier (delivery app, search results, video pre-roll) belong to the e-commerce simulator, not to the scene library.
- **Eleven 3D scenes, one engine:** garden village, futuristic district, shopping mall, strip mall, souq, food court, supermarket aisle, waterfront, airport duty-free, night market, luxury boulevard (`src/components/env3d/scenes.ts`, built in `sets.tsx`). Every scene holds the same five stores, offers and products and records the same events (`enter_environment` now also records `scene=`); only the place changes. Researcher's library: `/prototype/scenes`.
- **Layout model:** each scene is a walkway along x with store units facing it, five slots per scene. Non-study fronts fill the gaps so places look occupied but cannot be entered. The participant walks within scene bounds and around blockers (benches, stalls, posts).
- **No real brands in backgrounds:** photo skies can contain real shop signs (the strip mall HDRI shows real retail brands), so a scene can rotate its sky (`hdriRotation`) to hide them behind buildings. Check every new HDRI for signage.
- **Performance budget:** simplify every model to what it looks like at walking distance (an apple 300 triangles, a basket 1,500, seating 4,000). Scenes measure about 25k–210k triangles per frame and run at 60 fps in the preview.
- **Researcher preview:** `?as=woman|man|none` skips the avatar question.

## 2026-11-10 · Village prototype: representation, movement and performance

- **"Prefer not to say" gets an abstract presence:** a brand-orange circle on the ground, with no body. A faceless mannequin was tried and rejected as dehumanising; nobody is given a body or gender they did not state. Researchers will be able to use the presence for everyone. The representation is recorded per session (`enter_environment representation=…`).
- **Controls:** tap the street to walk there, tap a shop to walk in and enter, drag anywhere to steer, or use the arrow keys. Tap and drag are told apart by distance and time; events `tap_walk` and `tap_store` are recorded.
- **Natural movement:** walking speed 1.45 m/s, matched to the Rocketbox walk cycle so feet don't slide; speed and turning ease in over about half a second; walking and standing poses blend by speed; the camera follows smoothly.
- **Performance:** Poly Haven models are simplified with glTF-Transform (`public/proto/env/models-lite`): the scene went from about a million triangles per frame to about 30,000. Lamps every 12 m; only buildings and the figure cast shadows; standard rather than physical glass materials. The 3D tree is memoised so page updates never re-render it.
- **No automatic resolution switching:** it misread throttled background tabs as slow devices and blurred the picture. Sharpness is fixed per quality setting (light 1×, high 1.5×).
- **Judge speed on a production build:** `next dev` is much slower. `node scripts/serve-prod.mjs` (or the "prod" preview) serves a production build on port 3001 beside the dev server.

## 2026-11-09 · Environments are realistic 3D, in the browser

- **Changes the brief (section 5.1):** the shopping village was specified as 2D. At the owner's request, environments are now realistic 3D scenes, built like a game. Headset VR remains out of scope.
- **Stack:** three.js with React Three Fiber and drei, inside the same Next.js app (all MIT, no subscriptions). No separate game engine.
- **Assets:** Poly Haven (CC0) for lighting, textures and props; Microsoft Rocketbox (MIT) for realistic avatars; researchers' own photos and videos for storefronts, interiors, products and ads. See `docs/ASSET_CREDITS.md`.
- **Scenes:** researchers choose a background scene (garden village, futuristic district, mall, strip mall, souq, food court, supermarket aisle, waterfront, duty-free, night market, luxury boulevard; digital: delivery app, search results, video pre-roll). One engine runs all of them; the scene changes appearance, never the experimental logic.
- **Avatars are assigned automatically** from an earlier answer by a researcher-set rule (prototype: woman → woman figure, man → man figure, prefer not to say → no figure, first-person view). The assigned avatar is recorded with the session.
- **Performance:** high and light quality modes; heavy assets (e.g. Poly Haven trees at 66–487 MB) are excluded until reduced versions exist. A non-3D fallback is still needed for low-end devices and screen-reader users.

## 2026-11-09 · Brand and design

- Name **Tessellum** (working; trademark search pending), visual direction B "Instrument": dark studio, Signal orange only for live and primary actions.
- Participant view is separate from the studio: light by default, with dark and match-device modes and an accent colour chosen by the researcher.
- Design canvas: https://claude.ai/artifact/JzuFMD7h2JiypTaxR3dqrz
