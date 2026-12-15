const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// ٣ تقارير PDF مش بتتبني من مجموعة بيانات الـcollector (محتاجة توليد/تحديد)، فبنقيس محتواها هنا:
// كل واحد بيولّد التقرير على بيانات حقيقية ويصدّر الـPDF ويعدّ الأرقام العربي-هندية فيه.
// القاعدة (٢٠٢٦-١٢-١٥): الـPDF كله لاتيني، والشاشة عربي-هندي.

async function boot(page) {
    await freezeClock(page);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.defaultSubscription = 150;
        window.ensurePdfLibrary = async () => {};
        window.loadReportPdfFonts = async () => {};
        window.__pdfHtml = '';
        const origRoot = window.renderReportRootToPdfBlob;
        window.renderReportRootToPdfBlob = async (root) => { if (root) window.__pdfHtml = root.innerHTML; return null; };
        const origDownload = window.downloadStatementPdf;
        window.downloadStatementPdf = function (html) { window.__pdfHtml = html; return Promise.resolve(); };
        window.__restorePdf = () => { window.renderReportRootToPdfBlob = origRoot; window.downloadStatementPdf = origDownload; };
    });
}

const seed = async page => page.evaluate(() => {
    const now = new Date(); const labels = []; const keys = [];
    for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        labels.push(monthsNames[d.getMonth()] + ' ' + d.getFullYear());
        keys.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-05');
    }
    state.residents = ['أحمد سمير', 'سعيد علي'].map((n, i) => ({
        id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10,
        phone: '01012345' + (100 + i), role: 'owner', ownerName: n,
        createdAt: new Date(now.getFullYear() - 1, 0, 1).toISOString()
    }));
    state.income = []; let k = 0;
    state.residents.forEach((r, i) => labels.forEach((m, j) => {
        if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10, date: keys[j], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
    }));
    state.expenses = labels.map((m, j) => ({ id: 'e' + j, month: m, title: 'كهرباء ' + j, amount: 120 + j * 10, category: 'كهرباء', date: keys[j], cashAccountCode: 'main' }));
    state.adjustments = []; state.cashTransfers = [];
    state.auditLogs = [
        { id: 'al1', action: 'إضافة ساكن', details: 'شقة 1 — أحمد سمير', date: '2026-11-01T09:15:00.000Z', actorName: 'محمد عادل' },
        { id: 'al2', action: 'تحصيل اشتراك', details: 'شقة 2 — سعيد علي — 160 ج.م', date: '2026-11-05T11:40:00.000Z', actorName: 'محمد عادل' },
        { id: 'al3', action: 'تسجيل مصروف', details: 'كهرباء — 300 ج.م', date: '2026-11-07T13:05:00.000Z', actorName: 'محمد عادل' }
    ];
    renderAll(); switchTab('reports');
    return true;
});

const measure = (page, exportFn) => page.evaluate(async (name) => {
    window.__pdfHtml = '';
    const t0 = Date.now();
    await Promise.race([window[name](), new Promise(r => setTimeout(r, 20000))]);
    const html = window.__pdfHtml || '';
    return { ms: Date.now() - t0, chars: html.length, arabic: (html.match(/[\u0660-\u0669]/g) || []).length, head: html.replace(/\s+/g, ' ').slice(0, 120) };
}, exportFn);

test('كشوف حسابات الملاك: PDF بمحتوى حقيقي وأرقام لاتينية', async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page); await seed(page);
    await page.evaluate(async () => { await window.generateOwnerStatementsReport(); await new Promise(r => setTimeout(r, 300)); });
    const out = await measure(page, 'exportOwnerStatementsPdf');
    console.log('FIXTURE ownerStatements ' + JSON.stringify(out));
    expect(out.chars, 'محتوى حقيقي مش صفحة فاضية').toBeGreaterThan(2000);
    expect(out.arabic, 'أرقام لاتينية على الورق').toBe(0);
});

test('الربح التشغيلي: PDF بمحتوى حقيقي وأرقام لاتينية', async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page); await seed(page);
    await page.evaluate(async () => { if (typeof generateOperatingProfitReport === 'function') await generateOperatingProfitReport(); await new Promise(r => setTimeout(r, 300)); });
    const out = await measure(page, 'exportOperatingProfitPdf');
    console.log('FIXTURE operatingProfit ' + JSON.stringify(out));
    expect(out.chars, 'محتوى حقيقي مش صفحة فاضية').toBeGreaterThan(2000);
    expect(out.arabic, 'أرقام لاتينية على الورق').toBe(0);
});

test('سجل العمليات: PDF بمحتوى حقيقي وأرقام لاتينية', async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page); await seed(page);
    await page.evaluate(() => { switchReportTab && switchReportTab('auditLog'); });
    const out = await measure(page, 'exportAuditLogPdf');
    console.log('FIXTURE auditLog ' + JSON.stringify(out));
    expect(out.chars, 'محتوى حقيقي مش صفحة فاضية').toBeGreaterThan(500);
    expect(out.arabic, 'أرقام لاتينية على الورق').toBe(0);
});
