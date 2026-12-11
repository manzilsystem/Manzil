const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
// سطح المكتب بيفتح على الشريط الجانبي من غير شبكة أقسام؛ الموبايل لسه بيستخدم الشبكة.
async function openSection(page, tab) {
    const card = page.locator(`#settings-tab-${tab}`);
    if (await card.isVisible()) {
        await card.click();
        return;
    }
    await page.locator(`.settings-nav-item[data-settings-nav="${tab}"]`).click();
}


async function openSettings(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openSettingsModal === 'function' && typeof window.openModal === 'function');
    // Keep saves offline: any RPC that validation lets through fails fast.
    await page.route('**/rest/v1/rpc/**', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"offline e2e"}' }));
    await page.evaluate(() => {
        window.callBackupConsole = async () => ({ backups: [], restoreRequests: [], backupRequests: [] });
        window.currentUserRole = 'manager';
        // أساس ثابت: اسم عمارة ومدينة وتوزيع محفوظ، علشان كل اختبار يختبر القاعدة اللي هو بيعنيه
        // بس، ما يتوقفش على قاعدة تانية (الاسم والأدوار والشقق بقت إجبارية).
        state.buildingName = 'برج الاختبار';
        state.buildingCity = 'طنطا';
        state.buildingLatitude = 30.71524;
        state.buildingLongitude = 31.2592;
        state.floorCount = 3;
        state.apartmentsPerFloor = 2;
        state.residents = [];
        // Baseline: cash only, so each test enables exactly the method it checks.
        state.paymentSettings = normalizePaymentSettings({
            cash: { enabled: true },
            wallet: { enabled: false },
            instapay: { enabled: false },
            bank_transfer: { enabled: false }
        });
        window.openSettingsModal();
    });
    await expect(page.locator('#settingsModal')).toBeVisible();
}

test('invalid subscription due day marks the field, opens its tab, and focuses it', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'subscriptions');
    await page.locator('#settingsSubscriptionDueDay').fill('40');
    await page.locator('#settingsSaveButton').click();

    const field = page.locator('#settingsSubscriptionDueDay');
    await expect(field).toHaveClass(/is-field-error/);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toBeFocused();
    await expect(page.locator('#settings-panel-subscriptions')).toBeVisible();
    await expect(page.locator('#toastContainer')).toContainText('يوم الاستحقاق يجب أن يكون');

    await field.fill('5');
    await expect(field).not.toHaveClass(/is-field-error/);
});

test('junk manager phone is rejected; Egyptian and +20 forms pass validation', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'building');
    await page.locator('#settingsManagerPhone').fill('123');
    await page.locator('#settingsSaveButton').click();

    const field = page.locator('#settingsManagerPhone');
    await expect(field).toHaveClass(/is-field-error/);
    await expect(field).toBeFocused();
    await expect(page.locator('#settings-panel-building')).toBeVisible();
    await expect(page.locator('#toastContainer')).toContainText('رقم هاتف المدير غير صحيح');

    // عدّاد نداءات الخادم أثبت من التوست: التوست المتكرر بيتكتم لو ظهر قبل كده بثلاث ثواني،
    // فالاعتماد عليه كان بيخلي الاختبار يعتمد على سرعة التشغيل.
    let rpcCalls = 0;
    page.on('request', request => { if (request.url().includes('/rest/v1/rpc/')) rpcCalls += 1; });
    for (const valid of ['01012345678', '+201012345678', '+44 7911 123456']) {
        await field.fill(valid);
        await expect(field).not.toHaveClass(/is-field-error/);
        const before = rpcCalls;
        await page.locator('#settingsSaveButton').click();
        // الفحص عدّى ووصل الحفظ للخادم (اللي بيرد بخطأ في الاختبار)، يعني الرقم مامنعش الحفظ.
        await expect.poll(() => rpcCalls).toBeGreaterThan(before);
        await expect(field).not.toHaveClass(/is-field-error/);
    }
});

// الموبايل بيفتح أقسام الإعدادات مطوية، فبنفتحها زي ما المستخدم بيعمل لما يدوس على العنوان.
async function unfoldFoldedSections(page) {
    await page.evaluate(() => {
        document.querySelectorAll('#settingsModal .is-folded').forEach(block => {
            block.classList.remove('is-folded');
            const head = block.querySelector('[aria-expanded]');
            if (head) head.setAttribute('aria-expanded', 'true');
        });
    });
}

function paymentCard(page, fieldId) {
    return page.locator('.settings-payment-card', { has: page.locator('#' + fieldId) });
}

async function unfoldCard(card) {
    if ((await card.getAttribute('class') || '').includes('is-folded')) {
        await card.locator('.settings-method-head').click();
        await expect(card).not.toHaveClass(/is-folded/);
    }
}

test('enabling wallet without its number is blocked with a clear message', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'payments');
    await unfoldCard(paymentCard(page, 'settingsPaymentWalletEnabled'));
    const walletToggle = page.locator('#settingsPaymentWalletEnabled');
    if (!(await walletToggle.isChecked())) await walletToggle.check();
    await page.locator('#settingsWalletNumber').fill('');
    await page.locator('#settingsSaveButton').click();

    const field = page.locator('#settingsWalletNumber');
    await expect(field).toHaveClass(/is-field-error/);
    await expect(field).toBeFocused();
    await expect(page.locator('#settings-panel-payments')).toBeVisible();
    await expect(page.locator('#toastContainer')).toContainText('أدخل رقم المحفظة الإلكترونية أو أوقفها');
});

