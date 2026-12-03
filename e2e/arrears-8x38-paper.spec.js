// حالة المراجع: ٨ شقق × ٣٨ شهر بلا أي دفعات ولا إعفاءات، تصدير من #arrearsPdfBtn.
// الشيت كان بيطلع ١١ صفحة على A4 و١٦ على A5 وآخر صفحة فيهم فوتر بس.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { loadShell } = require('./helpers');

async function seed(page, paper) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    await page.evaluate((paper) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي', 'سارة فؤاد', 'ياسر كمال'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 500, createdAt: '2023-10-01T00:00:00.000Z' }));
        state.income = [];
        state.expenses = [];
        state.adjustments = [];
        renderAll();
        switchTab('reports'); switchReportTab('arrears'); renderArrearsReport();
        localStorage.setItem('manzilPrintPaper', paper);
        if (typeof setPrintPaper === 'function') setPrintPaper(paper);
    }, paper);
}

for (const paper of ['A4', 'A5']) {
    test('arrears 8x38 on ' + paper + ' ends on a content page', async ({ page }) => {
        test.setTimeout(140000);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await seed(page, paper);
        const facts = await page.evaluate(() => {
            const r = buildArrearsReport(getArrearsReportFilters());
            return { residents: r.residents.length, months: r.overdueMonths, total: r.totalDebt };
        });
        expect(facts.residents).toBe(8);
        expect(facts.months).toBe(304);
        expect(facts.total).toBe(152000);

        // نفس قياس الكود: آخر محتوى حقيقي (بلا فوتر) هو اللي بيحدد عدد الصفحات المطلوبة.
        await page.evaluate(() => {
            const original = window.paginateReportRoot;
            window.__last = null;
            window.paginateReportRoot = function (root, pagePx) {
                const count = original(root, pagePx);
                const top = root.getBoundingClientRect().top;
                let contentBottom = 0;
                root.querySelectorAll('*').forEach(function (el) {
                    if (el.hasAttribute('data-pdf-spacer')) return;
                    if (el.closest('footer')) return;
                    if (el.children.length) return;
                    const rect = el.getBoundingClientRect();
                    if (rect.height > 0 && rect.width > 0 && rect.bottom - top > contentBottom) contentBottom = rect.bottom - top;
                });
                window.__last = { count, pagePx, height: root.getBoundingClientRect().height, contentBottom };
                return count;
            };
        });

        const downloadPromise = page.waitForEvent('download', { timeout: 120000 });
        await page.evaluate(() => { document.getElementById('arrearsPdfBtn').click(); });
        const download = await downloadPromise;
        const file = '/tmp/reviewer-arrears-' + paper + '.pdf';
        fs.copyFileSync(await download.path(), file);

        const bytes = fs.readFileSync(file).toString('latin1');
        const pdfPages = (bytes.match(/\/Type\s*\/Page[^s]/g) || []).length;
        const m = await page.evaluate(() => window.__last);
        const needed = Math.max(1, Math.ceil(m.contentBottom / m.pagePx));
        console.log('REVIEWER', paper, JSON.stringify({ pdfPages, needed, count: m.count, height: Math.round(m.height), contentBottom: Math.round(m.contentBottom), pagePx: Math.round(m.pagePx) }));

        // آخر صفحة لازم يكون فيها محتوى (صف جدول أو سطر الملاحظة)، مش فوتر لوحده.
        // الـPDF صور مش نص، فالقياس على البكسلات: أي حبر فوق شريط الفوتر.
        const prefix = '/tmp/reviewer-last-' + paper;
        execFileSync('pdftoppm', ['-r', '60', '-png', '-singlefile', '-f', String(pdfPages), '-l', String(pdfPages), file, prefix]);
        const ink = Number(execFileSync('python3', ['-c', [
            'import sys',
            'from PIL import Image',
            'im = Image.open(sys.argv[1]).convert("L")',
            'w, h = im.size',
            'px = im.load()',
            'print(sum(1 for y in range(int(h * 0.90)) for x in range(w) if px[x, y] < 200))'
        ].join('\n'), prefix + '.png']).toString().trim());
        console.log('LASTPAGE', paper, 'inkAboveFooter=' + ink);
        expect(pdfPages).toBe(needed);
        expect(ink).toBeGreaterThan(500);
    });
}
