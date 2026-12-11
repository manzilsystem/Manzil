const { chromium } = require('@playwright/test');
const FIXTURE = { month: '2026-12', time_zone: 'Africa/Cairo', reconciled: true,
  accounts: {
    main: { opening_balance: 400, income: 2300, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 2300, closing_balance: 2700 },
    development: { opening_balance: 32000, income: 0, expenses: 25000, transfers_in: 0, transfers_out: 0, net_movement: -25000, closing_balance: 7000 },
    emergency: { opening_balance: 0, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 0 } },
  totals: { opening_balance: 32400, income: 2300, expenses: 25000, transfers_in: 0, transfers_out: 0, net_movement: -22700, closing_balance: 9700 } };
(async () => {
  const b = await chromium.launch();
  const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  pg.setDefaultTimeout(20000);
  await pg.goto(process.argv[2] + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => { document.documentElement.setAttribute('data-theme','light'); window.currentUserRole='manager';
    document.body.classList.remove('session-locked','modal-open','owner-mode');
    document.getElementById('pinLockModal')?.classList.add('hidden');
    state.buildingName='برج الهدي'; state.managerName='محمد عادل'; renderAll(); switchTab('reports'); });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => { const btn = document.querySelector('button[data-report-nav="monthlyClose"]'); if (btn) btn.click(); });
  await pg.waitForTimeout(1200);
  await pg.evaluate((fx) => { const box = document.getElementById('monthlyClosePreview');
    box.innerHTML = renderMonthlyClosePreview(fx);
    if (typeof markReportPreviewStale === 'function') markReportPreviewStale('monthlyClosePreview', false);
    const t = document.getElementById('printBuildingTitle'), m = document.getElementById('printBuildingMeta');
    if (t) t.textContent = 'مراجعة الإقفال الشهري - ' + state.buildingName;
    if (m) m.textContent = 'شهر ' + monthlyCloseMonthLabel(fx.month) + ' • ' + state.managerName;
    document.body.classList.add('print-monthly-close');
    if (typeof markPrintableReport === 'function') markPrintableReport('monthlyClosePanel'); }, FIXTURE);
  await pg.waitForTimeout(1200);
  await pg.evaluate(() => applyPrintPaper('A5'));
  await pg.waitForTimeout(400);
  await pg.pdf({ path: '/downloads/print5/mc-A5.pdf', printBackground: true, preferCSSPageSize: true });
  console.log('done');
  await b.close();
})();
