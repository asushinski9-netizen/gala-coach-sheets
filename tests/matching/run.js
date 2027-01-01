'use strict';
// Stage D: name matching against roster names as the history endpoint produces them. Synthetic data only.
// Run: node tests/matching/run.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const G = require(path.join(root, 'src', 'core.js'));
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

// The real conversion, taken from the reference copy of the production script (never retyped here).
const gs = read('reference/apps_script_v2_2_4.gs');
const fnSrc = n => { const m = new RegExp('^function ' + n + '\\([\\s\\S]*?^}', 'm').exec(gs); assert.ok(m, n + ' not found'); return m[0]; };
const formatName = vm.runInNewContext(fnSrc('toTitleCase') + '\n' + fnSrc('formatName') + '\nformatName');
// The real "match everyone" and "bulk confirm" rules from index.html.
const html = read('index.html');
const line = n => { const m = new RegExp('^function ' + n + '\\(\\).*$', 'm').exec(html); assert.ok(m, n + ' not found'); return m[0]; };
function screen(swimmers, roster, duplicates) {
  const ctx = { G, S: { swimmers, roster, duplicates }, ageDate: () => DAY };
  return vm.runInNewContext(line('matchAll') + '\n' + line('suggestable') + '\nmatchAll(); ({ matches: S.matches, bulk: suggestable().map(s => s.order) })', ctx);
}

const DAY = '2027-03-13', DOB = '2015-01-10';   // age 12 on DAY
// Sheet rows [ "SURNAME, FORENAME", gender, dob ] -> endpoint reply shape -> the tool's own validator.
function roster(...rows) {
  const swimmers = rows.map(r => { const [n, g, d] = [].concat(r); return { name: formatName(n.trim()), gender: g || 'Boys', dob: d || DOB, pbs: {} }; });
  const v = G.validateHistoryPayload({ version: '1.0', count: swimmers.length, swimmers });
  assert.ok(v.ok && v.roster.length === rows.length, v.error || 'rows dropped');
  return v.roster;
}
const sw = (name, age = 12, gender = 'Boys', order = 0) => ({ name, age, gender, order });
const match = (name, r, age = 12, gender = 'Boys') => G.matchSwimmer(sw(name, age, gender), r, DAY);
const is = (m, status, candidates, reason) => {
  assert.strictEqual(m.status, status, 'status ' + m.status + ', expected ' + status);
  assert.deepStrictEqual(Array.from(m.candidates), candidates, 'candidates');
  assert.strictEqual(m.chosen, status === 'auto' ? candidates[0] : null, 'chosen');
  if (reason !== undefined) assert.strictEqual(m.reason, reason, 'reason');
};
// PDF text through the real parsers, so the name forms are the ones matching actually receives.
const hytek = (n, age = 12) => G.parseAny(['1 ' + n + ' - Male - Age: ' + age + ' - Ind/Rel: 1 / 0', '#101 Boys 12 100 Free 1:10.00', 'Demo SC Total Individual Entries: 1 - Total Relays: 0']).swimmers[0];
const clubPdf = n => G.parseAny(['Demo Gala', 'Accepted entries', 'Demo Club', '1 swimmers | 1 accepted entries', n, '101 | Open/Male 100m IM | 1:24.65 | Session 01']).swimmers[0];

let pass = 0, fail = 0; const known = [], changed = [];
const t = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL', n, '\n  ', e.message); } };
// A known weakness states what SHOULD happen. It is expected to fail until the owner decides; it does not fail the run.
const weak = (id, n, f) => { try { f(); changed.push(id + ' ' + n); } catch (e) { if (e.code !== 'ERR_ASSERTION') { fail++; console.log('FAIL', id, e.message); } else known.push(id + ' ' + n + '\n      now: ' + e.message.split('\n')[0]); } };

// ---------- conversion and PDF forms
t('SURNAME, FORENAME becomes Forename Surname', () => assert.strictEqual(formatName('DEMO, ALEX'), 'Alex Demo'));
t('HY-TEK "Surname, Forename" PDF name', () => is(G.matchSwimmer(hytek('Demo, Alex'), roster('DEMO, ALEX'), DAY), 'auto', [0]));
t('"Forename SURNAME" club PDF: confirm only, no age', () => is(G.matchSwimmer(clubPdf('Alex DEMO'), roster('DEMO, ALEX'), DAY), 'confirm', [0], 'noage'));
t('"Forename Surname" and "Surname, Forename" strings', () => ['Alex Demo', 'Demo, Alex', 'DEMO,ALEX', 'alex demo'].forEach(n => is(match(n, roster('DEMO, ALEX')), 'auto', [0])));
t('Sheet name without a comma', () => { is(match('Alex Demo', roster('Alex Demo')), 'auto', [0]); is(match('Alex Demo', roster('DEMO ALEX')), 'confirm', [0], 'order'); });

