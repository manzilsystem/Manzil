// @ts-check
/**
 * Extended reports — Manzil
 * يضيف تقريري التدفق النقدي وأداء الشقق فوق الأساس المشترك في js/reports.js.
 * يُحمّل بعد js/reports.js حتى يرث كل الدوال المشتركة.
 */

let cashFlowSnapshot = null;
let cashFlowSignature = '';
let apartmentsSnapshot = null;
let apartmentsSignature = '';
const CASH_FLOW_SIGNATURE_PREFIX = 'cashed:';
const APARTMENTS_SIGNATURE_PREFIX = 'built:';

function extendedValue(id) {
    if (typeof document === 'undefined') return '';
    const element = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
    return String(element?.value || '');
}

function extendedSetActions(ids, enabled) {
    ids.forEach(id => {
        const button = /** @type {HTMLButtonElement | null} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
}

function extendedClearPreview(previewId, message, buttonIds) {
    const preview = document.getElementById(previewId);
    if (preview) preview.innerHTML = '<p class="report-preview-empty">' + esc(message) + '</p>';
    extendedSetActions(buttonIds, false);
    markReportPreviewStale(previewId, true);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function extendedDataFingerprint() {
    // تقارير مشتقة من السجلات كاملة؛ أي تعديل على حقل مؤثر (الشهر، الصندوق،
    // الغرض، التصنيف، المبلغ،rates...) يجب أن يُبطل المعاينة. المقارنة بالكائنات
    // نفسها بدل مجاميع مختصرة تتجنّب العيوب الناتجة عن تغيّرين متعاكسين.
    return JSON.stringify([
        state.buildingName || '',
        state.defaultSubscription ?? '',
        Array.isArray(state.residents) ? state.residents : [],
        Array.isArray(state.income) ? state.income : [],
        Array.isArray(state.expenses) ? state.expenses : [],
        Array.isArray(state.adjustments) ? state.adjustments : []
    ]);
}

function extendedCashAccountCodes() {
    if (typeof CASH_ACCOUNTS !== 'undefined' && CASH_ACCOUNTS) return Object.keys(CASH_ACCOUNTS);
    return ['main', 'development', 'emergency'];
}

// مفاتيح الشهور لبلوك الصناديق: بنستخدم cashMonthKey لو موجودة (في التطبيق)، وإلا
// نحسب هنا لأن ملفات التقارير بتتحمّل لوحدها في التستات من غير cashbox.js.
const EXTENDED_MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function extendedMonthKey(label) {
    if (typeof cashMonthKey === 'function') return cashMonthKey(label);
    const names = typeof monthsNames !== 'undefined' && Array.isArray(monthsNames) ? monthsNames : EXTENDED_MONTH_NAMES;
    const text = typeof normalizeMonthLabel === 'function' ? normalizeMonthLabel(label) : String(label == null ? '' : label).trim();
    const parts = text.split(/\s+/);
    const index = names.indexOf(parts[0]);
    if (index < 0 || parts.length !== 2 || !/^\d{4}$/.test(parts[1] || '')) return NaN;
    return Number(parts[1]) * 12 + index;
}

// تاريخ التحويل ISO؛ الشهر الميلادي بتاعه هو اللي بيتحدد الحركة.
function extendedTransferMonthKey(value) {
    const match = /^(\d{4})-(\d{2})/.exec(String(value || ''));
    return match ? Number(match[1]) * 12 + (Number(match[2]) - 1) : NaN;
}

// حدود الفترة بالميلي ثانية، عشان نقدر نقارن تاريخ الحركة الفعلي بحدود الفترة.
function extendedMonthBoundsMs(fromMonth, toMonth) {
    const fromKey = extendedMonthKey(fromMonth);
    const toKey = extendedMonthKey(toMonth);
    if (!Number.isFinite(fromKey) || !Number.isFinite(toKey)) return null;
    return {
        startMs: Date.UTC(Math.floor(fromKey / 12), fromKey % 12, 1),
        endMs: Date.UTC(Math.floor(toKey / 12), toKey % 12 + 1, 1) - 1
    };
}

// التأخير بقاعدة التطبيق الواحدة: يوم الاستحقاق + أيام السماح + ١ (نفس اللي شاشة الشقق
// والتقارير التانية بتستخدمه). البديل المحلي هنا للاختبارات اللي بتحمّل التقارير بدون js/state.js.
function extendedIsMonthOverdue(monthLabel) {
    if (typeof isSubscriptionMonthOverdue === 'function') return isSubscriptionMonthOverdue(monthLabel);
    const key = typeof monthLabelToKey === 'function' ? monthLabelToKey(monthLabel) : '';
    if (!key) return false;
    const [year, month] = String(key).split('-').map(Number);
    const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    const deadline = new Date(year, month - 1, dueDay + graceDays + 1, 0, 0, 0, 0);
    const now = typeof appNow === 'function' ? appNow() : new Date();
    return Boolean(deadline && Number.isFinite(deadline.getTime()) && now >= deadline);
}

function extendedOverdueRuleLabel() {
    const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    return 'الشهر بيتحسب متأخر بعد يوم الاستحقاق + أيام السماح (يوم ' + fmtNum(dueDay) + ' من الشهر' +
        (graceDays ? ' + ' + fmtNum(graceDays) + ' يوم سماح' : '') + ')';
}

function extendedMonthRange(fromMonth, toMonth) {    const error = typeof getPeriodRangeError === 'function' ? getPeriodRangeError(fromMonth, toMonth) : '';
    if (error || typeof buildPeriodMonthKeys !== 'function') return null;
    return buildPeriodMonthKeys(fromMonth, toMonth);
}

function extendedRangeLabel(fromMonth, toMonth) {
    return fromMonth === toMonth ? fromMonth : `${fromMonth} – ${toMonth}`;
}

function extendedGroupSum(items, amountGetter) {
    const totals = new Map();
    items.forEach(item => {
        const key = String(amountGetter(item) || '').trim() || 'غير مصنف';
        totals.set(key, (totals.get(key) || 0) + toCents(item.amount));
    });
    return Array.from(totals.entries())
        .map(([label, cents]) => ({ label, cents }))
        .sort((a, b) => b.cents - a.cents);
}

/* ============================================================
   تقرير التدفق النقدي
   ============================================================ */

// أساس كل بلوك في تقرير الخزنة، بنفس كلام الكود: البلوك ده محسوب على إيه.
// نفس النص بيتطبع على الشاشة وفي الـPDF، فمفيش نسختين يتناقضوا.
const CASHFLOW_BLOCK_BASIS = Object.freeze({
    summary: 'نقدي بشهر الاستحقاق — الدخل والخرج خلال الفترة المختارة',
    payments: 'نقدي بشهر الاستحقاق — عمود التاريخ للعرض بس',
    expenses: 'نقدي بشهر الاستحقاق — عمود التاريخ للعرض بس',
    months: 'نقدي بشهر الاستحقاق — كل حركة على الشهر المسجّل عليها',
    fundFlow: 'التحصيل والمصروف على شهر الاستحقاق، والتحويلات على شهر حركتها',
    actualFlow: 'نقدي بتاريخ الحركة (يوم القبض أو الصرف) — بيختلف عن أساس التقرير لما تاريخ الحركة يقع في شهر تاني',
    balancesNow: 'رصيد الخزنة لحظة العرض، مش رصيد آخر الفترة',
    funds: 'نقدي بشهر الاستحقاق',
    distribution: 'نقدي بشهر الاستحقاق',
    difference: 'مطابقة حركةً حركة بين أساس تاريخ الحركة وأساس شهر الاستحقاق'
});

function buildCashFlowReport(fromMonth, toMonth, cashAccountFilter = '') {
    const keys = extendedMonthRange(fromMonth, toMonth);
    if (!keys) return null;
    const fund = normalizeReportCashAccountFilter(cashAccountFilter);
    const allIncome = [];
    const allExpenses = [];
    const months = keys.map(key => {
        const month = getStatementMonthLabel(key);
        const income = filterReportIncome(
            (Array.isArray(state.income) ? state.income : []).filter(item => item.month === month),
            '', fund, '', ''
        );
        const expenses = filterReportExpenses(
            (Array.isArray(state.expenses) ? state.expenses : []).filter(item => item.month === month),
            fund
        );
        allIncome.push(...income);
        allExpenses.push(...expenses);
        const incomeCents = income.reduce((sum, item) => sum + toCents(item.amount), 0);
        const expenseCents = expenses.reduce((sum, item) => sum + toCents(item.amount), 0);
        return {
            key,
            month,
            incomeCents,
            expenseCents,
            netCents: incomeCents - expenseCents,
            count: income.length + expenses.length
        };
    });
    const incomeCents = months.reduce((sum, item) => sum + item.incomeCents, 0);
    const expenseCents = months.reduce((sum, item) => sum + item.expenseCents, 0);
    const ranked = months.slice().sort((a, b) => b.netCents - a.netCents);
    const funds = extendedCashAccountCodes().map(code => {
        const income = allIncome.filter(item => reportCashAccountMatches(item, code));
        const expenses = allExpenses.filter(item => reportCashAccountMatches(item, code));
        return {
            code,
            label: reportCashAccountLabel(code),
            incomeCents: income.reduce((sum, item) => sum + toCents(item.amount), 0),
            expenseCents: expenses.reduce((sum, item) => sum + toCents(item.amount), 0),
            count: income.length + expenses.length
        };
    }).filter(item => !fund || item.code === fund)
        .sort((a, b) => b.incomeCents - a.incomeCents);
    const residentIndex = typeof buildResidentIndex === 'function' ? buildResidentIndex() : new Map();
    const dateValue = item => {
        const time = Date.parse(item.date || '');
        return Number.isFinite(time) ? time : 0;
    };
    const incomeRows = allIncome.map(item => {
        const resident = residentIndex.get(item.residentId);
        return {
            date: item.date || '',
            month: item.month || '',
            payer: resident ? 'شقة ' + (resident.apartmentNumber || '') + ' · ' + (resident.name || '') : 'غير محدد',
            purpose: reportPurposeLabel(String(item.purposeCode || '').trim() || 'subscription'),
            fund: reportCashAccountLabel(item.cashAccountCode),
            method: typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(item.paymentMethod) : '',
            cents: toCents(item.amount),
            sortKey: dateValue(item)
        };
    }).sort((a, b) => a.sortKey - b.sortKey);
    const expenseRows = allExpenses.map(item => ({
        date: item.date || '',
        month: item.month || '',
        title: String(item.title || '').trim(),
        category: String(item.category || '').trim() || 'غير مصنف',
        fund: reportCashAccountLabel(item.cashAccountCode),
        cents: toCents(item.amount),
        sortKey: dateValue(item)
    })).sort((a, b) => a.sortKey - b.sortKey);
    // بلوك الصناديق: رصيد أول الفترة + الحركة + رصيد آخر الفترة لكل صندوق.
    // الأساس هو نفس أساس التقرير (التحصيل والمصروف على شهر الاستحقاق)؛ التحويلات
    // على الشهر اللي اتحركت فيه لأن تاريخها هو كل اللي عندنا عنها.
    const fromKey = extendedMonthKey(months[0] && months[0].month);
    const toKey = extendedMonthKey(months[months.length - 1] && months[months.length - 1].month);
    const transferList = Array.isArray(state.cashTransfers) ? state.cashTransfers : [];
    const transferKeyOf = item => extendedTransferMonthKey(item.transferredAt);
    const flowCodes = fund ? [fund] : extendedCashAccountCodes();
    const fundFlow = flowCodes.map(code => {
        let openingCents = 0;
        if (code === 'main') {
            const starting = Number(state.startingBalance);
            if (Number.isFinite(starting)) openingCents += Math.round(starting * 100);
        }
        (Array.isArray(state.income) ? state.income : []).forEach(item => {
            if (reportCashAccountMatches(item, code) && extendedMonthKey(item.month) < fromKey) openingCents += toCents(item.amount);
        });
        (Array.isArray(state.expenses) ? state.expenses : []).forEach(item => {
            if (reportCashAccountMatches(item, code) && extendedMonthKey(item.month) < fromKey) openingCents -= toCents(item.amount);
        });
        let transfersInCents = 0;
        let transfersOutCents = 0;
        transferList.forEach(item => {
            const key = transferKeyOf(item);
            const amount = toCents(item.amount);
            if (item.fromAccountCode === code) {
                if (key < fromKey) openingCents -= amount;
                else if (key >= fromKey && key <= toKey) transfersOutCents += amount;
            }
            if (item.toAccountCode === code) {
                if (key < fromKey) openingCents += amount;
                else if (key >= fromKey && key <= toKey) transfersInCents += amount;
            }
        });
        const incomeCents = allIncome.filter(item => reportCashAccountMatches(item, code))
            .reduce((sum, item) => sum + toCents(item.amount), 0);
        const expenseCents = allExpenses.filter(item => reportCashAccountMatches(item, code))
            .reduce((sum, item) => sum + toCents(item.amount), 0);
        return {
            code,
            label: reportCashAccountLabel(code),
            openingCents,
            incomeCents,
            expenseCents,
            transfersInCents,
            transfersOutCents,
            closingCents: openingCents + incomeCents - expenseCents + transfersInCents - transfersOutCents
        };
    });
    const fundFlowTotals = fundFlow.reduce((sum, row) => ({
        openingCents: sum.openingCents + row.openingCents,
        incomeCents: sum.incomeCents + row.incomeCents,
        expenseCents: sum.expenseCents + row.expenseCents,
        transfersInCents: sum.transfersInCents + row.transfersInCents,
        transfersOutCents: sum.transfersOutCents + row.transfersOutCents,
        closingCents: sum.closingCents + row.closingCents
    }), { openingCents: 0, incomeCents: 0, expenseCents: 0, transfersInCents: 0, transfersOutCents: 0, closingCents: 0 });
    // بلوك «التدفق النقدي الفعلي»: الحركة بتاريخ الدفع الفعلي مع رصيد جاري،
    // مش بشهر الاستحقاق اللي بيستخدمه باقي التقرير. التحويلات بتتحسب بتاريخ حركتها.
    const actualFlow = (() => {
        const bounds = extendedMonthBoundsMs(fromMonth, toMonth);
        if (!bounds) return null;
        const starting = Number(state.startingBalance);
        let openingCents = (!fund || fund === 'main') && Number.isFinite(starting) ? Math.round(starting * 100) : 0;
        let undatedCount = 0;
        const rows = [];
        const inFund = code => !fund || reportCashAccountMatches({ cashAccountCode: code }, fund);
        const push = (dateValue, description, kind, fundCode, inCents, outCents) => {
            const time = Date.parse(String(dateValue || ''));
            if (!Number.isFinite(time)) {
                undatedCount += 1;
                rows.push({ date: String(dateValue || ''), sortKey: Number.POSITIVE_INFINITY, description, kind, fund: reportCashAccountLabel(fundCode), inCents, outCents });
                return;
            }
            if (time < bounds.startMs) { openingCents += inCents - outCents; return; }
            if (time > bounds.endMs) return;
            rows.push({ date: String(dateValue || ''), sortKey: time, description, kind, fund: reportCashAccountLabel(fundCode), inCents, outCents });
        };
        (Array.isArray(state.income) ? state.income : []).forEach(item => {
            if (!inFund(item.cashAccountCode)) return;
            const resident = residentIndex.get(item.residentId);
            push(item.date, resident ? 'شقة ' + (resident.apartmentNumber || '') + ' · ' + (resident.name || '') : 'غير محدد',
                'تحصيل', item.cashAccountCode, toCents(item.amount), 0);
        });
        (Array.isArray(state.expenses) ? state.expenses : []).forEach(item => {
            if (!inFund(item.cashAccountCode)) return;
            push(item.date, String(item.title || '').trim() || String(item.category || '').trim() || 'مصروف',
                'مصروف', item.cashAccountCode, 0, toCents(item.amount));
        });
        transferList.forEach(item => {
            const amount = toCents(item.amount);
            if (inFund(item.fromAccountCode)) push(item.transferredAt, 'إلى ' + reportCashAccountLabel(item.toAccountCode), 'تحويل صادر', item.fromAccountCode, 0, amount);
            if (inFund(item.toAccountCode)) push(item.transferredAt, 'من ' + reportCashAccountLabel(item.fromAccountCode), 'تحويل وارد', item.toAccountCode, amount, 0);
        });
        rows.sort((a, b) => (a.sortKey === b.sortKey ? 0 : a.sortKey - b.sortKey));
        let running = openingCents;
        let inCents = 0;
        let outCents = 0;
        rows.forEach(row => {
            inCents += row.inCents;
            outCents += row.outCents;
            running += row.inCents - row.outCents;
            row.balanceCents = running;
        });
        return { openingCents, closingCents: running, inCents, outCents, undatedCount, rows };
    })();

    // مطابقة الفرق بين الأساسين حركةً حركة. كل حركة بتتحسب مرة بشهرها ومرة بتاريخها؛ اللي
    // بتقع بره الفترة على أساس واحد بس هي اللي بتعمل الفرق. المطابقة لازم تطلع مساوية لفرق
    // الرصيد بالضبط، ولو ما طلعتش (residual ≠ 0) التقرير ما بيعرضش سبب.
    const actualFlowBridge = (() => {
        if (!actualFlow) return null;
        const bounds = extendedMonthBoundsMs(fromMonth, toMonth);
        if (!bounds) return null;
        const inFund = code => !fund || reportCashAccountMatches({ cashAccountCode: code }, fund);
        const monthAfterEnd = { count: 0, cents: 0 };
        const paidAfterEnd = { count: 0, cents: 0 };
        const undated = { count: 0, cents: 0 };
        const add = (monthValue, dateValue, signedCents) => {
            // التحويلات بتيجي بشهر محسوب خلاص (رقم)، وباقي الحركات باسم الشهر.
            const monthKey = typeof monthValue === 'number' ? monthValue : extendedMonthKey(monthValue);
            const time = Date.parse(String(dateValue || ''));
            const hasDate = Number.isFinite(time);
            const inMonthBasis = Number.isFinite(monthKey) && monthKey <= toKey;
            const inDateBasis = hasDate ? time <= bounds.endMs : true;
            if (inMonthBasis === inDateBasis) return;
            // اللي بيتحسب بالشهر بس بيقلّل الفرق، واللي بيتحسب بالتاريخ بس بيزوّده،
            // فكل بند بيشيل أثره على الفرق مش مبلغ الحركة نفسه.
            const bucket = inMonthBasis ? paidAfterEnd : (hasDate ? monthAfterEnd : undated);
            bucket.count += 1;
            bucket.cents += inMonthBasis ? -signedCents : signedCents;
        };
        (Array.isArray(state.income) ? state.income : []).forEach(item => {
            if (!inFund(item.cashAccountCode)) return;
            add(item.month, item.date, toCents(item.amount));
        });
        (Array.isArray(state.expenses) ? state.expenses : []).forEach(item => {
            if (!inFund(item.cashAccountCode)) return;
            add(item.month, item.date, -toCents(item.amount));
        });
        transferList.forEach(item => {
            const amount = toCents(item.amount);
            if (inFund(item.fromAccountCode)) add(transferKeyOf(item), item.transferredAt, -amount);
            if (inFund(item.toAccountCode)) add(transferKeyOf(item), item.transferredAt, amount);
        });
        const explainedCents = monthAfterEnd.cents + paidAfterEnd.cents + undated.cents;
        const differenceCents = actualFlow.closingCents - fundFlowTotals.closingCents;
        return {
            differenceCents,
            explainedCents,
            residualCents: differenceCents - explainedCents,
            monthAfterEnd,
            paidAfterEnd,
            undated
        };
    })();

    const nowKey = typeof getCurrentMonth === 'function' ? extendedMonthKey(getCurrentMonth()) : NaN;
    const hasBalances = typeof getCashAccountBalance === 'function';
    const balanceCodes = fund ? [fund] : extendedCashAccountCodes();
    const balances = hasBalances ? balanceCodes.map(code => ({
        code,
        label: reportCashAccountLabel(code),
        cents: Math.round(getCashAccountBalance(code) * 100)
    })) : [];
    return {
        fromMonth,
        toMonth,
        rangeLabel: extendedRangeLabel(fromMonth, toMonth),
        cashAccountFilter: fund,
        cashAccountLabel: reportCashAccountFilterLabel(fund),
        months,
        incomeRows,
        expenseRows,
        balances,
        balanceCents: balances.reduce((sum, item) => sum + item.cents, 0),
        fundFlow,
        fundFlowTotals,
        // الفرق بين مجموع أرصدة آخر الفترة ورصيد الخزنة الحالي؛ لازم يبقى صفر
        // لما الفترة توصل للشهر الحالي، وأي فرق بيتعرض صريح مش بيتخفي.
        fundFlowDifferenceCents: fundFlowTotals.closingCents - balances.reduce((sum, item) => sum + item.cents, 0),
        fundFlowCoversNow: Number.isFinite(nowKey) ? toKey >= nowKey : false,
        actualFlow,
        // الفرق بين رصيد آخر الفترة على أساس تاريخ الحركة ورصيدها على أساس شهر
        // الاستحقاق؛ سببه حركات تاريخها في شهر مختلف عن شهر استحقاقها.
        actualFlowDifferenceCents: actualFlow ? actualFlow.closingCents - fundFlowTotals.closingCents : 0,
        actualFlowBridge,
        funds,
        purposes: extendedGroupSum(allIncome, item => reportPurposeLabel(
            String(item.purposeCode || '').trim() || 'subscription'
        )),
        categories: extendedGroupSum(allExpenses, item => item.category),
        totals: {
            incomeCents,
            expenseCents,
            netCents: incomeCents - expenseCents,
            monthCount: months.length,
            count: allIncome.length + allExpenses.length,
            averageIncomeCents: months.length ? Math.round(incomeCents / months.length) : 0,
            averageExpenseCents: months.length ? Math.round(expenseCents / months.length) : 0,
            bestMonth: ranked[0] || null,
            worstMonth: ranked[ranked.length - 1] || null
        }
    };
}

function getCashFlowSelection() {
    return {
        from: extendedValue('cashFlowFrom'),
        to: extendedValue('cashFlowTo'),
        cashAccount: normalizeReportCashAccountFilter(extendedValue('cashFlowCashAccount'))
    };
}

function getCashFlowSignature() {
    const selection = getCashFlowSelection();
    return `${selection.from}/${selection.to}/${selection.cashAccount}/${extendedDataFingerprint()}`;
}

function setCashFlowActions(enabled) {
    extendedSetActions(['cashFlowPrintBtn', 'cashFlowPdfBtn', 'cashFlowExportBtn', 'cashFlowExcelBtn'], enabled);
}

function clearCashFlowPreview(message) {
    extendedClearPreview('cashFlowPreview', message, ['cashFlowPrintBtn', 'cashFlowPdfBtn', 'cashFlowExportBtn', 'cashFlowExcelBtn']);
    destroyChartsInContainer('extendedCashFlowChartContainer');
}

function invalidateCashFlowPreview() {
    if (!cashFlowSnapshot) return;
    cashFlowSnapshot = null;
    clearCashFlowPreview('غيّرت الفلاتر المعاينة. اضغط «معاينة» لتحديث التقرير.');
}

function isCashFlowCurrent() {
    return Boolean(cashFlowSnapshot) && cashFlowSignature === CASH_FLOW_SIGNATURE_PREFIX + getCashFlowSignature();
}

function invalidateCashFlowIfStale() {
    if (!cashFlowSnapshot) return;
    if (!isCashFlowCurrent()) invalidateCashFlowPreview();
}

function onCashFlowRangeChange() {
    const preset = /** @type {HTMLSelectElement | null} */ (document.getElementById('cashFlowPreset'));
    if (preset) preset.value = 'custom';
    invalidateCashFlowPreview();
}

function applyExtendedPreset(presetId, fromId, toId, invalidate) {
    const preset = extendedValue(presetId);
    if (!preset || preset === 'custom') return;
    const currentKey = monthLabelToKey(getCurrentMonth());
    if (!currentKey) return;
    const count = preset === 'ytd'
        ? Math.max(1, Number(currentKey.slice(5, 7)) || 1)
        : Math.max(1, Number(preset) || 6);
    setPeriodReportMonthValue(fromId, shiftStatementMonthKey(currentKey, -(count - 1)));
    setPeriodReportMonthValue(toId, currentKey);
    invalidate();
}

function applyCashFlowPreset() {
    applyExtendedPreset('cashFlowPreset', 'cashFlowFrom', 'cashFlowTo', invalidateCashFlowPreview);
}

function extendedChartHasData(values) {
    return Array.isArray(values) && values.some(value => {
        const number = Number(value);
        return Number.isFinite(number) && number !== 0;
    });
}

function extendedChartColor(name) {
    return typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS
        ? REPORT_CHART_COLORS[name]
        : 'currentColor';
}

function cashFlowStatItems(report) {
    return [
        { label: 'دخل لي كام (كل المدفوعات)', cents: report.totals.incomeCents, tone: 'emerald' },
        { label: 'خرج مني كام (كل المصروفات)', cents: report.totals.expenseCents, tone: 'rose' },
        { label: 'صافي الخزنة للفترة', cents: report.totals.netCents, tone: report.totals.netCents >= 0 ? 'emerald' : 'rose' },
        ...(report.balances && report.balances.length
            ? [{ label: 'المتبقي معي الآن في الخزنة', cents: report.balanceCents, tone: report.balanceCents >= 0 ? 'sky' : 'rose' }]
            : [])
    ];
}

// حقائق الفرق بين الأساسين، جاهزة للعرض: نفسها على الشاشة وفي الـPDF.
// explained=false معناها المطابقة ما قفلتش، وساعتها مفيش سبب معروض خالص.
function cashFlowDiffFacts(report) {
    const bridge = report.actualFlowBridge || null;
    const actualFlow = report.actualFlow || null;
    const totals = report.fundFlowTotals || null;
    if (!bridge || !actualFlow || !totals) return null;
    const causes = [];
    const add = (label, bucket) => {
        // البند اللي أثره صفر (زي تحويل بدون تاريخ دخل وخرج) مش سبب لفرق، مش بنعرضه.
        if (!bucket || !bucket.count || !bucket.cents) return;
        causes.push({ label, cents: bucket.cents, count: bucket.count });
    };
    add('تاريخها داخل الفترة وشهرها بعد نهاية الفترة', bridge.monthAfterEnd);
    add('مستحقة داخل الفترة أو قبلها وتاريخها بعد نهاية الفترة', bridge.paidAfterEnd);
    add('حركات بدون تاريخ', bridge.undated);
    return {
        differenceCents: bridge.differenceCents,
        residualCents: bridge.residualCents,
        closingByDateCents: actualFlow.closingCents,
        closingByMonthCents: totals.closingCents,
        causes,
        explained: bridge.residualCents === 0
    };
}

function renderCashFlowHtml(report) {
    const money = cents => fmtMoney(cents / 100);
    // الجواب: دخل وخرج وصافي، والمتبقي في الخزنة الآن سطر مستقل. نفس الأرقام من cashFlowStatItems.
    const statItems = cashFlowStatItems(report);
    const stats = renderReportAnswer(statItems.slice(0, 3).map(item => Object.assign({}, item, {
        label: ({ 'دخل لي كام (كل المدفوعات)': 'دخل', 'خرج مني كام (كل المصروفات)': 'خرج', 'صافي الخزنة للفترة': 'صافي الخزنة' })[item.label] || item.label
    })), statItems.slice(3));
    const monthRows = report.months.map(row => [
        esc(row.month),
        '<span class="sheet-positive">' + money(row.incomeCents) + '</span>',
        '<span class="sheet-negative">' + money(row.expenseCents) + '</span>',
        '<span class="' + (row.netCents >= 0 ? 'sheet-positive' : 'sheet-negative') + '">' + money(row.netCents) + '</span>',
        fmtNum(row.count)
    ]);
    const fundRows = report.funds.map(fund => [
        esc(fund.label),
        '<span class="sheet-positive">' + money(fund.incomeCents) + '</span>',
        '<span class="sheet-negative">' + money(fund.expenseCents) + '</span>',
        '<span class="' + (fund.incomeCents - fund.expenseCents >= 0 ? 'sheet-positive' : 'sheet-negative') + '">' + money(fund.incomeCents - fund.expenseCents) + '</span>'
    ]);
    const distributionRows = [
        ...report.purposes.map(item => [esc(item.label), 'تحصيل', '<span class="sheet-positive">' + money(item.cents) + '</span>']),
        ...report.categories.map(item => [esc(item.label), 'مصروف', '<span class="sheet-negative">' + money(item.cents) + '</span>'])
    ];
    const best = report.totals.bestMonth;
    const worst = report.totals.worstMonth;
    // سطرين في الخلية: الاسم ثم التاريخ، والنوع ثم الصندوق والطريقة (نفس البيانات، أعمدة أقل).
    const twoLine = (main, sub, subClass = '') => '<span class="cell-main">' + main + '</span>' + (sub ? '<small class="cell-sub' + (subClass ? ' ' + subClass : '') + '">' + sub + '</small>' : '');
    const paymentRows = (report.incomeRows || []).map(row => [
        '<span class="cell-date">' + esc(masterExportDate(row.date) || '—') + '</span>',
        '<span class="cell-main">' + esc(row.payer) + '</span>',
        // Type and fund are separate columns on wide screens; phones fold the fund into a small grey line under the type.
        twoLine(esc(row.purpose), esc(row.fund) + (row.method ? ' · ' + esc(row.method) : ''), 'cell-sub-phone'),
        twoLine(esc(row.fund), row.method ? esc(row.method) : ''),
        '<span class="sheet-positive">' + money(row.cents) + '</span>'
    ]);
    const spendRows = (report.expenseRows || []).map(row => [
        '<span class="cell-date">' + esc(masterExportDate(row.date) || '—') + '</span>',
        '<span class="cell-main">' + esc(row.title || row.category) + '</span>',
        twoLine(esc(row.category), esc(row.fund), 'cell-sub-phone'),
        twoLine(esc(row.fund), ''),
        '<span class="sheet-negative">' + money(row.cents) + '</span>'
    ]);
    const balanceRows = (report.balances || []).map(item => [
        esc(item.label),
        '<span class="' + (item.cents >= 0 ? 'sheet-positive' : 'sheet-negative') + '">' + money(item.cents) + '</span>'
    ]);
    const flowMoney = cents => (cents < 0 ? '<span class="sheet-negative">(' + money(-cents) + ')</span>' : money(cents));
    const fundFlowRows = (report.fundFlow || []).map(row => [
        esc(row.label),
        flowMoney(row.openingCents),
        '<span class="sheet-positive">' + money(row.incomeCents) + '</span>',
        '<span class="sheet-negative">' + money(row.expenseCents) + '</span>',
        row.transfersInCents ? '<span class="sheet-positive">' + money(row.transfersInCents) + '</span>' : '—',
        row.transfersOutCents ? '<span class="sheet-negative">' + money(row.transfersOutCents) + '</span>' : '—',
        flowMoney(row.closingCents)
    ]);
    const flowTotals = report.fundFlowTotals || null;
    const fundFlowFoot = flowTotals ? [
        'الإجمالي',
        flowMoney(flowTotals.openingCents),
        '<span class="sheet-positive">' + money(flowTotals.incomeCents) + '</span>',
        '<span class="sheet-negative">' + money(flowTotals.expenseCents) + '</span>',
        flowTotals.transfersInCents ? '<span class="sheet-positive">' + money(flowTotals.transfersInCents) + '</span>' : '—',
        flowTotals.transfersOutCents ? '<span class="sheet-negative">' + money(flowTotals.transfersOutCents) + '</span>' : '—',
        flowMoney(flowTotals.closingCents)
    ] : null;
    const actualFlow = report.actualFlow || null;
    const actualFlowRows = actualFlow ? [[
        esc('بداية الفترة'), esc('رصيد أول الفترة'), esc('—'), esc('—'), '', '', flowMoney(actualFlow.openingCents)
    ]].concat(actualFlow.rows.map(row => [
        esc(row.date ? formatDate(row.date) : 'بدون تاريخ'),
        esc(row.description),
        esc(row.kind),
        esc(row.fund),
        row.inCents ? '<span class="sheet-positive">' + money(row.inCents) + '</span>' : '—',
        row.outCents ? '<span class="sheet-negative">' + money(row.outCents) + '</span>' : '—',
        flowMoney(row.balanceCents)
    ])) : [];
    // الفرق بين الأساسين على الوش، تحت البلوكين اللي بيقارنهم. السبب بيتعرض بس لو
    // المطابقة حركةً حركة قفلت على نفس الرقم.
    const diffLine = (() => {
        const facts = cashFlowDiffFacts(report);
        if (!facts) return '';
        // «متطابقين» تتقال بس لما الرقمين يتساووا والمطابقة حركةً حركة تقفل كمان.
        // ممكن الرقمين يتساووا بالصدفة وحركة بكود صندوق مش معروف تفضل بره الحسابين،
        // وساعتها الرقمين متساويين لكن التقرير مش مطابق للحركة الحقيقية.
        if (facts.differenceCents === 0 && facts.residualCents === 0) {
            return '<div class="report-diff"><p class="report-diff-line">الأساسين متطابقين في الفترة دي: رصيد آخر الفترة بالتاريخ = رصيد آخر الفترة بشهر الاستحقاق (' +
                money(facts.closingByDateCents) + ').</p></div>';
        }
        if (facts.differenceCents === 0) {
            // جملتين منفصلتين عن قصد: الرقمين متساويين (حقيقة)، والمطابقة ما قفلتش (حقيقة
            // تانية). المتبقي أثر حركة مش داخلة في المطابقة، مش نقص في رصيد الخزنة.
            return '<div class="report-diff"><p class="report-diff-line">رصيد آخر الفترة متساوي على الأساسين: ' +
                money(facts.closingByDateCents) + ' بالتاريخ و' + money(facts.closingByMonthCents) +
                ' بشهر الاستحقاق — مفيش فرق بين الإجماليين.</p>' +
                '<p class="report-diff-gap">مطابقة الحركة حركة ما قفلتش: ' + money(Math.abs(facts.residualCents)) +
                ' من أثر الحركة مش متفسّر. ده مش فرق بين الإجماليين المعروضين، ومحتاج مراجعة.</p></div>';
        }
        const causes = facts.causes.map(cause => '<li>' + esc(cause.label) + ': <b>' + flowMoney(cause.cents) +
            '</b> (' + fmtNum(cause.count) + ' حركة)</li>').join('');
        const body = facts.explained
            ? (causes ? '<ul class="report-diff-causes">' + causes + '</ul>' : '')
            : '<p class="report-diff-gap">الفرق مش متفسّر بالكامل: متبقي ' + money(Math.abs(facts.residualCents)) +
                ' محتاج مراجعة، ومفيش سبب معروض له.</p>';
        return '<div class="report-diff"><p class="report-diff-line">الفرق بين الأساسين: رصيد آخر الفترة بالتاريخ ' +
            money(facts.closingByDateCents) + ' مقابل ' + money(facts.closingByMonthCents) + ' بشهر الاستحقاق — الفرق <b>' +
            money(Math.abs(facts.differenceCents)) + '</b>.</p>' +
            (facts.explained && causes ? '<p class="report-diff-note">الأرقام تحت هي أثر كل سبب على الفرق نفسه، مش مبلغ الحركة.</p>' : '') +
            body + '</div>';
    })();
    const cashFlowChartHasData = extendedChartHasData(report.months.flatMap(row => [
        row.incomeCents, row.expenseCents, row.netCents
    ]));
    return [
        '<div class="report-preview-flow report-flow-clear" dir="rtl">',
        renderReportHeader('تقرير الخزنة الرئيسي · ' + (state.buildingName || 'العمارة'), [
            esc(displayMonth(report.rangeLabel)) + ' • ' + esc(report.cashAccountLabel) +
                ' • ' + fmtNum(report.totals.monthCount) + ' شهرًا • ' + fmtNum(report.totals.count) + ' حركة'
        ], { question: 'بيقيس الداخل والخارج والصافي خلال الفترة المختارة.', basisId: 'cashflow' }),
        stats,
        renderSheetBlock('المدفوعات في الفترة', ['التاريخ', 'الدافع', 'النوع', 'الخزنة', 'المبلغ'], paymentRows, {
            basis: CASHFLOW_BLOCK_BASIS.payments,
            empty: 'لا توجد مدفوعات في الفترة المحددة.', numeric: [4], tableClass: 'statement-table master-table master-table-fund',
            foot: ['الإجمالي', '', '', '', '<span class="sheet-positive">' + money(report.totals.incomeCents) + '</span>']
        }),
        renderSheetBlock('المصروفات في الفترة', ['التاريخ', 'البيان', 'التصنيف', 'الخزنة', 'المبلغ'], spendRows, {
            basis: CASHFLOW_BLOCK_BASIS.expenses,
            empty: 'لا توجد مصروفات في الفترة المحددة.', numeric: [4], tableClass: 'statement-table master-table master-table-fund',
            foot: ['الإجمالي', '', '', '', '<span class="sheet-negative">' + money(report.totals.expenseCents) + '</span>']
        }),
        report.months.length >= 1 ? renderSheetBlock('شهرًا بشهر', ['الشهر', 'دخل', 'خرج', 'صافي الخزنة', 'الحركات'], monthRows, {
            basis: CASHFLOW_BLOCK_BASIS.months,
            empty: 'لا توجد حركات في الفترة المحددة.',
            numeric: [1, 2, 3, 4], tableClass: 'statement-table',
            foot: ['الإجمالي', '<span class="sheet-positive">' + money(report.totals.incomeCents) + '</span>',
                '<span class="sheet-negative">' + money(report.totals.expenseCents) + '</span>',
                '<span class="' + (report.totals.netCents >= 0 ? 'sheet-positive' : 'sheet-negative') + '">' + money(report.totals.netCents) + '</span>',
                fmtNum(report.totals.count)]
        }) : '',
        fundFlowRows.length ? renderSheetBlock('حركة الصناديق في الفترة', ['الصندوق', 'رصيد أول الفترة', 'تحصيل', 'مصروف', 'تحويل وارد', 'تحويل صادر', 'رصيد آخر الفترة'], fundFlowRows, {
            basis: CASHFLOW_BLOCK_BASIS.fundFlow,
            empty: 'لا توجد صناديق لعرضها.',
            numeric: [1, 2, 3, 4, 5, 6],
            tableClass: 'statement-table fund-flow-table',
            foot: fundFlowFoot
        }) : '',
        actualFlowRows.length > 1 ? renderSheetBlock('التدفق النقدي الفعلي بالتاريخ', ['التاريخ', 'البيان', 'النوع', 'الصندوق', 'داخل', 'خارج', 'الرصيد الجاري'], actualFlowRows, {
            basis: CASHFLOW_BLOCK_BASIS.actualFlow,
            empty: 'لا توجد حركة نقدية في الفترة المحددة.',
            numeric: [4, 5, 6],
            labels: ['التاريخ', 'البيان', 'النوع', 'الصندوق', 'داخل', 'خارج', 'الرصيد الجاري'],
            tableClass: 'statement-table actual-flow-table',
            foot: ['الإجمالي', '', '', '',
                '<span class="sheet-positive">' + money(actualFlow.inCents) + '</span>',
                '<span class="sheet-negative">' + money(actualFlow.outCents) + '</span>',
                flowMoney(actualFlow.closingCents)]
        }) : '',
        diffLine,
        balanceRows.length > 1 ? renderSheetBlock('الرصيد الآن في كل صندوق', ['الصندوق', 'الرصيد'], balanceRows, {
            basis: CASHFLOW_BLOCK_BASIS.balancesNow,
            empty: '', numeric: [1], collapsed: true
        }) : '',
        renderSheetBlock('الصناديق', ['الصندوق', 'دخل', 'خرج', 'صافي الخزنة'], fundRows, {
            basis: CASHFLOW_BLOCK_BASIS.funds,
            empty: 'لا توجد حركات في الصناديق.', collapsed: true,
            numeric: [1, 2, 3]
        }),
        distributionRows.length ? renderSheetBlock('حسب الغرض والتصنيف', ['البند', 'النوع', 'القيمة'], distributionRows, {
            basis: CASHFLOW_BLOCK_BASIS.distribution,
            empty: 'لا توجد بيانات مطابقة.', collapsed: true, numeric: [2]
        }) : '',
        renderChartFoldContainer('extendedCashFlowChartContainer', 'التصور البياني - التحصيل والمصروفات والصافي', {
            hasData: cashFlowChartHasData,
            empty: 'لا توجد حركات كافية لعرض الرسم.',
            summary: cashFlowChartHasData ? [
                { label: 'صافي التدفق', cents: report.totals.netCents, tone: report.totals.netCents >= 0 ? 'emerald' : 'rose' },
                { label: 'عدد الأشهر', text: fmtNum(report.totals.monthCount) },
                {
                    label: 'أعلى صافي',
                    text: best ? best.month : '—',
                    note: best ? money(best.netCents) : ''
                },
                {
                    label: 'أدنى صافي',
                    text: worst ? worst.month : '—',
                    note: worst ? money(worst.netCents) : ''
                }
            ] : []
        }),
        renderReportNotes([
            best && worst ? '<p>أعلى صافي في ' + esc(best.month) + ': ' + money(best.netCents) +
                ' · أدنى صافي في ' + esc(worst.month) + ': ' + money(worst.netCents) + '.</p>' : '',
            '<p>كل الأرقام من نفس بيانات التحصيل والمصروفات، محسوبة بالقرش. تغيير أي فلتر يحدّث التقرير في مكانه، والتصدير شغّال على طول.</p>',
            '<p>الدخل يشمل كل المدفوعات بجميع أنواعها (اشتراك، تطوير، صيانة، غيرها). «المتبقي الآن» هو رصيد الصندوق الحالي وليس بالضرورة مساويًا لصافي الفترة، لأنه يشمل الرصيد المرحّل من قبلها.</p>',
            actualFlow ? '<p>«التدفق النقدي الفعلي» محسوب بتاريخ الحركة نفسه (يوم القبض أو الصرف)، مش بشهر الاستحقاق: رصيد أول الفترة + الداخل − الخارج = رصيد آخر الفترة ' + money(actualFlow.closingCents) +
                '. الفرق عن أساس شهر الاستحقاق متعرض فوق البلوك مع سبب كل جزء منه.' +
                (actualFlow.undatedCount ? ' وفيه ' + fmtNum(actualFlow.undatedCount) + ' حركة بدون تاريخ، محسوبة في آخر البلوك.' : '') + '</p>' : '',
            flowTotals ? '<p>«حركة الصناديق» بنفس أساس التقرير: التحصيل والمصروف على شهر الاستحقاق، والتحويلات على الشهر اللي اتحركت فيه. رصيد أول الفترة + الحركة = رصيد آخر الفترة لكل صندوق، ومجموع أرصدة آخر الفترة ' + (report.fundFlowCoversNow
                ? (report.fundFlowDifferenceCents === 0
                    ? 'مطابق لرصيد الخزنة الآن (' + money(report.balanceCents) + ').'
                    : 'فرقه ' + money(Math.abs(report.fundFlowDifferenceCents)) + ' عن رصيد الخزنة الآن (' + money(report.balanceCents) + ') — الفرق متعرض صريح ومحتاج مراجعة.')
                : 'هو رصيد الخزنة في آخر الفترة (' + money(flowTotals.closingCents) + ')، ورصيد الخزنة الآن ' + money(report.balanceCents) + ' لأن الفترة مش واصلة للشهر الحالي.') + '</p>' : ''
        ]),
        '</div>'
    ].join('');
}

function drawCashFlowChart(report) {
    if (!document.getElementById('extendedCashFlowChartContainer')) return;
    if (!extendedChartHasData(report.months.flatMap(row => [row.incomeCents, row.expenseCents, row.netCents]))) return;
    if (typeof createChartContainer !== 'function' || typeof renderLineSeries !== 'function') return;
    const canvas = createChartContainer('extendedCashFlowChartContainer', 'cashFlowChart', 220);
    if (canvas && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'مخطط التدفق النقدي شهرًا بشهر؛ البيانات نفسها متاحة في الجدول أدناه');
    }
    renderLineSeries('cashFlowChart', report.months.map(row => row.month), [
        { label: 'تحصيل', values: report.months.map(row => row.incomeCents / 100), color: extendedChartColor('emerald') },
        { label: 'مصروفات', values: report.months.map(row => row.expenseCents / 100), color: extendedChartColor('rose') },
        { label: 'الصافي', values: report.months.map(row => row.netCents / 100), color: extendedChartColor('indigo') }
    ], { maintainAspectRatio: false });
}

const CASH_FLOW_COMPARISON_METRICS = [
    { key: 'incomeCents', label: 'التحصيل', lowerIsBetter: false },
    { key: 'expenseCents', label: 'المصروفات', lowerIsBetter: true },
    { key: 'netCents', label: 'الصافي', lowerIsBetter: false },
    { key: 'count', label: 'عدد الحركات', lowerIsBetter: false }
];

function getCashFlowComparisonMode() {
    const select = /** @type {HTMLSelectElement | null} */ (typeof document !== 'undefined' ? document.getElementById('cashFlowComparison') : null);
    return String(select?.value || 'none');
}

function onCashFlowComparisonChange() {
    invalidateCashFlowPreview();
}

/**
 * مقارنة التدفق النقدي بفترة سابقة، على نفس منطق مقارنة تقرير الفترة.
 * @param {Object} currentReport
 * @returns {string}
 */
function buildCashFlowComparisonHtml(currentReport) {
    const mode = getCashFlowComparisonMode();
    if (!mode || mode === 'none' || typeof getComparisonRange !== 'function' || typeof buildReportComparisonHtml !== 'function') return '';
    const range = getComparisonRange(currentReport.fromMonth, currentReport.toMonth, mode);
    if (!range || !range.fromMonth || !range.toMonth) return '';
    const previousReport = buildCashFlowReport(range.fromMonth, range.toMonth, currentReport.cashAccountFilter || '');
    if (!previousReport) return '';
    return buildReportComparisonHtml(currentReport, previousReport, CASH_FLOW_COMPARISON_METRICS);
}

function generateCashFlowReport() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const selection = getCashFlowSelection();
    const error = typeof getPeriodRangeError === 'function' ? getPeriodRangeError(selection.from, selection.to) : '';
    if (error) {
        clearCashFlowPreview(error);
        if (typeof toast === 'function') toast(error, 'error');
        return;
    }
    const report = buildCashFlowReport(selection.from, selection.to, selection.cashAccount);
    if (!report) {
        clearCashFlowPreview('تعذر بناء التقرير للفترة المحددة.');
        return;
    }
    cashFlowSnapshot = report;
    cashFlowSignature = CASH_FLOW_SIGNATURE_PREFIX + getCashFlowSignature();
    const preview = document.getElementById('cashFlowPreview');
    if (preview) preview.innerHTML = renderCashFlowHtml(report) + buildCashFlowComparisonHtml(report);
    markReportPreviewStale('cashFlowPreview', false);
    setCashFlowActions(true);
    drawCashFlowChart(report);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function getSelectedCashFlowSnapshot() {
    if (!isCashFlowCurrent()) {
        if (cashFlowSnapshot) invalidateCashFlowPreview();
        return null;
    }
    return cashFlowSnapshot;
}

function printExtendedReport(report, bodyClass, title, meta) {
    if (typeof requireManager === 'function' && !requireManager()) return;
/** نص آمن لسطر الميتا على الورق (اسم المدير جزء منه). */
function escapePrintMetaText(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

    const titleEl = document.getElementById('printBuildingTitle');
    const metaEl = document.getElementById('printBuildingMeta');
    const previousTitle = titleEl ? titleEl.textContent : '';
    const previousMeta = metaEl ? metaEl.textContent : '';
    if (titleEl) titleEl.textContent = title + ' - ' + (state.buildingName || 'Manzil');
    // سطر واحد على الورقة: الفترة • المدير • تاريخ الإنشاء. «·» مش موجود في خط الـPDF فبيطلع مربع أسود،
    // و«•» هو الفاصل اللي بيطبع صح. سطور الميتا جوه التقرير بتختفي في الطباعة (شوف قاعدة print-report-meta-once).
    const managerText = typeof managerDisplayName === 'function' ? managerDisplayName('—') : String((typeof state !== 'undefined' && state && state.managerName) || '').trim() || '—';
    const printedAt = typeof reportPrintedAtLabel === 'function' ? ' • مُنشأ ' + reportPrintedAtLabel() : '';
    if (metaEl) metaEl.innerHTML = escapePrintMetaText(meta) + ' • <span class="print-meta-name">' + escapePrintMetaText(managerText) + '</span>' + escapePrintMetaText(printedAt);
    ['print-landlord', 'print-statement', 'print-period', 'print-expenses', 'print-adjustments',
        'print-cashflow', 'print-apartments', 'print-arrears'].forEach(name => document.body.classList.remove(name));
    document.body.classList.add(bodyClass);
    // The print rules keep only the marked block on the sheet: an unmarked card prints a blank page.
    if (typeof markPrintableReport === 'function') {
        const target = printTargetForBodyClass(bodyClass);
        if (target) markPrintableReport(target);
    }
    const restore = () => {
        document.body.classList.remove(bodyClass);
        if (titleEl) titleEl.textContent = previousTitle;
        if (metaEl) metaEl.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

function printCashFlowReport() {
    const report = getSelectedCashFlowSnapshot();
    if (!report) return;
    printExtendedReport(report, 'print-cashflow', 'تقرير الخزنة الرئيسي',
        'الفترة ' + displayMonth(report.rangeLabel) + ' · ' + report.cashAccountLabel);
}

// The app reads every date in Cairo time (APP_TIME_ZONE), so the screen, CSV and Excel all use the same Cairo day.
function masterCairoZone() {
    return typeof APP_TIME_ZONE === 'string' && APP_TIME_ZONE ? APP_TIME_ZONE : 'Africa/Cairo';
}

function masterShortDate(value) {
    const time = Date.parse(value || '');
    if (!Number.isFinite(time)) return '';
    try {
        return new Date(time).toLocaleDateString('ar-EG', { day: 'numeric', month: 'numeric', timeZone: masterCairoZone() });
    } catch (error) {
        return '';
    }
}

/** Date column of the master report on screen: the full Cairo day (٤ نوفمبر ٢٠٢٦), never a bare ١١/٤. */
function masterExportDate(value) {
    return typeof formatDate === 'function' ? (formatDate(value) || '') : formatDateIso(value);
}

function formatDateIso(value) {
    const time = Date.parse(value || '');
    if (!Number.isFinite(time)) return '';
    try {
        return new Date(time).toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: masterCairoZone() });
    } catch (error) {
        return '';
    }
}

/** Excel/CSV date column: a readable day-first date in Latin digits (05/11/2026), not the
 *  bare 2026-11-05 the ISO helper produced — 43 cells of machine-looking dates in the cash
 *  report's payment and expense sheets. Export files carry Latin digits by owner decision. */
function formatDateDmy(value) {
    const time = Date.parse(value || '');
    if (!Number.isFinite(time)) return '';
    try {
        return new Date(time).toLocaleDateString('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: masterCairoZone() });
    } catch (error) {
        return '';
    }
}

// شيت «الشهور» في إكسل الخزنة كان بيحط نفس محتوى شيتات «الصناديق» و«المدفوعات»
// و«المصروفات» و«الملخص» تاني (٢٤٧ صف فيهم ٦ صفوف فاضية)، فالقارئ كان بيلاقي نفس
// الأرقام مرة في الشيت ومرة في الشيت اللي جنبه. الشيت بقى فيه اللي مش موجود في غيره
// بس: جدول الشهور وإجماليه، مع بيانات التقرير فوقه.
function cashFlowMonthsSheetRows(report) {
    return exportRows([
        ['تقرير الخزنة الرئيسي'],
        ['الفترة', report.rangeLabel],
        ['الصندوق', report.cashAccountLabel],
        ['الشهر', 'التحصيل', 'المصروفات', 'صافي الخزنة', 'عدد الحركات'],
        ...report.months.map(row => [row.month, (row.incomeCents / 100).toFixed(2), (row.expenseCents / 100).toFixed(2), (row.netCents / 100).toFixed(2), row.count]),
        ['الإجمالي', (report.totals.incomeCents / 100).toFixed(2), (report.totals.expenseCents / 100).toFixed(2), (report.totals.netCents / 100).toFixed(2), report.totals.count]
    ]);
}

function cashFlowCsvRows(report) {
    return exportRows([
        ['تقرير الخزنة الرئيسي'],
        ['الفترة', report.rangeLabel],
        ['الصندوق', report.cashAccountLabel],
        [],
        ['الشهر', 'التحصيل', 'المصروفات', 'صافي الخزنة', 'عدد الحركات'],
        ...report.months.map(row => [row.month, (row.incomeCents / 100).toFixed(2), (row.expenseCents / 100).toFixed(2), (row.netCents / 100).toFixed(2), row.count]),
        [],
        ['الإجمالي', (report.totals.incomeCents / 100).toFixed(2), (report.totals.expenseCents / 100).toFixed(2), (report.totals.netCents / 100).toFixed(2), report.totals.count],
        [],
        ['الصندوق', 'تحصيل', 'مصروفات'],
        ...report.funds.map(fund => [fund.label, (fund.incomeCents / 100).toFixed(2), (fund.expenseCents / 100).toFixed(2)]),
        [],
        ['المدفوعات'],
        ['التاريخ', 'الشهر', 'الدافع', 'النوع', 'الصندوق', 'الطريقة', 'المبلغ'],
        ...(report.incomeRows || []).map(row => [formatDateDmy(row.date), row.month, row.payer, row.purpose, row.fund, row.method, (row.cents / 100).toFixed(2)]),
        ['الإجمالي', '', '', '', '', '', (report.totals.incomeCents / 100).toFixed(2)],
        [],
        ['المصروفات'],
        ['التاريخ', 'الشهر', 'التصنيف', 'البيان', 'الصندوق', 'المبلغ'],
        ...(report.expenseRows || []).map(row => [formatDateDmy(row.date), row.month, row.category, row.title, row.fund, (row.cents / 100).toFixed(2)]),
        ['الإجمالي', '', '', '', '', (report.totals.expenseCents / 100).toFixed(2)],
        [],
        ['الدخل', (report.totals.incomeCents / 100).toFixed(2)],
        ['المصروف', (report.totals.expenseCents / 100).toFixed(2)],
        ['صافي الخزنة للفترة', (report.totals.netCents / 100).toFixed(2)],
        ...(report.balances || []).map(item => ['رصيد ' + item.label + ' الآن', (item.cents / 100).toFixed(2)])
    ]);
}

function exportCashFlowCsv() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedCashFlowSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.cashAccountFilter ? '_' + report.cashAccountFilter : '';
    downloadCsv('manzil_cashflow_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix + '.csv', cashFlowCsvRows(report));
    toast('تم تصدير تقرير الخزنة الرئيسي', 'success');
}

function exportCashFlowExcel() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedCashFlowSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.cashAccountFilter ? '_' + report.cashAccountFilter : '';
    exportReportExcel('manzil_cashflow_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix, [
        { name: 'الشهور', rows: cashFlowMonthsSheetRows(report), options: { autoFilter: true, freezeHeader: true, columnWidths: [18, 16, 16, 16, 14] } },
        { name: 'الصناديق', rows: [['الصندوق', 'تحصيل', 'مصروفات', 'الحركات'], ...report.funds.map(fund => [fund.label, fund.incomeCents / 100, fund.expenseCents / 100, fund.count])] },
        { name: 'المدفوعات', rows: [['التاريخ', 'الشهر', 'الدافع', 'النوع', 'الصندوق', 'الطريقة', 'المبلغ'], ...(report.incomeRows || []).map(row => [formatDateDmy(row.date), row.month, row.payer, row.purpose, row.fund, row.method, row.cents / 100]), ['الإجمالي', '', '', '', '', '', report.totals.incomeCents / 100]], options: { autoFilter: true, freezeHeader: true, columnWidths: [14, 16, 28, 16, 20, 16, 14] } },
        // المصروف مالوش تاريخ في الموديل (الشهر بس)، فعمود «التاريخ» كان بيطلع فاضي في كل صف
        // وبيتقري كأن فيه بيانات ضايعة. العمود يظهر بس لو فيه تاريخ فعلي.
        (() => {
            const expenseRows = report.expenseRows || [];
            const hasDates = expenseRows.some(row => row.date);
            const headers = hasDates
                ? ['التاريخ', 'الشهر', 'التصنيف', 'البيان', 'الصندوق', 'المبلغ']
                : ['الشهر', 'التصنيف', 'البيان', 'الصندوق', 'المبلغ'];
            const body = expenseRows.map(row => (hasDates
                ? [formatDateDmy(row.date), row.month, row.category, row.title, row.fund, row.cents / 100]
                : [row.month, row.category, row.title, row.fund, row.cents / 100]));
            const total = hasDates
                ? ['الإجمالي', '', '', '', '', report.totals.expenseCents / 100]
                : ['الإجمالي', '', '', '', report.totals.expenseCents / 100];
            return {
                name: 'المصروفات',
                rows: [headers, ...body, total],
                options: { autoFilter: true, freezeHeader: true, columnWidths: hasDates ? [14, 16, 20, 30, 20, 14] : [16, 20, 30, 20, 14] }
            };
        })(),
        { name: 'الملخص', rows: [['البند', 'القيمة'], ['التحصيل', report.totals.incomeCents / 100], ['المصروفات', report.totals.expenseCents / 100], ['صافي الخزنة', report.totals.netCents / 100], ['متوسط التحصيل', report.totals.averageIncomeCents / 100], ...(report.balances || []).map(item => ['رصيد ' + item.label + ' الآن', item.cents / 100])] }
    ]);
}

function renderCashFlowPdfHtml(report) { return withRawDigits(() => renderCashFlowPdfHtmlBody(report)); }
function renderCashFlowPdfHtmlBody(report) {
    const generatedLabel = formatDate(new Date().toISOString());
    const rows = report.months.map(row => [
        '<tr>',
        statementPdfHeadCell(esc(row.month)),
        statementPdfCell(fmtMoney(row.incomeCents / 100)),
        statementPdfCell(fmtMoney(row.expenseCents / 100)),
        statementPdfCell(fmtMoney(row.netCents / 100)),
        '</tr>'
    ].join('')).join('');
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader(['تقرير الخزنة الرئيسي'], [esc(report.rangeLabel) + ' • ' + esc(report.cashAccountLabel) + ' • ' + esc(reportBasisLine('cashflow'))]),
        reportPdfSection('الملخص', reportPdfSummaryTable(cashFlowStatItems(report)), CASHFLOW_BLOCK_BASIS.summary),
        reportPdfSection('الحركة شهرًا بشهر', reportPdfTable(
            ['الشهر', 'التحصيل', 'المصروفات', 'صافي الخزنة'],
            rows || reportPdfEmptyRow(4, 'لا توجد حركات في الفترة المحددة.'),
            ['الإجمالي', fmtMoney(report.totals.incomeCents / 100), fmtMoney(report.totals.expenseCents / 100), fmtMoney(report.totals.netCents / 100)]
        ), CASHFLOW_BLOCK_BASIS.months),
        reportPdfSection('المدفوعات', reportPdfTable(
            ['التاريخ', 'الدافع', 'النوع', 'المبلغ'],
            (report.incomeRows || []).map(row => '<tr>' + statementPdfHeadCell(esc(formatDate(row.date))) +
                statementPdfCell(esc(row.payer)) + statementPdfCell(esc(row.purpose)) +
                statementPdfCell(fmtMoney(row.cents / 100)) + '</tr>').join('') || reportPdfEmptyRow(4, 'لا توجد مدفوعات.'),
            ['الإجمالي', '', '', fmtMoney(report.totals.incomeCents / 100)]
        ), CASHFLOW_BLOCK_BASIS.payments),
        reportPdfSection('المصروفات', reportPdfTable(
            ['التاريخ', 'التصنيف', 'البيان', 'المبلغ'],
            (report.expenseRows || []).map(row => '<tr>' + statementPdfHeadCell(esc(formatDate(row.date))) +
                statementPdfCell(esc(row.category)) + statementPdfCell(esc(row.title || '—')) +
                statementPdfCell(fmtMoney(row.cents / 100)) + '</tr>').join('') || reportPdfEmptyRow(4, 'لا توجد مصروفات.'),
            ['الإجمالي', '', '', fmtMoney(report.totals.expenseCents / 100)]
        ), CASHFLOW_BLOCK_BASIS.expenses),
        reportPdfSection('حركة الصناديق', reportPdfTable(
            ['الصندوق', 'رصيد أول الفترة', 'تحصيل', 'مصروف', 'تحويل وارد', 'تحويل صادر', 'رصيد آخر الفترة'],
            (report.fundFlow || []).map(row => '<tr>' + statementPdfHeadCell(esc(row.label)) +
                statementPdfCell(fmtMoney(row.openingCents / 100)) +
                statementPdfCell(fmtMoney(row.incomeCents / 100)) +
                statementPdfCell(fmtMoney(row.expenseCents / 100)) +
                statementPdfCell(row.transfersInCents ? fmtMoney(row.transfersInCents / 100) : '—') +
                statementPdfCell(row.transfersOutCents ? fmtMoney(row.transfersOutCents / 100) : '—') +
                statementPdfCell(fmtMoney(row.closingCents / 100)) + '</tr>').join(''),
            report.fundFlowTotals ? ['الإجمالي',
                fmtMoney(report.fundFlowTotals.openingCents / 100),
                fmtMoney(report.fundFlowTotals.incomeCents / 100),
                fmtMoney(report.fundFlowTotals.expenseCents / 100),
                fmtMoney(report.fundFlowTotals.transfersInCents / 100),
                fmtMoney(report.fundFlowTotals.transfersOutCents / 100),
                fmtMoney(report.fundFlowTotals.closingCents / 100)] : null
        ), CASHFLOW_BLOCK_BASIS.fundFlow),
        reportPdfSection('التدفق النقدي الفعلي بالتاريخ', reportPdfTable(
            ['التاريخ', 'البيان', 'النوع', 'داخل', 'خارج', 'الرصيد الجاري'],
            (report.actualFlow ? [[
                'بداية الفترة', 'رصيد أول الفترة', '—', '', '',
                fmtMoney(report.actualFlow.openingCents / 100)
            ]].concat(report.actualFlow.rows.map(row => [
                row.date ? formatDate(row.date) : 'بدون تاريخ',
                row.description,
                row.kind,
                row.inCents ? fmtMoney(row.inCents / 100) : '—',
                row.outCents ? fmtMoney(row.outCents / 100) : '—',
                fmtMoney(row.balanceCents / 100)
            ])) : []).map(cells => '<tr>' + cells.map((cell, index) => index === 0
                ? statementPdfHeadCell(esc(cell)) : statementPdfCell(esc(cell))).join('') + '</tr>').join('')
                || reportPdfEmptyRow(6, 'لا توجد حركة نقدية في الفترة.'),
            report.actualFlow ? ['الإجمالي', '', '',
                fmtMoney(report.actualFlow.inCents / 100),
                fmtMoney(report.actualFlow.outCents / 100),
                fmtMoney(report.actualFlow.closingCents / 100)] : null
        ), CASHFLOW_BLOCK_BASIS.actualFlow),
        (() => {
            const facts = cashFlowDiffFacts(report);
            if (!facts) return '';
            const signed = cents => (cents < 0 ? '(' + fmtMoney(-cents / 100) + ')' : fmtMoney(cents / 100));
            // نفس جملة الشاشة بالحرف: الرقمين متساويين، وبعدها سطر المطابقة لوحدها.
            const head = (facts.differenceCents === 0 && !facts.explained)
                ? 'رصيد آخر الفترة متساوي على الأساسين: ' + fmtMoney(facts.closingByDateCents / 100) + ' بالتاريخ و' +
                    fmtMoney(facts.closingByMonthCents / 100) + ' بشهر الاستحقاق — مفيش فرق بين الإجماليين.'
                : 'رصيد آخر الفترة بالتاريخ ' + fmtMoney(facts.closingByDateCents / 100) +
                    ' مقابل ' + fmtMoney(facts.closingByMonthCents / 100) + ' بشهر الاستحقاق — الفرق ' +
                    fmtMoney(Math.abs(facts.differenceCents) / 100) + '.';
            const gap = facts.explained ? '' : '<p style="' + REPORT_PDF_SUMMARY_NOTE_STYLE + '">' +
                (facts.differenceCents === 0
                    ? 'مطابقة الحركة حركة ما قفلتش: ' + fmtMoney(Math.abs(facts.residualCents) / 100) +
                        ' من أثر الحركة مش متفسّر. ده مش فرق بين الإجماليين المعروضين، ومحتاج مراجعة.'
                    : 'الفرق مش متفسّر بالكامل: متبقي ' + fmtMoney(Math.abs(facts.residualCents) / 100) + ' محتاج مراجعة، ومفيش سبب معروض له.') + '</p>';
            // نفس قاعدة الشاشة: سببش واحد مايتعرضش لو المطابقة ما قفلتش، عشان مايبقاش
            // فيه جدول أسباب جنب سطر بيقول إن الفرق مش متفسّر.
            const body = facts.explained && facts.causes.length
                ? reportPdfTable(['سبب الفرق', 'عدد الحركات', 'الأثر'],
                    facts.causes.map(cause => '<tr>' + statementPdfHeadCell(esc(cause.label)) +
                        statementPdfCell(fmtNum(cause.count)) + statementPdfCell(signed(cause.cents)) + '</tr>').join(''),
                    ['الإجمالي', fmtNum(facts.causes.reduce((sum, cause) => sum + cause.count, 0)), signed(facts.differenceCents)])
                : '';
            return reportPdfSection('الفرق بين الأساسين',
                '<p style="' + REPORT_PDF_SUMMARY_NOTE_STYLE + '">' + head + '</p>' + gap + body,
                CASHFLOW_BLOCK_BASIS.difference);
        })(),
        reportPdfFooter(generatedLabel),
        '</div>'
    ].join('');
}

async function exportCashFlowPdf() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedCashFlowSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.cashAccountFilter ? '_' + report.cashAccountFilter : '';
    await downloadStatementPdf(renderCashFlowPdfHtml(report),
        'manzil_cashflow_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix + '.pdf',
        'cashFlowPdfBtn', 'تم تنزيل تقرير الخزنة الرئيسي', 'cashflow pdf',
        () => Boolean(cashFlowSnapshot));
}

