const { chromium } = require('@playwright/test');
const SEED = () => {
  window.currentUserRole='manager';
  document.body.classList.remove('session-locked','modal-open','owner-mode');
  const p=document.getElementById('pinLockModal'); if(p)p.classList.add('hidden');
  state.buildingName='برج الهدي'; state.managerName='محمد عادل'; state.startingBalance=1200;
  state.residents=[['r1','أحمد سمير','1'],['r2','محمد عبد الرحمن الطويل','2'],['r3','سارة إبراهيم','3']].map(([id,name,apt])=>({id,name,apartmentNumber:apt,monthlyAmount:150,phone:'20100000000'+apt,createdAt:'2024-01-01T00:00:00.000Z'}));
  const months=['سبتمبر 2026','أكتوبر 2026','نوفمبر 2026']; const dates=['2026-09-05','2026-10-05','2026-11-05'];
  state.income=months.map((m,i)=>({id:'i'+i,residentId:'r1',amount:150,month:m,date:dates[i],method:'cash'}));
  state.expenses=[{id:'e1',month:'نوفمبر 2026',title:'كهرباء السلالم',amount:220,category:'مرافق',cashAccountCode:'main'}];
  state.adjustments=[]; state.notices=[]; renderAll();
};
const AUDIT = (sel) => {
  const root = document.querySelector(sel);
  if (!root) return { error: 'no root' };
  const toRgb = (s) => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const hsl = ({ r, g, b }) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0; const l = (max + min) / 2; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d !== 0) { if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    return { h, s, l };
  };
  const role = (c) => {
    if (!c) return 'unknown';
    const { h, s, l } = hsl(c);
    if (s < 0.35 || l > 0.90 || l < 0.18) return 'grey';
    if (h >= 200 && h <= 255) return 'blue';
    if (h >= 95 && h <= 175) return 'green';
    if (h >= 335 || h <= 18) return 'red';
    return 'outside:' + Math.round(h);
  };
  const out = [];
  root.querySelectorAll('button, a[role="button"], [data-action]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width < 8 || r.height < 8 || el.offsetParent === null) return;
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const bg = toRgb(cs.backgroundColor);
    const fg = toRgb(cs.color);
    const key = bg && bg.a > 0.5 ? bg : fg;
    const txt = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 22);
    if (!txt) return;
    const row = el.closest('.report-actions, .report-toolbar, .flex, .grid') || el.parentElement;
    out.push({ filled: !!(bg && bg.a > 0.5), txt, role: role(key), color: `rgb(${Math.round(key.r)},${Math.round(key.g)},${Math.round(key.b)})`, row: row ? String(row.className).slice(0, 24) : '' });
  });
  return { buttons: out };
};
const SCREENS = [['dashboard', () => switchTab('dashboard'), '#tab-dashboard'], ['residents', () => switchTab('residents'), '#tab-residents'], ['income', () => switchTab('income'), '#tab-income'], ['expenses', () => switchTab('expenses'), '#tab-expenses'], ['cashbox', () => switchTab('cashbox'), '#tab-cashbox'], ['reports', () => switchTab('reports'), '#tab-reports']];
const REPORTS = ['period','cashflow','expenses','apartments','adjustments','arrears','monthlyClose','statement','ownerStatements','audit'];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(process.env.URL, { waitUntil: 'networkidle' });
  await page.evaluate(SEED);
  const lines = [];
  for (const [k, open, sel] of SCREENS) {
    await page.evaluate(open); await page.waitForTimeout(700);
    const r = await page.evaluate(AUDIT, sel);
    lines.push({ screen: k, ...r });
  }
  for (const rep of REPORTS) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('[data-action="showReportIndex"]')].find(el => el.offsetParent !== null); if (b) b.click(); });
    await page.waitForTimeout(200);
    await page.evaluate(() => switchTab('reports'));
    await page.waitForTimeout(200);
    await page.evaluate(nav => { const b = document.querySelector(`[data-report-nav="${nav}"]`); if (b) b.click(); }, rep);
    await page.waitForTimeout(1500);
    const id = await page.evaluate(() => { const p = [...document.querySelectorAll('.report-panel')].filter(x => x.offsetParent !== null && !x.classList.contains('hidden')); return p.length ? p[p.length - 1].id : null; });
    if (!id) { lines.push({ screen: 'report-' + rep, error: 'no panel' }); continue; }
    const r = await page.evaluate(AUDIT, '#' + id);
    lines.push({ screen: 'report-' + rep, ...r });
  }
  require('fs').writeFileSync('/tmp/colours.json', JSON.stringify(lines, null, 1));
  console.log('done', lines.length);
  await browser.close();
})();
