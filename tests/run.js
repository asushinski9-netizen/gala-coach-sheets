const assert = require('assert'); const G = require('../src/core.js'); const fs = require('fs');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL', n, '\n  ', e.message); } };
const ids = a => a.map(x => x.eventId).join(',');
const E = (eventId, swimmerOrder, entryIdx = 0) => ({ eventId, swimmerOrder, entryIdx, name: eventId + '/' + swimmerOrder });

// ---- event sorting
t('numeric', () => assert.strictEqual(ids(G.sortEntries([E('525',0),E('103',1),E('9',2),E('101',3)])), '9,101,103,525'));
t('alphabetic', () => assert.strictEqual(ids(G.sortEntries([E('C',0),E('a',1),E('B',2)])), 'a,B,C'));
t('alphanumeric natural', () => assert.strictEqual(ids(G.sortEntries([E('B10',0),E('A2',1),E('A10',2),E('B1',3),E('A1',4)])), 'A1,A2,A10,B1,B10'));
t('numbers before letters', () => assert.strictEqual(ids(G.sortEntries([E('A1',0),E('7',1),E('X',2)])), '7,A1,X'));
t('leading zeros preserved + deterministic', () => {
  const r = G.sortEntries([E('101',0),E('0101',1),E('07',2),E('7',3)]);
  assert.strictEqual(ids(r), '07,7,0101,101');
  assert.strictEqual(ids(G.sortEntries(r.slice().reverse().map((x,i)=>({...x,swimmerOrder:x.swimmerOrder})))), '07,7,0101,101');
});
t('huge numbers do not overflow', () => assert.ok(G.cmpEventId('99999999999999999999', '100000000000000000000') < 0));
t('same event keeps PDF swimmer order', () => assert.strictEqual(G.sortEntries([E('101',5),E('103',1),E('101',2),E('101',9)]).filter(e => e.eventId === '101').map(e => e.swimmerOrder).join(), '2,5,9'));
t('sorting does not mutate input or IDs', () => { const a = [E('B2',0),E('A1',1)], c = JSON.stringify(a); G.sortEntries(a); assert.strictEqual(JSON.stringify(a), c); });
t('selected out of order still prints in event order', () => assert.strictEqual(ids(G.sortEntries([E('631',3),E('101',1),E('525',2)])), '101,525,631'));

// ---- PDF parsing (synthetic text identical in structure to HY-TEK output)
const LINES = fs.readFileSync(__dirname + '/synthetic_lines.txt', 'utf8').split('\n');
t('parse meta', () => { const p = G.parseEntries(LINES); assert.deepStrictEqual(p.meta, { name: 'Example SC Demo Winter Meet 2026', dateFrom: '2026-12-19', dateTo: '2026-12-20', club: 'Demo Swimming Club', courseHint: '' }); });
t('parse swimmers and entries', () => {
  const p = G.parseEntries(LINES); assert.strictEqual(p.errors.length, 0, p.errors.join('|')); assert.strictEqual(p.swimmers.length, 3); assert.strictEqual(p.total, 4);
  const a = p.swimmers[0]; assert.strictEqual(a.name, 'Alex Demo'); assert.strictEqual(a.gender, 'Boys'); assert.strictEqual(a.age, 12);
  assert.deepStrictEqual(a.entries.map(e => [e.eventId, e.eventDesc, e.entryTime]), [['525','Boys 10&O 200 Free','2:40.10'],['631','Boys 10&O 100 Free','1:11.50']]);
});
t('page-header repeats are ignored', () => { const p = G.parseEntries(LINES.concat(LINES.slice(0, 4))); assert.strictEqual(p.meta.club, 'Demo Swimming Club'); });
t('count mismatch is an error', () => { const bad = LINES.map(l => l.replace('Ind/Rel: 2 / 0', 'Ind/Rel: 3 / 0')); assert.ok(G.parseEntries(bad).errors.some(e => /says 3/.test(e))); });
t('footer mismatch is an error', () => assert.ok(G.parseEntries(LINES.map(l => l.replace('Entries: 4', 'Entries: 7'))).errors.some(e => /total is 7/.test(e))));
t('unreadable entry line is an error', () => assert.ok(G.parseEntries(LINES.map(l => l.replace('Boys 10&O 100 Free', 'Boys 100 Free'))).errors.length > 0));
t('not an HY-TEK PDF is fatal', () => assert.ok(G.parseEntries(['hello', 'world']).fatal));
t('relays are warned', () => assert.ok(G.parseEntries(LINES.map(l => l.replace('Ind/Rel: 1 / 0', 'Ind/Rel: 1 / 2'))).warnings.some(w => /relay/.test(w))));
t('NT entry time becomes blank', () => assert.strictEqual(G.parseEntries(LINES.map(l => l.replace('3:20.00', 'NT'))).swimmers[2].entries[0].entryTime, ''));
t('lineify joins PDF.js fragments', () => { const l = G.lineify([{str:'1',x:10,y:100},{str:'Smith',x:30,y:100},{str:', Jo',x:60,y:100},{str:'next',x:10,y:80}]); assert.deepStrictEqual(Array.from(l), ['1 Smith, Jo', 'next']); });
t('lineify tolerates tiny y offsets', () => assert.strictEqual(G.lineify([{str:'A',x:1,y:100},{str:'B',x:50,y:101.5}]).length, 1));

