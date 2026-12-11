const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The rule Mohamed set: no number is saved that he is not looking at. These cases drive the real
// screens and compare what the store received with what the field showed.

async function seedManager(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof handleExpenseSubmit === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => { syncCashboxBalancesAfterSnapshot(); return true; };
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 500;
        state.defaultSubscription = 500;
        state.floorCount = 3;
        state.apartmentsPerFloor = 2;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '1', floor: '1', monthlyAmount: 500, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashAccountBalances = { main: 100000, development: 0, emergency: 0 };
        renderAll();
    });
}

test('the expense screen refuses past the shared ceiling and saves exactly what it shows', async ({ page }) => {
    test.setTimeout(120000);
    await seedManager(page);
    await page.evaluate(() => { switchTab('expenses'); openExpenseModal(); });
    await expect(page.locator('#expenseModal')).toBeVisible();
    await page.locator('#expenseTitle').fill('كهرباء');
    await page.locator('#expenseCategory').selectOption({ index: 1 });

    // Past the ceiling: nothing is stored and the field carries the one shared ceiling message.
    await page.locator('#expenseAmount').fill('99999999999');
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', 'المبلغ كبير جدًا: الحد الأقصى ٩٬٩٩٩٬٩٩٩٬٩٩٩٫٩٩ ج.م.');
    expect(await page.evaluate(() => state.expenses.length)).toBe(0);
    await expect(page.locator('#expenseModal')).toBeVisible();

    // A third decimal: same refusal as the collection screen.
    await page.locator('#expenseAmount').fill('100.005');
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', 'المبلغ بخانتين عشريتين كحد أقصى (مثال: 12.35).');
    expect(await page.evaluate(() => state.expenses.length)).toBe(0);

    // A value the field accepts is the value the store gets.
    await page.locator('#expenseAmount').fill('100.05');
    const shown = await page.locator('#expenseAmount').inputValue();
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseModal')).toBeHidden();
    const stored = await page.evaluate(() => state.expenses.map(item => item.amount));
    expect(stored).toEqual([Number(shown)]);
    expect(stored[0]).toBe(100.05);
});

test('a save that bypasses the field is refused as well', async ({ page }) => {
    test.setTimeout(120000);
    await seedManager(page);
    await page.evaluate(() => { switchTab('expenses'); openExpenseModal(); });
    await expect(page.locator('#expenseModal')).toBeVisible();
    await page.locator('#expenseTitle').fill('كهرباء');
    await page.locator('#expenseCategory').selectOption({ index: 1 });

    // Call the save handler directly, the way the assistant or any script would, with values the
    // browser's field validation never saw. The handler has to hold the same line.
    const refused = await page.evaluate(async () => {
        const attempt = async (value) => {
            document.getElementById('expenseAmount').value = value;
            const before = state.expenses.length;
            await handleExpenseSubmit({ preventDefault() {} });
            return { value, stored: state.expenses.length - before };
        };
        const out = [];
        out.push(await attempt('100.005'));
        out.push(await attempt('99999999999'));
        return out;
    });
    expect(refused).toEqual([
        { value: '100.005', stored: 0 },
        { value: '99999999999', stored: 0 }
    ]);
});

test('a new apartment shows its subscription and an emptied box saves zero', async ({ page }) => {
    test.setTimeout(120000);
    await seedManager(page);
    await page.evaluate(() => { switchTab('residents'); openResidentModal('add'); });
    await expect(page.locator('#residentModal')).toBeVisible();

    // The default is visible from the first moment, so nothing is applied behind the field.
    await expect(page.locator('#residentAmount')).toHaveValue('500');
    await page.locator('#residentName').fill('شقة جديدة');
    const floor = await page.locator('#residentFloor option').nth(1).getAttribute('value');
    await page.locator('#residentFloor').selectOption(floor);
    const apartment = await page.locator('#residentApartment option').nth(1).getAttribute('value');
    await page.locator('#residentApartment').selectOption(apartment);

    // Clearing it names what will be saved, then saves zero.
    await page.locator('#residentAmount').fill('');
    await expect(page.locator('#residentAmountHelp')).toBeVisible();
    await expect(page.locator('#residentAmountHelp')).toHaveText('فاضي = هيتحفظ صفر، والشقة مش هيكون عليها اشتراك شهري.');
    await page.locator('#residentForm button[type="submit"]').click();
    await expect(page.locator('#residentModal')).toBeHidden();
    const saved = await page.evaluate(() => {
        const last = state.residents[state.residents.length - 1];
        return { name: last.name, monthlyAmount: last.monthlyAmount };
    });
    expect(saved).toEqual({ name: 'شقة جديدة', monthlyAmount: 0 });

    // And the empty box no longer bills the apartment.
    const due = await page.evaluate(() => {
        const last = state.residents[state.residents.length - 1];
        return typeof getMonthlyDueAmountForMonth === 'function'
            ? getMonthlyDueAmountForMonth(last, new Date().toISOString().slice(0, 7))
            : null;
    });
    expect(due).toBe(0);
});

test('the collection screen saves exactly the amount the field shows', async ({ page }) => {
    test.setTimeout(120000);
    await seedManager(page);
    await page.evaluate(() => { switchTab('income'); openNewIncomeModal({}); });
    await expect(page.locator('#incomeModal')).toBeVisible();
    await page.locator('#incomeResident').selectOption('r1');
    await page.locator('#incomeWizardNext').click();
    const monthBox = page.locator('#incomeMonthsGrid input[type="checkbox"]').first();
    await monthBox.check();
    await page.locator('#incomeAmount').fill('100');
    const shown = await page.locator('#incomeAmount').inputValue();
    await page.locator('#incomeWizardNext').click();
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();
    const stored = await page.evaluate(() => state.income.map(item => item.amount));
    expect(stored.reduce((sum, value) => sum + value, 0)).toBe(Number(shown));
});
