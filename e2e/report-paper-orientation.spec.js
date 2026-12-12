const { test, expect } = require('@playwright/test');
const { loadShell, freezeClock } = require('./helpers');

// التسمية اللي المستخدم بيشوفها جنب «حجم الورق» لازم تطابق اتجاه الورقة اللي بيتطبع فعلًا.
// أي تقرير جديد بيكدب على المستخدم في الاتجاه بيفشل هنا، لأن المقارنة مع MediaBox من الـPDF نفسه.
const REPORTS = [
    { nav: 'landlord', gen: 'generateLandlordReport()', exp: 'exportLandlordReportPdf()' },
    { nav: 'period', gen: 'generatePeriodReport()', exp: 'exportPeriodReportPdf()' },
    { nav: 'cashflow', gen: 'generateCashFlowReport()', exp: 'exportCashFlowPdf()' },
    { nav: 'expenses', gen: 'generateExpensesReport()', exp: 'exportExpensesReportPdf()' },
    { nav: 'adjustments', gen: 'generateAdjustmentsReport()', exp: 'exportAdjustmentsReportPdf()' },
    { nav: 'statement', gen: '__STMT__', exp: 'exportResidentStatementPdf()' },
    { nav: 'arrears', gen: 'renderArrearsReport()', exp: 'exportArrearsPdf()' },
    { nav: 'apartments', gen: 'generateApartmentsReport()', exp: 'exportApartmentsPdf()' },
    { nav: 'paymentBehavior', gen: 'generatePayerBehaviorReport()', exp: 'exportPayerBehaviorPdf()' },
    { nav: 'expenseVariance', gen: 'generateExpenseVarianceReport()', exp: 'exportExpenseVariancePdf()' },
    { nav: 'paymentMethods', gen: 'generatePaymentMethodsReport()', exp: 'exportPaymentMethodsPdf()' },
    { nav: 'annualSummary', gen: 'generateAnnualSummaryReport()', exp: 'exportAnnualSummaryPdf()' },
    { nav: 'cashForecast', gen: 'generateCashForecastReport()', exp: 'exportCashForecastPdf()' },
    { nav: 'collectionCurve', gen: 'generateCollectionCurveReport()', exp: 'exportCollectionCurvePdf()' },
    { nav: 'operatingProfit', gen: 'generateOperatingProfitReport()', exp: 'exportOperatingProfitPdf()' },
    { nav: 'ownerStatements', gen: 'generateOwnerStatementsReport()', exp: 'exportOwnerStatementsPdf()' },
    { nav: 'monthlyClose', gen: '__MONTHLY_CLOSE__', exp: 'exportMonthlyClosePdf()' }
];

const ONLY = (process.env.PAPER_TEST_LIST || '').split(',').filter(Boolean);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function mediaBoxOrientation(bytes) {
    const text = bytes.toString('latin1');
    const match = text.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
    if (!match) return null;
    const width = Number(match[3]) - Number(match[1]);
    const height = Number(match[4]) - Number(match[2]);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
    return { width, height, landscape: width > height };
}

