# Asdaa Lab (أصداء لاب): complete guide

The full description of Asdaa Lab: what it is, how every part works step by step, every setting, the data it produces, how privacy is handled, how it is built and hosted, and what is still to come.

- **Website:** https://www.asdaalab.com (English `/en`, Arabic `/ar`)
- **Date of this guide:** December 2026
- **Status labels:** **Live** (on the website), **Being finalised** (built and tested on the development copy, not yet published), **Planned** (agreed, not built).

---

## Contents

1. [What Asdaa Lab is](#1-what-asdaa-lab-is)
2. [Principles](#2-principles)
3. [Pages of the website](#3-pages-of-the-website)
4. [Accounts](#4-accounts)
5. [The studio: building a study](#5-the-studio-building-a-study)
6. [Forms and questions](#6-forms-and-questions)
7. [Experimental engine](#7-experimental-engine)
8. [E-commerce simulator](#8-e-commerce-simulator)
9. [3D shopping village](#9-3d-shopping-village)
10. [Publishing and running a study](#10-publishing-and-running-a-study)
11. [The participant's experience](#11-the-participants-experience)
12. [Responses and data files](#12-responses-and-data-files)
13. [Sentiment analysis tool](#13-sentiment-analysis-tool)
14. [Social network analysis tool](#14-social-network-analysis-tool)
15. [Research assistant](#15-research-assistant)
16. [Privacy, security and data protection](#16-privacy-security-and-data-protection)
17. [Technical setup](#17-technical-setup)
18. [Status and roadmap](#18-status-and-roadmap)
19. [Award entry: Asdaa Research Agent](#19-award-entry-asdaa-research-agent)
20. [A worked example](#20-a-worked-example)

---

## 1. What Asdaa Lab is

Asdaa Lab is a free, bilingual (Arabic and English) research platform for media, communication and social science researchers, many of them postgraduate students. "Asdaa" (أصداء) is Arabic for "echoes".

It brings five tools together:

| Tool | What it is for | Status |
| --- | --- | --- |
| 3D shopping village | Participants walk through a realistic place, visit stores and buy | Live (scenes and the village as a study step) |
| E-commerce simulator | A realistic online shop with a simulated checkout | Live |
| Forms | Questionnaires, consent, screening, stimuli | Live |
| Sentiment analysis | Summarise and compare labelled texts; Claude can suggest labels for the researcher to check | Live (Claude labels on the `tools-complete` branch) |
| Social network analysis | Explore who is connected to whom | Live |

A researcher can use each tool on its own, or combine the study tools (forms, e-commerce simulator, village) into **one study shared through one link**, with an **experimental engine** that assigns participants to conditions.

**Who it is for:** researchers and students who need studies in Arabic, English or both; who want to measure what people do, not only what they say; and who cannot pay for commercial survey, experiment or analysis software.

---

## 2. Principles

- **Free for researchers.** No tiers, no paywalls, no institutional licence.
- **Bilingual by design.** Every screen exists in Arabic and English; Arabic uses right-to-left layout and Arabic fonts (Noto Kufi Arabic, IBM Plex Sans Arabic).
- **Behaviour, not just opinions.** Studies record actions (walking up to a store, going in, viewing a product, adding to a basket, buying) with timings.
- **Researchers control their data.** Participant data is stored in the researcher's account, is visible only to them, and is never used for advertising. Analysis files are processed on the researcher's own device.
- **Plain language and honest limits.** Results explain how each figure was calculated; tools say what they cannot do (e.g. labels Claude suggests must be checked by the researcher on a blind sample before they are reported).
- **AI is optional and supervised.** The assistant suggests; it never changes a study on its own.

---

## 3. Pages of the website

| Address | Page | Access |
| --- | --- | --- |
| `/en`, `/ar` | Homepage: what the lab is, the five tools, principles | Everyone |
| `/about` | About Asdaa Lab | Everyone |
| `/tools` | All tools | Everyone |
| `/tools/village`, `/tools/shop`, `/tools/forms` | Each study tool: what it does, what it records, details | Everyone |
| `/tools/sentiment`, `/tools/network` | Each analysis tool: what you need, what you get, limits | Everyone |
| `/tools/<tool>/upload`, `/results`, `/export` | The analysis tools' working steps | Signed-in researchers |
| `/tools/privacy` | How to anonymise accounts before uploading | Everyone |
| `/sign-up`, `/sign-in` | Create an account, sign in | Everyone |
| `/account` | Account details; delete the account | Signed-in researchers |
| `/studio` | The researcher's studies | Signed-in researchers |
| `/studio/<id>` | One study: Questions, Design, Shop, Village, Responses, Settings | The study's owner |
| `/s/<id>` | The participant link | Participants (no account) |
| `/prototype/scenes` | The 11 village scenes as walk-through demos | Everyone |

---

## 4. Accounts

**Status: Live.** Email features work once the platform's email is switched on (see 4.3).

**Creating an account:** name (optional), email, password (at least 10 characters). No payment details are ever asked for.

**Signing in:** email and password. After 8 failed attempts for one email within 15 minutes, sign-in is paused for that email to slow down guessing.

**How passwords are kept:** only as scrypt hashes with a random salt; the password itself is never stored. A signed-in session is a random token in a secure, http-only cookie (30 days); the database stores only the token's SHA-256 hash, so a copy of the database cannot be used to sign in.

**Account page (`/account`):**
- shows the researcher's name and email, and whether the email is confirmed (with "Send the email again");
- a link to reset the password;
- **Delete my account permanently:** the researcher types their email to confirm; this deletes the account, all its studies (also for the people they were shared with), every response, and all uploaded images and videos, and signs them out. Studies shared with them stay with their owners. It cannot be undone.

### 4.1 Email confirmation and password reset

- **Confirmation:** at sign-up an email with a link is sent (single use, 7 days). Until it is clicked the studio shows a reminder with "Send the email again" (at most 3 emails an hour). Researchers can build at once; **publishing and sharing need a confirmed email**. Studies already published keep running.
- **Forgot your password?** (sign-in page, `/forgot-password`): the reply is the same whether or not the address has an account. The link (`/reset-password/<link>`) works once and lasts 1 hour; the link is used only when the new password is saved. Saving signs the account out everywhere, cancels other reset links, signs in, and also confirms the email.
- Links are random tokens; the database keeps only their SHA-256. Links in emails always use the site's own address (`SITE_URL`, else www.asdaalab.com), never one taken from the request.

### 4.2 Sharing a study

- **Share** on a study opens the sharing panel. The owner enters an email and a role: **Viewer** (sees the study and its responses, downloads data, previews, opens coding results) or **Editor** (also edits, previews, publishes, closes the study and codes answers). Only the **owner** deletes the study or responses and manages sharing. Members can leave a study.
- An address that already has an account gets access at once (and an email). Otherwise an **invitation** is sent (`/invite/<link>`, 14 days). The invited person creates an account or signs in with that same address and accepts. Accepting an emailed invitation also confirms the address; when an address is confirmed, any invitations waiting for it are accepted too.
- Shared studies appear in the studio list with "Shared by …" and the role. A viewer sees every tab with the controls switched off.
- Tables: `study_members` (study, user, role) and `study_invites` (address, role, token hash, expiry), both removed with the study.

### 4.3 Switching email on

Emails are sent from hello@asdaalab.com through **Microsoft Graph** (Microsoft is retiring password-based SMTP for Microsoft 365). Until the settings below exist, the hosted site sends nothing: confirmation is not required, "Forgot your password?" says email isn't available yet, and invitations are shown to the owner as a link to send themselves. On a developer's computer, emails are written to `outbox.log` in the local data folder.

The owner does these steps themselves (no secrets go through the assistant):
1. Create the mailbox hello@asdaalab.com in Microsoft 365.
2. In the Microsoft Entra admin centre, register an app (e.g. "Asdaa Lab mail"), add the **Application** permission **Mail.Send** for Microsoft Graph, and grant admin consent. Create a client secret and note its expiry date.
3. Recommended: limit the app to the hello@ mailbox with an Exchange Online application access policy (or RBAC for Applications), so it cannot send as anyone else.
4. In Vercel → Settings → Environment Variables (Production), add `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` and `MAIL_FROM` = hello@asdaalab.com, then redeploy.
5. Test: create an account with a new address, and use "Forgot your password?".

Existing researchers will then see the confirmation reminder once.

If the Microsoft 365 plan is managed by GoDaddy and the Entra admin centre doesn't allow app registrations or admin consent, sending through Microsoft isn't possible this way; the sending code is in one file (`mail.ts`), so a free sending service could replace it, with the owner's agreement.

---

## 5. The studio: building a study

**Status: Live.**

### 5.1 Studio home (`/studio`)

- **New form** or **New shop study** creates a study with a starter structure.
- The list of studies shows, for each: type, draft or published version, Closed (if closed), completed responses, unfinished responses, last change; buttons **Open**, **Duplicate**, **Delete**.
- **Import from this browser:** studies made before accounts existed (kept in the browser) are offered once for import into the account. Their images are uploaded on the way; they arrive as drafts to publish again.

### 5.2 A study's tabs

| Tab | What it holds |
| --- | --- |
| **Questions** | The steps of the study, in order, edited in place |
| **Design** | Factors, levels and quotas (the experimental engine) |
| **Shop** | The e-commerce simulator's content (when the study has a shop step) |
| **Village** | The 3D village's content (when the study has a village step) |
| **Responses** | Results, individual responses, table, downloads, deletion |
| **Settings** | Name, language, theme, how the study runs |

### 5.3 Steps a study can contain

| Step | Purpose |
| --- | --- |
| Welcome | Title, text, expected duration, contact |
| Consent | Consent text with agree/decline buttons and a version number (recorded) |
| Instructions | Title, text and an image |
| Questions (section / page) | Any number of questions and text, image or video items |
| Media | Images or videos to watch, with an optional minimum viewing time |
| E-commerce simulator | The online shop task |
| 3D shopping village | The village task |
| End | Thank-you text, a completion code, an optional link |

The floating toolbar adds a question, text, photo, video, a new section (page), consent, the 3D village and the shop.

### 5.4 Settings tab

- **Study name** (only the researcher sees it).
- **Language:** English or Arabic; each study is in one language (a second language is made by duplicating and translating).
- **Theme:** accent colour (swatches or any colour) and a **cover image** (صورة الغلاف) shown above the form title.
- **Running the study:** see [section 10](#10-publishing-and-running-a-study).

### 5.5 Images and videos

- Uploaded straight from the researcher's browser to the platform's media storage (Vercel Blob, Frankfurt), or pasted as a link.
- **Limits:** images up to 5 MB; videos up to 50 MB. Accepted: JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.
- The free plan stores 1 GB and serves 10 GB a month, so long videos are better as links (e.g. YouTube).

---

## 6. Forms and questions

**Status: Live.**

### 6.1 Question types (13)

Short text · long text · single choice · multiple choice · dropdown · Likert scale · semantic differential · slider · matrix (grid) · ranking · number · date · picture choice.

Plus **items without an answer:** a block of text, an image, or a video between questions.

### 6.2 Options on a question

- **Required** or optional.
- **Help text** under the question.
- **Image or video** with the question; images can be tapped to enlarge.
- **Pictures on options** (picture choice).
- **Shuffle options** for each participant.
- **Extra answer** separate from the scale: "None", "Not sure" or "Prefer not to say".
- **Scale settings:** number of points and end labels (Likert, semantic differential); minimum, maximum, step and end labels (slider); limits (number).
- **Skip logic:** show the question only when an earlier answer is (or is not) a given value.
- **Screening:** chosen answers on a single-choice or dropdown question end the study politely.
- **Attention check:** the expected answer; a different answer is flagged in the data.
- **Variable name:** the column name in the data (a warning appears if two questions share one).
- **Wording per condition:** see [section 7](#7-experimental-engine).

### 6.3 How participants see a form

One long page per section, laid out like a familiar online form: a title card with the accent bar, then a card per question, then **Continue** (or **Submit** on the last page). Required questions are marked; missing answers are pointed out before continuing. A **Clear form** button resets the page.

---

## 7. Experimental engine

**Status: Live.**

### 7.1 Design tab

- **Factors** with a name (used in the data and in texts) and **levels** (each with a label and a value used in the data).
- **Between subjects:** each participant gets one level. Several between factors are crossed (e.g. 2 × 3 = 6 groups).
- **Within subjects:** each participant sees every level, in an order taken from a **Latin square**, so each level appears equally often in each position.
- The tab shows the number of groups and a short guide.

### 7.2 Balanced assignment

When a participant starts, the server gives them the **least-filled condition**, counting completed responses plus attempts started in the last 30 minutes (so groups don't overfill while many people are mid-study). Ties are broken at random. People screened out or who decline free their place. Test sessions never count.

### 7.3 Quotas

Targets on answers to a screening question (single choice or dropdown), e.g. "Woman: 135". When a group is full, a new participant with that answer sees **"this study is full"** and is sent back through the panel's screened-out link. The quota is checked once, when that answer is stored: somebody let in is never turned away later. A place is held for 30 minutes after a participant's last save, so a group can end slightly above its target when somebody returns after a longer break. Quotas can be combined with conditions.

### 7.4 What can change per condition

- **Steps:** any step or section can be shown only to some levels (e.g. an "AI-generated" note only for the label group). The step shows a badge such as "Only for: disclosure = AI label".
- **Wording and media:** any question or text item can have different text, image or video per level ("Wording per condition").
- **Shop:** each product's price, previous price, offer and sponsored placement per level.
- **Village:** each store's offer and window advert, and each product's price, per level.
- **Order:** shuffle the questions of a section; shuffle the positions of marked sections.

### 7.5 Repeated sections (within subjects)

A section can **repeat once per level** of a within-subjects factor, in the participant's Latin-square order. Writing `{brand}` (the factor's name in braces) in its title or questions shows the level being asked about; answers are saved per level, e.g. `trust_A`, `trust_B`, `trust_C`.

### 7.6 Preview as a condition

The **Preview as** menu at the top of the study opens the participant view in a chosen combination of levels, or at random.

---

## 8. E-commerce simulator

**Status: Live.**

### 8.1 What the researcher sets (Shop tab)

- **Store:** name, currency, accent colour, optional **budget** (participants are told when the basket is over budget), product order on listing pages (**fixed** or **random** per participant).
- **Categories.**
- **Products:** name, description, category, price, previous price ("was"), offer label, photos, **sponsored** placement, star rating, reviews (author, stars, text), and price/offer/sponsored **per condition**.
- **Banners:** image, headline, placement (**hero** at the top, or **inside the listing**), optional link to a product.

### 8.2 What the participant does

Browse or **search**; filter by **category** and "on offer"; **sort** by price; open product pages with photos, details, ratings and reviews; add to the basket; change quantities; review the order; **place the order** (simulated: no payment is taken and nothing is ordered). Sponsored products are listed first and labelled.

### 8.3 What is recorded

`page_view`, `search`, `filter`, `sort`, `product_click`, `product_view`, `add_to_cart`, `remove_from_cart`, `banner_click`, `ad_impression`, `scroll_depth`, `checkout_start`, `checkout_complete`, with times; the final basket (products, quantities, prices).

---

## 9. 3D shopping village

**Status:** **Live.** The 11 scenes are also open as demos (`/prototype/scenes`).

### 9.1 Scenes (one per study)

Garden village · futuristic district · shopping mall · strip mall · souq · food court · supermarket aisle · waterfront · airport duty-free · night market · luxury boulevard. Each scene is a realistic place with **five store places** along a walkway; lighting adapts to the device so phones stay smooth.

### 9.2 What the researcher sets (Village tab)

- **Scene.**
- **How the step ends:** **one purchase** (choosing a product and confirming ends the step), **a basket and checkout**, or **a Done button** shown after a minimum time.
- **Currency.**
- **Participant's figure:** **always a light circle on the ground** (no body or gender), or **linked to a gender question** asked earlier (a chosen answer shows a woman figure, another a man figure, any other answer, including "prefer not to say", the light circle).
- **Up to five stores**, each with:
  - name; facade (white stucco, beige render, dark brick); awning, sign and sign-text colours;
  - **logo** or storefront photo (shown on the card when the participant walks up);
  - **window advert:** an image or a short video (plays muted and loops);
  - **offer** (e.g. "Buy one, get one free");
  - **products** (up to six): name, price, previous price, photo;
  - per condition: a different offer or window advert, and different product prices.
- Empty store places appear as **closed shops** (shutters, cannot be entered).

### 9.3 What the participant does

1. Reads the step's introduction and taps **Enter the village**.
2. Moves by **dragging** (walk and turn), **tapping the floor** (walk there) or the **arrow keys**.
3. Walking up to a store shows a card with its logo, name and offer, and a **Go in** button (tapping a store also walks to it).
4. Inside, a product screen shows each product's photo, price and previous price, and the store's offer.
5. Depending on the study: **Buy this** → confirm (ends the step); or **Add to bag**, then **Checkout** → review → **Place order**; or keep shopping and tap **I'm done** when it appears.

### 9.4 What is recorded

`village_enter` (scene, figure, number of stores), `approach_store`, `leave_store_area` (time near the entrance), `tap_store`, `enter_store`, `leave_store` (time inside), `product_view`, `add_to_bag`, `remove_from_bag`, `purchase` (store, product, price), `checkout` or `finish` (items, value); and the final basket.

### 9.5 Village data columns

For each store (v1 = the first store): `v1_approached` (0/1), `v1_entered` (0/1), `v1_inside_s`, `v1_near_s`, `v1_items`; plus `v_purchase_store`, `v_purchase_product`, `v_figure`. The codebook names each store.

---

## 10. Publishing and running a study

**Status: Live.**

- **Publish** locks the current draft as **version 1**. Edits continue in the draft; when the content differs from the live version, the study shows "Unpublished changes" and a **Publish changes (version 2)** button. Participants always get the newest published version; each response records the version it answered.
- **Participant link:** `https://www.asdaalab.com/en/s/<study-id>` (or `/ar/...`). For panels, add the participant's ID, e.g. `?pid={{%PROLIFIC_PID%}}`.
- **Run settings** (Settings tab, apply immediately without republishing):
  - **Taking part more than once:** once per device and once per panel ID (default), once per device, once per panel ID, or allow repeats.
  - **Panel ID name in the link:** default `pid` (Prolific uses `PROLIFIC_PID`). The ID and any other link parameters are stored once the participant agrees to take part. Until then only a one-way code of the ID is kept, to stop people taking part twice; it is never exported, and is deleted if they decline. In a study without a consent step they are stored at the start.
  - **Panel return links** for **completed**, **screened out** and **declined consent**; `{pid}` in a link is replaced by the participant's ID.
  - **Closing date:** after it, the link says the study is closed.
- **Close study / Reopen study** buttons at the top.
- **Preview** (and Preview as a condition) opens a labelled test session that never mixes with real data.

---

## 11. The participant's experience

1. Opens the link on a phone, tablet or computer. **No account.**
2. The language follows the link (`/en` or `/ar`).
3. Goes through the steps; a progress line shows "Step n of N" where helpful.
4. **Consent:** declining ends the study (and returns panel participants through the declined link).
5. **Screening / quota:** a screening answer or full quota ends the study politely (screened-out link).
6. **Condition:** assigned on the server at the start; the participant never sees which.
7. **Closing the page** and opening the link again in the same browser continues where they stopped, in the version they started; this also holds when the connection dropped just as they opened the study. Each step is stored before the next one is shown.
8. **End page:** thank-you text and completion code; panel participants are sent back automatically after a few seconds (or with a button).
9. **Messages a participant may see:** not available, not open yet, closed, already taken part, study full, connection problem, last step not saved yet (the page keeps trying), last step could not be saved (open the link again to repeat it).

---

## 12. Responses and data files

**Status: Live.**

### 12.1 Responses tab

- Counts: completed, unfinished, screened out, declined.
- **Summary:** a chart or summary per question (counts, mean, median, minimum, maximum, average rank).
- **Individual:** one response at a time, with status, start time, duration and attention flags.
- **Table:** everything in one table.
- **Include unfinished** and **include test** switches.
- **Delete one response** or **Delete all responses** (permanent, after confirmation).

### 12.2 Files

| File | Contents |
| --- | --- |
| `participants.csv` | One row per participant (see below) |
| `events.csv` | One row per recorded event: session, test flag, time in ms, event, step, and the event's details |
| `codebook.csv` | Every column with its label in English and Arabic, type and values |
| `labels.sps` | SPSS syntax: variable labels and value labels for `participants.csv` |

All files are UTF-8 with a byte-order mark, so Excel shows Arabic correctly. Text that a spreadsheet could run as a formula (it starts with `=`, `+`, `-`, a tab or a return, or is a function call starting with `@`) has an apostrophe in front; numbers, account names and ordinary posts that open with a mention do not.

### 12.3 Columns of `participants.csv`

| Column | Meaning |
| --- | --- |
| `session_id` | The participant's attempt |
| `study_version` | The published version answered |
| `test` | 1 for test sessions |
| `status` | completed, active (unfinished), screened, declined. Declined with a `consent_version` means the person agreed first and declined a later consent step; whether those answers may be used is for the study's ethics approval to say |
| `lang` | en or ar |
| `cond_<factor>` | Between-subjects level (value) |
| `order_<factor>` | Within-subjects order, e.g. `A>B>C` |
| `started_at`, `finished_at`, `duration_s` | Timing |
| `param_<name>` | Link parameters, e.g. `param_pid`; empty for people who left or declined before agreeing to take part |
| one column per question | e.g. `q1`; matrices `q5_1`, `q5_2`…; multiple choice `q3_<value>` (0/1); ranking `q4_rank_<value>`; repeated sections `trust_A`… |
| `consent_version` | Version of the consent text the participant agreed to |
| answers from earlier versions | Questions renamed or removed since keep a column under their old name; removed options and rows are added to their question; `_earlier` follows a name that is already taken |
| village columns | see [9.5](#95-village-data-columns) |
| `attention_failed` | Variables of failed attention checks |
| `basket_items`, `basket_value` | Final basket |
| `products_viewed`, `searches` | Shop behaviour |

---

## 13. Sentiment analysis tool

**Status: Live.** It **summarises and compares sentiment labels**: the researcher's own, or labels **Claude suggests and the researcher checks** on a blind random sample (on the `tools-complete` branch).

### 13.1 Steps

1. **About** (`/tools/sentiment`): what you need, what you get, limits.
2. **Upload** (signed in):
   - a CSV, TSV, TXT or Excel (.xlsx) file up to 50 MB (for a workbook, the first sheet with a table, with a sheet picker); the encoding (UTF-8, UTF-16, Windows-1256) and separator (comma, semicolon, tab) are detected; damaged rows are listed by line, not silently dropped; empty rows are skipped;
   - **match the columns:** text and label (required); optional second coder's label, account, category, language, dialect or country, date;
   - **labels** are recognised in Arabic and English words (positive/إيجابي…) or numbers from −1 to 1; unrecognised values are listed so the researcher maps them or leaves them out;
   - **anonymise:** account names and @mentions are replaced with codes (A001…; the same account always gets the same code), emails and phone numbers in the text are removed, and a private key file is saved to the researcher's device;
   - **labels from Claude** (files with text but no labels): after the researcher confirms they may send the texts to an outside service, Claude (Opus 5.5) suggests positive, neutral or negative for each text, in batches of 40, into a `claude_label` column. One run uses one of the day's Research Agent projects and labels up to 2,000 texts (`LABEL_MAX_ROWS`); with the researcher's own key it uses none and labels up to 20,000. Then **Check Claude's labels**: the researcher labels a random sample (25 to 200) without seeing Claude's labels, into `your_label`, which counts as the second coder. Agreement and the disagreements to settle follow as usual. Texts are not kept by Asdaa Lab; only counts are stored (`label_runs`);
   - a sample file and a blank template are available.
3. **Results:**
   - counts and shares of positive, neutral, negative, and **net sentiment** (−1 to +1);
   - **comparisons between groups** with a chi-square test and Cramér's V, warnings for small groups and unreliable tests;
   - **change over time** (day, week or month);
   - **coder agreement** (when a second coder's labels exist, or the blind check of Claude's labels): percent agreement, **Krippendorff's alpha** with a plain reading and **Cohen's kappa**, and a **list of disagreements** where the researcher chooses the final label (the counts update).
4. **Export:** one **Excel workbook** with everything, or separately: the final data (one row per uploaded row, with both coders' labels, the final label and its source), a summary (figures, group tables, tests), and a **method note** in plain language for a methods chapter. **Methods and results draft:** a Word file in English or Arabic (right to left), APA style: data, coding (with the agreement figures), analysis, results with χ² tests, tables, and gaps in [brackets] for what only the researcher knows.

### 13.2 Privacy

The file is read and analysed in the researcher's browser and is not uploaded; it is gone when the page is closed. The one exception is labelling with Claude, which sends the text column to Anthropic after the researcher agrees.

### 13.3 From a study's answers: the coding screen

On a study's **Responses** tab, **Analyse sentiment** (shown when the study has short- or long-answer questions) opens the coding screen (`/studio/<id>/coding`):

1. **What to code:** tick the questions; choose how many answers the second coder codes: all, or a random 50, 30, 20 or 10%. The draw is fixed per study, so it does not change as responses arrive. Only finished, real responses with some text are coded.
2. **Second coder:** "Make a private link" gives `/code/<link>`. No account is needed. The second coder sees only the answers drawn for them and their own labels: not the researcher's labels, the conditions or the participant's language. The researcher can copy the link, make a new one (the old one stops working; labels are kept) or turn it off, and sees the second coder's progress.
3. **Your coding:** one answer at a time with Positive, Neutral and Negative (keys 1, 2, 3; 0 clears; arrows move). A label moves on to the next answer not yet coded. Labels save as they are given, and failed saves are retried.
4. **See results** opens the sentiment results with both coders' labels: agreement (Krippendorff's alpha), the disagreements where the researcher chooses the final label (saved back to the study), groups by question (several questions), by condition (one question in an experiment) or by language, and the usual exports. Answers the researcher has not coded are left out.

Labels are stored with the study (tables `coding` and `coding_labels`) and are deleted with its responses, the study or the account.

### 13.4 Planned

Published accuracy of Claude's labels per language and dialect, from human-coded samples.

---

## 14. Social network analysis tool

**Status: Live.** Everything is computed in the researcher's browser; nothing is uploaded. (Anonymising, the period filter, search and community names are on the `tools-complete` branch.)

### 14.1 Upload

- Edge lists as **CSV, TSV, TXT or Excel (.xlsx)**, and **GEXF** and **GraphML** files. For an Excel workbook the first sheet with a table is read and the researcher can pick another sheet.
- **Import presets:** generic edge list, Gephi edge table, 4CAT or Communalytic export (flagged as not yet checked against real exports), and **table of posts**.
- Edge lists: choose the **source**, **target** and optional **weight** columns, and whether ties are **directed** or **undirected**.
- **Date column** (optional, edge lists and posts): year-first dates with or without a time, or Unix timestamps; 03/04/2026 is not read because it means different days in different countries.
- **Anonymise** (table files): account columns and @mentions become codes (A001…), emails and phone numbers in the text are removed, and the key file is downloaded.
- **Checks:** rows with a blank end are left out; self-loops are kept and counted; repeated ties are merged with their weights added; blank or non-numeric weights count as 1; rows with the wrong number of cells are listed by line.
- Samples: an edge list and a table of posts (invented accounts, Arabic and English).

### 14.2 Posts to network

A table with one row per post: the account, the text, and optionally the account it replied to or reposted. Accounts are compared without capitals and without the @. The researcher picks one of four networks:

| Network | Ties | Direction and weight |
| --- | --- | --- |
| Mentions | account → each @account in the text | directed; times mentioned |
| Replies and reposts | account → the account in the reply/repost column | directed; times |
| Shared hashtags | two accounts that used the same hashtag | undirected; number of shared hashtags. Hashtags used by more than 300 accounts are left out and listed |
| Accounts and hashtags | account — hashtag (two kinds of node) | undirected; number of posts |

Every account that posted is a node, even with no ties. Arabic handles and hashtags (with diacritics) are read as written; hashtags of digits only are ignored.

### 14.3 Results

- **The whole network:** nodes, ties, density, average degree, connected components and the largest one, strongly connected components and reciprocity (directed), average clustering, transitivity, diameter, average path length, number of communities and modularity.
- **Graph:** drawn on screen with a ForceAtlas2-style layout (seeded, so the same file gives the same picture). Colour = community (eight colours, then grey for smaller ones); size = degree, betweenness, closeness or PageRank (researcher's choice); labels for none or the largest 10/30/100; filter by community, minimum degree and the largest N nodes; **find an account or hashtag** (it is selected, its ties shown and the view centred on it); drag, zoom, move nodes, point at a node for its figures, select it to show its ties. **PNG and SVG** downloads on a white background with a legend.
- **Period** (files with a date column): two sliders over the days in the file; the network is rebuilt from the rows in that period so its figures can be compared with another period's.
- **Communities:** Louvain method (resolution 1, weighted, undirected view, fixed order), numbered by size, with ties inside, ties to other communities, best-connected nodes, the **top hashtags** of their accounts' posts (tables of posts), and a **name** the researcher can give each one (used in the legend and exports).
- **Measures for each node:** degree (in/out), weighted degree, betweenness, closeness, PageRank, clustering; sortable and searchable.
- Definitions follow **NetworkX** (checked against its published values for Zachary's karate club). Up to **5,000 nodes** every figure is exact; above that betweenness, diameter and average path length are estimated from 1,000 sampled nodes and closeness is not calculated, and the page says so. The work runs in a background worker so the page stays responsive.

### 14.4 Export

- **Excel workbook:** sheets `nodes` (measures, community, component), `ties` (with each end's community), `communities`, `network` (whole-network figures) and a method note (right-to-left in Arabic).
- **CSV** files for nodes and ties; a **GEXF** file for Gephi with the measures, communities, colours and layout; the graph as **PNG** or **SVG**; and the **method note** (Markdown) on its own: data, measures, results in brief and cautions.
- **Methods and results draft:** a Word file in English or Arabic, APA style: data, measures (with the four references for the methods used), results, three tables (network measures, communities, the 10 nodes with the most ties) and the graph as Figure 1.

---

## 15. Research assistant

**Status: Built; needs the platform's Anthropic API key to answer.**

- An **Ask the assistant** button in the studio and tools pages opens a side panel.
- It reads **only** the wording and structure of the study that is open (never participants' answers, never uploaded analysis files).
- **It helps to:** turn an idea into a study outline; check question wording (leading, double-barrelled, ambiguous); suggest attention and manipulation checks; translate between Arabic and English; find things on the platform.
- **Safeguards:** it does not invent references, authors or statistics; it does not claim a scale is validated; it does not promise ethical approval or statistical validity; it never changes a study itself.
- **Model:** Claude Opus 5.5 (Anthropic), short answers, with a safety fallback if a request is declined.
- **Costs and limits:** the platform's key covers **30 questions per researcher per day**; a researcher can paste **their own key**, which stays in their browser and is never stored on the server.

---

## 16. Privacy, security and data protection

- **Participant data** (answers, events, baskets) is stored in the researcher's account in the database (Frankfurt) and is visible only to the study owner. It is never sold or used for advertising.
- **Participants are anonymous** unless the study asks for identifying information or the panel passes an ID. Each attempt has a private token in the participant's browser; nobody else can write to it.
- **Analysis files** (sentiment, network) never leave the researcher's device.
- **Uploaded media** are public files with long random addresses (needed so participants can see them); do not upload private documents as media.
- **The assistant** sees only study text, never answers.
- **Deletion:** researchers can delete responses, studies or their whole account (including media) at any time.
- **Passwords** are hashed (scrypt); sessions use hashed tokens in secure cookies; sign-in is rate-limited.
- **No social media data collection:** researchers are responsible for how they obtained data and for their ethics approvals and consent.

---

## 17. Technical setup

### 17.1 Stack

Next.js 15 (React 19, TypeScript), Tailwind CSS, next-intl (Arabic/English), three.js with React Three Fiber and drei (3D), Anthropic SDK (assistant), Vercel Blob (media), Neon Postgres (production database) and PGlite (local development database).

### 17.2 Hosting

- **Code:** GitHub repository `zainabalish22-crypto/Consumer-research`; pushing to `main` deploys automatically on **Vercel** (project `consumer-research`).
- **Domain:** `asdaalab.com` (GoDaddy); `www.asdaalab.com` serves the site and the bare domain redirects to it.
- **Database:** Neon `asdaa-lab` (Frankfurt, free plan), connected through Vercel.
- **Media:** Vercel Blob store `asdaa-lab-media` (Frankfurt, public, free plan: 1 GB stored, 10 GB transferred a month).
- **Email:** Microsoft 365 plan on GoDaddy (mailbox hello@asdaalab.com to be created).

### 17.3 Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon connection (set by the Neon integration) |
| `BLOB_READ_WRITE_TOKEN` | Media uploads (set by the Blob store) |
| `ANTHROPIC_API_KEY` | The research assistant and the Research Agent (to be added) |
| `ASSISTANT_DAILY_LIMIT` | Optional; default 30 questions per researcher per day |
| `AGENT_DAILY_PROJECTS` | Optional; default 3 new agent projects per researcher per day |
| `AGENT_MAX_CALLS` | Optional; default 80 agent turns per project |
| `LABEL_MAX_ROWS` | Optional; default 2,000 texts per Claude labelling run on the site's key |
| `AGENT_FAKE` | Developer's computer only: `1` runs the agent (and sentiment labelling, with a word list) with a stand-in, no key needed |
| `NEXT_PUBLIC_SCENES_LIVE` | Set to `0` to hide the 3D scenes |

### 17.4 Database tables

`users`, `sessions` (sign-in sessions), `login_attempts`, `studies` (drafts), `study_versions` (published versions), `sessions_run` (participant attempts), `media` (uploads, for deletion), `assistant_usage` (daily limit), `agent_projects` (Research Agent projects: plan, steps, conversation), `agent_usage` (the agent's daily limit, shared with Claude labelling), `label_runs` (Claude labelling runs: counts only, never the texts).

### 17.5 Server routes

| Route | Purpose |
| --- | --- |
| `/api/studies`, `/api/studies/<id>` | List, read, save, delete studies |
| `/api/studies/<id>/publish` | Publish the next version |
| `/api/studies/<id>/sessions`, `/api/sessions/<id>` | Read and delete responses |
| `/api/run/<id>`, `/api/run/<id>/start`, `/api/run/session/<id>` | Participant: load, start, resume, save |
| `/api/media/upload`, `/api/media` | Upload permission and record |
| `/api/account` | Delete the account |
| `/api/auth/me` | Who is signed in |
| `/api/assistant` | The research assistant |
| `/api/agent`, `/api/agent/<id>` | Research Agent projects: start, read, edit the plan, advance, ask for changes, approve |
| `/api/tools/label` | Sentiment labels from Claude: start a run, then label batches of 40 |

### 17.6 Running it locally

`npm install`, then `npm run dev` (http://localhost:3000). Without `DATABASE_URL` a local database is kept in the user's application-data folder; without `BLOB_READ_WRITE_TOKEN` uploads go to a local folder. Decisions are logged in `DECISIONS.md`; agreed flows are in `docs/LAB_FLOWS.md`.

---

## 18. Status and roadmap

**Live:** homepage and About page; accounts and account deletion; studio with account storage, import, media uploads, versions, run settings and previews; forms; e-commerce simulator; experimental engine; responses and data files; email confirmation, password reset and sharing studies (sending switches on with the mail settings); sentiment analysis (including coding a study's open-ended answers with a second coder) and social network analysis (with Excel files); the 3D village as a study step and the scenes as demos.

**Built, not yet live:** the Asdaa Research Agent, stage A1 (plan and build), on the `agent-a1` branch; the completed analysis tools (sentiment: Claude labels with a blind check, Cohen's kappa; both: anonymise, Word methods-and-results drafts; network: search, largest-N filter, community names and hashtags, period) on the `tools-complete` branch, which builds on `agent-a1`. Claude features need `ANTHROPIC_API_KEY` in Vercel.

**Planned:** agent stages A2–A4; UI/UX stages (theme switch, phone layouts, guided tour first); checking the 4CAT and Communalytic imports against real export files. See `docs/LAB_FLOWS.md`.

**Needed from the owner:** create the hello@asdaalab.com mailbox and switch email on (4.3); add `ANTHROPIC_API_KEY` in Vercel.

---

## 19. Award entry: Asdaa Research Agent

For the Dubai Chamber of Digital Economy's **Create AI Agents Championship**: Community category, applying alone, materials in English, submission (prototype, pitch deck, demo video) in January 2027, final in early May 2027.

**The agent:** from a research question to a finished study.

1. **Plan:** research question, hypotheses, variables, design, measures, attention and manipulation checks, sample-size note, ethics points. *Researcher approves.*
2. **Build:** creates the study in the studio with tools (consent, screening, questions, shop or village step, conditions, end page, run settings). *Researcher approves.*
3. **Pilot:** simulated participants (clearly labelled, never mixed with real data) take the study to find broken logic, unclear wording, length and attention-check problems; the agent proposes fixes. *Researcher approves.*
4. **After real data:** checks data quality (speeders, straight-lining, failed attention checks), runs the planned analysis, and drafts the methods and results in English and Arabic using only computed numbers.

Nothing is published or excluded without the researcher's approval.

**Using it (A1):** in the studio, type the question in "What do you want to find out?" and press **Start with the agent**. The workspace shows the plan on the left and the agent's steps on the right. Edit the plan or tell the agent what to change, then **Approve the plan**. The agent builds a draft study step by step, each with a line on why. When it finishes, read the summary and the to-do list, preview it as a participant or open it in the studio, then **Approve the build** or ask for changes. The study's editor links back to its project. Each researcher can start 3 projects a day on the site's key, or more with their own key (added in the research assistant).

---

## 20. A worked example

**Question:** does an "AI-generated" label on a coffee advert change what people buy?

1. **Account:** Noor signs up and opens the studio.
2. **Build:** New form → welcome → consent → screening (18+, student; gender) → media step with the advert video → **3D village** (food court, three coffee stores) → trust questions → manipulation check → demographics → end with a completion code.
3. **Design:** factor *disclosure* (between: none / label) and factor *brand* (within: A, B, C). The disclosure note step is shown only to the label group; the advert's wording has a label version; the trust section repeats for each brand with `{brand}` in its questions. Quota: 135 women, 135 men.
4. **Village:** the target brand's store shows the AI-generated advert in its window for the label group; prices are the same for everyone; the step ends with one purchase; the figure follows the gender answer.
5. **Settings:** once per device and per panel ID; panel ID `PROLIFIC_PID`; Prolific's three return links; closing date.
6. **Preview as** each condition, then **Publish** (version 1); post the link on Prolific.
7. **Monitor** the Responses tab: completed and unfinished counts by condition and quota.
8. **Download** `participants.csv` (with `cond_disclosure`, `order_brand`, `trust_A…C`, `v1_entered…`, `v_purchase_store`), `events.csv`, the codebook and SPSS labels; analyse in SPSS or R.
9. Optionally, the open-ended comments go to the **sentiment tool** through the coding screen, for coding and comparison between conditions.
