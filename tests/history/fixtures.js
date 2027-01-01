// Synthetic Sheet rows. No real names, times or DOBs. "Squad"/"SE #" values are marker strings so tests can
// prove they never leave the Sheet.
'use strict';
const CODES = { '50 Free': '50 FS', '100 Free': '100 FS', '200 Free': '200 FS', '400 Free': '400 FS', '800 Free': '800 FS', '1500 Free': '1500 FS',
  '50 Back': '50 BK', '100 Back': '100 BK', '200 Back': '200 BK', '50 Breast': '50 BRST', '100 Breast': '100 BRST', '200 Breast': '200 BRST',
  '50 Fly': '50 FLY', '100 Fly': '100 FLY', '200 Fly': '200 FLY', '100 IM': '100 IM', '200 IM': '200 IM', '400 IM': '400 IM' };
const r2 = x => Math.round(x * 100) / 100;
const cumText = s => { if (!(s > 0)) return '00:00.00'; const m = Math.floor(s / 60), r = s - m * 60; return String(m).padStart(2, '0') + ':' + (r < 10 ? '0' : '') + r.toFixed(2); };
const day = iso => (iso ? new Date(iso + 'T00:00:00Z') : '');

// One Results row as the Sheet shows it. cum = cumulative seconds per 50m leg (0 = not recorded).
// Segment cells mimic the Sheet formula =IF(cum>0, cum - previousCum, 0) - float noise included - so a blank
// earlier cumulative leaves the WHOLE time in the next segment (the real-data hazard).
function resultRow({ rec, name, sex, event, date, course, cum }) {
  const pairs = Math.max(8, cum.length), row = new Array(6 + 2 * pairs).fill('');
  row[0] = rec == null ? '' : rec; row[1] = name; row[2] = sex || 'M'; row[3] = CODES[event] || event; row[4] = day(date); row[5] = course || 'SC';
  for (let i = 0; i < pairs; i++) {
    const c = cum[i] || 0;
    row[6 + 2 * i] = c > 0 ? c - (i ? (cum[i - 1] || 0) : 0) : 0;
    row[7 + 2 * i] = cumText(c);
  }
  return row;
}
// Even-ish cumulative for a distance, ending exactly on `time`.
const cumFor = (time, n, parts) => parts ? parts : Array.from({ length: n }, (_, i) => r2(time * (i + 1) / n));

const HEADER_B = ['Swimmer Full Name', 'Sex', 'DOB', 'Squad', 'SE #'];
const HEADER_R = ['Record', 'Name', 'Sex', 'Event', 'Date', 'Course'];
const PLACEHOLDER_B = ['-', '', '', '', ''];
const FILLER = n => Array.from({ length: n }, () => ['', '', '-', '', '', 'SC', 0, '00:00.00', 0, '00:00.00']);

// world: { basic: [[name, sex, dob, squad, se]...], swims: [{...resultRow args, bg?}...], filler }
function build(world) {
  const basic = [HEADER_B, PLACEHOLDER_B].concat(world.basic);
  const results = [HEADER_R, ['', '-', '-', '', '', 'SC']], bgs = [];
  world.swims.forEach(s => { results.push(s.raw || resultRow(s)); bgs[results.length - 1] = s.bg; });
  (world.filler === undefined ? FILLER(300) : FILLER(world.filler)).forEach(r => results.push(r));
  return { basic, results, bgs };
}

// A hand-made world covering the spec's section 12 cases.
function standardWorld() {
  const A = 'DEMO, ALEX', B = 'SAMPLE, BELLA', C = 'TESTA, CHRIS';
  return {
    basic: [
      [A, 'M', '02/03/2014', 'SQUAD-SECRET', '9999991'],
      [B, 'F', '10/01/2013', 'Former Swimmer', '9999992'],
      [C, 'M', '05/05/2011', 'SQUAD-SECRET', '9999993'],
      ['FORMER, FRED', 'M', '01/01/2005', 'Former Swimmer', '9999994'],
      ['NODOB, NINA', 'F', '', 'Junior', '9999995'],          // skipped: no DOB
      ['NOSEX, NICK', '', '01/01/2010', 'Junior', '9999996'], // skipped: no gender
    ],
    swims: [
      { rec: 1, name: A, event: '200 Free', date: '2026-05-10', cum: [37.05, 78.57, 120.15, 158.86] },
      { rec: 2, name: A, event: '200 Free', date: '2026-06-01', cum: [38, 80, 122, 160] },                  // slower: not the PB
      { rec: 3, name: A, event: '200 Free', date: '2026-05-10', course: 'LC', cum: cumFor(170, 4) },        // LC kept apart
      { rec: 5, name: A, event: '100 Free', date: '2026-03-01', cum: [33, 70] },                            // tie: earlier wins
      { rec: 9, name: A, event: '100 Free', date: '2026-04-01', cum: [34, 70] },
      { rec: 40, name: A, event: '800 Free', date: '2026-02-01', course: 'LC', cum: Array.from({ length: 16 }, (_, i) => r2(60 * (i + 1))) }, // 800: time only
      { rec: 20, name: B, event: '50 Back', date: '2026-05-10', cum: [44.5] },                              // heat
      { rec: 21, name: B, event: '50 Back', date: '2026-05-10', cum: [44.07] },                             // final, same day, faster
      { rec: 30, name: B, event: '100 Free', date: '2026-05-10', cum: [29, 60] },                           // same day, same time ...
      { rec: 31, name: B, event: '100 Free', date: '2026-05-10', cum: [31, 60] },                           // ... entered twice: first read kept
      { rec: 50, name: B, event: '100 Back', date: '2026-05-11', course: 'LC', cum: [0, 70] },              // real-data hazard: blank 50, whole time in 100 column
      { rec: 51, name: B, event: '200 Breast', date: '2026-05-11', cum: [0, 0, 0, 150] },                   // final time only
      { rec: 60, name: C, event: '100 Back', date: '', cum: [40, 80] },                                     // undated ...
      { rec: 61, name: C, event: '100 Back', date: '2026-02-01', cum: [39, 80] },                           // ... ties a dated swim: undated is first
      { rec: 62, name: C, event: '400 IM', date: '2026-04-04', cum: [44.1, 94.3, 149.6, 199.5, 247.5, 295.2, 345.3, 390.4] },
      { rec: 63, name: C, event: '200 Free', date: '2026-04-04', cum: cumFor(120, 4), bg: '#ffff00' },      // DQ: skipped
      { rec: 70, name: 'NOBODY, UNKNOWN', event: '50 Free', date: '2026-04-04', cum: [30] },               // not in Basic Data
      { rec: 80, name: C, event: '50 Free', date: '2026-04-05', cum: [30] },
      { rec: 81, name: 'FORMER, FRED', event: '50 Free', date: '2026-04-05', cum: [27.5] },
    ],
  };
}
module.exports = { resultRow, cumFor, build, standardWorld, cumText, day, r2, CODES, FILLER };
