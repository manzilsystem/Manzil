const { test, expect } = require('@playwright/test');
const { loadShell, loadReports } = require('./helpers');

// الزيارة الأولى بتحمّل الـshell، وبعدها التطبيق لازم يفتح أوفلاين من الكاش.
// ده بيكشف أي سكربت أساسي ناقص من APP_SHELL أو أي رابط بينده من غير نفس توكن الإصدار
// اللي الـservice worker مخزّنه بيه.

test.use({ viewport: { width: 1440, height: 1000 } });

const SHOT_DIR = 'test-results/offline-shell';

test('the app boots offline from the shell after the first visit', async ({ page, context }) => {
    require('node:fs').mkdirSync(SHOT_DIR, { recursive: true });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    // نستنى الـshell يتخزّن كله قبل ما نفصل النت.
    await page.evaluate(() => navigator.serviceWorker.ready);
    // التقارير بقت تتحمّل عند الطلب: بنحمّلها في الزيارة الأولى زي ما المستخدم بيفتح التاب،
    // عشان ملفاتها تتخزّن في الـshell قبل ما نفصل النت.
    await page.evaluate(() => (typeof manzilLoadReports === 'function' ? manzilLoadReports() : true));
    await page.waitForFunction(() => typeof window.manzilReportsReady === 'function' && window.manzilReportsReady(), undefined, { timeout: 20_000 });
    await page.waitForTimeout(1000);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.renderAll === 'function' && typeof window.switchTab === 'function', undefined, { timeout: 20_000 });

    await loadReports(page);
    // كل الأساسيات موجودة أوفلاين، مش بس الملفات اللي حصلها حظ.
    const ready = await page.evaluate(() => ({
        supabase: typeof supabaseClient,
        buildingId: (() => { try { return typeof activeBuildingId; } catch (e) { return 'missing'; } })(),
        state: typeof state,
        sheet: typeof renderSheetTable,
        chart: typeof createChartContainer
    }));
    expect(ready).toEqual({ supabase: 'object', buildingId: 'object', state: 'object', sheet: 'function', chart: 'function' });

    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' }];
        state.expenses = [];
        renderAll();
    });
    await expect(page.locator('#tab-dashboard')).toBeVisible();
    await page.evaluate(() => switchTab('reports'));
    await expect(page.locator('#tab-reports')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/offline-boot.png`, fullPage: false });
});
