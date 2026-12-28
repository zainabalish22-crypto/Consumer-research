# Fonts stored in the project: plan

**Why.** `src/app/fonts.ts` uses `next/font/google`, so every build downloads the five fonts from Google. On 2026-12-28 GitHub's build of pull request 6 failed there: Google's answer held a font address without a file ending, and Next.js 15.5 stops on that (`@next/font/dist/google/loader.js`, `/\.(woff|woff2|eot|ttf|otf)$/.exec(url)[1]`). The same code passed at about the same time in another run. A deploy of `main` can fail the same way. Husain's OK for the change: 2026-12-28 ("Store the fonts").

**Goal.** A build needs nothing from Google, and every page looks exactly as before, in English and Arabic.

## Design
- **The same files.** The 31 `.woff2` files the build uses today (about 0.6 MB: Sora, Manrope, JetBrains Mono, Noto Kufi Arabic, IBM Plex Sans Arabic, every script Google serves) go to `public/fonts/<family>-<Google's version>/<script>[-<weight>].woff2`. They are fetched once more from Google for their names and compared byte by byte with the build's. Each family has its licence, copied word for word from the `google/fonts` repository (all five are under the SIL Open Font License, which asks for the licence and copyright to go with the files).
- **The same rules.** `src/app/fonts.css` holds the 63 `@font-face` rules Google returns (family names, weights, `unicode-range`, `font-display: swap`) with our addresses, the five fallback rules Next.js computes today (Arial with adjusted size, so that text does not jump when the font arrives), and the five variables (`--font-sora` and so on) on `:root`. Nothing that uses the variables changes. `fontVars` and `className={fontVars}` on `<html>` go: the variables were on that element, and `:root` is the same element.
- **The same early loading.** Next.js preloads seven files today. `src/app/fonts.ts` imports the CSS and exports `preloadFonts()`, which both layouts call (`preload` from `react-dom`) for the same seven.
- **Caching.** Files in `public/` are asked for again at every visit. `next.config.ts` gets a header for `/fonts/:path*`: one year, immutable, as the files have today under `/_next/static`. A new version of a font gets a new folder name, so an old copy is never used by mistake; a checksum per folder in the test catches a file replaced in place.

**Not chosen:** `next/font/local`. It takes a `unicode-range` per call, not per file, so keeping every script would need 23 calls, each with its own class and its own fallback measured from a part of the font, which would change how text looks before the font arrives. Keeping only some scripts would change how a Turkish or Russian name looks today. Also not chosen: packages from npm (five new dependencies that would have to be kept up to date).

## Tests
- `tests/unit/fonts.test.ts`: every address in `fonts.css` and in `preloadFonts` is a file in `public/fonts`, every file is used, each family has its licence, no file has changed under the same address, and nothing in `src` loads a font from Google.
- By hand: a build with Google unreachable fails before and passes after; the `@font-face` rules before and after are the same except for the addresses; screenshots before and after in English and Arabic are the same.

## Risks
- A page that is open during the deploy keeps the old addresses; Vercel serves the old files to it for as long as it keeps the old deployment, as with any deploy.
- The repository grows by about 0.6 MB.

## Order of work
1. Files and licences in `public/fonts`; `src/app/fonts.css`; `src/app/fonts.ts`; both layouts (`src/app/[locale]/layout.tsx`, `src/app/prototype/layout.tsx`); `next.config.ts`.
2. `tests/unit/fonts.test.ts`.
3. Comparison before and after; all checks; `DECISIONS.md`, `docs/ASSET_CREDITS.md`; review; pull request on top of `feat/real-claude-evals`.

## Result (2026-12-28)
- Google unreachable (every request sent to a closed port): the old code stops with "Failed to fetch `Manrope` from Google Fonts"; the new code builds all 45 pages.
- The 31 files are byte for byte the ones the build used before. The 68 `@font-face` rules are the same, in the same order, except for the addresses.
- 17 pages (eight in each language, and the prototype's "not found" page) in a real browser: every full-page picture is identical byte for byte, with the same fonts loaded, the same number of font requests and the same `Cache-Control`. One difference: the "not found" page no longer fetches seven fonts it does not use.
- The test fails for each of: a file replaced in place, a missing file, a missing licence, a wrong early address, a font from Google.
- Not checked: the `Cache-Control` header on Vercel itself, because the previews are behind a sign-in.
