const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// تصدير CSV ما بيسكتش: الملف بينزل والرسالة بتأكد للمستخدم إن التصدير حصل.
// البديل القديم كان بيقفل نص الرسالة حرفيًا جوّه جسم كل دالة تصدير.

// زرار الـCSV في كل تقرير بيفضل disabled لحد ما المستخدم يضغط «معاينة» جوه البلوك بتاعه،
// فكل تقرير بيعرّف معاه اسم دالة المعاينة اللي بتفعّله. apartments وcashflow بيتفعّلوا لوحدهم.
const REPORTS = [
    ['apartments', 'apartmentsPanel', null],
    ['cashflow', 'cashFlowPanel', null],
    ['ownerStatements', 'ownerStatementsPanel', 'generateOwnerStatementsReport'],
    ['paymentBehavior', 'paymentBehaviorPanel', 'generatePayerBehaviorReport'],
    ['expenseVariance', 'expenseVariancePanel', 'generateExpenseVarianceReport'],
    ['paymentMethods', 'paymentMethodsPanel', 'generatePaymentMethodsReport'],
    ['collectionCurve', 'collectionCurvePanel', 'generateCollectionCurveReport'],
    ['cashForecast', 'cashForecastPanel', 'generateCashForecastReport']
];

async function openReport(page, nav) {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.startingBalance = 1000;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 100 }] }];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-01-05' }];
        state.expenses = [{ id: 'e1', title: 'كهرباء', amount: 30, category: 'مرافق', month: 'يناير 2024', cashAccountCode: 'main', date: '2024-01-06' }];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30_000 });
    await page.evaluate(n => document.querySelector(`[data-report-nav="${n}"]`).click(), nav);
    await page.waitForTimeout(1500);
}

for (const [nav, panel, previewAction] of REPORTS) {
    test(`the ${nav} CSV export tells the user it exported`, async ({ page }) => {
        await openReport(page, nav);
        if (previewAction) {
            const previewed = await page.evaluate(({ panelId, action }) => {
                const block = document.getElementById(panelId);
                if (!block || block.classList.contains('hidden')) return 'panel hidden';
                const button = [...block.querySelectorAll(`[data-action="${action}"]`)].find(node => node.offsetParent !== null);
                if (!button) return 'no visible preview button';
                button.click();
                return 'ok';
            }, { panelId: panel, action: previewAction });
            expect(previewed, `the «معاينة» button must run for ${nav}`).toBe('ok');
            await page.waitForTimeout(2500);
        }
        // الترتيب مقصود: الرسالة بعد ما الملف ينزل، عشان ما نقولش «تم» لتصدير فشل.
        await page.evaluate(() => {
            window.__exportSteps = [];
            const originalDownload = window.downloadCsv;
            window.downloadCsv = function (...args) {
                window.__exportSteps.push('download');
                return originalDownload.apply(this, args);
            };
            const originalToast = window.toast;
            window.toast = function (...args) {
                if (String(args[0] || '').includes('تم تصدير')) window.__exportSteps.push('toast');
                return originalToast.apply(this, args);
            };
        });
        const opened = await page.evaluate((panelId) => {
            const panel = document.getElementById(panelId);
            const row = panel && panel.querySelector('.report-actions');
            const trigger = row && row.querySelector('.report-action-export');
            if (!trigger) return false;
            trigger.click();
            return true;
        }, panel);
        expect(opened, 'the export menu must open').toBe(true);
        const clicked = await page.evaluate(() => {
            const sheet = [...document.querySelectorAll('[data-report-export-sheet]')].find(node => !node.classList.contains('hidden'));
            if (!sheet) return false;
            const csv = [...sheet.querySelectorAll('.report-export-option')].find(option => /CSV/i.test(option.textContent));
            if (!csv) return false;
            csv.click();
            return true;
        });
        expect(clicked, 'the CSV option must exist for this report').toBe(true);
        const toast = page.locator('.ds-toast', { hasText: 'تم تصدير' }).first();
        await expect(toast).toBeVisible({ timeout: 10_000 });
        const steps = await page.evaluate(() => window.__exportSteps);
        expect(steps, 'the file must be downloaded before the success message').toEqual(['download', 'toast']);
    });
}
