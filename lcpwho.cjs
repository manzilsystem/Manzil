const { chromium } = require('playwright');

(async () => {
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
    try {
      localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: 'dark', updatedAt: Date.now() }));
      localStorage.setItem('manzil:platform:theme', 'dark');
    } catch (e) {}
    window.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const el = e.element;
        window.__lcp.push({
          time: Math.round(e.startTime),
          size: e.size,
          tag: el ? el.tagName : 'n/a',
          cls: el && el.className ? String(el.className).slice(0, 60) : '',
          id: el ? el.id : '',
          url: e.url || (el && el.currentSrc) || '',
          text: el ? (el.textContent || '').trim().slice(0, 40) : ''
        });
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto('https://manzilsystem.github.io/Manzil/', { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(6000);
  const lcp = await page.evaluate(() => window.__lcp);
  console.log('LCP candidates (last is the final one):');
  lcp.forEach((e) => console.log('  ', JSON.stringify(e)));
  const timing = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0] || {};
    const paint = performance.getEntriesByType('paint').map((p) => ({ name: p.name, t: Math.round(p.startTime) }));
    return { fcp: paint, domContentLoaded: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0) };
  });
  console.log('timing:', JSON.stringify(timing));
  await browser.close();
})();