// ---- matching
const R = (name, dob, gender = 'Boys') => ({ name, dob, gender });
const D = '2026-12-19';
t('exact + reversed name format', () => { const m = G.matchSwimmer({ name: 'Alex Demo', gender: 'Boys', age: 12 }, [R('Demo, Alex', '2014-03-02')], D); assert.strictEqual(m.status, 'auto'); assert.strictEqual(m.chosen, 0); });
t('age tolerance +/-1', () => assert.strictEqual(G.matchSwimmer({ name: 'A B', gender: 'Boys', age: 13 }, [R('A B', '2014-03-02')], D).status, 'auto'));
t('age out of range needs confirmation, nothing attached', () => { const m = G.matchSwimmer({ name: 'A B', gender: 'Boys', age: 15 }, [R('A B', '2014-03-02')], D); assert.strictEqual(m.status, 'confirm'); assert.strictEqual(m.chosen, null); });
t('two plausible people is ambiguous', () => { const m = G.matchSwimmer({ name: 'A B', gender: 'Girls', age: 12 }, [R('A B', '2014-01-10', 'Girls'), R('A B', '2014-02-20', 'Girls')], D); assert.strictEqual(m.status, 'ambiguous'); assert.strictEqual(m.chosen, null); });
t('different gender not matched', () => assert.strictEqual(G.matchSwimmer({ name: 'A B', gender: 'Girls', age: 12 }, [R('A B', '2014-03-02')], D).status, 'unmatched'));
t('unmatched', () => assert.strictEqual(G.matchSwimmer({ name: 'Z Z', gender: 'Boys', age: 12 }, [R('A B', '2014-03-02')], D).status, 'unmatched'));
t('age calc', () => { assert.strictEqual(G.ageOn('2014-12-20', D), 11); assert.strictEqual(G.ageOn('2014-12-19', D), 12); });

