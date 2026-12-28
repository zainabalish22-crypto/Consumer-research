# Automatic tests

| Command | What it checks | Time on a laptop |
| --- | --- | --- |
| `npm test` | Rules and calculations (`unit`), and the server's own routes and the Research Agent (`server`) | about 5 seconds |
| `npm run build`, then `npm run test:browser` | A participant taking a study on a phone-sized screen, in English and Arabic (`browser`) | about 30 seconds after the build |

GitHub runs all of them on every pull request, in the check named `checks`.

- **First time only,** for the browser tests: `npx playwright install --only-shell chromium`. They test the last build, so build again after a change.
- **No real data:** the tests remove every key and database setting and use a new, empty database in a temporary folder, deleted afterwards.
- **No cost:** the Research Agent runs with the scripted stand-in for Claude.
- **Known faults:** `server/known-faults.test.ts` and `browser/known-faults.spec.ts` describe how the app should work where it does not yet. Each passes while its fault is there, and is reported once the fault is fixed; the note at the top of each file says what to do then.
- **Numbers to compare with** come from a published example or a calculation by hand, never from what the app shows today.
