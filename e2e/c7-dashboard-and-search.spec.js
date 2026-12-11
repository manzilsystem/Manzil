const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// C7: the dashboard chart month labels were clipped to «أغس…» on a 360 phone, the apartment
// sheet's «آخر دفعة · <month>» label was ellipsised in its three-column row, and an income
// search for "4" listed the rows that only carry a 4 in an amount before apartment 4 itself.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف'].map((name, index) => ({
        id: 'r' + index, name, apartmentNumber: String(index + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z'
    }));
    const months = ['يونيو ٢٠٢٦', 'يوليو ٢٠٢٦', 'أغسطس ٢٠٢٦', 'سبتمبر ٢٠٢٦', 'أكتوبر ٢٠٢٦', 'نوفمبر ٢٠٢٦'];
    state.income = [];
    let k = 0;
    state.residents.forEach(resident => months.forEach(month => {
        state.income.push({ id: 'i' + (k++), residentId: resident.id, month, amount: 150, paymentMethod: 'cash' });
    }));
    state.expenses = months.map((month, index) => ({ id: 'e' + index, month, title: 'كهرباء', amount: 100 + index * 20, category: 'مرافق', cashAccountCode: 'main' }));
    renderAll();
};

test('the dashboard chart shows each month label whole on a 360 phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const labels = await page.evaluate(() => [...document.querySelectorAll('#cashFlowChartContainer span')].map(element => ({
        text: element.textContent,
        overflow: getComputedStyle(element).overflow,
        textOverflow: getComputedStyle(element).textOverflow,
        spill: element.scrollWidth - element.clientWidth,
        gap: parseFloat(getComputedStyle(element.parentElement.parentElement).columnGap) || 0
    })));
    expect(labels.length).toBe(6);
    for (const label of labels) {
        expect(label.textOverflow, `${label.text} must not be ellipsised`).not.toBe('ellipsis');
        expect(label.spill / 2, `${label.text} must stay inside the gap between columns`).toBeLessThanOrEqual(label.gap / 2);
    }
});

test('the dashboard chart shows each month label whole on a 320 phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const labels = await page.evaluate(() => [...document.querySelectorAll('#cashFlowChartContainer span')].map(element => ({
        text: element.textContent,
        textOverflow: getComputedStyle(element).textOverflow,
        spill: element.scrollWidth - element.clientWidth,
        gap: parseFloat(getComputedStyle(element.parentElement.parentElement).columnGap) || 0
    })));
    expect(labels.length).toBe(6);
    for (const label of labels) {
        expect(label.textOverflow, `${label.text} must not be ellipsised`).not.toBe('ellipsis');
        expect(label.spill / 2, `${label.text} must stay inside the gap between columns`).toBeLessThanOrEqual(label.gap / 2);
    }
});

test('the apartment sheet wraps «آخر دفعة» over two lines instead of cutting it', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => openApartmentSheet(state.residents[0].id));
    await page.waitForTimeout(300);
    const figures = await page.evaluate(() => [...document.querySelectorAll('#apartmentSheet .sheet-figure')].map(figure => {
        const label = figure.querySelector('span');
        const value = figure.querySelector('strong');
        return {
            text: label.textContent.trim(),
            whiteSpace: getComputedStyle(label).whiteSpace,
            textOverflow: getComputedStyle(label).textOverflow,
            clipped: label.scrollWidth > label.clientWidth + 1,
            valueWhiteSpace: value ? getComputedStyle(value).whiteSpace : ''
        };
    }));
    const lastPayment = figures.find(figure => figure.text.startsWith('آخر دفعة'));
    expect(lastPayment, 'the sheet has a «آخر دفعة» figure').toBeTruthy();
    expect(lastPayment.whiteSpace).toBe('normal');
    expect(lastPayment.textOverflow).not.toBe('ellipsis');
    expect(lastPayment.clipped).toBe(false);
    expect(lastPayment.valueWhiteSpace).toBe('nowrap');
});

test('an income search for an apartment number lists that apartment first', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        const numbers = ['14', '24', '40', '4'];
        state.residents = numbers.map((number, index) => ({ id: 'r' + index, name: 'ساكن ' + number, apartmentNumber: number, monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = state.residents.map((resident, index) => ({ id: 'i' + index, residentId: resident.id, month: 'نوفمبر ٢٠٢٦', amount: 400, paymentMethod: 'cash' }));
        state.expenses = [];
        renderAll();
        switchTab('income');
        document.getElementById('searchIncomeInput').value = '4';
        renderIncomeTable();
    });
    // The list prints Arabic-Indic digits, so read the apartment order from the rendered text.
    const order = await page.evaluate(() => (document.getElementById('incomeCardsList').innerText.match(/شقة\s*[٠-٩\d]+/g) || []).map(value => value.replace(/\s+/g, '')));
    expect(order.length).toBe(4);
    expect(order[0]).toBe('شقة٤');
});