/* ============================================================
   تقرير أداء الشقق
   ============================================================ */

function buildApartmentPerformanceReport(fromMonth, toMonth, residentFilter = '') {
    const keys = extendedMonthRange(fromMonth, toMonth);
    if (!keys) return null;
    const residents = (Array.isArray(state.residents) ? state.residents : [])
        .filter(resident => !residentFilter || resident.id === residentFilter)
        .slice()
        .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }));
    const rows = residents.map(resident => {
        const months = [];
        let otherIncomeCents = 0;
        let lastPaymentDate = '';
        let totalIncomeCents = 0;
        let subscriptionFamilyCents = 0;
        (Array.isArray(state.income) ? state.income : []).forEach(payment => {
            if (payment.residentId !== resident.id) return;
            const paymentKey = monthLabelToKey(payment.month);
            if (!paymentKey || paymentKey < keys[0] || paymentKey > keys[keys.length - 1]) return;
            const date = String(payment.date || payment.createdAt || '');
            // المحصّل = الاشتراكات والتسويات الموجبة فقط؛ الباقي إيرادات أخرى (مطابق لتقرير الفترة).
            const isSubscription = typeof reportIsSubscriptionPayment === 'function'
                ? reportIsSubscriptionPayment(payment)
                : (String(payment.purposeCode || '').trim() || 'subscription') === 'subscription';
            // «آخر سداد اشتراك» لازم يعدّي الاشتراك بس: دفعة التطوير مش سداد اشتراك، وكانت
            // بتخلّي الشقة تبان وكأن آخر سداد اشتراك لها حصل في تاريخ دفعة التطوير.
            if (isSubscription && date && date > lastPaymentDate) lastPaymentDate = date;
            totalIncomeCents += toCents(payment.amount);
            if (isSubscription) {
                const cents = toCents(payment.amount);
                if (cents > 0) subscriptionFamilyCents += cents;
            }
        });
        otherIncomeCents = totalIncomeCents - subscriptionFamilyCents;
        keys.forEach(key => {
            const month = getStatementMonthLabel(key);
            if (!isResidentActiveInMonth(resident, key)) return;
            const dueCents = toCents(getMonthlyDueAmountForMonth(resident, month));
            // القاعدة الموحدة: المحصّل ضد المستحق = اشتراكات الشهر الموجبة + دفعات التسوية.
            const paidCents = typeof getMonthlyDuePaidAmount === 'function'
                ? Math.round(getMonthlyDuePaidAmount(resident.id, month) * 100)
                : filterReportIncome(
                    (Array.isArray(state.income) ? state.income : []).filter(item => item.residentId === resident.id && item.month === month),
                    'subscription', '', '', resident.id
                ).reduce((sum, item) => sum + toCents(item.amount), 0);
            months.push({
                key,
                month,
                dueCents,
                paidCents,
                // Display split only: the carried prior balance is already inside paidCents.
                priorCents: typeof getPriorBalanceAmountForMonth === 'function'
                    ? Math.round((Number(getPriorBalanceAmountForMonth(resident.id, month)) || 0) * 100) : 0,
                countedCents: Math.min(paidCents, dueCents),
                // الزيادة فوق مستحق الشهر: تُعرض فقط ولا تُرحَّل لشهر آخر.
                advanceCents: Math.max(0, paidCents - dueCents),
                remainingCents: Math.max(0, dueCents - paidCents),
                rate: dueCents > 0 ? Math.round((Math.min(paidCents, dueCents) / dueCents) * 100) : null
            });
        });
        const dueCents = months.reduce((sum, item) => sum + item.dueCents, 0);
        const paidCents = months.reduce((sum, item) => sum + item.paidCents, 0);
        const priorCents = months.reduce((sum, item) => sum + (item.priorCents || 0), 0);
        // Same collection rule as every report: each month counts at most its own due.
        const countedCents = months.reduce((sum, item) => sum + item.countedCents, 0);
        const advanceCents = months.reduce((sum, item) => sum + (item.advanceCents || 0), 0);
        // المتبقي يجمع متبقي كل شهر على حدة (قاعدة المتأخرات): الدفع المقدم
        // لشهر لا يلغي استحقاق شهر آخر، تمامًا كما في تقرير الفترة.
        const remainingCents = months.reduce((sum, item) => sum + item.remainingCents, 0);
        // شهور متأخرة: شهور عدّت خلاص (قبل الشهر الحالي) وفيها متبقي فعلي. الشهر الجاري
        // مش متأخر لسه، عشان ما يتظلمش حد قبل ما الشهر يخلص.
        const lateMonths = months.filter(item => item.remainingCents > 0 && extendedIsMonthOverdue(item.month)).length;
        return {
            resident,
            label: (typeof formatApartmentLabel === 'function' ? formatApartmentLabel(resident.apartmentNumber) : 'شقة ' + String(resident.apartmentNumber || '')) + ' · ' + (resident.name || '—'),
            months,
            dueCents,
            paidCents,
            priorCents,
            countedCents,
            advanceCents,
            otherIncomeCents,
            remainingCents,
            lateMonths,
            // رقم الترتيب بيتحدد بعد الفرز تحت.
            rank: 0,
            rate: dueCents > 0 ? Math.round((countedCents / dueCents) * 100) : null,
            lastPaymentDate
        };
    });
    // الترتيب بنسبة التحصيل من الأعلى للأقل، واللي مالوش مستحق (نسبة غير محسوبة) في الآخر،
    // وبعدها الأكبر متبقيًا، وبعدها رقم الشقة — عشان الترتيب يبقى ثابت ومفهوم.
    rows.sort((a, b) => {
        const rateA = a.rate === null ? -1 : a.rate;
        const rateB = b.rate === null ? -1 : b.rate;
        if (rateB !== rateA) return rateB - rateA;
        if (b.remainingCents !== a.remainingCents) return b.remainingCents - a.remainingCents;
        return String(a.resident.apartmentNumber || '').localeCompare(String(b.resident.apartmentNumber || ''), 'ar', { numeric: true });
    });
    rows.forEach((row, index) => { row.rank = index + 1; });
    const totals = rows.reduce((sum, row) => ({
        dueCents: sum.dueCents + row.dueCents,
        paidCents: sum.paidCents + row.paidCents,
        priorCents: sum.priorCents + row.priorCents,
        countedCents: sum.countedCents + row.countedCents,
        advanceCents: sum.advanceCents + (row.advanceCents || 0),
        remainingCents: sum.remainingCents + row.remainingCents,
        otherIncomeCents: sum.otherIncomeCents + row.otherIncomeCents
    }), { dueCents: 0, paidCents: 0, priorCents: 0, countedCents: 0, advanceCents: 0, remainingCents: 0, otherIncomeCents: 0 });
    return {
        fromMonth,
        toMonth,
        rangeLabel: extendedRangeLabel(fromMonth, toMonth),
        residentFilter,
        rows,
        totals: {
            ...totals,
            unitCount: rows.length,
            activeUnitCount: rows.filter(row => row.months.length > 0).length,
            monthCount: keys.length,
            // متوسط العمارة: نسبة التحصيل على إجمالي المستحق، وهو نفس رقم الإجمالي في آخر الجدول
            // (مش متوسط نسب الشقق، عشان شقة صغيرة ما توزّش على عمارة كاملة).
            rate: getPeriodCollectionRate(totals.dueCents, totals.countedCents),
            lateMonthTotal: rows.reduce((sum, row) => sum + (row.lateMonths || 0), 0),
            lateUnitCount: rows.filter(row => (row.lateMonths || 0) > 0).length
        }
    };
}

