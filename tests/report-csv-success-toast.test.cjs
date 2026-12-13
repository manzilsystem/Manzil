'use strict';

// تصدير CSV لتقرير بينزّل ملف كان بيسكت: الملف بينزل ومفيش أي كلمة تأكد للمستخدم.
// كل تصدير CSV في التقارير الممتدة لازم يقول «تم تصدير …» بعد ما الملف ينزل.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const CASES = [
    ['js/reports/extended/reports-extended.js', 'exportApartmentsCsv', 'تم تصدير تقرير الشقق'],
    ['js/reports/extended/reports-extended.js', 'exportCashFlowCsv', 'تم تصدير تقرير الخزنة الرئيسي'],
    ['js/reports/extended/reports-owner-statements.js', 'exportOwnerStatementsCsv', 'تم تصدير كشوف حسابات الملاك'],
    ['js/reports/extended/reports-insights.js', 'exportPayerBehaviorCsv', 'تم تصدير تقرير سلوك السداد'],
    ['js/reports/extended/reports-insights.js', 'exportExpenseVarianceCsv', 'تم تصدير تقرير انحراف المصروفات'],
    ['js/reports/extended/reports-insights.js', 'exportPaymentMethodsCsv', 'تم تصدير تقرير توزيع طرق الدفع'],
    ['js/reports/extended/reports-collection-curve.js', 'exportCollectionCurveCsv', 'تم تصدير تقرير منحنى التحصيل'],
    ['js/reports/extended/reports-cashbox-forecast.js', 'exportCashForecastCsv', 'تم تصدير تقرير توقعات الخزنة']
];

function bodyOf(source, name) {
    const start = source.indexOf('function ' + name + '(');
    assert.ok(start >= 0, 'الدالة ' + name + ' مش موجودة');
    const rest = source.slice(start);
    const end = rest.indexOf('\n}');
    return rest.slice(0, end);
}

CASES.forEach(([file, fn, message]) => {
    test(fn + ' بيقول «' + message + '» بعد ما الملف ينزل', () => {
        const body = bodyOf(read(file), fn);
        assert.match(body, /downloadCsv\(/, fn + ' لازم يفضل بينزّل CSV');
        assert.ok(body.includes("toast('" + message + "', 'success');"), fn + ' لازم يطلّع رسالة نجاح');
        // الرسالة بعد التنزيل مش قبله: لو فشل التنزيل ما نقولش «تم»
        assert.ok(body.indexOf('downloadCsv(') < body.indexOf("toast('" + message + "'"), fn + ': الرسالة بعد التنزيل');
    });
});
