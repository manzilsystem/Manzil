const { chromium } = require('@playwright/test');
const fs = require('fs');
const URL_ = process.argv[2], OUT = process.argv[3], W = Number(process.argv[4] || 390);

async function seed(pg, extra = {}) {
  await pg.evaluate((extra) => {
    document.documentElement.setAttribute('data-theme','light');
    document.body.classList.remove('dark','session-locked'); setAuthModal(false); window.currentUserRole='manager';
    eval("activeSession = { user: { id: 'm1', role: 'manager', name: 'مدير تجريبي' } };");
    state.buildingName='برج الهدى'; state.managerName='مدير تجريبي'; state.managerPhone='01012345678';
    state.buildingCity='طنطا'; state.buildingLatitude=30.71524; state.buildingLongitude=31.2592;
    state.floorCount=3; state.apartmentsPerFloor=2;
    state.defaultSubscription=500; state.startingBalance=5000; state.subscriptionDueDay=5; state.subscriptionGraceDays=3;
    state.paymentSettings = { cash:{enabled:true}, wallet:{enabled:true, provider:'vodafone', accountName:'مدير', number:'01012345678'}, instapay:{enabled:true, accountName:'مدير', address:'m@instapay'}, bank_transfer:{enabled:true, bankName:'الأهلي', accountName:'مدير', accountNumber:'1234567890', iban:'EG380019000500000000263180002'} };
    state.residents=[{ id:'r1', name:'أحمد سمير', floor:'1', apartmentNumber:'1', amount:500 }, { id:'r2', name:'منى حسن', floor:'3', apartmentNumber:'6', amount:500 }];
    state.income=[]; state.expenses=[]; state.adjustments=[]; state.notices=[];
    state.cashAccountBalances={main:5000,development:0,emergency:0};
    Object.assign(state, extra || {});
    window.__toasts = [];
    if (!window.__toastHooked) { const orig = window.toast; window.toast = function(m,t,a){ window.__toasts.push({ m:String(m), t:t||'success' }); return orig.apply(this, arguments); }; window.__toastHooked = true; }
    renderAll(); openSettingsModal();
  }, extra);
  await pg.waitForTimeout(700);
}

