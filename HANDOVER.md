# Gala Coach Sheets - project handover

Read this first in a new session. Prototype 1 (local, sample data) and Prototype 2 stages A to D (live Google Sheet data, name matching) are signed off, as are matching fix stages 1 to 3. The follow-up fixes (end of this file) are signed off. Next: publish to a public repo (see Publishing). No further stage is agreed.

## What it is
A browser tool for a swimming-club coach. Upload a gala "accepted entries" PDF -> review swimmers/events -> print A4 recording sheets (one strip per swimmer/event, in Event # order) showing the current PB, splits and county QT/CT, with blank rows to hand-write the new time and splits. Separate from the existing Coach Dashboard (https://github.com/asushinski9-netizen/coach-dash) - never modify the dashboard, its Apps Script, or the Google Sheet from this project.

## Working rules (from the owner)
- Do not implement beyond what is approved; present options, wait for a go-ahead. Small, reviewable stages.
- Historical Sheet data is read-only. Never fabricate PBs/splits. Never confuse the entry time in the PDF with a PB. Preserve course (S/L). Flag ambiguous matches; never silently attach a swimmer to another's results.
- Synthetic data only in tests/fixtures/demos. Real PDFs and real swimmer data must never be committed or put in Project knowledge.
- Local prototype first; if it proves useful, publish later as a standalone repo `gala-coach-sheets` on GitHub Pages with its own CI and branch protection (mirror the dashboard's protocol).
- Target: Windows 11 + Chrome. `start.bat` runs it (Node optional; falls back to PowerShell server - the PowerShell server is untested).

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
- PBs come from the Sheet only (no dashboard fallback). Dashboard payload (Apps Script 2.2.4-b5) carries only {event, course, time, date} - no splits - so a new read-only endpoint is needed.
- Dashboard PB rule: fastest per event|course; ties go to the first by date order. Dashboard course codes S/L.

## Prototype 2 (done)
- Standalone read-only Apps Script (`apps_script/gala_history/`), own token; spec in `docs/prototype2-stage-a-spec.md`. The tool loads from it, with a JSON file as the offline option.
- Stage D: name matching tests (`tests/matching/run.js`).
- Still unverified: that 400m split columns continue the 200m pattern.

## Open / future
- Optional: print gala name on sheets (not requested). Regional QT/CT (deliberately out of scope). Digital entry of times, PB comparison, export to results workflow (future only).
- Remembered swimmer matches between galas (future consideration).
- Publish as standalone GitHub repo (name proposed: `gala-coach-sheets`), CI, branch protection, Pages.
- Test a physical printer and Windows Chrome; confirm 14mm split cells / 10.5mm rows suit handwriting (owner reported "looks good printed").

## Files
- `index.html` UI (3 screens) - `src/core.js` all logic (no DOM; also used by tests) - `tests/run.js` + `tests/synthetic_*.txt` fixtures - `mock/history.json` synthetic roster/PBs/splits - `demo/*.pdf` synthetic PDFs (generated by `tools/make_demo_pdf*.py`, needs reportlab) - `tools/serve.js|serve.ps1` static servers - `tools/print-check.js` dev-only Chrome print check (needs `npm install`) - `vendor/` PDF.js (Apache-2.0).
- Run: `start.bat` (or `node tools/serve.js`) -> http://localhost:8080. Tests: `npm test`.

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

## Publishing (public repo `gala-coach-sheets`)
### Add from the working folder
These were not in the packaged ZIP: `tests/run.js`, `tests/history/`, `tests/payload/`, `package.json`, `start.bat`, `vendor/` (keep its PDF.js licence), `tools/`, `demo/`, `mock/history.json`. The site does not read PDFs without `vendor/`.

### Before the first commit
- Start a fresh repository: do not reuse history that may have held real data.
- Check `demo/`, `mock/history.json` and `tests/` hold made-up data only. Check in particular the names in `tests/synthetic_multiclub_lines.txt` and `tests/run.js`; change fixture and test together.
- Leave out the discovery brief (it quotes a swimmer's name and times) and any real PDF, export or backup.
- No token, web app URL or Sheet id in any file. The coach types the URL and token into the page.
- Decide on a licence (with none, others have no right to reuse the code).

### Deploy
1. Copy this package over a copy of the working folder, then run `npm test` and `node tests/matching/run.js`, `tests/history/run.js`, `tests/payload/run.js`.
2. Create the public repo, commit, check `git status` and the file list, push.
3. Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
4. Open the Pages URL, load `test-kit/test_history.json`, process `test-kit/test_ages.pdf`, then try Load from Sheet.
5. Protect `main` and require the tests to pass (CI workflow not yet written).

GitHub Pages sites on one account share browser storage with the dashboard; this tool uses only `gala_` keys. Redeploying the history script is not needed for these changes.
