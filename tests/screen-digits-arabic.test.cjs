const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Screen text uses Arabic-Indic digits. These three spots used to mix in Latin digits.
test('report period presets use Arabic-Indic digits on screen', () => {
    const tabs = read('src/partials/main-tabs.html');
    assert.doesNotMatch(tabs, /آخر \d+ (?:أشهر|شهرًا)/);
    assert.match(tabs, /آخر ٣ أشهر/);
    assert.match(tabs, /آخر ٦ أشهر/);
    assert.match(tabs, /آخر ١٢ شهرًا/);
});

test('income allocation messages say ١٢ with Arabic-Indic digits', () => {
    const crud = read('js/crud.js');
    assert.doesNotMatch(crud, /الشهور الـ\d+ التالية/);
    assert.doesNotMatch(crud, /أكثر من \d+ شهرًا/);
    assert.match(crud, /الشهور الـ١٢ التالية/);
    assert.match(crud, /أكثر من ١٢ شهرًا مقدمًا/);
});

test('the collected-payment header numbers its entry through toArabicDigits', () => {
    const render = read('js/render.js');
    assert.match(render, /\$\{toArabicDigits\(entryNumber\)\}\. دفعة مجمعة/);
});
