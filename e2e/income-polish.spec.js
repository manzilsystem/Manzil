const { test, expect } = require('@playwright/test');
const arDigits = value => String(value).replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[digit]);
const fs = require('node:fs');
const { loadShell, advanceIncomeStep, setArDate } = require('./helpers');

async function seedManager(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof handleIncomeResidentChange === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => true;
        const now = new Date();
        const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 10);
        const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.defaultSubscription = 100;
        state.subscriptionDueDay = 28;
        state.subscriptionGraceDays = 10;
        state.paymentAllocationPolicy = 'oldest_first';
        state.residents = [
            {
                id: 'r10', name: 'سامي', apartmentNumber: '10', monthlyAmount: 100,
                createdAt: twoMonthsAgo.toISOString(),
                subscriptionRates: [{ effectiveMonth: `${twoMonthsAgo.getFullYear()}-${String(twoMonthsAgo.getMonth() + 1).padStart(2, '0')}-01`, monthlyAmount: 100 }]
            },
            { id: 'r2', name: 'منى', apartmentNumber: '2', monthlyAmount: 100, createdAt: twoMonthsAgo.toISOString() },
            {
                id: 'r1', name: 'أحمد', apartmentNumber: '1', monthlyAmount: 100, createdAt: twoMonthsAgo.toISOString(),
                subscriptionRates: [{ effectiveMonth: `${twoMonthsAgo.getFullYear()}-${String(twoMonthsAgo.getMonth() + 1).padStart(2, '0')}-01`, monthlyAmount: 100 }]
            }
        ];
        state.income = [{
            id: 'i1',
            residentId: 'r1',
            amount: 100,
            month: `${monthsNames[previous.getMonth()]} ${previous.getFullYear()}`,
            date: previous.toISOString(),
            paymentMethod: 'instapay',
            purposeCode: 'subscription',
            cashAccountCode: 'main',
            notes: 'سداد متأخرات · تحويل بنكي'
        }];
        state.expenses = [];
        state.cashTransfers = [];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        initializeCashboxAccountingSnapshot();
        renderAll();
        switchTab('income');
    });
}

async function monthNames(page) {
    return page.evaluate(() => {
        const now = new Date();
        const current = new Date(now.getFullYear(), now.getMonth(), 1);
        const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        const twoMonthsBack = new Date(now.getFullYear(), now.getMonth() - 2, 1);
        const label = date => `${monthsNames[date.getMonth()]} ${date.getFullYear()}`;
        return {
            current: label(current),
            previous: label(previous),
            next: label(next),
            twoMonthsBack: label(twoMonthsBack)
        };
    });
}

test('apartment choices are sorted, labelled and summarized before collecting', async ({ page }) => {
    await seedManager(page);
    await page.evaluate(() => openNewIncomeModal());

    const options = await page.locator('#incomeResident option').allTextContents();
    // On screen the apartment number uses Arabic-Indic digits.
    expect(options).toEqual(['اختر الشقة', 'شقة ١ · أحمد', 'شقة ٢ · منى', 'شقة ١٠ · سامي']);

    await page.locator('#incomeResident').selectOption('r1');
    const summary = page.locator('#incomeResidentSummary');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('شقة ١ · أحمد');
    await expect(summary).toContainText('الاشتراك الحالي');
    await expect(summary).toContainText('المتأخرات');
});

test('the month grid shows payment status and preselects the oldest unpaid month', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r1');
    await advanceIncomeStep(page, 2);

    const grid = page.locator('#incomeMonthsGrid');
    await expect(grid.locator('input[data-income-month]').first()).toBeVisible();
    await expect(grid.locator(`input[data-income-month="${months.previous}"]`)).not.toBeChecked();
    await expect(grid.locator('.income-month-row').filter({ hasText: arDigits(months.previous) })).toContainText('مسدد');

    const oldestUnpaid = grid.locator('input[data-income-month]:checked');
    await expect(oldestUnpaid).toHaveCount(1);
    await expect(oldestUnpaid).toHaveValue(/./);
    const selectedMonth = await oldestUnpaid.getAttribute('data-income-month');
    expect(selectedMonth).not.toBe(months.previous);
    await expect(page.locator('#incomeAmount')).toHaveValue('100');
    await expect(page.locator('#incomeMonthsSummary')).toContainText('شهر');
    await expect(page.locator('#incomeOutstandingHint')).toContainText('متأخرات');
});

