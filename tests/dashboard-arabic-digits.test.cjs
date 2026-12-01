const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('audit log, notice board and notifications render stored text with Arabic-Indic digits', () => {
    const render = read('js/render.js');
    const access = read('js/access.js');
    assert.match(render, /esc\(toArabicDigits\(entry\.details \|\| '—'\)\)/);
    assert.match(render, /esc\(toArabicDigits\(entry\.action\)\)/);
    assert.match(render, /esc\(toArabicDigits\(n\.text\)\)/);
    assert.equal((access.match(/esc\(toArabicDigits\(notification\.(title|body)\)\)/g) || []).length, 4);
});

test('apartment card shows zero arrears with Arabic-Indic digits', () => {
    assert.match(read('js/render.js'), /d\.count>0\?fmtNum\(d\.totalDebt\):fmtNum\(0\)/);
});
