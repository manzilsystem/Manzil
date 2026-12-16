// شهور الشاشة في تقارير الخزنة والتحصيل، ورسايل بلاغات الدفع (16 ديسمبر 2026).
// القاعدة: العرض على الشاشة عربي-هندي، وصفوف التصدير (CSV/Excel) والورق تفضل لاتيني.
//
// التست ده بيحرس مكان التحويل بالظبط: العرض بياخد displayMonth، والصفوف اللي بتتصدّر
// بتاخد اللافتة الخام `row.label` / `report.firstDeficitLabel` زي ما هي.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const cashForecast = read('js/reports/extended/reports-cashbox-forecast.js');
const collectionCurve = read('js/reports/extended/reports-collection-curve.js');
const annualSummary = read('js/reports/extended/reports-annual-summary.js');
const ownerReports = read('js/owner-reports.js');
const access = read('js/access.js');

test('توقعات الخزنة: عمود الشهر و«أول شهر عجز» عربي-هندي على الشاشة، والـCSV لاتيني', () => {
    assert.match(cashForecast, /esc\(displayMonth\(row\.label\)\)/, 'عمود الشهر في الجداول المعروضة');
    assert.match(cashForecast, /text: report\.firstDeficitLabel \? displayMonth\(report\.firstDeficitLabel\) : 'لا عجز متوقع'/);
    assert.match(cashForecast, /esc\(displayMonth\(report\.firstDeficitLabel\)\)/, 'تنبيه العجز');
    // ملف التصدير بياخد اللافتة الخام.
    assert.match(cashForecast, /rows\.push\(\['أول شهر عجز متوقع', report\.firstDeficitLabel \|\| 'لا عجز متوقع'\]\)/);
});

test('منحنى التحصيل: فترة التقرير وعمود الشهر عربي-هندي على الشاشة، والـCSV لاتيني', () => {
    assert.match(collectionCurve, /esc\(displayMonth\(row\.label\)\)/);
    assert.match(collectionCurve, /esc\(displayMonth\(report\.fromLabel\)\)/);
    assert.match(collectionCurve, /esc\(displayMonth\(report\.toLabel\)\)/);
    // هيدر الورق بيفضل باللافتة الخام (withRawDigits هو اللي بيحوّل الورق لاتيني).
    assert.match(collectionCurve, /'الفترة ' \+ report\.fromLabel \+ ' — ' \+ report\.toLabel/);
});

test('الملخص السنوي: الشبكة المعروضة عربي-هندي، وصفوف التصدير لاتينية', () => {
    assert.match(annualSummary, /esc\(displayMonth\(row\.label\)\)/);
    assert.match(annualSummary, /rows\.push\(\[row\.label, '', '', '', '', '', '', '', ''\]\)/);
});

test('رسايل بلاغات الدفع: الشهر عربي-هندي في الرسالة، واللافتة المخزّنة لاتينية', () => {
    assert.match(ownerReports, /const monthText = toArabicDigitsMessage\(month\);/);
    assert.match(ownerReports, /' عن ' \+ monthText/);
    // اللافتة اللي بتتحوّل لمفتاح الشهر وللدفعة تفضل لاتينية.
    assert.match(ownerReports, /function ownerReportMonthLabel\(report\)[\s\S]{0,200}monthKeyToLabel\(key\)/);
    // رسالة المالك للمدير: الشهور عربي-هندي، والمفتاح لاتيني.
    assert.match(access, /toArabicDigitsMessage\(item\.trim\(\)\.slice\(0, 40\)\)/);
    assert.match(access, /' عن شهر ' \+ monthText/);
    assert.match(access, /const monthKey = typeof monthLabelToKey === 'function' \? String\(monthLabelToKey\(month\)/);
});
