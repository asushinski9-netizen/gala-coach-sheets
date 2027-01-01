# Prototype 2, Stage A: read-only history endpoint (spec)

Status: **approved 2026-12-18**. Stage B built and proved. Stage C built and signed off 2026-12-24. Section 2 and 3 amended 2026-12-24 for the manifest scope. Next: Stage D (needs go-ahead).

## 1. Purpose

A standalone Google Apps Script web app that returns each swimmer's current PB per event and course, together with the splits from that same Sheet row. It never writes, matches, calculates or caches. It reads live on every call and keeps nothing.

It is separate from the Coach Dashboard script. The production script, its deployment and its `SCRIPT_BUILD` are not touched.

## 2. Decisions log

| Decision | Outcome | Reason |
|---|---|---|
| Script type | Standalone, `SpreadsheetApp.openById(SHEET_ID)` | The Sheet offers one bound project (the dashboard's). Reusing it would mean editing production. |
| Scope | **Exception, owner decision 2026-12-24:** `appsscript.json` lists `spreadsheets.readonly` AND `spreadsheets` | Originally read-only scope only (the script physically could not write). `testRun` fails with the read-only scope alone and the owner chose to keep the broader one. The no-write guarantee now rests on the script's code and tests (fake Sheet throws on any write; source scan), not on Google's permissions. |
| Transport | `GET ?token=`, same as the dashboard | Proven with the existing deployment; the dashboard already sends DOBs this way. POST is unverified here. |
| Token | New, separate, 32+ random characters | Never reuse the dashboard token. |
| Data source | Results + Basic Data tabs only | The dashboard reads Results only. Overall time = the cumulative column at the event's distance. (Data Entry is not used.) |
| Roster | All squads, including Former Swimmers | They can match PDF names and have real PBs. |
| Duplicate names | Both swimmers excluded and listed in `issues` (section 9) | Never merge two people silently. |
| Caching | None in the script; roster held in browser memory only | Real swimmer data, including DOBs. |

## 3. Setup and security

- Script Properties (Project Settings, not source): `ACCESS_TOKEN`, `SHEET_ID`.
- Manifest scopes: `https://www.googleapis.com/auth/spreadsheets.readonly` and `https://www.googleapis.com/auth/spreadsheets` (broader scope kept by owner decision 2026-12-24; see the Scope row in section 2). The manifest test must expect both. Any change to `Code.gs` needs review for write calls.
- Deployment: Execute as Me. Access setting to match the dashboard's live deployment. The dashboard calls with `credentials: 'omit'`, so it is probably "Anyone", which makes the token the only gate. **Check the dashboard's Manage deployments page before deploying this script.**
- Errors use the dashboard's `{ error: true, message }` shape ("Unauthorised", "property not set"). The token is never logged.
- Same-origin note: on GitHub Pages this tool and the dashboard share an origin, so they share localStorage. This tool uses only `gala_` keys and never reads `coach_` keys.

## 4. Request

`GET <web app url>?token=<token>` (no other parameters).

## 5. Response

```json
{
  "version": "1.0",
  "build": "gala-hist-1.0.0-b1",
  "generated": "2026-01-01T00:00:00.000Z",
  "count": 1,
  "swimmers": [{
    "name": "Alex Demo", "dob": "2014-03-02", "gender": "Boys",
    "pbs": {
      "200 Free|S": {
        "time": "2:38.86", "date": "2026-05-10",
        "segments":   [37.05, 41.52, 41.58, 38.71],
        "cumulative": [37.05, 78.57, 120.15, 158.86]
      }
    }
  }],
  "stats": { },
  "issues": [ ]
}
```

Same shape as `mock/history.json`, plus `version`, `build`, `generated`, `stats` and `issues`. Nothing else leaves the Sheet: no squad, no SE #, no Sheet row numbers. Skipped rows are reported by record number, reason and short detail only.

## 6. Source mapping

**Basic Data** (data from the third row down): A name (`SURNAME, FORENAME`, converted with the dashboard's `formatName`), B sex (M/F), C DOB (dd/mm/yyyy). Rows without name, gender or DOB are skipped (this also drops the `-` placeholder row).

**Results** (header in row 1): A record number, B name, C sex (unused), D event, E date, F course (`SC`/`LC` mapped to S/L).

- Event codes `FS`, `BK`, `BRST`, `FLY`, `IM` map through the dashboard's `EVENT_MAP`.
- Segments: G, I, K, M, O, Q, S, U (50m to 400m).
- Cumulatives: H, J, L, N, P, R, T, V. Overall time = the cumulative at the event's own distance (the dashboard's `getFinalCumColIndex`).
- Results cumulatives arrive as text (`01:27.38`) and are parsed with `parseTimeStr`.

## 7. Row rules (reused from the dashboard)

- A yellow fill on the name cell (`DQ_HEX_COLORS`) means DQ: row skipped.
- Blank rows, and rows with an unknown event, unknown course or unreadable time, are skipped and counted. The first 20 that may be real swims are listed in `issues`.
- Results names not found in Basic Data are counted (`unknownSwimmer`).
- Undated swims remain eligible, as in the dashboard.

## 8. PB selection

For each swimmer, event and course: sort all valid swims by date, then record number (the dashboard's `compareEntries`). Take the fastest; **only a strictly faster time replaces the current best, so the earlier swim wins a tie** (the dashboard's `getCurrentPbMap`). A heat and a final on the same day both compete.

Known difference: the dashboard's PBs come from merged data (Sheet plus manual or SE-imported results). This endpoint is Sheet-only, so the two can disagree if a PB exists only in the dashboard.

## 9. Splits

- Taken from the winning row only, so they always belong to the PB.
- Sent as raw numbers; 0 or blank means not recorded. The script does no blanking and no arithmetic.
- The browser's tested `buildSheet` remains the single place that blanks wrong segments (an earlier cumulative missing but a later one present) or segments that do not sum to the overall time.
- 800m and 1500m: time and date only (no sheet layout exists).

## 10. Duplicate names

If two Basic Data rows have identical name text, Results rows cannot be told apart. **Both swimmers are left out of the payload** and named in `issues`. Nothing is merged silently.

## 11. Performance

The dashboard's read pattern: 250-row chunks, stop after two consecutive blank chunks, backgrounds read for the name column only. Expected cost is similar to a dashboard sync, well inside the 90-second client timeout.

## 12. Stage B test plan (fake Sheet)

- **Auth:** correct, wrong and missing token; property not set.
- **Roster:** Basic Data skips and the placeholder row; duplicate names (section 10).
- **Result rows:** DQ rows, filler rows, unknown swimmer, SC and LC kept apart.
- **PB selection:** tie goes to the earlier swim; heat plus final on one day; undated swims.
- **Splits:** a synthetic copy of the real "blank 50 split, whole time in the 100 column" case, passed through raw; 400m columns; 800m with no splits; formula zeros.
- **Safety:** any write call on the fake Sheet fails the test; payload contains no squad or SE #.
- **Parity:** the production `parseResultRow`, `formatName` and `parseBasicDataRow` and this script's copies give identical output on the same rows (guards against drift between the copies).
- Synthetic data only. No real names, times or DOBs in fixtures.

## 13. Stage C preview (not yet approved)

- URL and token stored under `gala_` localStorage keys, entered in a password field with show/hide (as in the dashboard).
- "Load from Sheet" uses a copy of the dashboard's `fetchWithRetry` (retries 404 and 5xx, 90 s timeout, 3 attempts) and `describeSyncError`.
- Payload validated before use; roster kept in memory only; build and generated time displayed; `issues` shown as warnings.
- A failure never falls back silently to sample data. The JSON file loader stays as an offline option.

## 14. Open items

1. Check the dashboard deployment's access setting (affects section 3 only).
2. Stage B and Stage C each need explicit approval before work starts.
