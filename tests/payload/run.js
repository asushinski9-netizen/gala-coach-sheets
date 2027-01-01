// Prototype 2, Stage C: tests for the pure logic that checks the history endpoint's reply (src/core.js). Synthetic data only.
// Run: node tests/payload/run.js
const assert = require('assert'); const G = require('../../src/core.js');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL', n, '\n  ', e.message); } };
const sw = (o = {}) => ({ name: 'Alex Demo', dob: '2014-03-02', gender: 'Boys', pbs: { '200 Free|S': { time: '2:38.86', date: '2026-05-10', segments: [37.05, 41.52, 41.58, 38.71], cumulative: [37.05, 78.57, 120.15, 158.86] } }, ...o });
const P = (o = {}) => ({ version: '1.0', build: 'gala-hist-1.0.0-b1', generated: '2026-01-01T00:00:00.000Z', count: 1, swimmers: [sw()], stats: {}, issues: [], ...o });
const V = (raw, o) => G.validateHistoryPayload(raw, o);

// ---- accepted payloads
t('valid payload: roster, meta, no warnings', () => { const v = V(P()); assert.ok(v.ok); assert.strictEqual(v.roster.length, 1); assert.deepStrictEqual(v.meta, { version: '1.0', build: 'gala-hist-1.0.0-b1', generated: '2026-01-01T00:00:00.000Z', count: 1 }); assert.deepStrictEqual(v.warnings, []); });
t('only name, dob, gender, pbs survive (squad, SE #, ids, extras are stripped)', () => { const v = V(P({ swimmers: [sw({ squad: 'Senior', se: '123', id: 'x', rowNum: 9 })] })); assert.deepStrictEqual(Object.keys(v.roster[0]).sort(), ['dob', 'gender', 'name', 'pbs']); assert.deepStrictEqual(Object.keys(v.roster[0].pbs['200 Free|S']).sort(), ['cumulative', 'date', 'segments', 'time']); });
t('times and splits pass through unchanged (no rounding, no arithmetic)', () => { const p = V(P()).roster[0].pbs['200 Free|S']; assert.strictEqual(p.time, '2:38.86'); assert.deepStrictEqual(p.segments, [37.05, 41.52, 41.58, 38.71]); assert.deepStrictEqual(p.cumulative, [37.05, 78.57, 120.15, 158.86]); });
t('"time only" swim keeps its raw zeros, for buildSheet to blank and flag', () => { const v = V(P({ swimmers: [sw({ pbs: { '200 Free|S': { time: '2:30.00', date: '', segments: [0, 0, 0, 150], cumulative: [0, 0, 0, 150] } } })] })); assert.deepStrictEqual(v.roster[0].pbs['200 Free|S'].segments, [0, 0, 0, 150]); assert.strictEqual(G.buildSheet({ distance: 200 }, v.roster[0].pbs['200 Free|S']).status, 'incomplete'); });
t('800m with time and date only is accepted', () => { const v = V(P({ swimmers: [sw({ pbs: { '800 Free|L': { time: '10:30.00', date: '2026-01-01' } } })] })); assert.deepStrictEqual(v.roster[0].pbs['800 Free|L'].segments, []); assert.deepStrictEqual(v.warnings, []); });
t('swimmer with no PBs is kept', () => { const v = V(P({ swimmers: [sw({ pbs: {} }), sw({ name: 'B C', pbs: undefined })], count: 2 })); assert.strictEqual(v.roster.length, 2); assert.deepStrictEqual(v.roster[1].pbs, {}); });
t('undated PB: date is blank, no warning', () => { const v = V(P({ swimmers: [sw({ pbs: { '50 Free|S': { time: '30.10', date: '', segments: [], cumulative: [] } } })] })); assert.strictEqual(v.roster[0].pbs['50 Free|S'].date, ''); assert.deepStrictEqual(v.warnings, []); });
t('input is never mutated', () => { const p = P(); const c = JSON.stringify(p); V(p); assert.strictEqual(JSON.stringify(p), c); });

