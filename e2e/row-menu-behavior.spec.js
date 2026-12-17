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

// —— القواعد الباقية من الحارس النصي القديم، مقيسة على الشاشة ——

test('the card «⋯» sits at the same place whatever the text length', async ({ page }) => {
    await loadShell(page);
    await page.setViewportSize({ width: 360, height: 900 });
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = ['1', '2'].map(n => ({ id: 'r' + n, name: 'ساكن ' + n, apartmentNumber: n, monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }));
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z', notes: 'دفعة' },
            { id: 'i2', residentId: 'r2', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', cashAccountCode: 'main', date: '2026-11-06T10:00:00.000Z', notes: 'دفعة متأخرة عن شهور سابقة مع تسوية مديونية قديمة جدًا وملاحظة طويلة جدًا للاختبار' }
        ];
        state.expenses = [];
        renderAll();
        window.switchTab('income');
    });
    await page.waitForTimeout(250);
    const offsets = await page.evaluate(() => Array.from(document.querySelectorAll('#incomeCardsList .income-row')).map(row => {
        const toggle = row.querySelector('.row-menu > summary');
        const actions = row.querySelector('.ds-card-actions');
        const rowBox = row.getBoundingClientRect();
        const toggleBox = toggle.getBoundingClientRect();
        const actionsBox = actions.getBoundingClientRect();
        return {
            toggleTop: Math.round(toggleBox.top - rowBox.top),
            actionsTop: Math.round(actionsBox.top - rowBox.top),
            actionsHeight: Math.round(actionsBox.height),
            toggleLeftFromRight: Math.round(rowBox.right - toggleBox.right)
        };
    }));
    expect(offsets.length).toBe(2);
    expect(offsets[0].toggleTop).toBe(offsets[1].toggleTop);
    expect(offsets[0].actionsTop).toBe(offsets[1].actionsTop);
    expect(offsets[0].toggleLeftFromRight).toBe(offsets[1].toggleLeftFromRight);
});

test('a card menu with no room below opens upward', async ({ page }) => {
    await loadShell(page);
    await page.setViewportSize({ width: 360, height: 480 });
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        document.documentElement.style.scrollBehavior = 'auto';
        state.residents = ['1', '2', '3', '4', '5', '6', '7', '8'].map(n => ({ id: 'r' + n, name: 'ساكن ' + n, apartmentNumber: n, monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }));
        state.income = state.residents.map((r, i) => ({ id: 'i' + i, residentId: r.id, month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', cashAccountCode: 'main', date: '2026-11-05T10:00:00.000Z' }));
        state.expenses = [];
        renderAll();
        window.switchTab('income');
        window.scrollTo(0, document.body.scrollHeight);
    });
    await page.waitForTimeout(300);
    const last = page.locator('#incomeCardsList .row-menu').last();
    await last.locator('summary').click();
    await page.waitForTimeout(250);
    const box = await page.evaluate(() => {
        const menus = Array.from(document.querySelectorAll('#incomeCardsList .row-menu'));
        const menu = menus[menus.length - 1];
        const list = menu.querySelector('.row-menu-list');
        const toggle = menu.querySelector('summary');
        const bar = document.querySelector('.bottom-nav, nav.fixed, [data-bottom-nav]');
        return {
            isUp: menu.classList.contains('is-up'),
            listTop: Math.round(list.getBoundingClientRect().top),
            toggleTop: Math.round(toggle.getBoundingClientRect().top),
            barTop: bar ? Math.round(bar.getBoundingClientRect().top) : window.innerHeight,
            listBottom: Math.round(list.getBoundingClientRect().bottom)
        };
    });
    expect(box.isUp || box.listTop < box.toggleTop, 'the last menu should open upward').toBe(true);
    expect(box.listBottom, 'the menu runs under the bottom bar').toBeLessThanOrEqual(box.barTop + 2);
});

test('no row menu is positioned as a floating overlay', async ({ page }) => {
    await openIncome(page);
    const positions = await page.evaluate(() => Array.from(document.querySelectorAll('.row-menu-list'))
        .map(list => getComputedStyle(list).position));
    expect(positions.length).toBeGreaterThan(0);
    for (const position of positions) {
        expect(['static', 'absolute'], `unexpected menu position: ${position}`).toContain(position);
    }
});

test('the «⋯» keeps a 32px glyph with a 44px touch area', async ({ page }) => {
    await openIncome(page);
    const touch = await page.evaluate(() => {
        const toggle = document.querySelector('#incomeCardsList .row-menu > summary');
        const box = toggle.getBoundingClientRect();
        const midY = box.top + box.height / 2;
        const leftProbe = document.elementFromPoint(box.left - 6, midY);
        const cornerProbe = document.elementFromPoint(box.left - 6, box.top - 6);
        const insideProbe = document.elementFromPoint(box.left + box.width / 2, midY);
        return {
            width: Math.round(box.width),
            height: Math.round(box.height),
            leftHitsToggle: Boolean(leftProbe && (leftProbe === toggle || toggle.contains(leftProbe))),
            cornerHitsToggle: Boolean(cornerProbe && (cornerProbe === toggle || toggle.contains(cornerProbe))),
            insideHitsToggle: Boolean(insideProbe && (insideProbe === toggle || toggle.contains(insideProbe)))
        };
    });
    expect(touch.height).toBeGreaterThanOrEqual(32);
    expect(touch.height).toBeLessThanOrEqual(36);
    expect(touch.width).toBeGreaterThanOrEqual(32);
    expect(touch.width).toBeLessThanOrEqual(36);
    expect(touch.insideHitsToggle).toBe(true);
    expect(touch.leftHitsToggle, 'the 6px touch halo around the «⋯» is missing').toBe(true);
    expect(touch.cornerHitsToggle, 'the touch halo does not cover the corners').toBe(true);
});