test('enabling bank transfer without account or IBAN is blocked', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'payments');
    await unfoldCard(paymentCard(page, 'settingsPaymentBankEnabled'));
    const bankToggle = page.locator('#settingsPaymentBankEnabled');
    if (!(await bankToggle.isChecked())) await bankToggle.check();
    await page.locator('#settingsBankAccountNumber').fill('');
    await page.locator('#settingsBankIban').fill('');
    await page.locator('#settingsSaveButton').click();

    await expect(page.locator('#settingsBankAccountNumber')).toHaveClass(/is-field-error/);
    await expect(page.locator('#toastContainer')).toContainText('رقم الحساب أو رقم IBAN');

    await page.locator('#settingsBankIban').fill('EG380019000500000000263180002');
    await page.locator('#settingsSaveButton').click();
    await expect(page.locator('#toastContainer')).toContainText('تعذر حفظ إعدادات الأدوار والشقق');
    await expect(page.locator('#settingsBankAccountNumber')).not.toHaveClass(/is-field-error/);
});

test('mobile: a flagged field inside a folded card unfolds it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'accordion folds on phones only');
    await openSettings(page);

    await openSection(page, 'payments');
    const walletCard = paymentCard(page, 'settingsPaymentWalletEnabled');
    await expect(walletCard).toHaveClass(/is-folded/);

    await unfoldCard(walletCard);
    const walletToggle = page.locator('#settingsPaymentWalletEnabled');
    if (!(await walletToggle.isChecked())) await walletToggle.check();
    await page.locator('#settingsWalletNumber').fill('');
    await walletCard.locator('.settings-method-head').click();
    await expect(walletCard).toHaveClass(/is-folded/, 'card folds again before saving');
    await page.locator('#settingsSaveButton').click();

    await expect(walletCard).not.toHaveClass(/is-folded/, 'error opens the folded wallet card');
    await expect(page.locator('#settingsWalletNumber')).toHaveClass(/is-field-error/);
    await expect(page.locator('#settingsWalletNumber')).toBeFocused();
});

test('an empty building name is blocked, and the message sits under the field until it is fixed', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'building');
    await page.locator('#settingsBuildingName').fill('');
    await page.locator('#settingsSaveButton').click();

    const field = page.locator('#settingsBuildingName');
    await expect(field).toHaveClass(/is-field-error/);
    await expect(field).toBeFocused();
    const note = page.locator('#settingsBuildingName-error');
    await expect(note).toBeVisible();
    await expect(note).toContainText('اكتب اسم العمارة');
    expect(await field.getAttribute('aria-describedby')).toContain('settingsBuildingName-error');
    await expect(page.locator('#toastContainer')).toContainText('اكتب اسم العمارة');

    // still one letter short: the message stays
    await field.fill('ب');
    await expect(note).toBeVisible();
    await field.fill('برج الاختبار');
    await expect(page.locator('#settingsBuildingName-error')).toHaveCount(0);
    await expect(field).not.toHaveClass(/is-field-error/);
});

test('letters never land in a numeric settings field, and the note says what to type', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'building');
    await unfoldFoldedSections(page);
    const field = page.locator('#settingsDefaultSub');
    await field.fill('500');
    await field.press('End');
    await field.pressSequentially('abc');

    await expect(field).toHaveValue('500', 'the letters are refused instead of wiping the amount');
    await expect(page.locator('#settingsDefaultSub-error')).toContainText('أرقام بس');
    await field.pressSequentially('0');
    await expect(page.locator('#settingsDefaultSub-error')).toHaveCount(0);
});

test('an empty subscription shows the saves-as-zero line next to the field', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'building');
    await unfoldFoldedSections(page);
    await page.locator('#settingsDefaultSub').fill('');
    const hint = page.locator('#settingsDefaultSub-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('هيتحفظ صفر');
    await page.locator('#settingsDefaultSub').fill('500');
    await expect(hint).toHaveCount(0);
});

test('a negative starting balance is refused with a message that says what to type', async ({ page }) => {
    await openSettings(page);

    await openSection(page, 'building');
    await unfoldFoldedSections(page);
    // الحالة اللي بتوصل من بيانات قديمة أو نسخة مستعادة: الخانة فيها مبلغ سالب.
    await page.evaluate(() => { state.startingBalance = -500; window.openSettingsModal(); });
    await openSection(page, 'building');
    await unfoldFoldedSections(page);
    await expect(page.locator('#settingsStartingBalance')).toHaveValue('-500');
    await page.locator('#settingsSaveButton').click();

    await expect(page.locator('#settingsStartingBalance')).toHaveClass(/is-field-error/);
    await expect(page.locator('#settingsStartingBalance-error')).toContainText('بالسالب');
    await expect(page.locator('#toastContainer')).toContainText('بالسالب');

    // ومحاولة كتابة السالب بنفسها بتترفض برسالة، مش بتتشال وتسيب الخانة على حالها.
    const field = page.locator('#settingsStartingBalance');
    await field.fill('500');
    await field.press('End');
    await field.pressSequentially('-');
    await expect(field).toHaveValue('500');
    await expect(page.locator('#settingsStartingBalance-error')).toContainText('أرقام بس');
});
