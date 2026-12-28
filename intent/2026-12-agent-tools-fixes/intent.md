# Intent: fix the problems found before the Research Agent and analysis tools go live
Author: Husain Alhubaishi. Status: draft (requested by Husain on 2026-12-23; Zainab still to be told, as this changes Zainab's code).

## Problem
The review of `tools-complete` before its pull request into `main` found ten problems:

1. The agent can change the run settings of a study that is already published; they reach participants at once.
2. The agent and the studio editor overwrite each other's changes to a study.
3. Claude's labels for the first five texts stay on screen during the researcher's blind check.
4. Community names stay with the group number when the network is rebuilt, so they can end up on another group.
5. The Word drafts name a fixed Claude model, say every text was labelled when some were not, and describe the weight of some ties wrongly.
6. Arabic Word drafts may be aligned to the left.
7. The agent page asks again without a pause when a sign-in has expired.
8. The agent can build a step that no participant sees, and text missing in one of the study's languages.
9. The permission to send texts to Claude carries over to another sheet of the same file.
10. The cap on Claude labelling can be passed on the site's key.

## Proposed outcome
Each problem is fixed and tested, in English and Arabic, in one pull request into `tools-complete`.

## Affected users and systems
Researchers using the agent, the studio editor, and the sentiment and network tools; participants of published studies (problem 1).

## Constraints
No table or column is dropped or renamed. No new package. Participant answers and uploaded texts go nowhere new.

## Open questions
- Should the agent need a confirmed email, and should the site have a daily budget for all researchers together? Left for Husain and Zainab.
