const { chromium } = require('playwright');
const OUT = process.env.OUT || '/downloads/shots';
const TAG = process.env.TAG || 'mod';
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
      const info = await page.evaluate(() => {
        const m = document.getElementById('passwordRecoveryModal');
        if (!m) return { error: 'no modal' };
        m.classList.remove('hidden'); m.classList.add('flex');
        m.removeAttribute('inert'); m.setAttribute('aria-hidden', 'false');
        const i = m.querySelector('i.fa-solid');
        const cs = i ? getComputedStyle(i, '::before').content : null;
        const r = i ? i.getBoundingClientRect() : null;
        return { icon: i ? i.className : null, content: cs, w: r && Math.round(r.width), h: r && Math.round(r.height), fontFamily: i ? getComputedStyle(i).fontFamily : null };
      });
      await page.waitForTimeout(600);
      console.log(TAG, name, theme, JSON.stringify(info));
      await page.screenshot({ path: `${OUT}/${TAG}-${name}-${theme}.png` });
      const el = await page.$('#passwordRecoveryModal form');
      if (el) await el.screenshot({ path: `${OUT}/${TAG}-card-${name}-${theme}.png` });
      await ctx.close();
    }
  }
  await browser.close();
})();
