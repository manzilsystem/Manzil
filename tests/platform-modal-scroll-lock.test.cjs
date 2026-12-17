// حارس: مودالات مساحة المنصة ما تتحسبش مودالات مفتوحة في التطبيق (وإلا الصفحة بتتقفل).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
test('getOpenModals بتستثني مودالات لوحة المنصة', () => {
    const app = read('js/app.js');
    assert.match(app, /\.filter\(modal => !modal\.closest\('#platformApp'\)\)/);
    const partial = read('src/partials/platform.html');
    assert.match(partial, /id="pfNewBuilding" class="ds-modal" role="dialog"/);
    assert.ok(!/id="pfNewBuilding"[^>]*class="[^"]*\bhidden\b/.test(partial), 'مودال المنصة مش بستخدم .hidden');
});
