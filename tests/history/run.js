// Stage B tests: the read-only history Apps Script, against a fake Sheet, with parity checks against the
// production dashboard script. Synthetic data only.  Run: node tests/history/run.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const { fakeSpreadsheet, load, plain } = require('./fakes.js');
const F = require('./fixtures.js');
const G = require('../../src/core.js');

const NEW = path.join(__dirname, '../../apps_script/gala_history/Code.gs');
const PROD = process.env.PROD_SCRIPT || path.join(__dirname, '../../reference/apps_script_v2_2_4.gs');
const TOKEN = 'test-token-0123456789-abcdefghijklmnop', SHEET = 'FAKE_SHEET_ID_123';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL', n, '\n  ', e.message.split('\n').slice(0, 6).join('\n   ')); } };

// ---------- helpers
function newScript(world, over) {
  const fk = fakeSpreadsheet({ ...F.build(world), tz: 'Europe/London' });
  const env = { ss: fk.ss, writes: fk.writes, sheetId: SHEET, props: Object.assign({ ACCESS_TOKEN: TOKEN, SHEET_ID: SHEET }, over || {}) };
  const s = load(NEW, env); s.fk = fk; return s;
}
function request(s, token) { const out = s.ctx.doGet({ parameter: token === undefined ? {} : { token } }); return JSON.parse(out.getContent()); }
function payload(world, over) { const s = newScript(world, over); const p = request(s, TOKEN); assert.ok(!p.error, 'unexpected error: ' + p.message); p.__s = s; return p; }
const std = F.standardWorld;
const sw = (p, name) => p.swimmers.find(x => x.name === name);

// ---------- auth + setup
t('auth: correct token returns the payload', () => { const p = payload(std()); assert.strictEqual(p.version, '1.0'); assert.strictEqual(p.build, 'gala-hist-1.0.0-b1'); assert.strictEqual(p.count, p.swimmers.length); assert.ok(!isNaN(Date.parse(p.generated))); });
t('auth: wrong, missing and same-length-but-different tokens are refused', () => {
  const s = newScript(std());
  [undefined, '', 'nope', TOKEN.slice(0, -1) + 'X'].forEach(tok => assert.deepStrictEqual(request(s, tok), { error: true, message: 'Unauthorised.' }));
  assert.deepStrictEqual(JSON.parse(s.ctx.doGet(undefined).getContent()), { error: true, message: 'Unauthorised.' });
  assert.strictEqual(s.env.opened.length, 0, 'the Sheet must not be opened before the token is accepted');
});
t('auth: ACCESS_TOKEN property not set', () => { const s = newScript(std(), { ACCESS_TOKEN: undefined }); delete s.env.props.ACCESS_TOKEN; const r = request(s, TOKEN); assert.strictEqual(r.error, true); assert.match(r.message, /ACCESS_TOKEN.*not set/); assert.strictEqual(s.env.opened.length, 0); });
t('setup: SHEET_ID property not set is a clear error (after the token is accepted)', () => { const s = newScript(std()); delete s.env.props.SHEET_ID; const r = request(s, TOKEN); assert.strictEqual(r.error, true); assert.match(r.message, /SHEET_ID.*not set/); const bad = request(s, 'wrong'); assert.strictEqual(bad.message, 'Unauthorised.'); });
t('setup: opens the Sheet by the SHEET_ID property, and by nothing else', () => { const s = newScript(std()); request(s, TOKEN); assert.deepStrictEqual(s.env.opened, [SHEET]); });
t('setup: a missing tab gives an error payload, not a crash', () => { const s = newScript(std()); s.env.ss = { getSheetByName: () => null, getSpreadsheetTimeZone: () => 'UTC' }; const r = request(s, TOKEN); assert.strictEqual(r.error, true); assert.match(r.message, /Basic Data/); });
t('setup: the token never appears in the logs', () => { const s = newScript(std()); request(s, 'wrong-token-attempt'); request(s, TOKEN); request(s, undefined); assert.ok(s.env.logs.length > 0); s.env.logs.forEach(l => { assert.ok(!l.includes(TOKEN)); assert.ok(!l.includes('wrong-token-attempt')); }); });

