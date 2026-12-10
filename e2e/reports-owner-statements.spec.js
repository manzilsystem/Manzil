const { test, expect } = require('@playwright/test');
const { loadShell, clickExportButton } = require('./helpers');

async function openOwnerStatements(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.residents = [
            { id: 'r1', name: 'أحمد مجدي', phone: '01001112222', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2026-08-01T00:00:00.000Z' },
            { id: 'r2', name: 'أحمد  مجدي', phone: '010 0111 2222', apartmentNumber: '4', monthlyAmount: 100, createdAt: '2026-08-01T00:00:00.000Z' },
            { id: 'r4', name: 'أحمد مجدي', apartmentNumber: '6', monthlyAmount: 100, createdAt: '2026-08-01T00:00:00.000Z' },
            { id: 'r3', name: 'سارة', apartmentNumber: '5', monthlyAmount: 200, createdAt: '2026-08-01T00:00:00.000Z' }
        ];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'سبتمبر 2026', amount: 100, notes: 'دفعة موزعة B29605AC37FA (1/1) · دفع سريع', purposeCode: 'subscription', date: '2026-09-08T12:00:00' },
            { id: 'i2', residentId: 'r3', month: 'سبتمبر 2026', amount: 200, purposeCode: 'subscription', date: '2026-09-12T12:00:00' }
        ];
        state.expenses = [];
        if (typeof clearReportModelCache === 'function') clearReportModelCache();
        renderAll();
        switchTab('reports');
    });
    await expect(page.locator('#tab-reports')).toBeVisible();
    const nav = page.locator('[data-report-nav="ownerStatements"]');
    await expect(nav).toBeVisible();
    await nav.click();
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'panel');
    await page.locator('#ownerStatementsPanel').getByRole('button', { name: 'معاينة', exact: true }).click();
    await expect(page.locator('#ownerStatementsPreview .owner-statement-page').first()).toBeVisible({ timeout: 15000 });
}

test('owner statements: one page per owner, same-name apartments grouped, outputs enabled', async ({ page }) => {
    await openOwnerStatements(page);
    await expect(page.locator('#ownerStatementsPreview .owner-statement-page')).toHaveCount(3);
    // نفس الاسم والموبايل = صفحة واحدة بشقتين؛ نفس الاسم بدون موبايل = صفحة منفصلة
    await expect(page.locator('#ownerStatementsPreview .owner-statement-page', { hasText: 'شقة ٣' }).first()).toContainText('شقة ٤');
    await expect(page.locator('#ownerStatementsPreview')).toContainText('دفع سريع');
    await expect(page.locator('#ownerStatementsPreview')).not.toContainText('B29605AC37FA');
    await expect(page.locator('#ownerStatementsPreview .owner-kpis').first()).toBeVisible();
    await expect(page.locator('#ownerStatementsPreview .owner-basis-line')).toContainText('مربوطة');
    for (const id of ['Print', 'Pdf', 'Csv', 'Excel']) await expect(page.locator('#ownerStatements' + id + 'Btn')).toBeEnabled();
    await expect(page.locator('#ownerStatementsPdfBtnImage')).toBeEnabled();
    await expect(page.locator('[data-report-nav="ownerStatements"]')).toHaveClass(/is-ready/);
    await page.locator('#ownerStatementsGroup').selectOption('apartment');
    await expect(page.locator('#ownerStatementsPrintBtn')).toBeDisabled();
});

test('owner statements: CSV, Excel, PDF and image downloads', async ({ page }) => {
    test.setTimeout(120000);
    await openOwnerStatements(page);
    const csv = page.waitForEvent('download');
    await clickExportButton(page, 'ownerStatementsCsvBtn');
    expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
    const xlsx = page.waitForEvent('download');
    await clickExportButton(page, 'ownerStatementsExcelBtn');
    expect((await xlsx).suggestedFilename()).toMatch(/\.xlsx$/);
    const pdf = page.waitForEvent('download', { timeout: 60000 });
    await clickExportButton(page, 'ownerStatementsPdfBtn');
    expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
    const image = page.waitForEvent('download', { timeout: 60000 });
    await clickExportButton(page, 'ownerStatementsPdfBtnImage');
    expect((await image).suggestedFilename()).toMatch(/\.(png|zip|jpg|jpeg)$/);
});

