const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadShell, openReportFilters } = require('./helpers');

// Every report the manager can print has to reach the paper. The print rules keep only the block the
// report marked, so a report that never marks one prints a sheet with the page header and nothing else.
const REPORTS = [
    { nav: 'landlord', card: '#landlordReportPrint', gen: 'generateLandlordReport()', print: 'printLandlordReport()', btn: 'reportPrintBtn' },
    { nav: 'period', card: '#periodReportCard', gen: 'generatePeriodReport()', print: 'printPeriodReport()', btn: 'periodReportPrintBtn' },
    { nav: 'cashflow', card: '#cashFlowPanel', gen: 'generateCashFlowReport()', print: 'printCashFlowReport()', btn: 'cashFlowPrintBtn' },
    { nav: 'expenses', card: '#expensesReportCard', gen: 'generateExpensesReport()', print: 'printExpensesReport()', btn: 'expensesReportPrintBtn' },
    { nav: 'adjustments', card: '#adjustmentsReportCard', gen: 'generateAdjustmentsReport()', print: 'printAdjustmentsReport()', btn: 'adjustmentsReportPrintBtn' },
    { nav: 'statement', card: '#residentStatementCard', gen: "document.getElementById('statementResidentSelect').value = 'r1'; generateResidentStatement()", print: 'printResidentStatement()', btn: 'statementPrintBtn' },
    { nav: 'arrears', card: '#arrearsPanel', gen: 'renderArrearsReport()', print: 'printArrearsReport()', btn: 'arrearsPrintBtn' },
    { nav: 'apartments', card: '#apartmentsPanel', gen: 'generateApartmentsReport()', print: 'printApartmentsReport()', btn: 'apartmentsPrintBtn' },
    { nav: 'paymentBehavior', card: '#paymentBehaviorPanel', gen: 'generatePayerBehaviorReport()', print: 'printPayerBehaviorReport()', btn: 'paymentBehaviorPrintBtn' },
    { nav: 'expenseVariance', card: '#expenseVariancePanel', gen: 'generateExpenseVarianceReport()', print: 'printExpenseVarianceReport()', btn: 'expenseVariancePrintBtn' },
    { nav: 'paymentMethods', card: '#paymentMethodsPanel', gen: 'generatePaymentMethodsReport()', print: 'printPaymentMethodsReport()', btn: 'paymentMethodsPrintBtn' },
    // كشوف الملاك: محتاجة مالك مربوط بالشقق، وإلا التقرير بيطلع فاضي. الصلاحية كانت بتطبع صفحة
    // «مفيش تقرير متولّد» لأن الـbody class بتاعها مكانش معلّم أي بلوك.
    { nav: 'ownerStatements', card: '#ownerStatementsPanel', gen: "state.owners = [{ id: 'o1', name: 'مالك أول', phone: '01000000000' }]; state.residents.forEach(r => { r.ownerId = 'o1'; }); generateOwnerStatementsReport()", print: 'printOwnerStatementsReport()', btn: 'ownerStatementsPrintBtn' }
];

// Numbers and labels the seeded data fixes, taken from the body of each report. They never appear in the
// page header (title + period), so finding them on the sheet means the report itself printed.
// Arabic names are left out on purpose: pdftotext reorders and clips them, which would test the extractor.
const BODY_VALUES = {
    cashflow: ['٢,٤٠٠', '٢,٠٢٠', '٣٨٠'],
    arrears: ['٢٩,١٠٠', '٤,٩٥٠', '١٩٤'],
    apartments: ['٣,٥٠٠', '٢,٤٠٠', '١,٢٠٠', '٪٦٦'],
    paymentBehavior: ['٣٩٣', '١٥٢', '٪٠'],
    expenseVariance: ['٩٠٠', '٤١٠', '٤٩٠'],
    paymentMethods: ['٦٠٠', '٪١٠٠', 'InstaPay']
};


