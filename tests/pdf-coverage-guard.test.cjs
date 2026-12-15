// حارس تغطية: أي تقرير PDF جديد في الكود لازم يكون مقاس في snapshot التصدير،
// وإلا التست ده يفشل ويقول اسم الدالة الناقصة. الغرض: تقرير جديد مايفلتش من التغطية.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
});

const collectorSource = fs.readFileSync(path.join(root, 'e2e', 'export-parity-collect.js'), 'utf8');
const snapshot = JSON.parse(fs.readFileSync(path.join(root, 'e2e', 'fixtures', 'export-main-snapshot.json'), 'utf8'));

const pdfFunctions = [];
for (const file of walk(path.join(root, 'js'))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/(?:async\s+)?function\s+(export[A-Za-z0-9]*Pdf)\s*\(/g)) {
        pdfFunctions.push({ name: match[1], file: path.relative(root, file) });
    }
}

test('كل تقرير PDF في الكود مغطّى في snapshot التصدير', () => {
    assert.ok(pdfFunctions.length >= 19, 'لقيت ' + pdfFunctions.length + ' دالة PDF — العدد أقل من المتوقع، راجع المسح');
    const missing = pdfFunctions.filter(fn => !collectorSource.includes(fn.name));
    assert.deepEqual(missing.map(fn => fn.name + ' (' + fn.file + ')'), [], 'تقارير PDF مش مغطّاة في e2e/export-parity-collect.js');
});

test('كل تقرير مغطّى ليه مفتاح في الـsnapshot', () => {
    const names = [...new Set([...collectorSource.matchAll(/'(export[A-Za-z0-9]*Pdf)'/g)].map(match => match[1]))];
    const missingKeys = names.filter(name => !Object.keys(snapshot).includes('pdf-' + name));
    assert.deepEqual(missingKeys, [], 'مفاتيح ناقصة في snapshot التصدير');
    assert.ok(Object.keys(snapshot).includes('pdf-monthlyClose'), 'مفتاح إقفال الشهر مفقود');
});
