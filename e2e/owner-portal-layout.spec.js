const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The redesigned owner portal: a closed accordion below 1024px, everything
// open on desktop, the report button at the start of the RTL row on every
// size, and no horizontal overflow anywhere.
async function renderOwner(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-layout-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'owner-layout-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-1', residentId: 'owner-layout-test', amount: 600, month: '2026-09', date: '2026-09-03', paymentMethod: 'cash', purposeCode: 'subscription' }];
        state.adjustments = [];
        state.notices = [{ id: 'n1', text: 'إعلان تجريبي', date: '2026-11-01' }];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

// A month that is fully paid while older months are still owed: the card has to
// carry the longer «الشهر الحالي مسدد، وعليك متأخرات سابقة» line without widening.
async function renderPaidMonthWithArrears(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-arrears-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'owner-arrears-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-current', residentId: 'owner-arrears-test', amount: 600, month: getCurrentMonth(), date: new Date().toISOString(), paymentMethod: 'cash', purposeCode: 'subscription' }];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

for (const width of [320, 360, 375, 390]) {
    test(`a paid month with old arrears stays inside ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await renderPaidMonthWithArrears(page);
        await expect(page.locator('#ownerPortal .ow-state')).toHaveText('الشهر الحالي مسدد، وعليك متأخرات سابقة');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
        const card = await page.locator('#ownerPortal .ow-month').boundingBox();
        expect(card.x).toBeGreaterThanOrEqual(-1);
        expect(card.x + card.width).toBeLessThanOrEqual(width + 1);
    });
}

for (const width of [360, 390, 768]) {
    test.describe(`owner portal accordion at ${width}px`, () => {
        test.use({ viewport: { width, height: 800 } });

        test('sections start folded, open on tap with aria, and nothing overflows', async ({ page }) => {
            await renderOwner(page);
            const receiptsButton = page.locator('#ownerReceiptsTitle');
            const receiptsPanel = page.locator('#ow-panel-rcpt');
            await expect(receiptsButton).toHaveAttribute('aria-expanded', 'false');
            await expect(receiptsPanel).toBeHidden();
            await expect(page.locator('.ow-month')).toBeVisible();

            await receiptsButton.click();
            await expect(receiptsButton).toHaveAttribute('aria-expanded', 'true');
            await expect(receiptsPanel).toBeVisible();
            await receiptsButton.click();
            await expect(receiptsButton).toHaveAttribute('aria-expanded', 'false');
            await expect(receiptsPanel).toBeHidden();

            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(overflow).toBeLessThanOrEqual(1);
        });

        test('the report button sits at the start of the RTL row', async ({ page }) => {
            await renderOwner(page);
            const report = page.locator('#ownerPortal [data-action="openOwnerPaymentReport"]');
            await expect(report).toBeVisible();
            const reportBox = await report.boundingBox();
            const figuresBox = await page.locator('#ownerPortal .ow-figures').boundingBox();
            const reportRight = reportBox.x + reportBox.width;
            const figuresRight = figuresBox.x + figuresBox.width;
            expect(Math.abs(reportRight - figuresRight)).toBeLessThan(12);
        });
    });
}

test('the bell opens the notification sheet instead of only dimming the page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwner(page);
    const sheet = page.locator('#ow-panel-notifs');
    const toggle = page.locator('#ownerPortal .ow-strip-count');
    await expect(sheet).toBeHidden();
    await page.evaluate(() => window.focusOwnerNotifications());
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet).toBeVisible();
});

test('the notification list opens inside the page on the phone, not as a fixed sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwner(page);
    await page.evaluate(() => {
        state.ownerNotifications = [{ id: 'n1', title: 'تم تسجيل دفعة', body: 'استلمنا دفعتك.', createdAt: '2026-11-02T10:00:00Z', readAt: null }];
        window.renderOwnerPortal();
    });
    const toggle = page.locator('#ownerPortal .ow-strip-count');
    const sheet = page.locator('#ow-panel-notifs');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(sheet).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet).toBeVisible();
    // A fixed bottom sheet swallowed every touch on the portal (4 Dec bug report): the
    // list now sits in the page flow, so a finger scrolls the portal and taps reach it.
    const sheetState = await sheet.evaluate(element => {
        const box = element.getBoundingClientRect();
        return { position: getComputedStyle(element).position, width: box.width };
    });
    expect(sheetState.position).not.toBe('fixed');
    expect(sheetState.width).toBeGreaterThan(page.viewportSize().width * 0.7);
    // Closing is covered in owner-portal-scroll.spec.js: opening the panel fetches the
    // notifications and re-renders it, so a click on the close button right after opening
    // races that re-render.
    await page.evaluate(() => toggleOwnerSection('notifs'));
    await expect(sheet).toBeHidden();
});

test.describe('owner portal at 1440px', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('the month header leads, and every ledger section starts folded and opens on tap', async ({ page }) => {
        await renderOwner(page);
        for (const key of ['rcpt', 'notes', 'mgr']) {
            await expect(page.locator(`#ow-panel-${key}`)).toBeHidden();
            await expect(page.locator(`#ownerPortal [aria-controls="ow-panel-${key}"]`).first()).toHaveAttribute('aria-expanded', 'false');
        }
        await page.locator('#ownerReceiptsTitle').click();
        await expect(page.locator('#ow-panel-rcpt')).toBeVisible();
        await expect(page.locator('#ownerReceiptsTitle')).toHaveAttribute('aria-expanded', 'true');
        await page.locator('#ownerReceiptsTitle').click();
        await expect(page.locator('#ow-panel-rcpt')).toBeHidden();
        const monthBox = await page.locator('#ownerPortal .ow-month').boundingBox();
        const receiptsBox = await page.locator('#ownerPortal .ow-sec-receipts').boundingBox();
        const noticesBox = await page.locator('#ownerPortal .ow-sec-notices').boundingBox();
        // The month sheet is the wide statement header at the top of the page.
        expect(monthBox.y).toBeLessThan(receiptsBox.y);
        expect(Math.abs((monthBox.x + monthBox.width) - (receiptsBox.x + receiptsBox.width))).toBeLessThan(24);
        // Receipts and the notices/manager rail sit side by side under it.
        expect(Math.abs(noticesBox.y - receiptsBox.y)).toBeLessThan(24);
        expect(Math.abs(noticesBox.x + noticesBox.width - receiptsBox.x)).toBeGreaterThan(8);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });

    test('notifications stay folded behind a popover and the month sheet leads the page', async ({ page }) => {
        await renderOwner(page);
        const sheet = page.locator('#ow-panel-notifs');
        const toggle = page.locator('#ownerPortal .ow-strip-count');
        await expect(sheet).toBeHidden();
        const monthBox = await page.locator('#ownerPortal .ow-month').boundingBox();
        expect(monthBox.y).toBeLessThan(320);
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(sheet).toBeVisible();
        // البانل مطلقة على حاوية الزر نفسه في الهيدر، فبتقع تحته مباشرة (مش تحت الشريط).
        const triggerBox = await toggle.boundingBox();
        const sheetBox = await sheet.boundingBox();
        expect(Math.abs(sheetBox.y - (triggerBox.y + triggerBox.height))).toBeLessThan(24);
        await toggle.click();
        await expect(sheet).toBeHidden();
    });

    test('the bell opens the notification popover on desktop too', async ({ page }) => {
        await renderOwner(page);
        const sheet = page.locator('#ow-panel-notifs');
        await expect(sheet).toBeHidden();
        await page.evaluate(() => window.focusOwnerNotifications());
        await expect(sheet).toBeVisible();
        await expect(page.locator('#ownerPortal .ow-strip-count')).toHaveAttribute('aria-expanded', 'true');
    });
    test('the report button sits at the start of the RTL row', async ({ page }) => {
        await renderOwner(page);
        const report = page.locator('#ownerPortal [data-action="openOwnerPaymentReport"]');
        await expect(report).toBeVisible();
        const reportBox = await report.boundingBox();
        const figuresBox = await page.locator('#ownerPortal .ow-figures').boundingBox();
        const reportRight = reportBox.x + reportBox.width;
        const figuresRight = figuresBox.x + figuresBox.width;
        expect(Math.abs(reportRight - figuresRight)).toBeLessThan(12);
    });
});

