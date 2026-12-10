const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const state = read('js/state.js');
const crud = read('js/crud.js');

function load() {
    return vm.runInNewContext(
        `${state}\n({ arCountLabel, arMonthsLabel, arPaymentsLabel, arUnitsLabel, arDaysLabel, arItemsLabel, arItemsExtraLabel, arMinutesLabel, AR_COUNT_FORMS })`,
        {},
        { filename: 'js/state.js' }
    );
}

// القاعدة المطلوبة: ٠ «لا …» · ١ المفرد · ٢ المثنى · ٣–١٠ «٣ جمع» · ١١–٩٩ «١١ تمييز منصوب».
test('month counts follow Arabic number agreement', () => {
    const { arMonthsLabel } = load();
    assert.equal(arMonthsLabel(0), 'لا شهور');
    assert.equal(arMonthsLabel(1), 'شهر واحد');
    assert.equal(arMonthsLabel(2), 'شهرين');
    assert.equal(arMonthsLabel(3), '٣ شهور');
    assert.equal(arMonthsLabel(10), '١٠ شهور');
    assert.equal(arMonthsLabel(11), '١١ شهرًا');
    assert.equal(arMonthsLabel(23), '٢٣ شهرًا');
    assert.equal(arMonthsLabel(100), '١٠٠ شهر');
});

test('the audit-trail variant keeps latin digits', () => {
    const { arMonthsLabel, arItemsLabel } = load();
    assert.equal(arMonthsLabel(3, { raw: true }), '3 شهور');
    assert.equal(arMonthsLabel(1, { raw: true }), 'شهر واحد');
    assert.equal(arItemsLabel(2, { raw: true }), 'بندين');
});

test('extra-line counts carry the agreeing adjective', () => {
    const { arItemsExtraLabel } = load();
    assert.equal(arItemsExtraLabel(1), 'بند واحد إضافي');
    assert.equal(arItemsExtraLabel(2), 'بندين إضافيين');
    assert.equal(arItemsExtraLabel(3), '٣ بنود إضافية');
    assert.equal(arItemsExtraLabel(11), '١١ بندًا إضافيًا');
});

test('other money-screen nouns use the same rule', () => {
    const { arPaymentsLabel, arUnitsLabel, arDaysLabel, arMinutesLabel } = load();
    assert.equal(arPaymentsLabel(1), 'دفعة واحدة');
    assert.equal(arPaymentsLabel(2), 'دفعتين');
    assert.equal(arPaymentsLabel(4), '٤ دفعات');
    assert.equal(arPaymentsLabel(15), '١٥ دفعة');
    assert.equal(arUnitsLabel(1), 'شقة واحدة');
    assert.equal(arUnitsLabel(3), '٣ شقق');
    assert.equal(arDaysLabel(2), 'يومين');
    assert.equal(arDaysLabel(12), '١٢ يومًا');
    assert.equal(arMinutesLabel(1), 'دقيقة واحدة');
    assert.equal(arMinutesLabel(5), '٥ دقائق');
});

// حارس: سطر التوزيع في معاينة التحصيل هو اللي ظهر غلط على اللايف («على 1 شهور»).
test('the collection preview never glues a raw count to a singular noun', () => {
    assert.match(crud, /على \$\{arMonthsLabel\(allocation\.allocations\.length\)\}/);
    assert.doesNotMatch(crud, /\)\} شهر\$\{/, 'month count must go through arMonthsLabel');
    assert.doesNotMatch(crud, /\$\{extraLines\.length\} بند إضافي/, 'extra-line count must go through arItemsExtraLabel');
    assert.doesNotMatch(crud, /\$\{fmtNum\(debt\.count\)\} شهر/);
    assert.doesNotMatch(crud, /\$\{rows\.length\} بندًا/);
    assert.doesNotMatch(crud, /\$\{allocatedCount\} أشهر/);
});
