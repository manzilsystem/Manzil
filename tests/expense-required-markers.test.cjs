const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function expenseForm(html) {
    const start = html.indexOf('<form id="expenseForm"');
    assert.ok(start > -1, 'expense form not found');
    const end = html.indexOf('</form>', start);
    assert.ok(end > start, 'expense form is not closed');
    return html.slice(start, end);
}

// index.html is generated at build time and is not tracked; check it only when it is there.
const files = ['src/partials/modals.html'].concat(fs.existsSync(path.join(root, 'index.html')) ? ['index.html'] : []);
for (const file of files) {
    test(`every required field in the expense form says it is required (${file})`, () => {
        const form = expenseForm(read(file));
        const required = (form.match(/\srequired[\s>]/g) || []).length;
        const starred = (form.match(/text-rose-400">\*<\/span>/g) || []).length;
        // Four fields are required: the description, the amount, the category and the month.
        assert.equal(required, 4, `${file}: expected 4 required fields, found ${required}`);
        // One marker per required field, so no field looks optional and none looks required twice.
        assert.equal(starred, required, `${file}: ${required} required fields but ${starred} required markers`);
    });
}

test('the required marker sits on the label, not inside the field', () => {
    const form = expenseForm(read('src/partials/modals.html'));
    for (const label of ['وصف المصروف', 'المبلغ (ج.م)', 'الفئة', 'شهر استحقاق المصروف (للتنظيم والتقارير)']) {
        const line = form.split('\n').find(row => row.includes(`>${label}`) || row.includes(`>${label} <`));
        assert.ok(line, `label not found: ${label}`);
        assert.match(line, /text-rose-400">\*<\/span>/, `missing required marker on: ${label}`);
    }
});
