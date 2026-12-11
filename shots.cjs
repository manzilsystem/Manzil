const { chromium } = require('playwright');
const OUT = process.env.OUT || '/downloads/shots';
const TAG = process.env.TAG || 'before';
const URL = process.env.URL || 'https://manzilsystem.github.io/Manzil/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const sizes = [['m390', { width: 390, height: 844 }, 3], ['d1440', { width: 1440, height: 900 }, 1]];
  for (const [name, vp, dpr] of sizes) {
    for (const theme of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr, colorScheme: theme });
      const page = await ctx.newPage();
      await page.addInitScript((t) => { try { localStorage.setItem('manzil-theme', t); localStorage.setItem('theme', t); } catch (e) {} }, theme);
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => ({
        sh: document.documentElement.scrollHeight, ih: window.innerHeight,
        sw: document.documentElement.scrollWidth, iw: window.innerWidth,
        theme: document.documentElement.getAttribute('data-theme'),
      }));
      console.log(name, theme, JSON.stringify(m));
      await page.screenshot({ path: `${OUT}/${TAG}-login-${name}-${theme}.png` });
      await ctx.close();
    }
  }
  await browser.close();
})();