// ---- refused payloads
t('error payload: wrong token', () => { const v = V({ error: true, message: 'Unauthorised' }); assert.ok(!v.ok); assert.ok(/token is wrong/.test(v.error)); });
t('error payload: other message is shown, cleaned', () => { const v = V({ error: true, message: 'ACCESS_TOKEN property not set\u0007' }); assert.ok(!v.ok); assert.ok(/not set/.test(v.error)); assert.ok(!/\u0007/.test(v.error)); });
t('not an object / array / null', () => { [null, undefined, 'x', 5, [], [sw()]].forEach(x => assert.ok(!V(x).ok)); });
t('version: missing refused (strict), allowed (lenient file); 2.x and junk refused', () => { const p = P(); delete p.version; assert.ok(!V(p).ok); assert.ok(V(p, { lenient: true }).ok); assert.ok(!V(P({ version: '2.0' })).ok); assert.ok(!V(P({ version: '1.0; drop' })).ok); assert.ok(V(P({ version: '1.2' })).ok); });
t('no swimmers list / empty list / too many', () => { assert.ok(!V(P({ swimmers: null })).ok); assert.ok(!V(P({ swimmers: {} })).ok); assert.ok(!V(P({ swimmers: [], count: 0 })).ok); assert.ok(!V(P({ swimmers: new Array(5001).fill(sw()) })).ok); });
t('every record malformed is refused, not an empty roster', () => { const v = V(P({ swimmers: [{ name: '' }, null, 5], count: 3 })); assert.ok(!v.ok); assert.ok(/no usable swimmers/.test(v.error)); });

// ---- partial damage is reported, never silent
t('malformed swimmers dropped and counted', () => {
  const v = V(P({ swimmers: [sw(), sw({ name: '' }), sw({ dob: '2014-02-30' }), sw({ dob: '02/03/2014' }), sw({ gender: 'M' }), sw({ pbs: [] }), sw({ pbs: 'x' })], count: 7 }));
  assert.ok(v.ok); assert.strictEqual(v.roster.length, 1); assert.ok(v.warnings.some(w => /^6 swimmer records were malformed/.test(w)));
});
t('malformed PBs dropped and counted; event keys are whitelisted (no prototype tricks)', () => {
  const pbs = { '200 Free|S': { time: '2:38.86' }, '200 Free|X': { time: '2:38.86' }, '60 Free|S': { time: '30.00' }, '__proto__|S': { time: '30.00' }, 'constructor': { time: '30.00' }, '100 Free|S': { time: 'fast' }, '100 Back|S': { time: '0.00' }, '100 Fly|S': { time: 95 }, '100 IM|S': null };
  const v = V(P({ swimmers: [sw({ pbs })] })); const out = v.roster[0].pbs;
  assert.deepStrictEqual(Object.keys(out), ['200 Free|S']); assert.ok(v.warnings.some(w => /^8 PB records were malformed/.test(w))); assert.strictEqual(({}).time, undefined);
});
t('__proto__ as a JSON key does not pollute anything', () => { const raw = JSON.parse('{"version":"1.0","swimmers":[{"name":"A B","dob":"2014-01-01","gender":"Girls","pbs":{"__proto__":{"time":"30.00","polluted":true}}}]}'); const v = V(raw); assert.ok(v.ok); assert.strictEqual(({}).polluted, undefined); assert.deepStrictEqual(Object.keys(v.roster[0].pbs), []); });
t('split values: null/0/blank are silent; strings, negatives, NaN become 0 and are counted; long arrays are cut', () => {
  const seg = [37.05, null, 0, '', '41.5', -3, NaN, 5]; const v = V(P({ swimmers: [sw({ pbs: { '400 Free|S': { time: '5:00.00', segments: seg, cumulative: [1, 2, 3, 4, 5, 6, 7, 8, 9] } } })] }));
  const p = v.roster[0].pbs['400 Free|S']; assert.deepStrictEqual(p.segments, [37.05, 0, 0, 0, 0, 0, 0, 5]); assert.strictEqual(p.cumulative.length, 8); assert.ok(v.warnings.some(w => /^4 split values were not a valid number/.test(w)));
});
t('segments that are not a list are counted', () => { const v = V(P({ swimmers: [sw({ pbs: { '50 Free|S': { time: '30.00', segments: 'abc' } } })] })); assert.deepStrictEqual(v.roster[0].pbs['50 Free|S'].segments, []); assert.ok(v.warnings.length === 1); });
t('unreadable PB date is blanked and reported', () => { const v = V(P({ swimmers: [sw({ pbs: { '50 Free|S': { time: '30.00', date: '10/05/2026' } } })] })); assert.strictEqual(v.roster[0].pbs['50 Free|S'].date, ''); assert.ok(v.warnings.some(w => /unreadable/.test(w))); });
t('count mismatch is reported', () => assert.ok(V(P({ count: 5 })).warnings.some(w => /says it sent 5 swimmers but 1 arrived/.test(w))));
t('bad build / generated are dropped, not trusted', () => { const v = V(P({ build: '<img src=x onerror=1>', generated: 'yesterday' })); assert.strictEqual(v.meta.build, ''); assert.strictEqual(v.meta.generated, ''); });
t('names are cleaned of control characters and capped', () => { const v = V(P({ swimmers: [sw({ name: 'Al\nex\u0000 Demo' + 'x'.repeat(200) })] })); assert.ok(!/[\u0000-\u001f]/.test(v.roster[0].name)); assert.ok(v.roster[0].name.length <= 100); });

