const { chromium } = require('playwright');
(async () => {
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle' });
const s = await p.evaluate(() => [...document.querySelectorAll('script[src]')].map(x => (x.defer?'defer ':(x.async?'async ':'sync  ')) + x.getAttribute('src')));
console.log(s.join('\n'));
await b.close();
})();