function getApartmentsSelection() {
    return {
        from: extendedValue('apartmentsReportFrom'),
        to: extendedValue('apartmentsReportTo'),
        resident: extendedValue('apartmentsReportResident')
    };
}

function getApartmentsSignature() {
    const selection = getApartmentsSelection();
    return `${selection.from}/${selection.to}/${selection.resident}/${extendedDataFingerprint()}`;
}

function setApartmentsActions(enabled) {
    extendedSetActions(['apartmentsPrintBtn', 'apartmentsPdfBtn', 'apartmentsExportBtn', 'apartmentsExcelBtn'], enabled);
}

function clearApartmentsPreview(message) {
    extendedClearPreview('apartmentsReportPreview', message, ['apartmentsPrintBtn', 'apartmentsPdfBtn', 'apartmentsExportBtn', 'apartmentsExcelBtn']);
    destroyChartsInContainer('extendedApartmentsChartContainer');
}

function invalidateApartmentsPreview() {
    if (!apartmentsSnapshot) return;
    apartmentsSnapshot = null;
    clearApartmentsPreview('غيّرت الفلاتر المعاينة. اضغط «معاينة» لتحديث التقرير.');
}

function isApartmentsCurrent() {
    return Boolean(apartmentsSnapshot) && apartmentsSignature === APARTMENTS_SIGNATURE_PREFIX + getApartmentsSignature();
}

