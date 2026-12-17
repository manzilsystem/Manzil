const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// سلوك منيو الصف: تتقفل باختيار بند، بلمسة برّه، بالسكرول، وبتغيير التاب؛ ومفيش اتنين مفتوحين مع بعض؛
// ونفس المنيو في قايمة المصروفات. البديل القديم كان بيقفل أسماء الدوال وسمعّات الأحداث في المصدر.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    document.documentElement.style.scrollBehavior = 'auto';
    state.buildingName = 'عمارة النور';
    state.managerName = 'مدير';
    state.residents = ['1', '2', '3'].map(n => ({ id: 'r' + n, name: 'ساكن ' + n, apartmentNumber: n, monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }));
    state.income = ['1', '2', '3'].map(n => ({ id: 'i' + n, residentId: 'r' + n, month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z' }));
    state.expenses = [{ id: 'e1', title: 'كهرباء', amount: 200, category: 'مرافق', month: 'نوفمبر ٢٠٢٦', cashAccountCode: 'main', date: '2026-11-06T00:00:00.000Z' }];
    renderAll();
};

async function openIncome(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('income'));
    await page.waitForTimeout(200);
}

const visibleMenus = page => page.locator('.row-menu-list:visible').count();

test('choosing an item closes the menu', async ({ page }) => {
    await openIncome(page);
    const row = page.locator('#incomeCardsList .row-menu').first();
    await row.locator('summary').click();
    expect(await visibleMenus(page)).toBe(1);
    await row.locator('.row-menu-list button').first().click();
    await page.waitForTimeout(200);
    expect(await visibleMenus(page)).toBe(0);
});

test('an outside tap closes the menu', async ({ page }) => {
    await openIncome(page);
    const row = page.locator('#incomeCardsList .row-menu').first();
    await row.locator('summary').click();
    expect(await visibleMenus(page)).toBe(1);
    await page.mouse.click(5, 5);
    await page.waitForTimeout(200);
    expect(await visibleMenus(page)).toBe(0);
});

// السكرول بيقفل المنيو، لكن مش لما المؤشر جوّه المنيو نفسه: القايمة نفسها بتتسكرول،
// ولو القاعدة دي اتكسرت المنيو هيتقفل أول ما المستخدم يحاول يشوف باقي بنودها.
test('scrolling outside the menu closes it', async ({ page }) => {
    await openIncome(page);
    const row = page.locator('#incomeCardsList .row-menu').first();
    await row.locator('summary').click();
    expect(await visibleMenus(page)).toBe(1);
    // بعد الدوس على summary المؤشر لسه فوق المنيو، فلازم يتحرك برّه الأول
    await page.mouse.move(10, 300);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(250);
    expect(await visibleMenus(page)).toBe(0);
});

// الحالة العكسية: الإيماءة اللي بتطلع من جوّه المنيو نفسه لازم تسيبه مفتوح، عشان المستخدم
// يقدر يعمل scroll في قايمة المنيو. على الموبايل الإيماءة بتطلع من برّه المنيو فالحالة دي
// بتتقاس على الديسكتوب بس.
test('scrolling inside the menu keeps it open', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'المؤشر بيفضل جوّه المنيو على الديسكتوب فقط');
    await openIncome(page);
    const row = page.locator('#incomeCardsList .row-menu').first();
    await row.locator('summary').click();
    expect(await visibleMenus(page)).toBe(1);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(250);
    expect(await visibleMenus(page)).toBe(1);
});

test('switching tabs closes the menu', async ({ page }) => {
    await openIncome(page);
    const row = page.locator('#incomeCardsList .row-menu').first();
    await row.locator('summary').click();
    expect(await visibleMenus(page)).toBe(1);
    await page.evaluate(() => switchTab('cashbox'));
    await page.waitForTimeout(250);
    expect(await visibleMenus(page)).toBe(0);
});

test('only one row menu is open at a time', async ({ page }) => {
    await openIncome(page);
    const menus = page.locator('#incomeCardsList .row-menu');
    await menus.nth(0).locator('summary').click();
    await menus.nth(1).locator('summary').click();
    await page.waitForTimeout(200);
    expect(await visibleMenus(page)).toBe(1);
});

test('the expenses list uses the same labelled menu', async ({ page }) => {
    await openIncome(page);
    await page.evaluate(() => switchTab('expenses'));
    await page.waitForTimeout(250);
    const menu = page.locator('.row-menu:visible').first();
    await menu.locator('summary').click();
    const labels = await menu.locator('.row-menu-list button').allInnerTexts();
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.join(' ')).toContain('حذف');
});
