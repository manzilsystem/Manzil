const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// بلاغ حقيقي (ديسمبر ٢٠٢٦): بعد ريفريش كامل، «تقرير الخزنة الرئيسي» كان بيفتح وقائمتي
// «من شهر» و«إلى شهر» فاضية ورسالة «الفترة غير صحيحة: اختر شهر البداية والنهاية»، وفضلوا
// فاضيين حتى بعد تغيير الفترة السريعة. السبب إن موديولات التقارير بقت تتحمّل عند الطلب
// بعد ما populateSelects بيدور، فالقوائم اللي بيعمّلها موديول reports-extended فضلت فاضية.
// التست بيمشي بنفس الترتيب الحقيقي: بيانات وrenderAll الأول، وبعد كده تحميل التقارير.
test('report month filters fill themselves when the reports load after the data', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [{ id: 'p1', residentId: 'r1', month: 'يناير 2024', amount: 150, paymentMethod: 'cash', date: '2024-01-05' }];
        state.expenses = [];
        state.adjustments = [];
        renderAll();
    });
    // فتح تاب التقارير هو اللي بيجيب الموديولات، زي ما بيحصل للمستخدم بعد الريفريش.
    await page.evaluate(() => switchTab('reports'));
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30_000 });

    for (const id of ['#cashFlowFrom', '#cashFlowTo', '#apartmentsReportFrom', '#apartmentsReportTo']) {
        await expect(page.locator(`${id} option`), id).not.toHaveCount(0);
    }

    await page.locator('[data-report-nav="cashflow"]').click();
    const preview = page.locator('#cashFlowPreview');
    await expect(preview).toContainText('تقرير الخزنة الرئيسي');
    await expect(preview).not.toContainText('الفترة غير صحيحة');
    // الفترة الافتراضية آخر ٦ أشهر: لازم يكون فيها الشهر الحالي في الطرفين.
    await expect(page.locator('#cashFlowTo')).not.toHaveValue('');
});
