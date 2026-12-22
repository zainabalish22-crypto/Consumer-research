# Asdaa Lab: agreed flows and build order

Agreed with the owner on 2026-11-27, question by question. This is the reference for what "functional" means; each phase is shown to the owner before the next starts.

## Researcher journey (scenario)

Noor, a master's student, studies whether an "AI-generated" label on an ad changes what people buy.

1. **Account.** Creates an account (name, email, password). Once email sending works, she confirms her email before using the studio. Can change her password, reset it by email (once sending works), and delete her account with all its studies, media and responses.
2. **Studio (signed-in only).** On first sign-in, studies found in her browser from before accounts existed are offered for import. Everything is saved to her account.
3. **New study.** Name and language(s). If the study has both Arabic and English, **the link decides the language** (one link per language).
4. **Steps, in order, one link:** welcome → consent → screening → media (ad video) → shopping village or e-commerce simulator → questions → manipulation check → demographics → end. Images and videos are **uploaded to the platform** (a link can be pasted instead). The research assistant can check wording and translate.
5. **Experiment (Design tab).** Factors and levels (e.g. Disclosure: none / label; Target brand: A / B / C); combinations built automatically; between, within and Latin-square designs. A condition can change **text and media, whole steps (show/skip), shop and village offers/prices/ads, and order**. New participants go to the condition with the **fewest completed responses**. **Quotas** on screening answers (e.g. 50% women); a full quota shows "this study is full".
6. **Settings.** Repeats: **researcher chooses per study** (once per device, once per panel ID, or allowed). Closing: **closing date** and a **manual close/reopen**. Panel return links for **completed, screened out and declined consent**, each with its code. All devices allowed. No time limit; time per step is recorded.
7. **Preview and test.** Preview any condition; test responses are flagged and kept apart.
8. **Publish.** Version 1 is locked. Edits become a new version only when published again; each response records its version. Link example: `asdaalab.com/en/s/<id>?pid={PROLIFIC_PID}`.
9. **Responses.** Completed and unfinished responses (unfinished kept, marked incomplete), counts per condition and quota, summary charts, individual responses, table. No email notifications.
10. **Download.** participants.csv (one row per person, condition and per-brand columns), events.csv, bilingual codebook, SPSS syntax; include or exclude unfinished and test responses.
11. **Delete.** One response or all responses of a study, permanently, after confirmation.
12. **Sharing.** Invite by email with view or edit rights, **built once email sending works**.

## Participant journey

Anonymous link, no account; the link can carry a panel ID. Welcome → consent (decline → "declined" return link) → screening (fail or full quota → "screened out" return link) → assigned condition → steps → end page with completion code → "completed" return link. Closing the page and reopening the link in the same browser continues where they stopped. Any device.

## Shopping village step

- Researcher picks a scene, then sets up **each store fully**: name, sign or logo image, window ad (image or video), products (photo, name, price, offer).
- Walking into a store opens a **product screen** over the scene (walkable 3D interiors later).
- The step ends by the researcher's choice: **one purchase**, **basket and checkout**, or a **Done button** after a minimum time.

## E-commerce simulator step

Marketplace or single-brand layout; checkout ends the task; prices, offers, ads, sponsored items, ratings and order can vary (earlier decision, 2026-11-11).

## Analysis tools

- **Network (first working version):** measures table, Louvain communities, interactive graph (PNG/SVG), and posts-to-network. Excel files read in the browser.
  - Phase 4 answers (owner, 2026-12-05): posts can become **all four** networks (mentions; replies/reposts; shared hashtags; accounts and hashtags), one chosen at a time. Node size: **the researcher picks** (degree, betweenness, closeness, PageRank; degree first); colour is the community. Export: **Excel workbook, CSV files, Gephi (GEXF) file and graph image** (PNG/SVG), plus the method note.
- **Sentiment:** done. Add: Excel files; and from a study's Responses, "Analyse sentiment" opens open-ended answers in a **coding screen** (first and second coder), then the usual results.
  - Phase 5 answers (owner, 2026-12-06): labels stay **positive / neutral / negative**. The second coder gets a **private coding link** (no account; can't see Coder 1's labels; the researcher can turn it off). The second coder codes **all answers or a random share the researcher sets**. Coding **saves with the study on the server** as coders go. Working defaults: the researcher is Coder 1; they pick one or more short/long-answer questions; complete responses only; the researcher settles disagreements in the existing review screen, then the usual results and exports.

