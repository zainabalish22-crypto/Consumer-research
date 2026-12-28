# Intent: fix the faults the automatic tests found
Author: Husain Alhubaishi. Status: accepted (Husain, 2026-12-28: "Fix them"; for panel IDs: "do the best practice"). Zainab still to be told, as this changes Zainab's code.

## Problem
The tests of `intent/2026-12-tests-and-ci` found eleven faults (listed in its `spec.md`). The worst lose a participant's last answers while showing the completion code, turn away people who come back, or leave answers out of the export without a word. One question was left to the owners: somebody who declines consent still leaves a row with their panel ID.

## Proposed outcome
- Each of the eleven works as its test says, and the test becomes an ordinary one.
- Nothing that identifies a participant is stored before they agree to take part.
- Instructions ready for the two things only an administrator or a key holder can do: making the `checks` check compulsory, and testing with the real Claude.

## Affected users and systems
Participants of every study, in English and Arabic; researchers who export data or use panels.

## Constraints
No table or column is dropped or renamed, and no stored response is changed. No new package. People taking part while this goes live must be able to finish.
