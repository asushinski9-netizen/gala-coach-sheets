// Fake Google Sheet + Apps Script globals, and a loader that runs a .gs file in an isolated vm context.
// Any write-like call on the fake Sheet (or on Script Properties) is recorded in env.writes AND throws.
'use strict';
const vm = require('vm'), fs = require('fs');

const WRITE_LIKE = /^(set|append|insert|delete|clear|copy|move|remove|sort|merge|unmerge|protect|activate|apply|create|trim|break|shift|randomize|check|uncheck|add|update|expand|collapse|hide|show|freeze|flush)/i;
function guard(obj, writes, label) {
  return new Proxy(obj, { get(t, p) {
    if (typeof p === 'string' && WRITE_LIKE.test(p)) return () => { writes.push(label + '.' + p); throw new Error('WRITE ATTEMPT: ' + label + '.' + p); };
    return t[p];
  } });
}

// basic / results: arrays of rows (row 1 = header). bgs: name-cell background per results row (same index as results).
function fakeSpreadsheet({ basic, results, bgs, tz }) {
  const writes = [], reads = { basicRanges: [], resultsRanges: [] };
  const grid = (rows, r, c, nr, nc) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (rows[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; }));
  const sheet = (rows, bgRows, log, label) => guard({
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    getDataRange: () => { log.push('DATARANGE'); return guard({ getValues: () => grid(rows, 1, 1, rows.length, rows.reduce((m, r) => Math.max(m, r.length), 0)) }, writes, 'range'); },
    getRange: (r, c, nr, nc) => { log.push([r, c, nr, nc || 1]); nc = nc || 1; return guard({
      getValues: () => grid(rows, r, c, nr, nc),
      getBackgrounds: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (c + j === 2 && bgRows && bgRows[r - 1 + i]) || '#ffffff')),
    }, writes, 'range'); },
  }, writes, label);
  const sheets = { 'Basic Data': sheet(basic, null, reads.basicRanges, 'basicSheet'), 'Results': sheet(results, bgs || [], reads.resultsRanges, 'resultsSheet') };
  const ss = guard({ getSheetByName: n => sheets[n] || null, getSpreadsheetTimeZone: () => tz || 'Europe/London' }, writes, 'spreadsheet');
  return { ss, writes, reads };
}

function load(file, env) {
  env = env || {}; env.writes = env.writes || []; env.logs = []; env.opened = []; env.props = env.props || {};
  const props = guard({ getProperty: k => (k in env.props ? env.props[k] : null) }, env.writes, 'properties');
  const log = (...a) => env.logs.push(a.map(String).join(' '));
  const sandbox = {
    Date, Math, JSON, console: { log, warn: log, error: log }, Logger: { log },
    Utilities: { formatDate: (d, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) },
    PropertiesService: { getScriptProperties: () => props },
    ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: t => ({ t, setMimeType() { return this; }, getContent() { return this.t; } }) },
    SpreadsheetApp: {
      openById: id => { env.opened.push(id); if (id !== env.sheetId) throw new Error('No spreadsheet with that id'); return env.ss; },
      getActiveSpreadsheet: () => env.ss,
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const get = names => vm.runInContext('({' + names.join(',') + '})', ctx);
  return { ctx, env, get, call: (src) => vm.runInContext(src, ctx) };
}
const plain = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
module.exports = { fakeSpreadsheet, load, plain, guard };