// ---- sheet model
const en = d => ({ distance: d });
t('200m: overall + 4 segments', () => { const s = G.buildSheet(en(200), { time: '2:38.86', segments: [37.05,41.52,41.58,38.71], cumulative: [37.05,78.57,120.15,158.86] }); assert.deepStrictEqual(s.labels, ['50m','100m','150m','200m']); assert.strictEqual(s.pbOverall, '2:38.86'); assert.deepStrictEqual(s.pbSplits, ['37.05','41.52','41.58','38.71']); assert.strictEqual(s.status, 'ok'); });
t('100m has 50m and 100m columns', () => assert.deepStrictEqual(G.buildSheet(en(100), { time: '1:10.92', segments: [33.8, 37.12] }).labels, ['50m','100m']));
t('50m has no split columns', () => { const s = G.buildSheet(en(50), { time: '44.07' }); assert.deepStrictEqual(s.labels, []); assert.strictEqual(s.pbOverall, '44.07'); });
t('400m has 8 columns', () => assert.strictEqual(G.buildSheet(en(400), { time: '6:30.40', segments: [44.1,50.2,55.3,49.9,48.0,47.7,50.1,45.1] }).labels.length, 8));
t('PB without splits', () => { const s = G.buildSheet(en(200), { time: '2:58.20', segments: [0,0,0,0], cumulative: [] }); assert.strictEqual(s.status, 'none'); assert.deepStrictEqual(s.pbSplits, ['','','','']); assert.strictEqual(s.pbOverall, '2:58.20'); });
t('no PB leaves everything blank', () => { const s = G.buildSheet(en(200), null); assert.strictEqual(s.status, 'nopb'); assert.strictEqual(s.pbOverall, ''); });
t('missing middle split: later split blanked, flagged', () => { const s = G.buildSheet(en(200), { time: '3:01.00', segments: [44.0,0,46.1,45.7], cumulative: [44.0,0,135.3,181.0] }); assert.strictEqual(s.status, 'incomplete'); assert.deepStrictEqual(s.pbSplits, ['44.00','','','45.70']); });
t('splits not adding up are all blanked', () => { const s = G.buildSheet(en(100), { time: '1:05.00', segments: [31.0, 30.0] }); assert.strictEqual(s.status, 'mismatch'); assert.deepStrictEqual(s.pbSplits, ['','']); });
t('missing final split only is partial, kept', () => { const s = G.buildSheet(en(200), { time: '2:40.00', segments: [40,40,40,0], cumulative: [40,80,120,0] }); assert.strictEqual(s.status, 'partial'); assert.deepStrictEqual(s.pbSplits, ['40.00','40.00','40.00','']); });
t('time formatting', () => { assert.strictEqual(G.fmt(158.86), '2:38.86'); assert.strictEqual(G.fmt(61.2), '1:01.20'); assert.strictEqual(G.fmt(37.05), '37.05'); assert.strictEqual(G.toSec('2:38.86'), 158.86); });

// ---- county QT / CT
const QT = G.sanitiseQT({ meta: { title: 'Test Champs 2027', dateFrom: '2027-02-06', dateTo: '2027-02-14' }, times: [
  { gender: 'Boys', course: 'Long Course', event: '200 Free', age: '12', qualify: 150.0, consider: 156.0 },
  { gender: 'Boys', course: 'Short Course', event: '200 Free', age: '12', qualify: 148.0, consider: 154.0 },
  { gender: 'Boys', course: 'Short Course', event: '100 Free', age: '10+11', qualify: 70.0, consider: null },
  { gender: 'Girls', course: 'Short Course', event: '200 Free', age: '17+', qualify: 160.0, consider: 150.0 },
  { gender: 'Boys', course: 'Short Course', event: '50 Free', age: '13', qualify: null, consider: null } ] });
