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
    await expect(page.locator('[data-action="quickPayResident"]')).toHaveCount(0);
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
    await expect(page.locator('[data-action="quickPayResident"]')).toHaveCount(0);
    await page.evaluate(() => openApartmentSheet('r1'));
    await expect(page.locator('#apartmentSheetBody')).not.toContainText('خلاف على المصاريف');
    await page.evaluate(() => closeModal('apartmentSheet'));
});

test('the review month must come after the start month', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => openResidentSuspendModal('r1'));
    const since = await page.inputValue('#residentSuspendSince');
    await page.evaluate(v => { document.getElementById('residentSuspendReview').removeAttribute('required'); document.getElementById('residentSuspendReview').value = v; }, since);
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(0);
});

// A payment inside the suspension period would be left without a month to count toward. The save
// warns with the months and amounts and asks; declining keeps everything as it was, accepting saves
// without moving any money.
test('suspending over months that hold a payment or a settlement asks first and never moves money', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => {
        const year = appNow().getFullYear();
        window.__confirms = [];
        window.__confirmAnswer = false;
        window.confirm = text => { window.__confirms.push(String(text)); return window.__confirmAnswer; };
        state.income = [{ id: 'p1', residentId: 'r1', month: `${monthsNames[1]} ${year}`, amount: 200, purposeCode: 'subscription', date: `${year}-02-03T10:00:00.000Z` }];
        state.adjustments = [{ id: 's1', residentId: 'r1', effectiveMonth: `${year}-03-01`, kind: 'settlement', amount: 150, reason: 'اتفاق' }];
        window.__before = JSON.stringify({ income: state.income, adjustments: state.adjustments });
    });
    const open = async () => {
        await page.evaluate(() => openResidentSuspendModal('r1'));
        await page.selectOption('#residentSuspendReason', 'vacant');
        const year = await page.evaluate(() => appNow().getFullYear());
        await setArDate(page, '#residentSuspendSince', `${year}-02`);
        await setArDate(page, '#residentSuspendReview', `${year + 1}-01`);
        await page.locator('#residentSuspendForm button[type="submit"]').click();
    };
    await open();
    const asked = await page.evaluate(() => window.__confirms);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('فبراير');
    expect(asked[0]).toContain('مارس');
    expect(asked[0]).toContain('دفعة');
    expect(asked[0]).toContain('تسوية');
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(0);
    await expect(page.locator('#residentSuspendModal')).toBeVisible();

    await page.evaluate(() => { window.__confirmAnswer = true; });
    await page.locator('#residentSuspendForm button[type="submit"]').click();
    await expect(page.locator('#residentSuspendModal')).toBeHidden();
    expect(await page.evaluate(() => window.__remoteCalls.length)).toBe(1);
    expect(await page.evaluate(() => JSON.stringify({ income: state.income, adjustments: state.adjustments }))).toBe(await page.evaluate(() => window.__before));

    // A period with nothing inside it saves without any question.
    await page.evaluate(() => { window.__confirms = []; state.income = []; state.adjustments = []; });
    await open();
    expect(await page.evaluate(() => window.__confirms.length)).toBe(0);
});

test('the suspend warning counts the records past the eighth in correct Arabic', async ({ page }) => {
    await seed(page);
    const lines = await page.evaluate(() => {
        const next = { sinceMonth: '2026-01-01', reviewMonth: '2026-12-01' };
        const make = count => Array.from({ length: count }, (_, index) => ({ key: '2026-0' + (1 + (index % 9)) + '-01', what: 'دفعة', amount: 100 }));
        return [9, 10, 11].map(count => suspendPeriodWarningText(make(count), next).split('\n').find(line => line.startsWith('• و')));
    });
    expect(lines[0]).toBe('• وسجل آخر');
    expect(lines[1]).toBe('• وسجلان آخران');
    expect(lines[2]).toMatch(/^• و[٣3] سجلات أخرى$/);
});
