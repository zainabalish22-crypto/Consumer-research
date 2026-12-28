# Asdaa Lab (أصداء لاب): portal overview

Asdaa Lab is a free, bilingual (Arabic and English) research platform for media, communication and social science researchers, many of them postgraduate students. It brings five tools together in one place: a 3D shopping village, an e-commerce simulator, forms, sentiment analysis and social network analysis. A researcher can use each tool on its own or combine them in a study shared with participants through one link.

- **Website:** https://www.asdaalab.com (English at `/en`, Arabic at `/ar`)
- **Status:** December 2026. Each section is marked **Live** or **Planned**.

## Principles

- **Free for researchers.** No tiers, no paywalls, no institutional licence.
- **Bilingual.** Arabic and English throughout, with right-to-left layout for Arabic.
- **Behaviour, not just opinions.** Studies record what participants do (where they walk, what they look at, what they buy), not only what they say.
- **Researchers keep control of their data.** Participant data is never used for advertising. Analysis files are processed on the researcher's own device.
- **AI is optional.** The research assistant helps; it never changes a study on its own.

## Accounts · Live

- Researchers create an account with email and password (stored only as secure hashes) and sign in.
- The studio and the analysis tools' working steps require sign-in. The homepage, the About page and the tool pages are open to everyone.
- The account page shows the researcher's details and can **permanently delete the account** with all its studies, responses and uploaded files, after the researcher types their email to confirm.
- Accounts are stored in a database in Frankfurt (Neon, free plan).
- **Email confirmation and password reset** by email from hello@asdaalab.com. Researchers can build straight away; publishing and sharing need a confirmed email. These switch on once the mailbox is connected; until then publishing works without confirmation.
- **Sharing a study** with a supervisor or co-researcher as a **Viewer** (sees the study and responses, downloads data) or **Editor** (also edits and publishes). Only the owner deletes the study or responses and manages sharing. People without an account get an invitation (14 days) and accept after signing up with the same email.

## The studio · Live

The researcher's workspace for building and running studies.

- **Studies are saved to the account** and can be opened from any device. Studies made in a browser before accounts existed are offered once for import.
- **One study, one link:** a study is an ordered set of steps (welcome, consent, questions, media, instructions, e-commerce simulator, 3D village, end page).
- **Images and videos** are uploaded to the platform's media storage (images up to 5 MB, videos up to 50 MB) or added as a link. Long videos are better as links (e.g. YouTube) to stay within the free media allowance.
- **Publishing** locks version 1. Later edits become version 2 only when the researcher publishes them; each response records the version it answered.
- **Run settings** apply immediately, without republishing:
  - who may take part more than once (allowed, once per device, once per panel ID, or both);
  - the panel ID name in the link (e.g. `PROLIFIC_PID`);
  - return links for panels (completed, screened out, declined consent), with the participant's ID filled in;
  - a closing date, and Close / Reopen by hand.
- **Preview** any study as a participant; test sessions are labelled and kept apart from real data.

## Participants · Live

- Participants open the link on any device. **No account is needed.** The link can carry an ID from a panel such as Prolific.
- The link's language (`/en/...` or `/ar/...`) decides the study language.
- If a participant closes the page, opening the link again in the same browser continues where they stopped.
- Each step is stored before the next one is shown. Without a connection the page says so and keeps trying, so a completion code always belongs to stored answers.
- The panel's ID is stored only once the participant agrees to take part.
- Unfinished attempts are kept and marked; the researcher decides whether to use them.
- Declining consent, failing a screening question, or a full quota ends the study politely and sends panel participants back with the right return link.

## Experimental engine · Live

For experiments with several conditions.

- **Design tab:** factors and their levels.
  - *Between subjects:* each participant gets one level (e.g. Disclosure: no label / AI label).
  - *Within subjects:* each participant sees every level (e.g. Brand A, B and C), in a **Latin-square order** so each level appears equally often in each position.
- **Balanced assignment:** each new participant is placed in the condition with the fewest completed responses (counting people who started in the last 30 minutes), so groups stay even even when people drop out.
- **Quotas** on screening answers (e.g. 50% women). When a group is full, new people in it see that the study is full.
- **What can change per condition:**
  - which steps are shown (e.g. a disclosure page only for the label group);
  - the wording, image or video of any question or text item;
  - shop and village prices, offers, adverts and sponsored placements;
  - order (shuffled questions, shuffled sections).
- **Repeated sections:** a section can repeat once per level of a within-subjects factor; `{brand}` in its text shows the level being asked about, and answers are saved per level (`trust_A`, `trust_B`…).
- **Preview as** any condition before publishing.

## Tool 1: 3D shopping village · Live

**Scenes** (also open as walk-through demos): eleven realistic places: garden village, futuristic district, shopping mall, strip mall, souq, food court, supermarket aisle, waterfront, airport duty-free, night market and luxury boulevard.

**As a study step**

