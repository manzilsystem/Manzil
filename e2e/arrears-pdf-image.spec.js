const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// المتأخرات كانت بتتطبع بس. دلوقتي ليها PDF وصورة من نفس الورقة، ومفيش ملف بيتنزل من غير متأخرات.
async function seed(page, withArrears) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate((withArrears) => {
        window.currentUserRole = 'manager';
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        // الشقق من أول الشهر الحالي: شهر واحد مستحق بس، فمفيش متأخرات قديمة تشوّش الحالة الفاضية.
        const now = new Date();
        const created = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const month = getCurrentMonth();
        state.residents = [
            { id: 'r1', name: 'سعيد علي', apartmentNumber: '5', monthlyAmount: 500, createdAt: created },
            { id: 'r2', name: 'منى حسن', apartmentNumber: '7', monthlyAmount: 500, createdAt: created }
        ];
        state.income = withArrears
            ? [{ id: 'i1', residentId: 'r1', month, amount: 500, paymentMethod: 'cash' }]
            : ['r1', 'r2'].map((residentId, index) => ({
                id: 'i' + index, residentId, month, amount: 500, paymentMethod: 'cash'
            }));
        state.expenses = [];
        state.adjustments = [];
        renderAll();
    }, withArrears);
}

test('arrears report exports a paper sheet and an image button, and refuses an empty export', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, true);
    const out = await page.evaluate(() => {
        switchTab('reports');
        switchReportTab('arrears');
        renderArrearsReport();
        const report = buildArrearsReport(getArrearsReportFilters());
        const html = renderArrearsPdfHtml(report);
        const pdfButton = document.getElementById('arrearsPdfBtn');
        return {
            total: report.totalDebt,
            html,
            hasPdfButton: !!pdfButton,
            pdfEnabled: pdfButton ? !pdfButton.disabled : false,
            hasImageButton: !!document.getElementById('arrearsPdfBtnImage')
        };
    });
    expect(out.hasPdfButton).toBe(true);
    expect(out.hasImageButton).toBe(true);
    expect(out.pdfEnabled).toBe(true);
    expect(out.total).toBeGreaterThan(0);
    // ورقة، مش معاينة: ترويسة وعنوان ونفس الأرقام. القاعدة: الورق أرقام عربية-هندية زي الشاشة،
    // والفاصل بيتحوّل لـ«,» عند الطباعة. أرقام الشقق بس هي اللي تفضل لاتينية على الورق.
    expect(out.html).toContain('تقرير المتأخرات');
    expect(out.html).toContain('عمارة النور');
    expect(out.html).toContain('إجمالي المتأخرات');
    expect(out.html).toMatch(/[٠-٩]/);
    expect(out.html).not.toMatch(/[0-9][0-9,.]*\s*ج\.م/);
});

test('no arrears means no file: CSV and Excel both refuse with the same message', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, false);
    const downloads = [];
    page.on('download', download => downloads.push(download.suggestedFilename()));
    const out = await page.evaluate(() => {
        switchTab('reports');
        switchReportTab('arrears');
        renderArrearsReport();
        const report = buildArrearsReport(getArrearsReportFilters());
        const pdfButton = document.getElementById('arrearsPdfBtn');
        const toasts = [];
        if (typeof toast === 'function') {
            const original = toast;
            window.toast = (message, tone) => { toasts.push({ message, tone }); return original(message, tone); };
        }
        exportArrearsCSV();
        exportArrearsExcel();
        return {
            total: report.totalDebt,
            pdfDisabled: pdfButton ? pdfButton.disabled : null,
            toasts
        };
    });
    expect(out.total).toBe(0);
    expect(out.pdfDisabled).toBe(true);
    const messages = out.toasts.map(item => item.message);
    expect(messages.filter(message => message === 'لا توجد متأخرات للتصدير').length).toBe(2);
    await page.waitForTimeout(1200);
    expect(downloads).toEqual([]);
});

// تقرير طويل: ٨ شقق × ٣٨ شهر. آخر صفحة كانت بتطلع فاضية (فوتر + شرطة هيدر مقطوعة) قبل القطع.
test('a long arrears report ends on a content page, not a blank one', async ({ page }) => {
    test.setTimeout(180_000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    const out = await page.evaluate(async () => {
        window.currentUserRole = 'manager';
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const start = new Date(2023, 9, 1);
        state.residents = Array.from({ length: 8 }, (_, i) => ({
            id: 'r' + i, name: 'مالك ' + (i + 1), apartmentNumber: String(i + 1), monthlyAmount: 500, createdAt: start.toISOString()
        }));
        state.income = []; state.expenses = []; state.adjustments = [];
        renderAll();
        switchTab('reports'); switchReportTab('arrears'); renderArrearsReport();
        const report = buildArrearsReport(getArrearsReportFilters());
        const html = renderArrearsPdfHtml(report);
        await ensurePdfLibrary();
        await loadReportPdfFonts();
        const root = document.createElement('section');
        root.dir = 'rtl'; root.lang = 'ar';
        applyReportExportSheet(root, html);
        root.innerHTML = html;
        mountReportExportRoot(root);
        const blob = await renderReportRootToPdfBlob(root, 'arrears-long.pdf');
        removeReportExportRoot(root);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        return { total: report.totalDebt, months: report.overdueMonths, data: btoa(binary), gluedCurrency: html.includes('\u00a0ج.م') };
    });
    expect(out.months).toBeGreaterThanOrEqual(38);
    expect(out.gluedCurrency).toBe(true);
    const fs = require('node:fs');
    const { execFileSync } = require('node:child_process');
    const file = '/tmp/arrears-long.pdf';
    fs.writeFileSync(file, Buffer.from(out.data, 'base64'));
    const info = execFileSync('pdfinfo', [file]).toString();
    const pages = Number((info.match(/Pages:\s+(\d+)/) || [])[1] || 0);
    expect(pages).toBeGreaterThan(1);
    const lastText = execFileSync('pdftotext', ['-f', String(pages), '-l', String(pages), file, '-']).toString().trim();
    // صفحة فاضية نصّها = الفوتر بس؛ صفحة محتوى فيها أرقام الجدول.
    expect(lastText.replace(/\s+/g, ' ')).not.toMatch(/^صفحة \d+ من \d+ · .*$/);
});
