const { chromium } = require('@playwright/test');
const fs = require('fs');
const URL_ = process.argv[2], OUT = process.argv[3];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.body.classList.remove('dark', 'session-locked'); setAuthModal(false); window.currentUserRole = 'manager';
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير' } };");
    state.buildingName = 'برج الهدى'; state.managerName = 'مدير'; state.buildingCity = 'طنطا';
    state.floorCount = 3; state.apartmentsPerFloor = 2;
    state.residents = [{ id: 'r1', name: 'أحمد سمير', floor: '1', apartmentNumber: '1', amount: 500 }, { id: 'r2', name: 'منى حسن', floor: '2', apartmentNumber: '3', amount: 500 }];
    state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
    state.cashAccountBalances = { main: 5000, development: 0, emergency: 0 };
    renderAll();
    if (typeof switchTab === 'function') switchTab('reports');

  });
  await pg.waitForTimeout(1200);
  const tabs = ['landlord', 'period', 'cashflow', 'expenses', 'adjustments', 'arrears'];
  const all = {};
  for (const tab of tabs) {
    await pg.evaluate(t => { if (typeof switchReportTab === 'function') switchReportTab(t); }, tab);
    await pg.waitForTimeout(450);
    all[tab] = await pg.evaluate(() => {
      const bar = document.querySelector('#tab-reports .report-toolbar:not(.hidden)');
      const barBox = bar ? bar.getBoundingClientRect() : null;
      const toggle = document.querySelector('#tab-reports [data-report-filters-toggle]');
      const tBox = toggle ? toggle.getBoundingClientRect() : null;
      const visibleFields = bar ? Array.from(bar.querySelectorAll('.report-field')).filter(f => f.offsetWidth || f.offsetHeight).length : 0;
      const num = document.querySelector('#tab-reports .report-panel:not(.hidden) .report-stat-value');
      const nBox = num ? num.getBoundingClientRect() : null;
      return { barH: barBox ? +barBox.height.toFixed(1) : null, barTop: barBox ? +barBox.top.toFixed(1) : null, toggleH: tBox ? +tBox.height.toFixed(1) : 0, toggleVisible: !!(toggle && (toggle.offsetWidth || toggle.offsetHeight)), visibleFields, firstNumberY: nBox ? +nBox.top.toFixed(1) : null };
    });
  }
  const info = all;
  const unused = await pg.evaluate(() => {
    const out = { bars: [] };
    document.querySelectorAll('#tab-reports .report-toolbar').forEach(toolbar => {
      const r = toolbar.getBoundingClientRect();
      const card = toolbar.closest('.report-card') || toolbar.parentElement;
      const nextNumber = card ? card.querySelector('.report-stat-value') : null;
      const nr = nextNumber ? nextNumber.getBoundingClientRect() : null;
      out.bars.push({
        h: +r.height.toFixed(1), w: +r.width.toFixed(1), top: +r.top.toFixed(1),
        children: Array.from(toolbar.children).map(c => ({ tag: c.tagName, cls: (c.className || '').toString().slice(0, 50), h: +c.getBoundingClientRect().height.toFixed(1), vis: !!(c.offsetWidth || c.offsetHeight) })),
        firstNumberY: nr ? +nr.top.toFixed(1) : null
      });
    });
    const t = document.querySelector('#tab-reports [data-report-filters-toggle]');
    out.toggle = t ? { h: +t.getBoundingClientRect().height.toFixed(1), w: +t.getBoundingClientRect().width.toFixed(1), text: t.textContent.trim().replace(/\s+/g, ' '), expanded: t.getAttribute('aria-expanded') } : null;
    out.folded = Array.from(document.querySelectorAll('#tab-reports [data-report-fold]')).slice(0, 8).map(el => ({ for: el.getAttribute('for'), vis: !!(el.offsetWidth || el.offsetHeight), h: +el.getBoundingClientRect().height.toFixed(1) }));
    return out;
  });
  await pg.screenshot({ path: `${OUT}/reports-bar-390.png` });
  await b.close();
  console.log(JSON.stringify(info, null, 1));
})();
