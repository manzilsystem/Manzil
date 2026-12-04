const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// ضغطتين بسرعة على «إرسال في واتساب» ما يفتحوش تابين. كل مسار لازم يعدّي على openWhatsAppWithLog،
// اللي بيمنع نفس الفتحة جوه ٢.٥ ثانية — مش كل مسار بيعمل الجارد بتاعه.

async function boot(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.notices = [{ id: 'n1', text: 'الصيانة بكرة الساعة ١٠' }];
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '7', phone: '01012345678', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.expenses = []; state.adjustments = [];
        window.__opened = [];
        window.open = url => { window.__opened.push(String(url)); return null; };
        renderAll();
    });
}

test('مشاركة الإعلان: ضغطتين بسرعة = تاب واحد', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the guard does not depend on the viewport');
    await boot(page);
    await page.evaluate(() => { shareTextToWhatsApp('نص الإعلان'); shareTextToWhatsApp('نص الإعلان'); });
    expect(await page.evaluate(() => window.__opened.length)).toBe(1);
});

test('رمز الدخول المؤقت: ضغطتين بسرعة = تاب واحد', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the guard does not depend on the viewport');
    await boot(page);
    await page.evaluate(() => {
        const phone = document.getElementById('ownerTempPinPhone');
        phone.textContent = '01012345678';
        phone.dataset.phone = '01012345678';
        phone.dataset.apartmentNumber = '7';
        phone.dataset.ownerName = 'أحمد سمير';
        phone.dataset.buildingName = 'عمارة النور';
        document.getElementById('ownerTempPinValue').value = '12345678';
        sendOwnerTempPinOnWhatsApp();
        sendOwnerTempPinOnWhatsApp();
    });
    expect(await page.evaluate(() => window.__opened.length)).toBe(1);
});

async function bootOwner(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '7', phone: '01012345678', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.expenses = []; state.adjustments = [];
        currentResidentId = 'r1';
        activeBuildingId = 'b1';
        activeSession = { role: 'owner' };
        window.__opened = [];
        window.open = url => { window.__opened.push(String(url)); return null; };
        renderAll();
    });
}

test('تواصل المالك مع المدير: ضغطتين بسرعة = تاب واحد', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the guard does not depend on the viewport');
    await bootOwner(page);
    await page.evaluate(() => { contactOwnerManager(); contactOwnerManager(); });
    expect(await page.evaluate(() => window.__opened.length)).toBe(1);
});

test('بلاغ المالك عن دفعة: ضغطتين بسرعة = بلاغ واحد', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the guard does not depend on the viewport');
    await bootOwner(page);
    await page.evaluate(() => { reportOwnerPayment(150, 'نوفمبر ٢٠٢٦'); reportOwnerPayment(150, 'نوفمبر ٢٠٢٦'); });
    expect(await page.evaluate(() => window.__opened.length)).toBe(1);
});

test('طلب رمز الدخول من الدعم: ضغطتين بسرعة = تاب واحد', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the guard does not depend on the viewport');
    await bootOwner(page);
    await page.evaluate(() => { requestOwnerPinOnWhatsApp(); requestOwnerPinOnWhatsApp(); });
    expect(await page.evaluate(() => window.__opened.length)).toBe(1);
});
