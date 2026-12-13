const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// العنوان لازم يوصف اللي الكود بيحسبه فعلًا. الاتنين اتكشفوا بمقارنة تقارير
// الـsnapshot: «٩١٪» مكتوب جنبه «المسدد ÷ المستحق» اللي نتيجته ٨٨٪، وعمود
// «آخر تحصيل» في تقرير اشتراكات كان بيعدّي دفعات التطوير.

test('annual summary names the average it actually computes', () => {
    const source = read('js/reports/extended/reports-annual-summary.js');
    assert.match(source, /label: 'متوسط نسب الشهور/, 'the stat is labelled as an average of monthly ratios');
    assert.doesNotMatch(source, /متوسط نسبة التحصيل \(المسدد ÷ المستحق\)/, 'the old label promised a different calculation');
    // الرقم نفسه: متوسط نسب الشهور، مش المسدد ÷ المستحق على إجمالي السنة.
    assert.match(source, /const avgPct = judged\.length\s*\n\s*\? Math\.round\(judged\.reduce\(\(sum, row\) => sum \+ \(row\.pct \|\| 0\), 0\) \/ judged\.length\)/, 'avgPct is the mean of the monthly percentages');
    assert.doesNotMatch(source, /avgPct = [^;]*totals\.paidCents/, 'avgPct must not switch to a yearly ratio');
});

test('the apartments report only counts subscription payments as the last payment', () => {
    const source = read('js/reports/extended/reports-extended.js');
    // التاريخ بيتحدث بس لما الدفعة اشتراك.
    assert.match(source, /if \(isSubscription && date && date > lastPaymentDate\) lastPaymentDate = date;/);
    assert.match(source, /const isSubscription = typeof reportIsSubscriptionPayment === 'function'/);
    // والعمود اسمه بيقول كده.
    assert.ok((source.match(/'شهور متأخرة', 'آخر سداد اشتراك'\]/g) || []).length === 2, 'screen and export both name the column «آخر سداد اشتراك»');
    assert.doesNotMatch(source, /'آخر تحصيل'/, 'the old column name is gone');
    assert.match(source, /دفعات التطوير أو الإيرادات الأخرى مش بتظهر فيه/, 'the note says what the column excludes');
});

test('the excel exporter still treats the renamed column as a date', () => {
    const source = read('js/reports/shared/excel-exporter.js');
    assert.match(source, /EXCEL_DATE_HEADERS = new Set\(\['آخر سداد اشتراك'/);
});
