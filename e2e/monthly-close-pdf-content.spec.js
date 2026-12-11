const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');

// «مراجعة الإقفال الشهري» بتصدّر ورقة PDF. الفحص القديم كان بيتأكد من حجم الملف والبادئة %PDF بس،
// فمرّر ورقة فاضية فيها سطر التذييل بس (صورة واحدة 2328×72). التست ده بيقرا الـPDF نفسه: لازم يكون
// فيه صورة بمحتوى حقيقي أطول من شريط التذييل، مش تذييل بس.
const REPORT = {
    month: 'مارس 2024',
    time_zone: 'Africa/Cairo',
    reconciled: true,
    totals: { opening_balance: 1000, income: 2400, expenses: 1200, net_movement: 1200, transfers_in: 0, transfers_out: 0, closing_balance: 2200 },
    accounts: {
        main: { opening_balance: 800, income: 2000, expenses: 900, transfers_in: 0, transfers_out: 100, net_movement: 1000, closing_balance: 1800 },
        development: { opening_balance: 200, income: 400, expenses: 300, transfers_in: 100, transfers_out: 0, net_movement: 200, closing_balance: 400 },
        emergency: { opening_balance: 0, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 0 }
    }
};

test('the monthly close PDF carries the report body, not just the footer strip', async ({ page }, testInfo) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderMonthlyClosePreview === 'function');
    await page.evaluate(report => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        activeBuildingId = 'b1';
        monthlyCloseLastReport = { data: report, buildingId: 'b1', monthKey: '2024-03-01' };
        // زي الشاشة الحقيقية: المعاينة والرسم البياني موجودين على الصفحة وقت التصدير.
        document.getElementById('monthlyClosePreview').innerHTML = renderMonthlyClosePreview(report);
        if (typeof drawMonthlyCloseChart === 'function') drawMonthlyCloseChart(report);
        window.__pdfBlob = null;
        const createObjectURL = URL.createObjectURL.bind(URL);
        URL.createObjectURL = function (blob) {
            if (blob && blob.type === 'application/pdf') {
                const reader = new FileReader();
                reader.onload = function () { window.__pdfB64 = String(reader.result).split(',')[1] || ''; };
                reader.readAsDataURL(blob);
            }
            return createObjectURL(blob);
        };
    }, REPORT);

    await page.evaluate(() => exportMonthlyClosePdf());
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });

    const b64 = await page.evaluate(() => window.__pdfB64);
    const pdfPath = testInfo.outputPath('monthly-close.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));

    const listing = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
    const rows = listing.split('\n').filter(line => /^\s*\d+\s+\d+\s+image/.test(line));
    expect(rows.length, 'the PDF has no page image at all').toBeGreaterThan(0);
    const heights = rows.map(line => Number(line.trim().split(/\s+/)[3]));
    const tallest = Math.max(...heights);
    // شريط التذييل وحده ٧٢ بكسل. أي ورقة فيها جسم التقرير بتتجاوز ٥٠٠ بكسل بكتير.
    expect(tallest, 'the tallest page image is footer-sized: the sheet rendered empty').toBeGreaterThan(500);

    const text = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    const pages = Number((text.match(/^Pages:\s+(\d+)/m) || [])[1] || 0);
    expect(pages).toBeGreaterThan(0);
});
