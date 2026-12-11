const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  for (const [label, block] of [['normal', false], ['defer-blocked', true]]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    if (block) await p.route('**/js/css-defer.js*', r => r.abort());
    await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle', timeout: 60000 });
    await p.waitForTimeout(1200);
    const info = await p.evaluate(() => {
      const el = document.querySelector('.auth-shell, #authScreen, .auth-card');
      const cs = el ? getComputedStyle(el) : null;
      return { found: !!el, bg: cs ? cs.backgroundColor : null, color: cs ? cs.color : null, font: cs ? cs.fontFamily.slice(0, 30) : null, htmlBg: getComputedStyle(document.documentElement).backgroundColor };
    });
    console.log(label, JSON.stringify(info));
    await p.screenshot({ path: '/downloads/shots/block-' + label + '-m390.png' });
    await ctx.close();
  }
  await b.close();
})();