test('quick month actions select arrears, the current month, two or three months, and clear', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r2');
    await advanceIncomeStep(page, 2);

    await page.getByRole('button', { name: 'المتأخرات' }).click();
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(2);
    await expect(page.locator('#incomeAmount')).toHaveValue('200');

    await page.getByRole('button', { name: 'الشهر الحالي' }).click();
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(1);
    await expect(page.locator(`#incomeMonthsGrid input[data-income-month="${months.current}"]`)).toBeChecked();
    await expect(page.locator('#incomeAmount')).toHaveValue('100');

    await page.getByRole('button', { name: '٣ أشهر' }).click();
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(3);
    await expect(page.locator('#incomeAmount')).toHaveValue('300');

    await page.getByRole('button', { name: 'شهرين' }).click();
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(2);
    await expect(page.locator(`#incomeMonthsGrid input[data-income-month="${months.twoMonthsBack}"]`)).toBeChecked();
    await expect(page.locator(`#incomeMonthsGrid input[data-income-month="${months.current}"]`)).not.toBeChecked();
    await expect(page.locator('#incomeAmount')).toHaveValue('200');

    await page.getByRole('button', { name: 'مسح' }).click();
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(0);
    await expect(page.locator('#incomeAmount')).toHaveValue('');
    await expect(page.locator('#incomeSelectionHint')).toContainText('اختر شهرًا واحدًا على الأقل');
    await expect(page.locator('#incomeAllocationPreview')).toBeHidden();
});

test('paying last month and the current month records both months', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r2');
    await advanceIncomeStep(page, 2);

    await page.getByRole('button', { name: 'مسح' }).click();
    await page.locator(`#incomeMonthsGrid input[data-income-month="${months.previous}"]`).check();
    await page.locator(`#incomeMonthsGrid input[data-income-month="${months.current}"]`).check();

    await expect(page.locator('#incomeAmount')).toHaveValue('200');
    await expect(page.locator('#incomeAllocationSummary')).toContainText('على شهرين');
    await expect(page.locator('#incomeAllocationRows')).toContainText(arDigits(months.previous));
    await expect(page.locator('#incomeAllocationRows')).toContainText(arDigits(months.current));

    await advanceIncomeStep(page, 3);
    await page.locator('#incomePaymentMethod').selectOption('cash');
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();

    const saved = await page.evaluate(() => state.income
        .filter(item => item.residentId === 'r2')
        .map(item => ({ month: item.month, amount: item.amount })));
    expect(saved).toHaveLength(2);
    expect(new Set(saved.map(item => item.month))).toEqual(new Set([months.previous, months.current]));
    expect(saved.every(item => item.amount === 100)).toBe(true);
});

test('a late month can be settled alone and is marked as overdue in the preview', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r2');
    await advanceIncomeStep(page, 2);

    await page.getByRole('button', { name: 'مسح' }).click();
    await page.locator(`#incomeMonthsGrid input[data-income-month="${months.previous}"]`).check();

    await expect(page.locator('#incomeAmount')).toHaveValue('100');
    await expect(page.locator('#incomeAllocationSummary')).toContainText('شهورًا متأخرة');
    await expect(page.locator('#incomeAllocationRows')).toContainText('متأخر');

    await advanceIncomeStep(page, 3);
    await page.locator('#incomePaymentMethod').selectOption('cash');
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();
    expect(await page.evaluate(() => state.income
        .filter(item => item.residentId === 'r2')
        .map(item => item.month))).toEqual([months.previous]);
});

