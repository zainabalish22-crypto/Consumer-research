---
name: research-integrity
description: Asdaa Lab's rules for participant data, consent and AI. Use whenever code touches responses, sessions, exports, consent, the research assistant, the Research Agent, the analysis tools, or anything sent to a model.
---
# Research integrity

1. **Participant data and models:** answers, events and uploaded texts reach a model only after the researcher's explicit permission for that study or file (the permission box). Store counts, not texts, of what was sent (as `label_runs` does).
2. **The assistant** reads study wording and structure only, never responses or analysis files.
3. **The Research Agent** writes drafts and test sessions only. It has no tool to publish, delete, or read real responses without permission. Every action it takes is recorded in its project.
4. **Test sessions** (Preview, simulated participants) are flagged as tests and never mixed with real data in counts, quotas, assignment or exports.
5. **Access:** every study route checks the caller's role with `roleOf`; viewers read, editors change, only the owner deletes and shares.
6. **Honesty:** no invented references, authors, scales or statistics. Numbers in any write-up come from computed results. Ethics approval stays with the researcher's institution.
7. **Consent:** the consent version a participant agreed to is recorded with the response.
8. **Logs and errors:** no participant answers, tokens or keys in logs, error messages or URLs.
