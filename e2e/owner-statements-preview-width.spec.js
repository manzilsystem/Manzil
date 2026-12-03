// معاينة كشوف الملاك على الموبايل: جداولها أوسع من الشاشة، وكانت بتوسّع المستند
// نفسه (489px على 360) فيتزح شريط التنقل ويتقص. الحاوية بتسكرول بدل ما توسّع الصفحة.
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
test.setTimeout(180000);
for (const w of [360, 390, 412]) {
  test(`owner statements preview fits the phone width: ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 780 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    await page.evaluate(() => {
      window.currentUserRole = 'manager'; document.body.classList.remove('session-locked','modal-open','owner-mode');
      document.getElementById('pinLockModal').classList.add('hidden');
      state.buildingName = 'برج الاختبار'; state.managerName = 'م. مدير';
      state.owners = [];
      state.residents = Array.from({ length: 22 }, (_, i) => ({ id: 'r' + i, name: 'مالك رقم ' + (i + 1), phone: '0100000' + (1000 + i), apartmentNumber: String(i + 1), floor: 1 + Math.floor(i / 4), monthlyAmount: 200, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }));
      state.income = [{ id: 'i1', residentId: 'r0', amount: 100, month: 'ديسمبر ٢٠٢٦', purposeCode: 'subscription', date: '2026-12-02T10:00:00' }];
      state.expenses = []; state.adjustments = [];
      if (typeof clearReportModelCache === 'function') clearReportModelCache();
      window.renderAll(); switchTab('reports');
    });
    await page.locator('[data-report-nav="ownerStatements"]').click();
    await page.locator('#ownerStatementsPanel').getByRole('button', { name: 'معاينة', exact: true }).click();
    await expect(page.locator('#ownerStatementsPreview .owner-statement-page').first()).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="التنقل الرئيسي"]');
      const nb = nav ? nav.getBoundingClientRect() : null;
      const flow = document.querySelector('.report-preview-flow');
      return { vw: innerWidth, scrollW: document.documentElement.scrollWidth, navX: nb ? Math.round(nb.x) : null, navW: nb ? Math.round(nb.width) : null,
        flowScrollable: flow ? flow.scrollWidth > flow.clientWidth : null };
    });
    console.log(`PREVIEW ${w} ` + JSON.stringify(r));
    // الصفحة نفسها ما تتوسّعش: قبل الإصلاح كانت ٤٨٩px على شاشة ٣٦٠ وشريط التنقل يتزح ويتقص.
    expect(r.scrollW).toBeLessThanOrEqual(w + 1);
    expect(r.navX).toBe(0);
    expect(r.navW).toBeLessThanOrEqual(w + 1);
  });
}
