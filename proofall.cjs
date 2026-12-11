const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');

const LOG = '/tmp/proof.log';
const out = (s) => { const line = `[${new Date().toISOString().slice(11, 19)}] ${s}`; fs.appendFileSync(LOG, line + '\n'); console.log(line); };
const norm = (s) => s.replace(/127\.0\.0\.1:812[34]/g, 'HOST');

const COMBOS = [
  ['390', 'dark'], ['390', 'light'],
  ['768', 'dark'], ['768', 'light'],
  ['1440', 'dark'], ['1440', 'light'],
  ['2560', 'dark'], ['2560', 'light']
];

function startServer(root, port) {
  const p = spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore', detached: false });
  return p;
}

async function snap(browser, url, theme, w, mode) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => {
    try {
      localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() }));
      localStorage.setItem('manzil:platform:theme', t);
    } catch (e) {}
  }, theme);
  if (url.includes('8123')) {
    if (mode === 'blockstyle') await p.route('**/css/style.css*', r => r.abort());
    if (mode === 'blockswap') await p.route('**/js/ui-prefs.js*', r => r.abort());
  }
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  // wait for the deferred stylesheet to be applied (swap), or for the blocked style to settle
  await p.waitForFunction(() => {
    const l = document.querySelector('link[data-defer-media]');
    if (!l) return true;
    return l.media === 'all' || l.media === 'print';
  }, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(mode === 'blockstyle' ? 1400 : 900);
  const info = await p.evaluate(() => {
    const l = document.querySelector('link[data-defer-media]');
    const crit = [...document.styleSheets].map(s => (s.href || '').split('/').pop()).filter(Boolean);
    document.querySelectorAll('template').forEach(t => { const f = t.content.cloneNode(true); t.parentNode.insertBefore(f, t); });
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const map = {};
    map['#html'] = sig(document.documentElement); map['#body'] = sig(document.body);
    const walk = (el, path) => { let i = 0; for (const c of el.children) { const pth = path + '/' + i; map[pth] = sig(c); walk(c, pth); i++; } };
    walk(document.body, 'body');
    return { map, fullMedia: l ? l.media : 'none', sheets: crit.length, loginScroll: (() => { const s = document.querySelector('.auth-shell'); return s ? [s.scrollWidth, s.clientWidth, s.scrollHeight, s.clientHeight] : null; })() };
  });
  await ctx.close();
  return info;
}

(async () => {
  fs.writeFileSync(LOG, '');
  const s1 = startServer('/downloads/manzil', 8123);
  const s2 = startServer('/tmp/manzil-main', 8124);
  await new Promise(r => setTimeout(r, 2500));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const jobs = [];
  for (const [w, theme] of COMBOS) jobs.push({ w, theme, mode: 'plain' });
  for (const [w, theme] of COMBOS) jobs.push({ w, theme, mode: 'blockstyle' });
  for (const [w, theme] of [['390', 'light'], ['768', 'dark'], ['1440', 'light'], ['2560', 'dark']]) jobs.push({ w, theme, mode: 'blockswap' });

  for (const job of jobs) {
    const t0 = Date.now();
    try {
      const A = await snap(browser, 'http://127.0.0.1:8124/index.html', job.theme, job.w, 'plain');
      const B = await snap(browser, 'http://127.0.0.1:8123/index.html', job.theme, job.w, job.mode);
      const ka = Object.keys(A.map), kb = Object.keys(B.map);
      let diff = 0; const samples = [];
      for (const k of ka) if (k in B.map && norm(A.map[k]) !== norm(B.map[k])) { diff++; if (samples.length < 2) samples.push(k + ' :: ' + norm(A.map[k]).slice(0, 50) + ' VS ' + norm(B.map[k]).slice(0, 50)); }
      out(`${job.mode} ${job.w} ${job.theme}: nodes ${ka.length}/${kb.length} onlyA=${ka.filter(k => !(k in B.map)).length} onlyB=${kb.filter(k => !(k in A.map)).length} diffs=${diff} fullMedia=${B.fullMedia} loginScroll=${JSON.stringify(B.loginScroll)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      samples.forEach(s => out('    ' + s));
    } catch (e) {
      out(`${job.mode} ${job.w} ${job.theme}: ERROR ${String(e).slice(0, 200)}`);
    }
  }
  await browser.close();
  s1.kill(); s2.kill();
  out('DONE');
})();
