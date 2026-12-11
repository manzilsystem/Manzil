const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { freezeClock, loadShell, loadAssistant, advanceIncomeStep, setArDate, openReportFilters } = require('./helpers');

// The Samir case on the real app, no mocks of the accounting: due 200, a 140 non-cash balance from
// before the app, 60 cash through the normal payment flow. Every surface must agree with the ledger.
const NOV = 'نوفمبر 2026';
const OCT = 'أكتوبر 2026';

async function seed(page) {
    await freezeClock(page, new Date(2026, 10, 30, 12, 0, 0));
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof handleIncomeSubmit === 'function' && typeof renderAll === 'function' && typeof openAdjustmentModal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        // Offline: keep the real balance delta of a save, skip only the network round trip.
        window.saveWithRollback = async () => { syncCashboxBalancesAfterSnapshot(); return true; };
        state.buildingName = 'عمارة النور';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 1000;
        const rate = amount => [{ effectiveMonth: '2026-10-01', monthlyAmount: amount }];
        state.residents = [
            { id: 'r1', name: 'سمير', apartmentNumber: '3', phone: '201000000001', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2026-11-01', monthlyAmount: 200 }] },
            { id: 'r2', name: 'منى', apartmentNumber: '4', phone: '201000000002', monthlyAmount: 200, billingStartMonth: '2026-10-01', createdAt: '2026-10-01T00:00:00.000Z', subscriptionRates: rate(200) }
        ];
        const cash = (id, amount, date) => ({ id, residentId: 'r2', month: 'أكتوبر 2026', amount, date, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash' });
        state.income = [cash('m1', 40, '2026-10-05T09:00:00.000Z'), cash('m2', 20, '2026-10-20T09:00:00.000Z')];
        state.adjustments = [{ id: 'mp', residentId: 'r2', effectiveMonth: '2026-10-01', kind: 'prior_balance', amount: 100, reason: 'قبل التطبيق', createdAt: '2026-11-01T00:00:00.000Z' }];
        state.expenses = []; state.notices = []; state.auditLogs = []; state.cashTransfers = [];
        state.cashAccountBalances = { main: 1060, development: 0, emergency: 0 };
        initializeCashboxAccountingSnapshot();
        renderAll();
    });
}

test('Samir: 140 prior balance + 60 cash is paid, cash moves by 60 only, every surface agrees', async ({ page, browser }, info) => {
    test.setTimeout(150_000);
    page.on('dialog', dialog => dialog.accept());
    await seed(page);
    const numbers = {};

    // 1. Record the prior balance through the new form.
    await page.evaluate(() => openAdjustmentModal('r1'));
    await expect(page.locator('#adjustmentModal')).toBeVisible();
    await openReportFilters(page, '#adjustmentKind');
    await page.locator('#adjustmentKind').selectOption('prior_balance');
    await setArDate(page, '#adjustmentMonth', '2026-11');
    await page.locator('#adjustmentAmount').fill('140');
    await expect(page.locator('#adjustmentReason')).toHaveValue('رصيد من فترة قبل التطبيق');
    await expect(page.locator('#adjustmentDueHint')).toContainText('الحد الأقصى للتسوية: ٢٠٠٫٠٠');
    await expect(page.locator('#adjustmentDueHint')).toContainText('المتبقي بعد التسوية: ٦٠٫٠٠');
    await page.locator('#adjustmentSaveButton').click();
    await expect(page.locator('#adjustmentList, #adjustmentListCount').first()).toBeAttached();
    const saved = await page.evaluate(() => state.adjustments.filter(item => item.residentId === 'r1').map(item => ({ kind: item.kind, amount: item.amount, month: item.effectiveMonth, reason: item.reason })));
    expect(saved).toEqual([{ kind: 'prior_balance', amount: 140, month: '2026-11-01', reason: 'رصيد من فترة قبل التطبيق' }]);
    const audit = await page.evaluate(() => state.auditLogs.map(entry => `${entry.action} ${entry.details}`).join('\n'));
    expect(audit).toContain('إضافة تسوية رصيد سابق');
    expect(audit).toContain('السبب: رصيد من فترة قبل التطبيق');
    await page.evaluate(() => closeModal('adjustmentModal'));

    // 2. Record 60 cash through the normal payment wizard.
    await page.evaluate(() => { switchTab('cashbox'); openNewIncomeModal(); });
    await openReportFilters(page, '#incomeResident');
    await page.locator('#incomeResident').selectOption('r1');
    await advanceIncomeStep(page, 2);
    await page.locator('#incomeAmount').fill('60');
    await advanceIncomeStep(page, 3);
    await openReportFilters(page, '#incomePaymentMethod');
    await page.locator('#incomePaymentMethod').selectOption('cash');
    await page.locator('#incomeSubmitButton').click();
    await expect(page.locator('#incomeModal')).toBeHidden();
    await page.evaluate(() => closeModal('incomeReceiptModal'));

    // 3. Ledger.
    const ledger = await page.evaluate(month => ({
        due: getMonthlyDueAmountForMonth(state.residents[0], month),
        paid: getMonthlyDuePaidAmount('r1', month),
        cashPaid: getMonthlyCashPaidAmount('r1', month),
        prior: getPriorBalanceAmountForMonth('r1', month),
        outstanding: getMonthOutstanding(state.residents[0], month),
        cashbox: getCashAccountBalance('main'),
        fundIncomeCents: calculateFundMovement(month).main.income,
        payments: state.income.filter(item => item.residentId === 'r1').map(item => item.amount)
    }), NOV);
    expect(ledger).toEqual({ due: 200, paid: 200, cashPaid: 60, prior: 140, outstanding: 0, cashbox: 1120, fundIncomeCents: 6000, payments: [60] });
    numbers.ledger = ledger;
    // fundIncomeCents covers Samir 60 (this month) plus nobody else in November.
    // (r2's cash was received in October.) 1060 start + 60 = 1120, so only 60 moved.

    // 4. Receipt document, image, WhatsApp.
    const surfaces = await page.evaluate(async () => {
        const receipt = groupOwnerPaymentsIntoReceipts('r1')[0];
        const resident = state.residents[0];
        const doc = buildReceiptDocument(receipt, resident, 'manager');
        const plan = buildReceiptImagePlan(receipt, resident);
        const png = drawReceiptImage(plan).toDataURL('image/png');
        const opened = [];
        const originalOpen = window.open;
        window.open = url => { opened.push(decodeURIComponent(String(url).split('text=')[1] || '')); return null; };
        sendIncomeReceiptOnWhatsApp(receipt.payments[0].id);
        window.open = originalOpen;
        const second = groupOwnerPaymentsIntoReceipts('r2').sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const r2 = state.residents[1];
        return {
            doc, png, whatsapp: opened[0],
            plan: { total: plan.total, totalLabel: plan.totalLabel, items: plan.items, lines: plan.priorLines },
            r2First: buildReceiptDocument(second[0], r2, 'manager'),
            r2Second: buildReceiptDocument(second[1], r2, 'manager')
        };
    });
    const count = (text, needle) => text.split(needle).length - 1;
    expect(count(surfaces.doc, 'غير نقدي')).toBe(1);
    expect(surfaces.doc).toContain('المستلم نقداً</span><span>60 ج.م');
    expect(surfaces.doc).toContain('إجمالي نوفمبر 2026: المستحق 200 ج.م · المستلم نقداً 60 ج.م · تسوية رصيد سابق 140 ج.م · المتبقي 0 ج.م');
    expect(surfaces.doc).not.toContain('إجمالي المبلغ المستلم');
    expect(count(surfaces.r2First, 'غير نقدي')).toBe(1);
    expect(surfaces.r2First).toContain('المستلم نقداً</span><span>40 ج.م');
    expect(count(surfaces.r2Second, 'غير نقدي')).toBe(0);
    expect(surfaces.r2Second).toContain('إجمالي المبلغ المستلم');
    expect(surfaces.plan.totalLabel).toBe('المستلم نقداً');
    expect(surfaces.plan.items.map(item => item.cashbox)).toEqual(['الخزنة الرئيسية', 'غير نقدي']);
    expect(surfaces.whatsapp).toContain('المستلم نقداً: ٦٠ ج.م');
    expect(surfaces.whatsapp).toContain('تسوية رصيد سابق (غير نقدي) · نوفمبر 2026: ١٤٠ ج.م');
    expect(surfaces.whatsapp).not.toMatch(/استلمنا|المبلغ المستلم: 200/);
    numbers.receipt = { cashTotal: '60', priorRows: count(surfaces.doc, 'غير نقدي'), secondReceiptPriorRows: count(surfaces.r2Second, 'غير نقدي') };
    numbers.whatsapp = surfaces.whatsapp.split('\n').filter(line => /المستلم|رصيد سابق|إجمالي/.test(line));
    fs.writeFileSync(info.outputPath('receipt-image.png'), Buffer.from(surfaces.png.split(',')[1], 'base64'));

    // Receipt document on screen and in print, A4 and A5, no horizontal overflow.
    // A plain desktop context: page.pdf() hangs under mobile emulation.
    const docContext = await browser.newContext();
    const docPage = await docContext.newPage();
    for (const width of [360, 390, 768, 1440]) {
        await docPage.setViewportSize({ width, height: 900 });
        await docPage.setContent(surfaces.doc);
        const overflow = await docPage.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, `receipt at ${width}`).toBeLessThanOrEqual(0);
        if (width === 390) await docPage.screenshot({ path: info.outputPath('receipt-390.png'), fullPage: true });
    }
    await docPage.emulateMedia({ media: 'print' });
    for (const [paper, size] of [['A4', [595, 842]], ['A5', [420, 595]]]) {
        const pdf = await docPage.pdf({ format: paper });
        const text = pdf.toString('latin1');
        const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
        expect(Math.abs(+box[1] - size[0])).toBeLessThanOrEqual(1);
        expect(Math.abs(+box[2] - size[1])).toBeLessThanOrEqual(1);
        expect((text.match(/\/Type\s*\/Page[^s]/g) || []).length, `${paper} pages`).toBe(1);
    }
    await docContext.close();

    // 5. Owner portal.
    await page.evaluate(() => {
        window.currentUserRole = 'owner'; window.currentResidentId = 'r1';
        document.body.classList.add('owner-mode'); window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toContainText('منه تسوية رصيد سابق ١٤٠ ج.م');
    await expect(page.locator('#ownerPortal .ow-figures')).toContainText('دفعت في');
    await expect(page.locator('#ownerPortal .ow-figures')).toContainText('٢٠٠ ج.م');
    await page.evaluate(() => { window.currentUserRole = 'manager'; document.body.classList.remove('owner-mode'); document.getElementById('ownerPortal')?.classList.add('hidden'); });

    // 6. Arrears: Samir is paid, so he is not there; Mona owes 40 for October (200 - 100 prior - 60 cash) plus 200 for November, only October carries the prior balance column.
    const arrears = await page.evaluate(() => {
        const report = buildArrearsReport({});
        return report.residents.map(item => ({ name: item.resident.name, total: item.totalDebt, months: item.unpaidMonths }));
    });
    expect(arrears).toEqual([{ name: 'منى', total: 240, months: [expect.objectContaining({ month: OCT, amount: 40, priorBalance: 100 }), expect.objectContaining({ month: NOV, amount: 200 })] }]);
    await page.evaluate(() => { switchTab('reports'); document.querySelector('[data-report-nav="arrears"]')?.click(); renderArrearsReport(); });
    await expect(page.locator('#arrearsReportPreview, #arrearsReportContainer, .report-preview-flow').first()).toContainText('منها تسوية رصيد سابق ١٠٠ ج.م');
    numbers.arrears = { samir: 'not listed (paid)', mona: arrears[0].months[0] };

    // 7. Cash reports show cash only.
    const reports = await page.evaluate(() => {
        const forecast = buildCashboxForecastReport(3);
        const curve = buildCollectionCurveReport('أكتوبر 2026', 'نوفمبر 2026');
        const lastBaseline = forecast.baseline[forecast.baseline.length - 1];
        return { forecastOct: { due: lastBaseline.dueCents, paid: lastBaseline.paidCents }, curve: curve.totals };
    });
    expect(reports.forecastOct).toEqual({ due: 20000, paid: 6000 });
    expect(reports.curve.paidCents).toBe(12000);
    numbers.cashReports = reports;

    // 8. Amm Abdo.
    await page.evaluate(() => { openAssistantModal(); const input = document.getElementById('assistantInput'); input.value = 'تحصيل الشهر'; sendAssistantMessage(); });
    const log = page.locator('#assistantLog');
    await expect(log).toContainText('منه ١٤٠ ج.م تسوية رصيد سابق', { timeout: 8000 });
    await expect(log).toContainText('إجمالي التحصيل٦٠ ج.م');
    numbers.assistant = (await log.innerText()).split('\n').filter(line => /محصّل|منه|إجمالي التحصيل|^تحصيل الشهر/.test(line));
    await page.evaluate(() => closeModal?.('assistantModal'));

    // 9. Backup export keeps the row and still validates; a second row for the month is refused.
    const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => exportJSON())]);
    const backup = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    expect(backup.data.adjustments.filter(item => item.kind === 'prior_balance').map(item => [item.residentId, item.amount])).toEqual([['r2', 100], ['r1', 140]]);
    const check = await page.evaluate(data => {
        const twice = JSON.parse(JSON.stringify(data));
        twice.adjustments.push({ ...twice.adjustments.find(item => item.id !== 'mp' && item.kind === 'prior_balance'), id: 'dup' });
        return { valid: isValidBackup(data), duplicateValid: isValidBackup(twice) };
    }, backup.data);
    expect(check).toEqual({ valid: true, duplicateValid: false });
    numbers.backup = check;

    // 10. Deleting the prior balance brings 140 back as arrears.
    const id = await page.evaluate(() => state.adjustments.find(item => item.residentId === 'r1').id);
    // نافذة التأكيد بقت جوه التطبيق: الرسالة في #appConfirmMessage والتأكيد بزر «حذف نهائي».
    await page.evaluate(adjustmentId => { openAdjustmentModal('r1'); deleteAdjustment(adjustmentId); }, id);
    await expect(page.locator('#appConfirmModal')).toBeVisible();
    expect(await page.locator('#appConfirmMessage').innerText()).toContain('هيرجع المتبقي');
    await page.locator('#appConfirmModal').getByRole('button', { name: 'حذف نهائي' }).click();
    await expect(page.locator('#appConfirmModal')).toBeHidden();
    const after = await page.evaluate(month => ({
        outstanding: getMonthOutstanding(state.residents[0], month),
        paid: getMonthlyDuePaidAmount('r1', month),
        cashbox: getCashAccountBalance('main'),
        audit: state.auditLogs.map(entry => entry.action).filter(action => action.includes('حذف'))
    }), NOV);
    expect(after.outstanding).toBe(140);
    expect(after.paid).toBe(60);
    expect(after.cashbox).toBe(1120);
    expect(after.audit.join(' ')).toContain('تسوية رصيد سابق');
    numbers.afterDelete = after;

    const out = JSON.stringify(numbers, null, 2);
    await info.attach('prior-balance-numbers.json', { body: out, contentType: 'application/json' });
    fs.writeFileSync('/tmp/pf-numbers.json', out);
});

test('no horizontal overflow in the prior balance form and list', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => { openAdjustmentModal('r2'); });
    await expect(page.locator('#adjustmentModal')).toBeVisible();
    await openReportFilters(page, '#adjustmentKind');
    await page.locator('#adjustmentKind').selectOption('prior_balance');
    await setArDate(page, '#adjustmentMonth', '2026-10');
    await page.locator('#adjustmentAmount').fill('100');
    const overflow = await page.evaluate(() => {
        const modal = document.querySelector('#adjustmentModal > div') || document.getElementById('adjustmentModal');
        return Math.max(document.documentElement.scrollWidth - innerWidth, modal.scrollWidth - modal.clientWidth);
    });
    expect(overflow).toBeLessThanOrEqual(1);
});
