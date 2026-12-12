const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// downloadStatementPdf بتستدعي isPreviewValid في finally. أي تصدير بينسى يمرّرها بيرمي
// TypeError جوه finally، فالزرار بيفضل معطّل والـbusy state مايتشالش — من غير أي رسالة.
// التست ده بيمنع أي تصدير جديد إنه ينسى الوسيط السادس.
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports.js'), 'utf8');

function callArgs(src, startIndex) {
    let depth = 1;
    const args = [];
    let current = '';
    for (let i = startIndex; i < src.length; i += 1) {
        const ch = src[i];
        if ('([{'.includes(ch)) depth += 1;
        else if (')]}'.includes(ch)) {
            depth -= 1;
            if (depth === 0) break;
        }
        if (ch === ',' && depth === 1) { args.push(current.trim()); current = ''; continue; }
        current += ch;
    }
    if (current.trim()) args.push(current.trim());
    return args;
}

test('every downloadStatementPdf call passes its preview validator', () => {
    const calls = [];
    const needle = 'downloadStatementPdf(';
    let index = source.indexOf(needle);
    while (index >= 0) {
        const line = source.slice(0, index).split('\n').length;
        const args = callArgs(source, index + needle.length);
        calls.push({ line, count: args.length, last: args[args.length - 1] || '' });
        index = source.indexOf(needle, index + needle.length);
    }
    assert.ok(calls.length >= 7, `expected the report exports to call downloadStatementPdf, found ${calls.length}`);
    const broken = calls.filter(call => call.count < 6);
    assert.deepEqual(broken, [], 'these exports would throw isPreviewValid is not a function: ' + JSON.stringify(broken));
    // آخر وسيط لازم يكون دالة (factory) مش قيمة محسوبة ساعتها
    const notFunction = calls.filter(call => !/^\(\s*\)\s*=>|^isPreviewValid$/.test(call.last));
    assert.deepEqual(notFunction, [], 'the validator must be a function: ' + JSON.stringify(notFunction));
});
