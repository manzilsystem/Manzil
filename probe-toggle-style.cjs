const { chromium } = require('@playwright/test');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 } });
  const pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:8123/index.html?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    window.currentUserRole = 'manager'; document.body.classList.remove('session-locked'); setAuthModal(false);
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير' } };");
    state.buildingName = 'برج'; state.residents = []; state.income = []; state.expenses = []; state.notices = [];
    renderAll(); switchTab('reports'); switchReportTab('period');
  });
  await pg.waitForTimeout(1300);
  const out = await pg.evaluate(() => {
    const t = document.querySelector('#tab-reports .report-panel:not(.hidden) .report-toolbar');
    const btn = t.querySelector('[data-report-filters-toggle]');
    const cs = getComputedStyle(btn);
    const barCs = getComputedStyle(t);
    return {
      barH: t.getBoundingClientRect().height,
      barMinH: barCs.minHeight, barGap: barCs.gap, barPad: barCs.padding, barDisplay: barCs.display, barAlign: barCs.alignItems,
      btnH: btn.getBoundingClientRect().height, btnCssH: cs.height, btnMinH: cs.minHeight, btnMaxH: cs.maxHeight,
      btnPad: cs.padding, btnLine: cs.lineHeight, btnFont: cs.fontSize, btnBorder: cs.borderWidth, btnDisplay: cs.display
    };
  });
  await b.close();
  console.log(JSON.stringify(out, null, 1));
})();