for (const paper of ['A4', 'A5']) {
    test(`report paper label matches the printed sheet on ${paper}`, async ({ page }) => {
        test.setTimeout(900_000);
        await freezeClock(page, new Date(2026, 11, 12, 12, 0, 0));
        await loadShell(page);
        await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
        await page.evaluate(() => {
            window.currentUserRole = 'manager';
            document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
            document.getElementById('pinLockModal').classList.add('hidden');
            state.buildingName = 'برج الهدي';
            state.managerName = 'محمد عادل';
            state.subscriptionDueDay = 1;
            state.subscriptionGraceDays = 15;
            state.cashAccountBalances = { main: 2700, development: 7000, emergency: 0 };
            const residents = [];
            for (let i = 1; i <= 6; i += 1) {
                residents.push({
                    id: 'r' + i, name: 'مالك ' + i, apartmentNumber: String(i), floor: '1',
                    monthlyAmount: 200, billingStartMonth: '2026-10-01', createdAt: '2026-10-01T00:00:00.000Z',
                    subscriptionRates: [{ effectiveMonth: '2026-10-01', monthlyAmount: 200 }]
                });
            }
            state.residents = residents;
            state.income = [];
            let k = 0;
            residents.forEach((r, index) => {
                ['أكتوبر 2026', 'نوفمبر 2026', 'ديسمبر 2026'].forEach((month, monthIndex) => {
                    if ((index + monthIndex) % 4 === 0) return;
                    state.income.push({
                        id: 'i' + (k += 1), residentId: r.id, month, amount: 200,
                        date: `${month === 'أكتوبر 2026' ? '2026-10' : month === 'نوفمبر 2026' ? '2026-11' : '2026-12'}-05T10:00:00.000Z`,
                        paymentMethod: monthIndex === 0 ? 'cash' : monthIndex === 1 ? 'instapay' : 'wallet'
                    });
                });
            });
            state.expenses = [
                { id: 'e1', month: 'أكتوبر 2026', title: 'كهرباء', amount: 300, category: 'كهرباء', date: '2026-10-06T10:00:00.000Z', cashAccountCode: 'main' },
                { id: 'e2', month: 'نوفمبر 2026', title: 'صيانة', amount: 400, category: 'صيانة أسانسير', date: '2026-11-07T10:00:00.000Z', cashAccountCode: 'main' },
                { id: 'e3', month: 'ديسمبر 2026', title: 'سباكة', amount: 500, category: 'أعمال سباكة وصنايعي', date: '2026-12-08T10:00:00.000Z', cashAccountCode: 'development' }
            ];
            state.adjustments = [];
            renderAll();
            switchTab('reports');
            window.__pdfs = [];
            const create = URL.createObjectURL.bind(URL);
            URL.createObjectURL = function (blob) {
                if (blob && blob.type === 'application/pdf') {
                    const reader = new FileReader();
                    reader.onload = function () { window.__pdfs.push(String(reader.result).split(',')[1] || ''); };
                    reader.readAsDataURL(blob);
                }
                return create(blob);
            };
        });

        const failures = [];
        for (const report of (ONLY.length ? REPORTS.filter(item => ONLY.includes(item.nav)) : REPORTS)) {
            await page.evaluate(n => { if (typeof showReportIndex === 'function') showReportIndex(); switchReportTab(n); }, report.nav);
            await page.evaluate(() => {
                document.querySelectorAll('#tab-reports select').forEach(select => {
                    const values = Array.from(select.options).map(option => option.value);
                    if (/From$/.test(select.id) && values.includes('أكتوبر 2026')) select.value = 'أكتوبر 2026';
                    else if (/To$/.test(select.id) && values.includes('ديسمبر 2026')) select.value = 'ديسمبر 2026';
                    else if (/Month$/.test(select.id) && values.includes('ديسمبر 2026')) select.value = 'ديسمبر 2026';
                });
            });
            if (report.gen === '__STMT__') {
                await page.evaluate(() => {
                    const select = document.getElementById('statementResidentSelect');
                    if (select) select.value = 'r1';
                    if (typeof generateResidentStatement === 'function') generateResidentStatement();
                });
            } else if (report.gen === '__MONTHLY_CLOSE__') {
                await page.evaluate(() => {
                    activeBuildingId = activeBuildingId || 'b1';
                    const row = values => ({
                        opening_balance: values[0], income: values[1], expenses: values[2],
                        transfers_in: 0, transfers_out: 0, net_movement: values[1] - values[2], closing_balance: values[3]
                    });
                    monthlyCloseLastReport = {
                        buildingId: activeBuildingId, monthKey: '2026-12-01',
                        data: {
                            month: '2026-12', time_zone: 'Africa/Cairo', reconciled: true,
                            accounts: { main: row([400, 2300, 0, 2700]), development: row([32000, 0, 25000, 7000]), emergency: row([0, 0, 0, 0]) },
                            totals: { opening_balance: 32400, income: 2300, expenses: 25000, transfers_in: 0, transfers_out: 0, net_movement: -22700, closing_balance: 9700 }
                        }
                    };
                    document.getElementById('monthlyClosePreview').innerHTML = renderMonthlyClosePreview(monthlyCloseLastReport.data);
                    document.getElementById('monthlyClosePdfButton').disabled = false;
                });
            } else {
                await page.evaluate(code => (0, eval)(code), report.gen);
            }
            await page.waitForTimeout(300);
            await page.evaluate(size => setPrintPaper(size), paper);
            await page.waitForTimeout(200);
            const label = await page.evaluate(() => {
                const el = document.getElementById('printPaperActual');
                return el ? el.textContent.trim() : '';
            });
            const latin = label.replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660));
            expect(latin, `${report.nav}: the paper label must name the size and orientation`).toMatch(/^A[45] (عرضي|طولي)$/);
            expect(latin.startsWith(paper), `${report.nav}: label says ${label} while the pick is ${paper}`).toBeTruthy();
            await page.evaluate(() => { window.__pdfs = []; });
            await page.evaluate(async code => { await (0, eval)(code); }, report.exp);
            let base64 = '';
            for (let i = 0; i < 60; i += 1) {
                base64 = await page.evaluate(() => window.__pdfs[0] || '');
                if (base64) break;
                await page.waitForTimeout(500);
            }
            if (!base64) { failures.push(`${report.nav}: no PDF was produced`); continue; }
            const box = mediaBoxOrientation(Buffer.from(base64, 'base64'));
            if (!box) { failures.push(`${report.nav}: no MediaBox in the PDF`); continue; }
            const printed = box.landscape ? 'عرضي' : 'طولي';
            if (!latin.endsWith(printed)) {
                failures.push(`${report.nav}: label says ${label} but the PDF sheet is ${printed} (${Math.round(box.width)}x${Math.round(box.height)} pt)`);
            }
        }
        expect(failures, failures.join(' | ')).toEqual([]);
    });
}
