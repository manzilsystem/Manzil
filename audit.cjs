const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const reqs = [];
  p.on('response', async (r) => { try { const h = r.headers(); reqs.push({ u: r.url().replace('https://manzilsystem.github.io/Manzil/', ''), s: r.status(), t: r.request().resourceType(), len: +(h['content-length'] || 0) }); } catch (e) {} });
  await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(2000);
  const imgs = await p.evaluate(() => [...document.images].map(i => ({ src: (i.currentSrc||i.src).split('/').pop().split('?')[0], w: i.getAttribute('width'), h: i.getAttribute('height'), nat: i.naturalWidth, shown: i.offsetWidth > 0, top: Math.round(i.getBoundingClientRect().top), fp: i.getAttribute('fetchpriority'), lazy: i.getAttribute('loading') })));
  console.log('=== requests by size:');
  reqs.sort((a,b)=>b.len-a.len).slice(0,15).forEach(r => console.log('  ' + String(r.len).padStart(7) + ' ' + r.t.padEnd(10) + ' ' + r.u.slice(0,70)));
  console.log('=== images:');
  imgs.forEach(i => console.log('  ' + JSON.stringify(i)));
  await b.close();
})();
