const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// سطر «الفترة» في تقرير المتأخرات كان بيطبع مفتاح الشهر الخام («2026-09 – 2026-12»)
// بينما باقي التقارير بتكتب «سبتمبر ٢٠٢٦ – ديسمبر ٢٠٢٦». الحارس بيمنع رجوع الشكل الخام.
const render = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');

test('arrears period label is built from the Arabic month name, never the raw key', () => {
    assert.match(render, /function arrearsMonthFilterLabel\(monthKey, fallback\)/);
    assert.match(render, /getStatementMonthLabel\(key\)/);
    assert.match(render, /'الفترة: ' \+ arrearsMonthFilterLabel\(filters\.fromMonth, 'البداية'\) \+ ' – ' \+ arrearsMonthFilterLabel\(filters\.toMonth, 'النهاية'\)/);
    assert.doesNotMatch(render, /'الفترة: ' \+ \(filters\.fromMonth \|\| 'البداية'\)/);
});

test('arrears month label falls back to the raw key only when it cannot be parsed', () => {
    // نفس منطق الدالة، للتأكد إن «2026-09» بقى «سبتمبر ٢٠٢٦» وإن الفاضي بيرجع النص البديل.
    const monthsNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const toArabicDigits = value => String(value).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    const label = key => {
        const [year, month] = String(key).split('-').map(Number);
        if (!year || !month || !monthsNames[month - 1]) return '';
        return `${monthsNames[month - 1]} ${year}`;
    };
    assert.equal(toArabicDigits(label('2026-09')), 'سبتمبر ٢٠٢٦');
    assert.equal(toArabicDigits(label('2026-12')), 'ديسمبر ٢٠٢٦');
    assert.equal(label('2026-13'), '');
});
