const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// شاشة تحدي الدخول بتظهر لما الحساب مفعّل عليه العامل والجلسة مش متحققة.
// بنحقن حالة الحساب من غير أي اتصال حقيقي: كل الرموز وهمية والردود ثابتة.
const STATUS = { enabled: true, pending: false, required: false, session_verified: false, backup_codes_left: 3 };

async function openGate(page) {
    // الرد محقون على مستوى الشبكة، فكشف وجود الميزة بيلاقيها موجودة من أول نداء
    // (الدالة بتكاش النتيجة السلبية، فالحقن بعد التحميل مش كفاية).
    await page.route('**/rest/v1/rpc/manager_mfa_status', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUS) }));
    await page.route('**/rest/v1/rpc/manager_mfa_verify', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, method: 'totp', enabled: true, backup_codes_left: 3 }) }));
    await loadShell(page);
    await page.waitForFunction(() => Boolean(window.manzilMfa) && typeof window.manzilMfa.require === 'function');
    await page.evaluate(() => { window.manzilMfa.require(); });
    await expect(page.locator('#mfaGate')).toBeVisible();
}

test('زر الرمز الاحتياطي بيبدّل الوضع ويوصف الوجهة في الاتجاهين', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openGate(page);

    const backupBtn = page.locator('#mfaGateBackup');
    const hint = page.locator('#mfaGateHint');
    const input = page.locator('#mfaGateInput');

    // الحالة الأولى: وضع رمز التطبيق — الزر بيوصف الوجهة التانية.
    await expect(backupBtn).toHaveText('استخدم رمز احتياطي');
    await expect(input).toHaveAttribute('maxlength', '13');
    await expect(hint).toContainText('٦ أرقام');

    // اتجاه أول: تطبيق ← احتياطي.
    await backupBtn.click();
    await expect(backupBtn).toHaveText('استخدم رمز التطبيق');
    await expect(input).toHaveAttribute('maxlength', '11');
    await expect(hint).toContainText('الرموز الاحتياطية');
    await expect(input).toHaveClass(/tracking-\[0\.2em\]/);
    await page.screenshot({ path: 'test-results/mfa-gate-backup-mode.png', fullPage: false });

    // اتجاه تاني: احتياطي ← تطبيق.
    await backupBtn.click();
    await expect(backupBtn).toHaveText('استخدم رمز احتياطي');
    await expect(input).toHaveAttribute('maxlength', '13');
    await expect(hint).toContainText('٦ أرقام');
    await expect(input).toHaveClass(/tracking-\[0\.4em\]/);
    await page.screenshot({ path: 'test-results/mfa-gate-app-mode.png', fullPage: false });
});

test('التحقق بيتبع الوضع الحالي بعد الرجوع لوضع رمز التطبيق', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openGate(page);

    const backupBtn = page.locator('#mfaGateBackup');
    const input = page.locator('#mfaGateInput');
    const errorNode = page.locator('#mfaGateError');

    // رمز احتياطي في وضع رمز التطبيق: رسالة الستة أرقام، من غير أي نداء للسيرفر.
    await backupBtn.click();
    await backupBtn.click();
    await input.fill('ABCDE-12345');
    await page.locator('#mfaGateSubmit').click();
    await expect(errorNode).toHaveText('اكتب ٦ أرقام.');

    // والوضع الاحتياطي بيقبل شكل الرمز الاحتياطي ويروح للسيرفر (المحقون هنا).
    await backupBtn.click();
    await input.fill('ABCDE-12345');
    await expect(errorNode).toHaveText('');
});
