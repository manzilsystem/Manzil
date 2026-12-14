const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// حارس على الستايل المحسوب، مش على أسماء الكلاسات.
// حقول المودالات بتتظبط من قواعد .app-input، فأي توكن أو قاعدة تتغيّر بعد كده
// هتكسر الشيك ده حتى لو الكلاسات القديمة (text-sm / py-2.5 / rounded-xl) لسه موجودة.
// الأرقام دي مقيسة على الموقع المنشور على ٣٩٠.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [];
    state.income = [];
    state.expenses = [];
    state.notices = [];
    state.floorCount = 3;
    state.apartmentsPerFloor = 2;
    renderAll();
};

const computed = (page, selector) => page.evaluate(selector => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    // الارتفاع بالكسور كمان: خط Cairo بيرسم ٤٣٫٥–٤٤px على ٣٩٠، والتقريب لعدد صحيح
    // كان بيقلب التست لـ٤٣ على ماكينة CI حسب تقريب الرسم.
    return { height: Math.round(rect.height), heightExact: rect.height, minHeight: cs.minHeight, fontSize: cs.fontSize, radius: cs.borderRadius, width: Math.round(rect.width) };
}, selector);

test('resident modal fields keep the shared field style on a 390 phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openResidentModal === 'function');
    // الخط لازم يكون نزل قبل القياس: تحت الحمل كان الارتفاع بيطلع ٤٣ لو القياس سبق تحميل Cairo.
    await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
    await page.evaluate(SEED);
    await page.evaluate(() => openResidentModal('add'));
    await page.waitForSelector('#residentModal .sticky-modal-card');

    for (const id of ['residentName', 'residentFloor', 'residentApartment', 'residentPhone', 'residentAmount']) {
        const box = await computed(page, `#${id}`);
        expect(box, `${id} is on screen`).not.toBeNull();
        expect(box.width).toBeGreaterThan(0);
        // الحارس على min-height المحسوب (٤٤px) مش على بكسل الرسم: Cairo بيرسم ٤٣٫١–٤٤ حسب الماكينة،
        // والانهيار اللي بنحرس منه كان بينزل لـ٣٦–٣٨px.
        expect(box.minHeight, `${id} min-height`).toBe('44px');
        // القياس بالبكسل الصحيح: Cairo بيرسم ٤٢٫٧–٤٤px حسب الماكينة، والمقارنة بالكسر كانت
        // بتفشل على ٤٢٫٧ (فرق ٠٫٣px) وتوقف الطابور. الحارس الحقيقي هو الانهيار لـ٣٦–٣٨px.
        expect(box.height, `${id} height`).toBeGreaterThanOrEqual(43);
        expect(box.height, `${id} height`).toBeLessThanOrEqual(45);
        expect(box.fontSize, `${id} font-size`).toBe('16px');
    }

    // حقول المستأجر تظهر بعد تعليم «الشقة مؤجرة». ارتفاعها المقيس ٤٢–٤٤px حسب
    // تقريب الرسم، والمهم إنها متصغّرش لحجم الحقل القديم (١٢px خط / حشو أصغر).
    await page.evaluate(() => {
        const box = document.getElementById('residentIsRented');
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    for (const id of ['residentTenantName', 'residentTenantPhone', 'residentRentAmount', 'residentDepositAmount']) {
        const box = await computed(page, `#${id}`);
        expect(box, `${id} is on screen`).not.toBeNull();
        expect(box.height, `${id} height`).toBeGreaterThanOrEqual(42);
        expect(box.fontSize, `${id} font-size`).toBe('16px');
    }
});

test('notice modal text area keeps the shared field style on a 390 phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openNoticeModal === 'function');
    await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
    await page.evaluate(SEED);
    await page.evaluate(() => openNoticeModal());
    await page.waitForSelector('#noticeModal');
    const box = await computed(page, '#noticeInput');
    expect(box, '#noticeInput is on screen').not.toBeNull();
    expect(box.fontSize, '#noticeInput font-size').toBe('16px');
    expect(box.height, '#noticeInput height').toBeGreaterThanOrEqual(100);
});
