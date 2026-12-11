const { chromium } = require('@playwright/test');
const fs = require('fs');
const URL_ = process.argv[2], OUT = process.argv[3];
const SEL = '#tab-reports .report-panel:not(.hidden) .report-toolbar';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3 });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(6000);
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1400);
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
    if (typeof switchReportTab === 'function') switchReportTab('period');
  });
  await pg.waitForTimeout(1500);
  const measure = (label) => pg.evaluate(([label, SEL]) => {
    const toolbar = document.querySelector(SEL);
    const panel = toolbar ? toolbar.closest('.report-panel') : null;
    const tb = toolbar ? toolbar.getBoundingClientRect() : null;
    const num = panel ? panel.querySelector('.report-stat-value') : null;
    const nb = num ? num.getBoundingClientRect() : null;
    const line = toolbar ? toolbar.querySelector('[data-report-filter-line]') : null;
    const toggle = toolbar ? toolbar.querySelector('[data-report-filters-toggle]') : null;
    const visibleFields = toolbar ? Array.from(toolbar.querySelectorAll('.report-field')).filter(f => f.offsetWidth || f.offsetHeight).length : 0;
    return {
      label,
      open: toolbar ? toolbar.classList.contains('is-open') : null,
      barH: tb ? +tb.height.toFixed(1) : null,
      barTop: tb ? +tb.top.toFixed(1) : null,
      firstNumberY: nb ? +nb.top.toFixed(1) : null,
      lineText: line ? line.textContent.trim() : null,
      toggleVisible: !!(toggle && (toggle.offsetWidth || toggle.offsetHeight)),
      toggleH: toggle ? +toggle.getBoundingClientRect().height.toFixed(1) : 0,
      ariaExpanded: toggle ? toggle.getAttribute('aria-expanded') : null,
      visibleFields,
      pageScrollH: document.documentElement.scrollHeight
    };
  }, [label, SEL]);
  const clipShot = async (name) => {
    const box = await pg.evaluate(SEL => { const t = document.querySelector(SEL); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, SEL);
    if (!box) return;
    await pg.screenshot({ path: `${OUT}/${name}`, clip: { x: 0, y: Math.max(0, box.y - 12), width: 390, height: Math.min(box.height + 24, 820) } });
  };
  const out = {};
  out.collapsed = await measure('collapsed');
  await clipShot('bar-collapsed-390.png');
  await pg.evaluate(SEL => { const t = document.querySelector(SEL); t.classList.add('is-open'); const b = t.querySelector('[data-report-filters-toggle]'); if (b) b.setAttribute('aria-expanded', 'true'); }, SEL);
  await pg.waitForTimeout(400);
  out.open = await measure('open');
  await clipShot('bar-open-390.png');
  await pg.evaluate(SEL => {
    const toolbar = document.querySelector(SEL);
    const sel = toolbar.querySelector('.report-field select[id]');
    const option = Array.from(sel.options).find(o => o.value && o.value !== 'all' && o.value !== 'none');
    if (option) { sel.value = option.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    toolbar.classList.remove('is-open');
    const t = toolbar.querySelector('[data-report-filters-toggle]');
    if (t) t.setAttribute('aria-expanded', 'false');
    if (typeof renderReportFilterSummaries === 'function') renderReportFilterSummaries();
  }, SEL);
  await pg.waitForTimeout(500);
  out.withFilter = await measure('with-filter');
  await clipShot('bar-filter-390.png');
  await pg.screenshot({ path: `${OUT}/page-390.png` });
  await b.close();
  console.log(JSON.stringify(out, null, 1));
})();
