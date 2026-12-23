# Intent: Fable as advisor to the Research Agent
Author: Husain Alhubaishi. Status: draft. Code owner: Zainab.

## Problem
The agent's build step runs on Claude Opus 5.5 alone. Hard designs (crossed factors, within-subjects order, quotas combined with conditions) are where a wrong early choice costs the most turns.

## Proposed outcome
Opus 5.5 stays the executor. Requests in the build step (and the planned pilot and analysis) add the advisor tool with Claude Fable 5.2 as the advisor, so Opus consults Fable at decision points: before committing to a design, when a tool error repeats, and before `finish_build`.

On the Messages API: the beta header `advisor-tool-2026-03-01` and a tool entry `{ "type": "advisor_20260301", "name": "advisor", "model": "claude-fable-5-2", "max_uses": 3 }`. On Managed Agents: `advisor` in the agent's `multiagent` block.

## Affected users and systems
`src/lib/server/agent.ts`, `src/lib/agent/fake.ts` (must ignore the advisor), the conversation stored in `agent_projects`.

## Constraints
- Pass the assistant content back unchanged, including `advisor_tool_result` blocks, on later turns.
- Advisor calls bill at Fable rates; count them in the project's cost limit.
- If the API refuses the pairing, the request runs without the advisor rather than failing.

## Open questions
- Does Zainab's API account have Fable access, and at what monthly budget?
- Should the plan step (structured output, no tools) run on Fable directly instead?
