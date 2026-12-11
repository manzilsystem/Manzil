const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');

const LOG = '/tmp/cmp2.log';
const out = (s) => { const line = `[${new Date().toISOString().slice(11, 19)}] ${s}`; fs.appendFileSync(LOG, line + '\n'); };
const norm = (s) => s.replace(/127\.0\.0\.1:812[34]/g, 'HOST');

const COMBOS = process.argv[2] ? process.argv[2].split(',').map(x => x.split(':')) : [
  ['390', 'dark'], ['390', 'light'],
  ['768', 'dark'], ['768', 'light'],
  ['1440', 'dark'], ['1440', 'light'],
  ['2560', 'dark'], ['2560', 'light']
];

const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

async function snap(browser, url, theme, w, mode) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => {
    try {
      localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() }));
      localStorage.setItem('manzil:platform:theme', t);
    } catch (e) {}
  }, theme);
  const isBranch = url.includes('8123');
  if (isBranch && mode === 'blockstyle') await p.route('**/css/style.css*', r => r.abort());
  if (isBranch && mode === 'blockswap') {
    await p.route('**/js/ui-prefs.js*', async (route) => {
      const resp = await route.fetch();
      const body = await resp.text();
      const patched = body.replace(/\nif \(typeof document !== 'undefined' && typeof document\.addEventListener[\s\S]*$/, '\n');
      await route.fulfill({ response: resp, body: patched });
    });
  }
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => {
    const l = document.querySelector('link[data-defer-media]');
    return !l || l.media === 'all' || l.media === 'print';
  }, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(700);
  const data = await p.evaluate((freeze) => {
    const st = document.createElement('style'); st.textContent = freeze; document.head.appendChild(st);
    document.querySelectorAll('template').forEach(t => { const f = t.content.cloneNode(true); t.parentNode.insertBefore(f, t); });
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const full = {}, login = {};
    full['#html'] = sig(document.documentElement); full['#body'] = sig(document.body);
    const walk = (el, path, into) => { let i = 0; for (const c of el.children) { const pth = path + '/' + i; into[pth] = sig(c); walk(c, pth, into); i++; } };
    walk(document.body, 'body', full);
    const shell = document.querySelector('.auth-shell');
    const host = shell ? shell.parentElement : null;
    if (host) { login['#host'] = sig(host); walk(host, 'host', login); }
    login['#html'] = full['#html']; login['#body'] = full['#body'];
    const l = document.querySelector('link[data-defer-media]');
    return {
      full, login,
      fullMedia: l ? l.media : 'none',
      shellScroll: shell ? [shell.scrollWidth, shell.clientWidth, shell.scrollHeight, shell.clientHeight] : null,
      docScroll: [document.documentElement.scrollWidth, document.documentElement.clientWidth, document.documentElement.scrollHeight, document.documentElement.clientHeight]
    };
  }, FREEZE);
  await ctx.close();
  return data;
}

const RESULTS = [];
function save(label, rec) { RESULTS.push({ label, ...rec }); fs.writeFileSync('/downloads/manzil/proof/results.json', JSON.stringify(RESULTS, null, 1)); }

function cmp(A, B, label) {
  const ka = Object.keys(A), kb = Object.keys(B);
  let diff = 0; const samples = [];
  for (const k of ka) {
    if (!(k in B)) continue;
    if (norm(A[k]) === norm(B[k])) continue;
    diff++;
    if (samples.length < (process.env.ALLSAMPLES ? 40 : 3)) {
      const a = norm(A[k]).split(';'), b = norm(B[k]).split(';');
      const sb = new Set(b), sa = new Set(a);
      const missing = a.filter(x => !sb.has(x)).slice(0, 4), extra = b.filter(x => !sa.has(x)).slice(0, 4);
      samples.push(k + ' MISSING[' + missing.join(' | ') + '] EXTRA[' + extra.join(' | ') + ']');
    }
  }
  out(`${label}: nodes ${ka.length}/${kb.length} onlyA=${ka.filter(k => !(k in B)).length} onlyB=${kb.filter(k => !(k in A)).length} diffs=${diff}`);
  samples.forEach(s => out('    ' + s));
  save(label, { nodes: [ka.length, kb.length], onlyA: ka.filter(k => !(k in B)).length, onlyB: kb.filter(k => !(k in A)).length, diffs: diff, samples });
  return diff;
}

function startServer(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

(async () => {
  fs.writeFileSync(LOG, '');
  const s1 = startServer('/downloads/manzil', 8123);
  const s2 = startServer('/tmp/manzil-main', 8124);
  await new Promise(r => setTimeout(r, 2500));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const BASE = 'http://127.0.0.1:8124/index.html', BR = 'http://127.0.0.1:8123/index.html';
  for (const [w, theme] of COMBOS) {
    const t0 = Date.now();
    const A = await snap(browser, BASE, theme, w, 'plain');
    const Bp = await snap(browser, BR, theme, w, 'plain');
    out(`--- ${w} ${theme} base load ok, fullMedia=${Bp.fullMedia} shell=${JSON.stringify(Bp.shellScroll)} doc=${JSON.stringify(Bp.docScroll)}`);
    fs.writeFileSync(`/downloads/manzil/proof/layout-${w}-${theme}.json`, JSON.stringify({ width: w, theme, shellScroll: Bp.shellScroll, docScroll: Bp.docScroll, fullMedia: Bp.fullMedia }, null, 1));
    cmp(A.full, Bp.full, `PLAIN-full ${w} ${theme}`);
    const Bs = await snap(browser, BR, theme, w, 'blockstyle');
    cmp(A.login, Bs.login, `BLOCKED-style-login ${w} ${theme} media=${Bs.fullMedia}`);
    cmp(A.full, Bs.full, `BLOCKED-style-FULL ${w} ${theme} media=${Bs.fullMedia}`);
    const Bw = await snap(browser, BR, theme, w, 'blockswap');
    cmp(A.login, Bw.login, `BLOCKED-swap-login ${w} ${theme} media=${Bw.fullMedia}`);
    out(`--- ${w} ${theme} done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  await browser.close(); s1.kill(); s2.kill();
  out('DONE');
})();
