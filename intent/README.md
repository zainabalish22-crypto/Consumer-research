# Intent

Every change starts here, as one folder: `intent/<yyyy-mm>-<slug>/`.

1. **intent.md**: what is wanted and why, in the originator's words. Anyone can write it with Claude. Zainab, as product owner, accepts it.
2. **spec.md**: requirements and design, written by Claude from the accepted intent, with areas of concern flagged. Zainab signs it off.
3. **plan.md**: the implementation plan from plan mode, checked by the `planner` subagent: files, order of work, risks, proof. Updated in the same commit whenever the work departs from it.
4. **Pull request**: the diff and its checks, reviewed against `REVIEW.md` by the `reviewer` subagent, then by Husain, who merges on GitHub after Zainab has checked the preview.

Decisions made along the way still go in `DECISIONS.md`, newest first.

## intent.md template

```
# Intent: <short name>
Author: <name>. Status: draft | accepted | closed.

## Problem
## Proposed outcome
## Affected users and systems
## Constraints
## Open questions
```
