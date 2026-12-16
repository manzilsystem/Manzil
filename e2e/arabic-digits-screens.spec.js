const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant, openReportFilters } = require('./helpers');

// Every number a person reads is Arabic-Indic. Phones, receipt codes and stored records keep
// Latin digits, so the check drops phone-like runs before looking for a Latin digit.
const PHONE_RUN = /\+?\d[\d\s+-]{5,}\d/g;
// Receipt numbers are codes the manager reads back to the owner, so they stay Latin too.
const RECEIPT_CODE = /إيصال رقم [A-Za-z0-9-]+/g;

const seedManager = (page, month) => page.evaluate(m => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    const pinLock = document.getElementById('pinLockModal');
    pinLock.classList.add('hidden');
    pinLock.classList.remove('flex');
    state.buildingName = 'برج الهدى';
    state.managerName = 'مدير';
    state.residents = [1, 2, 3, 4].map(i => ({ id: 'r' + i, name: 'ساكن ' + ['أ', 'ب', 'ج', 'د'][i - 1], apartmentNumber: String(i), floor: 1, monthlyAmount: 150, subscriptionRates: [], createdAt: '2024-01-01T00:00:00.000Z' }));
    state.income = [1, 2, 3].map(i => ({ id: 'p' + i, residentId: 'r' + i, amount: 150, month: m, date: '2026-11-03', paymentMethod: 'cash', purposeCode: 'subscription' }));
    state.expenses = []; state.adjustments = []; state.notices = [];
    renderAll();
}, month);

test('the collections list shows Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof getCurrentMonth === 'function');
    await seedManager(page, await page.evaluate(() => getCurrentMonth()));
    await page.evaluate(() => switchTab('collections'));
    const text = await page.locator('#incomeCardsList').innerText();
    expect(text.replace(RECEIPT_CODE, '').replace(PHONE_RUN, '')).not.toMatch(/[0-9]/);
    expect(text).toContain('شقة ١');
});

test('the owner portal shows Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function' && typeof getCurrentMonth === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-digits-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الهدى';
        state.managerPhone = '+201027767039';
        state.residents = [{ id: 'owner-digits-test', name: 'مالك تجريبي', apartmentNumber: '5', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-1', residentId: 'owner-digits-test', amount: 200, month: getCurrentMonth(), date: '2026-11-05', paymentMethod: 'cash', purposeCode: 'subscription' }];
        state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
    const text = await page.locator('#ownerPortal').innerText();
    expect(text.replace(RECEIPT_CODE, '').replace(PHONE_RUN, '')).not.toMatch(/[0-9]/);
    expect(text).toContain('الشقة ٥');
});

test('the collection wizard counts its steps in Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof getCurrentMonth === 'function');
    await seedManager(page, await page.evaluate(() => getCurrentMonth()));
    await page.evaluate(() => switchTab('collections'));
    const progress = await page.evaluate(() => {
        if (typeof openIncomeModal === 'function') openIncomeModal();
        return document.getElementById('incomeWizardProgress')?.textContent || '';
    });
    expect(progress).toContain('الخطوة ١ من ٣');
});

test('assistant confirmation cards show Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.assistantOperationSuccessHtml === 'function' && typeof getCurrentMonth === 'function');
    await seedManager(page, await page.evaluate(() => getCurrentMonth()));
    const rendered = await page.evaluate(() => ({
        income: assistantOperationSuccessHtml({ type: 'income', resident: { name: 'ساكن أ', apartmentNumber: '4' }, amount: 150, month: 'نوفمبر 2026' }),
        expense: assistantOperationSuccessHtml({ type: 'expense', title: 'كهرباء', amount: 90, month: 'نوفمبر 2026' }),
        resident: assistantOperationSuccessHtml({ type: 'resident', name: 'ساكن أ', apartmentNumber: '4', amount: 150 })
    }));
    for (const [key, text] of Object.entries(rendered)) {
        expect(text.replace(RECEIPT_CODE, '').replace(PHONE_RUN, ''), key).not.toMatch(/[0-9]/);
    }
});

test('the apartment filter label reads Arabic-Indic on screen and stays Latin for exports', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.reportResidentFilterLabelDisplay === 'function' && typeof getCurrentMonth === 'function');
    await seedManager(page, await page.evaluate(() => getCurrentMonth()));
    const labels = await page.evaluate(() => ({ screen: reportResidentFilterLabelDisplay('r4'), exported: reportResidentFilterLabel('r4') }));
    expect(labels.screen).toBe('شقة ٤ · ساكن د');
    expect(labels.exported).toBe('شقة 4 · ساكن د');
});