t('sanitise drops rows with no standard', () => { assert.strictEqual(QT.times.length, 4); assert.strictEqual(QT.skipped, 1); });
t('age band from DOB at end of champs year', () => { const m = QT.meta; assert.strictEqual(G.qtBracket('2015-03-02', m, '2026-12-15'), '12'); assert.strictEqual(G.qtBracket('2016-12-31', m, '2026-12-15'), '10+11'); assert.strictEqual(G.qtBracket('2010-01-01', m, '2026-12-15'), '17+'); });
t('after the champs, band uses the following year', () => assert.strictEqual(G.qtBracket('2015-03-02', QT.meta, '2027-03-01'), '13'));
t('no champs date or DOB -> no band', () => { assert.strictEqual(G.qtBracket('2015-03-02', {}, '2026-12-15'), null); assert.strictEqual(G.qtBracket('', QT.meta, '2026-12-15'), null); });
const REC = { dob: '2015-03-02', gender: 'Boys' }, EV = { eventName: '200 Free' };
t('QT/CT lookup by course', () => { const a = G.qtStandards(QT, REC, EV, 'S', '2026-12-15'), b = G.qtStandards(QT, REC, EV, 'L', '2026-12-15'); assert.deepStrictEqual([a.qual, a.cons], [148, 154]); assert.deepStrictEqual([b.qual, b.cons], [150, 156]); });
t('faster value is QT even if file has them swapped', () => { const s = G.qtStandards(QT, { dob: '2009-05-05', gender: 'Girls' }, EV, 'S', '2026-12-15'); assert.deepStrictEqual([s.qual, s.cons], [150, 160]); });
t('missing CT stays blank', () => { const s = G.qtStandards(QT, { dob: '2016-01-01', gender: 'Boys' }, { eventName: '100 Free' }, 'S', '2026-12-15'); assert.strictEqual(s.cons, null); assert.strictEqual(G.standardRows(s, '1:15.00').ct, ''); });
t('statuses: not loaded / unmatched / no row', () => { assert.strictEqual(G.qtStandards(null, REC, EV, 'S', '2026-12-15').status, 'noqt'); assert.strictEqual(G.qtStandards(QT, null, EV, 'S', '2026-12-15').status, 'nodob'); assert.strictEqual(G.qtStandards(QT, REC, { eventName: '400 IM' }, 'S', '2026-12-15').status, 'norow'); });
t('wrong gender is not used', () => assert.strictEqual(G.qtStandards(QT, { dob: '2015-03-02', gender: 'Girls' }, EV, 'S', '2026-12-15').status, 'norow'));
t('delta = PB minus standard, signed', () => { const r = G.standardRows(G.qtStandards(QT, REC, EV, 'S', '2026-12-15'), '2:38.86'); assert.deepStrictEqual([r.qt, r.ct, r.dQt, r.dCt], ['2:28.00', '2:34.00', '+10.86', '+4.86']); const f = G.standardRows(G.qtStandards(QT, REC, EV, 'S', '2026-12-15'), '2:25.50'); assert.deepStrictEqual([f.dQt, f.dCt], ['-2.50', '-8.50']); });
t('delta of exactly zero and large deltas', () => { assert.strictEqual(G.fmtDelta(0), '0.00'); assert.strictEqual(G.fmtDelta(0.004), '0.00'); assert.strictEqual(G.fmtDelta(65.2), '+1:05.20'); assert.strictEqual(G.fmtDelta(-7.66), '-7.66'); });
t('no PB -> standards shown, deltas blank', () => { const r = G.standardRows(G.qtStandards(QT, REC, EV, 'S', '2026-12-15'), ''); assert.deepStrictEqual([r.qt, r.dQt, r.dCt], ['2:28.00', '', '']); });
t('no standards -> everything blank', () => assert.deepStrictEqual(G.standardRows({ status: 'nodob' }, '2:38.86'), { qt: '', ct: '', dQt: '', dCt: '' }));