// Share of dark pixels in the bottom third of a single-page PGM raster: the sheet's lower area is where
// an empty page gives itself away. 1% of that band is a line of text.
function bottomThirdInk(buffer) {
    let pos = 0;
    const token = () => {
        while (pos < buffer.length && /\s/.test(String.fromCharCode(buffer[pos]))) pos++;
        if (buffer[pos] === 0x23) { while (pos < buffer.length && buffer[pos] !== 0x0a) pos++; return token(); }
        let start = pos;
        while (pos < buffer.length && !/\s/.test(String.fromCharCode(buffer[pos]))) pos++;
        return buffer.slice(start, pos).toString('latin1');
    };
    if (token() !== 'P5') throw new Error('expected a PGM raster');
    const width = Number(token());
    const height = Number(token());
    const max = Number(token());
    pos++; // the single whitespace byte before the raster
    const from = Math.floor(height * 2 / 3);
    let dark = 0;
    let total = 0;
    for (let y = from; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const value = buffer[pos + y * width + x];
            total++;
            if (value < max * 0.85) dark++;
        }
    }
    return total ? dark / total : 0;
}

// Bidi marks and spaces break up the printed line; drop them before matching.
const squeeze = text => String(text || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\s]/g, '');

async function seedFresh(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس 2024', 'أبريل 2024'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
        state.expenses = [
            { id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' },
            { id: 'e3', month: 'مارس 2024', title: 'دهان المدخل', amount: 900, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e4', month: 'أبريل 2024', title: 'نظافة', amount: 300, category: 'نظافة', cashAccountCode: 'main' }
        ];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 100, reason: 'حالة وفاة' }];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
}

async function pickRange(page) {
    await page.evaluate(() => {
        document.querySelectorAll('#tab-reports select').forEach(sel => {
            const opts = [...sel.options].map(o => o.value);
            if (/From$/.test(sel.id) && opts.includes('يناير 2024')) sel.value = 'يناير 2024';
            else if (/To$/.test(sel.id) && opts.includes('أبريل 2024')) sel.value = 'أبريل 2024';
            else if (/Month$/.test(sel.id) && opts.includes('مارس 2024')) sel.value = 'مارس 2024';
        });
    });
}

// النموذج الشهري: الزيادة فوق مستحق شهر ما بتسدّش شهر تاني. الصف لازم يتقفل من الاتجاهين:
// مستحق = المسدد على المستحق + المتبقي، والمسدد = المسدد على المستحق + الزيادة غير المخصصة.
test('apartments report keeps the monthly model and shows the excess as unallocated', async ({ page }) => {
    test.setTimeout(90_000);
    await seedFresh(page);
    const out = await page.evaluate(() => {
        const report = buildApartmentPerformanceReport('يناير 2024', 'أبريل 2024');
        const r1 = report.rows.find(row => row.resident.id === 'r1');
        const pick = row => ({ due: row.dueCents, paid: row.paidCents, counted: row.countedCents, advance: row.advanceCents, remaining: row.remainingCents, rate: row.rate });
        return {
            r1: pick(r1),
            totals: {
                due: report.totals.dueCents, paid: report.totals.paidCents, counted: report.totals.countedCents,
                advance: report.totals.advanceCents, remaining: report.totals.remainingCents, rate: report.totals.rate
            },
            html: renderApartmentsHtml(report)
        };
    });
    // سعيد علي: مستحق ٥٠٠ · مسدد ٤٥٠ · منه ٣٥٠ على المستحق · منه ١٠٠ زيادة غير مخصصة · متبقي ١٥٠ (مارس).
    expect(out.r1).toEqual({ due: 50000, paid: 45000, counted: 35000, advance: 10000, remaining: 15000, rate: 70 });
    expect(out.totals).toEqual({ due: 350000, paid: 240000, counted: 230000, advance: 10000, remaining: 120000, rate: 66 });
    // ٥٠٠ = ٣٥٠ + ١٥٠ و ٤٥٠ = ٣٥٠ + ١٠٠
    expect(out.r1.counted + out.r1.remaining).toBe(out.r1.due);
    expect(out.r1.counted + out.r1.advance).toBe(out.r1.paid);
    expect(out.totals.counted + out.totals.remaining).toBe(out.totals.due);
    expect(out.totals.counted + out.totals.advance).toBe(out.totals.paid);
    // النسبة بتتسمى صريحة، والزيادة بتظهر في الصف والإجمالي زي ما ظهرت في الكارت.
    expect(out.html).toContain('نسبة التحصيل (المسدد على المستحق ÷ صافي المستحق)');
    expect(out.html).toContain('منه على المستحق');
    expect(out.html).toContain('منه زيادة غير مخصصة');
    expect(out.html).toContain('منه زيادة');
});

