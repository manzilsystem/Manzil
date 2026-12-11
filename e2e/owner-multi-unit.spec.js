const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// مالك واحد بأكتر من شقة: حساب واحد ودخول واحد، وكل شقة حسابها لوحدها.
// الاختيار في هيدر البوابة، والشقة المختارة هي اللي بيقراها كل قسم تحتها.
const OWNER_USER = 'owner-two-units-test';

async function renderTwoUnits(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(({ ownerId }) => {
        sessionStorage.clear();
        localStorage.clear();
        window.currentUserRole = 'owner';
        activeSession = { user: { id: ownerId } };
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [
            { id: 'unit-a', userId: ownerId, name: 'مالك تجريبي', apartmentNumber: '4', floor: 'الأول', monthlyAmount: 1300, subscriptionRates: [], createdAt: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() },
            { id: 'unit-b', userId: ownerId, name: 'مالك تجريبي', apartmentNumber: '6', floor: 'الأول', monthlyAmount: 900, subscriptionRates: [], createdAt: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() }
        ];
        state.income = [
            { id: 'pay-a', residentId: 'unit-a', amount: 600, month: getCurrentMonth(), date: new Date().toISOString(), paymentMethod: 'cash', purposeCode: 'subscription' },
            { id: 'pay-b', residentId: 'unit-b', amount: 900, month: getCurrentMonth(), date: new Date().toISOString(), paymentMethod: 'cash', purposeCode: 'subscription' }
        ];
        state.adjustments = [];
        state.notices = [];
        // نفس اللي loadState بيعمله: الشقة المختارة بتتحل من تفضيل الجهاز، وإلا أول شقة.
        window.currentResidentId = window.resolveOwnerResidentId(state.residents, ownerId);
        state.ownerNotifications = [
            { id: 'n-a', title: 'تم تسجيل تحصيل', body: 'تم تسجيل تحصيل بقيمة 600.00 ج.م عن شهر نوفمبر 2026 · شقة 4.', kind: 'payment', severity: 'success', actionPath: '#owner-receipts', readAt: null, createdAt: new Date().toISOString(), targetResidentId: 'unit-a' },
            { id: 'n-b', title: 'تم تسجيل تحصيل', body: 'تم تسجيل تحصيل بقيمة 900.00 ج.م عن شهر نوفمبر 2026 · شقة 6.', kind: 'payment', severity: 'success', actionPath: '#owner-receipts', readAt: null, createdAt: new Date().toISOString(), targetResidentId: 'unit-b' }
        ];
        window.renderAll();
        window.renderOwnerPortal();
    }, { ownerId: OWNER_USER });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

async function renderSingleUnit(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        localStorage.clear();
        window.currentUserRole = 'owner';
        window.currentResidentId = 'unit-solo';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [
            { id: 'unit-solo', name: 'مالك تجريبي', apartmentNumber: '12', floor: 'الأول', monthlyAmount: 600, subscriptionRates: [], createdAt: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() }
        ];
        state.income = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

for (const width of [390, 1280]) {
    test.describe(`owner with two units at ${width}px`, () => {
        test.use({ viewport: { width, height: 900 } });

        test('the switcher shows both units and each one carries its own month state', async ({ page }) => {
            await renderTwoUnits(page);
            const switcher = page.locator('#ownerUnitSwitcher');
            await expect(switcher).toBeVisible();
            const units = switcher.locator('.ow-unit');
            await expect(units).toHaveCount(2);
            await expect(units.nth(0)).toHaveAttribute('aria-pressed', 'true');
            await expect(units.nth(1)).toHaveAttribute('aria-pressed', 'false');
            // كل شقة بتقول حالتها في الشهر الحالي قبل ما تتفتح.
            await expect(units.nth(0).locator('.ow-unit-state')).toHaveText(/باقي/);
            await expect(units.nth(1).locator('.ow-unit-state')).toHaveText(/مسددة/);

            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(overflow).toBeLessThanOrEqual(1);
        });

        test('switching units swaps the month account without touching the other unit', async ({ page }) => {
            await renderTwoUnits(page);
            const figures = page.locator('#ownerPortal .ow-figures');
            const [paidA, paidB, dueA] = await page.evaluate(() => [toArabicDigits(fmtNum(600)), toArabicDigits(fmtNum(900)), toArabicDigits(fmtNum(1300))]);
            await expect(figures).toContainText(paidA);
            await expect(figures).toContainText(dueA);

            await page.locator('#ownerUnitSwitcher .ow-unit').nth(1).click();

            await expect(page.locator('#ownerUnitSwitcher .ow-unit').nth(1)).toHaveAttribute('aria-pressed', 'true');
            await expect(figures).toContainText(paidB);
            await expect(figures).not.toContainText(dueA);
            // الشقة المسددة: مفيش مبلغ مطلوب
            await expect(page.locator('#ownerPortal .ow-state').first()).toContainText('تم السداد');

            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(overflow).toBeLessThanOrEqual(1);
        });

        test('the account section lists both apartments and notifications say which one', async ({ page }) => {
            await renderTwoUnits(page);
            // الإعدادات بتفتح في لوحة لوحدها من ترس الهيدر، فبنتأكد من محتواها وهي مفتوحة.
            await page.evaluate(() => openOwnerSettings());
            const rows = page.locator('#ownerSettingsBody .ow-account-rows');
            await expect(rows).toBeVisible();
            await expect(rows).toContainText('شقة ٤، شقة ٦');

            // القائمة بقت جوّه لوحة الجرس.
            await page.evaluate(() => { renderOwnerNotificationsBell(); toggleOwnerNotificationsMenu(true); });
            const chips = page.locator('#ownerNotificationsMenu .ow-notif-unit');
            await expect(chips).toHaveCount(2);
            // الصندوق واحد، وكل صف عليه شارة شقته.
            const chipTexts = await chips.allTextContents();
            expect(chipTexts).toContain('شقة ٤');
            expect(chipTexts).toContain('شقة ٦');
        });
    });
}

test.describe('owner with one unit', () => {
    test.use({ viewport: { width: 390, height: 900 } });

    test('keeps today’s header exactly: one apartment chip and no switcher', async ({ page }) => {
        await renderSingleUnit(page);
        await expect(page.locator('#ownerUnitSwitcher')).toHaveCount(0);
        await expect(page.locator('#ownerPortal .ow-where-chip')).toHaveText('الشقة ١٢');
        await expect(page.locator('#ownerPortal .ow-where-units')).toHaveCount(0);
        await expect(page.locator('#ownerPortal .ow-foot')).toHaveText('هنا بيانات شقتك فقط. لو لاحظت خطأ أو عندك استفسار، كلّم المدير.');
    });
});

test('the chosen unit is remembered on the device and falls back to the first unit', async ({ page }) => {
    await renderTwoUnits(page);
    const picked = await page.evaluate(() => {
        rememberOwnerUnit('user-1', 'unit-b');
        const saved = readOwnerUnitPreference('user-1');
        const residents = state.residents;
        return {
            saved,
            withSaved: resolveOwnerResidentId(residents, 'user-1'),
            unknownUser: resolveOwnerResidentId(residents, 'user-2'),
            staleSaved: (() => {
                rememberOwnerUnit('user-3', 'unit-deleted');
                return resolveOwnerResidentId(residents, 'user-3');
            })()
        };
    });
    expect(picked.saved).toBe('unit-b');
    expect(picked.withSaved).toBe('unit-b');
    expect(picked.unknownUser).toBe('unit-a');
    expect(picked.staleSaved).toBe('unit-a');
});

// الحالة اللي البوابة ما تعتمدش فيها على نظافة state: قائمة المدير كاملة (مالكين
// مختلفين) لسه في الحالة، والدور بقى «مالك». البوابة لازم تعرض شقق الحساب الحالي بس،
// ومفيش اسم ولا مبلغ من شقة مالك تاني يظهر في الـDOM.
test('the owner portal shows only the signed-in owner apartments even when the manager list is still in state', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        localStorage.clear();
        window.currentUserRole = 'owner';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        // نفس جلسة المالك اللي دخل، والقائمة اللي في الحالة لسه قائمة المدير.
        activeSession = { user: { id: 'owner-a-account' } };
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
        state.residents = [
            { id: 'a-4', userId: 'owner-a-account', name: 'مالك أ', apartmentNumber: '4', floor: 'الأول', monthlyAmount: 1300, subscriptionRates: [], createdAt: start },
            { id: 'a-6', userId: 'owner-a-account', name: 'مالك أ', apartmentNumber: '6', floor: 'الأول', monthlyAmount: 900, subscriptionRates: [], createdAt: start },
            { id: 'b-9', userId: 'owner-b-account', name: 'ساكن مالك تاني', apartmentNumber: '9', floor: 'الأول', monthlyAmount: 700, subscriptionRates: [], createdAt: start }
        ];
        state.income = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.currentResidentId = 'a-4';
        window.renderAll();
        window.renderOwnerPortal();
    });
    const portal = page.locator('#ownerPortal');
    await expect(portal).toBeVisible();
    // شقتين للحساب الحالي: شريط اختيار، ومفيش شقة حد تاني.
    await expect(portal.locator('#ownerUnitSwitcher button')).toHaveCount(2);
    await expect(portal).toContainText('مالك أ');
    const text = await portal.textContent();
    expect(text).not.toContain('ساكن مالك تاني');
    expect(text).not.toContain('٧٠٠');
    expect(text).not.toContain('شقة ٩');
});
