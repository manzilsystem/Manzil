// كارت «الفلوس الفعلية» في الرئيسية: دخل/مصروف/باقي لكل صندوق + المجمع،
// والتحويل بين الصناديق نقل مش دخل ولا مصروف، والأرقام لازم تطابق تقرير الخزنة الرئيسي.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const CASH_LABELS = {
    main: 'الخزنة الرئيسية',
    development: 'صندوق التطوير',
    emergency: 'صندوق الصيانة الطارئة'
};

function makeSandbox() {
    return {
        Date,
        console,
        setTimeout: () => {},
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
        window: {},
        state: {},
        localStorage: { getItem: () => null, setItem: () => {} },
        CASH_ACCOUNTS: {
            main: { label: CASH_LABELS.main },
            development: { label: CASH_LABELS.development },
            emergency: { label: CASH_LABELS.emergency }
        },
        getCashAccountLabel: code => CASH_LABELS[code || 'main'] || CASH_LABELS.main,
        getIncomePurposeLabel: code => ({ subscription: 'اشتراك شهري', development: 'تطوير', other: 'أخرى' }[code] || 'أخرى'),
        getIncomePaymentMethodLabel: () => 'نقدًا',
        formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`
    };
}

const cardApi = vm.runInNewContext(
    `${read('js/real-cash.js')}\n({ state, buildRealCashModel, renderRealCashCard, realCashCents, realCashMonthOptions, realCashCurrentMonthKey })`,
    makeSandbox(),
    { filename: 'real-cash.js' }
);

const fullApi = vm.runInNewContext(
    `${['js/state.js', 'js/reports/core/shared.js', 'js/reports/extended/reports-extended.js', 'js/real-cash.js'].map(read).join('\n')}
     ({ state, buildCashFlowReport, buildRealCashModel })`,
    makeSandbox(),
    { filename: 'real-cash-full.js' }
);

function seed(state) {
    state.buildingName = 'عمارة النور';
    state.managerName = 'المدير';
    state.startingBalance = 1000;
    state.cashAccountBalances = undefined;
    state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 1000, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 500, purposeCode: 'development', cashAccountCode: 'development', date: '2024-02-10' },
        { id: 'i3', residentId: 'r1', month: 'مارس 2024', amount: 300, purposeCode: 'subscription', cashAccountCode: '', date: '2024-03-01' },
        { id: 'i4', residentId: 'r1', month: 'يناير 2024', amount: 200, purposeCode: 'other', cashAccountCode: 'emergency', date: '2024-01-20' }
    ];
    state.expenses = [
        { id: 'e1', month: 'يناير 2024', amount: 150, category: 'صيانة', title: 'سباكة', cashAccountCode: 'main', date: '2024-01-15' },
        { id: 'e2', month: 'فبراير 2024', amount: 50, category: 'صيانة', title: 'كهرباء', cashAccountCode: 'development', date: '2024-02-20' }
    ];
    state.cashTransfers = [
        { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 400, transferredAt: '2024-02-15' },
        { id: 't2', fromAccountCode: 'main', toAccountCode: 'emergency', amount: 100, transferredAt: '2024-03-05' }
    ];
}

test('كارت الفلوس الفعلية: صف لكل صندوق والمجمع، والتحويل نقل مش دخل ولا مصروف', () => {
    seed(cardApi.state);
    const model = cardApi.buildRealCashModel();
    const byCode = Object.fromEntries(model.rows.map(row => [row.code, row]));
    assert.equal(model.rows.map(row => row.code).join(','), 'main,development,emergency');

    // الحركة اللي كود صندوقها فاضي بتروح للخزنة الرئيسية، زي باقي التقارير.
    assert.equal(byCode.main.inCents, 130000, 'الخزنة الرئيسية: ١٠٠٠ + ٣٠٠');
    assert.equal(byCode.main.outCents, 15000);
    assert.equal(byCode.main.transfersOutCents, 50000);
    assert.equal(byCode.main.balanceCents, 165000, '١٠٠٠ رصيد بداية + ١٣٠٠ − ١٥٠ − ٥٠٠');

    assert.equal(byCode.development.inCents, 50000);
    assert.equal(byCode.development.outCents, 5000);
    assert.equal(byCode.development.transfersInCents, 40000);
    assert.equal(byCode.development.balanceCents, 85000);

    assert.equal(byCode.emergency.inCents, 20000);
    assert.equal(byCode.emergency.transfersInCents, 10000);
    assert.equal(byCode.emergency.balanceCents, 30000);

    // التحويلات مش دخل ولا مصروف في المجمع.
    assert.equal(model.totals.inCents, 200000);
    assert.equal(model.totals.outCents, 20000);
    assert.equal(model.totals.balanceCents, 280000, '١٠٠٠ + ٢٠٠٠ − ٢٠٠');
    assert.equal(model.totals.balanceCents, model.rows.reduce((sum, row) => sum + row.balanceCents, 0));
    assert.equal(model.transfersBalanced, true);
});

test('كارت الفلوس الفعلية: التحويل لنفس الصندوق ما بيتحسبش مرتين', () => {
    seed(cardApi.state);
    cardApi.state.cashTransfers.push({ id: 'tx', fromAccountCode: 'main', toAccountCode: 'main', amount: 500, transferredAt: '2024-02-16' });
    const model = cardApi.buildRealCashModel();
    const main = model.rows.find(row => row.code === 'main');
    assert.equal(main.transfersInCents, 0);
    assert.equal(main.transfersOutCents, 50000);
    assert.equal(model.totals.balanceCents, 280000);
});

test('كارت الفلوس الفعلية: رصيد الخادم هو المعروض، وأي فرق عن الحركات بيتعرض في الموديل', () => {
    seed(cardApi.state);
    cardApi.state.cashAccountBalances = { main: 1600, development: 850, emergency: 300 };
    const model = cardApi.buildRealCashModel();
    const main = model.rows.find(row => row.code === 'main');
    assert.equal(main.balanceCents, 160000, 'المعروض رصيد الخادم');
    assert.equal(main.derivedCents, 165000);
    assert.equal(main.differenceCents, 5000, 'الفرق ظاهر مش مخفي');
    assert.equal(model.totals.balanceCents, 275000);
    assert.equal(model.differenceCents, 5000);
});

test('كارت الفلوس الفعلية يطابق تقرير الخزنة الرئيسي (بلوك التدفق الفعلي) لكل صندوق', () => {
    seed(fullApi.state);
    const model = fullApi.buildRealCashModel();
    const report = fullApi.buildCashFlowReport('يناير 2024', 'مارس 2024', '');
    assert.ok(report, 'التقرير لازم يتبني');

    ['main', 'development', 'emergency'].forEach(code => {
        const row = model.rows.find(item => item.code === code);
        const perFund = fullApi.buildCashFlowReport('يناير 2024', 'مارس 2024', code);
        assert.ok(perFund && perFund.actualFlow, `تدفق فعلي للصندوق ${code}`);
        assert.equal(row.balanceCents, perFund.actualFlow.closingCents, `رصيد ${code} يطابق التقرير`);
        // التقرير بيحط التحويلات الواردة/الصادرة جوه الدخل والخارج؛ الكارت بيفصلها
        // في عمودين لوحدها، فالمقارنة بتحصل بعد ما نرجّعها لمكانها.
        assert.equal(row.inCents + row.transfersInCents, perFund.actualFlow.inCents, `دخل ${code} يطابق التقرير`);
        assert.equal(row.outCents + row.transfersOutCents, perFund.actualFlow.outCents, `مصروف ${code} يطابق التقرير`);
    });

    // مجموع الكارت = مجموع أرصدة التقرير لكل الصناديق.
    const allFundsClosing = ['main', 'development', 'emergency']
        .map(code => fullApi.buildCashFlowReport('يناير 2024', 'مارس 2024', code).actualFlow.closingCents)
        .reduce((sum, cents) => sum + cents, 0);
    assert.equal(model.totals.balanceCents, allFundsClosing);
    assert.equal(report.fundFlowTotals.closingCents, allFundsClosing, 'نفس الرصيد على أساس الشهر لما الفترة تغطي كل الحركات');
});

test('العرض الشهري: دخل ومصروف الشهر، والباقي رصيد تراكمي آخر الشهر', () => {
    seed(cardApi.state);
    const feb = cardApi.buildRealCashModel({ month: '2024-02' });
    const byCode = Object.fromEntries(feb.rows.map(row => [row.code, row]));
    assert.equal(feb.isAll, false);
    // فبراير: دخل ٥٠٠ على التطوير بس، ومصروف ٥٠، وتحويل ٤٠٠ من الرئيسية للتطوير.
    assert.equal(feb.totals.inCents, 50000);
    assert.equal(feb.totals.outCents, 5000);
    assert.equal(byCode.main.inCents, 0);
    assert.equal(byCode.main.transfersOutCents, 40000);
    // الباقي تراكمي: ١٠٠٠ بداية + ١٠٠٠ (يناير) − ١٥٠ − ٤٠٠ = ١٤٥٠
    assert.equal(byCode.main.balanceCents, 145000);
    assert.equal(byCode.development.balanceCents, 85000);
    assert.equal(byCode.emergency.balanceCents, 20000);
    assert.equal(feb.totals.balanceCents, 250000, '٢٨٠٠ الإجمالي − ٣٠٠ اللي دخلوا في مارس');
});

test('مجموع الشهور = الإجمالي بالقرش، وآخر شهر = رصيد الإجمالي', () => {
    seed(cardApi.state);
    const all = cardApi.buildRealCashModel({ month: 'all' });
    const options = cardApi.realCashMonthOptions();
    const monthKeys = options.map(option => option.key).filter(key => key.startsWith('2024-'));
    assert.equal(monthKeys.join(','), '2024-03,2024-02,2024-01');
    let inCents = 0;
    let outCents = 0;
    monthKeys.forEach(key => {
        const model = cardApi.buildRealCashModel({ month: key });
        inCents += model.totals.inCents;
        outCents += model.totals.outCents;
    });
    assert.equal(inCents + all.undatedInCents, all.totals.inCents, 'مجموع دخل الشهور = دخل الإجمالي');
    assert.equal(outCents + all.undatedOutCents, all.totals.outCents, 'مجموع مصروف الشهور = مصروف الإجمالي');
    // آخر شهر فيه حركة لازم يقفل على نفس رصيد «كل الشهور».
    const lastMonth = cardApi.buildRealCashModel({ month: monthKeys[0] });
    assert.equal(lastMonth.totals.balanceCents, all.totals.balanceCents);
    lastMonth.rows.forEach(row => {
        const total = all.rows.find(item => item.code === row.code);
        assert.equal(row.balanceCents, total.balanceCents, `رصيد ${row.code} آخر شهر = رصيد الإجمالي`);
    });
});

test('قائمة الشهور: الشهر الحالي موجود دايمًا وهو الأول، وفيه «كل الشهور»', () => {
    seed(cardApi.state);
    const options = cardApi.realCashMonthOptions();
    const currentKey = cardApi.realCashCurrentMonthKey();
    assert.equal(options[0].key, currentKey, 'الشهر الحالي أول خيار');
    assert.ok(options.some(option => option.key === '2024-01'));
});

test('العرض الشهري يطابق تقرير الخزنة الرئيسي على نفس الشهر', () => {
    seed(fullApi.state);
    const monthModel = fullApi.buildRealCashModel({ month: '2024-02' });
    ['main', 'development', 'emergency'].forEach(code => {
        const row = monthModel.rows.find(item => item.code === code);
        const report = fullApi.buildCashFlowReport('فبراير 2024', 'فبراير 2024', code);
        assert.ok(report && report.actualFlow, `تدفق فعلي للصندوق ${code}`);
        assert.equal(row.balanceCents, report.actualFlow.closingCents, `رصيد آخر الشهر ${code}`);
        assert.equal(row.inCents + row.transfersInCents, report.actualFlow.inCents, `وارد ${code}`);
        assert.equal(row.outCents + row.transfersOutCents, report.actualFlow.outCents, `صادر ${code}`);
    });
});
