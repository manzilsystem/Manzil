const { chromium } = require('playwright');
const OUT = process.env.OUT || '/downloads/shots';
const TAG = process.env.TAG || 'x';
const URL = process.env.URL || 'http://127.0.0.1:8123/index.html';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const sizes = [['m390', { width: 390, height: 844 }, 3], ['d1440', { width: 1440, height: 900 }, 1]];
  for (const [name, vp, dpr] of sizes) {
    for (const theme of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      await page.addInitScript((t) => { try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {} }, theme);
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
      await page.waitForTimeout(1200);
      const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: window.innerHeight, theme: document.documentElement.getAttribute('data-theme'), sw: document.documentElement.scrollWidth }));
      console.log(TAG, name, theme, JSON.stringify(m));
      await page.screenshot({ path: `${OUT}/${TAG}-${name}-${theme}.png` });
      await ctx.close();
    }
  }
  await browser.close();
})();
