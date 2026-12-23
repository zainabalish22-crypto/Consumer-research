# Intent: Research Agent analysis of real data
Author: Husain Alhubaishi. Status: draft.

## Problem
Researchers download `participants.csv` and `events.csv` and analyse them elsewhere. The analysis named in the agent's approved plan is never run, and quality checks are done by hand, if at all.

## Proposed outcome
For a study with real responses, after the researcher's permission, "Analyse results" runs quality checks (speeders, straight-lining, failed attention checks, duplicate panel IDs) and proposes exclusions for approval. It then runs the analysis named in the plan in a Python sandbox and returns tables, charts, a methods and results draft in English and Arabic as a Word file (reusing `src/lib/tools/docx.ts`), and the analysis script so anyone can rerun it.

## Affected users and systems
Researchers with live studies. The approved plan in `agent_projects`, the export code, a Claude Managed Agents session (Claude Opus 5.5 executor with Claude Fable 5.2 as advisor), the Word writer.

## Constraints
- Off by default; permission per study, worded for the consent form.
- Panel IDs and other identifiers removed before any file leaves the platform.
- The session and its files deleted once the researcher has downloaded the outputs.
- Numbers only from computed results; exclusions only with the researcher's approval.
- A cost cap per analysis.

## Open questions
- Will the ethics committee accept Managed Agents' data handling (sessions stored until deleted, not eligible for zero data retention)?
- Which tests per design: between subjects (t-test, ANOVA, chi-square), within subjects (repeated measures), mixed?
- Arabic statistical terms: which reference to follow?