test('the calendar picker settles an older unpaid month even after the month has rolled over', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    const pickerKey = await page.evaluate(months => {
        const [name, year] = months.previous.split(' ');
        return `${year}-${String(monthsNames.indexOf(name) + 1).padStart(2, '0')}`;
    }, months);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r2');
    await advanceIncomeStep(page, 2);

    await page.locator('#incomeOtherMonthLink').click();
    await setArDate(page, '#incomeMonthPicker', pickerKey);

    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(1);
    await expect(page.locator(`#incomeMonthsGrid input[data-income-month="${months.previous}"]`)).toBeChecked();
    await expect(page.locator('#incomeAmount')).toHaveValue('100');
    await expect(page.locator('#incomeMonthPickerHint')).toContainText('متبقٍ');

    await advanceIncomeStep(page, 3);
    await page.locator('#incomePaymentMethod').selectOption('cash');
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();
    const saved = await page.evaluate(() => state.income
        .filter(item => item.residentId === 'r2')
        .map(item => item.month));
    expect(saved).toEqual([months.previous]);
});

test('the calendar picker refuses a fully paid month and confirms a month before the billing start', async ({ page }) => {
    await seedManager(page);
    const months = await monthNames(page);
    const previousKey = await page.evaluate(months => {
        const [name, year] = months.previous.split(' ');
        return `${year}-${String(monthsNames.indexOf(name) + 1).padStart(2, '0')}`;
    }, months);
    const beforeStartKey = await page.evaluate(() => {
        const date = new Date();
        const target = new Date(date.getFullYear(), date.getMonth() - 4, 1);
        return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
    });
    const beforeStartLabel = await page.evaluate(key => {
        const [year, month] = key.split('-').map(Number);
        return `${monthsNames[month - 1]} ${year}`;
    }, beforeStartKey);
    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r1');
    await advanceIncomeStep(page, 2);

    await page.locator('#incomeOtherMonthLink').click();
    await setArDate(page, '#incomeMonthPicker', previousKey);
    await page.locator('#incomeMonthPicker').dispatchEvent('change');
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(0);
    await expect(page.locator('#toastContainer')).toContainText('مسدد بالكامل');

    let confirmText = '';
    page.once('dialog', dialog => { confirmText = dialog.message(); dialog.dismiss(); });
    await setArDate(page, '#incomeMonthPicker', beforeStartKey);
    await page.locator('#incomeMonthPicker').dispatchEvent('change');
    await expect(page.locator('#incomeMonthsGrid input[data-income-month]:checked')).toHaveCount(0);
    await expect(page.locator('#incomeMonthPickerHint')).toContainText('قبل بداية محاسبة الشقة');
    expect(await page.evaluate(() => state.residents.find(item => item.id === 'r1').billingStartMonth)).toBeUndefined();
    expect(confirmText).toContain('سيضيف ذلك');
    expect(confirmText).toContain('متأخرات');

    page.once('dialog', dialog => dialog.accept());
    await page.locator('#incomeMonthPicker').dispatchEvent('change');
    await expect(page.locator(`#incomeMonthsGrid input[data-income-month="${beforeStartLabel}"]`)).toBeChecked();
    await expect(page.locator('#incomeAmount')).toHaveValue('100');
    await expect(page.locator('#toastContainer')).toContainText('تم تعديل بداية المحاسبة');
    const resident = await page.evaluate(() => {
        const item = state.residents.find(entry => entry.id === 'r1');
        return { billingStartMonth: item.billingStartMonth, rates: item.subscriptionRates };
    });
    expect(resident.billingStartMonth).toBe(`${beforeStartKey}-01`);
    expect(resident.rates).toHaveLength(2);
    expect(resident.rates[0]).toEqual({ effectiveMonth: `${beforeStartKey}-01`, monthlyAmount: 100 });
    expect(resident.rates[1].monthlyAmount).toBe(100);
});

