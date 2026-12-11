const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// تصدير تقرير من غير معاينة كان بيسكت تمامًا: لا ملف ولا رسالة. المدير يدوس «تصدير»
// ومش عارف حصل إيه. التست ده بيمنع رجوع السكوت، وبيتأكد إن مؤشر «جارٍ تحضير الملف…»
// مش بيتشغّل في الحالة دي (مفيش ملف بيتحضّر أصلاً).
async function seed(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        state.residents = [{ id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [{ id: 'i1', residentId: 'r0', month: 'يناير 2024', amount: 150, paymentMethod: 'cash' }];
        state.expenses = [{ id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
        state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
}

async function setRange(page, from, to, fromId, toId) {
    await page.evaluate(([from, to, fromId, toId]) => {
        document.getElementById(fromId).value = from;
        document.getElementById(toId).value = to;
    }, [from, to, fromId, toId]);
}

test('exporting a report with no preview says so instead of doing nothing', async ({ page }) => {
    await seed(page);
    await setRange(page, 'مايو 2023', 'مايو 2023', 'expensesReportFrom', 'expensesReportTo');
    await page.evaluate(() => { generateExpensesReport(); window.__blobs = []; const co = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__blobs.push(b && b.type); return co(b); }; });

    for (const fn of ['exportExpensesReportPdf', 'exportExpensesReportCsv', 'exportExpensesReportExcel']) {
        // نفس الرسالة مرتين في أقل من ٣ ثواني بتتدمج (منع تكرار مقصود)، فبنفضّي السجل بين الحالات.
        await page.evaluate(async name => {
            if (typeof recentToasts !== 'undefined' && recentToasts.clear) recentToasts.clear();
            const host = document.getElementById('toastContainer');
            if (host) host.innerHTML = '';
            window.__blobs = [];
            const fnRef = eval(name);
            if (typeof fnRef === 'function') await fnRef();
        }, fn);
        await expect(page.locator('#toastContainer .toast', { hasText: 'مفيش معاينة جاهزة لتصدير تقرير المصروفات' })).toHaveCount(1);
        const state = await page.evaluate(() => ({
            blobs: window.__blobs.length,
            pendingToast: !!document.getElementById('reportExportPendingToast'),
            pendingText: document.body.innerText.includes('جارٍ تحضير الملف')
        }));
        expect(state.blobs, fn + ' produced a file with no preview').toBe(0);
        expect(state.pendingToast, fn + ' left the export pending toast running').toBe(false);
        expect(state.pendingText, fn + ' showed the pending indicator').toBe(false);
    }
});

test('with a real preview the same export stays silent and produces a file', async ({ page }) => {
    await seed(page);
    await setRange(page, 'يناير 2024', 'يناير 2024', 'expensesReportFrom', 'expensesReportTo');
    await page.evaluate(() => {
        generateExpensesReport();
        window.__blobs = [];
        const co = URL.createObjectURL.bind(URL);
        URL.createObjectURL = b => { window.__blobs.push(b && b.type); return co(b); };
    });
    await page.evaluate(() => exportExpensesReportPdf());
    await page.waitForFunction(() => window.__blobs.some(t => t === 'application/pdf'), null, { timeout: 60000 });
    const emptyNotice = await page.evaluate(() => document.body.innerText.includes('مفيش معاينة جاهزة لتصدير'));
    expect(emptyNotice).toBe(false);
});
