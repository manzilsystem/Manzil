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
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  const timeline = await page.evaluate(async () => {
    const t0 = performance.now();
    const out = [];
    const visible = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.width > 0 && r.height > 0;
    };
    let last = '';
    const tick = () => {
      const shell = document.querySelector('.auth-shell');
      const splash = document.getElementById('appSplash');
      const brand = document.querySelector('.auth-brand-head img');
      const state = [visible(shell) ? 'shell' : '-', visible(splash) ? 'splash' : '-', visible(brand) ? 'brand' : '-'].join('|');
      if (state !== last) { out.push({ t: Math.round(performance.now() - t0), state }); last = state; }
    };
    const id = setInterval(tick, 50);
    await new Promise((r) => setTimeout(r, 9000));
    clearInterval(id);
    return out;
  });
  console.log('timeline (ms from commit):');
  timeline.forEach((e) => console.log('  ', e.t, e.state));
  await browser.close();
})();
