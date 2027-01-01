const { JSDOM } = require('jsdom'); const fs = require('fs'); const assert = require('assert');
const core = fs.readFileSync('src/core.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8').replace('<script src="src/core.js"></script>', '<script>' + core + '</script>');
const URL_OK = 'https://script.google.com/macros/s/AKfycbTEST/exec';
const payload = { version: '1.0', build: 'gala-hist-1.0.0-b1', generated: '2026-01-01T00:00:00.000Z', count: 2, swimmers: [
  { name: 'Alex Demo', dob: '2014-03-02', gender: 'Boys', pbs: { '200 Free|S': { time: '2:38.86', date: '', segments: [37.05, 41.52, 41.58, 38.71], cumulative: [37.05, 78.57, 120.15, 158.86] } } },
  { name: 'Bella Sample', dob: '2013-01-01', gender: 'Girls', pbs: {} }],
  stats: {}, issues: [{ type: 'duplicateName', name: 'Sam Twin', count: 2 }, { type: 'skippedRow', rec: 9, reason: 'time', detail: 'x' }] };
function mk(handler) {
  const calls = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost:8080/', beforeParse(w) {
    w.fetch = async (u, o) => { calls.push([String(u), o]); if (String(u).startsWith('https://raw.githubusercontent')) return { ok: false, status: 500, statusText: 'x', json: async () => ({}) }; return handler(String(u), o); };
  } });
  return { dom, w: dom.window, d: dom.window.document, calls, $: id => dom.window.document.getElementById(id) };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const resp = (body, ok = true, status = 200) => ({ ok, status, statusText: ok ? 'OK' : 'ERR', json: async () => body });