// ---- issues from the script
t('issues: duplicate names, skipped rows, unknown kinds', () => {
  const v = V(P({ issues: [{ type: 'duplicateName', name: 'Sam Twin', count: 2 }, { type: 'skippedRow', rec: 17, reason: 'time', detail: 'unreadable\u0001' }, { type: 'weird', x: 1 }, null, 'x'] }));
  assert.deepStrictEqual(v.issues, [{ kind: 'duplicateName', name: 'Sam Twin', count: 2 }, { kind: 'skippedRow', rec: 17, reason: 'time', detail: 'unreadable' }, { kind: 'other', type: 'weird' }]); assert.strictEqual(v.issuesTotal, 5);
});
t('issues are capped at 200 but the true total is kept', () => { const v = V(P({ issues: Array.from({ length: 450 }, (_, i) => ({ type: 'skippedRow', rec: i, reason: 'time', detail: '' })) })); assert.strictEqual(v.issues.length, 200); assert.strictEqual(v.issuesTotal, 450); });

// ---- end to end with the existing matching and sheet logic (unchanged by Stage C)
t('validated roster works with matchSwimmer + buildSheet', () => {
  const r = V(P()).roster, m = G.matchSwimmer({ name: 'Alex Demo', gender: 'Boys', age: 12 }, r, '2026-12-19');
  assert.strictEqual(m.status, 'auto'); const s = G.buildSheet({ distance: 200 }, r[m.chosen].pbs['200 Free|S']);
  assert.strictEqual(s.status, 'ok'); assert.strictEqual(s.pbOverall, '2:38.86'); assert.deepStrictEqual(s.pbSplits, ['37.05', '41.52', '41.58', '38.71']);
});
t('SURNAME-first style names are not altered by validation', () => assert.strictEqual(V(P({ swimmers: [sw({ name: 'Demo, Alex' })] })).roster[0].name, 'Demo, Alex'));

// ---- URL check (the token is only sent to a Google Apps Script address)
const U = u => G.validateHistoryUrl(u).ok;
t('URL: good forms', () => { assert.ok(U('https://script.google.com/macros/s/AKfycbx_abc-123/exec')); assert.ok(U('  https://script.google.com/macros/s/AKfycbx_abc-123/exec \n')); assert.ok(U('https://script.google.com/a/macros/example.org/s/AKfycbx123/exec')); });
t('URL: refuses http, other hosts, lookalikes, queries, /dev, empty', () => { ['', 'http://script.google.com/macros/s/A/exec', 'https://evil.example/macros/s/A/exec', 'https://script.google.com.evil.example/macros/s/A/exec', 'https://script.google.com/macros/s/A/exec?token=x', 'https://script.google.com/macros/s/A/dev', 'https://user@script.google.com/macros/s/A/exec', 'https://script.google.com/macros/s//exec', null].forEach(u => assert.ok(!U(u), String(u))); });
t('URL: the cleaned URL is returned trimmed', () => assert.strictEqual(G.validateHistoryUrl(' https://script.google.com/macros/s/A1/exec ').url, 'https://script.google.com/macros/s/A1/exec'));

// ---- error wording
const D = (e, c) => G.describeHistoryError(e, c);
t('error text: rejected payloads pass through; bad reply; timeout; HTTP; network', () => {
  assert.strictEqual(D(Object.assign(new Error('Tell me this'), { isRejected: true })), 'Tell me this');
  assert.ok(/not with swimmer data/.test(D(Object.assign(new Error('x'), { isBadReply: true }))));
  assert.ok(/within 90 seconds \(tried 3 times\)/.test(D(Object.assign(new Error('x'), { isTimeout: true }))));
  assert.ok(/404 Not Found/.test(D(new Error('HTTP 404: Not Found')))); assert.ok(/temporary problem \(HTTP 503/.test(D(new Error('HTTP 503: x')))); assert.ok(/refused the request \(HTTP 403/.test(D(new Error('HTTP 403: x'))));
  assert.ok(/Could not reach Google/.test(D(new TypeError('Failed to fetch')))); assert.ok(/Could not load the history: boom/.test(D(new Error('boom'))));
});

console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
