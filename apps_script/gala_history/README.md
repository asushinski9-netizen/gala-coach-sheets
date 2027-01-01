# Gala history endpoint (Prototype 2, Stage B)

Standalone, read-only Apps Script web app. Spec: `docs/prototype2-stage-a-spec.md`. Wired into the tool in Stage C (signed off 2026-12-24): in the tool's History card, paste this script's web app URL and token and click Load from Sheet.

## Files
- `Code.gs` - the script. `appsscript.json` - manifest. It lists BOTH `spreadsheets.readonly` and `spreadsheets`: `testRun` fails with the read-only scope alone, so the owner chose to keep the broader scope (decision 2026-12-24, see the spec). The script's code is read-only and the tests enforce that, but Google's permissions no longer do.
- `reference/apps_script_v2_2_4.gs` - read-only copy of the production dashboard script, used only by the parity tests.
- `tests/history/` - `run.js`, `fakes.js` (fake Sheet), `fixtures.js` (synthetic data). Run: `node tests/history/run.js` (add it to `npm test` when convenient). The manifest test expects both scopes.
- `tests/payload/run.js` - Stage C checks on the reply this script sends (run: `node tests/payload/run.js`, 31 checks).

## Deploy (only after Stage B review; nothing here touches the dashboard project)
1. script.google.com > New project (standalone, NOT opened from the Sheet). Paste `Code.gs`.
2. Project Settings > tick "Show appsscript.json" and paste the manifest.
3. Project Settings > Script Properties: `ACCESS_TOKEN` = a NEW random 32+ character value (never the dashboard's), `SHEET_ID` = the Sheet's id (from its URL).
4. Run `testRun` once from the editor and accept the permission prompt (it will ask for access to your spreadsheets). It logs counts only (no names or times). After any change to the manifest scopes, run `testRun` again and deploy a new version, or the change does not take effect.
5. Deploy > New deployment > Web app, Execute as Me. Who has access: "Anyone" (confirmed to match the coach-dash deployment).
6. Test: `<web app url>?token=<token>` returns JSON with `build` `gala-hist-1.0.0-b1`. Then try it in the tool: History card, Load from Sheet.

## Keeping the copies in step
Functions listed in the `Code.gs` header are verbatim copies. If the production script changes, the parity tests fail until the copy is reviewed and updated deliberately.
