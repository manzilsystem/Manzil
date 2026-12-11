const { chromium } = require('@playwright/test');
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
  const out = await pg.evaluate(() => {
    const toolbar = document.querySelector('#tab-reports .report-panel:not(.hidden) .report-toolbar');
    const before = { open: toolbar.classList.contains('is-open'), aria: toolbar.querySelector('[data-report-filters-toggle]').getAttribute('aria-expanded'), h: +toolbar.getBoundingClientRect().height.toFixed(1) };
    const sel = document.getElementById('periodReportPurpose');
    const option = Array.from(sel.options).find(o => o.value && o.value !== 'all' && o.value !== 'none');
    if (option) { sel.value = option.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    if (typeof renderReportFilterSummaries === 'function') renderReportFilterSummaries();
    const after = { open: toolbar.classList.contains('is-open'), aria: toolbar.querySelector('[data-report-filters-toggle]').getAttribute('aria-expanded'), h: +toolbar.getBoundingClientRect().height.toFixed(1), line: (toolbar.querySelector('[data-report-filter-line]') || {}).textContent || null, badge: (toolbar.querySelector('[data-report-filters-count]') || {}).textContent || null, purpose: option ? option.textContent.trim() : null };
    return { before, after };
  });
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: '/downloads/filter-bar/after/bar-autopen-390.png', clip: { x: 0, y: 240, width: 390, height: 460 } });
  await b.close();
  console.log(JSON.stringify(out, null, 1));
})();
