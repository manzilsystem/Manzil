const { chromium } = require('playwright');
async function snap(browser, url, theme, w) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => { try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {} }, theme);
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1500);
  const data = await p.evaluate(() => {
    document.querySelectorAll('template').forEach(t => { const f = t.content.cloneNode(true); t.parentNode.insertBefore(f, t); });
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const map = {};
    map['#html'] = sig(document.documentElement);
    map['#body'] = sig(document.body);
    const walk = (el, path) => {
      let i = 0;
      for (const c of el.children) { const pth = path + '/' + i; map[pth] = c.tagName + '|' + (c.className || '').toString().slice(0, 40) + '|' + sig(c); walk(c, pth); i++; }
    };
    walk(document.body, 'body');
    return map;
  });
  await ctx.close();
  return data;
}
(async () => {
  const theme = process.argv[2] || 'dark', w = +(process.argv[3] || 1440);
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const A = await snap(b, 'http://127.0.0.1:8124/index.html', theme, w);
  const B = await snap(b, 'http://127.0.0.1:8123/index.html', theme, w);
  const ka = Object.keys(A), kb = Object.keys(B);
  const onlyA = ka.filter(k => !(k in B)), onlyB = kb.filter(k => !(k in A));
  let diff = 0; const samples = [];
  for (const k of ka) { if (k in B && A[k] !== B[k]) { diff++; if (samples.length < 4) {
    const sa = A[k].includes('|') ? A[k].split('|')[2] : A[k];
    const sb = B[k].includes('|') ? B[k].split('|')[2] : B[k];
    const pa = sa.split(';'), pb = sb.split(';');
    const d = []; for (let j = 0; j < Math.max(pa.length, pb.length); j++) if (pa[j] !== pb[j]) d.push((pa[j]||'∅') + ' → ' + (pb[j]||'∅'));
    samples.push('  ' + k + ' ' + d.slice(0,3).join(' | '));
  } } }
  console.log('theme=' + theme + ' w=' + w + ' nodesA=' + ka.length + ' nodesB=' + kb.length + ' onlyA=' + onlyA.length + ' onlyB=' + onlyB.length + ' diffs=' + diff);
  samples.forEach(s => console.log(s.slice(0, 400)));
  await b.close();
})();
