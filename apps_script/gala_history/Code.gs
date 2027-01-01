// ============================================================
// Gala Coach Sheets - read-only history endpoint
// Build: gala-hist-1.0.0-b1   (payload version 1.0)
//
// Standalone web app. Returns each swimmer's current PB per event+course, with the splits from
// the SAME Sheet row as that PB. It never writes, matches, calculates or caches.
// Spec: docs/prototype2-stage-a-spec.md
//
// READ-ONLY IN CODE, NOT BY PERMISSION
//   - appsscript.json requests spreadsheets.readonly AND spreadsheets (testRun fails without the second),
//     so Google would allow writes. Review every change to this file for write calls.
//   - This file contains no write calls (a test scans the source for them).
//   - Squad and SE # are never read (Basic Data is read from columns A:C only).
//
// VERBATIM COPIES from the Coach Dashboard script (apps_script_v2_2_4.gs, build 2.2.4-b5):
//   safeCompare, parseTimeStr, secsToTimeStr, getFinalCumColIndex, getTz, fmtDate, formatName,
//   toTitleCase, mapGender, formatDob, parseRecNo, describeTimeProblem, parseResultRow,
//   compareEntries, plus EVENT_MAP, DQ_HEX_COLORS and the column constants.
//   Do NOT edit these here. tests/history/run.js compares their source text with the production
//   script, so any drift (in either file) fails the tests.
// Deliberately DIFFERENT from production (and tested as such):
//   parseBasicDataRow (no squad / SE #), addResultEntry (also keeps the row's splits),
//   buildHistoryPayload / selectPbs / extractSplits (new).
//
// SETUP: see apps_script/gala_history/README.md
// ============================================================

const SCRIPT_BUILD    = 'gala-hist-1.0.0-b1';
const PAYLOAD_VERSION = '1.0';

// Reading the Results tab: same chunked read as the dashboard (every read costs ~1.7 ms per row and
// the Sheet has ~3,000 formula rows below the real data, so read forward and stop after blank chunks).
const CHUNK_ROWS       = 250;
const MAX_BLANK_CHUNKS = 2;
const MAX_SKIP_ISSUES  = 20;   // skipped rows that may be real swims, listed in `issues`

const TAB_BASIC       = 'Basic Data';
const TAB_RESULTS     = 'Results';
const DATA_START_ROW  = 2;
const BASIC_START_ROW = 2;

// DQ: direct hex colour matching against known Google Sheets yellow fills
const DQ_HEX_COLORS = ['#ffff00', '#fff2cc', '#ffe599', '#ffd966'];

const EVENT_MAP = {
  '50 FS': '50 Free', '100 FS': '100 Free', '200 FS': '200 Free', '400 FS': '400 Free', '800 FS': '800 Free', '1500 FS': '1500 Free',
  '50 BK': '50 Back', '100 BK': '100 Back', '200 BK': '200 Back',
  '50 BRST': '50 Breast', '100 BRST': '100 Breast', '200 BRST': '200 Breast',
  '50 FLY': '50 Fly', '100 FLY': '100 Fly', '200 FLY': '200 Fly',
  '100 IM': '100 IM', '200 IM': '200 IM', '400 IM': '400 IM'
};

// "Results" tab column indices (0-based).
const RESULT_COL_RECORD = 0; // A - record number
const RESULT_COL_NAME   = 1; // B - "Lastname, Firstname"
const RESULT_COL_GENDER = 2; // C - M/F flag (not used: Basic Data already holds gender)
const RESULT_COL_EVENT  = 3; // D - e.g. "100 FS"
const RESULT_COL_DATE   = 4; // E - date
const RESULT_COL_COURSE = 5; // F - SC / LC

// "Basic Data" tab column indices (0-based). Only A:C are ever read.
const BASIC_COL_NAME   = 0; // A - Swimmer Full Name
const BASIC_COL_GENDER = 1; // B - M/F
const BASIC_COL_DOB    = 2; // C - DD/MM/YYYY

// Splits exist for 50m..400m (8 segment/cumulative column pairs). 800m / 1500m: time and date only.
const MAX_SPLIT_PAIRS = 8;

