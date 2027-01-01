// Gala Coach Sheets - core logic (no DOM). Works in the browser (window.Gala) and Node (require).
(function (root) {
'use strict';

// ---------- Event ID sorting (natural, alphanumeric, never alters the ID) ----------
const tok = s => String(s).match(/\d+|\D+/g) || [];
const strip0 = s => s.replace(/^0+(?=\d)/, '');
function cmpNum(a, b) { a = strip0(a); b = strip0(b); return (a.length - b.length) || (a < b ? -1 : a > b ? 1 : 0); }
function cmpEventId(x, y) {
  const a = tok(x), b = tok(y);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const na = /^\d/.test(a[i]), nb = /^\d/.test(b[i]);
    if (na && nb) { const c = cmpNum(a[i], b[i]); if (c) return c; }
    else if (na !== nb) return na ? -1 : 1;            // numbers before letters
    else { const p = a[i].toLowerCase(), q = b[i].toLowerCase(); if (p !== q) return p < q ? -1 : 1; }
  }
  if (a.length !== b.length) return a.length - b.length; // shorter prefix first
  return x < y ? -1 : x > y ? 1 : 0;                     // raw tie-break: deterministic
}
// Ascending event ID; within an event, original PDF swimmer order (then PDF entry order).
function sortEntries(list) {
  return list.map((e, i) => ({ e, i }))
    .sort((p, q) => cmpEventId(p.e.eventId, q.e.eventId) || p.e.swimmerOrder - q.e.swimmerOrder || p.e.entryIdx - q.e.entryIdx || p.i - q.i)
    .map(o => o.e);
}

// ---------- Times ----------
function toSec(t) {
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(String(t == null ? '' : t).trim());
  return m ? (m[1] ? +m[1] * 60 : 0) + parseFloat(m[2]) : null;
}
function fmt(sec) {
  if (!(sec > 0)) return '';
  const r = Math.round(sec * 100) / 100, m = Math.floor(r / 60), s = (r - m * 60).toFixed(2);
  return m > 0 ? m + ':' + (s < 10 ? '0' + s : s) : s;
}

// ---------- PDF text items -> lines ----------
function lineify(items) {
  const rows = [];
  items.filter(i => i.str && i.str.trim()).forEach(i => {
    let r = rows.find(r => Math.abs(r.y - i.y) <= 3);
    if (!r) rows.push(r = { y: i.y, parts: [] });
    r.parts.push(i);
  });
  let repairs = 0;   // some PDF fonts emit the letter "f" as the Greek symbol U+03D0, with stray spaces ("Demo\u03d0 ield" = "Demofield")
  const out = rows.sort((a, b) => b.y - a.y)
    .map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.str.trim()).join(' ').replace(/\s*\u03d0\s*/g, () => (repairs++, 'f')).replace(/\s+,/g, ',').replace(/\s+/g, ' '));
  out.repairs = repairs; return out;
}