for (const paper of ['A4', 'A5']) {
    test.describe(`every report prints its content on ${paper}`, () => {
        for (const r of REPORTS) {
            test(r.nav, async ({ page }) => {
                test.setTimeout(120_000);
                // A fresh page each time: no marker and no generated report carried over from the last one.
                await seedFresh(page);
                // Nothing may arrive already marked as the report to print: that state belongs to a print action.
                expect(await page.evaluate(() => document.body.hasAttribute('data-report-print'))).toBe(false);
                expect(await page.evaluate(() => document.querySelectorAll('#printableArea [data-print-target]').length)).toBe(0);
                await page.evaluate(p => setPrintPaper(p), paper);
                await page.evaluate(n => { if (typeof showReportIndex === 'function') showReportIndex(); switchReportTab(n); }, r.nav);
                await pickRange(page);
                await page.evaluate(g => (0, eval)(g), r.gen);
                await expect(page.locator(`#${r.btn}`)).toBeEnabled();
                // window.print is stubbed so the print classes stay on while Playwright prints.
                await page.evaluate(code => { window.print = () => {}; (0, eval)(code); }, r.print);
                await page.emulateMedia({ media: 'print' });
                // الورقة لازم تكون التقرير نفسه: بلوك واحد معلّم، وصفحة «مفيش تقرير متولّد» مخفية.
                expect(await page.evaluate(() => document.querySelectorAll('#printableArea [data-print-target]').length)).toBe(1);
                expect(await page.evaluate(() => getComputedStyle(document.getElementById('printNoReport')).display)).toBe('none');
                await page.setViewportSize({ width: Math.round(((paper === 'A4' ? 210 : 148) - 28) * 96 / 25.4), height: 1000 });
                await page.waitForTimeout(120);
                const pdf = await page.pdf({ preferCSSPageSize: true });
                const outDir = process.env.PRINT_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'manzil-all-'));
                fs.mkdirSync(outDir, { recursive: true });
                const file = path.join(outDir, `${r.nav}-${paper}.pdf`);
                fs.writeFileSync(file, pdf);
                const text = execFileSync('pdftotext', ['-enc', 'UTF-8', file, '-'], { encoding: 'utf8' });
                // A sheet is measured the way a manager sees it: rasterise page one and look at the ink on
                // the bottom third. A sheet holding only the page header is nearly white there, and that is
                // what makes a report look broken on paper.
                const pgm = path.join(outDir, `${r.nav}-${paper}-p1.pgm`);
                execFileSync('pdftoppm', ['-gray', '-r', '50', '-f', '1', '-l', '1', '-singlefile', file, pgm.replace(/\.pgm$/, '')]);
                // The rule is about a sheet that continues: if the report runs onto a second page, page one
                // must not be mostly white. A report that fits on one sheet has nothing to continue, so a
                // short page one there is the report itself, not a broken layout.
                const pages = Number((execFileSync('pdfinfo', [file], { encoding: 'utf8' }).match(/^Pages:\s+(\d+)/m) || [])[1] || 0);
                const ink = bottomThirdInk(fs.readFileSync(pgm));
                // ownerStatements opens with a one-page summary and then gives every owner a page of their own
                // on purpose (page 2 starts a new owner, not a block that overflowed), so its short first
                // sheet is the design. Every other multi-page report must fill page one.
                const shortFirstSheetIsDesign = r.nav === 'ownerStatements';
                if (pages > 1 && !shortFirstSheetIsDesign) expect(ink, `${r.nav} fills the bottom of the first sheet`).toBeGreaterThan(0.01);
                // The body, with the two header lines removed, still holds this report's own numbers.
                const body = squeeze(text.split('\n').slice(2).join('\n'));
                const wanted = BODY_VALUES[r.nav];
                if (wanted) {
                    for (const value of wanted) expect(body, `${r.nav} prints ${value}`).toContain(value);
                }
            });
        }
    });
}