// ------------------------------------------------------------
// Web app entry point
// ------------------------------------------------------------
function doGet(e) {
  try {
    const props         = PropertiesService.getScriptProperties();
    const expectedToken = props.getProperty('ACCESS_TOKEN');
    const clientToken   = e && e.parameter && e.parameter.token;

    if (!expectedToken) {
      return jsonOut({ error: true, message: 'ACCESS_TOKEN script property not set. See setup instructions.' });
    }
    if (!safeCompare(clientToken, expectedToken)) {
      console.warn('Unauthorised history request at ' + new Date().toISOString());   // never log the token
      return jsonOut({ error: true, message: 'Unauthorised.' });
    }
    const sheetId = props.getProperty('SHEET_ID');
    if (!sheetId) {
      return jsonOut({ error: true, message: 'SHEET_ID script property not set. See setup instructions.' });
    }
    return jsonOut(buildHistoryPayload(SpreadsheetApp.openById(sheetId)));
  } catch (err) {
    console.error('doGet error:', err.message);
    return jsonOut({ error: true, message: err.message });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------
// VERBATIM from the dashboard script (see header). Do not edit.
// ------------------------------------------------------------
function getFinalCumColIndex(eventName) {
  const distMatch = eventName.match(/^(\d+)/);
  if (!distMatch) return -1;
  const dist = parseInt(distMatch[1]);
  return 6 + ((dist / 50) * 2) - 1;
}

// The spreadsheet's timezone is a service call. fmtDate runs once per Results row, so asking every
// time cost one call per row (~800); it is now fetched once per payload.
let _tzCache = null;
function getTz(ss) {
  if (_tzCache === null) _tzCache = ss.getSpreadsheetTimeZone();
  return _tzCache;
}

function fmtDate(val, ss) {
  if (!val || !(val instanceof Date)) return '';
  try {
    return Utilities.formatDate(val, getTz(ss), "yyyy-MM-dd");
  } catch(e) {
    return '';
  }
}

function secsToTimeStr(totalSecs) {
  if (!totalSecs || isNaN(totalSecs) || totalSecs <= 0) return null;
  const mins = Math.floor(totalSecs / 60);
  const secs = (totalSecs - mins * 60).toFixed(2);
  const secsPadded = parseFloat(secs) < 10 ? '0' + secs : secs;
  return mins > 0 ? `${mins}:${secsPadded}` : secs;
}

function formatName(sheetName) {
  if (!sheetName) return '';
  const parts = sheetName.split(',');
  if (parts.length < 2) return toTitleCase(sheetName.trim());
  return `${toTitleCase(parts[1].trim())} ${toTitleCase(parts[0].trim())}`;
}

function toTitleCase(str) {
  return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function mapGender(raw) {
  const v = String(raw || '').trim().toUpperCase();
  return v === 'M' ? 'Boys' : v === 'F' ? 'Girls' : null;
}

function formatDob(val, ss) {
  if (!val) return '';
  if (val instanceof Date) return fmtDate(val, ss);
  const parts = String(val).trim().split('/');
  if (parts.length === 3) {
    return `${parts[2].padStart(4,'0')}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}`;
  }
  return '';
}

function parseRecNo(v) {
  const n = parseInt(String(v === undefined || v === null ? '' : v).replace(/[^0-9]/g, ''), 10);
  return isFinite(n) ? n : null;
}

// Plain-English reason a row's final time could not be used. A cumulative time sitting in an earlier
// column (e.g. the 200's time typed into the 150 column) is the commonest data-entry slip, so say so.
function describeTimeProblem(row, finalColIdx) {
  const txt = v => (v === undefined || v === null) ? '' : String(v).trim();
  const empty = t => t === '' || t === '0' || t === '00:00.00';
  const cell = txt(row[finalColIdx]);
  if (empty(cell)) {
    for (let idx = finalColIdx - 2; idx >= 7; idx -= 2) {
      const t = txt(row[idx]);
      if (!empty(t)) return 'the final time cell is empty, but a time (' + t + ') is in the ' + (((idx + 1 - 6) / 2) * 50) + ' column - probably entered in the wrong column';
    }
    return 'the final time cell is empty';
  }
  return 'the time cell shows "' + cell.slice(0, 20) + '" which cannot be read as a time';
}

// Pure Results-row -> swim mapper. Returns { skip: 'reason' } for a row that must not become a
// swim, otherwise { rawName, event, course, timeSec, date, rec, row }.
//   background - the cell background colour of the NAME cell (the DQ marker), e.g. '#ffff00'
//   sheetRow   - the row's 1-based number in the Sheet (fallback ordering/label when there is no
//                record number)
// A row with no usable Date value is NOT skipped: it comes back with date '' (see addResultEntry).
function parseResultRow(row, background, ss, sheetRow) {
  if (DQ_HEX_COLORS.includes(String(background || '').toLowerCase())) return { skip: 'dq' };

  const rawName  = String(row[RESULT_COL_NAME]  || '').trim();
  const rawEvent = String(row[RESULT_COL_EVENT] || '').trim();
  if (!rawName || !rawEvent) return { skip: 'blank' };

  const event = EVENT_MAP[rawEvent];
  if (!event) return { skip: 'event', detail: rawEvent };

  const rawCourse = String(row[RESULT_COL_COURSE] || '').trim();
  const course = rawCourse === 'SC' ? 'S' : rawCourse === 'LC' ? 'L' : null;
  if (!course) return { skip: 'course', detail: rawCourse };

  const finalColIdx = getFinalCumColIndex(event);
  if (finalColIdx < 0 || finalColIdx >= row.length) return { skip: 'columns' };

  // Force string conversion to protect parseTimeStr from primitive numbers; round to 2dp so
  // "same time" comparisons are exact.
  const timeSec = Math.round(parseTimeStr(String(row[finalColIdx] || '')) * 100) / 100;
  if (!timeSec || timeSec <= 0) return { skip: 'time', detail: describeTimeProblem(row, finalColIdx) };

  return {
    rawName, event, course, timeSec,
    date: fmtDate(row[RESULT_COL_DATE], ss),
    rec: parseRecNo(row[RESULT_COL_RECORD]),
    row: sheetRow,
  };
}

// Chronological order; within a day by record number (or Sheet row when there is none).
function compareEntries(a, b) {
  const da = a.date || '', db = b.date || '';
  if (da !== db) return da < db ? -1 : 1;
  const oa = a.rec != null ? a.rec : (a.row || 0), ob = b.rec != null ? b.rec : (b.row || 0);
  return oa - ob;
}

function parseTimeStr(str) {
  if (!str || str === '00:00.00' || str === '0') return 0;
  str = str.trim();
  const parts = str.split(':');
  if (parts.length === 2) {
    return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
  }
  return parseFloat(parts[0]);
}

// Constant-time-ish string comparison for the token check in doGet() (v2.2.2).
function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// ------------------------------------------------------------
// DIFFERENT from production (tested): roster row, swim collapsing, splits, PB selection, payload
// ------------------------------------------------------------

// Basic Data row -> { rawName, name, gender, dob } or null. Production also returns squad and SE #;
// this script never reads those columns.
function parseBasicDataRow(row, ss) {
  const rawName = String(row[BASIC_COL_NAME] || '').trim();
  if (!rawName) return null;

  const gender = mapGender(row[BASIC_COL_GENDER]);
  const dob    = formatDob(row[BASIC_COL_DOB], ss);
  const name   = formatName(rawName);

  if (!name || !gender || !dob) return null;

  return { rawName, name, gender, dob };
}

// A cell as seconds: numbers as-is, text such as "01:27.38" parsed. Anything unreadable, zero or
// negative = 0 = "not recorded". Rounded to 2dp (Sheet formulas leave float noise such as 41.519999999999996).
function cellSeconds(v) {
  const s = (typeof v === 'number') ? v : parseTimeStr(String(v === undefined || v === null ? '' : v));
  return (isFinite(s) && s > 0) ? Math.round(s * 100) / 100 : 0;
}

// The row's splits, exactly as stored: segments (G, I, K, ...) and cumulatives (H, J, L, ...) for the
// event's own number of 50m legs. No blanking, no arithmetic, no estimating - the browser's tested
// buildSheet is the one place that decides what to do with a gap. 800m/1500m: none.
function extractSplits(row, event) {
  const dist = parseInt(event.match(/^(\d+)/)[1], 10), n = dist / 50;
  if (n > MAX_SPLIT_PAIRS) return { segments: [], cumulative: [] };
  const segments = [], cumulative = [];
  for (let i = 0; i < n; i++) {
    segments.push(cellSeconds(row[6 + 2 * i]));
    cumulative.push(cellSeconds(row[7 + 2 * i]));
  }
  return { segments, cumulative };
}

// Adds one swim to a swimmer's swims map (keyed so that duplicates collapse). Same rules as the
// production addResultEntry; the only change is that the entry also carries the row's splits.
//   Dated swim: key = event|course|date|time. Same-day swims with different times are separate
//     entries (heat + final); the same time twice on one day is the same swim entered twice
//     (the earlier-read row is kept).
//   Undated swim: key = event|course. Only the fastest is kept (no date to tell swims apart).
// Returns 'added' | 'duplicate' | 'undated-replaced' | 'undated-kept'.
function addResultEntry(swimmer, e) {
  const dated = !!e.date;
  const key = dated ? `${e.event}|${e.course}|${e.date}|${e.timeSec.toFixed(2)}` : `${e.event}|${e.course}|`;
  const entry = { event: e.event, course: e.course, sec: e.timeSec, time: secsToTimeStr(e.timeSec), date: e.date, rec: e.rec, row: e.row, segments: e.segments, cumulative: e.cumulative };
  const existing = swimmer.pbs[key];
  if (!existing) { swimmer.pbs[key] = entry; return 'added'; }
  if (!dated) {
    if (e.timeSec < existing.sec) { swimmer.pbs[key] = entry; return 'undated-replaced'; }
    return 'undated-kept';
  }
  return 'duplicate'; // keeps the earlier record
}

// The PB rule of the dashboard (getCurrentPbMap): fastest per event|course, swims taken in date then
// record order, and ONLY a strictly faster time replaces the current best, so the earlier swim wins a tie.
// Output key "<event>|S" or "<event>|L" (the key the browser looks up). Splits come from the winning swim only.
function selectPbs(swims) {
  const best = Object.create(null), keys = [];
  Object.keys(swims).map(k => swims[k]).sort(compareEntries).forEach(p => {
    const k = p.event + '|' + p.course;
    if (!best[k]) { best[k] = p; keys.push(k); }
    else if (p.sec < best[k].sec) best[k] = p;
  });
  const out = {};
  keys.forEach(k => {
    const p = best[k];
    out[k] = { time: p.time, date: p.date, segments: p.segments.slice(), cumulative: p.cumulative.slice() };
  });
  return out;
}

function buildHistoryPayload(ss) {
  _tzCache = null;
  const t0 = new Date().getTime();
  const issues = [];
  const stats = { rowsRead: 0, rows: 0, swimmers: 0, excludedSwimmers: 0, dq: 0, blank: 0, event: 0, course: 0, columns: 0, time: 0,
                  unknownSwimmer: 0, excludedDuplicate: 0, duplicates: 0, undated: 0, skippedTotal: 0, ms: 0 };

  // 1. Roster (Basic Data, columns A:C only)
  const basicSheet   = ss.getSheetByName(TAB_BASIC);
  const resultsSheet = ss.getSheetByName(TAB_RESULTS);
  if (!basicSheet)   throw new Error('Tab "' + TAB_BASIC + '" not found.');
  if (!resultsSheet) throw new Error('Tab "' + TAB_RESULTS + '" not found.');
  const basicLast = basicSheet.getLastRow();
  const basicData = basicLast > 0 ? basicSheet.getRange(1, 1, basicLast, 3).getValues() : [];
  const swimmerMap = Object.create(null), nameCount = Object.create(null);

  for (let r = BASIC_START_ROW; r < basicData.length; r++) {
    const parsed = parseBasicDataRow(basicData[r], ss);
    if (!parsed) continue;
    nameCount[parsed.rawName] = (nameCount[parsed.rawName] || 0) + 1;
    swimmerMap[parsed.rawName] = { name: parsed.name, dob: parsed.dob, gender: parsed.gender, pbs: {} };
  }
  // Two roster rows with identical name text cannot be told apart in Results: leave BOTH out and say so.
  const dupNames = Object.create(null);
  Object.keys(nameCount).forEach(k => {
    if (nameCount[k] > 1) {
      dupNames[k] = true; stats.excludedSwimmers += nameCount[k];
      issues.push({ type: 'duplicateName', name: swimmerMap[k].name, count: nameCount[k] });
    }
  });

  // 2. Results: chunked read, as in the dashboard
  const lastRow  = resultsSheet.getLastRow();
  const lastCol  = resultsSheet.getLastColumn();
  const dataRows = lastRow - DATA_START_ROW;
  let values = [], nameBgs = [], n = 0;

  if (dataRows >= 1) {
    const dataStart = DATA_START_ROW + 1;
    let pos = 0, lastIdx = -1, blankChunks = 0;
    while (pos < dataRows && blankChunks < MAX_BLANK_CHUNKS) {
      const rows  = Math.min(CHUNK_ROWS, dataRows - pos);
      const block = resultsSheet.getRange(dataStart + pos, 1, rows, lastCol).getValues();
      let any = false;
      for (let i = 0; i < block.length; i++) {
        values.push(block[i]);
        if (String(block[i][RESULT_COL_EVENT] || '').trim() !== '') { lastIdx = pos + i; any = true; }
      }
      blankChunks = any ? 0 : blankChunks + 1;
      pos += rows;
    }
    stats.rowsRead = values.length;
    if (lastIdx >= 0) {
      n = lastIdx + 1;
      values = values.slice(0, n);
      nameBgs = resultsSheet.getRange(dataStart, RESULT_COL_NAME + 1, n, 1).getBackgrounds();
    } else {
      values = [];
    }
    stats.rows = n;
  }

  for (let r = 0; r < values.length; r++) {
    const p = parseResultRow(values[r], nameBgs[r][0], ss, DATA_START_ROW + 1 + r);
    if (p.skip) {
      stats[p.skip] = (stats[p.skip] || 0) + 1;
      // A row with a swimmer and event skipped for an unknown event/course or an unreadable time may be a
      // real swim lost to a typo: list the first few (record number, reason, short detail - no name, no row).
      if (p.skip === 'event' || p.skip === 'course' || p.skip === 'time' || p.skip === 'columns') {
        stats.skippedTotal++;
        if (issues.filter(x => x.type === 'skippedRow').length < MAX_SKIP_ISSUES) {
          issues.push({ type: 'skippedRow', rec: parseRecNo(values[r][RESULT_COL_RECORD]), reason: p.skip, detail: String(p.detail || '').slice(0, 160) });
        }
      }
      continue;
    }
    if (dupNames[p.rawName]) { stats.excludedDuplicate++; continue; }
    const swimmer = swimmerMap[p.rawName];
    if (!swimmer) { stats.unknownSwimmer++; continue; }

    const sp = extractSplits(values[r], p.event);
    p.segments = sp.segments; p.cumulative = sp.cumulative;
    if (!p.date) stats.undated++;
    if (addResultEntry(swimmer, p) === 'duplicate') stats.duplicates++;
  }

  // 3. Output: only name, dob, gender and PBs leave the Sheet.
  const swimmers = [];
  Object.keys(swimmerMap).forEach(k => {
    if (dupNames[k]) return;
    const sw = swimmerMap[k];
    swimmers.push({ name: sw.name, dob: sw.dob, gender: sw.gender, pbs: selectPbs(sw.pbs) });
  });
  stats.swimmers = swimmers.length;
  stats.ms = new Date().getTime() - t0;
  return { version: PAYLOAD_VERSION, build: SCRIPT_BUILD, generated: new Date().toISOString(), count: swimmers.length, swimmers, stats, issues };
}

// ------------------------------------------------------------
// Editor-only check (not reachable from the web app). Run once from the editor: it also triggers
// Google's one-time authorisation for the read-only scope. Logs counts only - never names or times.
// ------------------------------------------------------------
function testRun() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheetId) { Logger.log('SHEET_ID script property not set.'); return; }
  const payload = buildHistoryPayload(SpreadsheetApp.openById(sheetId));
  let pbs = 0; payload.swimmers.forEach(s => { pbs += Object.keys(s.pbs).length; });
  Logger.log('Build ' + payload.build + ': ' + payload.count + ' swimmers, ' + pbs + ' PBs, ' + payload.issues.length + ' issues (payload ~' + Math.round(JSON.stringify(payload).length / 1024) + ' KB).');
  Logger.log('Stats: ' + JSON.stringify(payload.stats));
  payload.issues.forEach(i => Logger.log('Issue: ' + JSON.stringify(i.type === 'duplicateName' ? { type: i.type, count: i.count } : i)));
}
