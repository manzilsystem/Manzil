const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    const out = { total: 0, none: [], fonts: {} };
    document.querySelectorAll('i[class*="fa-"], span[class*="fa-"]').forEach(el => {
      const cls = [...el.classList].filter(c => /^fa-/.test(c) && c !== 'fa-solid' && c !== 'fa-regular' && c !== 'fa-brands');
      if (!cls.length) return;
      out.total++;
      const c = getComputedStyle(el, '::before').content;
      const w = Math.round(el.getBoundingClientRect().width);
      if (!c || c === 'none' || c === 'normal' || w === 0) out.none.push(cls.join(' ') + ' | ' + c + ' | w=' + w);
    });
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
