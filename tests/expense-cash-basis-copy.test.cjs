const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const html = fs.readFileSync('index.html', 'utf8');

test('the expense form says the cash movement happens on save, not in the due month', () => {
    assert.match(html, /شهر استحقاق المصروف \(للتنظيم والتقارير\)/);
    assert.match(html, /المصروف بيتحسب في الخزنة بتاريخ حفظه \(لحظة الصرف\)، والشهر هنا لتنظيم التقارير بس\./);
});

test('the expenses screen states that every recorded expense is cash that left the cashbox', () => {
    assert.match(html, /كل مصروف هنا نقد خرج من الخزنة في تاريخ حفظه/);
});
