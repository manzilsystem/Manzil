const { chromium } = require('playwright');
const norm = (s) => s.replace(/127[.]0[.]0[.]1:812[34]/g, 'HOST');
async function snap(b, url, block) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  if (block) await p.route('**/css/style.css*', r => r.abort());
  await p.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(1000);
  const m = await p.evaluate(() => {
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const out = {};
    const walk = (el, path) => { let i = 0; for (const c of el.children) { const q = path + '/' + i; out[q] = c.tagName + '|' + (c.className||'').toString().slice(0,30) + '|' + sig(c); walk(c, q); i++; } };
    walk(document.body, 'b'); return out;
  });
  await ctx.close(); return m;
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const A = await snap(b, 'http://127.0.0.1:8124/index.html', false);
  const B = await snap(b, 'http://127.0.0.1:8123/index.html', true);
  const counts = {}; let n = 0;
  for (const k of Object.keys(A)) {
    if (!(k in B)) continue;
    if (norm(A[k]) === norm(B[k])) continue;
    n++;
    const sa = norm(A[k]).split('|')[2].split(';'), sb = norm(B[k]).split('|')[2].split(';');
    const mm = new Map(); sa.forEach(x => { const i = x.indexOf(':'); mm.set(x.slice(0,i), x.slice(i+1)); });
    for (const y of sb) { const i = y.indexOf(':'); const p = y.slice(0,i), v = y.slice(i+1); if (mm.get(p) !== v) counts[p] = (counts[p]||0)+1; }
  }
  console.log('differing elements=' + n);
  Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,12).forEach(([p,c]) => console.log('  ' + p + ' x' + c));
  await b.close();
})();