// ---------- punctuation, accents, spacing
t('hyphenated forename and surname', () => is(match('Demo-Sample, Jean-Luc', roster('DEMO-SAMPLE, JEAN-LUC')), 'auto', [0]));
t('apostrophe surname', () => is(match("O'Demo, Alex", roster("O'DEMO, ALEX")), 'auto', [0]));
t('curly apostrophe on both sides', () => is(match('O\u2019Demo, Alex', roster('O\u2019DEMO, ALEX')), 'auto', [0]));
t('accented names match whatever case formatName leaves', () => [['DÉMO, RENÉE', 'Démo, Renée'], ['DEMO, ÉLODIE', 'Demo, Élodie'], ['DEMÖ, ZOË', 'Demö, Zoë']].forEach(([s, p]) => is(match(p, roster(s)), 'auto', [0])));
t('NFKC: decomposed accents on either side', () => { is(match('Demo, Rene\u0301e', roster('DEMO, RENÉE')), 'auto', [0]); is(match('Demo, Renée', roster('DEMO, RENE\u0301E')), 'auto', [0]); });
t('NFKC: ligature and full-width forms', () => { is(match('Demo, \uFB01n', roster('DEMO, FIN')), 'auto', [0]); is(match('\uFF21lex Demo', roster('DEMO, ALEX')), 'auto', [0]); });
t('double and non-breaking spaces on either side', () => {
  is(match('  Alex \u00a0  Demo ', roster('DEMO, ALEX')), 'auto', [0]);
  is(match('Alex Van Demo', roster('VAN\u00a0\u00a0DEMO,\u00a0ALEX ')), 'auto', [0]);
  is(G.matchSwimmer(hytek('Demo,\u00a0Alex'), roster('DEMO,  ALEX'), DAY), 'auto', [0]);
});

// ---------- middle initials
t('initial in the PDF only: confirm', () => is(match('Demo, Alex J', roster('DEMO, ALEX')), 'confirm', [0], 'initial'));
t('initial in the Sheet only: confirm', () => is(match('Demo, Alex', roster('DEMO, ALEX J')), 'confirm', [0], 'initial'));
t('same initial on both sides: auto', () => is(match('Demo, Alex J', roster('DEMO, ALEX J')), 'auto', [0]));
t('exact row wins over an initial variant', () => is(match('Demo, Alex', roster('DEMO, ALEX J', 'DEMO, ALEX')), 'auto', [1]));

// ---------- Mc/Mac, multi-word names
t('Mc and Mac: case ignored, never merged with each other', () => {
  is(match('McDemo, Alex', roster('MCDEMO, ALEX')), 'auto', [0]);
  is(match('MacDemo, Alex', roster('MACDEMO, ALEX')), 'auto', [0]);
  is(match('MacDemo, Alex', roster('MCDEMO, ALEX')), 'unmatched', []);
});
t('multi-word surnames and forenames', () => {
  is(G.matchSwimmer(hytek('Van Der Demo, Mary Jane'), roster('VAN DER DEMO, MARY JANE'), DAY), 'auto', [0]);
  is(match('Demo, Mary', roster('DEMO, MARY JANE')), 'unmatched', []);
  is(match('Demo, Alex', roster('VAN DEMO, ALEX')), 'unmatched', []);
});

// ---------- twins, same names, left-out duplicates
t('twins with different forenames stay separate', () => { const r = roster('DEMO, ALEX', 'DEMO, ADAM'); is(match('Alex Demo', r), 'auto', [0]); is(match('Adam Demo', r), 'auto', [1]); });
t('same name, both in age range: ambiguous', () => is(match('Alex Demo', roster('DEMO, ALEX', ['Demo, Alex', 'Boys', '2015-02-20'])), 'ambiguous', [0, 1]));
t('same name, ages far apart: age picks one', () => is(match('Alex Demo', roster('DEMO, ALEX', ['Demo, Alex', 'Boys', '2010-01-10'])), 'auto', [0]));
t('left out as duplicate, no similar row: unmatched', () => is(match('Sam Demo', roster('DEMO, ALEX')), 'unmatched', []));
t('left out as duplicate, only an initial variant remains: confirm', () => is(match('Sam Demo', roster('DEMO, SAM J')), 'confirm', [0], 'initial'));