// ---- strip layout + page packing
t('strip spec per distance', () => {
  const s = d => G.stripSpec(d);
  assert.deepStrictEqual([s(50).cols, s(50).used, s(50).big], [4, 0, false]);
  assert.deepStrictEqual([s(100).cols, s(100).used], [4, 2]);
  assert.deepStrictEqual([s(200).cols, s(200).used, s(200).height], [4, 4, 46.5]);
  assert.deepStrictEqual([s(400).cols, s(400).used, s(400).big, s(400).height], [8, 8, true, 69]);
  assert.strictEqual(s(300).used, 6); assert.strictEqual(s(800).supported, false); assert.strictEqual(s(1500).supported, false);
});
t('no PB row: strip is one row shorter and has 3 rows', () => { const a = G.stripSpec(200, false), b = G.stripSpec(400, false); assert.deepStrictEqual([a.rows, a.hasPb, a.height], [3, false, 36]); assert.deepStrictEqual([b.rows, b.height], [3, 58.5]); assert.deepStrictEqual([G.stripSpec(200).rows, G.stripSpec(200, true).height], [4, 46.5]); });
const it = (id, h) => ({ id, h });
t('six single strips fill exactly one page', () => assert.deepStrictEqual(G.packPages(Array.from({ length: 6 }, (_, i) => it(i, 46.5))).map(p => p.length), [6]));
t('seventh strip starts a new page', () => assert.deepStrictEqual(G.packPages(Array.from({ length: 7 }, (_, i) => it(i, 46.5))).map(p => p.length), [6, 1]));
t('400m strip + 4 singles share a page; a 5th single does not fit', () => assert.deepStrictEqual(G.packPages([it(1,46.5),it(2,46.5),it(3,46.5),it(4,46.5),it(5,67),it(6,46.5)]).map(p => p.map(x => x.id).join('')), ['12345', '6']));
t('shorter no-PB strips pack more per page, still in order', () => { const items = Array.from({ length: 7 }, (_, i) => ({ id: i, h: G.stripSpec(100, false).height })); const pg = G.packPages(items); assert.deepStrictEqual(pg.map(p => p.length), [7]); assert.deepStrictEqual(pg[0].map(x => x.id), [0, 1, 2, 3, 4, 5, 6]); });
t('packing never reorders items', () => { const items = Array.from({ length: 20 }, (_, i) => it(i, i % 3 === 0 ? 67 : 46.5)); assert.deepStrictEqual([].concat(...G.packPages(items)).map(x => x.id), items.map(x => x.id)); });
t('no page exceeds capacity; empty input', () => { G.packPages(Array.from({ length: 30 }, (_, i) => it(i, i % 4 === 0 ? 67 : 46.5))).forEach(p => assert.ok(p.reduce((a, x) => a + x.h, 0) <= 281 + 1e-9)); assert.deepStrictEqual(G.packPages([]), []); });
t('event-ordered selection packs in event order', () => { const sorted = G.sortEntries([E('631',2),E('101',1),E('525',0)]); assert.deepStrictEqual(G.packPages(sorted.map(e => ({ e, h: 46.5 })))[0].map(x => x.e.eventId), ['101', '525', '631']); });

