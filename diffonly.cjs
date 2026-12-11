const { chromium } = require('playwright');
const { spawn } = require('child_process');
const norm = (s) => s.replace(/127\.0\.0\.1:812[3-6]/g, 'HOST');

const [w, theme] = (process.argv[2] || '390:dark').split(':');
const MODE = process.argv[3] || 'plain';

function srv(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

async function snap(browser, url, port) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => { try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {} }, theme);
  if (url.includes('8123')) {
    if (MODE === 'blockstyle') await p.route('**/css/style.css*', r => r.abort());
    if (MODE === 'blockswap') await p.route('**/js/ui-prefs.js*', r => r.abort());
  }
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(MODE === 'blockstyle' ? 1400 : 900);
  const data = await p.evaluate(() => {
    document.querySelectorAll('template').forEach(t => { const f = t.content.cloneNode(true); t.parentNode.insertBefore(f, t); });
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const map = {}, tag = {};
    map['#html'] = sig(document.documentElement); map['#body'] = sig(document.body);
    const walk = (el, path) => { let i = 0; for (const c of el.children) { const pth = path + '/' + i; map[pth] = sig(c); tag[pth] = c.tagName + '.' + (c.className && c.className.toString ? c.className.toString().slice(0, 40) : ''); walk(c, pth); i++; } };
    walk(document.body, 'body'); return { map, tag };
  });
  await ctx.close(); return data;
}

(async () => {
  const s1 = { kill(){} }, s2 = { kill(){} };
  await new Promise(r => setTimeout(r, 2500));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const A = await snap(b, 'http://127.0.0.1:8124/index.html', 8126);
  const B = await snap(b, 'http://127.0.0.1:8123/index.html', 8125);
  let n = 0;
  for (const k of Object.keys(A.map)) {
    if (!(k in B.map)) continue;
    const a = norm(A.map[k]).split(';'), bb = norm(B.map[k]).split(';');
    if (a.join(';') === bb.join(';')) continue;
    n++;
    console.log('== ' + k + '  ' + (A.tag[k] || '') + '  (branch: ' + (B.tag[k] || '') + ')');
    const sb = new Set(bb);
    for (const p of a) if (!sb.has(p)) console.log('   BASE ONLY: ' + p);
    const sa = new Set(a);
    for (const p of bb) if (!sa.has(p)) console.log('   BRANCH ONLY: ' + p);
  }
  console.log('elements differing: ' + n);
  await b.close(); s1.kill(); s2.kill();
})();
