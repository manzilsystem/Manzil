const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Apartment suspension («معلّقة»): the list shows a suspended apartment without payment or reminder
// buttons, and the reason modal saves status, review month, reason and note through its own call.
async function seed(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openResidentSuspendModal === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        const now = appNow();
        const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        const review = `${now.getFullYear() + 1}-01-01`;
        const rates = amount => [{ effectiveMonth: `${now.getFullYear()}-01-01`, monthlyAmount: amount }];
        state.residents = [
            { id: 'r1', name: 'أحمد علي', apartmentNumber: '1', floor: '1', monthlyAmount: 200, phone: '01012345678',
              billingStartMonth: `${now.getFullYear()}-01-01`, createdAt: `${now.getFullYear()}-01-01T00:00:00.000Z`, subscriptionRates: rates(200) },
            { id: 'r8', name: 'سمير حسن', apartmentNumber: '8', floor: '2', monthlyAmount: 0, phone: '01099999999',
              billingStartMonth: key, createdAt: `${key}T00:00:00.000Z`, subscriptionRates: [{ effectiveMonth: key, monthlyAmount: 100 }],
              billingStatus: { status: 'suspended', sinceMonth: key, reviewMonth: review, reason: 'vacant', note: 'الشقة فاضية لحد يناير' } }
        ];
        state.income = [];
        state.adjustments = [];
        window.__remoteCalls = [];
        window.setResidentBillingStatusRemote = async (id, status) => { window.__remoteCalls.push({ id, status }); return { ok: true }; };
        window.saveWithRollback = async () => true;
        renderAll();
        switchTab?.('residents');
    });
}

test('a suspended apartment shows as «معلّقة» with no payment or reminder action and no new dues', async ({ page }) => {
    await seed(page);
    const card = page.locator('#residentsGrid > div', { hasText: 'سمير حسن' });
    await expect(card).toContainText('معلّقة حتى');
    await expect(card).toContainText('فاضية');
    await expect(card).toContainText('الشقة فاضية لحد يناير');
    await expect(card.locator('[data-action="quickPayResident"]')).toHaveCount(0);
    await expect(card.locator('[data-action="sendWhatsAppReminder"]')).toHaveCount(0);
    const active = page.locator('#residentsGrid > div', { hasText: 'أحمد علي' });
    await expect(active.locator('[data-action="quickPayResident"]')).toHaveCount(1);
    const debt = await page.evaluate(() => calculateCumulativeDebt('r8').totalDebt);
    expect(debt).toBe(0);
    if (process.env.SUSPEND_SHOTS) await page.screenshot({ path: `${process.env.SUSPEND_SHOTS}/apartments-${test.info().project.name}.png`, fullPage: false });
});

test('the reason modal saves the suspension and can resume the apartment', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    await expect(page.locator('#residentSuspendModal')).toBeVisible();
    await expect(page.locator('#residentSuspendReason option')).toHaveText(['فاضية', 'خلاف', 'إعفاء مؤقت', 'أخرى']);
    await page.selectOption('#residentSuspendReason', 'dispute');
    const since = await page.inputValue('#residentSuspendSince');
    await page.fill('#residentSuspendReview', `${Number(since.slice(0, 4)) + 1}-01`);
    await page.fill('#residentSuspendNote', 'خلاف على المصاريف');
    if (process.env.SUSPEND_SHOTS) await page.screenshot({ path: `${process.env.SUSPEND_SHOTS}/reason-modal-${test.info().project.name}.png` });
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    const call = await page.evaluate(() => window.__remoteCalls[0]);
    expect(call.id).toBe('r1');
    expect(call.status).toMatchObject({ status: 'suspended', reason: 'dispute', note: 'خلاف على المصاريف' });
    await expect(page.locator('#residentsGrid > div', { hasText: 'أحمد علي' })).toContainText('خلاف');

    await page.evaluate(() => openResidentSuspendModal('r1'));
    await page.locator('#residentSuspendResume').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    expect(await page.evaluate(() => window.__remoteCalls[1].status)).toBeNull();
    await expect(page.locator('#residentsGrid > div', { hasText: 'أحمد علي' }).locator('[data-action="quickPayResident"]')).toHaveCount(1);
});

test('the review month must come after the start month', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    const since = await page.inputValue('#residentSuspendSince');
    await page.evaluate(v => { document.getElementById('residentSuspendReview').removeAttribute('required'); document.getElementById('residentSuspendReview').value = v; }, since);
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(0);
});