## Research assistant

Your key covers **30 questions per researcher per day**; researchers can add their own key. Needs `ANTHROPIC_API_KEY` in Vercel.

## Email

Send from **hello@asdaalab.com through Microsoft 365** (owner's choice). Needs the mailbox created and SMTP sending allowed; if Microsoft blocks it, ask the owner before switching to a free sending service. Unlocks: password reset, email confirmation, study invitations.

- Phase 6 answers (owner, 2026-12-06): **build now**, before the mailbox exists; sending is switched on later by adding the mail settings in Vercel. Confirmation is **soft**: researchers can sign in and build at once, with a reminder banner; **publishing and sharing need a confirmed email**. Sharing roles: **Viewer** (sees the study and responses, downloads data) and **Editor** (also edits, previews, publishes); only the owner deletes the study or responses and manages sharing. People without an account get an **invite email**; after signing up with that email the study appears in their studio; invites expire after 14 days.
- Working defaults: until sending is on, the live site does not require confirmation (so publishing keeps working), "Forgot password" says email isn't available yet, and invites can be copied as a link by the owner; on the developer's computer emails are written to a local log. Reset links last 1 hour, confirmation links 7 days, both single-use. Studies already published keep running whatever the confirmation state.

## Asdaa Research Agent (award entry, agreed 2026-11-27)

For the Dubai Chamber of Digital Economy's **Create AI Agents Championship**: Community category, owner applying alone. Registration and all materials in **English**; submission (prototype, pitch deck, demo video) in January 2027; finalists show a fully working agent live (final early May 2027). Existing projects may enter with a new agentic feature; it must be original and protect personal data.

**What it does:** from a research question to a finished study.

1. **Start** from the studio: "Start with the agent", a full-page workspace showing the plan, every step the agent takes, and approve/change buttons. The researcher can write in Arabic or English.
2. **Plan** (approval 1): research question, hypotheses, variables, design, measures, attention and manipulation checks, sample size note, ethics points.
3. **Build** (approval 2): the agent creates the study in the studio with tools (welcome, consent, screening, questions, shop step where relevant, end page, run settings). Nothing is published without the researcher.
4. **Pilot** (approval 3): simulated participants (AI personas, e.g. 20) take the study to catch broken skip logic, confusing wording, length and attention-check problems; the agent proposes fixes. Simulated answers are test data, never mixed with real responses or reported as findings.
5. **After real data:** checks data quality (speeders, straight-lining, failed attention checks; exclusions confirmed by the researcher), runs the planned analysis, and drafts methods and results in English and Arabic using only computed numbers and no invented references.

**Build stages:** A1 workspace + plan + build (tools on the studio); A2 simulated pilot; A3 data quality, analysis and drafts; A4 application kit (English pitch deck, demo video script, written answers). The owner registers on the challenge platform themselves. **Order (owner, 2026-11-27): complete the portal (phases 2–6) first, then the award stages A1–A4.**

- A1 answers (owner, 2026-12-06): **daily cap on the owner's key** (default 3 new agent projects per researcher per day, a setting; each covers its plan, revisions and build), researchers may add their own key for more. The plan can be **edited in place or changed by asking** the agent. Projects are **saved with the account**, listed in the studio, and the built study links back to its project. The agent may build **everything the studio has** (welcome, consent, screening, all question types, attention and manipulation checks, experimental design with conditions and quotas, shop or village step when the question needs it, end page, run settings) and never publishes.
- Working defaults: the agent works by calling studio tools one at a time, each shown as a step (what it did and why); the plan and build each wait for the researcher's approval; the built study is a normal draft the researcher can open in the studio; the plan is written in the language the researcher writes in, and the study's languages are part of the plan; the workspace is English and Arabic like the rest of the site.

## Build order

1. **Run a real study end to end:** account storage (studies, versions, sessions, media in Vercel Blob), signed-in studio, browser import, publish/versions, participant runner from the server with resume, repeat rule, closing date and manual close, three return links, language by link, unfinished responses, deletion, account deletion. Correct the shop/forms page text that describes the engine as built.
2. **Experimental engine:** factors and levels, designs, condition changes, balancing, quotas.
3. **Village as a study step:** store setup, product screen, end options.
4. **Network tool** and **Excel** for both analysis tools.
5. **Sentiment from study answers** with the coding screen.
6. **Email** (after the mailbox): password reset, email confirmation, invitations and sharing.
