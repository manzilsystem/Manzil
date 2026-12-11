const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { loadShell } = require('./helpers');

// سجل العمليات سجل تشغيل مش تقرير: يتصدّر CSV بنفس الصفوف المفلترة اللي على الشاشة.

async function boot(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.auditLogs = [
            { id: 'l1', date: '2026-11-01T09:15:00.000Z', action: 'تعديل ساكن', details: 'شقة ١', actorName: 'محمد عادل' },
            { id: 'l2', date: '2026-11-02T10:00:00.000Z', action: 'إضافة دفعة', details: 'شقة ٢', actorName: 'محمد عادل' },
            { id: 'l3', date: '2026-11-03T11:30:00.000Z', action: 'تعديل ساكن', details: 'شقة ٣', actorName: 'سارة' },
            { id: 'l4', date: '2026-11-04T12:45:00.000Z', action: 'حذف مصروف', details: 'كهرباء', actorName: 'محمد عادل' },
            { id: 'l5', date: '2026-11-05T13:05:00.000Z', action: 'تعديل ساكن', details: 'شقة ٥', actorName: 'محمد عادل' }
        ];
        state.residents = [];
        state.income = [];
        state.expenses = [];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
    await page.evaluate(() => switchReportTab('audit'));
}

// أزرار Excel وCSV بقت جوه قائمة «تصدير» (زي باقي التقارير اللي عندها ٣ مخرجات أو أكتر)،
// فالتصدير بيبدأ من القائمة مش من الزر المخفي.
async function clickExportOption(page, sourceId) {
    await page.locator('#auditLogPanel [data-report-export-trigger]').click();
    await page.locator('[data-export-source-id="' + sourceId + '"]').click();
}
test('سجل العمليات: التصدير بيطلع نفس الصفوف المفلترة اللي على الشاشة', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'export does not depend on the viewport');
    await boot(page);
    await page.locator('#auditLogSearch').fill('تعديل ساكن');
    await page.evaluate(() => renderAuditLog());
    const onScreen = await page.evaluate(() => document.querySelectorAll('#auditLogContainer tbody tr').length);
    expect(onScreen).toBe(3);
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        clickExportOption(page, 'auditLogCsvBtn')
    ]);
    const text = fs.readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter(Boolean);
    expect(lines[0]).toContain('الوقت');
    expect(lines.length - 1).toBe(onScreen);
    expect(lines[1]).toContain('2026-11-01 09:15');
    expect(lines[1]).toContain('تعديل ساكن');
    expect(lines[1]).toContain('محمد عادل');
    expect(lines[3]).toContain('2026-11-05');
});

test('سجل العمليات: مفيش صفوف مطابقة يعني ملف فيه الهيدر بس', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'export does not depend on the viewport');
    await boot(page);
    await page.locator('#auditLogSearch').fill('مفيش حاجة بالاسم ده');
    await page.evaluate(() => renderAuditLog());
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        clickExportOption(page, 'auditLogCsvBtn')
    ]);
    const text = fs.readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '');
    expect(text.split(/\r?\n/).filter(Boolean).length).toBe(1);
});

test('سجل العمليات: الملف بياخد كل المفلتر حتى اللي مش معروض على الشاشة', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'export does not depend on the viewport');
    await boot(page);
    await page.evaluate(() => {
        const many = [];
        for (let i = 0; i < 60; i += 1) {
            many.push({ id: 'm' + i, date: '2026-11-05T08:00:00.000Z', action: 'تعديل ساكن', details: 'شقة ' + i, actorName: 'محمد عادل' });
        }
        state.auditLogs = many;
        renderAll();
    });
    await page.evaluate(() => renderAuditLog());
    const onScreen = await page.evaluate(() => document.querySelectorAll('#auditLogContainer tbody tr').length);
    expect(onScreen).toBe(50);
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        clickExportOption(page, 'auditLogCsvBtn')
    ]);
    const text = fs.readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '');
    expect(text.split(/\r?\n/).filter(Boolean).length - 1).toBe(60);
});

test('سجل العمليات: زر «تنزيل PDF» الأساسي بينتج ملف PDF', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'pdf generation does not depend on the viewport');
    await boot(page);
    const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 120000 }),
        page.locator('#auditLogPdfBtn').click()
    ]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    const buffer = fs.readFileSync(await download.path());
    expect(buffer.slice(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(10000);
});
