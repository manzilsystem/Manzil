const { chromium } = require('@playwright/test');
const url = process.argv[2], tag = process.argv[3];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(url, { waitUntil: 'load' });
  await pg.waitForTimeout(2200);
  const m = await pg.evaluate(() => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked','modal-open','owner-mode');
    for (const o of ['loginOverlay','pinLockModal']) { const l = document.getElementById(o); if (l) l.style.display = 'none'; }
    try { sessionStorage.setItem('manzilAssistantGreetingSeen','1'); } catch (e) {}
    state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
    state.residents = []; state.income = []; state.expenses = [];
    state.notices = [{ id: 'n1', text: 'صيانة الأسانسير يوم الجمعة من ١٠ص لـ٢م', date: new Date().toISOString(), pinned: false }];
    state.floorCount = 3; state.apartmentsPerFloor = 2;
    renderAll();
    document.querySelectorAll('details').forEach(d => { d.open = true; });
    document.querySelectorAll('section[id^=tab-]').forEach(s => s.classList.add('hidden'));
    const t = document.getElementById('tab-dashboard'); t.classList.remove('hidden'); t.style.display = 'block';
    const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { w: Math.round(r.width), h: Math.round(r.height), font: cs.fontSize, bg: cs.backgroundColor, radius: cs.borderRadius, vis: r.width > 0 }; };
    const nb = document.getElementById('noticeBoardContent');
    return { filter: box(document.getElementById('dashboardPeriodFilter')),
             noticeBtns: nb ? [...document.querySelectorAll('details button')].map(x => ({ t: x.textContent.trim().slice(0,8), ...box(x) })) : 'no nb',
             nbBox: nb ? box(nb) : null };
  });
  await pg.waitForTimeout(500);
  await pg.evaluate(() => { const el = document.getElementById('noticeBoardContent'); if (el) el.scrollIntoView({ block: 'center' }); });
  await pg.waitForTimeout(400);
  await pg.screenshot({ path: `/downloads/ds1/dashboard-${tag}.png` });
  console.log(tag + ':' + JSON.stringify(m));
  await b.close();
})();
