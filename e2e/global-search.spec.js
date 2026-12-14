const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// البحث العام: البارتشال بقى متضمّن في الصفحة، فالمودال موجود وبيتفتح من الزرار ومن Ctrl+K،
// ونتايجه بتغطي الشاشات والشقق والتحصيلات.
async function seed(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج البحث';
        state.residents = [
            { id: 'r1', name: 'أحمد سمير', apartmentNumber: '12', floor: 2, monthlyAmount: 300, subscriptionRates: [], phone: '01012345678', createdAt: '2024-01-01T00:00:00Z' },
            { id: 'r2', name: 'منى فؤاد', apartmentNumber: '7', floor: 1, monthlyAmount: 250, subscriptionRates: [], phone: '01198765432', createdAt: '2024-01-01T00:00:00Z' }
        ];
        state.income = [{ id: 'p1', residentId: 'r1', amount: 300, month: '2026-11', date: '2026-11-03', method: 'cash', purposeCode: 'subscription' }];
        state.expenses = []; state.adjustments = []; state.notices = [];
        renderAll();
    });
}

test('the search opens from the header button and from Ctrl+K', async ({ page }) => {
    await seed(page);
    const modal = page.locator('#dsSearchModal');
    await expect(modal).toBeHidden();
    await page.locator('#dsSearchTrigger').click();
    await expect(modal).toBeVisible();
    // الفوكس جوه المودال (focus trap) — مش شرط على الخانة نفسها.
    expect(await page.evaluate(() => Boolean(document.getElementById('dsSearchModal').contains(document.activeElement)))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await page.keyboard.press('Control+k');
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
});

test('typing finds a resident, a screen and a receipt', async ({ page }) => {
    await seed(page);
    await page.keyboard.press('Control+k');
    await expect(page.locator('#dsSearchModal')).toBeVisible();

    await page.locator('#dsSearchInput').fill('أحمد');
    await expect(page.locator('#dsSearchResults')).toContainText('أحمد سمير');
    await expect(page.locator('#dsSearchResults')).toContainText('شقة ١٢');
    // العدّاد بقى بصيغة عربية سليمة: «نتيجة واحدة» / «نتيجتين» / «٥ نتائج» / «١١ نتيجة».
    await expect(page.locator('#dsSearchCount')).toContainText(/نتائج|نتيجة|نتيجتين/);

    await page.locator('#dsSearchInput').fill('خزنة');
    await expect(page.locator('#dsSearchResults')).toContainText('الخزنة');

    await page.locator('#dsSearchInput').fill('300');
    await expect(page.locator('#dsSearchResults')).toContainText('التحصيلات');

    await page.locator('#dsSearchInput').fill('حاجة مش موجودة خالص');
    await expect(page.locator('#dsSearchResults')).toContainText('مفيش نتائج');
    await expect(page.locator('#dsSearchCount')).toHaveText('لا توجد نتائج');
});

test('a result opens its target and the search closes', async ({ page }) => {
    await seed(page);
    await page.keyboard.press('Control+k');
    await page.locator('#dsSearchInput').fill('منى');
    const first = page.locator('#dsSearchResults .ds-search__item').first();
    await expect(first).toContainText('منى فؤاد');
    await first.click();
    await expect(page.locator('#dsSearchModal')).toBeHidden();
    await expect(page.locator('#residentProfileModal')).not.toHaveClass(/hidden/);
});

test('a non-manager role gets no search at all', async ({ page }) => {
    await seed(page);
    // وضع المالك: نفس الحالة اللي بيحطها التطبيق بعد تسجيل دخول مالك.
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        document.body.classList.add('owner-mode');
    });
    // الزرار بيتخفي بنفس قاعدة owner-mode اللي بتخفي زرارات الهيدر والشريط.
    await expect(page.locator('#dsSearchTrigger')).toBeHidden();
    // الاختصار مايفتحش النافذة، والنتايج فاضية لو حد فتحها بأي طريقة.
    await page.keyboard.press('Control+k');
    await expect(page.locator('#dsSearchModal')).toBeHidden();
    const opened = await page.evaluate(() => {
        DS.search.open();
        return !document.getElementById('dsSearchModal').classList.contains('hidden');
    });
    expect(opened).toBe(false);
});