function invalidateApartmentsIfStale() {
    if (!apartmentsSnapshot) return;
    if (!isApartmentsCurrent()) invalidateApartmentsPreview();
}

function onApartmentsRangeChange() {
    const preset = /** @type {HTMLSelectElement | null} */ (document.getElementById('apartmentsReportPreset'));
    if (preset) preset.value = 'custom';
    invalidateApartmentsPreview();
}

function applyApartmentsPreset() {
    applyExtendedPreset('apartmentsReportPreset', 'apartmentsReportFrom', 'apartmentsReportTo', invalidateApartmentsPreview);
}

function apartmentsStatItems(report) {
    return [
        { label: 'عدد الشقق', text: fmtNum(report.totals.unitCount) },
        { label: 'المستحق', cents: report.totals.dueCents },
        { label: 'المسدد', cents: report.totals.paidCents, tone: 'emerald', details: [
            { label: 'منه على المستحق', shortLabel: 'على المستحق', cents: report.totals.countedCents },
            ...((report.totals.advanceCents || 0) > 0 ? [{ label: 'منه زيادة غير مخصصة', shortLabel: 'زيادة غير مخصصة', cents: report.totals.advanceCents }] : []),
            ...(report.totals.priorCents > 0 ? [{ label: 'منه رصيد سابق', shortLabel: 'رصيد سابق', cents: report.totals.priorCents }] : [])
        ] },
        { label: 'المتبقٍ', cents: report.totals.remainingCents, tone: 'rose' }
    ];
}

