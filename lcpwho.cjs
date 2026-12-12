const { chromium } = require('playwright');

(async () => {
  const url = process.argv[2] || 'https://manzilsystem.github.io/Manzil/';
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const el = e.element;
        window.__lcp.push({
          time: Math.round(e.startTime), size: e.size,
          tag: el ? el.tagName : 'n/a',
          cls: el && el.className ? String(el.className).slice(0, 40) : '',
          url: e.url || (el && el.currentSrc) || ''
        });
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(6000);
  const lcp = await page.evaluate(() => window.__lcp);
  lcp.forEach((e) => console.log(JSON.stringify(e)));
  await browser.close();
})();
