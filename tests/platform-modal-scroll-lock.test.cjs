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
    // نفس عُرف التطبيق: المودال المقفول عليه .hidden، فأي كود بيدوّر على مفتوح ما يلاقيهوش.
    assert.match(partial, /id="pfNewBuilding" class="ds-modal hidden" role="dialog"/);
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /modal\.classList\.remove\('hidden'\)/);
    assert.match(pages, /modal\.classList\.add\('hidden'\)/);
});
