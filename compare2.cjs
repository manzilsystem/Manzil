const { chromium } = require('playwright');
async function snap(browser, url, theme) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => { try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {} }, theme);
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1500);
  const data = await p.evaluate(() => {
    document.querySelectorAll('template').forEach(t => {
      const frag = t.content.cloneNode(true);
      t.parentNode.insertBefore(frag, t);
    });
    const map = {};
    const walk = (el, path) => {
      const cs = getComputedStyle(el);
      const pairs = [];
      for (let k = 0; k < cs.length; k++) pairs.push(cs[k] + ':' + cs.getPropertyValue(cs[k]));
      pairs.sort();
      map[path] = el.tagName + '|' + (el.className || '').toString().slice(0, 50) + '|' + pairs.join(';');
      let i = 0;
      for (const c of el.children) { walk(c, path + '/' + i); i++; }
    };
    walk(document.documentElement, 'html');
    return map;
  });
  await ctx.close();
  return data;
}
(async () => {
  const theme = process.argv[2] || 'dark';
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const A = await snap(b, 'http://127.0.0.1:8124/index.html', theme);
  const B = await snap(b, 'http://127.0.0.1:8123/index.html', theme);
  const ka = Object.keys(A), kb = Object.keys(B);
  const onlyA = ka.filter(k => !(k in B)), onlyB = kb.filter(k => !(k in A));
  let diff = 0; const samples = [];
  for (const k of ka) {
    if (!(k in B)) continue;
    if (A[k] !== B[k]) {
      diff++;
      if (samples.length < 6) {
        const pa = A[k].split('|')[2].split(';'), pb = B[k].split('|')[2].split(';');
        const d = [];
        for (let j = 0; j < Math.max(pa.length, pb.length); j++) if (pa[j] !== pb[j]) d.push((pa[j]||'∅') + ' → ' + (pb[j]||'∅'));
        samples.push('  <' + A[k].split('|')[0] + ' ' + A[k].split('|')[1] + '> ' + d.slice(0, 4).join(' | '));
      }
    }
  }
  console.log('theme=' + theme + ' nodesA=' + ka.length + ' nodesB=' + kb.length + ' onlyA=' + onlyA.length + ' onlyB=' + onlyB.length + ' styleDiffs=' + diff);
  samples.forEach(s => console.log(s));
  await b.close();
})();