- The researcher picks **one scene** and sets up **up to five stores**: name, facade, colours, logo, a **window advert** (image or short muted video), an offer, and products with photos and prices. Empty store places appear as closed shops.
- Offers, window adverts and prices can differ **per condition**.
- Participants walk by dragging, tapping the floor, or the arrow keys; walking up to a store shows a card to go in; inside, a product screen shows prices and offers.
- **How the step ends** (researcher's choice): one purchase, a basket and checkout, or a "Done" button after a minimum time.
- **Participant's figure** (researcher's choice): always a light circle on the ground (no body or gender), or linked to an earlier gender question (woman → female figure, man → male figure, any other answer → the light circle).
- **Recorded:** entering the village, walking up to and away from each store (with time near it), going in and out (with time inside), product views, bag changes, purchases and checkout.
- **Data columns per store:** walked up to it, went in, seconds inside, seconds near the entrance, items bought; plus the store and product bought, and the figure shown.

## Tool 2: E-commerce simulator · Live

A realistic online shop: search, filters, sorting, product pages with photos, prices, original prices, offers, ratings and reviews; banners and sponsored products; and a simulated checkout (no payment is taken). Prices, offers and sponsored placements can differ per condition. Searches, clicks, product views, basket changes and checkout are recorded.

## Tool 3: Forms · Live

A form builder in the spirit of Google Forms, with Asdaa Lab's own design.

- **Thirteen question types:** short and long text, single and multiple choice, dropdown, Likert, semantic differential, slider, matrix, ranking, number, date and picture choice; plus text, image and video items.
- **Skip logic**, **screening** questions that end the study politely, **attention checks** that flag wrong answers, and images or video on any question or option.
- **Theme:** an accent colour and a cover image (صورة الغلاف) above the form title.
- One long page for participants; each form is in one language.

## Responses and data · Live

- **Responses tab:** summary charts per question, individual responses, and a table of everything; counts of completed, unfinished, screened-out and declined participants.
- **Downloads:**
  - a participant-level CSV (one row per participant, with condition and order columns);
  - an event log CSV;
  - a bilingual codebook (Arabic and English);
  - SPSS syntax that applies the labels.
  Arabic text is kept intact.
- The researcher can include or leave out unfinished and test responses, and **delete one response or all responses** permanently.

## Tool 4: Sentiment analysis · Live

Summarises and compares sentiment labels the researcher has already assigned. **It does not classify text automatically.**

- **Upload** a CSV or Excel file of texts with a label column (words in Arabic or English, or numbers from −1 to 1). Arabic encodings from Excel and the separator are detected automatically; damaged rows are reported, not silently dropped. Unrecognised labels are listed for the researcher to decide.
- **Anonymise accounts** by replacing names with codes; the key file stays on the researcher's device.
- **Results:** the distribution and net sentiment; comparisons between groups (account, category, language, dialect) with a chi-square test and Cramér's V, with warnings for small groups; change over time.
- **Two coders:** percent agreement and Krippendorff's alpha, and a list of disagreements where the researcher chooses the final label.
- **Export:** one Excel workbook, or separately the final data, a summary with the tests, and a plain-language method note for a methods chapter.
- Files are analysed on the researcher's device and never uploaded.
- **From a study:** "Analyse sentiment" on a study's Responses tab opens a coding screen. The researcher codes each open-ended answer; a second coder codes all or a random share of them through a private link, without an account and without seeing the researcher's labels. Labels save with the study, then the usual results, agreement and exports follow.
- **Planned:** automatic classification, only after testing against human-coded samples.

## Tool 5: Social network analysis · Live

- **Upload** an edge list (CSV, TSV, Excel, GEXF or GraphML), with import presets, directed or undirected ties, and data checks (blank ends, self-loops, repeated ties merged with their weights added, non-numeric weights).
- **Or build the network from a table of posts:** mentions, replies and reposts, shared hashtags, or accounts and their hashtags.
- **Results:** whole-network figures (density, components, clustering, diameter, path length, reciprocity), communities by the Louvain method with modularity, and each node's degree, betweenness, closeness, PageRank and clustering, following NetworkX definitions. Exact up to 5,000 nodes; larger networks get sampled estimates, clearly marked.
- **Interactive graph** coloured by community, sized by the measure the researcher picks, with filters, and PNG and SVG downloads.
- **Export:** an Excel workbook, CSV files, a Gephi (GEXF) file and a plain-language method note.
- Everything is computed on the researcher's device.

## Research assistant · Built (needs activation)

A panel in the studio and tools pages. It reads only the wording and structure of the study that is open (never participants' answers) and helps turn an idea into a study outline, check question wording, suggest attention and manipulation checks, translate between Arabic and English, and find things on the platform. It does not invent references or claim scales are validated, and it never changes a study itself. It runs on Anthropic's Claude and needs the platform's API key (30 questions per researcher per day); researchers can add their own key instead.

## Privacy and data protection

- Participant data is stored in the researcher's account, visible only to them and the people they share a study with, and never used for advertising.
- Analysis files (sentiment, network) are processed on the researcher's device and not uploaded.
- The platform does not collect data from social media platforms; researchers are responsible for how they obtained their data and for their ethics approvals.
- The assistant never reads participants' answers.
- Researchers can delete responses, studies, or their whole account at any time.

## Still to come

1. The **Asdaa Research Agent** for the Dubai Chamber *Create AI Agents* challenge: from a research question to a planned, built and piloted study, then data-quality checks, analysis and draft methods and results, with the researcher approving each step.
