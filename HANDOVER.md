# Gala Coach Sheets - project handover

## Published baseline and recovery

Coaches use the [live generator](https://asushinski9-netizen.github.io/gala-coach-sheets/). For local development, see the [README](README.md).

- [PR #1](https://github.com/asushinski9-netizen/gala-coach-sheets/pull/1) published the prototype on 1 January 2027 at `12a79a971134e89e920a5e266710cff760426980`. The [regression run](https://github.com/asushinski9-netizen/gala-coach-sheets/actions/runs/53143712728) and [Pages deployment](https://github.com/asushinski9-netizen/gala-coach-sheets/actions/runs/53143711060) passed. The four suites passed 252 checks (99 core, 55 matching, 67 history, 31 payload), with the accepted W3 matching limitation below.
- The release smoke check loaded the built-in synthetic history and the demo PDF, displayed 464 county standards and produced 12 recording sheets on two A4 preview pages. Live Sheet loading and a physical print were outside that check.
- At the 1 January review, GitHub reported that `main` was unprotected and had no required checks. Branch protection and the repository licence decision remain open.
- To resume work, compare current `main` with the last merged PR. For ongoing work, read the draft PR, check its branch head and open the regression run for that commit. Record the agreed scope, actual test results and outstanding manual checks in the PR. Get owner approval before merging, then check regression and Pages on the merge commit.
- For a synthetic walkthrough, use the [matching test steps](docs/matching-test-steps.md). For the separately deployed history service, use the [Apps Script guide](apps_script/gala_history/README.md).

Prototype 1, Prototype 2 stages A to D, and the matching fixes below are signed off.

## What it is
A browser tool for a swimming-club coach. Upload a gala "accepted entries" PDF -> review swimmers/events -> print A4 recording sheets (one strip per swimmer/event, in Event # order) showing the current PB, splits and county QT/CT, with blank rows to hand-write the new time and splits. Separate from the existing Coach Dashboard (https://github.com/asushinski9-netizen/coach-dash) - never modify the dashboard, its Apps Script, or the Google Sheet from this project.

## Working rules (from the owner)
- Do not implement beyond what is approved; present options, wait for a go-ahead. Small, reviewable stages.
- Historical Sheet data is read-only. Never fabricate PBs/splits. Never confuse the entry time in the PDF with a PB. Preserve course (S/L). Flag ambiguous matches; never silently attach a swimmer to another's results.
- Synthetic data only in tests/fixtures/demos. Real PDFs and real swimmer data must never be committed or put in Project knowledge.
- Coaches use GitHub Pages. For development on Windows 11 with Chrome or another development machine, run `npm start` from the repository root and open http://localhost:8080.
- Keep real PDFs, exports, backups, the private discovery brief, deployment credentials and the Sheet ID out of the repository.

## Status
Prototype 1, done and tested (99 unit checks at the time; `npm run print-check` passes on 3 demo layouts in headless Chromium; NOT yet tested on a physical printer or Chrome on Windows):
- PDF text extraction (vendored PDF.js, no CDN). Layouts, auto-detected:
  1. HY-TEK entry list (`Surname, Forename - Male - Age: 12`, `#525 Boys 9&O 200 Free 2:38.86`), single-club or multi-club (whole meet; club picker), with `Prelims` suffix, single/two-date titles, relay entries skipped per entry, stray "f" glyph repair (U+03D0).
  2. Club accepted entries (`Forename SURNAME`, `101 | Open/Male 100m IM | 1:24.65 | Session 01`) - no ages in the PDF.
- Reconciliation checks against footer/header counts (per swimmer, per club, totals). Errors are shown, never hidden.
- Natural alphanumeric Event # sort (numbers before letters, leading zeros kept, ties keep PDF order); applied in review, preview and print.
- Matching to history roster: name+gender+age(+/-1) auto-matches only when exactly one candidate; everything else needs coach confirmation (no-age layout, initial-only differences like "Alex J" vs "Alex", age mismatch, ambiguous). Bulk "Confirm N suggested matches" for single-candidate cases. Matches re-check when First day changes, keeping confirmed picks.
- Club selection for multi-club PDFs: typed club name/aliases are hints only; exact (ignoring "Swimming Club"/"SC") auto-selects, partial/abbreviation is suggested then confirmed, otherwise coach picks.
- County QT/CT from the dashboard's public `county_qt.json` (live fetch, browser cache). Age band from DOB at end of championship year; faster of the two values is QT; delta = PB minus standard (+ slower, - inside).
- Print layout: A4 portrait, zero page margins (8mm built in), strips packed strictly in Event # order by height. Strip = one table: swimmer cell (shrinks to fit), 50m-200m splits, Overall, vs QT, vs CT, feedback cell attached. 400m = full-width strip with 2 ruled feedback rows. No PB/splits row when there is no PB (strip is one row shorter). Unused split columns hatched. 800/1500m have no layout (listed in "things to check", not printed).
- Step 1 form: PDF, First day, Course up front; Gala name, Last day, Club, Aliases under "Optional details".

## Key data facts (confirmed by the owner)
- Results tab splits: columns G, I, K, M = 50, 100, 150, 200 SEGMENT times; H, J, L, N = cumulative. I/K/M are formulas, e.g. `=IF('Data Entry'!H1028>0,('Data Entry'!H1028-'Data Entry'!G1028),0)`. A formula result of 0 = not recorded.
- Hazard: if an earlier cumulative is missing but a later one exists, the formula yields a wrong segment. Built-in rule: blank (and flag) the affected cells; if complete splits do not sum to the overall time (+/-0.011s), blank them all. Never calculate or estimate splits. Assumed (unverified) that 400m continues the pattern.
- PBs come from the Sheet only (no dashboard fallback). Dashboard payload (Apps Script 2.2.4-b5) carries only {event, course, time, date} - no splits - so this tool uses its own read-only history endpoint.
- Dashboard PB rule: fastest per event|course; ties go to the first by date order. Dashboard course codes S/L.

## Prototype 2 (done)
- Standalone read-only Apps Script (`apps_script/gala_history/`), own token; spec in `docs/prototype2-stage-a-spec.md`. The tool loads from it, with a JSON file as the offline option.
- Stage D: name matching tests (`tests/matching/run.js`).
- Still unverified: that 400m split columns continue the 200m pattern.

## Open / future
- Optional: print gala name on sheets (not requested). Regional QT/CT (deliberately out of scope). Digital entry of times, PB comparison, export to results workflow (future only).
- Remembered swimmer matches between galas (future consideration).
- Test a physical printer and Windows Chrome; confirm 14mm split cells / 10.5mm rows suit handwriting (owner reported "looks good printed").

## Files
- `index.html` UI (3 screens) - `src/core.js` all logic (no DOM; also used by tests) - `tests/run.js` + `tests/synthetic_*.txt` fixtures - `mock/history.json` synthetic roster/PBs/splits - `demo/*.pdf` synthetic PDFs (generated by `tools/make_demo_pdf*.py`, needs reportlab) - `tools/serve.js` local development server - `tools/print-check.js` dev-only Chrome print check (needs `npm install`) - `vendor/` PDF.js (Apache-2.0).
- Run the same four commands as [CI](.github/workflows/regression.yml) from the repository root:

  ```sh
  npm test
  node tests/matching/run.js
  node tests/history/run.js
  node tests/payload/run.js
  ```

## Matching fixes (approved after Stage D; three stages, owner review after each)
### Stage 1, wrong matches - signed off
- W1: a record matched by two PDF swimmers is withdrawn from both ("Two swimmers match one record - choose"). This covers automatic matches and bulk-confirmable suggestions; bulk confirm also skips a record already chosen. An age-mismatch suggestion (never bulk) does not withdraw another swimmer's automatic match.
- W2: auto-match needs the same forename/surname order ("Surname, Forename" is turned round first). Otherwise confirm one by one. A Sheet name typed "DEMO ALEX" (no comma) now needs confirming.
- W3: accepted limitation (different forename/surname split still auto-matches).
- W4: conflicting initials are offered, never bulk-confirmed.
- W5: names the script reports as duplicates are never automatic or bulk. An offline JSON file without `issues` has no duplicate list.
### Stage 2, punctuation and accents - approved
- M1, M4, M5: apostrophe and hyphen variants, and "J." / "J", are treated as the same (so they can auto-match).
- M2, M3: a differing accent, or hyphen against space, is suggested and confirmed one by one, never in bulk. An exact row still wins over such a variant.
- Not covered: letters with no separable accent (e.g. ø, ł), and a missing apostrophe (ODemo / O'Demo).
### Stage 3, short forenames - signed off
- A short first forename is suggested in either direction when the rest of the name and gender match and age is within 1. Confirmed one by one: never automatic or bulk. An exact row still wins.
- Rule: prefix of 3+ letters, plus `SHORT_FORMS` in `src/core.js` (edit the list there).
- Club PDFs have no ages, so there these are suggested without an age check.

### Follow-up - signed off
- One record chosen for two swimmers (e.g. by hand) now shows a warning on the review screen and under "things to check". It does not block printing.
- Long-dash and apostrophe variants no longer trigger the "unreadable characters" warning.
- Club accepted-entries PDFs: surnames with long-dash or apostrophe variants can now be read.

## Pages smoke check

Open the [live generator](https://asushinski9-netizen.github.io/gala-coach-sheets/), load the built-in sample under **Offline option**, then process the [synthetic entries PDF](https://asushinski9-netizen.github.io/gala-coach-sheets/demo/synthetic_entries.pdf). Review matches and open **Preview sheets**. Compare the sheet count, A4 page count and event order with the published baseline above. Record the tested commit and outcome in the PR.

GitHub Pages sites on one account share browser storage with the dashboard. This tool uses its own `gala_` keys.