function getApartmentsChartRows(report) {
    return report.rows.slice()
        .sort((a, b) => b.remainingCents - a.remainingCents)
        .slice(0, 10);
}

function renderApartmentsHtml(report) {
    const money = cents => fmtMoney(cents / 100);
    const stats = renderReportStatTiles(apartmentsStatItems(report), true);
    const apartmentsChartRows = getApartmentsChartRows(report);
    const apartmentsChartHasData = extendedChartHasData(apartmentsChartRows.map(row => row.remainingCents));
    const topApartment = apartmentsChartRows[0] || null;
    // عمود الزيادة يظهر بس لما فيه زيادة فعلية فوق المستحق.
    const hasAdvance = (report.totals.advanceCents || 0) > 0;
    const rows = report.rows.map(row => {
        const cells = [
            esc(row.rank ? fmtNum(row.rank) + '. ' + row.label : row.label),
            money(row.dueCents),
            '<span class="sheet-positive">' + money(row.paidCents) + '</span>'
        ];
        if (hasAdvance) cells.push(money(row.advanceCents || 0));
        cells.push(
            row.remainingCents ? '<span class="sheet-negative">' + money(row.remainingCents) + '</span>' : money(0),
            row.rate === null ? '—' : fmtNum(row.rate) + '٪',
            row.lateMonths
                ? '<span class="sheet-negative">' + fmtNum(row.lateMonths) + ' شهر</span>'
                : fmtNum(0) + ' شهر',
            esc(row.lastPaymentDate ? formatDate(row.lastPaymentDate) : '—')
        );
        return cells;
    });
    const tableHead = ['الشقة', 'المستحق', 'المسدد']
        .concat(hasAdvance ? ['منه زيادة'] : [])
        .concat(['المتبقٍ', 'النسبة', 'شهور متأخرة', 'آخر سداد اشتراك']);
    const tableNumeric = hasAdvance ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    const footCells = ['الإجمالي (متوسط العمارة)', money(report.totals.dueCents),
        '<span class="sheet-positive">' + money(report.totals.paidCents) + '</span>']
        .concat(hasAdvance ? [money(report.totals.advanceCents || 0)] : [])
        .concat([
            '<span class="sheet-negative">' + money(report.totals.remainingCents) + '</span>',
            report.totals.rate === null ? '—' : fmtNum(report.totals.rate) + '٪',
            fmtNum(report.totals.lateMonthTotal || 0) + ' شهر',
            '—'
        ]);
    return [
        '<div class="report-preview-flow" dir="rtl">',
        renderReportHeader('تقرير أداء الشقق · ' + (state.buildingName || 'العمارة'), [
            (typeof reportBasisNote === 'function' ? reportBasisNote('apartments') : ''),
            esc(displayMonth(report.rangeLabel)) + ' • ' + fmtNum(report.totals.unitCount) + ' شقة • ' +
                fmtNum(report.totals.monthCount) + ' شهرًا • نسبة التحصيل (المسدد على المستحق ÷ صافي المستحق) ' +
                (report.totals.rate === null ? '—' : fmtNum(report.totals.rate) + '٪')
        ]),
        stats,
        renderSheetBlock('تفاصيل كل شقة', tableHead, rows, {
            empty: 'لا توجد شقق مطابقة للفلاتر.',
            numeric: tableNumeric, tableClass: 'statement-table',
            caption: '«شهور متأخرة»: ' + extendedOverdueRuleLabel() + ' — نفس قاعدة شاشة الشقق.',
            foot: footCells
        }),
        renderChartFoldContainer('extendedApartmentsChartContainer', 'التصور البياني - أعلى الشقق متبقٍّ', {
            hasData: apartmentsChartHasData,
            empty: 'لا توجد أرصدة متبقية كافية لعرض الرسم.',
            summary: apartmentsChartHasData ? [
                { label: 'إجمالي المتبقي', cents: report.totals.remainingCents, tone: 'rose' },
                { label: 'عدد الشقق', text: fmtNum(report.totals.unitCount) },
                {
                    label: 'أعلى شقة متبقٍّ',
                    text: topApartment ? topApartment.label : '—',
                    note: topApartment ? money(topApartment.remainingCents) : ''
                },
                {
                    label: 'نسبة التحصيل',
                    text: report.totals.rate === null ? '—' : fmtNum(report.totals.rate) + '٪'
                }
            ] : []
        }),
        renderReportNotes([
            hasAdvance
                ? '<p>المسدد ' + money(report.totals.paidCents) + ' منه ' + money(report.totals.countedCents) +
                    ' على المستحق و' + money(report.totals.advanceCents || 0) +
                    ' زيادة غير مخصصة (دفع فوق مستحق شهوره؛ لا تُخصم من المتبقي ولا تُسدّد شهرًا آخر).</p>'
                : '',
            report.totals.otherIncomeCents ? '<p>تحصيلات أخرى غير الاشتراك في الفترة: ' + money(report.totals.otherIncomeCents) + ' (لا تُخصم من المستحق).</p>' : '',
            '<p>الترتيب بنسبة التحصيل من الأعلى للأقل، والشقق اللي مالها مستحق في الفترة بتظهر في الآخر بنسبة «—». ' +
                'متوسط العمارة هو نسبة التحصيل على إجمالي المستحق (' + (report.totals.rate === null ? '—' : fmtNum(report.totals.rate) + '٪') + ')، ' +
                'مش متوسط نسب الشقق.</p>',
            '<p>«شهور متأخرة» = عدد الشهور اللي عليها متبقٍ وعدّى موعدها: ' + extendedOverdueRuleLabel() +
                ' — نفس القاعدة اللي في شاشة الشقق، عشان الرقم ما يختلفش بين الشاشات. الشهر الجاري بيتحسب متأخر لو موعده عدّى فعلًا. ' +
                'إجمالي الشهور المتأخرة في العمارة ' + fmtNum(report.totals.lateMonthTotal || 0) +
                ' على ' + fmtNum(report.totals.lateUnitCount || 0) + ' شقة. «آخر سداد اشتراك» هو تاريخ آخر دفعة اشتراك في الفترة؛ دفعات التطوير أو الإيرادات الأخرى مش بتظهر فيه.</p>',
            '<p>المستحق يحترم تاريخ إضافة الشقة وسعر الاشتراك الساري في كل شهر، والمتبقٍ لا يقل عن صفر. تغيير أي فلتر يحدّث التقرير في مكانه، والتصدير شغّال على طول.</p>'
        ]),
        '</div>'
    ].join('');
}

