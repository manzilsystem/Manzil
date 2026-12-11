const { chromium } = require('playwright');
const norm = (s) => s.replace(/127\.0\.0\.1:812[34]/g, 'HOST');
async function snap(browser, url, theme, w) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => { try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {} }, theme);
  if (process.env.BLOCK === 'style' && url.includes('8123')) await p.route('**/css/style.css*', r => r.abort());
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(900);
  const data = await p.evaluate(() => {
    document.querySelectorAll('template').forEach(t => { const f = t.content.cloneNode(true); t.parentNode.insertBefore(f, t); });
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const map = {};
    map['#html'] = sig(document.documentElement); map['#body'] = sig(document.body);
    const walk = (el, path) => { let i = 0; for (const c of el.children) { const pth = path + '/' + i; map[pth] = sig(c); walk(c, pth); i++; } };
    walk(document.body, 'body'); return map;
  });
  await ctx.close(); return data;
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const combos = process.argv[2] ? process.argv[2].split(',').map(x => x.split(':')) : [['390','dark']];
  for (const [w, theme] of combos) {
    const A = await snap(b, 'http://127.0.0.1:8124/index.html', theme, w);
    const B = await snap(b, 'http://127.0.0.1:8123/index.html', theme, w);
    const ka = Object.keys(A), kb = Object.keys(B);
    const onlyA = ka.filter(k => !(k in B)).length, onlyB = kb.filter(k => !(k in A)).length;
    let diff = 0; const samples = [];
    for (const k of ka) if (k in B && norm(A[k]) !== norm(B[k])) { diff++; if (samples.length < 2) samples.push(k + ' ' + norm(A[k]).slice(0,60) + ' VS ' + norm(B[k]).slice(0,60)); }
    console.log(w + ' ' + theme + ': nodesA=' + ka.length + ' nodesB=' + kb.length + ' onlyA=' + onlyA + ' onlyB=' + onlyB + ' diffs=' + diff);
    samples.forEach(s => console.log('   ' + s));
  }
  await b.close();
})();