// ---- second PDF layout: "Club accepted entries" (no ages)
const CL = fs.readFileSync(__dirname + '/synthetic_club_lines.txt', 'utf8').split('\n');
t('layout detection', () => { assert.strictEqual(G.parseAny(LINES).layout, 'HY-TEK entry list'); assert.strictEqual(G.parseAny(CL).layout, 'Club accepted entries'); assert.ok(G.parseAny(['hello', 'world']).fatal); });
t('club layout: meta', () => { const p = G.parseAny(CL); assert.deepStrictEqual(p.meta, { name: 'DEMO SPRING QUALIFIER 2027', dateFrom: '2027-03-13', dateTo: '2027-03-14', club: 'Demo Club' }); });
t('club layout: counts reconcile, no errors', () => { const p = G.parseAny(CL); assert.deepStrictEqual(p.errors, []); assert.strictEqual(p.swimmers.length, 4); assert.strictEqual(p.total, 8); });
t('club layout: names, gender, title-cased surnames', () => { const p = G.parseAny(CL); assert.deepStrictEqual(p.swimmers.map(s => s.name), ['Alex Demo', 'Bella Sample', "Jean-Luc Van Der Berg-O'Neill", 'Mary Jane McDonald']); assert.deepStrictEqual(p.swimmers.map(s => s.gender), ['Boys', 'Girls', 'Boys', 'Girls']); assert.strictEqual(p.swimmers[0].age, null); });
t('club layout: entries keep ID, description, session; strokes mapped', () => { const e = G.parseAny(CL).swimmers[0].entries; assert.deepStrictEqual(e.map(x => [x.eventId, x.eventDesc, x.eventName, x.entryTime, x.session]), [['101', 'Open/Male 100m IM', '100 IM', '1:24.65', '01'], ['203', 'Open/Male 100m Breaststroke', '100 Breast', '1:36.70', '02']]); });
t('club layout: NT becomes blank', () => assert.strictEqual(G.parseAny(CL).swimmers[1].entries[1].entryTime, ''));
t('club layout: swimmer count mismatch is an error', () => assert.ok(G.parseAny(CL.map(l => l.replace('4 swimmers', '5 swimmers'))).errors.some(e => /5 swimmers/.test(e))));
t('club layout: entry count mismatch is an error', () => assert.ok(G.parseAny(CL.map(l => l.replace('8 accepted', '9 accepted'))).errors.some(e => /9 accepted/.test(e))));
t('club layout: unreadable line is an error, never silently attached', () => assert.ok(G.parseAny(CL.concat(['203 | Open/Male 100m Breaststroke 1:36.70'])).errors.some(e => /Could not read/.test(e))));
t('club layout: unknown stroke is an error', () => assert.ok(G.parseAny(CL.map(l => l.replace('Backstroke', 'Sidestroke'))).errors.some(e => /unrecognised stroke/.test(e))));
t('club layout: a swimmer name that is not recognised is caught by the counts', () => { const p = G.parseAny(CL.map(l => l === 'Bella SAMPLE' ? 'BELLA SAMPLE' : l)); assert.ok(p.errors.length > 0); });
t('club layout: single-day date and unknown date', () => { assert.deepStrictEqual([G.parseAny(CL.map(l => l.replace(/Saturday 13th.*\|/, 'Sunday 14th March 2027 |'))).meta.dateFrom, G.parseAny(CL.map(l => l.replace(/Saturday 13th.*\|/, 'Some day |'))).meta.dateFrom], ['2027-03-14', '']); });
t('title casing', () => { assert.strictEqual(G.titleCase('MCDONALD'), 'McDonald'); assert.strictEqual(G.titleCase("O'NEILL"), "O'Neill"); assert.strictEqual(G.titleCase('SMITH-JONES'), 'Smith-Jones'); });
t('no age in PDF: never auto-matches, even with one candidate', () => { const m = G.matchSwimmer({ name: 'Alex Demo', gender: 'Boys', age: null }, [R('Demo, Alex', '2014-03-02')], D); assert.strictEqual(m.status, 'confirm'); assert.strictEqual(m.chosen, null); assert.deepStrictEqual(m.candidates, [0]); assert.strictEqual(m.reason, 'noage'); });
t('no age: wrong gender or no name match is unmatched; twins both offered', () => { assert.strictEqual(G.matchSwimmer({ name: 'A B', gender: 'Girls', age: null }, [R('A B', '2014-03-02')], D).status, 'unmatched'); assert.deepStrictEqual(G.matchSwimmer({ name: 'A B', gender: 'Girls', age: null }, [R('A B', '2014-01-10', 'Girls'), R('A B', '2014-02-20', 'Girls')], D).candidates, [0, 1]); });
t('age on sheet: PDF age if present, else from DOB on the gala date, else blank', () => { assert.strictEqual(G.displayAge({ age: 12 }, { dob: '2010-01-01' }, D), 12); assert.strictEqual(G.displayAge({ age: null }, { dob: '2014-03-02' }, D), 12); assert.strictEqual(G.displayAge({ age: null }, null, D), null); });

// ---- HY-TEK variants: single-date titles, "Team" header, course hint, Prelims, relays, multi-club files
const MC = fs.readFileSync(__dirname + '/synthetic_multiclub_lines.txt', 'utf8').split('\n');
const ONE = ["Example Squad HY-TEK's MEET MANAGER 8.0 - 05/09/2026 Page 5", 'Demo Season Opener 2026 - 26/09/2026', 'Team Entries - All Events', 'Demo Swimming Club-LD',
  ' 1 Sampleton, Robin A - Male - Age: 11 - Ind/Rel: 1 / 0', '#2 Boys 9&O 100 Back 1:37.10', 'Demo Swimming Club-LD Total Individual Entries: 1 - Total Relays: 0'];
