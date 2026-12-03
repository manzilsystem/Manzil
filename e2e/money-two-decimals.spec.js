const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Money is stored in numeric(12,2). A typed third decimal used to be shown as typed and saved
// rounded (12.345 -> 12.35), so the field now refuses it at submit and keeps the two decimals.
test('a money field refuses a third decimal and keeps Arabic input normalised', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof handleIncomeSubmit === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        // Keep the browser test offline while still applying the balance delta the real save performs.
        window.saveWithRollback = async () => { syncCashboxBalancesAfterSnapshot(); return true; };
        state.buildingName = 'عمارة الاختبار';
        state.startingBalance = 500;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.expenses = []; state.notices = []; state.auditLogs = []; state.adjustments = [];
        renderAll();
    });
    await page.evaluate(() => { switchTab('expenses'); openExpenseModal(); });
    await expect(page.locator('#expenseModal')).toBeVisible();
    await page.locator('#expenseTitle').fill('كهرباء');
    await page.locator('#expenseCategory').selectOption('كهرباء');

    // 12.345 must not reach the store, and the field says why.
    await page.locator('#expenseAmount').fill('12.345');
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', 'المبلغ بخانتين عشريتين كحد أقصى (مثال: 12.35).');
    expect(await page.evaluate(() => state.expenses.length)).toBe(0);
    await expect(page.locator('#expenseModal')).toBeVisible();

    // Two decimals save as typed.
    await page.locator('#expenseAmount').fill('12.35');
    await page.locator('#expenseOverdraftConfirm').check();
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseModal')).toBeHidden();
    expect(await page.evaluate(() => state.expenses.map(item => item.amount))).toEqual([12.35]);

    // An Arabic-Indic decimal becomes the Latin one, then obeys the same two-decimal rule.
    await page.evaluate(() => openExpenseModal());
    await expect(page.locator('#expenseModal')).toBeVisible();
    await page.locator('#expenseAmount').fill('٠٫٠١');
    await expect(page.locator('#expenseAmount')).toHaveValue('0.01');
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', '');

    // The field's own min/step message wins over the two-decimal note when the value already
    // breaks a native rule (here 0.001 is below min and off step).
    const native = await page.evaluate(() => {
        const field = document.createElement('input');
        field.type = 'text';
        field.setAttribute('data-number-field', '');
        for (const [key, value] of Object.entries({ min: '0.01', step: '0.01', required: '' })) field.setAttribute(key, value);
        document.body.append(field);
        field.value = '0.001';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        const probe = document.createElement('input');
        probe.type = 'number';
        for (const [key, value] of Object.entries({ min: '0.01', step: '0.01', required: '' })) probe.setAttribute(key, value);
        probe.value = '0.001';
        const out = { got: field.validationMessage, want: probe.validationMessage };
        field.remove();
        return out;
    });
    // The field's wording is the app's Arabic one now; the native probe only proves the value is
    // genuinely out of range, not that the two sentences have to match letter for letter.
    expect(native.want).not.toBe('');
    expect(native.got).toBe('القيمة لازم تكون ٠.٠١ أو أكثر.');
});

// A money field nobody can see must not block the save: the tenant rent box keeps its value
// when «الشقة مؤجرة» is switched off, and that leftover number is not what is being submitted.
test('a hidden money field never blocks saving the apartment', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof handleResidentSubmit === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => true;
        state.buildingName = 'عمارة الاختبار';
        state.floorCount = 3;
        state.apartmentsPerFloor = 4;
        state.residents = []; state.income = []; state.expenses = []; state.notices = []; state.auditLogs = [];
        renderAll();
    });
    await page.evaluate(() => openResidentModal('add'));
    await expect(page.locator('#residentModal')).toBeVisible();
    await page.locator('#residentName').fill('ساكن جديد');
    await page.locator('#residentFloor').selectOption({ index: 1 });
    const apartmentTag = await page.evaluate(() => document.getElementById('residentApartment').tagName);
    if (apartmentTag === 'SELECT') await page.locator('#residentApartment').selectOption({ index: 1 });
    else await page.locator('#residentApartment').fill('7');
    const apartment = await page.evaluate(() => document.getElementById('residentApartment').value);
    // The tenant box is closed, so its rent field is not rendered, but it still holds a value.
    expect(await page.evaluate(() => document.getElementById('residentIsRented').checked)).toBe(false);
    await page.evaluate(() => {
        const rent = document.getElementById('residentRentAmount');
        rent.value = '1000.555';
        rent.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(await page.evaluate(() => document.getElementById('residentRentAmount').getClientRects().length)).toBe(0);
    await page.locator('#residentForm button[type="submit"]').click();
    await expect(page.locator('#residentModal')).toBeHidden();
    expect(await page.evaluate(() => state.residents.map(item => item.apartmentNumber))).toContain(apartment);
});

