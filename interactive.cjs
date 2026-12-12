const { chromium } = require('playwright');

(async () => {
  const url = process.argv[2];
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  const t = await page.evaluate(async () => {
    const t0 = performance.now();
    const hit = () => {
      const input = document.getElementById('authIdentifier');
      if (!input) return -1;
      const style = getComputedStyle(input);
      const r = input.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || r.height <= 0) return -1;
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!at) return -1;
      return at === input || input.contains(at) || at.contains(input) ? Math.round(performance.now() - t0) : -1;
    };
    const deadline = performance.now() + 15000;
    while (performance.now() < deadline) {
      const ms = hit();
      if (ms >= 0) return ms;
      await new Promise((r) => setTimeout(r, 25));
    }
    return -1;
  });
  console.log(url, 'interactive at', t, 'ms');
  await browser.close();
})();
