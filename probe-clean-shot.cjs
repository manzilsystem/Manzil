const { chromium } = require('@playwright/test');
const fs = require('fs');
const URL_ = process.argv[2], OUT = process.argv[3];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3 });
  const pg = await ctx.newPage();
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.body.classList.remove('dark', 'session-locked'); setAuthModal(false); window.currentUserRole = 'manager';
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير' } };");
    // بيانات عرض محايدة، مش أرقام حقيقية
    state.buildingName = ''; state.managerName = 'مدير المبنى'; state.managerPhone = '01000000000';
    state.buildingCity = 'طنطا'; state.buildingLatitude = 30.7; state.buildingLongitude = 31.2;
    state.floorCount = 3; state.apartmentsPerFloor = 2; state.residents = []; state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
    state.defaultSubscription = 0; state.startingBalance = 0; state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
    renderAll(); openSettingsModal();
  });
  await pg.waitForTimeout(900);
  await pg.evaluate(() => {
    const card = document.getElementById('settings-tab-building');
    if (card) card.click(); else switchSettingsTab('building');
  });
  await pg.waitForTimeout(500);
  await pg.locator('#settingsSaveButton').click();
  await pg.waitForTimeout(700);
  const field = await pg.locator('#settingsBuildingName').boundingBox();
  const note = await pg.locator('#settingsBuildingName-error').boundingBox();
  const top = Math.max(0, field.y - 118);
  const bottom = note ? note.y + note.height + 28 : field.y + field.height + 90;
  await pg.screenshot({ path: `${OUT}/settings-error-clean-390.png`, clip: { x: 0, y: top, width: 390, height: Math.min(bottom - top, 700) } });
  await b.close();
  console.log('ok');
})();