// ---------- safety: read-only
t('safety: no write call is ever made on the Sheet or Script Properties', () => { const p = payload(std()); assert.deepStrictEqual(p.__s.fk.writes, []); assert.deepStrictEqual(p.__s.env.writes, []); });
t('safety: the fake Sheet really does catch a write (harness self-test)', () => { const fk = fakeSpreadsheet({ ...F.build(std()) }); assert.throws(() => fk.ss.getSheetByName('Results').getRange(1, 1, 1, 1).setValue('x'), /WRITE ATTEMPT/); assert.throws(() => fk.ss.getSheetByName('Results').appendRow([1]), /WRITE ATTEMPT/); assert.strictEqual(fk.writes.length, 2); });
t('safety: the source contains no write-capable calls', () => {
  const src = fs.readFileSync(NEW, 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const bad = /\.(setValues?|setFormulas?|setBackgrounds?|setBackground|setNote|setProperty|setProperties|deleteProperty|deleteAllProperties|appendRow|insertRows?|insertColumns?|deleteRows?|deleteColumns?|clear|clearContent|clearFormat|copyTo|moveTo|merge|protect|setActiveSheet|insertSheet|deleteSheet|openByUrl)\s*\(/;
  const m = bad.exec(src); assert.ok(!m, 'found ' + (m && m[0]));
  assert.ok(!/getActiveSpreadsheet|getDataRange|UrlFetchApp|DriveApp|MailApp|setToken|SpreadsheetApp\.create/.test(src));
});
t('safety: manifest asks for exactly the two agreed spreadsheet scopes', () => { const m = JSON.parse(fs.readFileSync(path.join(path.dirname(NEW), 'appsscript.json'), 'utf8')); assert.deepStrictEqual(m.oauthScopes, ['https://www.googleapis.com/auth/spreadsheets.readonly', 'https://www.googleapis.com/auth/spreadsheets']); assert.strictEqual(m.webapp.executeAs, 'USER_DEPLOYING'); });
t('safety: Basic Data is read from columns A:C only (squad and SE # are never read)', () => { const p = payload(std()), r = p.__s.fk.reads.basicRanges; assert.ok(r.length === 1 && r[0][1] === 1 && r[0][3] === 3, JSON.stringify(r)); assert.ok(!r.includes('DATARANGE')); });
t('safety: payload leaks no squad, SE #, row numbers or ids', () => {
  const p = payload(std()), txt = JSON.stringify(p);
  ['SQUAD-SECRET', 'Former Swimmer', 'Junior', '99999'].forEach(x => assert.ok(!txt.includes(x), 'leaked ' + x));
  p.swimmers.forEach(s => assert.deepStrictEqual(Object.keys(s).sort(), ['dob', 'gender', 'name', 'pbs']));
  Object.values(p.swimmers[0].pbs).forEach(b => assert.deepStrictEqual(Object.keys(b).sort(), ['cumulative', 'date', 'segments', 'time']));
  p.issues.forEach(i => assert.ok(!('row' in i) && !('name' in i && i.type === 'skippedRow')));
  assert.ok(!/"row"|"squad"|"se"|"id"/.test(txt));
});
t('safety: testRun logs counts only, never names, times or DOBs', () => { const s = newScript(std()); s.ctx.testRun(); const all = s.env.logs.join('\n'); assert.match(all, /swimmers/); ['Alex', 'Demo', 'Sample', '2:38', '2014'].forEach(x => assert.ok(!all.includes(x), 'logged ' + x)); assert.deepStrictEqual(s.env.writes, []); });

// ---------- roster
t('roster: placeholder row, no-DOB and no-gender rows are skipped; Former Swimmers are kept', () => {
  const p = payload(std()); assert.deepStrictEqual(p.swimmers.map(s => s.name), ['Alex Demo', 'Bella Sample', 'Chris Testa', 'Fred Former']);
  assert.deepStrictEqual(p.swimmers.map(s => [s.gender, s.dob]), [['Boys', '2014-03-02'], ['Girls', '2013-01-10'], ['Boys', '2011-05-05'], ['Boys', '2005-01-01']]);
});
t('roster: a DOB stored as a real date is read as an ISO date', () => { const w = std(); w.basic[0][2] = new Date('2014-03-02T00:00:00Z'); assert.strictEqual(sw(payload(w), 'Alex Demo').dob, '2014-03-02'); });
t('roster: a swimmer with no swims is still listed (with no PBs)', () => assert.deepStrictEqual(sw(payload(std()), 'Fred Former').pbs['100 Free|S'], undefined));
t('roster: empty Basic Data tab gives zero swimmers, not an error', () => { const w = std(); w.basic = []; assert.strictEqual(payload(w).count, 0); });
// ---------- duplicate names
function dupWorld() { const w = std(); w.basic.push(['TWIN, DANA', 'F', '01/06/2013', 'Junior', '1'], ['TWIN, DANA', 'F', '09/09/2012', 'Junior', '2']);
  w.swims.push({ rec: 90, name: 'TWIN, DANA', event: '50 Free', date: '2026-05-01', cum: [31] }, { rec: 91, name: 'TWIN, DANA', event: '50 Free', date: '2026-05-02', cum: [30] }); return w; }
t('duplicates: both swimmers are left out and named in issues, nobody else is affected', () => {
  const p = payload(dupWorld()); assert.ok(!sw(p, 'Dana Twin')); assert.strictEqual(p.count, 4);
  assert.deepStrictEqual(p.issues.filter(i => i.type === 'duplicateName'), [{ type: 'duplicateName', name: 'Dana Twin', count: 2 }]);
  assert.strictEqual(p.stats.excludedSwimmers, 2); assert.strictEqual(p.stats.excludedDuplicate, 2); assert.strictEqual(p.stats.unknownSwimmer, 1);
  assert.strictEqual(sw(p, 'Alex Demo').pbs['200 Free|S'].time, '2:38.86'); assert.ok(!JSON.stringify(p.issues).includes('2012') && !JSON.stringify(p.issues).includes('2013'));
});
t('duplicates: only identical name text counts (different capitalisation = different Results key, kept)', () => { const w = std(); w.basic.push(['SMITH, JO', 'F', '01/01/2012', '', ''], ['Smith, Jo', 'F', '02/02/2013', '', '']); const p = payload(w); assert.strictEqual(p.swimmers.filter(s => s.name === 'Jo Smith').length, 2); assert.deepStrictEqual(p.issues.filter(i => i.type === 'duplicateName'), []); });

// ---------- result rows
t('rows: DQ (yellow name cell), filler, placeholder and unknown-swimmer rows are skipped and counted', () => { const p = payload(std()); assert.strictEqual(p.stats.dq, 1); assert.strictEqual(p.stats.unknownSwimmer, 1); assert.ok(!sw(p, 'Chris Testa').pbs['200 Free|S']); });
t('rows: SC and LC are kept apart', () => { const a = sw(payload(std()), 'Alex Demo'); assert.strictEqual(a.pbs['200 Free|S'].time, '2:38.86'); assert.strictEqual(a.pbs['200 Free|L'].time, '2:50.00'); });
t('rows: unknown event / course / unreadable time are skipped and listed by record number, reason and detail only', () => {
  const w = std();
  w.swims.push({ rec: 101, name: 'DEMO, ALEX', event: '50 XX', date: '2026-05-01', cum: [30] }, { rec: 102, name: 'DEMO, ALEX', event: '50 Free', date: '2026-05-01', course: 'MC', cum: [30] },
    { rec: 103, name: 'DEMO, ALEX', raw: Object.assign(F.resultRow({ rec: 103, name: 'DEMO, ALEX', event: '100 Free', date: '2026-05-01', cum: [30, 60] }), { 9: 'abc' }) },
    { rec: 104, name: 'DEMO, ALEX', raw: F.resultRow({ rec: 104, name: 'DEMO, ALEX', event: '200 Free', date: '2026-05-01', cum: [0, 0, 150, 0] }) });
  const p = payload(w), sk = p.issues.filter(i => i.type === 'skippedRow');
  assert.deepStrictEqual(sk.map(i => [i.rec, i.reason]), [[101, 'event'], [102, 'course'], [103, 'time'], [104, 'time']]);
  assert.deepStrictEqual(Object.keys(sk[0]).sort(), ['detail', 'reason', 'rec', 'type']); assert.strictEqual(sk[0].detail, '50 XX');
  assert.match(sk[3].detail, /wrong column/); assert.strictEqual(p.stats.skippedTotal, 4);
});
t('rows: only the first 20 skipped rows are listed; all are counted', () => { const w = std(); for (let i = 0; i < 25; i++) w.swims.push({ rec: 200 + i, name: 'DEMO, ALEX', event: '50 XX', date: '2026-05-01', cum: [30] }); const p = payload(w); assert.strictEqual(p.issues.filter(i => i.type === 'skippedRow').length, 20); assert.strictEqual(p.stats.skippedTotal, 25); });
t('rows: filler rows below the data are not read past two blank chunks', () => { const p = payload(Object.assign(std(), { filler: 3000 })); assert.ok(p.stats.rowsRead <= 250 * 4, 'read ' + p.stats.rowsRead); assert.strictEqual(p.stats.rows, std().swims.length); });
t('rows: no data rows at all gives an empty history, not an error', () => { const w = std(); w.swims = []; w.filler = 0; const p = payload(w); assert.strictEqual(p.count, 4); assert.deepStrictEqual(sw(p, 'Alex Demo').pbs, {}); });

// ---------- PB selection
t('pb: tie goes to the EARLIER swim (and its splits)', () => { const b = sw(payload(std()), 'Alex Demo').pbs['100 Free|S']; assert.deepStrictEqual([b.time, b.date, b.segments, b.cumulative], ['1:10.00', '2026-03-01', [33, 37], [33, 70]]); });
t('pb: a slower later swim never replaces the PB', () => { const b = sw(payload(std()), 'Alex Demo').pbs['200 Free|S']; assert.strictEqual(b.date, '2026-05-10'); });
t('pb: heat + final on one day both compete; the faster is the PB', () => { const b = sw(payload(std()), 'Bella Sample').pbs['50 Back|S']; assert.deepStrictEqual([b.time, b.segments, b.cumulative], ['44.07', [44.07], [44.07]]); });
t('pb: the same time entered twice on a day collapses to the first row read', () => { const b = sw(payload(std()), 'Bella Sample').pbs['100 Free|S']; assert.deepStrictEqual([b.time, b.segments], ['1:00.00', [29, 31]]); });
t('pb: an undated swim is eligible and, on a tie, is taken first (as in the dashboard)', () => { const b = sw(payload(std()), 'Chris Testa').pbs['100 Back|S']; assert.deepStrictEqual([b.time, b.date, b.segments], ['1:20.00', '', [40, 40]]); });
t('pb: a faster dated swim beats an undated one', () => { const w = std(); w.swims.push({ rec: 99, name: 'TESTA, CHRIS', event: '100 Back', date: '2026-03-03', cum: [38, 78] }); const b = sw(payload(w), 'Chris Testa').pbs['100 Back|S']; assert.deepStrictEqual([b.time, b.date], ['1:18.00', '2026-03-03']); });
t('pb: sheet order does not matter, only date then record number', () => { const w = std(); w.swims.reverse(); const p = payload(w), q = payload(std()); ['Alex Demo', 'Chris Testa'].forEach(n => assert.deepStrictEqual(sw(p, n).pbs['100 ' + (n === 'Alex Demo' ? 'Free' : 'Back') + '|S'].date, sw(q, n).pbs['100 ' + (n === 'Alex Demo' ? 'Free' : 'Back') + '|S'].date)); });
t('pb: keys are "<event>|S" and "<event>|L", as the browser looks them up', () => { const k = Object.keys(sw(payload(std()), 'Alex Demo').pbs).sort(); assert.deepStrictEqual(k, ['100 Free|S', '200 Free|L', '200 Free|S', '800 Free|L']); });

// ---------- splits
t('splits: 200m segments and cumulatives come from the PB row, rounded to 2dp (no float noise)', () => { const b = sw(payload(std()), 'Alex Demo').pbs['200 Free|S']; assert.deepStrictEqual(b.segments, [37.05, 41.52, 41.58, 38.71]); assert.deepStrictEqual(b.cumulative, [37.05, 78.57, 120.15, 158.86]); });
t('splits: 400m has 8 columns', () => { const b = sw(payload(std()), 'Chris Testa').pbs['400 IM|S']; assert.strictEqual(b.segments.length, 8); assert.strictEqual(b.time, '6:30.40'); assert.deepStrictEqual(b.segments, [44.1, 50.2, 55.3, 49.9, 48, 47.7, 50.1, 45.1]); });
t('splits: 50m has one column; 100m has two', () => { const p = payload(std()); assert.deepStrictEqual(sw(p, 'Chris Testa').pbs['50 Free|S'].segments, [30]); assert.strictEqual(sw(p, 'Alex Demo').pbs['100 Free|S'].segments.length, 2); });
t('splits: 800m has time and date only', () => { const b = sw(payload(std()), 'Alex Demo').pbs['800 Free|L']; assert.deepStrictEqual([b.time, b.segments, b.cumulative], ['16:00.00', [], []]); });
t('splits: real-data hazard (blank 50, whole time in the 100 column) is passed through RAW, not fixed', () => { const b = sw(payload(std()), 'Bella Sample').pbs['100 Back|L']; assert.deepStrictEqual([b.time, b.segments, b.cumulative], ['1:10.00', [0, 70], [0, 70]]); });
t('splits: final-time-only 200 passes through raw (zeros = not recorded)', () => { const b = sw(payload(std()), 'Bella Sample').pbs['200 Breast|S']; assert.deepStrictEqual([b.segments, b.cumulative], [[0, 0, 0, 150], [0, 0, 0, 150]]); });
t('splits: text, blank and negative cells become 0 (not recorded)', () => { const s = newScript(std()); const x = s.call; const f = s.ctx.cellSeconds; assert.deepStrictEqual([f(''), f(null), f(undefined), f('00:00.00'), f(-3), f('abc'), f('01:27.38'), f(41.519999999999996), f(0)], [0, 0, 0, 0, 0, 0, 87.38, 41.52, 0]); });
const P = payload(std());
const sheetFor = (name, key) => { const pb = sw(P, name).pbs[key], dist = parseInt(key, 10); return G.buildSheet({ distance: dist }, pb); };
t('end-to-end: 200m PB gives status ok and the four 50m splits', () => { const s = sheetFor('Alex Demo', '200 Free|S'); assert.deepStrictEqual([s.status, s.pbOverall, s.pbSplits], ['ok', '2:38.86', ['37.05', '41.52', '41.58', '38.71']]); });
t('end-to-end: 400m PB gives status ok (segments sum to the overall time)', () => { const s = sheetFor('Chris Testa', '400 IM|S'); assert.deepStrictEqual([s.status, s.pbOverall, s.labels.length], ['ok', '6:30.40', 8]); });
t('end-to-end: the hazard row is blanked and flagged by buildSheet, not by the script', () => { const s = sheetFor('Bella Sample', '100 Back|L'); assert.strictEqual(s.status, 'incomplete'); assert.deepStrictEqual(s.pbSplits, ['', '']); assert.strictEqual(s.pbOverall, '1:10.00'); });
t('end-to-end: final-time-only PB keeps the overall time and blanks the splits', () => { const s = sheetFor('Bella Sample', '200 Breast|S'); assert.strictEqual(s.pbOverall, '2:30.00'); assert.ok(s.pbSplits.every(x => x === '')); assert.strictEqual(s.status, 'incomplete'); });
t('end-to-end: every PB time in the payload is readable by the browser', () => P.swimmers.forEach(s => Object.values(s.pbs).forEach(b => assert.ok(G.toSec(b.time) > 0, b.time))));
t('shape: matches the Stage A spec (top-level keys, DOB ISO, gender Boys/Girls)', () => { assert.deepStrictEqual(Object.keys(P).filter(k => k !== '__s').sort(), ['build', 'count', 'generated', 'issues', 'stats', 'swimmers', 'version']); P.swimmers.forEach(s => { assert.match(s.dob, /^\d{4}-\d\d-\d\d$/); assert.ok(['Boys', 'Girls'].includes(s.gender)); }); });

// ---------- parity with the production script
const prod = (world) => { const fk = fakeSpreadsheet({ ...F.build(world) }); const env = { ss: fk.ss, writes: fk.writes, props: { ACCESS_TOKEN: TOKEN } }; const s = load(PROD, env); s.fk = fk; return s; };
const NS = newScript(std()), PS = prod(std());
const VERBATIM = ['getFinalCumColIndex', 'getTz', 'fmtDate', 'secsToTimeStr', 'formatName', 'toTitleCase', 'mapGender', 'formatDob', 'parseRecNo', 'describeTimeProblem', 'parseResultRow', 'compareEntries', 'parseTimeStr', 'safeCompare'];
const norm = s => s.replace(/\s+/g, ' ').trim();
VERBATIM.forEach(n => t('parity/source: ' + n + ' is textually identical to production', () => assert.strictEqual(norm(NS.ctx[n].toString()), norm(PS.ctx[n].toString()))));
t('parity/source: EVENT_MAP, DQ_HEX_COLORS and column constants are identical', () => { const names = ['EVENT_MAP', 'DQ_HEX_COLORS', 'RESULT_COL_RECORD', 'RESULT_COL_NAME', 'RESULT_COL_GENDER', 'RESULT_COL_EVENT', 'RESULT_COL_DATE', 'RESULT_COL_COURSE', 'BASIC_COL_NAME', 'BASIC_COL_GENDER', 'BASIC_COL_DOB', 'CHUNK_ROWS', 'MAX_BLANK_CHUNKS', 'TAB_BASIC', 'TAB_RESULTS', 'DATA_START_ROW', 'BASIC_START_ROW']; assert.deepStrictEqual(plain(NS.get(names)), plain(PS.get(names))); });
t('parity/source: the production reference is the build this was written against', () => assert.strictEqual(PS.get(['SCRIPT_BUILD']).SCRIPT_BUILD, '2.2.4-b5'));

// behavioural parity over a table of rows (not just source text)
const ROWS = [];
['50 FS', '100 BK', '200 IM', '400 FS', '800 FS', '1500 FS', '50 XX', ''].forEach(code => ['SC', 'LC', 'MC', ''].forEach(course => [[30, 60, 90, 120], [0, 0, 0, 120], 'abc', [], [0, 70]].forEach(cum => {
  const cm = Array.isArray(cum) ? cum : [0]; const r = F.resultRow({ rec: 7, name: 'DEMO, ALEX', event: '50 Free', date: '2026-05-01', course, cum: cm });
  r[3] = code; if (cum === 'abc') r[7] = r[9] = r[13] = r[21] = 'abc'; if (cum === 'abc') r[37] = r[65] = 'abc'; ROWS.push(r); }))); ROWS.push(['', '', '', '', '', ''], F.resultRow({ rec: '', name: ' DEMO, ALEX ', event: '50 Free', date: '', cum: [30] }));
t('parity/behaviour: parseResultRow gives identical output on ' + ROWS.length + ' rows, with and without DQ colours', () => {
  ROWS.forEach((r, i) => ['#ffffff', '#FFFF00', '#fff2cc', '#ffe599', '#ffd966', '', undefined].forEach(bg => assert.deepStrictEqual(plain(NS.ctx.parseResultRow(r, bg, NS.env.ss, 10 + i)), plain(PS.ctx.parseResultRow(r, bg, PS.env.ss, 10 + i)))));
});
t('parity/behaviour: parseBasicDataRow agrees on name, gender, dob (and ours drops squad / SE #)', () => {
  const rows = [['DEMO, ALEX', 'M', '02/03/2014', 'Junior', '123'], ['  SAMPLE, BELLA ', 'f', '1/2/2013', '', ''], ['SOLO', 'M', '02/03/2014'], ['-', '', ''], ['X, Y', 'M', ''], ['X, Y', '', '01/01/2010'], ['', 'M', '01/01/2010'], ['MC DONALD-SMITH, ANN-MARIE', 'F', new Date('2012-12-31T00:00:00Z')], ['BAD, DATE', 'M', 'nonsense']];
  rows.forEach(r => { const a = plain(NS.ctx.parseBasicDataRow(r, NS.env.ss)), b = plain(PS.ctx.parseBasicDataRow(r, PS.env.ss));
    if (b === null) return assert.strictEqual(a, null); assert.deepStrictEqual(a, { rawName: b.rawName, name: b.name, gender: b.gender, dob: b.dob }); assert.ok(!('squad' in a) && !('se' in a)); });
});

// full-pipeline parity: derive PBs from the production payload with the dashboard's getCurrentPbMap rule and compare
function prodPbs(world) {
  const ps = prod(world), out = JSON.parse(ps.ctx.doGet({ parameter: { token: TOKEN } }).getContent()); assert.ok(!out.error, out.message);
  const m = {}; out.swimmers.forEach(s => { const best = {}; s.pbs.forEach(p => { const k = p.event + '|' + p.course; if (!best[k] || G.toSec(p.time) < G.toSec(best[k].time)) best[k] = p; }); m[s.name + '|' + s.dob] = { gender: s.gender, best }; });
  return m;
}
function compareToProd(world, label) {
  const mine = payload(world), theirs = prodPbs(world); let n = 0;
  assert.strictEqual(mine.swimmers.length, Object.keys(theirs).length, label + ': swimmer count');
  mine.swimmers.forEach(s => { const o = theirs[s.name + '|' + s.dob]; assert.ok(o, label + ': ' + s.name + ' missing in production'); assert.strictEqual(s.gender, o.gender);
    assert.deepStrictEqual(Object.keys(s.pbs).sort(), Object.keys(o.best).sort(), label + ' ' + s.name + ': PB keys');
    Object.keys(s.pbs).forEach(k => { n++; assert.strictEqual(s.pbs[k].time, o.best[k].time, label + ' ' + s.name + ' ' + k + ' time'); assert.strictEqual(s.pbs[k].date, o.best[k].date, label + ' ' + s.name + ' ' + k + ' date'); }); });
  return n;
}
t('parity/pipeline: the standard world gives the same swimmers and PBs (time, date, key) as the production script', () => assert.ok(compareToProd(std(), 'standard') >= 10));

// randomised parity (seeded): many ties, heats/finals, undated swims, DQs, bad rows, record-number collisions
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
function randomWorld(seed) {
  const R = rng(seed), pick = a => a[Math.floor(R() * a.length)], names = ['ONE, ANN', 'TWO, BOB', 'THREE, CAL', 'FOUR, DEE', 'FIVE, EVE', 'SIX, FAY'];
  const events = Object.keys(F.CODES), dates = ['2026-01-10', '2026-02-10', '2026-02-10', '2026-03-10', ''], w = { basic: names.map((n, i) => [n, i % 2 ? 'F' : 'M', '0' + (i + 1) + '/03/201' + i, 'SQ', 'SE']), swims: [] };
  for (let i = 0; i < 260; i++) {
    const ev = pick(events), dist = parseInt(ev, 10), n = dist / 50, time = F.r2(dist * 0.8 + Math.floor(R() * 4) * 0.5), cum = [];
    for (let k = 0; k < n; k++) cum.push(k === n - 1 ? time : F.r2(time * (k + 1) / n + F.r2(R() * 2)));
    if (R() < 0.2) for (let k = 0; k < n - 1; k++) if (R() < 0.5) cum[k] = 0;
    const s = { rec: R() < 0.1 ? null : Math.floor(R() * 60), name: R() < 0.04 ? 'GHOST, GUY' : pick(names), event: R() < 0.05 ? '50 ZZ' : ev, date: pick(dates), course: R() < 0.04 ? 'MC' : pick(['SC', 'LC']), cum };
    if (R() < 0.05) s.bg = '#ffff00'; if (R() < 0.03) s.cum = [0]; w.swims.push(s);
  }
  return w;
}
t('parity/random: 60 seeded random worlds give the same PBs as the production script, and splits always come from a row with that exact swim', () => {
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const w = randomWorld(seed); checked += compareToProd(w, 'seed ' + seed);
    const p = payload(w), ns = p.__s, cs = ns.ctx.cellSeconds, evMap = ns.get(['EVENT_MAP']).EVENT_MAP, cand = {};
    F.build(w).results.forEach((r, i) => {            // every source row: key = formatted name | event | course | time -> its raw splits
      if (i < 2 || !r[1] || !evMap[String(r[3]).trim()]) return;
      const ev = evMap[String(r[3]).trim()], n = parseInt(ev, 10) / 50; if (n > 8) return;
      const tm = ns.ctx.secsToTimeStr(cs(r[6 + 2 * n - 1])); if (!tm) return;
      const k = [ns.ctx.formatName(String(r[1]).trim()), ev, String(r[5]).trim() === 'SC' ? 'S' : 'L', tm].join('|');
      (cand[k] = cand[k] || []).push(JSON.stringify([Array.from({ length: n }, (_, j) => cs(r[6 + 2 * j])), Array.from({ length: n }, (_, j) => cs(r[7 + 2 * j]))]));
    });
    p.swimmers.forEach(s => Object.entries(s.pbs).forEach(([key, b]) => {
      const [ev, c] = key.split('|'); if (parseInt(ev, 10) / 50 > 8) return assert.deepStrictEqual([b.segments, b.cumulative], [[], []]);
      const rows = cand[[s.name, ev, c, b.time].join('|')];
      assert.ok(rows && rows.includes(JSON.stringify([b.segments, b.cumulative])), 'seed ' + seed + ' ' + s.name + ' ' + key + ': splits do not belong to any row with that time');
    }));
  }
  assert.ok(checked > 800, 'only ' + checked + ' PBs compared');
});

console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