function drawApartmentsChart(report) {
    if (!document.getElementById('extendedApartmentsChartContainer')) return;
    const top = getApartmentsChartRows(report);
    if (!extendedChartHasData(top.map(row => row.remainingCents))) return;
    if (typeof createChartContainer !== 'function' || typeof renderBarValues !== 'function') return;
    const canvas = createChartContainer('extendedApartmentsChartContainer', 'apartmentsChart', 220);
    if (canvas && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'مخطط المتبقي للأشهر العشرة الأعلى؛ البيانات نفسها متاحة في الجدول أدناه');
    }
    renderBarValues('apartmentsChart', top.map(row => row.label),
        top.map(row => row.remainingCents / 100), extendedChartColor('amber'), 'المتبقي', { maintainAspectRatio: false });
}

const APARTMENTS_COMPARISON_METRICS = [
    { key: 'dueCents', label: 'المستحق', lowerIsBetter: false },
    { key: 'paidCents', label: 'المحصّل', lowerIsBetter: false },
    { key: 'remainingCents', label: 'المتبقٍ', lowerIsBetter: true },
    { key: 'otherIncomeCents', label: 'إيرادات أخرى', lowerIsBetter: false },
    { key: 'unitCount', label: 'عدد الشقق', lowerIsBetter: false }
];

