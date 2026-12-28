# Automatic tests

| Command | What it checks | Time on a laptop |
| --- | --- | --- |
| `npm test` | Rules and calculations (`unit`), and the server's own routes and the Research Agent (`server`) | about 5 seconds |
| `npm run build`, then `npm run test:browser` | A participant taking a study on a phone-sized screen, in English and Arabic (`browser`) | about 30 seconds after the build |

GitHub runs all of them on every pull request, in the check named `checks`.

- **First time only,** for the browser tests: `npx playwright install --only-shell chromium`. They test the last build, so build again after a change.
- **No real data:** the tests remove every key and database setting and use a new, empty database in a temporary folder, deleted afterwards.
- **No cost:** the Research Agent runs with the scripted stand-in for Claude.
- **Numbers to compare with** come from a published example or a calculation by hand, never from what the app shows today.

## Making the check compulsory

Today a pull request can be merged while `checks` is failing. A repository administrator can stop that, once this workflow is on `main`:

1. On GitHub: Settings → Rulesets (in the side bar, under "Code, planning, and automation") → New ruleset → New branch ruleset. Name it, for example, "main".
2. Enforcement status: Active. Target branches: Add a target → the default branch.
3. Tick "Require a pull request before merging" and "Require status checks to pass before merging". Under the second, add `checks`.
4. Leave the bypass list empty, so that the rule holds for everybody, and select Create.