test('the apartment form stores a billing start that predates creation and backfills its rate', async ({ page }) => {
    await seedManager(page);
    await page.evaluate(() => {
        const twoMonthsAgo = new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1);
        const startKey = `${twoMonthsAgo.getFullYear()}-${String(twoMonthsAgo.getMonth() + 1).padStart(2, '0')}-01`;
        state.residents.find(item => item.id === 'r1').subscriptionRates = [{ effectiveMonth: startKey, monthlyAmount: 100 }];
        openResidentModal('edit', 'r1');
    });
    const olderKey = await page.evaluate(() => {
        const date = new Date();
        const target = new Date(date.getFullYear(), date.getMonth() - 5, 1);
        return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
    });
    await setArDate(page, '#residentBillingStart', olderKey);
    await page.locator('#residentModal').getByRole('button', { name: 'حفظ الشقة', exact: true }).click();
    await expect(page.locator('#residentModal')).toBeHidden();

    const resident = await page.evaluate(() => {
        const item = state.residents.find(entry => entry.id === 'r1');
        return { billingStartMonth: item.billingStartMonth, rates: item.subscriptionRates };
    });
    expect(resident.billingStartMonth).toBe(`${olderKey}-01`);
    expect(resident.rates).toHaveLength(2);
    expect(resident.rates[0]).toEqual({ effectiveMonth: `${olderKey}-01`, monthlyAmount: 100 });
});

test('payment notes can be picked quickly and appear in the manager receipt', async ({ page }) => {
    await seedManager(page);

    await page.evaluate(() => openNewIncomeModal());
    await page.locator('#incomeResident').selectOption('r1');
    await advanceIncomeStep(page, 2);
    await advanceIncomeStep(page, 3);
    await page.getByRole('button', { name: 'سداد متأخرات' }).click();
    await expect(page.locator('#incomeNotes')).toHaveValue('سداد متأخرات');
    await page.getByRole('button', { name: 'تسوية حساب' }).click();
    await expect(page.locator('#incomeNotes')).toHaveValue('سداد متأخرات · تسوية حساب');

    await page.evaluate(() => closeModal('incomeModal'));
    // إجراءات الصف بقت جوه قائمة «إجراءات التحصيل»: بنفتحها الأول وبعدين بنضغط عرض الإيصال.
    const rowMenu = page.locator('.row-menu').first();
    await rowMenu.locator('summary').click();
    await rowMenu.getByRole('button', { name: /^عرض إيصال/ }).click();
    const modal = page.locator('#incomeReceiptModal');
    await expect(modal).toBeVisible();
    await expect(page.locator('#incomeReceiptContent')).toContainText('ملاحظات الدفع');
    await expect(page.locator('#incomeReceiptContent')).toContainText('سداد متأخرات');
    await expect(page.locator('#incomeReceiptContent')).toContainText('إجمالي المبلغ المستلم');
    await expect(page.locator('#incomeReceiptContent')).toContainText('شقة 1');

    const imageButton = page.locator('#incomeReceiptImageBtn');
    await expect(imageButton).toBeVisible();
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        imageButton.click()
    ]);
    // قرار المنتج ١٧ ديسمبر ٢٠٢٦: الإيصال بقى JPEG بجودة ٠.٩٤ على كانفس 1.5× بدل PNG على 2×.
    // العرض المنطقي ١٠٨٠ زي ما هو، فالكانفس 1620 بكسل، والنص لسه واضح.
    expect(download.suggestedFilename()).toMatch(/^manzil_receipt_.*\.jpg$/);
    const buffer = fs.readFileSync(await download.path());
    expect(buffer.subarray(0, 3).toString('hex')).toBe('ffd8ff');
    const width = (() => {
        // عرض صورة JPEG بيتقرا من أول SOF marker (C0-CF، ما عدا C4/C8/CC).
        let offset = 2;
        while (offset < buffer.length - 9) {
            if (buffer[offset] !== 0xff) { offset += 1; continue; }
            const marker = buffer[offset + 1];
            const length = buffer.readUInt16BE(offset + 2);
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                return buffer.readUInt16BE(offset + 7);
            }
            offset += 2 + length;
        }
        return 0;
    })();
    expect(width).toBe(1620);
    expect(buffer.length).toBeGreaterThan(8000);
    expect(buffer.length).toBeLessThan(600000);
});