for (const width of [360, 390]) {
    test(`owner statements fit ${width}px phones without horizontal scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openOwnerStatements(page);
        const overflow = await page.evaluate(() => {
            const panel = document.querySelector('#tab-reports .report-panel:not(.hidden)');
            const wraps = Array.from(document.querySelectorAll('#ownerStatementsPreview .sheet-wrap'));
            return { panel: panel ? panel.scrollWidth - panel.clientWidth : 0, wraps: wraps.map(w => w.scrollWidth - w.clientWidth) };
        });
        expect(overflow.panel).toBeLessThanOrEqual(0);
        for (const extra of overflow.wraps) expect(extra).toBeLessThanOrEqual(1);
    });
}

// مالك واحد بشقتين على نفس الحساب (نفس user_id) وباسم وموبايل مختلفين:
// قبل كده كان بيطلع صفحتين كأنه شخصين. دلوقتي صفحة واحدة، والإجمالي مجموع الشقتين بالحرف.
test('owner statements: two flats on one owner account share one page', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.residents = [
            { id: 'r5', userId: 'user-owner-1', name: 'سامي فؤاد', phone: '01001110000', apartmentNumber: '7', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' },
            { id: 'r6', userId: 'user-owner-1', name: 'سامي فؤاد حسن', phone: '01002220000', apartmentNumber: '8', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' }
        ];
        state.income = [{ id: 'i9', residentId: 'r5', month: 'سبتمبر 2026', amount: 100, purposeCode: 'subscription', date: '2026-09-10T12:00:00' }];
        state.expenses = [];
        if (typeof clearReportModelCache === 'function') clearReportModelCache();
        renderAll();
        switchTab('reports');
    });
    await page.locator('[data-report-nav="ownerStatements"]').click();
    await page.waitForFunction(() => document.getElementById('tab-reports').dataset.reportView === 'panel', null, { timeout: 20000 });
    await page.evaluate(() => {
        document.getElementById('ownerStatementsFromMonth').value = '2026-09-01';
        document.getElementById('ownerStatementsToMonth').value = '2026-11-01';
    });
    await page.locator('#ownerStatementsPanel').getByRole('button', { name: 'معاينة', exact: true }).click();
    const pages = page.locator('#ownerStatementsPreview .owner-statement-page');
    await expect(pages.first()).toBeVisible({ timeout: 20000 });
    await expect(pages).toHaveCount(1);
    const text = (await pages.first().innerText()).replace(/\s+/g, ' ');
    expect(text).toContain('شقة ٧');
    expect(text).toContain('شقة ٨');
    expect(text).toContain('٦٠٠ ج.م');
    expect(text).toContain('٥٠٠ ج.م');
    expect(text).toContain('جُمعت شقق هذا المالك لأنها على نفس حساب المالك.');
    await expect(pages.first()).toHaveAttribute('data-owner-key', 'own:u:user-owner-1');
});

// شقة مربوطة بحساب مالك + شقة تانية لنفس الشخص لسه مش مربوطة، والاسم/الموبايل متطابقين بعد التطبيع:
// لازم يطلعوا صفحة واحدة على نفس حساب المالك، مش صفحتين.
test('owner statements: an unlinked flat joins its owner account by name and phone', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.residents = [
            { id: 'r7', userId: 'user-owner-2', name: 'هاني عبد الله', phone: '01003330000', apartmentNumber: '9', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' },
            { id: 'r8', name: 'هاني  عبد الله', phone: '0100 333 0000', apartmentNumber: '10', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' }
        ];
        state.income = [{ id: 'i10', residentId: 'r8', month: 'سبتمبر 2026', amount: 100, purposeCode: 'subscription', date: '2026-09-10T12:00:00' }];
        state.expenses = [];
        if (typeof clearReportModelCache === 'function') clearReportModelCache();
        renderAll();
        switchTab('reports');
    });
    await page.locator('[data-report-nav="ownerStatements"]').click();
    await page.waitForFunction(() => document.getElementById('tab-reports').dataset.reportView === 'panel', null, { timeout: 20000 });
    await page.evaluate(() => {
        document.getElementById('ownerStatementsFromMonth').value = '2026-09-01';
        document.getElementById('ownerStatementsToMonth').value = '2026-11-01';
    });
    await page.locator('#ownerStatementsPanel').getByRole('button', { name: 'معاينة', exact: true }).click();
    const pages = page.locator('#ownerStatementsPreview .owner-statement-page');
    await expect(pages.first()).toBeVisible({ timeout: 20000 });
    await expect(pages).toHaveCount(1);
    await expect(pages.first()).toHaveAttribute('data-owner-key', 'own:u:user-owner-2');
    const text = (await pages.first().innerText()).replace(/\s+/g, ' ');
    expect(text).toContain('شقة ٩');
    expect(text).toContain('شقة ١٠');
    expect(text).toContain('٦٠٠ ج.م');
    expect(text).toContain('٥٠٠ ج.م');
});
