const { chromium } = require('@playwright/test');
const url = process.argv[2], tag = process.argv[3];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'load' });
  await pg.waitForTimeout(2200);
  await pg.evaluate(() => {
    document.body.classList.remove('session-locked','modal-open');
    for (const o of ['loginOverlay','pinLockModal']) { const l = document.getElementById(o); if (l) l.style.display = 'none'; }
    document.querySelectorAll('section[id^=tab-]').forEach(s => s.classList.add('hidden'));
    const t = document.getElementById('tab-dashboard'); t.classList.remove('hidden'); t.style.display = 'block';
  });
  await pg.waitForTimeout(800);
  const m = await pg.evaluate(() => {
    const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { w: Math.round(r.width), h: Math.round(r.height), font: cs.fontSize, bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius }; };
    const nb = document.getElementById('noticeBoardContent');
    const btns = nb ? [...nb.querySelectorAll('button')].map(x => ({ t: x.textContent.trim().slice(0,8), ...box(x) })) : [];
    return { filter: box(document.getElementById('dashboardPeriodFilter')), noticeBtns: btns };
  });
  const el = await pg.$('#noticeBoardContent');
  if (el) { const bb = await el.boundingBox(); await pg.screenshot({ path: `/downloads/ds1/dashboard-${tag}.png`, clip: { x: Math.max(0,bb.x-8), y: Math.max(0,bb.y-8), width: Math.min(390,Math.round(bb.width)+16), height: Math.min(600,Math.round(bb.height)+16) } }); }
  console.log(tag + ':' + JSON.stringify(m));
  await b.close();
})();
