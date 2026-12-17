const { test, expect } = require('@playwright/test');
const { loadShell, setArDate, arDateValue } = require('./helpers');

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

// Floor bands start closed on a phone; open the apartment's floor the way a manager would.
async function revealTile(page, name, floor) {
    const tile = page.locator('.apt-tile', { hasText: name });
    if (!(await tile.isVisible())) {
        await page.locator(`.floor-band[data-floor="${floor}"] .floor-band-head`).click();
    }
    await expect(tile).toBeVisible();
    return tile;
}

test('a suspended apartment shows as «معلّقة» with no payment or reminder action and no new dues', async ({ page }) => {
    await seed(page);
    const tile = page.locator('.apt-tile', { hasText: 'سمير حسن' });
    await expect(tile).toHaveCount(1);
    await expect(tile).toContainText('معلّقة');
    await revealTile(page, 'سمير حسن', '2');
    await tile.click();
    const sheet = page.locator('#apartmentSheetBody');
    await expect(sheet).toContainText('فاضية');
    await expect(sheet).toContainText('الشقة فاضية لحد يناير');
    // Nothing on the page records a payment any more: that lives in the collections screen.
    await expect(sheet.locator('[data-action="sendWhatsAppReminder"]')).toHaveCount(0);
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
    const since = await arDateValue(page, '#residentSuspendSince');
    await setArDate(page, '#residentSuspendReview', `${Number(since.slice(0, 4)) + 1}-01`);
    await page.fill('#residentSuspendNote', 'خلاف على المصاريف');
    if (process.env.SUSPEND_SHOTS) await page.screenshot({ path: `${process.env.SUSPEND_SHOTS}/reason-modal-${test.info().project.name}.png` });
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    const call = await page.evaluate(() => window.__remoteCalls[0]);
    expect(call.id).toBe('r1');
    expect(call.status).toMatchObject({ status: 'suspended', reason: 'dispute', note: 'خلاف على المصاريف' });
    // The reason note is shown in the apartment sheet, not on the tile.
    await page.evaluate(() => openApartmentSheet('r1'));
    await expect(page.locator('#apartmentSheetBody')).toContainText('خلاف على المصاريف');
    await page.evaluate(() => closeModal('apartmentSheet'));

    await page.evaluate(() => openResidentSuspendModal('r1'));
    await page.locator('#residentSuspendResume').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    expect(await page.evaluate(() => window.__remoteCalls[1].status)).toBeNull();
    await page.evaluate(() => openApartmentSheet('r1'));
    await expect(page.locator('#apartmentSheetBody')).not.toContainText('خلاف على المصاريف');
    await page.evaluate(() => closeModal('apartmentSheet'));
});

test('the return month can never be set before the start month', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    const since = await arDateValue(page, '#residentSuspendSince');
    // The month control itself refuses anything earlier than the start, and the save repeats the rule.
    const min = await page.locator('#residentSuspendReview').evaluate(el => el.getAttribute('min'));
    expect(min).toBe(since);
    await page.evaluate(() => { document.getElementById('residentSuspendReview').value = '2020-01'; });
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(0);
});

test('an apartment can be suspended with no return month and stays paused until it is brought back', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    await expect(page.locator('#residentSuspendModal')).toBeVisible();
    // The return month is optional now: saving with it empty keeps the flat paused with no end date.
    await page.selectOption('#residentSuspendReason', 'vacant');
    if (process.env.SUSPEND_SHOTS) await page.screenshot({ path: `${process.env.SUSPEND_SHOTS}/open-suspend-modal-${test.info().project.name}.png` });
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    const call = await page.evaluate(() => window.__remoteCalls[0]);
    expect(call.status).toMatchObject({ status: 'suspended', reason: 'vacant', reviewMonth: null });
    const result = await page.evaluate(() => {
        const flat = state.residents.find(r => r.id === 'r1');
        return {
            current: getResidentCurrentBillingState(flat),
            note: residentBillingStatusNote(flat),
            monthCharge: getSubscriptionAmountForMonth(flat, monthKeyToLabel(flat.billingStatus.sinceMonth)),
            months: getResidentBillingPeriods(flat).length
        };
    });
    expect(result.current).toBe('suspended');
    expect(result.note).toContain('معلّقة من');
    expect(result.months).toBe(1);
    // The suspended month itself costs nothing: the suspension never adds a due.
    expect(result.monthCharge).toBe(0);
});

test('the suspension warning lists every money record inside the period in the app dialog, and cancelling keeps the flat untouched', async ({ page }) => {
    await seed(page);
    const since = await page.evaluate(() => {
        const now = appNow();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    });
    // دفعة وتسوية وخصم جوّه فترة التعليق: التحذير لازم يعدّهم كلهم بمبالغهم.
    await page.evaluate(sinceKey => {
        const label = monthKeyToLabel(sinceKey);
        state.income = [{ id: 'i1', residentId: 'r1', month: label, amount: 500, purposeCode: 'subscription' }];
        state.adjustments = [
            { id: 'a1', residentId: 'r1', effectiveMonth: sinceKey, kind: 'settlement', amount: 300 },
            { id: 'a2', residentId: 'r1', effectiveMonth: sinceKey, kind: 'discount', amount: 200 }
        ];
    }, since);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    await page.selectOption('#residentSuspendReason', 'dispute');
    await page.locator('#residentSuspendForm button[type="submit"]').click();

    // النافذة المنسّقة بتاعة التطبيق، مش صندوق المتصفح.
    const dialog = page.locator('#appConfirmModal');
    await expect(dialog).toBeVisible();
    const text = await page.locator('#appConfirmMessage').innerText();
    expect(text).toContain('دفعة ٥٠٠');
    expect(text).toContain('تسوية ٣٠٠');
    expect(text).toContain('خصم ٢٠٠');
    expect(text).toContain('مفيش ترحيل تلقائي');
    // النص محافظ على أسطره (سطر لكل سجل) جوه النافذة.
    const lines = await page.locator('#appConfirmMessage').evaluate(el => el.textContent.split('\n').filter(Boolean).length);
    expect(lines).toBeGreaterThanOrEqual(5);

    // الإلغاء: مفيش تعليق اتحفظ ولا نداء بعُت.
    await page.locator('#appConfirmModal .ds-modal__close').click();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(0);
    expect(await page.evaluate(() => state.residents.find(r => r.id === 'r1').billingStatus ?? null)).toBeNull();

    // والتأكيد بيكمّل التعليق.
    await page.evaluate(() => openResidentSuspendModal('r1'));
    await page.selectOption('#residentSuspendReason', 'dispute');
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    await expect(dialog).toBeVisible();
    await page.locator('#appConfirmSubmit').click();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(1);
    expect(await page.evaluate(() => window.__remoteCalls[0].status.status)).toBe('suspended');
});
