const { chromium } = require('@playwright/test');
const URL_ = process.argv[2];
const SEL = '#tab-reports .report-panel:not(.hidden) .report-toolbar';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 } });
  const pg = await ctx.newPage();
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    window.currentUserRole = 'manager'; document.body.classList.remove('session-locked'); setAuthModal(false);
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير' } };");
    state.buildingName = 'برج الهدى'; state.managerName = 'مدير'; state.floorCount = 3; state.apartmentsPerFloor = 2;
    state.residents = []; state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
    state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
    renderAll(); switchTab('reports'); switchReportTab('period');
  });
  await pg.waitForTimeout(1400);
  const info = await pg.evaluate(SEL => {
    const t = document.querySelector(SEL);
    const cs = getComputedStyle(t);
    return {
      barH: +t.getBoundingClientRect().height.toFixed(2),
      minHeight: cs.minHeight, padding: cs.padding, gap: cs.gap, align: cs.alignItems,
      children: Array.from(t.children).map(c => ({ cls: (c.className||'').toString().slice(0,44), h: +c.getBoundingClientRect().height.toFixed(2), disp: getComputedStyle(c).display }))
    };
  }, SEL);
  await b.close();
  console.log(JSON.stringify(info, null, 1));
})();