function getApartmentsComparisonMode() {
    const select = /** @type {HTMLSelectElement | null} */ (typeof document !== 'undefined' ? document.getElementById('apartmentsReportComparison') : null);
    return String(select?.value || 'none');
}

function onApartmentsComparisonChange() {
    invalidateApartmentsPreview();
}

/**
 * مقارنة أداء الشقق بفترة سابقة، على نفس منطق مقارنة تقرير الفترة.
 * @param {Object} currentReport
 * @returns {string}
 */
function buildApartmentsComparisonHtml(currentReport) {
    const mode = getApartmentsComparisonMode();
    if (!mode || mode === 'none' || typeof getComparisonRange !== 'function' || typeof buildReportComparisonHtml !== 'function') return '';
    const range = getComparisonRange(currentReport.fromMonth, currentReport.toMonth, mode);
    if (!range || !range.fromMonth || !range.toMonth) return '';
    const previousReport = buildApartmentPerformanceReport(range.fromMonth, range.toMonth, currentReport.residentFilter || '');
    if (!previousReport) return '';
    return buildReportComparisonHtml(currentReport, previousReport, APARTMENTS_COMPARISON_METRICS);
}

function generateApartmentsReport() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const selection = getApartmentsSelection();
    const error = typeof getPeriodRangeError === 'function' ? getPeriodRangeError(selection.from, selection.to) : '';
    if (error) {
        clearApartmentsPreview(error);
        if (typeof toast === 'function') toast(error, 'error');
        return;
    }
    const report = buildApartmentPerformanceReport(selection.from, selection.to, selection.resident);
    if (!report) {
        clearApartmentsPreview('تعذر بناء التقرير للفترة المحددة.');
        return;
    }
    apartmentsSnapshot = report;
    apartmentsSignature = APARTMENTS_SIGNATURE_PREFIX + getApartmentsSignature();
    const preview = document.getElementById('apartmentsReportPreview');
    if (preview) preview.innerHTML = renderApartmentsHtml(report) + buildApartmentsComparisonHtml(report);
    markReportPreviewStale('apartmentsReportPreview', false);
    setApartmentsActions(true);
    drawApartmentsChart(report);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function getSelectedApartmentsSnapshot() {
    if (!isApartmentsCurrent()) {
        if (apartmentsSnapshot) invalidateApartmentsPreview();
        return null;
    }
    return apartmentsSnapshot;
}