// شقة مفيش عليها اشتراك الشهر ده: «لا مستحق» بتتقال مرة واحدة في شارة الحالة،
// والكابشن تحت الحلقة مكانه يشرح رقم مش يكرر نفس الجملة تاني تحته.
async function renderNoDue(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-nodue-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'owner-nodue-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 0, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

test.describe('owner portal · a month with nothing due', () => {
    test('says «لا مستحق هذا الشهر» once and leaves the ring caption to explain numbers', async ({ page }) => {
        await renderNoDue(page);
        await expect(page.locator('#ownerPortal .ow-month-head .ow-state')).toHaveText('لا مستحق هذا الشهر');
        const text = await page.locator('#ownerPortal .ow-month').innerText();
        expect(text.match(/لا مستحق/g) || []).toHaveLength(1);
        await expect(page.locator('#ownerPortal .ow-ring-caption')).toHaveCount(0);
    });
});

// البوابة بتبدأ بـ«كيف أدفع؟» قبل زر الإبلاغ: المالك بيدور على طريقة الدفع الأول،
// والإبلاغ عن دفعة دفعها هو الخطوة اللي بعدها.
test('payment instructions come before the report-a-payment button', async ({ page }) => {
    await renderOwner(page);
    const order = await page.evaluate(() => {
        const portal = document.getElementById('ownerPortal');
        const pay = portal.querySelector('.ow-fold.ow-pay');
        const cta = portal.querySelector('.ow-cta');
        if (!pay || !cta) return { pay: !!pay, cta: !!cta };
        return { payBeforeCta: !!(pay.compareDocumentPosition(cta) & Node.DOCUMENT_POSITION_FOLLOWING) };
    });
    expect(order.payBeforeCta).toBe(true);
    await expect(page.locator('#ownerPortal .ow-fold.ow-pay')).toContainText('كيف أدفع؟');
});