// numeric(12,2) holds at most 9,999,999,999.99: past it the field says so before the save,
// instead of the database refusing it. A native min/max message still comes first.
test('a money field refuses an amount past the column limit with a clear message', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof openExpenseModal === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => { syncCashboxBalancesAfterSnapshot(); return true; };
        state.buildingName = 'عمارة الاختبار';
        state.startingBalance = 500;
        state.residents = []; state.income = []; state.expenses = []; state.notices = []; state.auditLogs = []; state.adjustments = [];
        renderAll();
        switchTab('expenses');
        openExpenseModal();
    });
    await expect(page.locator('#expenseModal')).toBeVisible();
    await page.locator('#expenseTitle').fill('كهرباء');
    await page.locator('#expenseCategory').selectOption('كهرباء');
    const message = 'المبلغ كبير جدًا: الحد الأقصى ٩٬٩٩٩٬٩٩٩٬٩٩٩٫٩٩ ج.م.';
    await page.locator('#expenseAmount').fill('10000000000');
    await page.locator('#expenseSubmitButton').click();
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', message);
    expect(await page.evaluate(() => state.expenses.length)).toBe(0);
    await expect(page.locator('#expenseModal')).toBeVisible();
    // The limit itself is still a valid amount.
    await page.locator('#expenseAmount').fill('9999999999.99');
    await expect(page.locator('#expenseAmount')).toHaveJSProperty('validationMessage', '');
});

// The note sits under the field and pushes the next field down; the preview never uses a refused amount.
for (const width of [390, 1440]) {
    test(`ceiling note is inline under the amount and the preview ignores the refused figure at ${width}`, async ({ page }) => {
        test.setTimeout(120000);
        await page.setViewportSize({ width, height: 900 });
        await loadShell(page);
        await page.waitForFunction(() => typeof openExpenseModal === 'function' && typeof renderAll === 'function');
        await page.evaluate(() => {
            window.currentUserRole = 'manager';
            document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
            document.getElementById('pinLockModal').classList.add('hidden');
            state.buildingName = 'عمارة الاختبار'; state.startingBalance = 500;
            state.residents = []; state.income = []; state.expenses = []; state.notices = []; state.auditLogs = []; state.adjustments = [];
            renderAll(); switchTab('expenses'); openExpenseModal();
        });
        await expect(page.locator('#expenseModal')).toBeVisible();
        await page.locator('#expenseTitle').fill('كهرباء');
        await page.locator('#expenseCategory').selectOption('كهرباء');
        await page.locator('#expenseAmount').fill('50');
        await expect(page.locator('#expensePreview')).toBeVisible();
        const before = await page.evaluate(() => document.getElementById('expensePreview').textContent);
        await page.locator('#expenseAmount').fill('10000000000');
        const note = page.locator('#expenseAmount-inline-error');
        await expect(note).toBeVisible();
        await expect(note).toHaveText('المبلغ كبير جدًا: الحد الأقصى ٩٬٩٩٩٬٩٩٩٬٩٩٩٫٩٩ ج.م.');
        const geometry = await page.evaluate(() => {
            const amount = document.getElementById('expenseAmount').getBoundingClientRect();
            const note = document.getElementById('expenseAmount-inline-error').getBoundingClientRect();
            const next = document.getElementById('expenseCategory').getBoundingClientRect();
            const preview = document.getElementById('expensePreview');
            const previewText = preview.classList.contains('hidden') ? '' : preview.textContent;
            return { noteBelowField: note.top >= amount.bottom - 1, noteClearOfNext: note.bottom <= next.top + 1 || note.top >= next.bottom - 1 || note.left >= next.right || note.right <= next.left, previewText, noteFont: parseFloat(getComputedStyle(document.getElementById('expenseAmount-inline-error')).fontSize) };
        });
        expect(geometry.noteBelowField).toBe(true);
        expect(geometry.noteClearOfNext).toBe(true);
        expect(geometry.noteFont).toBeGreaterThanOrEqual(12);
        expect(geometry.previewText).not.toMatch(/١٠٬٠٠٠٬٠٠٠٬٠٠٠|10,000,000,000/);
        expect(geometry.previewText).not.toMatch(/-|−/);
        expect(before).toContain('٥٠');
        await page.locator('#expenseAmount').fill('50');
        await expect(note).toHaveCount(0);
        await expect(page.locator('#expensePreview')).toBeVisible();
    });
}
