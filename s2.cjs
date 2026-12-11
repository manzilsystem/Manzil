const { chromium } = require('playwright');
(async () => {
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle' });
const r = await p.evaluate(() => { let c = 0, t = 0; document.querySelectorAll('body *').forEach(el => { if (el.offsetParent === null) return; const f = getComputedStyle(el).fontFamily; if (/Cairo/.test(f)) c++; if (/Tajawal/.test(f)) t++; }); return { c, t, loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ':' + f.weight) }; });
console.log(JSON.stringify(r));
await b.close();
})();
