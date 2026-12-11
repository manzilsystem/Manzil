const { chromium } = require('@playwright/test');
const fs = require('fs');
const URL_ = process.argv[2], OUT = process.argv[3];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    document.documentElement.setAttribute('data-theme','light');
    document.body.classList.remove('dark','session-locked'); setAuthModal(false); window.currentUserRole='manager';
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير تجريبي' } };");
    state.buildingName='برج الهدى'; state.managerName='مدير'; state.buildingCity='طنطا'; state.buildingLatitude=30.7; state.buildingLongitude=31.2;
    state.floorCount=3; state.apartmentsPerFloor=2; state.residents=[]; state.income=[]; state.expenses=[]; state.adjustments=[]; state.notices=[];
    state.cashAccountBalances={main:0,development:0,emergency:0};
    renderAll(); openSettingsModal();
  });
  await pg.waitForTimeout(900);
  const metrics = await pg.evaluate(() => {
    const h = document.getElementById('settingsModalTitle');
    const bar = document.querySelector('.settings-topbar');
    const r = h.getBoundingClientRect(); const br = bar.getBoundingClientRect();
    return { weight: getComputedStyle(h).fontWeight, size: getComputedStyle(h).fontSize, w: +r.width.toFixed(2), h: +r.height.toFixed(2), x: +r.x.toFixed(2), y: +r.y.toFixed(2), topbarH: +br.height.toFixed(2), topbarW: +br.width.toFixed(2), scrollW: document.documentElement.scrollWidth };
  });
  const bar = await pg.locator('.settings-topbar').boundingBox();
  await pg.screenshot({ path: `${OUT}/F-topbar-1440.png`, clip: { x: 0, y: Math.max(0, bar.y - 6), width: 1440, height: bar.height + 12 } });
  await b.close();
  console.log(JSON.stringify(metrics));
})();