// ---------- gender and age
t('other gender is never offered', () => is(match('Alex Demo', roster(['DEMO, ALEX', 'Girls'])), 'unmatched', []));
t('same name boy and girl: each gets their own', () => { const r = roster('DEMO, ALEX', ['DEMO, ALEX', 'Girls']); is(match('Alex Demo', r), 'auto', [0]); is(match('Alex Demo', r, 12, 'Girls'), 'auto', [1]); });
t('age +/-1 auto, +/-2 confirm', () => { const r = roster('DEMO, ALEX'); [11, 12, 13].forEach(a => is(match('Alex Demo', r, a), 'auto', [0])); [10, 14].forEach(a => is(match('Alex Demo', r, a), 'confirm', [0])); });
t('birthday on the first day of the gala counts', () => { const r = roster(['DEMO, ALEX', 'Boys', '2015-03-13']); is(match('Alex Demo', r, 13), 'auto', [0]); is(match('Alex Demo', r, 10), 'confirm', [0]); });
t('bulk confirm never includes an age mismatch', () => assert.strictEqual(screen([sw('Alex Demo', 15)], roster('DEMO, ALEX')).bulk.length, 0));

// ---------- KNOWN WEAKNESSES: false or unsafe matches
// ---------- Stage 1: wrong matches
const two = (a, b, r, d) => screen([sw(a[0], a[1], 'Boys', 0), sw(b[0], b[1], 'Boys', 1)], r, d);
const held = s => { [...s.matches.values()].forEach(m => { assert.strictEqual(m.chosen, null); assert.strictEqual(m.reason, 'shared'); }); assert.strictEqual(s.bulk.length, 0); };
t('W1 two auto matches on one record: both manual', () => held(two(['Alex Demo', 12], ['Alex Demo', 12], roster('DEMO, ALEX'))));
t('W1 no-age PDF, same name twice: neither bulk-confirmable', () => held(two(['Alex Demo', null], ['Alex Demo', null], roster('DEMO, ALEX'))));
t('W1 auto plus initial variant on one record: both manual', () => held(two(['Alex Demo', 12], ['Alex J Demo', 12], roster('DEMO, ALEX'))));
t('W1 a choice already made withdraws a later auto match', () => {
  const m = new Map([[0, { status: 'confirm', candidates: [], chosen: 0 }], [1, { status: 'auto', candidates: [0], chosen: 0 }]]);
  G.blockShared(m); assert.strictEqual(m.get(0).chosen, 0); assert.strictEqual(m.get(1).chosen, null);
});
t('W2 swapped forename/surname: confirm, not bulk', () => {
  is(match('James, Thomas', roster('THOMAS, JAMES')), 'confirm', [0], 'order');
  is(match('Thomas James', roster('THOMAS, JAMES'), null), 'confirm', [0], 'order');
  assert.strictEqual(screen([sw('Alex J Demo')], roster('ALEX, DEMO')).bulk.length, 0);
});
t('W4 conflicting initials: offered, never bulk', () => [12, null].forEach(a => {
  is(match('Alex A Demo', roster('DEMO, ALEX B'), a), 'confirm', [0], 'conflict');
  assert.strictEqual(screen([sw('Alex A Demo', a)], roster('DEMO, ALEX B')).bulk.length, 0);
}));
t('W5 duplicate name: never auto or bulk', () => [['Sam Demo', 'DEMO, SAM'], ['Sam Demo', 'DEMO, SAM J']].forEach(([p, row]) => [12, null].forEach(a => {
  const s = screen([sw(p, a)], roster(row), ['Sam Demo']), m = s.matches.get(0);
  is(m, 'confirm', [0], 'duplicate'); assert.strictEqual(s.bulk.length, 0);
})));
weak('W3', '(accepted limitation) different forename/surname split: not auto', () => assert.notStrictEqual(match('Demo, Mary Jane', roster('JANE DEMO, MARY')).status, 'auto', 'auto-matched'));

// ---------- Stage 2: punctuation and accents
const both = (p, s, f) => { f(p, s); f(s, p); };
const same = (p, s) => both(p, s, (a, b) => is(match(a, roster(b)), 'auto', [0]));
const ask = (p, s) => both(p, s, (a, b) => [12, null].forEach(age => { is(match(a, roster(b), age), 'confirm', [0], 'spelling'); assert.strictEqual(screen([sw(a, age)], roster(b)).bulk.length, 0); }));
t('M1 apostrophe variants are the same', () => ['\u2019', '\u2018', '\u02bc', '\u00b4', '`'].forEach(q => same('O' + q + 'Demo, Alex', "O'Demo, Alex")));
t('M4 hyphen variants are the same', () => ['\u2010', '\u2011', '\u2013', '\u2212'].forEach(h => same('Demo' + h + 'Sample, Alex', 'Demo-Sample, Alex')));
t('M5 "J." and "J" are the same', () => { same('Demo, Alex J.', 'Demo, Alex J'); same('Demo, Alex A.J.', 'Demo, Alex A J'); is(match('Demo, Alex', roster('DEMO, ALEX J.')), 'confirm', [0], 'initial'); });
t('M2 missing accent: confirm one by one', () => { ask('Demo, Zoe', 'Demo, Zoë'); ask('Demo, Renee', 'Démo, Renée'); });
t('M3 hyphen against space: confirm one by one', () => { ask('Demo-Sample, Alex', 'Demo Sample, Alex'); ask('Demo, Jean-Luc', 'Demo, Jean Luc'); });
t('accent difference plus an initial is still one by one', () => is(match('Demo, Zoe J', roster('DEMO, ZOË')), 'confirm', [0], 'spelling'));
t('spelling suggestion respects age and gender', () => { is(match('Demo, Zoe', roster('DEMO, ZOË'), 16), 'unmatched', []); is(match('Demo, Zoe', roster(['DEMO, ZOË', 'Girls'])), 'unmatched', []); });
t('exact row still wins over an accent variant', () => is(match('Demo, Zoe', roster('DEMO, ZOË', 'DEMO, ZOE')), 'auto', [1]));
t('duplicate name is recognised across an accent', () => is(G.matchSwimmer(sw('Zoe Demo'), roster('DEMO, ZOE'), DAY, ['Zoë Demo']), 'confirm', [0], 'duplicate'));

