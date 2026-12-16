// esc (تهريب HTML) كانت معرّفة في مكانين: js/state.js و js/reports/shared/comparison.js،
// والنسخة اللي بتتحمّل آخر هي اللي كانت بتكسب لكل الكود. التست ده بيثبّت إن فيه
// تعريف واحد بس، وإنه بيتحمّل قبل أي ملف بيستخدمها.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function jsFiles(dir = path.join(root, 'js')) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return jsFiles(full);
        return entry.name.endsWith('.js') ? [full] : [];
    });
}

test('esc معرّفة مرة واحدة بس، في js/state.js', () => {
    const owners = jsFiles()
        .filter(file => /^(?:\s*)function esc\s*\(/m.test(read(path.relative(root, file))))
        .map(file => path.relative(root, file));
    assert.deepEqual(owners, ['js/state.js']);
});

test('esc بتهرّب الخمس حروف اللي بتفرق في HTML', () => {
    const source = read('js/state.js');
    const start = source.indexOf('function esc(s)');
    assert.ok(start > 0);
    const body = source.slice(start, source.indexOf('\n}', start));
    assert.match(body, /&/);
    assert.match(body, /&lt;/);
    assert.match(body, /&gt;/);
    assert.match(body, /&quot;/);
    assert.match(body, /&#39;/);
    assert.match(body, /null/);
    assert.match(body, /undefined/);
});

test('state.js بيتحمّل قبل الملفات اللي بتستخدم esc', () => {
    // حزمة التطبيق بقت في src/partials/lazy-scripts.html بوسوم فيها type قبل src، فبنقرا الصفحة كاملة.
    const { readShell } = require('./helpers/shell.cjs');
    const template = readShell();
    const order = [...template.matchAll(/<script[^>]*src="(js\/[^"?]+)(?:\?[^"]*)?"/g)].map(match => match[1]);
    const stateIndex = order.indexOf('js/state.js');
    assert.ok(stateIndex >= 0, 'state.js لازم يكون في الصفحة');
    for (const file of ['js/reports/shared/comparison.js', 'js/platform/platform-pages.js', 'js/render.js', 'js/access.js']) {
        const index = order.indexOf(file);
        assert.ok(index > stateIndex, `${file} لازم يتحمّل بعد state.js`);
    }
});
