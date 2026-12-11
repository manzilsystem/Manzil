const { chromium } = require('playwright');
(async () => {
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const RE = /js\/(reports\/|settings\.js|subscription-rates|cashbox|monthly-close|owner-|backup\.js|assistant-groq|platform\/)/;
for (const block of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e.message).slice(0, 50)));
  if (block) await p.route(RE, r => r.abort());
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const info = await p.evaluate(() => { const c = document.querySelector('.auth-shell'); return { has: !!c, color: c && getComputedStyle(c).color, h: document.body.scrollHeight }; });
  console.log((block ? 'blocked ' : 'normal  ') + JSON.stringify(info) + ' errors=' + errs.length);
  await ctx.close();
}
await b.close();
})();