t('single-date title is read', () => { const p = G.parseEntries(ONE); assert.deepStrictEqual([p.meta.name, p.meta.dateFrom, p.meta.dateTo], ['Demo Season Opener 2026', '2026-09-26', '2026-09-26']); });
t('"Team Entries" header does not become the club; club comes from the heading, LSC code removed', () => assert.strictEqual(G.parseEntries(ONE).meta.club, 'Demo Swimming Club'));
t('course hint from the title only when it says Long/Short Course', () => { assert.strictEqual(G.parseEntries(ONE.map(l => l.replace('Season Opener', 'Long Course Sprint'))).meta.courseHint, 'L'); assert.strictEqual(G.parseEntries(ONE.map(l => l.replace('Season Opener', 'Short Course Open'))).meta.courseHint, 'S'); assert.strictEqual(G.parseEntries(ONE).meta.courseHint, ''); assert.strictEqual(G.parseEntries(ONE.map(l => l.replace('Season Opener', 'Hillingdon SC Open'))).meta.courseHint, ''); });
t('middle initial kept in the name, entry still read', () => { const p = G.parseEntries(ONE); assert.strictEqual(p.swimmers[0].name, 'Robin A Sampleton'); assert.strictEqual(p.total, 1); });
t('Prelims suffix is read and kept', () => { const e = G.parseEntries(MC.slice(0, 11)).swimmers[0].entries[0]; assert.deepStrictEqual([e.eventId, e.eventName, e.stage, e.entryTime], ['101', '50 Free', 'Prelims', '33.02']); });
t('multi-club file is split into sections, nothing attached to the wrong club', () => { const p = G.parseEntries(MC); assert.strictEqual(p.multi, true); assert.deepStrictEqual(p.clubs.map(c => [c.name, c.swimmers, c.entries, c.declared]), [['Alpha Swimming Club', 2, 3, 3], ['Broomfield Park SC', 2, 4, 4], ['Zed Aquatics', 1, 1, 1]]); assert.strictEqual(p.swimmers.length, 0); });
t('selectClub gives only that club, reconciled, relays skipped and warned', () => { const a = G.selectClub(G.parseEntries(MC), 0); assert.deepStrictEqual(a.errors, []); assert.strictEqual(a.swimmers.length, 2); assert.strictEqual(a.total, 3); assert.ok(a.warnings.some(w => /Relay entries were skipped/.test(w))); assert.strictEqual(a.meta.club, 'Alpha Swimming Club'); const b = G.selectClub(G.parseEntries(MC), 1); assert.deepStrictEqual(b.swimmers.map(s => s.name), ['Demo A Alex', 'Sam Testfield']); assert.strictEqual(b.swimmers[0].order, 0); assert.strictEqual(b.chosen, 1); assert.deepStrictEqual(b.errors, []); });
t('individual entries on the same line as a relay entry are kept; the relay is skipped and warned', () => { const b = G.selectClub(G.parseEntries(MC), 1), e = b.swimmers[1].entries; assert.deepStrictEqual(e.map(x => x.eventId), ['403', '503']); assert.ok(b.warnings.some(w => /Relay entries were skipped/.test(w))); });
t('relay lines never create or extend a swimmer', () => assert.strictEqual(G.selectClub(G.parseEntries(MC), 0).swimmers[1].entries.length, 1));
t('count mismatch inside a multi-club file is reported for the chosen club', () => assert.ok(G.selectClub(G.parseEntries(MC.map(l => l.replace('Entries: 4 - Total Relays: 1', 'Entries: 5 - Total Relays: 1'))), 1).errors.some(e => /total is 5/.test(e))));
t('stray f glyph is repaired and counted', () => { const l = G.lineify([{ str: 'Test', x: 1, y: 10 }, { str: '\u03d0', x: 20, y: 10 }, { str: 'ield, Sam', x: 30, y: 10 }, { str: 'Broom \u03d0 ield Park SC', x: 1, y: 40 }]); assert.deepStrictEqual(Array.from(l), ['Broomfield Park SC', 'Testfield, Sam']); assert.strictEqual(l.repairs, 2); });
t('unreadable characters in names are warned', () => { const p = G.parseEntries(ONE.map(l => l.replace('Robin A', 'Laur\u03b2nce A'))); assert.ok(p.warnings.some(w => /unreadable characters/.test(w))); });
t('relay with a long age group (17 & Over) and Open/Male is skipped quietly', () => { const L2 = MC.slice(); L2.splice(9, 0, "3 Alpha Swimming Club - 'B' #209 Open/Male 17 & Over 4x100 Free Relay 3:29.46"); const a = G.selectClub(G.parseEntries(L2), 0); assert.deepStrictEqual(a.errors, []); assert.strictEqual(a.swimmers.length, 2); });
// ---- club suggestions
const CL3 = ['Alpha Swimming Club', 'Broomfield Park SC', 'Zed Aquatics'].map(name => ({ name }));
const top = (names, clubs) => (G.suggestClubs(clubs || CL3, names)[0] || {});
t('club: exact / ignoring "Swimming Club" and "SC" = 3', () => { assert.deepStrictEqual([top(['Broomfield Park Swimming Club']).score, top(['Broomfield Park SC']).score, top(['broomfield park']).score], [3, 3, 3]); });
t('club: shorter or longer name = 2 (suggest, confirm)', () => { assert.deepStrictEqual([top(['Broomfield']).score, top(['Broomfield Park Swimming Club Ltd']).score], [2, 2]); });
t('club: abbreviation BPSC = 2; alias list is searched', () => { assert.strictEqual(top(['BPSC']).score, 2); assert.strictEqual(top(['Nope', 'bpsc']).score, 2); });
t('club: unknown code gives no suggestion unless it is printed or aliased', () => { assert.strictEqual(top(['BROL']).score, undefined); assert.strictEqual(top(['BROL'], [{ name: 'BROL' }]).score, 3); });
t('club: no names or non-matching names = no suggestion', () => { assert.deepStrictEqual(G.suggestClubs(CL3, []), []); assert.deepStrictEqual(G.suggestClubs(CL3, ['Hounslow']), []); });
t('club: two possible clubs are both suggested (never guessed)', () => assert.strictEqual(G.suggestClubs([{ name: 'Broomfield Park SC' }, { name: 'Broomfield Dolphins' }], ['Broomfield']).length, 2));
t('club: LSC code in the heading is ignored', () => assert.strictEqual(top(['Broomfield Park Swimming Club'], [{ name: 'Broomfield Park Swimming Club-LD' }]).score, 3));
// ---- initials-tolerant matching (always needs confirmation)
t('initial in the PDF name: confirm, never auto', () => { const m = G.matchSwimmer({ name: 'Robin A Sampleton', gender: 'Boys', age: 11 }, [R('Sampleton, Robin', '2015-05-05')], D); assert.strictEqual(m.status, 'confirm'); assert.strictEqual(m.reason, 'initial'); assert.deepStrictEqual(m.candidates, [0]); assert.strictEqual(m.chosen, null); });
t('initial in the roster name works the same way', () => assert.strictEqual(G.matchSwimmer({ name: 'Robin Sampleton', gender: 'Boys', age: 11 }, [R('Robin A Sampleton', '2015-05-05')], D).status, 'confirm'));
t('exact name still auto-matches; initial variant with wrong age or gender is unmatched', () => { assert.strictEqual(G.matchSwimmer({ name: 'Robin A Sampleton', gender: 'Boys', age: 11 }, [R('Robin A Sampleton', '2015-05-05')], D).status, 'auto'); assert.strictEqual(G.matchSwimmer({ name: 'Robin A Sampleton', gender: 'Boys', age: 16 }, [R('Sampleton, Robin', '2015-05-05')], D).status, 'unmatched'); assert.strictEqual(G.matchSwimmer({ name: 'Robin A Sampleton', gender: 'Girls', age: 11 }, [R('Sampleton, Robin', '2015-05-05')], D).status, 'unmatched'); });
t('different forenames are never merged by initial stripping', () => assert.strictEqual(G.matchSwimmer({ name: 'Adam M Mock', gender: 'Boys', age: 12 }, [R('Aiden H Mock', '2014-05-05')], D).status, 'unmatched'));

console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
