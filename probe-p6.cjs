const { chromium } = require('@playwright/test');
const fs = require('fs');
(async () => {
  const url = process.argv[2];
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(20000);
  await pg.goto(url + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => {
    document.documentElement.setAttribute('data-theme','light');
    window.currentUserRole='manager';
    document.body.classList.remove('session-locked','modal-open','owner-mode');
    document.getElementById('pinLockModal')?.classList.add('hidden');
    state.buildingName='برج الهدى'; state.managerName='محمد عادل'; state.buildingCity='طنطا';
    state.defaultSubscription=500; state.floorCount=3; state.apartmentsPerFloor=2;
    const m = new Date().toISOString().slice(0,7);
    state.residents=[
      {id:'r1',name:'أحمد سمير',apartmentNumber:'1',floor:'1',monthlyAmount:500,subscriptionRates:[],phone:'01012345678',active:true,createdAt:'2024-01-01T00:00:00Z'},
      {id:'r2',name:'منى فؤاد',apartmentNumber:'2',floor:'1',monthlyAmount:500,subscriptionRates:[],phone:'01198765432',active:true,createdAt:'2024-01-01T00:00:00Z'},
      {id:'r3',name:'سامي عبد الله',apartmentNumber:'3',floor:'2',monthlyAmount:650,subscriptionRates:[],phone:'01234567890',active:true,createdAt:'2024-01-01T00:00:00Z'}];
    state.income=[{id:'p1',residentId:'r1',amount:500,month:m,date:m+'-03',method:'cash',purposeCode:'subscription'},
                  {id:'p2',residentId:'r2',amount:250,month:m,date:m+'-04',method:'wallet',purposeCode:'subscription'}];
    state.expenses=[{id:'e1',title:'صيانة أسانسير',amount:1200,category:'صيانة أسانسير',month:m,date:m+'-02',cashAccountCode:'main',notes:''},
                    {id:'e2',title:'كهرباء',amount:800,category:'كهرباء',month:m,date:m+'-05',cashAccountCode:'main',notes:''}];
    state.adjustments=[]; state.notices=[]; state.cashAccountBalances={main:5000,development:0,emergency:0};
    renderAll(); switchTab('reports');
  });
  await pg.waitForTimeout(2200);
  const out = [];
  for (const [args, action, key] of [['["period"]', null, 'period'], ['["arrears"]', 'printArrearsReport', 'arrears']]) {
    await pg.evaluate((a) => { const btn = document.querySelector(`#tab-reports button[data-args='${a}']`); if (btn) btn.click(); }, args);
    await pg.waitForTimeout(2400);
    if (action) { await pg.evaluate((act) => { const btn = Array.from(document.querySelectorAll('#tab-reports button')).find(x => x.getAttribute('data-action') === act); if (btn) btn.click(); }, action); await pg.waitForTimeout(2400); }
    for (const paper of ['A4','A5']) {
      const applied = await pg.evaluate((p) => (typeof applyPrintPaper === 'function' ? applyPrintPaper(p) : 'missing'), paper);
      await pg.waitForTimeout(600);
      const file = `/downloads/print5/${key}-${paper}.pdf`;
      await pg.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
      out.push({ key, paper, applied, bytes: fs.statSync(file).size });
    }
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
