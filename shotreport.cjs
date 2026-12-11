const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const items = [
    ['/downloads/shots/lh-report-baseline-m390.html', '/downloads/shots/lh-shot-baseline-m390.png'],
    ['/downloads/shots/lh-report-night-m390.html', '/downloads/shots/lh-shot-night-m390.png'],
  ];
  for (const [src, out] of items) {
    const ctx = await b.newContext({ viewport: { width: 1500, height: 1150 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.goto('file://' + src, { waitUntil: 'networkidle', timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.screenshot({ path: out });
    const txt = await p.evaluate(() => {
      const metrics = [...document.querySelectorAll('.lh-metric')].slice(0, 6).map(m => m.innerText.replace(/\n/g, ' '));
      return { metrics };
    });
    console.log(out, JSON.stringify(txt));
    await ctx.close();
  }
  await b.close();
})();
