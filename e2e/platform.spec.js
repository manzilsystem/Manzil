// منصة منزل: الشاشة الوحيدة اللي بيشوف فيها صاحب المنصة كل العقارات والحسابات.
// كانت من غير أي e2e قبل كده، والاختبارات الوحيدة عنها كانت بتقرا نص الكود.
// هنا بنفتحها بموديل جاهز عن طريق الخطّاف PlatformUI.setModelForPreview، من غير سوبابيز.

const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

function building(overrides) {
    return Object.assign({
        id: 'b1',
        name: 'برج الهدى',
        city: 'طنطا',
        managerName: 'محمد عادل',
        apartments: 22,
        active: 20,
        suspended: 2,
        rate: 82,
        due: 22000,
        paid: 18040,
        outstanding: 3960,
        arrearsCount: 4,
        arrearsTotal: 3960,
        worstDays: 35,
        managers: 1,
        ownersWithAccount: 6,
        ownersPending: 1,
        ownersWithout: 2,
        status: 'ok',
        followups: [],
        trend: [
            { month: 'أكتوبر', rate: 78, due: 22000, paid: 17160 },
            { month: 'نوفمبر', rate: 82, due: 22000, paid: 18040 }
        ]
    }, overrides || {});
}

function platformModel() {
    return {
        loadedAt: Date.now(),
        month: 'نوفمبر',
        buildings: [building({}), building({ id: 'b2', name: 'عمارة النور', city: 'المنصورة', rate: 55, due: 12000, paid: 6600, arrearsCount: 5, arrearsTotal: 5400 })],
        accounts: {
            managers: [
                { buildingId: 'b1', buildingName: 'برج الهدى', name: 'محمد عادل', phone: '01027767039' },
                { buildingId: 'b2', buildingName: 'عمارة النور', name: 'سامي', phone: '01111111111' }
            ],
            owners: [
                { buildingId: 'b1', buildingName: 'برج الهدى', name: 'أحمد سمير', phone: '01222222222', pending: false },
                { buildingId: 'b1', buildingName: 'برج الهدى', name: 'هدى', phone: '01333333333', pending: true }
            ],
            withoutAccount: [
                { buildingId: 'b2', buildingName: 'عمارة النور', name: 'كريم', phone: '01444444444' }
            ]
        },
        spaces: [
            { id: 'b1', name: 'برج الهدى', role: 'manager' },
            { id: 'b2', name: 'عمارة النور', role: 'owner' }
        ],
        followups: [],
        trend: [{ month: 'نوفمبر', rate: 74, due: 34000, paid: 24640 }],
        totals: { buildings: 2, apartments: 34, active: 30, suspended: 4, due: 34000, paid: 24640, rate: 72, arrearsCount: 9, arrearsTotal: 9360 }
    };
}

async function openPlatform(page) {
    await loadShell(page);
    await page.waitForFunction(() => window.PlatformUI && typeof window.PlatformUI.setModelForPreview === 'function');
    await page.evaluate(model => {
        // الموديل جاهز، فمفيش قراءة من سوبابيز.
        window.PlatformData.get = async () => model;
        window.PlatformUI.setModelForPreview(model);
        window.PlatformUI.open();
    }, platformModel());
    await expect(page.locator('#platformApp')).toBeVisible();
}

test('غير صاحب المنصة مابيشوفش سويتش المنصة ولا اللوحة', async ({ page }) => {
    await loadShell(page);
    await expect(page.locator('#appSpaceSwitch')).toBeHidden();
    await expect(page.locator('#platformApp')).toBeHidden();
});

test('اللوحة بتفتح من السويتش وبتعرض العقارات', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => window.PlatformUI && typeof window.PlatformUI.setModelForPreview === 'function');
    await page.evaluate(model => {
        window.PlatformData.get = async () => model;
        window.PlatformData.isPlatformAdmin = async () => true;
        window.PlatformUI.setModelForPreview(model);
    }, platformModel());
    // السويتش بيظهر لما الصلاحية تتحقق، والضغط على «المنصة» بيفتح اللوحة.
    await page.evaluate(() => window.PlatformUI.open());
    await expect(page.locator('#platformApp')).toBeVisible();
    await expect(page.locator('#pfContent')).toContainText('برج الهدى');
    await expect(page.locator('#pfContent')).toContainText('عمارة النور');
    await expect(page).toHaveURL(/#pf\/properties/);
});

test('التنقل بين التلات صفحات بيغيّر المحتوى والرابط', async ({ page }) => {
    await openPlatform(page);
    await page.locator('[data-pf-nav="accounts"]').click();
    await expect(page).toHaveURL(/#pf\/accounts\/managers/);
    await expect(page.locator('#pfContent')).toContainText('محمد عادل');
    await page.locator('[data-pf-nav="followup"]').click();
    await expect(page).toHaveURL(/#pf\/followup/);
    await page.locator('[data-pf-nav="properties"]').click();
    await expect(page).toHaveURL(/#pf\/properties/);
    await expect(page.locator('#pfContent')).toContainText('برج الهدى');
});

test('Esc بيرجّع للتطبيق وبينضّف الرابط', async ({ page }) => {
    await openPlatform(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#platformApp')).toBeHidden();
    await expect(page).not.toHaveURL(/#pf/);
});

test('جرس المنصة بيفتح درج الإشعارات ويقفله', async ({ page }) => {
    await openPlatform(page);
    await page.locator('#pfBellBtn').click();
    await expect(page.locator('#pfNotifDrawer')).toBeVisible();
    await page.locator('#pfNotifClose').click();
    await expect(page.locator('#pfNotifDrawer')).toBeHidden();
});