(async () => {
  // 1. success
  let t = mk(() => resp(payload)); await wait(50);
  assert.ok(/No history loaded yet/.test(t.$('histinfo').textContent)); assert.strictEqual(t.$('histsrc').textContent, 'History: none loaded');
  assert.ok(!t.calls.some(c => /mock\/history/.test(c[0])), 'sample must not auto-load');
  t.$('hurl').value = URL_OK; t.$('htoken').value = 'tok en&1'; t.$('hload').click(); await wait(100);
  const hc = t.calls.find(c => c[0].startsWith('https://script.google.com'));
  assert.strictEqual(hc[0], URL_OK + '?token=tok%20en%261'); assert.strictEqual(hc[1].credentials, 'omit'); assert.strictEqual(hc[1].method, 'GET');
  assert.ok(/the Sheet: 2 swimmers loaded \(script build gala-hist-1.0.0-b1/.test(t.$('histinfo').textContent), t.$('histinfo').textContent);
  assert.strictEqual(t.$('histsrc').textContent, 'History: live Sheet');
  assert.ok(/Sam Twin \(2 entries\)/.test(t.$('histmsg').textContent) && /Record 9: time - x/.test(t.$('histmsg').textContent));
  assert.strictEqual(t.w.localStorage.getItem('gala_hist_url'), URL_OK); assert.strictEqual(t.w.localStorage.getItem('gala_hist_token'), 'tok en&1');
  const all = JSON.stringify(Object.keys(t.w.localStorage).map(k => t.w.localStorage.getItem(k)));
  assert.ok(!/Alex Demo|2:38\.86|2014-03-02/.test(all), 'roster must not be in localStorage');
  assert.ok(!Object.keys(t.w.localStorage).some(k => k.startsWith('coach_')), 'no coach_ keys');
  assert.ok(!t.$('hload').disabled); assert.strictEqual(t.$('hload').textContent, 'Load from Sheet');
  // show/hide token
  t.$('htokshow').click(); assert.strictEqual(t.$('htoken').type, 'text'); t.$('htokshow').click(); assert.strictEqual(t.$('htoken').type, 'password');
  console.log('1 success path OK');

  // 2. failure after success keeps previous roster, says so, no sample fallback
  const t2 = mk((u) => resp({ error: true, message: 'Unauthorised' })); await wait(50);
  t2.$('hurl').value = URL_OK; t2.$('htoken').value = 'bad'; t2.$('hload').click(); await wait(100);
  assert.ok(/token is wrong/.test(t2.$('histmsg').textContent)); assert.ok(/No history is loaded/.test(t2.$('histmsg').textContent));
  assert.strictEqual(t2.w.localStorage.getItem('gala_hist_token'), null, 'bad token must not be remembered');
  assert.ok(!t2.calls.some(c => /mock\/history/.test(c[0])), 'no silent sample fallback');
  console.log('2 wrong token OK');

  // 3. bad URL: nothing sent
  const t3 = mk(() => resp(payload)); await wait(50);
  t3.$('hurl').value = 'http://evil.example/exec'; t3.$('htoken').value = 'secret'; t3.$('hload').click(); await wait(50);
  assert.ok(!t3.calls.some(c => /evil|secret/.test(c[0]))); assert.ok(/does not look like/.test(t3.$('histmsg').textContent));
  t3.$('hurl').value = URL_OK; t3.$('htoken').value = ''; t3.$('hload').click(); await wait(50);
  assert.ok(/Enter the access token/.test(t3.$('histmsg').textContent)); assert.ok(!t3.calls.some(c => c[0].startsWith('https://script')));
  console.log('3 URL/token guards OK');

  // 4. HTML instead of JSON (login page)
  const t4 = mk(() => ({ ok: true, status: 200, statusText: 'OK', json: async () => { throw new SyntaxError('Unexpected token <'); } })); await wait(50);
  t4.$('hurl').value = URL_OK; t4.$('htoken').value = 'x'; t4.$('hload').click(); await wait(100);
  assert.ok(/not with swimmer data/.test(t4.$('histmsg').textContent)); console.log('4 non-JSON reply OK');

  // 5. success then failure: old roster stays, message says which; then retry on 404 -> success
  let n = 0; const t5 = mk(() => (++n === 1 ? resp(payload) : resp({}, false, 403))); await wait(50);
  t5.$('hurl').value = URL_OK; t5.$('htoken').value = 'x'; t5.$('hload').click(); await wait(100);
  t5.$('hload').click(); await wait(100);
  assert.ok(/refused the request \(HTTP 403/.test(t5.$('histmsg').textContent)); assert.ok(/still in use/.test(t5.$('histmsg').textContent));
  assert.ok(/2 swimmers loaded/.test(t5.$('histinfo').textContent)); console.log('5 failure keeps previous history, says so OK');
  let m = 0; const t6 = mk(() => (++m === 1 ? resp({}, false, 404) : resp(payload))); await wait(50);
  t6.$('hurl').value = URL_OK; t6.$('htoken').value = 'x'; t6.$('hload').click(); await wait(2600);
  assert.ok(/2 swimmers loaded/.test(t6.$('histinfo').textContent)); assert.strictEqual(m, 2); console.log('6 retry on 404 OK');

  // 7. offline file + explicit sample + version rejection
  const t7 = mk(() => resp({ ...payload, version: '3.0' })); await wait(50);
  t7.$('histsample').click(); await wait(100);
  assert.ok(/understands version 1\.x only/.test(t7.$('histmsg').textContent)); assert.strictEqual(t7.$('histsrc').textContent, 'History: none loaded');
  const t8 = mk(() => resp(payload)); await wait(50); t8.$('histsample').click(); await wait(100);
  assert.strictEqual(t8.$('histsrc').textContent, 'History: SAMPLE data (synthetic)'); assert.ok(/SAMPLE history/.test(t8.$('histinfo').textContent));
  console.log('7 sample/version OK');
  console.log('ALL SMOKE OK'); process.exit(0);
})().catch(e => { console.log('SMOKE FAIL', e.message); process.exit(1); });
