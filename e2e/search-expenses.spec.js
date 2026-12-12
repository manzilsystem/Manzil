const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// البحث العام كان بيدوّر في الشاشات والشقق والتحصيلات بس. مصروف موجود زي
// «كهرباء السلالم» مكانش بيتلاقى، فالمدير بيدوّر ومش لاقي حاجة موجودة.
const seed = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
    state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
    state.income = [];
    state.expenses = [{ id: 'e1', month: 'نوفمبر 2026', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
    state.adjustments = [];
    renderAll();
};

async function search(page, query) {
    return page.evaluate(async (q) => {
        DS.search.open();
        await new Promise(r => setTimeout(r, 150));
        const input = document.getElementById('dsSearchInput');
        input.value = q;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        const items = [...document.querySelectorAll('#dsSearchResults button, #dsSearchResults [role=option]')].map(el => el.textContent.trim().replace(/\s+/g, ' '));
        return items;
    }, query);
}

test('the global search finds an existing expense and opens the expenses tab', async ({ page }) => {
    test.setTimeout(90_000);
    await loadShell(page);
    await page.evaluate(seed);

    const byTitle = await search(page, 'كهرباء');
    expect(byTitle.some(text => text.includes('كهرباء السلالم')), JSON.stringify(byTitle)).toBe(true);

    const byAmount = await search(page, '220');
    expect(byAmount.some(text => text.includes('كهرباء السلالم')), JSON.stringify(byAmount)).toBe(true);

    const navigated = await page.evaluate(async () => {
        const item = [...document.querySelectorAll('#dsSearchResults button, #dsSearchResults [role=option]')]
            .find(el => el.textContent.includes('كهرباء السلالم'));
        if (!item) return 'no item';
        item.click();
        await new Promise(r => setTimeout(r, 500));
        return !document.getElementById('tab-expenses').classList.contains('hidden');
    });
    expect(navigated, 'the expense result must open the expenses tab').toBe(true);
});

test('the search stays empty for a role that cannot open manager screens', async ({ page }) => {
    test.setTimeout(90_000);
    await loadShell(page);
    await page.evaluate(seed);
    const items = await page.evaluate(async () => {
        window.currentUserRole = 'owner';
        DS.search.open();
        await new Promise(r => setTimeout(r, 150));
        const input = document.getElementById('dsSearchInput');
        input.value = 'كهرباء';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        return [...document.querySelectorAll('#dsSearchResults button, #dsSearchResults [role=option]')].map(el => el.textContent.trim());
    });
    expect(items).toEqual([]);
});
