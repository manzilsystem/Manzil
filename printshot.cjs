const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const items = [['base', 'http://127.0.0.1:8124/index.html'], ['split', 'http://127.0.0.1:8123/index.html']];
  for (const [name, url] of items) {
    const ctx = await b.newContext({ viewport: { width: 794, height: 1123 } });
    const p = await ctx.newPage();
    await p.emulateMedia({ media: 'print' });
    await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.screenshot({ path: '/downloads/shots/print-' + name + '-a4.png' });
    await ctx.close();
  }
  await b.close();
})();