async function shot(pg, selector, path, extraBottom = 130) {
  const box = await pg.locator(selector).first().boundingBox();
  if (!box) { await pg.screenshot({ path }); return; }
  const clip = { x: 0, y: Math.max(0, box.y - 90), width: W, height: Math.min(box.height + extraBottom + 90, 900) };
  await pg.screenshot({ path, clip });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const results = {};
  const ctx = await b.newContext({ viewport: { width: W, height: 900 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
  await pg.waitForTimeout(1200);
  const stub = async () => {
    await pg.evaluate(() => {
      try { window.requireOnlineForWrite = () => true; window.requireManager = () => true; } catch (e) {}
      try { window.saveWithRollback = async () => true; } catch (e) {}
      try { supabaseClient.rpc = async () => ({ data: { ok: true }, error: null }); } catch (e) {}
      try { supabaseClient.from = () => ({ update: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'b1' }, error: null }) }) }) }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }); } catch (e) {}
      window.__toasts = [];
    });
  };
  const read = async () => pg.evaluate(() => ({
    toasts: (window.__toasts || []).map(t => t.t + ':' + t.m),
    marked: Array.from(document.querySelectorAll('#settingsModal .is-field-error')).map(f => f.id),
    notes: Array.from(document.querySelectorAll('#settingsModal .settings-field-error, #settingsModal .settings-field-hint')).map(n => n.id + '=' + n.textContent),
    describedBy: Array.from(document.querySelectorAll('#settingsModal [aria-describedby]')).map(f => f.id + '->' + f.getAttribute('aria-describedby')),
    saved: { buildingName: state.buildingName, defaultSubscription: state.defaultSubscription, startingBalance: state.startingBalance, iban: state.paymentSettings && state.paymentSettings.bank_transfer && state.paymentSettings.bank_transfer.iban }
  }));

  const fresh = async (extra = {}, tab = 'building') => {
    await pg.goto(URL_ + '?cb=' + Math.random(), { waitUntil: 'load' });
    await pg.waitForTimeout(1200);
    await seed(pg, extra);
    await stub();
    const card = pg.locator('#settings-tab-' + tab);
    if (await card.isVisible().catch(() => false)) await card.click();
    else await pg.locator('.settings-nav-item[data-settings-nav="' + tab + '"]').click().catch(() => {});
    await pg.waitForTimeout(400);
    await pg.evaluate(() => {
      document.querySelectorAll('#settingsModal .is-folded').forEach(el => {
        el.classList.remove('is-folded');
        const head = el.querySelector('[aria-expanded]');
        if (head) head.setAttribute('aria-expanded', 'true');
      });
    });
    await pg.waitForTimeout(250);
  };
  await fresh();
  await pg.locator('#settingsBuildingName').fill('');
  await pg.locator('#settingsSaveButton').click();
  await pg.waitForTimeout(500);
  results['A-empty-name'] = await read();
  await shot(pg, '#settingsBuildingName', `${OUT}/A-empty-name-${W}.png`);

  await fresh();
  await pg.locator('#settingsDefaultSub').fill('500');
  await pg.locator('#settingsDefaultSub').press('End');
  await pg.locator('#settingsDefaultSub').pressSequentially('abc');
  await pg.waitForTimeout(400);
  // الرسالة بتتقري قبل الحفظ، لأن الحفظ بينضّف علامات الحقول في أوله
  results['B-subscription-letters'] = await read();
  results['B-subscription-letters'].fieldValue = await pg.locator('#settingsDefaultSub').inputValue();
  await shot(pg, '#settingsDefaultSub', `${OUT}/B-subscription-letters-${W}.png`);
  await pg.locator('#settingsSaveButton').click();
  await pg.waitForTimeout(500);
  results['B-subscription-letters'].savedAfterTyping = await read();

  await fresh({ startingBalance: -500 });
  await pg.locator('#settingsSaveButton').click();
  await pg.waitForTimeout(500);
  results['C-negative-balance'] = await read();
  await shot(pg, '#settingsStartingBalance', `${OUT}/C-negative-balance-${W}.png`);

  await fresh({}, 'payments');
  await pg.locator('#settingsBankIban').fill('1');
  await pg.locator('#settingsSaveButton').click();
  await pg.waitForTimeout(500);
  results['D-wrong-iban'] = await read();
  await shot(pg, '#settingsBankIban', `${OUT}/D-wrong-iban-${W}.png`);

  await fresh();
  await pg.locator('#settingsDefaultSub').fill('');
  await pg.waitForTimeout(300);
  results['E-empty-subscription-hint'] = await read();
  await shot(pg, '#settingsDefaultSub', `${OUT}/E-empty-subscription-hint-${W}.png`);

  await fresh();
  results['F-title'] = await pg.evaluate(() => {
    const h = document.getElementById('settingsModalTitle');
    const bar = document.querySelector('.settings-topbar');
    const r = h.getBoundingClientRect(); const br = bar.getBoundingClientRect();
    return { weight: getComputedStyle(h).fontWeight, size: getComputedStyle(h).fontSize, w: +r.width.toFixed(2), h: +r.height.toFixed(2), topbarH: +br.height.toFixed(2), topbarW: +br.width.toFixed(2), scrollW: document.documentElement.scrollWidth };
  });
  const bar = await pg.locator('.settings-topbar').boundingBox();
  await pg.screenshot({ path: `${OUT}/F-topbar-${W}.png`, clip: { x: 0, y: Math.max(0, bar.y - 6), width: W, height: bar.height + 12 } });
  await b.close();
  fs.writeFileSync(`${OUT}/cases-${W}.json`, JSON.stringify(results, null, 1));
  console.log(JSON.stringify(results, null, 1));
})();