// ---------- Stage 3: short forenames
const shortAsk = (p, s) => both(p, s, (a, b) => [12, null].forEach(age => { is(match(a, roster(b), age), 'confirm', [0], 'short'); assert.strictEqual(screen([sw(a, age)], roster(b)).bulk.length, 0); }));
t('prefix forms, both directions, one by one', () => { shortAsk('Sam Demo', 'Samuel Demo'); shortAsk('Max Demo', 'Maxwell Demo'); shortAsk('Ale Van Demo', 'Alex Van Demo'); });
t('listed forms, both directions', () => { shortAsk('Bill Demo', 'William Demo'); shortAsk('Ed Demo', 'Edward Demo'); shortAsk('Katie Demo', 'Catherine Demo'); });
t('under 3 letters is not a prefix form', () => is(match('Al Demo', roster('Alan Demo')), 'unmatched', []));
t('surname, gender and age must fit', () => {
  is(match('Sam Demo', roster('Samuel Sample')), 'unmatched', []);
  is(match('Sam Demo', roster(['Samuel Demo', 'Girls'])), 'unmatched', []);
  is(match('Sam Demo', roster('Samuel Demo'), 15), 'unmatched', []);
});
t('two short forms of one full name are not linked', () => is(match('Bill Demo', roster('Liam Demo')), 'unmatched', []));
t('exact row still wins', () => is(match('Sam Demo', roster('Samuel Demo', 'Sam Demo')), 'auto', [1]));
t('no age, exact and short form both offered, not bulk', () => { const r = roster('Sam Demo', 'Samuel Demo'); is(match('Sam Demo', r, null), 'confirm', [0, 1], 'noage'); assert.strictEqual(screen([sw('Sam Demo', null)], r).bulk.length, 0); });
t('duplicate name still reported', () => is(G.matchSwimmer(sw('Sam Demo'), roster('Samuel Demo'), DAY, ['Samuel Demo']), 'confirm', [0], 'duplicate'));

// ---------- after Stage 3
t('same record chosen by hand for two swimmers is flagged for both', () => {
  const m = new Map([[0, { chosen: 2 }], [1, { chosen: 2 }], [2, { chosen: 3 }], [3, { chosen: null }], [4, { chosen: null }]]);
  assert.deepStrictEqual([...G.sharedChoices(m)], [0, 1]);
});
t('dash and apostrophe variants are not "unreadable characters"', () => ['Mike\u2013November', 'O\u02bcDemo', 'Demo\u2010Sample'].forEach(n => {
  const p = G.parseAny(['1 ' + n + ', Max - Male - Age: 12 - Ind/Rel: 1 / 0', '#101 Boys 12 100 Free 1:10.00', 'Demo SC Total Individual Entries: 1 - Total Relays: 0']);
  assert.ok(!p.warnings.some(w => /unreadable/.test(w)), n);
}));

t('club PDF: surnames with dash or apostrophe variants are read', () => [['MIKE\u2013NOVEMBER', 'Mike\u2013November'], ['DEMO\u2010SAMPLE', 'Demo\u2010Sample'], ['O\u02bcDEMO', 'O\u02bcDemo'], ['O\u2018DEMO', 'O\u2018Demo']].forEach(([raw, out]) => assert.strictEqual(clubPdf('Max ' + raw).name, 'Max ' + out)));

console.log(pass + ' passed, ' + fail + ' failed, ' + known.length + ' known weaknesses');
known.forEach(k => console.log('  KNOWN ' + k));
changed.forEach(k => console.log('  NOW SAFE (turn into a normal test): ' + k));
process.exit(fail ? 1 : 0);
