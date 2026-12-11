const { chromium } = require('@playwright/test');
const SEL = '#tab-reports .report-panel:not(.hidden) .report-toolbar';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3 });
  const pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:8123/index.html?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    window.currentUserRole = 'manager'; document.body.classList.remove('session-locked'); setAuthModal(false);
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير' } };");
    state.buildingName = 'برج الهدى'; state.managerName = 'مدير'; state.floorCount = 3; state.apartmentsPerFloor = 2;
    state.residents = [{ id: 'r1', name: 'أحمد', floor: '1', apartmentNumber: '1', amount: 500 }];
    state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
    state.cashAccountBalances = { main: 5000, development: 0, emergency: 0 };
    renderAll(); switchTab('reports'); switchReportTab('period');
  });
  await pg.waitForTimeout(1400);
  const box = () => pg.evaluate(SEL => { const t = document.querySelector(SEL); const btn = t.querySelector('[data-report-filters-toggle]'); const r = btn.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; }, SEL);
  const collapsed = await box();
  await pg.screenshot({ path: '/downloads/filter-bar/after2/toggle-collapsed-390.png', clip: { x: 0, y: Math.max(0, collapsed.y - 12), width: 390, height: 70 } });
  await pg.evaluate(SEL => { const t = document.querySelector(SEL); t.classList.add('is-open'); const b = t.querySelector('[data-report-filters-toggle]'); if (b) b.setAttribute('aria-expanded', 'true'); }, SEL);
  await pg.waitForTimeout(400);
  const open = await box();
  await pg.screenshot({ path: '/downloads/filter-bar/after2/toggle-open-390.png', clip: { x: 0, y: Math.max(0, open.y - 12), width: 390, height: 420 } });
  const order = await pg.evaluate(SEL => {
    const t = document.querySelector(SEL);
    return Array.from(t.querySelectorAll('.report-field')).filter(f => f.offsetWidth || f.offsetHeight).map(f => {
      const label = f.querySelector('.report-field-label');
      const r = f.getBoundingClientRect();
      return { label: label ? label.textContent.trim() : '', x: +r.x.toFixed(0), y: +r.y.toFixed(0) };
    });
  }, SEL);
  await b.close();
  console.log(JSON.stringify({ collapsed, open, samePlace: collapsed.x === open.x && Math.abs(collapsed.y - open.y) < 1, order }, null, 1));
})();