// ---------- HY-TEK "Entry List by Team" parser ----------
const SW_RE = /^\s*(\d+)\s+(.+?)\s*,\s*(.+?)\s+-\s+(Male|Female)\s+-\s+Age:\s*(\d+)\s+-\s+Ind\/Rel:\s*(\d+)\s*\/\s*(\d+)/;
const EN_RE = /#(\S+)\s+((?:Boys|Girls|Mixed|Men|Women|Open(?:\/(?:Male|Female))?)\s+\S+\s+(\d+)\s+(Free|Back|Breast|Fly|IM))(?:\s+(Prelims|Finals|Timed Finals|Semi-?Finals))?\s+(\d+:\d\d\.\d\d|\d+\.\d\d|NT)/g;
const TITLE_RE = /^(.*?)\s+-\s+(\d{2}\/\d{2}\/\d{4})\s+to\s+(\d{2}\/\d{2}\/\d{4})\s*$/;
const TITLE1_RE = /^(.*?)\s+-\s+(\d{2}\/\d{2}\/\d{4})\s*$/;
const CLUB_RE = /^(.*?)\s+Entries\s+-/;
const FOOT_RE = /^(.*?)\s*Total Individual Entries:\s*(\d+)\s*-\s*Total Relays:\s*(\d+)/;
const iso = d => d.split('/').reverse().join('-');
const stripLsc = n => String(n || '').replace(/\s*-\s*[A-Z]{2}$/, '').trim();   // "Club Name-LD" -> "Club Name"
const KNOWN = ['50 Free','100 Free','200 Free','400 Free','800 Free','1500 Free','50 Back','100 Back','200 Back','50 Breast','100 Breast','200 Breast','50 Fly','100 Fly','200 Fly','100 IM','200 IM','400 IM'];
const NON_LATIN = /[^\p{Script=Latin}\p{M}\s'\u2018\u2019\u02bc\u00b4\u2032`.\-\u2010-\u2015\u2212]/u;

// One HY-TEK file can hold one club (the usual accepted-entries list) or many clubs (a whole meet). Each club is a "section"
// closed by its "... Total Individual Entries: N - Total Relays: M" footer. Single-club files behave as before.
function parseEntries(lines) {
  const meta = { name: '', dateFrom: '', dateTo: '', club: '', courseHint: '' }, sections = [];
  const mk = () => ({ name: '', swimmers: [], errors: [], relayLines: 0, declared: null, relays: 0 });
  let sec = mk(), cur = null, order = 0, headerClub = '';
  const close = () => { sections.push(sec); sec = mk(); cur = null; order = 0; };
  lines.forEach(raw => {
    const line = String(raw).trim(); if (!line || /HY-TEK/i.test(line) || /^Team Entries\b/i.test(line)) return;
    let m;
    if ((m = FOOT_RE.exec(line))) { if (!sec.name) sec.name = m[1].trim(); sec.declared = +m[2]; sec.relays = +m[3]; close(); return; }
    if ((m = SW_RE.exec(line))) {
      cur = { number: +m[1], order: order++, surname: m[2].trim(), forename: m[3].trim(), name: m[3].trim() + ' ' + m[2].trim(),
              gender: m[4] === 'Male' ? 'Boys' : 'Girls', age: +m[5], declared: +m[6], relays: +m[7], entries: [] };
      sec.swimmers.push(cur); return;
    }
    if (line.includes('#')) {
      // A printed line can hold individual AND relay entries side by side. Relay entries (4x100 etc.) are skipped one by one;
      // the individual entries on the same line are still read.
      const rel = (line.match(/#[A-Za-z0-9]+\s+(?:Boys|Girls|Mixed|Men|Women|Open(?:\/(?:Male|Female))?)\s+[^#]*?\b\d+x\d+/g) || []).length;
      sec.relayLines += rel;
      const found = []; let e; EN_RE.lastIndex = 0;
      while ((e = EN_RE.exec(line))) found.push(e);
      const expected = (line.match(/#[A-Za-z0-9]+\s+(?:Boys|Girls|Mixed|Men|Women|Open(?:\/(?:Male|Female))?)(?=\s)/g) || []).length - rel;
      if (!found.length && expected <= 0) return;                        // a relay-only line
      if (!cur) { sec.errors.push('Entry found before any swimmer: "' + line + '"'); return; }
      found.forEach(e => cur.entries.push({ eventId: e[1], eventDesc: e[2], eventName: e[3] + ' ' + e[4], distance: +e[3], stroke: e[4], stage: e[5] || '',
                                            entryTime: e[6] === 'NT' ? '' : e[6], entryIdx: cur.entries.length }));
      if (found.length < expected) sec.errors.push('Could not fully read this line for ' + cur.name + ': "' + line + '"');
      return;
    }
    if ((m = TITLE_RE.exec(line))) { meta.name = m[1].trim(); meta.dateFrom = iso(m[2]); meta.dateTo = iso(m[3]); return; }
    if ((m = TITLE1_RE.exec(line))) { meta.name = m[1].trim(); meta.dateFrom = meta.dateTo = iso(m[2]); return; }
    if ((m = CLUB_RE.exec(line))) { if (!/^Team$/i.test(m[1].trim())) headerClub = m[1].trim(); return; }
    if (!cur && !sec.name) sec.name = line;                              // club heading before its first swimmer
  });
  if (sec.swimmers.length) { sec.noFooter = true; close(); }
  const kept = sections.filter(x => x.swimmers.length || x.declared > 0 || x.relayLines);
  meta.courseHint = /long\s*course/i.test(meta.name) ? 'L' : /short\s*course/i.test(meta.name) ? 'S' : '';
  if (!kept.length) return { meta, swimmers: [], errors: ['No swimmers were found. This does not look like an HY-TEK "Entry List by Team" PDF.'], warnings: [], total: 0, fatal: true, clubs: [], multi: false, _sections: [], _headerClub: '' };
  const base = { meta, fatal: false, multi: kept.length > 1, _sections: kept, _headerClub: headerClub,
    clubs: kept.map(x => ({ name: stripLsc(x.name), swimmers: x.swimmers.length, entries: x.swimmers.reduce((a, w) => a + w.entries.length, 0), declared: x.declared })) };
  return base.multi ? { ...base, swimmers: [], errors: [], warnings: [], total: 0 } : finishSection(base, 0);
}
function finishSection(base, idx) {
  const sec = base._sections[idx], errors = sec.errors.slice(), warnings = [], swimmers = sec.swimmers;
  const meta = { ...base.meta, club: base.multi ? stripLsc(sec.name) : (base._headerClub || stripLsc(sec.name)) };
  if (sec.relays > 0 || sec.relayLines > 0) warnings.push('Relay entries were skipped (' + Math.max(sec.relays, sec.relayLines) + ') - relays are not supported.');
  const rl = swimmers.filter(s => s.relays > 0).length; if (rl) warnings.push(rl + ' swimmer' + (rl === 1 ? ' has' : 's have') + ' relay entries - relays are not supported and are ignored.');
  swimmers.forEach(s => {
    if (s.entries.length !== s.declared) errors.push(s.name + ': the PDF says ' + s.declared + ' individual entries but ' + s.entries.length + ' were read.');
    s.entries.forEach(en => { if (!KNOWN.includes(en.eventName)) warnings.push(s.name + ' #' + en.eventId + ': "' + en.eventName + '" is not a recognised event name.'); });
  });
  const total = swimmers.reduce((a, s) => a + s.entries.length, 0);
  if (sec.declared != null && sec.declared !== total) errors.push('The PDF total is ' + sec.declared + ' individual entries but ' + total + ' were read.');
  if (sec.declared == null && swimmers.length) warnings.push('No "Total Individual Entries" line was found, so the count could not be cross-checked.');
  const bad = swimmers.filter(s => NON_LATIN.test(s.name)).map(s => s.name);
  if (bad.length) warnings.push('Some names contain unreadable characters - check them against the PDF: ' + bad.slice(0, 5).join('; '));
  if (!swimmers.length) errors.push('No swimmers were found for this club.');
  if (!meta.name) warnings.push('Gala name and dates were not found - please type them in.');
  return { ...base, meta, swimmers, errors, warnings, total, fatal: !swimmers.length, club: meta.club };
}
// Chooses one club's section from a multi-club file (parsed.multi). Single-club files do not need this.
function selectClub(parsed, idx) { return { ...finishSection(parsed, idx), chosen: idx }; }

// ---------- Club name suggestions (hints only: the coach always confirms unless the match is exact) ----------
const CSTOP = new Set(['swimming', 'club', 'sc', 'asc', 'swim', 'squad', 'the', 'and', 'of', 'amateur']);
const cTok = n => String(n || '').normalize('NFKC').toLowerCase().replace(/-[a-z]{2}$/, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
const cCore = n => cTok(n).filter(t => !CSTOP.has(t));
function cAcr(n) {
  const t = cTok(n).filter(x => !['the', 'and', 'of'].includes(x));
  return [t.map(x => (x === 'sc' || x === 'asc' ? x : x[0])).join(''), cCore(n).map(x => x[0]).join('')];
}
// 3 = same name ignoring words like "Swimming Club"/"SC"; 2 = one name contains the other, or an abbreviation (BPSC); 0 = no link.
function clubScore(club, names) {
  let best = 0; const cc = cCore(club);
  names.map(x => String(x).trim()).filter(Boolean).forEach(nm => {
    const nc = cCore(nm);
    if (cTok(club).join(' ') === cTok(nm).join(' ') || (cc.length && cc.join(' ') === nc.join(' '))) best = Math.max(best, 3);
    else if (cc.length && nc.length && (cc.every(t => nc.includes(t)) || nc.every(t => cc.includes(t)))) best = Math.max(best, 2);
    else { const raw = nm.replace(/\s/g, '').toLowerCase(); if (raw.length >= 2 && cAcr(club).includes(raw)) best = Math.max(best, 2); }
  });
  return best;
}
function suggestClubs(clubs, names) {
  return clubs.map((c, i) => ({ i, score: clubScore(c.name, names) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
}

// ---------- "Club accepted entries" layout (no ages): "Forename SURNAME" lines, then "101 | Open/Male 100m IM | 1:24.65 | Session 01" ----------
const CA_ENTRY = /^([A-Za-z0-9]+)\s*\|\s*(Open\/Male|Open\/Female|Male|Female|Open)\s+(\d+)\s*m\s+([A-Za-z ]+?)\s*\|\s*(\d+:\d\d\.\d\d|\d+\.\d\d|NT)\s*(?:\|\s*Session\s*(\d+))?\s*$/i;
const CA_COUNTS = /(\d+)\s+swimmers?\s*\|\s*(\d+)\s+accepted\s+entries/i;
const STROKES = { freestyle: 'Free', backstroke: 'Back', breaststroke: 'Breast', butterfly: 'Fly', im: 'IM', 'individual medley': 'IM' };
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const MON_RE = MONTHS.join('|');
function titleCase(w) {
  return w.toLowerCase().replace(/(^|[-'\u2018\u2019\u02bc\u00b4\u2032`\u2010-\u2015\u2212 ])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bMc(\p{L})/gu, (m, c) => 'Mc' + c.toUpperCase());
}
function caDates(lines) {
  const two = new RegExp('(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[^\\d]{1,40}?(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + MON_RE + ')\\s+(\\d{4})', 'i');
  const one = new RegExp('(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + MON_RE + ')\\s+(\\d{4})', 'i');
  const d = (y, mo, dd) => y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  for (const l of lines) {
    let m = two.exec(l);
    if (m) { const mo = MONTHS.indexOf(m[3].toLowerCase()); return { from: d(m[4], mo, +m[1]), to: d(m[4], mo, +m[2]) }; }
    if ((m = one.exec(l))) { const mo = MONTHS.indexOf(m[2].toLowerCase()); return { from: d(m[3], mo, +m[1]), to: d(m[3], mo, +m[1]) }; }
  }
  return null;
}
// A name line is forename word(s) followed by an all-capitals SURNAME (one or more words).
function caName(line) {
  if (/[\d|]/.test(line)) return null;
  const t = line.split(/\s+/); let k = t.length;
  while (k > 0 && t[k - 1].length >= 2 && /^[\p{Lu}][\p{Lu}'\u2018\u2019\u02bc\u00b4\u2032`.\u2010-\u2015\u2212-]*$/u.test(t[k - 1])) k--;
  if (k === 0 || k === t.length) return null;
  const fore = t.slice(0, k); if (!fore.every(w => /^\p{Lu}/u.test(w) && /\p{Ll}/u.test(w))) return null;
  return { forename: fore.join(' '), surname: titleCase(t.slice(k).join(' ')) };
}
function parseClubAccepted(lines) {
  const meta = { name: '', dateFrom: '', dateTo: '', club: '' }, swimmers = [], errors = [], warnings = [];
  const L = lines.map(l => String(l).trim()).filter(Boolean);
  const ci = L.findIndex(l => CA_COUNTS.test(l)), ai = L.findIndex(l => /accepted entries/i.test(l) && !CA_COUNTS.test(l));
  if (ai > 0) meta.name = L[ai - 1];
  if (ci > 0) meta.club = L[ci - 1];
  const dt = caDates(L.slice(0, ci > 0 ? ci : 12)); if (dt) { meta.dateFrom = dt.from; meta.dateTo = dt.to; }
  let cur = null, order = 0, ignored = 0;
  L.slice(ci + 1).forEach(line => {
    if (/^Page \d+$/i.test(line) || /^Times shown/i.test(line)) return;
    const m = CA_ENTRY.exec(line);
    if (m) {
      if (!cur) return errors.push('Entry found before any swimmer: "' + line + '"');
      const stroke = STROKES[m[4].trim().toLowerCase()];
      if (!stroke) return errors.push(cur.name + ': unrecognised stroke in "' + line + '"');
      const c = m[2].toLowerCase(), g = /female/.test(c) ? 'Girls' : /male/.test(c) ? 'Boys' : null;
      if (g) { if (!cur.gender) cur.gender = g; else if (cur.gender !== g) errors.push(cur.name + ' has entries in both boys and girls events - check the PDF.'); }
      cur.entries.push({ eventId: m[1], eventDesc: m[2] + ' ' + m[3] + 'm ' + m[4].trim(), eventName: m[3] + ' ' + stroke, distance: +m[3], stroke,
                         entryTime: m[5].toUpperCase() === 'NT' ? '' : m[5], session: m[6] || '', entryIdx: cur.entries.length });
      return;
    }
    const n = caName(line);
    if (n) { cur = { number: order + 1, order: order++, surname: n.surname, forename: n.forename, name: n.forename + ' ' + n.surname, gender: null, age: null, declared: null, relays: 0, entries: [] }; swimmers.push(cur); return; }
    errors.push('Could not read this line: "' + line + '"');
  });
  swimmers.forEach(sw => {
    if (!sw.gender) errors.push(sw.name + ': could not tell boy/girl from the events.');
    if (!sw.entries.length) errors.push(sw.name + ' has no entries.');
    sw.entries.forEach(en => { if (!KNOWN.includes(en.eventName)) warnings.push(sw.name + ' #' + en.eventId + ': "' + en.eventName + '" is not a recognised event name.'); });
  });
  const total = swimmers.reduce((a, x) => a + x.entries.length, 0), c = ci >= 0 ? CA_COUNTS.exec(L[ci]) : null;
  if (c) {
    if (+c[1] !== swimmers.length) errors.push('The PDF says ' + c[1] + ' swimmers but ' + swimmers.length + ' were read.');
    if (+c[2] !== total) errors.push('The PDF says ' + c[2] + ' accepted entries but ' + total + ' were read.');
  } else warnings.push('No "swimmers | accepted entries" count line was found, so the numbers could not be cross-checked.');
  if (!swimmers.length) errors.push('No swimmers were found in this PDF.');
  if (!meta.name) warnings.push('Gala name was not found - please type it in.');
  if (!meta.dateFrom) warnings.push('Gala dates were not found - please enter them (needed for swimmer ages).');
  warnings.push('This PDF layout has no ages: swimmers must be matched by you, and ages on the sheets come from date of birth.');
  return { meta, swimmers, errors, warnings, total, fatal: !swimmers.length };
}
// Picks the parser from the content. Unknown layouts give a clear fatal error.
function parseAny(lines) {
  if (lines.some(l => SW_RE.test(l))) return { ...parseEntries(lines), layout: 'HY-TEK entry list' };
  if (lines.some(l => CA_ENTRY.test(String(l).trim()))) return { ...parseClubAccepted(lines), layout: 'Club accepted entries' };
  return { meta: { name: '', dateFrom: '', dateTo: '', club: '' }, swimmers: [], errors: ['This PDF layout is not recognised. Supported: HY-TEK entry lists and "Club accepted entries" lists. Is it a text PDF rather than a scan?'], warnings: [], total: 0, fatal: true, layout: 'unknown' };
}
function displayAge(sw, rec, onIso) { return sw.age != null ? sw.age : rec ? ageOn(rec.dob, onIso) : null; }

function flatten(swimmers) {
  const out = [];
  swimmers.forEach(s => s.entries.forEach(e => out.push({ key: s.order + '|' + e.eventId, swimmerOrder: s.order, swimmer: s, ...e })));
  return out;
}

// ---------- Matching a PDF swimmer to the history roster (name + gender + age +/-1) ----------
// Apostrophe and hyphen look-alikes are unified (before NFKC, which would split the acute accent), and "J." is "J".
const norm = s => String(s || '').replace(/[\u2018\u2019\u02bc\u00b4\u2032`]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-')
  .normalize('NFKC').toLowerCase().replace(/(?<![\p{L}\p{M}])(\p{L})\./gu, '$1 ').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
// Looser form, for suggestions only: accents dropped and hyphens read as spaces.
const fold = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[-\u2010-\u2015\u2212]/g, ' ');
const nameKey = s => norm(s).split(' ').sort().join(' ');   // order-insensitive: "Demo, Alex" = "Alex Demo"
function ageOn(dob, onIso) {
  const d = new Date(dob), o = new Date(onIso); if (isNaN(d) || isNaN(o)) return null;
  let a = o.getFullYear() - d.getFullYear();
  if (o.getMonth() < d.getMonth() || (o.getMonth() === d.getMonth() && o.getDate() < d.getDate())) a--;
  return a;
}
// status: auto | ambiguous | confirm | unmatched. Only 'auto' attaches history without the coach choosing.
// reason (all need confirmation): 'noage' (PDF has no age), 'initial' (a middle initial on one side only),
// 'order' (forename/surname order differs), 'conflict' (different initials), 'duplicate' (name is duplicated in the Sheet),
// 'shared' (another PDF swimmer matches the same record), 'spelling' (an accent, or a hyphen against a space, differs), 'short' (short form of a forename). Only 'noage' and 'initial' can be bulk-confirmed.
const stripInit = s => { const t = nameKey(s).split(' ').filter(x => x.length > 1); return t.length >= 2 ? t.join(' ') : null; };   // needs forename and surname left
// Name in "forename surname" order: "Surname, Forename" is turned round first.
const ordered = s => { const p = String(s || '').split(','); return norm(p.length === 2 ? p[1] + ' ' + p[0] : s); };
const sameOrder = (a, b) => { const bare = s => ordered(fold(s)).split(' ').filter(x => x.length > 1).join(' '); return bare(a) === bare(b); };
const initials = s => nameKey(fold(s)).split(' ').filter(x => x.length === 1);
const initialsConflict = (a, b) => { const p = initials(a), q = initials(b); return !p.every(x => q.includes(x)) && !q.every(x => p.includes(x)); };
const looseKey = s => stripInit(fold(s)) || nameKey(fold(s));
// Short forenames: suggestions only. A prefix of 3+ letters (Sam/Samuel, Max/Maxwell), plus forms a prefix misses.
const SHORT_FORMS = ('william:bill,billy,willy,liam|robert:bob,bobby,robbie|richard:rick,ricky,richie|james:jim,jimmy,jamie|john:jack,johnny|' +
  'charles:charlie|henry:harry|edward:ed,eddie,ted,ned|theodore:ted,teddy|thomas:tom,tommy|michael:mike,mikey,mick|anthony:tony|joseph:joe,joey|' +
  'benjamin:benji,benny|daniel:danny|matthew:matty|samuel:sammy|samantha:sammy|nicholas:nick,nicky|andrew:andy,drew|stephen:steve,stevie|' +
  'frederick:freddie,freddy|alfred:alfie|archibald:archie|oliver:ollie|alexander:xander,lex,sandy|alexandra:lexi,sasha|' +
  'elizabeth:liz,lizzie,beth,libby,betty|katherine:kate,katie,kathy|catherine:kate,katie,cathy|margaret:meg,maggie,peggy|' +
  'isabella:izzy,bella|isabelle:izzy,bella|abigail:abbie,abby|amelia:millie|victoria:vicky,tori|rebecca:becky,becca|jennifer:jenny|' +
  'eleanor:ellie,nell|harriet:hattie|penelope:penny|philippa:pippa').split('|').map(x => x.split(/[:,]/));
const shortPair = (a, b) => {
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return (s !== l && s.length >= 3 && l.startsWith(s)) || SHORT_FORMS.some(([full, ...f]) => (a === full && f.includes(b)) || (b === full && f.includes(a)));
};
// True when two names differ only by a short form of the first forename (middle initials ignored).
const shortForm = (a, b) => {
  const words = s => ordered(fold(s)).split(' ').filter(x => x.length > 1), p = words(a), q = words(b);
  return p.length >= 2 && p.length === q.length && p.slice(1).join(' ') === q.slice(1).join(' ') && shortPair(p[0], q[0]);
};
function matchSwimmer(sw, roster, onIso, duplicates) {
  const rows = roster.map((r, i) => ({ r, i })).filter(x => x.r.gender === sw.gender);
  const same = rows.filter(x => nameKey(x.r.name) === nameKey(sw.name));
  const key = stripInit(sw.name), loose = key ? rows.filter(x => !same.includes(x) && stripInit(x.r.name) === key) : [];
  const ageOk = x => { const a = ageOn(x.r.dob, onIso); return a !== null && Math.abs(a - sw.age) <= 1; };
  const spelt = rows.filter(x => !same.includes(x) && !loose.includes(x) && looseKey(x.r.name) === looseKey(sw.name));
  const short = rows.filter(x => !same.includes(x) && !loose.includes(x) && !spelt.includes(x) && shortForm(sw.name, x.r.name));
  const why = (exact, initial, spelling) => (exact.length ? undefined : initial.length ? 'initial' : spelling.length ? 'spelling' : 'short');
  const dups = new Set((duplicates || []).map(looseKey));
  const confirm = (list, reason) => {
    if (dups.has(looseKey(sw.name)) || list.some(x => dups.has(looseKey(x.r.name)))) reason = 'duplicate';
    else if (list.every(x => initialsConflict(sw.name, x.r.name))) reason = 'conflict';
    else if (!list.some(x => sameOrder(sw.name, x.r.name) || shortForm(sw.name, x.r.name))) reason = 'order';
    return { status: 'confirm', reason, candidates: list.map(x => x.i), chosen: null };
  };
  const none = { status: 'unmatched', candidates: [], chosen: null };
  if (sw.age == null) {                                                   // no age in the PDF: never auto-match
    const all = same.concat(loose, spelt, short);
    return all.length ? confirm(all, same.length ? 'noage' : why(same, loose, spelt)) : none;
  }
  const near = same.filter(ageOk);
  if (near.length > 1) return { status: 'ambiguous', candidates: near.map(x => x.i), chosen: null };
  if (near.length === 1) {
    const x = near[0];
    if (dups.has(looseKey(sw.name)) || dups.has(looseKey(x.r.name)) || ordered(sw.name) !== ordered(x.r.name)) return confirm(near);
    return { status: 'auto', candidates: [x.i], chosen: x.i };
  }
  const initial = loose.filter(ageOk), spelling = spelt.filter(ageOk), cand = same.concat(initial, spelling, short.filter(ageOk));
  return cand.length ? confirm(cand, why(same, initial, spelling)) : none;
}
// One record must not be attached to two PDF swimmers without the coach choosing for each. A record is claimed by an
// automatic match, a bulk-confirmable suggestion or a choice already made; two claims withdraw the first two kinds.
const bulkable = m => m.chosen == null && m.candidates.length === 1 && (m.reason === 'noage' || m.reason === 'initial');
function blockShared(matches) {
  const claims = new Map();
  matches.forEach(m => { const i = m.chosen != null ? m.chosen : bulkable(m) ? m.candidates[0] : null; if (i != null) claims.set(i, (claims.get(i) || []).concat(m)); });
  claims.forEach(list => { if (list.length > 1) list.forEach(m => { if (m.status === 'auto' || bulkable(m)) Object.assign(m, { status: 'confirm', reason: 'shared', chosen: null }); }); });
  return matches;
}
// Swimmers (by order) whose chosen record is also chosen for another swimmer. A warning only: the choice stands.
function sharedChoices(matches) {
  const by = new Map(), out = new Set();
  matches.forEach((m, k) => { if (m.chosen != null) by.set(m.chosen, (by.get(m.chosen) || []).concat(k)); });
  by.forEach(keys => { if (keys.length > 1) keys.forEach(k => out.add(k)); });
  return out;
}
function matchAll(swimmers, roster, onIso, duplicates) {
  return blockShared(new Map(swimmers.map(s => [s.order, matchSwimmer(s, roster, onIso, duplicates)])));
}

// ---------- Recording sheet model ----------
// pb = { time, date, segments:[...], cumulative:[...] } (nulls/0 = not recorded). Segment convention, as in the Sheet.
// Safety: a recorded split after a missing one is blanked and flagged (the Sheet's formula would show a wrong value);
// complete splits that do not add up to the overall time are all blanked. Nothing is ever calculated or estimated.
function buildSheet(entry, pb) {
  const n = Math.max(1, Math.round(entry.distance / 50));
  const labels = n > 1 ? Array.from({ length: n }, (_, i) => 50 * (i + 1) + 'm') : [];
  if (!pb || !toSec(pb.time)) return { labels, pbOverall: '', pbSplits: labels.map(() => ''), status: 'nopb' };
  if (n === 1) return { labels, pbOverall: fmt(toSec(pb.time)), pbSplits: [], status: 'ok' };
  const num = v => (v > 0 ? +v : null), seg = [], cum = pb.cumulative || [];
  for (let i = 0; i < n; i++) seg.push(num((pb.segments || [])[i]));
  const has = i => (cum.length ? cum[i] > 0 : seg[i] != null);
  let status = 'ok';
  if (seg.every(v => v == null)) status = 'none';
  else {
    for (let i = 0; i < n; i++) if (!has(i) && Array.from({ length: n - i - 1 }, (_, k) => i + 1 + k).some(has)) {
      seg[i] = null; if (i + 1 < n) seg[i + 1] = null; status = 'incomplete';
    }
    if (status === 'ok') {
      if (seg.some(v => v == null)) status = 'partial';
      else if (Math.abs(seg.reduce((a, b) => a + b, 0) - toSec(pb.time)) > 0.011) { seg.fill(null); status = 'mismatch'; }
    }
  }
  return { labels, pbOverall: fmt(toSec(pb.time)), pbSplits: seg.map(v => (v == null ? '' : fmt(v))), status };
}


// ---------- County QT / CT standards (same rules as the Coach Dashboard) ----------
const numOrNull = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
function sanitiseQT(raw) {
  const arr = Array.isArray(raw) ? raw : (raw && raw.times) || [];
  const times = arr.filter(r => r && typeof r.gender === 'string' && typeof r.course === 'string' && typeof r.event === 'string' && r.age != null &&
    (numOrNull(r.qualify) !== null || numOrNull(r.consider) !== null))
    .map(r => ({ gender: r.gender, course: r.course, event: r.event, age: String(r.age), qualify: numOrNull(r.qualify), consider: numOrNull(r.consider) }));
  return { meta: (raw && !Array.isArray(raw) && raw.meta) || {}, times, skipped: arr.length - times.length };
}
// County age band = age at 31 Dec of the championship season's year, from DOB (not the PDF age).
function qtBracket(dob, meta, nowIso) {
  const champ = (meta && (meta.dateTo || meta.dateFrom)) || '', cy = +champ.slice(0, 4), by = +String(dob || '').slice(0, 4);
  if (!champ || !cy || !by) return null;
  const age = (nowIso > champ ? cy + 1 : cy) - by;
  return age <= 11 ? '10+11' : age >= 17 ? '17+' : String(age);
}
// status: ok | noqt (standards not loaded) | nodob (swimmer not matched, so no DOB) | norow (no standard for this event/age)
function qtStandards(qt, rec, entry, course, nowIso) {
  if (!qt || !qt.times || !qt.times.length) return { status: 'noqt' };
  if (!rec) return { status: 'nodob' };
  const age = qtBracket(rec.dob, qt.meta, nowIso); if (!age) return { status: 'nodob' };
  const cname = course === 'S' ? 'Short Course' : 'Long Course';
  const row = qt.times.find(r => r.gender === rec.gender && r.age === age && r.course === cname && r.event === entry.eventName);
  if (!row) return { status: 'norow', age };
  const a = row.qualify, b = row.consider, both = a != null && b != null;
  return { status: 'ok', age, qual: both ? Math.min(a, b) : a, cons: both ? Math.max(a, b) : b };
}
function fmtDelta(d) {
  if (d == null || isNaN(d)) return '';
  const r = Math.round(d * 100) / 100; if (r === 0) return '0.00';
  const a = Math.abs(r); return (r > 0 ? '+' : '-') + (a >= 60 ? fmt(a) : a.toFixed(2));
}
// Delta = PB minus standard: + means the PB is slower than the standard, - means already inside it.
function standardRows(std, pbText) {
  const pb = toSec(pbText), ok = std && std.status === 'ok';
  const d = x => (ok && pb && x != null ? fmtDelta(pb - x) : '');
  return { qt: ok && std.qual != null ? fmt(std.qual) : '', ct: ok && std.cons != null ? fmt(std.cons) : '', dQt: d(ok && std.qual), dCt: d(ok && std.cons) };
}

// ---------- Strip layout + page packing (A4 portrait, 8mm margins => 281mm usable height) ----------
const STRIP_H = 46.5, BIG_H = 69, ROW_H = 10.5, PAGE_CAP = 281;
// hasPb=false: no PB/splits row is shown (nothing to compare against), so the strip is one row shorter.
function stripSpec(distance, hasPb) {
  const n = Math.max(1, Math.round(distance / 50)), withPb = hasPb !== false;
  if (n > 8) return { supported: false, n };                       // 800m / 1500m: no layout yet
  const big = n > 4;                                               // 300m-400m: full-width strip, 8 split columns
  return { supported: true, n, big, cols: big ? 8 : 4, used: n > 1 ? n : 0, hasPb: withPb, rows: withPb ? 4 : 3, height: (big ? BIG_H : STRIP_H) - (withPb ? 0 : ROW_H) };
}
// Fills pages strictly in the given order; never reorders. items need an h (height in mm).
function packPages(items, cap) {
  cap = cap || PAGE_CAP; const pages = []; let cur = [], used = 0;
  items.forEach(it => { if (cur.length && used + it.h > cap + 1e-9) { pages.push(cur); cur = []; used = 0; } cur.push(it); used += it.h; });
  if (cur.length) pages.push(cur); return pages;
}

// ---------- Live history payload (Prototype 2, Stage C) ----------
// The reply of the gala history Apps Script is untrusted input. validateHistoryPayload rebuilds the roster from scratch,
// keeping only the fields this tool uses (name, dob, gender, pbs), so nothing unexpected from the reply reaches the page.
// Nothing is calculated or estimated here: times and splits pass through as received (0 = not recorded).
const HIST_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.\-]+\/|macros\/)s\/[\w-]+\/exec$/;
function validateHistoryUrl(u) {
  u = String(u == null ? '' : u).trim();
  if (!u) return { ok: false, error: 'Paste the web app URL of the gala history script.' };
  if (!HIST_URL_RE.test(u)) return { ok: false, error: 'That does not look like a Google Apps Script web app URL (it should start https://script.google.com/macros/s/ and end /exec). The token is only ever sent to an address like that.' };
  return { ok: true, url: u };
}
const cleanText = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const isoDate = s => {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null; if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
const HP_KEY = /^(\d+ [A-Za-z]+)\|([SL])$/;
// null / 0 / '' = not recorded (silent). Anything else that is not a positive number becomes 0 (blank on the sheet) and is counted.
function histNums(v, bad) {
  if (v == null) return [];
  if (!Array.isArray(v)) { bad.n++; return []; }
  if (v.length > 8) bad.n++;
  return v.slice(0, 8).map(x => (x == null || x === 0 || x === '' ? 0 : (typeof x === 'number' && isFinite(x) && x > 0 ? x : (bad.n++, 0))));
}
function validateHistoryPayload(raw, opts) {
  const lenient = !!(opts && opts.lenient), fail = error => ({ ok: false, error });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('The reply is not in the expected format (an object holding a list of swimmers).');
  if (raw.error === true) {
    const m = cleanText(raw.message, 200);
    if (/unauthori[sz]ed/i.test(m)) return fail('The Sheet script refused the request ("Unauthorised"): the access token is wrong. Check it and try again.');
    return fail('The Sheet script reported a problem: ' + (m || 'no details given') + '.');
  }
  const ver = raw.version == null ? '' : cleanText(raw.version, 12);
  if (!ver) { if (!lenient) return fail('The reply has no version number, so it cannot be checked. Is this the gala history script?'); }
  else if (!/^1(\.\d{1,3})*$/.test(ver)) return fail('The script reports payload version ' + ver + ', but this tool understands version 1.x only. Update this tool or the script so they match.');
  if (!Array.isArray(raw.swimmers)) return fail('The reply has no list of swimmers.');
  if (raw.swimmers.length > 5000) return fail('The reply holds an unreasonable number of swimmers (' + raw.swimmers.length + ') and was rejected.');
  const roster = [], bad = { n: 0 }; let droppedSwimmers = 0, droppedPbs = 0, droppedDates = 0;
  raw.swimmers.forEach(s => {
    const name = s && typeof s.name === 'string' ? cleanText(s.name, 100) : '';
    const okPbs = s && (s.pbs == null || (typeof s.pbs === 'object' && !Array.isArray(s.pbs)));
    if (!s || typeof s !== 'object' || !name || !isoDate(s.dob) || (s.gender !== 'Boys' && s.gender !== 'Girls') || !okPbs) { droppedSwimmers++; return; }
    const pbs = {};
    Object.keys(s.pbs || {}).forEach(k => {
      const mk = HP_KEY.exec(k), p = s.pbs[k];
      if (!mk || !KNOWN.includes(mk[1]) || !p || typeof p !== 'object' || typeof p.time !== 'string' || !(toSec(p.time) > 0)) { droppedPbs++; return; }
      let date = '';
      if (p.date != null && p.date !== '') { if (isoDate(p.date)) date = p.date; else droppedDates++; }
      pbs[k] = { time: p.time.trim(), date, segments: histNums(p.segments, bad), cumulative: histNums(p.cumulative, bad) };
    });
    roster.push({ name, dob: s.dob, gender: s.gender, pbs });
  });
  if (!roster.length) return fail('The reply contains no usable swimmers' + (droppedSwimmers ? ' (all ' + droppedSwimmers + ' records were malformed)' : '') + '.');
  const warnings = [];
  if (droppedSwimmers) warnings.push(droppedSwimmers + ' swimmer record' + (droppedSwimmers === 1 ? ' was' : 's were') + ' malformed (name, date of birth, gender or PBs) and ignored. Those swimmers will show as unmatched.');
  if (droppedPbs) warnings.push(droppedPbs + ' PB record' + (droppedPbs === 1 ? ' was' : 's were') + ' malformed (event key, course or time) and ignored. Those PBs will show as missing.');
  if (droppedDates) warnings.push(droppedDates + ' PB date' + (droppedDates === 1 ? ' was' : 's were') + ' unreadable and left blank (dates are not printed on the sheets).');
  if (bad.n) warnings.push(bad.n + ' split value' + (bad.n === 1 ? ' was' : 's were') + ' not a valid number and treated as "not recorded" (left blank on the sheets).');
  if (typeof raw.count === 'number' && raw.count !== raw.swimmers.length) warnings.push('The script says it sent ' + raw.count + ' swimmers but ' + raw.swimmers.length + ' arrived.');
  const issues = [];
  (Array.isArray(raw.issues) ? raw.issues : []).slice(0, 200).forEach(x => {
    if (!x || typeof x !== 'object') return;
    if (x.type === 'duplicateName') issues.push({ kind: 'duplicateName', name: cleanText(x.name, 100), count: Number.isFinite(x.count) ? x.count : null });
    else if (x.type === 'skippedRow') issues.push({ kind: 'skippedRow', rec: Number.isFinite(x.rec) ? x.rec : null, reason: cleanText(x.reason, 30), detail: cleanText(x.detail, 100) });
    else issues.push({ kind: 'other', type: cleanText(x.type, 30) });
  });
  const generated = typeof raw.generated === 'string' && !isNaN(Date.parse(raw.generated)) ? raw.generated : '';
  const build = typeof raw.build === 'string' && /^[\w.\-]{1,32}$/.test(raw.build) ? raw.build : '';
  return { ok: true, roster, warnings, issues, issuesTotal: Array.isArray(raw.issues) ? raw.issues.length : 0, meta: { version: ver, build, generated, count: roster.length } };
}
function describeHistoryError(err, cfg) {
  cfg = cfg || {};
  const tries = 'tried ' + (cfg.tries || 3) + ' times', secs = cfg.timeoutSec || 90;
  const msg = err && err.message ? String(err.message) : String(err);
  if (err && err.isRejected) return msg;
  if (err && err.isBadReply) return 'Google answered, but not with swimmer data. Check the URL is the gala history web app (not the dashboard\'s) and that its deployment access is set to "Anyone", then try again.';
  if (err && err.isTimeout) return 'Timed out - Google did not answer within ' + secs + ' seconds (' + tries + '). This is usually temporary: wait a minute, then try again.';
  const http = /^HTTP (\d{3})/.exec(msg);
  if (http) {
    const code = +http[1];
    if (code === 404) return 'Google returned "404 Not Found" (' + tries + '). This is often temporary, so wait a minute and try again. If it keeps happening, check the URL matches the one under Deploy > Manage deployments in the gala history Apps Script project.';
    if (code >= 500 || code === 429) return 'Google reported a temporary problem (HTTP ' + code + ', ' + tries + '). Wait a minute and try again.';
    if (code === 401 || code === 403) return 'Google refused the request (HTTP ' + code + '). Check the deployment access is set to "Anyone" and the token is right, then try again.';
    return 'Google returned HTTP ' + code + '. Try again; if it keeps happening, check the URL.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'Could not reach Google (a network problem, or the script is still starting up). Check your connection and try again.';
  return 'Could not load the history: ' + cleanText(msg, 200);
}

const api = { validateHistoryPayload, validateHistoryUrl, describeHistoryError, ROW_H, selectClub, suggestClubs, clubScore, stripLsc, parseAny, parseClubAccepted, displayAge, titleCase, stripSpec, packPages, STRIP_H, BIG_H, PAGE_CAP, sanitiseQT, qtBracket, qtStandards, fmtDelta, standardRows, cmpEventId, sortEntries, toSec, fmt, lineify, parseEntries, flatten, nameKey, ageOn, matchSwimmer, matchAll, blockShared, sharedChoices, buildSheet, KNOWN };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Gala = api;
})(typeof window !== 'undefined' ? window : globalThis);
