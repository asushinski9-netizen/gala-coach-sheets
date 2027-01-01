// Dev-only print check. Loads the demo PDF through the real page in Chrome, prints to PDF, and verifies:
// page count and A4 size, equal row heights, no clipped strips/pages, swimmer cells fit, no script errors.
// Usage (Windows): npm install   then   npm run print-check      (set CHROME=path\to\chrome.exe if not found)
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), pp = require('puppeteer-core');
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
if (!chrome) { console.log('Chrome not found. Set CHROME=path\\to\\chrome.exe'); process.exit(2); }
const root = path.resolve(__dirname, '..'), srv = spawn('node', [path.join(__dirname, 'serve.js'), '8099'], { stdio: 'ignore' });
(async () => {
  await new Promise(r => setTimeout(r, 800));
  const b = await pp.launch({ executablePath: chrome, headless: process.env.HEADLESS || 'new', args: (process.env.CHROME_ARGS || '').split(' ').filter(Boolean) });
  let allOk = true;
  for (const demo of ['synthetic_entries.pdf', 'synthetic_entries_club_format.pdf', 'synthetic_entries_multiclub.pdf']) {
  const pg = await b.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:8099/', { waitUntil: 'networkidle0' });
  await (await pg.$('#pdf')).uploadFile(path.join(root, 'demo', demo));
  if (demo.includes('multiclub')) { await pg.evaluate(() => { document.querySelector('details.opt').open = true; }); await pg.type('#club', 'Demo Swimming Club'); }   // exact match after ignoring "Swimming Club"/"SC"
  await pg.click('#go'); await new Promise(r => setTimeout(r, 2500));
  if (await pg.$eval('#confirmsug', e => !e.classList.contains('hidden'))) await pg.click('#confirmsug');
  await pg.click('#topreview'); await new Promise(r => setTimeout(r, 600));
  const info = await pg.evaluate(() => {
    const mm = v => v / 3.7795, text = document.getElementById('pcount').textContent, m = /(\d+) sheets? on (\d+) page/.exec(text);
    const spread = [...document.querySelectorAll('.strip table')].map(t => { const h = [...t.querySelectorAll('tr.w,tr.hd,tr.a,tr.b')].map(r => mm(r.getBoundingClientRect().height)); return Math.max(...h) - Math.min(...h); });
    return { sheets: m && +m[1], pages: m && +m[2], pageEls: document.querySelectorAll('.page').length,
      rowSpread: Math.max(...spread), stripClip: [...document.querySelectorAll('.strip')].filter(s => s.scrollHeight > s.clientHeight + 1).length,
      pageClip: [...document.querySelectorAll('.page')].filter(p => p.scrollHeight > p.clientHeight + 1).length,
      cellOverflow: [...document.querySelectorAll('.d')].filter(d => d.dataset.fit !== 'ok').length };
  });
  const buf = await pg.pdf({ width: '210mm', height: '297mm', margin: { top: 0, right: 0, bottom: 0, left: 0 }, printBackground: true });
  const txt = buf.toString('latin1'), pdfPages = (txt.match(/\/Type\s*\/Page[^s]/g) || []).length, box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(txt);
  const ok = info.pages && pdfPages === info.pages && info.pageEls === info.pages && box && Math.abs(+box[1] - 595) < 2 && Math.abs(+box[2] - 842) < 2 &&
    info.rowSpread < 0.05 && !info.stripClip && !info.pageClip && !info.cellOverflow && !errs.length;
  console.log(demo, JSON.stringify({ ...info, pdfPages, mediaBox: box && box[1] + 'x' + box[2], scriptErrors: errs.length }), '->', ok ? 'PASS' : 'FAIL');
  allOk = allOk && !!ok; await pg.close();
  }
  await b.close(); srv.kill(); process.exit(allOk ? 0 : 1);
})().catch(e => { console.log('ERROR', e.message); srv.kill(); process.exit(1); });