test('report filters, forecast horizons and settings copy read Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof getCurrentMonth === 'function');
    await seedManager(page, await page.evaluate(() => getCurrentMonth()));

    // فلاتر الشقق في تقرير الفترة وأداء الشقق وسلوك السداد (وأي فلتر شقة تاني في التقارير)
    const optionTexts = await page.evaluate(() => ['periodReportResident', 'apartmentsReportResident', 'paymentBehaviorResident', 'landlordReportResident']
        .map(id => Array.from(document.getElementById(id)?.options || []).map(option => option.textContent.trim())));
    for (const options of optionTexts) {
        expect(options.some(text => /شقة [٠-٩]/.test(text))).toBe(true);
        for (const text of options) expect(text).not.toMatch(/[0-9]/);
    }

    const labels = await page.evaluate(() => ({
        starter: document.getElementById('dashboardStarterTitle')?.textContent.trim() || '',
        forecast: Array.from(document.getElementById('cashForecastHorizon')?.options || []).map(option => option.textContent.trim()),
        arrearsStatus: Array.from(document.getElementById('arrearsStatusFilter')?.options || []).map(option => option.textContent.trim()),
        printMeta: document.getElementById('printBuildingMeta')?.textContent.trim() || ''
    }));
    expect(labels.starter).toBe('ابدأ في ٣ خطوات');
    expect(labels.forecast).toEqual(['٣ أشهر', '٦ أشهر']);
    expect(labels.arrearsStatus).toContain('٢–٣ أشهر');
    expect(labels.arrearsStatus).toContain('٤ أشهر فأكثر');
    expect(labels.printMeta).toContain('نوفمبر ٢٠٢٦');
    expect(labels.printMeta).not.toMatch(/[0-9]/);

    // نصوص الإعدادات والنسخ الاحتياطي: الأمثلة والأرقام كلها عربية على الشاشة
    const settingsText = await page.evaluate(() => {
        if (typeof switchTab === 'function') switchTab('settings');
        return document.getElementById('settingsModal')?.innerText || '';
    });
    expect(settingsText).toContain('من ١ إلى ٢٨');
    expect(settingsText).toContain('١١ دورًا × شقتين = ٢٢ شقة');
    // نص جدول النسخ بقى «على مدار الساعة» بدل ساعات ثابتة (الجدولة UTC والتوقيت الصيفي بيزحها)،
    // والمطلوب هنا إن أرقامه تفضل عربي-هندي على الشاشة.
    expect(settingsText).toContain('النسخ بتتعمل ٤ مرات في اليوم على مدار الساعة');
    const backupCopy = await page.evaluate(() => document.querySelector('#settings-panel-backup .settings-backup-hero p')?.textContent.trim() || '');
    expect(backupCopy).toContain('النسخ بتتعمل ٤ مرات في اليوم على مدار الساعة');
    expect(backupCopy).not.toMatch(/[0-9]/);
    expect(settingsText).toContain('آخر ٣٠ نسخة');
    expect(settingsText).toContain('٣٠ نسخة');
    expect(settingsText).toContain('(٣ شهور، ٢٢ شهر ودفعة جزئية)');
    expect(settingsText).toContain('٠ / ١٨٠ حرف');
});

// كارت البلاغ ونودال البلاغ في بوابة المالك (16 ديسمبر 2026): لافتة الشهر كانت بتطبع
// «نوفمبر 2026» لاتيني جوه سطر باقيه عربي، واختيار الشهر في النودال نفس الحاجة.
test('the owner payment report card and dialog show the month in Arabic-Indic digits', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-report-digits';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الهدى';
        state.managerPhone = '+201027767039';
        state.residents = [{ id: 'owner-report-digits', name: 'مالك تجريبي', apartmentNumber: '5', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        state.ownerPaymentReports = [{
            id: 'rep-accepted', resident_id: 'owner-report-digits', month: '2026-11', amount: 350, method: 'cash',
            note: '', photo_path: '', status: 'accepted',
            created_at: '2026-11-06T09:00:00.000Z', decided_at: '2026-11-07T09:00:00.000Z', decision_reason: ''
        }];
        window.renderAll();
        window.renderOwnerPortal();
        if (typeof setOwnerSectionOpen === 'function') setOwnerSectionOpen('reports', true);
    });
    const card = page.locator('.ow-sec-reports .ow-report').first();
    await expect(card).toBeVisible();
    const cardText = (await card.innerText()).replace(PHONE_RUN, '');
    expect(cardText).toContain('نوفمبر ٢٠٢٦');
    expect(cardText).not.toMatch(/[0-9]/);

    await page.evaluate(() => {
        openOwnerPaymentReport({
            amount: 350,
            monthKey: '2026-11',
            months: [{ key: '2026-11', label: 'نوفمبر 2026', amount: 350 }]
        });
    });
    const options = await page.locator('#ownerReportMonth option').allTextContents();
    expect(options[0]).toBe('نوفمبر ٢٠٢٦ · ٣٥٠ ج.م');
    // الـvalue يفضل المفتاح اللي بيتحفظ في الداتابيز.
    expect(await page.locator('#ownerReportMonth').inputValue()).toBe('2026-11');
    // خانة المبلغ إدخال: تفضل لاتينية عن قصد.
    expect(await page.locator('#ownerReportAmount').inputValue()).toBe('350');
});