test('income collection stays inside the 393px mobile viewport and can be completed', async ({ page }) => {
    // Pixel 5 is the configured mobile reference viewport.
    await page.setViewportSize({ width: 393, height: 851 });
    await seedManager(page);
    await page.evaluate(() => openNewIncomeModal());

    const metrics = () => page.evaluate(() => {
        const card = document.querySelector('#incomeModal > .app-card');
        const rect = card.getBoundingClientRect();
        return {
            viewport: window.innerWidth,
            viewportHeight: window.innerHeight,
            documentWidth: document.documentElement.scrollWidth,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom
        };
    });
    const expectInsideViewport = async () => {
        const box = await metrics();
        expect(box.documentWidth).toBeLessThanOrEqual(box.viewport + 1);
        expect(box.left).toBeGreaterThanOrEqual(-1);
        expect(box.right).toBeLessThanOrEqual(box.viewport + 1);
        expect(box.top).toBeGreaterThanOrEqual(-1);
        expect(box.bottom).toBeLessThanOrEqual(box.viewportHeight + 1);
    };

    await expect(page.locator('#incomeModal')).toBeVisible();
    await expect(page.locator('#incomeWizardNext')).toBeVisible();
    await expectInsideViewport();

    await page.locator('#incomeResident').selectOption('r2');
    await advanceIncomeStep(page, 2);
    await expect(page.locator('#incomeWizardBack')).toBeVisible();
    await expect(page.locator('#incomeWizardNext')).toBeVisible();
    await expectInsideViewport();

    await page.locator('#incomeMonthsGrid input[data-income-month]').first().check();
    await page.locator('#incomeAmount').fill('100');
    await advanceIncomeStep(page, 3);
    await expect(page.locator('#incomeSubmitButton')).toBeVisible();
    await expectInsideViewport();

    await page.locator('#incomePaymentMethod').selectOption('cash');
    await page.locator('#incomeSubmitButton').scrollIntoViewIfNeeded();
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();

    const finalBox = await metrics();
    expect(finalBox.documentWidth).toBeLessThanOrEqual(finalBox.viewport + 1);
});

test('income wizard keeps keyboard focus inside the dialog and announces each step', async ({ page }) => {
    await seedManager(page);
    await page.locator('#btn-income').focus();
    await page.evaluate(() => openNewIncomeModal());

    const modal = page.locator('#incomeModal');
    const focusInside = () => page.evaluate(() => document.getElementById('incomeModal').contains(document.activeElement));
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('role', 'dialog');
    await expect(modal).toHaveAttribute('aria-modal', 'true');
    await expect(modal).toHaveAttribute('aria-labelledby', 'incomeModalTitle');
    await expect(page.locator('#incomeWizardProgress')).toHaveAttribute('aria-live', 'polite');
    await expect.poll(focusInside).toBe(true);

    await page.locator('#incomeResident').selectOption('r2');
    await page.locator('#incomeWizardNext').click();
    await expect(page.locator('#incomeWizardStep2')).toBeVisible();
    await expect.poll(focusInside).toBe(true);

    await page.locator('#incomeMonthsGrid input[data-income-month]').first().check();
    await page.locator('#incomeAmount').fill('100');
    await page.locator('#incomeWizardNext').click();
    await expect(page.locator('#incomeWizardStep3')).toBeVisible();
    await expect(page.locator('#incomeSubmitButton')).toBeVisible();
    await expect.poll(focusInside).toBe(true);

    for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab');
        await expect.poll(focusInside).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(page.locator('#btn-income')).toBeFocused();
});

test('opening a modal clears stale toasts and the apartment form shows app messages for required fields', async ({ page }) => {
    await seedManager(page);
    await page.evaluate(() => { state.floorCount = 4; state.apartmentsPerFloor = 4; toast('رسالة قديمة', 'info'); });
    await expect(page.locator('#toastContainer')).toContainText('رسالة قديمة');
    await page.evaluate(() => openResidentModal('create'));
    await expect(page.locator('#residentModal')).toBeVisible();
    await expect(page.locator('#toastContainer')).not.toContainText('رسالة قديمة');
    await page.locator('#residentModal').getByRole('button', { name: 'حفظ الشقة', exact: true }).click();
    await expect(page.locator('#toastContainer')).toContainText('اكتب اسم المالك');
    await expect(page.locator('#residentName')).toHaveAttribute('aria-invalid', 'true');
});