function printApartmentsReport() {
    const report = getSelectedApartmentsSnapshot();
    if (!report) return;
    printExtendedReport(report, 'print-apartments', 'تقرير أداء الشقق', 'الفترة ' + displayMonth(report.rangeLabel));
}

/** The screen shows Arabic-Indic digits; a spreadsheet keeps Latin digits so it stays a number. */
function apartmentsExportLabel(label) {
    const text = String(label ?? '');
    return typeof toLatinDigits === 'function' ? toLatinDigits(text) : text;
}

/** Same display date as the screen (Cairo day, Arabic month name), Latin digits like every other export; a dash when none. */
function apartmentsExportLastPayment(value) {
    const text = value ? formatDate(value) : '';
    if (!text) return '—';
    return typeof toLatinDigits === 'function' ? toLatinDigits(text) : text;
}

function apartmentsCsvRows(report, options = {}) {
    const hasAdvance = (report.totals.advanceCents || 0) > 0;
    const money2 = cents => (cents / 100).toFixed(2);
    // الترتيب عمود مستقل في CSV/Excel عشان خلية اسم الشقة تفضل قابلة للفلترة والترتيب في الإكسل.
    const head = ['ترتيب', 'الشقة', 'المستحق', 'المسدد']
        .concat(hasAdvance ? ['منه زيادة غير مخصصة'] : [])
        .concat(['المتبقٍ', 'نسبة التحصيل (المسدد على المستحق ÷ صافي المستحق)', 'شهور متأخرة', 'آخر سداد اشتراك']);
    const rowCells = row => [row.rank ? String(row.rank) : '', apartmentsExportLabel(row.label), money2(row.dueCents), money2(row.paidCents)]
        .concat(hasAdvance ? [money2(row.advanceCents || 0)] : [])
        // في الإكسل التاريخ الخام (ISO) بيتكتب خلية تاريخ حقيقية؛ في CSV يفضل نص مقروء.
        .concat([money2(row.remainingCents), row.rate === null ? '—' : row.rate + '٪', String(row.lateMonths || 0),
            options.isoDates ? (row.lastPaymentDate || '—') : apartmentsExportLastPayment(row.lastPaymentDate)]);
    return [
        ['تقرير أداء الشقق'],
        ['الفترة', report.rangeLabel],
        [],
        head,
        ...report.rows.map(rowCells),
        [],
        ['', 'الإجمالي', money2(report.totals.dueCents), money2(report.totals.paidCents)]
            .concat(hasAdvance ? [money2(report.totals.advanceCents || 0)] : [])
            .concat([money2(report.totals.remainingCents), report.totals.rate === null ? '—' : report.totals.rate + '٪',
                String(report.totals.lateMonthTotal || 0), ''])
    ];
}

function exportApartmentsCsv() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedApartmentsSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.residentFilter ? '_' + report.residentFilter : '';
    downloadCsv('manzil_apartments_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix + '.csv', apartmentsCsvRows(report));
    toast('تم تصدير تقرير الشقق', 'success');
}

function exportApartmentsExcel() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedApartmentsSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.residentFilter ? '_' + report.residentFilter : '';
    exportReportExcel('manzil_apartments_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix, [
        { name: 'الشقق', rows: apartmentsCsvRows(report, { isoDates: true }), options: { autoFilter: true, freezeHeader: true, columnWidths: [8, 26, 16, 16, 16, 16, 22, 18] } },
        { name: 'الملخص', rows: [['البند', 'القيمة'], ['عدد الشقق', report.totals.unitCount], ['المستحق', report.totals.dueCents / 100], ['المسدد', report.totals.paidCents / 100],
            ['منه على المستحق', report.totals.countedCents / 100],
            ...((report.totals.advanceCents || 0) > 0 ? [['منه زيادة غير مخصصة', report.totals.advanceCents / 100]] : []),
            ['المتبقٍ', report.totals.remainingCents / 100], ['نسبة التحصيل (المسدد على المستحق ÷ صافي المستحق)', report.totals.rate]] }
    ]);
}

function renderApartmentsPdfHtml(report) { return withRawDigits(() => renderApartmentsPdfHtmlBody(report)); }
function renderApartmentsPdfHtmlBody(report) {
    const generatedLabel = formatDate(new Date().toISOString());
    const hasAdvance = (report.totals.advanceCents || 0) > 0;
    const rows = report.rows.map(row => [
        '<tr>',
        statementPdfHeadCell(esc(pdfExportText(row.rank ? fmtNum(row.rank) + '. ' + row.label : row.label))),
        statementPdfCell(fmtMoney(row.dueCents / 100)),
        statementPdfCell(fmtMoney(row.paidCents / 100)),
        hasAdvance ? statementPdfCell(fmtMoney((row.advanceCents || 0) / 100)) : '',
        statementPdfCell(fmtMoney(row.remainingCents / 100)),
        statementPdfCell(row.rate === null ? '—' : fmtNum(row.rate) + '٪'),
        statementPdfCell(fmtNum(row.lateMonths || 0) + ' شهر'),
        '</tr>'
    ].join('')).join('');
    const head = ['الشقة', 'المستحق', 'المسدد']
        .concat(hasAdvance ? ['منه زيادة غير مخصصة'] : [])
        .concat(['المتبقٍ', 'نسبة التحصيل', 'شهور متأخرة']);
    const foot = ['الإجمالي', fmtMoney(report.totals.dueCents / 100), fmtMoney(report.totals.paidCents / 100)]
        .concat(hasAdvance ? [fmtMoney((report.totals.advanceCents || 0) / 100)] : [])
        .concat([fmtMoney(report.totals.remainingCents / 100), '', fmtNum(report.totals.lateMonthTotal || 0) + ' شهر']);
    return exportRows([
        reportPdfDocumentOpen(),
        reportPdfHeader(['تقرير أداء الشقق'], [esc(report.rangeLabel)]),
        reportPdfSection('الملخص', reportPdfSummaryTable(apartmentsStatItems(report))),
        reportPdfSection('تفاصيل الشقق', reportPdfTable(
            head,
            rows || reportPdfEmptyRow(head.length, 'لا توجد شقق مطابقة للفلاتر.'),
            foot
        )),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'نسبة التحصيل = المسدد على المستحق ÷ صافي المستحق. الترتيب بنسبة التحصيل من الأعلى للأقل، ومتوسط العمارة في سطر الإجمالي. ' +
        'شهور متأخرة: ' + extendedOverdueRuleLabel() + ' — نفس قاعدة شاشة الشقق.',
        '</p>',
        reportPdfFooter(generatedLabel),
        '</div>'
    ]).join('');
}

async function exportApartmentsPdf() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const report = getSelectedApartmentsSnapshot();
    if (!report) return;
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    const suffix = report.residentFilter ? '_' + report.residentFilter : '';
    await downloadStatementPdf(renderApartmentsPdfHtml(report),
        'manzil_apartments_' + fromKey.slice(0, 7) + '_' + toKey.slice(0, 7) + suffix + '.pdf',
        'apartmentsPdfBtn', 'تم تنزيل تقرير أداء الشقق', 'apartments pdf',
        () => Boolean(apartmentsSnapshot));
}

/* ============================================================
   إبطال معاينات التقارير المشتقة عند تغيّر البيانات
   ============================================================ */

function invalidateExtendedReportsIfStale() {
    invalidateCashFlowIfStale();
    invalidateApartmentsIfStale();
}

function initExtendedReportsUI() {
    populateExtendedReportFilters();
}

function populateExtendedReportFilters(months, current = getCurrentMonth()) {
    const options = Array.isArray(months) && months.length ? months
        : (typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(12) : [current]);
    const currentKey = monthLabelToKey(current);
    const defaultFrom = currentKey ? getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) : current;
    [['cashFlowFrom', defaultFrom || current], ['cashFlowTo', current],
        ['apartmentsReportFrom', defaultFrom || current], ['apartmentsReportTo', current]].forEach(([id, fallback]) => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const selected = select.value || fallback;
        select.innerHTML = options.map(month => '<option value="' + esc(month) + '">' + esc(displayMonth(month)) + '</option>').join('');
        select.value = options.includes(selected) ? selected : fallback;
    });
    const fundSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('cashFlowCashAccount'));
    if (fundSelect) {
        const selected = normalizeReportCashAccountFilter(fundSelect.value);
        const accounts = extendedCashAccountCodes();
        fundSelect.innerHTML = '<option value="">كل الصناديق</option>' + accounts.map(code =>
            '<option value="' + esc(code) + '">' + esc(reportCashAccountLabel(code)) + '</option>').join('');
        fundSelect.value = selected;
    }
    const residentSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('apartmentsReportResident'));
    if (residentSelect) {
        const selected = residentSelect.value;
        const residents = (Array.isArray(state.residents) ? state.residents : [])
            .slice()
            .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }))
            .map(resident => '<option value="' + esc(resident.id) + '">' +
                esc(typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(resident.apartmentNumber) : 'شقة ' + String(resident.apartmentNumber || '')) +
                ' · ' + esc(resident.name || '') + '</option>').join('');
        residentSelect.innerHTML = '<option value="">كل الشقق</option>' + residents;
        residentSelect.value = (Array.isArray(state.residents) ? state.residents : []).some(resident => resident.id === selected) ? selected : '';
    }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', initExtendedReportsUI);
}

const EXTENDED_REPORT_API = {
    buildCashFlowReport,
    buildApartmentPerformanceReport,
    getCashFlowSignature,
    getApartmentsSignature,
    renderCashFlowHtml,
    renderApartmentsHtml,
    invalidateExtendedReportsIfStale,
    populateExtendedReportFilters
};

if (typeof window !== 'undefined') window.MANZIL_EXTENDED_REPORTS = EXTENDED_REPORT_API;
